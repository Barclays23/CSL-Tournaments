import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { OrganizingCommitteeService } from "./organizingCommittee.service.js";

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
    findByUserRef: async () => null,
    create: async () => { created = true; throw new Error("create must not run"); },
  } as never);

  await assert.rejects(
    () => service.create({ userRef: String(userRef) } as never),
    (error: unknown) => error instanceof AppError && error.errorCode === "USER_BLOCKED",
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
    findByUserRef: async () => null,
    update: async () => { throw new Error("update must not run"); },
  } as never);

  await assert.rejects(
    () => service.update(String(recordId), { userRef: String(blockedUserRef) } as never),
    (error: unknown) => error instanceof AppError && error.errorCode === "USER_BLOCKED",
  );
});
