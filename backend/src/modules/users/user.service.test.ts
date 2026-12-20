import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import type { UserEntity } from "./user.types.js";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/csl-test";
process.env.JWT_SECRET ||= "test-jwt-secret-that-is-at-least-32-characters-long";
process.env.ADMIN_MOBILE = "9876543210";
process.env.ADMIN_EMAIL = "bootstrap.admin@example.com";
process.env.ADMIN_PASSWORD = "BootstrapPassword1!";
process.env.ADMIN_USERNAME = "";

const { UserService } = await import("./user.service.js");

function admin(email = "bootstrap.admin@example.com"): UserEntity {
  return {
    _id: new Types.ObjectId(),
    name: "Bootstrap Administrator",
    email,
    mobile: "9876543210",
    username: null,
    passwordHash: "existing-password-hash",
    role: "admin",
    profilePic: null,
    status: "active",
    lastLoginAt: null,
    emailVerified: false,
    emailVerifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

class FakeUserRepository {
  existing: UserEntity | null = null;
  created: unknown = null;
  verifiedEmail: string | null = null;
  verifiedAt: Date | null = null;

  async findUserByEmail(_email: string) { return this.existing; }
  async findUserById(userId: string) { return this.existing && String(this.existing._id) === userId ? this.existing : null; }
  async findUserByUsername(_username: string) { return null; }
  async findUserByMobile(_mobile: string) { return null; }
  async createAdminUser(input: unknown) { this.created = input; return admin(); }
  async markBootstrapAdminEmailVerified(email: string, at: Date) {
    this.verifiedEmail = email;
    this.verifiedAt = at;
  }
  async updateUser(userId: string, update: Partial<{ name: string; mobile: string; profilePic: null }>) {
    if (!this.existing || String(this.existing._id) !== userId) return null;
    Object.assign(this.existing, update);
    return this.existing;
  }
}

function createService(repository: FakeUserRepository) {
  return new UserService(repository as never, {} as never);
}

test("bootstrap creates the configured initial administrator through the trusted admin repository path", async () => {
  const repository = new FakeUserRepository();

  await createService(repository).createInitialAdmin();

  assert.ok(repository.created);
  assert.equal((repository.created as { email: string }).email, "bootstrap.admin@example.com");
});

test("bootstrap repairs verification only for an existing administrator at the configured email", async () => {
  const repository = new FakeUserRepository();
  repository.existing = admin();

  await createService(repository).createInitialAdmin();

  assert.equal(repository.verifiedEmail, "bootstrap.admin@example.com");
  assert.ok(repository.verifiedAt instanceof Date);
  assert.equal(repository.created, null);
});

test("bootstrap refuses to promote or verify a non-admin account at the configured email", async () => {
  const repository = new FakeUserRepository();
  repository.existing = { ...admin(), role: "user" };

  await assert.rejects(
    () => createService(repository).createInitialAdmin(),
    (error: unknown) => error instanceof Error && "errorCode" in error
      && (error as { errorCode?: string }).errorCode === "BOOTSTRAP_ADMIN_EMAIL_CONFLICT",
  );
  assert.equal(repository.verifiedEmail, null);
  assert.equal(repository.created, null);
});

test("an active unverified user can update permitted profile fields without verifying first", async () => {
  const repository = new FakeUserRepository();
  repository.existing = { ...admin(), role: "user", emailVerified: false, emailVerifiedAt: null };
  const userId = String(repository.existing._id);

  const updated = await createService(repository).updateMyProfile(userId, {
    name: "Updated Member",
    mobile: "9876543210",
  });

  assert.equal(updated.name, "Updated Member");
  assert.equal(updated.emailVerified, false);
});
