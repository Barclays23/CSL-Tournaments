import assert from "node:assert/strict";
import test from "node:test";
import { organizingCommitteeCreateSchema, organizingCommitteeUpdateSchema } from "./organizingCommittee.schema.js";

const validUserRef = "507f1f77bcf86cd799439011";

test("organizing committee create applies the default designation and status", () => {
  const result = organizingCommitteeCreateSchema.safeParse({ userRef: validUserRef });
  assert.equal(result.success, true);
  if (!result.success) return;
  assert.equal(result.data.designation, "Committee Member");
  assert.equal(result.data.displayOrder, 0);
  assert.equal(result.data.status, "active");
});

test("organizing committee requires a valid existing User ObjectId", () => {
  assert.equal(organizingCommitteeCreateSchema.safeParse({ userRef: "not-an-id" }).success, false);
  assert.equal(organizingCommitteeCreateSchema.safeParse({ userRef: validUserRef, designation: "A" }).success, false);
});

test("organizing committee update rejects an empty patch", () => {
  assert.equal(organizingCommitteeUpdateSchema.safeParse({}).success, false);
  assert.equal(organizingCommitteeUpdateSchema.safeParse({ designation: "General Secretary" }).success, true);
});
