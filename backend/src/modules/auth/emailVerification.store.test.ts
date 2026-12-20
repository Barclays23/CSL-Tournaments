import test from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/csl-test";
process.env.JWT_SECRET ||= "test-jwt-secret-that-is-at-least-32-characters-long";
process.env.ADMIN_MOBILE ||= "9876543210";
process.env.UPSTASH_REDIS_REST_URL ||= "https://redis.example.test";
process.env.UPSTASH_REDIS_REST_TOKEN ||= "test-upstash-token";
process.env.UPSTASH_REDIS_REST_TIMEOUT_MS ||= "1000";

const { EmailVerificationStore } = await import("./emailVerification.store.js");
const { AppError } = await import("../../shared/errors/appError.js");

test("Redis REST commands include a bounded request timeout", async () => {
  const captured: { signal: unknown; body: string } = { signal: undefined, body: "" };

  const request: typeof fetch = async (_input, init) => {
    captured.signal = init?.signal;
    captured.body = String(init?.body ?? "");
    return new Response(JSON.stringify({ result: "OK" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const store = new EmailVerificationStore(request);
  await store.saveOtpHash("user@example.com", "hashed-otp");

  const receivedSignal = captured.signal;
  assert.ok(receivedSignal instanceof AbortSignal);
  assert.equal(receivedSignal.aborted, false);
  assert.equal(JSON.parse(captured.body)[0], "SET");
});

test("Redis REST HTTP failures return a storage-specific error", async () => {
  const request: typeof fetch = async () => new Response("Service unavailable", { status: 503 });
  const store = new EmailVerificationStore(request);
  const originalConsoleError = console.error;
  console.error = () => undefined;

  try {
    await assert.rejects(
      () => store.getOtpHash("user@example.com"),
      (error: unknown) => error instanceof AppError && error.errorCode === "VERIFICATION_STORAGE_UNAVAILABLE",
    );
  } finally {
    console.error = originalConsoleError;
  }
});
