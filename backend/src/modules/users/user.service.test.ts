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
    dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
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
  duplicateEmailUser: UserEntity | null = null;
  created: unknown = null;
  verifiedEmail: string | null = null;
  verifiedAt: Date | null = null;
  hasReferences = false;

  async findUserByEmail(email: string) {
    return [this.existing, this.duplicateEmailUser].find((user) => user?.email === email) ?? null;
  }
  async findUserById(userId: string) { return this.existing && String(this.existing._id) === userId ? this.existing : null; }
  async findUserByUsername(_username: string) { return null; }
  async findUserByMobile(_mobile: string) { return null; }
  async hasUserReferences(_userId: string) { return this.hasReferences; }
  async deleteUserIfUnreferenced(_userId: string) { return !this.hasReferences; }
  async countActiveAdmins() { return 2; }
  async deleteUser(_userId: string) { return true; }
  async createAdminUser(input: unknown) { this.created = input; return admin(); }
  async markBootstrapAdminEmailVerified(email: string, at: Date) {
    this.verifiedEmail = email;
    this.verifiedAt = at;
  }
  async updateUser(userId: string, update: Partial<{
    name: string;
    email: string;
    emailVerified: boolean;
    emailVerifiedAt: Date | null;
    mobile: string;
    dateOfBirth: Date;
    profilePic: null;
  }>) {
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
    email: "member@example.com",
    mobile: "9876543210",
    dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
  });

  assert.equal(updated.name, "Updated Member");
  assert.equal(updated.emailVerified, false);
});

test("a verified user can change their profile email and the new address requires verification", async () => {
  const repository = new FakeUserRepository();
  const previousVerifiedAt = new Date("2026-12-01T10:00:00.000Z");
  repository.existing = {
    ...admin("verified@example.com"),
    role: "user",
    emailVerified: true,
    emailVerifiedAt: previousVerifiedAt,
  };
  const userId = String(repository.existing._id);

  const updated = await createService(repository).updateMyProfile(userId, {
    name: "Updated Member",
    email: "  New.Member@Example.com ",
    mobile: "9876543210",
    dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
  });

  assert.equal(updated.email, "new.member@example.com");
  assert.equal(updated.emailVerified, false);
  assert.equal(repository.existing.emailVerified, false);
  assert.equal(repository.existing.emailVerifiedAt, null);
});

test("changing a profile email to an address used by another account is rejected", async () => {
  const repository = new FakeUserRepository();
  repository.existing = { ...admin("current@example.com"), role: "user" };
  repository.duplicateEmailUser = { ...admin("taken@example.com"), _id: new Types.ObjectId() };

  await assert.rejects(
    () => createService(repository).updateMyProfile(String(repository.existing?._id), {
      name: "Current Member",
      email: "taken@example.com",
      mobile: "9876543210",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
    }),
    (error: unknown) => error instanceof Error && "errorCode" in error
      && (error as { errorCode?: string }).errorCode === "DUPLICATE_EMAIL",
  );

  assert.equal(repository.existing.email, "current@example.com");
});

test("saving an unchanged verified profile email preserves its verification state", async () => {
  const repository = new FakeUserRepository();
  const verifiedAt = new Date("2026-12-02T10:00:00.000Z");
  repository.existing = {
    ...admin("unchanged@example.com"),
    role: "user",
    emailVerified: true,
    emailVerifiedAt: verifiedAt,
  };

  const updated = await createService(repository).updateMyProfile(String(repository.existing._id), {
    name: "Updated Member",
    email: "UNCHANGED@example.com",
    mobile: "9876543210",
    dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
  });

  assert.equal(updated.email, "unchanged@example.com");
  assert.equal(updated.emailVerified, true);
  assert.equal(repository.existing.emailVerifiedAt, verifiedAt);
});


test("a regular admin cannot create another administrator", async () => {
  const repository = new FakeUserRepository();
  await assert.rejects(
    () => createService(repository).createUserByAdmin({
      name: "New Administrator",
      email: "new.admin@example.com",
      role: "admin",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
    }, false),
    (error: unknown) => error instanceof Error && "errorCode" in error
      && (error as { errorCode?: string }).errorCode === "SUPER_ADMIN_REQUIRED",
  );
});

test("a regular admin cannot promote a normal user to administrator", async () => {
  const repository = new FakeUserRepository();
  repository.existing = { ...admin("member@example.com"), role: "user" };
  await assert.rejects(
    () => createService(repository).updateUser(String(repository.existing!._id), { role: "admin" }, "another-admin-id", false),
    (error: unknown) => error instanceof Error && "errorCode" in error
      && (error as { errorCode?: string }).errorCode === "SUPER_ADMIN_REQUIRED",
  );
});

test("a regular admin can delete an unreferenced normal user", async () => {
  const repository = new FakeUserRepository();
  repository.existing = { ...admin("member@example.com"), role: "user" };

  await createService(repository).deleteUser(String(repository.existing._id), "regular-admin-id", false);
});

test("a regular admin cannot delete an administrator account", async () => {
  const repository = new FakeUserRepository();
  repository.existing = admin("another.admin@example.com");

  await assert.rejects(
    () => createService(repository).deleteUser(String(repository.existing!._id), "regular-admin-id", false),
    (error: unknown) => error instanceof Error && "errorCode" in error
      && (error as { errorCode?: string }).errorCode === "SUPER_ADMIN_REQUIRED",
  );
});

test("a regular admin still cannot delete a normal user with existing references", async () => {
  const repository = new FakeUserRepository();
  repository.existing = { ...admin("linked.member@example.com"), role: "user" };
  repository.hasReferences = true;

  await assert.rejects(
    () => createService(repository).deleteUser(String(repository.existing!._id), "regular-admin-id", false),
    (error: unknown) => error instanceof Error && "errorCode" in error
      && (error as { errorCode?: string }).errorCode === "USER_HAS_REFERENCES",
  );
});

test("a regular admin cannot modify the super-admin account", async () => {
  const repository = new FakeUserRepository();
  repository.existing = { ...admin("itsemesajeer@gmail.com"), isSuperAdmin: true };
  await assert.rejects(
    () => createService(repository).updateUser(String(repository.existing!._id), { name: "Changed Name" }, "another-admin-id", false),
    (error: unknown) => error instanceof Error && "errorCode" in error
      && (error as { errorCode?: string }).errorCode === "SUPER_ADMIN_REQUIRED",
  );
});


test("a super admin cannot delete a user who has existing predictions or other linked records", async () => {
  const repository = new FakeUserRepository();
  repository.existing = { ...admin("member@example.com"), role: "user" };
  repository.hasReferences = true;

  await assert.rejects(
    () => createService(repository).deleteUser(String(repository.existing!._id), "super-admin-id", true),
    (error: unknown) => error instanceof Error && "errorCode" in error
      && (error as { errorCode?: string }).errorCode === "USER_HAS_REFERENCES"
      && error.message.includes("predictions")
      && error.message.includes("organizing committee"),
  );
});

test("a super admin can delete a user when no other collection references the account", async () => {
  const repository = new FakeUserRepository();
  repository.existing = { ...admin("member@example.com"), role: "user" };

  await createService(repository).deleteUser(String(repository.existing!._id), "super-admin-id", true);
});
