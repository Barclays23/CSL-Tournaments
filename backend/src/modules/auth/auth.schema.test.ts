import test from "node:test";
import assert from "node:assert/strict";
import { registrationSchema, verifyEmailSchema } from "./auth.schema.js";

const validRegistration = {
  name: "Test User",
  email: "Test.User@example.com",
  mobile: "+91 98765 43210",
  password: "StrongPass1",
  confirmPassword: "StrongPass1",
};

test("registration schema normalizes email and Indian mobile number", () => {
  const parsed = registrationSchema.parse(validRegistration);
  assert.equal(parsed.email, "test.user@example.com");
  assert.equal(parsed.mobile, "9876543210");
});

test("registration schema rejects mismatched passwords", () => {
  const parsed = registrationSchema.safeParse({ ...validRegistration, confirmPassword: "OtherPass2" });
  assert.equal(parsed.success, false);
  if (!parsed.success) {
    assert.ok(parsed.error.issues.some((issue) => issue.path[0] === "confirmPassword"));
  }
});

test("registration schema enforces password strength", () => {
  assert.equal(registrationSchema.safeParse({ ...validRegistration, password: "weakpass", confirmPassword: "weakpass" }).success, false);
});

test("verification schema accepts only six numeric digits", () => {
  assert.equal(verifyEmailSchema.safeParse({ email: "user@example.com", otp: "012345" }).success, true);
  assert.equal(verifyEmailSchema.safeParse({ email: "user@example.com", otp: "12A45" }).success, false);
  assert.equal(verifyEmailSchema.safeParse({ email: "user@example.com", otp: "12345" }).success, false);
});
