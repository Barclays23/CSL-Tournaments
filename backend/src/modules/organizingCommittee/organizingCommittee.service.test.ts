import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { OrganizingCommitteeService } from "./organizingCommittee.service.js";

test("committee creation succeeds for an active linked User", async () => {
  const userRef = new Types.ObjectId();
  const recordId = new Types.ObjectId();
  const now = new Date();
  const activeUser = {
    _id: userRef,
    name: "Active User",
    email: "active@example.com",
    mobile: null,
    profilePic: null,
    status: "active" as const,
  };
  const service = new OrganizingCommitteeService({
    findUserById: async () => activeUser,
    findByUserRef: async () => false,
    create: async () => ({
      _id: recordId,
      userRef,
      designation: "Committee Member",
      displayOrder: 0,
      status: "active",
      notes: null,
      createdAt: now,
      updatedAt: now,
      user: activeUser,
    }),
  } as never);

  const result = await service.create({ userRef: String(userRef) } as never);

  assert.equal(result._id, String(recordId));
  assert.equal(result.userRef, String(userRef));
  assert.equal(result.user.name, activeUser.name);
});

test("committee creation rejects a blocked linked User", async () => {
  const userRef = new Types.ObjectId();
  let created = false;
  const service = new OrganizingCommitteeService({
    findUserById: async () => ({
      _id: userRef,
      name: "Blocked User",
      email: "blocked@example.com",
      mobile: null,
      profilePic: null,
      status: "blocked",
    }),
    findByUserRef: async () => false,
    create: async () => { created = true; throw new Error("create must not run"); },
  } as never);

  await assert.rejects(
    () => service.create({ userRef: String(userRef) } as never),
    (error: unknown) => error instanceof AppError && error.errorCode === "USER_BLOCKED",
  );
  assert.equal(created, false);
});

test("committee creation returns USER_NOT_FOUND when the linked User does not exist", async () => {
  const userRef = new Types.ObjectId();
  let created = false;
  const service = new OrganizingCommitteeService({
    findUserById: async () => null,
    findByUserRef: async () => false,
    create: async () => { created = true; throw new Error("create must not run"); },
  } as never);

  await assert.rejects(
    () => service.create({ userRef: String(userRef) } as never),
    (error: unknown) => error instanceof AppError && error.errorCode === "USER_NOT_FOUND",
  );
  assert.equal(created, false);
});

test("committee User reassignment rejects a blocked linked User", async () => {
  const recordId = new Types.ObjectId();
  const existingUserRef = new Types.ObjectId();
  const blockedUserRef = new Types.ObjectId();
  const service = new OrganizingCommitteeService({
    findById: async () => ({
      _id: recordId,
      userRef: existingUserRef,
    }),
    findUserById: async () => ({
      _id: blockedUserRef,
      name: "Blocked Replacement",
      email: "replacement@example.com",
      mobile: null,
      profilePic: null,
      status: "blocked",
    }),
    findByUserRef: async () => false,
    update: async () => { throw new Error("update must not run"); },
  } as never);

  await assert.rejects(
    () => service.update(String(recordId), { userRef: String(blockedUserRef) } as never),
    (error: unknown) => error instanceof AppError && error.errorCode === "USER_BLOCKED",
  );
});
