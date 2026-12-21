import test from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/csl-test";
process.env.JWT_SECRET ||= "test-jwt-secret-that-is-at-least-32-characters-long";
process.env.ADMIN_MOBILE ||= "9876543210";
process.env.ADMIN_EMAIL ||= "test-sender@example.com";
process.env.SMTP_HOST ||= "smtp.example.test";
process.env.SMTP_USER ||= "test-sender@example.com";
process.env.SMTP_PASSWORD ||= "test-smtp-password";

const { EmailService, buildSmtpConnectionOptions } = await import("./email.service.js");
const { AppError } = await import("../../shared/errors/appError.js");

type TransporterFactory = NonNullable<ConstructorParameters<typeof EmailService>[0]>;
type TestTransporter = ReturnType<TransporterFactory>;

test("EmailService reuses one verified SMTP transporter", async () => {
  let factoryCalls = 0;
  let verificationCalls = 0;
  let sendCalls = 0;
  let closeCalls = 0;

  const transporter = {
    verify: async () => {
      verificationCalls += 1;
      return true;
    },
    sendMail: async () => {
      sendCalls += 1;
      return { messageId: "test-message" };
    },
    close: () => {
      closeCalls += 1;
    },
  } as unknown as TestTransporter;

  const service = new EmailService(() => {
    factoryCalls += 1;
    return transporter;
  }, {
    provider: "smtp",
    fromAddress: "test-sender@example.com",
  });

  await service.sendVerificationEmail("user@example.com", "123456");
  await service.sendWelcomeEmail("user@example.com", "Test User");

  assert.equal(factoryCalls, 1);
  assert.equal(verificationCalls, 1);
  assert.equal(sendCalls, 2);

  service.close();
  assert.equal(closeCalls, 1);
});

test("EmailService logs SMTP failure details but returns a safe provider error", async () => {
  const transporter = {
    verify: async () => {
      throw Object.assign(new Error("Invalid login"), {
        code: "EAUTH",
        command: "AUTH PLAIN",
        responseCode: 535,
      });
    },
    sendMail: async () => ({ messageId: "unreachable" }),
    close: () => undefined,
  } as unknown as TestTransporter;

  const service = new EmailService(() => transporter, {
    provider: "smtp",
    fromAddress: "test-sender@example.com",
  });
  const originalConsoleError = console.error;
  const logged: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args);
  };

  try {
    await assert.rejects(
      () => service.sendVerificationEmail("user@example.com", "123456"),
      (error: unknown) => error instanceof AppError && error.errorCode === "EMAIL_PROVIDER_UNAVAILABLE",
    );
    assert.equal(logged.length, 1);
    assert.match(JSON.stringify(logged[0]), /EAUTH/);
    assert.doesNotMatch(JSON.stringify(logged[0]), /test-smtp-password/);
  } finally {
    console.error = originalConsoleError;
    service.close();
  }
});


test("EmailService sends messages through the Resend HTTPS API", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const fetcher: typeof fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(JSON.stringify({ id: "resend-message-id" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const service = new EmailService(undefined, {
    provider: "resend",
    resendApiKey: "re_test_api_key",
    fromAddress: "noreply@example.com",
    fetcher,
  });

  assert.equal(service.isConfigured(), true);
  await service.sendWelcomeEmail("member@example.com", "Test Member", "https://csl.example.com/set-password?token=test");

  assert.equal(requestUrl, "https://api.resend.com/emails");
  assert.equal(requestInit?.method, "POST");
  const headers = new Headers(requestInit?.headers);
  assert.equal(headers.get("authorization"), "Bearer re_test_api_key");
  assert.equal(headers.get("content-type"), "application/json");
  assert.equal(headers.get("user-agent"), "CSL-Tournaments/1.0");

  const body = JSON.parse(String(requestInit?.body)) as {
    from: string;
    to: string[];
    subject: string;
    html: string;
    text: string;
  };
  assert.equal(body.from, "CSL Tournaments <noreply@example.com>");
  assert.deepEqual(body.to, ["member@example.com"]);
  assert.match(body.subject, /welcome/i);
  assert.ok(body.html.length > 0);
  assert.ok(body.text.length > 0);
});

test("EmailService maps Resend API failures to the safe provider error", async () => {
  const service = new EmailService(undefined, {
    provider: "resend",
    resendApiKey: "re_test_api_key",
    fromAddress: "noreply@example.com",
    fetcher: async () => new Response(JSON.stringify({ message: "Invalid API key" }), { status: 401 }),
  });
  const originalConsoleError = console.error;
  const logged: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args);
  };

  try {
    await assert.rejects(
      () => service.sendVerificationEmail("member@example.com", "123456"),
      (error: unknown) => error instanceof AppError && error.errorCode === "EMAIL_PROVIDER_UNAVAILABLE",
    );
    assert.equal(logged.length, 1);
    assert.match(JSON.stringify(logged[0]), /RESEND_API_ERROR/);
    assert.doesNotMatch(JSON.stringify(logged[0]), /re_test_api_key/);
  } finally {
    console.error = originalConsoleError;
    service.close();
  }
});

test("Nodemailer Gmail service preset supplies its own SMTP connection settings", () => {
  assert.deepEqual(
    buildSmtpConnectionOptions({
      service: "gmail",
      host: "smtp.example.test",
      port: 587,
      secure: false,
    }),
    { service: "gmail" },
  );
});

test("Nodemailer supports explicit SMTP connection settings when no service preset is supplied", () => {
  assert.deepEqual(
    buildSmtpConnectionOptions({
      host: "smtp.example.test",
      port: 587,
      secure: false,
    }),
    { host: "smtp.example.test", port: 587, secure: false },
  );
});

test("EmailService accepts Nodemailer as a provider alias", async () => {
  let verificationCalls = 0;
  let sendCalls = 0;
  const transporter = {
    verify: async () => {
      verificationCalls += 1;
      return true;
    },
    sendMail: async () => {
      sendCalls += 1;
      return { messageId: "nodemailer-alias-message" };
    },
    close: () => undefined,
  } as unknown as TestTransporter;

  const service = new EmailService(() => transporter, {
    provider: "nodemailer",
    fromAddress: "test-sender@example.com",
  });

  assert.equal(service.isConfigured(), true);
  await service.sendWelcomeEmail("member@example.com", "Nodemailer Member");
  assert.equal(verificationCalls, 1);
  assert.equal(sendCalls, 1);
  service.close();
});

