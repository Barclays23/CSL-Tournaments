import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import type { UserEntity } from "../users/user.types.js";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/csl-test";
process.env.JWT_SECRET ||= "test-jwt-secret-that-is-at-least-32-characters-long";
process.env.ADMIN_MOBILE ||= "9876543210";
process.env.UPSTASH_REDIS_REST_URL ||= "https://redis.example.test";
process.env.UPSTASH_REDIS_REST_TOKEN ||= "test-upstash-token";

const { AuthService } = await import("./auth.service.js");

const testUserId = new Types.ObjectId("507f1f77bcf86cd799439021");

function createUser(overrides: Partial<UserEntity> = {}): UserEntity {
  return {
    _id: testUserId,
    name: "Unverified Member",
    email: "member@example.com",
    mobile: "9876543210",
    username: null,
    passwordHash: "",
    role: "user",
    profilePic: null,
    status: "active",
    lastLoginAt: null,
    emailVerified: false,
    emailVerifiedAt: null,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    ...overrides,
  };
}

class FakeAuthRepository {
  user: UserEntity | null = null;
  lastLoginAt: Date | null = null;
  passwordSetupResult = false;
  passwordSetupCall: { tokenHash: string; passwordHash: string; now: Date } | null = null;

  async findUserByEmail(email: string) { return this.user?.email === email ? this.user : null; }
  async findUserByMobile(mobile: string) { return this.user?.mobile === mobile ? this.user : null; }
  async findUserByUsername(username: string) { return this.user?.username === username ? this.user : null; }
  async findUserById(id: string) { return this.user && String(this.user._id) === id ? this.user : null; }
  async updateLastLoginAt(_id: string, at: Date) { this.lastLoginAt = at; }
  async completeInitialPasswordSetup(tokenHash: string, passwordHash: string, now: Date) {
    this.passwordSetupCall = { tokenHash, passwordHash, now };
    return this.passwordSetupResult;
  }
}

function createService(repository: FakeAuthRepository) {
  const store = {
    assertConfigured() {},
    tryStartResendCooldown: async () => false,
    getResendCooldown: async () => 0,
    getOtpTtl: async () => 120,
    incrementAttempts: async () => 1,
    getOtpHash: async () => null,
  };
  const email = {
    assertConfigured() {},
    sendVerificationEmail: async () => undefined,
  };
  return new AuthService(repository as never, {} as never, email as never, store as never);
}

test("active unverified users can log in and retrieve their current account after refresh", async () => {
  const repository = new FakeAuthRepository();
  repository.user = createUser({ passwordHash: await bcrypt.hash("ValidPassword1!", 4) });
  const service = createService(repository);

  const session = await service.login({ identifier: repository.user.email, password: "ValidPassword1!" });
  assert.equal(session.user.emailVerified, false);
  assert.equal(session.user.status, "active");
  assert.ok(repository.lastLoginAt instanceof Date);

  const refreshedCurrentUser = await service.getCurrentUser(String(testUserId));
  assert.equal(refreshedCurrentUser.email, "member@example.com");
  assert.equal(refreshedCurrentUser.emailVerified, false);
});

test("verification status is retrieved for the authenticated user, not an arbitrary email", async () => {
  const repository = new FakeAuthRepository();
  repository.user = createUser();
  const service = createService(repository);

  const status = await service.getVerificationStatus(String(testUserId));

  assert.deepEqual(status, {
    email: "member@example.com",
    isVerified: false,
    otpExpiresInSeconds: 120,
    resendAfterSeconds: 0,
  });
});

test("public OTP resend responses are identical for unknown, unverified, and verified accounts", async () => {
  const repository = new FakeAuthRepository();
  const service = createService(repository);
  const email = "member@example.com";

  repository.user = null;
  const unknown = await service.resendVerificationOtp({ email });

  repository.user = createUser();
  const unverified = await service.resendVerificationOtp({ email });

  repository.user = createUser({ emailVerified: true, emailVerifiedAt: new Date() });
  const verified = await service.resendVerificationOtp({ email });

  assert.deepEqual(unknown, unverified);
  assert.deepEqual(unverified, verified);
});

test("expired or already-used password setup tokens are rejected without changing the account", async () => {
  const repository = new FakeAuthRepository();
  repository.passwordSetupResult = false;
  const service = createService(repository);
  const token = "one-time-password-setup-token-that-is-long-enough";

  await assert.rejects(
    () => service.completeInitialPasswordSetup({ token, password: "ValidPassword1!" }),
    (error: unknown) => error instanceof Error && "errorCode" in error
      && (error as { errorCode?: string }).errorCode === "INITIAL_PASSWORD_SETUP_INVALID",
  );
  assert.equal(repository.passwordSetupCall?.tokenHash, createHash("sha256").update(token).digest("hex"));
});

test("valid password setup stores a hash and passes the one-time token hash to the repository", async () => {
  const repository = new FakeAuthRepository();
  repository.passwordSetupResult = true;
  const service = createService(repository);
  const token = "valid-one-time-password-setup-token-long-enough";
  const password = "ValidPassword1!";

  await service.completeInitialPasswordSetup({ token, password });

  assert.equal(repository.passwordSetupCall?.tokenHash, createHash("sha256").update(token).digest("hex"));
  assert.ok(repository.passwordSetupCall);
  assert.equal(await bcrypt.compare(password, repository.passwordSetupCall.passwordHash), true);
});

test("public OTP verification failures do not distinguish unknown, verified, and unverified email addresses", async () => {
  const repository = new FakeAuthRepository();
  const service = createService(repository);

  const captureFailure = async () => {
    let failure: unknown;
    try {
      await service.verifyEmail({ email: "member@example.com", otp: "000000" });
    } catch (error) {
      failure = error;
    }
    assert.ok(failure instanceof AppError);
    return {
      statusCode: failure.statusCode,
      errorCode: failure.errorCode,
      message: failure.message,
    };
  };

  repository.user = null;
  const unknown = await captureFailure();

  repository.user = createUser({ emailVerified: true, emailVerifiedAt: new Date() });
  const verified = await captureFailure();

  repository.user = createUser();
  const unverifiedWithoutOtp = await captureFailure();

  assert.deepEqual(unknown, verified);
  assert.deepEqual(verified, unverifiedWithoutOtp);
});

