import assert from "node:assert/strict";
import test from "node:test";
import { userProfileSchema } from "./user.schema.js";

const validProfile = {
  name: "CSL Member",
  email: "Member@Example.com",
  mobile: "9876543210",
};

test("profile form schema normalizes a valid email address", () => {
  const parsed = userProfileSchema.parse(validProfile);
  assert.equal(parsed.email, "member@example.com");
});

test("profile form schema rejects invalid email addresses before submission", () => {
  for (const email of ["", "not-an-email", "@example.com", "member@"]) {
    assert.equal(userProfileSchema.safeParse({ ...validProfile, email }).success, false, email);
  }
});
