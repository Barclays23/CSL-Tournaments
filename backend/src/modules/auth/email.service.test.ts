import test from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/csl-test";
process.env.JWT_SECRET ||= "test-jwt-secret-that-is-at-least-32-characters-long";
process.env.ADMIN_MOBILE ||= "9876543210";
process.env.ADMIN_EMAIL ||= "test-sender@example.com";
process.env.SMTP_HOST ||= "smtp.example.test";
process.env.SMTP_USER ||= "test-sender@example.com";
process.env.SMTP_PASSWORD ||= "test-smtp-password";

const { EmailService } = await import("./email.service.js");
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

  const service = new EmailService(() => transporter);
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
