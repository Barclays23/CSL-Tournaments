import assert from "node:assert/strict";
import test from "node:test";
import { profileEmailSchema } from "./email.schema.js";

test("profile email schema normalizes a valid email address", () => {
  assert.equal(profileEmailSchema.parse(" Member@Example.com "), "member@example.com");
});

test("profile email schema rejects blank and malformed email addresses", () => {
  for (const email of ["", "not-an-email", "@example.com", "member@"]) {
    assert.equal(profileEmailSchema.safeParse(email).success, false, email);
  }
});
