import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";

const { UserRepository } = await import("./user.repository.js");
const { UserModel } = await import("./user.model.js");

test("initial password setup atomically requires an unexpired token and consumes it once", async () => {
  const repository = new UserRepository();
  const now = new Date("2026-12-20T10:00:00.000Z");
  const tokenHash = "a".repeat(64);
  const passwordHash = "bcrypt-password-hash";
  const model = UserModel as unknown as { findOneAndUpdate: (...args: unknown[]) => unknown };
  const original = model.findOneAndUpdate;
  let captured: unknown[] = [];
  const chain = {
    select() { return this; },
    lean() { return this; },
    async exec() { return { _id: new Types.ObjectId() }; },
  };

  model.findOneAndUpdate = (...args: unknown[]) => {
    captured = args;
    return chain;
  };

  try {
    const completed = await repository.completeInitialPasswordSetup(tokenHash, passwordHash, now);
    assert.equal(completed, true);

    const [filter, update, options] = captured as [
      { initialPasswordSetupTokenHash: string; initialPasswordSetupExpiresAt: { $gt: Date } },
      { $set: { passwordHash: string; emailVerified: boolean; emailVerifiedAt: Date }; $unset: Record<string, number> },
      { returnDocument: string; runValidators: boolean },
    ];
    assert.equal(filter.initialPasswordSetupTokenHash, tokenHash);
    assert.equal(filter.initialPasswordSetupExpiresAt.$gt, now);
    assert.equal(update.$set.passwordHash, passwordHash);
    assert.equal(update.$set.emailVerified, true);
    assert.equal(update.$set.emailVerifiedAt, now);
    assert.deepEqual(update.$unset, {
      initialPasswordSetupTokenHash: 1,
      initialPasswordSetupExpiresAt: 1,
    });
    assert.deepEqual(options, { returnDocument: "after", runValidators: true });
  } finally {
    model.findOneAndUpdate = original;
  }
});

test("bootstrap administrator repository creates a verified account with a valid timestamp", async () => {
  const repository = new UserRepository();
  const model = UserModel as unknown as { create: (input: unknown) => Promise<{ _id: Types.ObjectId }> };
  const originalCreate = model.create;
  const createdId = new Types.ObjectId();
  const capturedInput: Record<string, unknown> = {};
  const savedUser = { _id: createdId, email: "bootstrap.admin@example.com", role: "admin" } as never;

  repository.findUserById = async () => savedUser;
  model.create = async (input) => {
    Object.assign(capturedInput, input as Record<string, unknown>);
    return { _id: createdId };
  };

  try {
    const created = await repository.createAdminUser({
      name: "Bootstrap Administrator",
      email: "bootstrap.admin@example.com",
      passwordHash: "bootstrap-password-hash",
    } as never);

    assert.equal(String((created as { _id: Types.ObjectId })._id), String(createdId));
    assert.ok(Object.keys(capturedInput).length > 0);
    assert.equal(capturedInput.role, "admin");
    assert.equal(capturedInput.emailVerified, true);
    assert.ok(capturedInput.emailVerifiedAt instanceof Date);
  } finally {
    model.create = originalCreate;
  }
});

