import test from "node:test";
import assert from "node:assert/strict";
import { registrationSchema, verifyEmailSchema } from "./auth.schema.js";

const validRegistration = {
  name: "Test User",
  email: "Test.User@example.com",
  mobile: "+91 98765 43210",
  password: "StrongPass1!",
  confirmPassword: "StrongPass1!",
};

test("registration schema normalizes email and Indian mobile number", () => {
  const parsed = registrationSchema.parse(validRegistration);
  assert.equal(parsed.email, "test.user@example.com");
  assert.equal(parsed.mobile, "9876543210");
});

test("registration schema accepts real-name punctuation and Unicode letters", () => {
  for (const name of ["Anne-Marie O'Neil", "Sajeer M.", "José García", "മുഹമ്മദ് സാജിർ"]) {
    assert.equal(registrationSchema.safeParse({ ...validRegistration, name }).success, true, name);
  }
});

test("registration schema rejects numbers and unwanted characters in names", () => {
  for (const name of ["Sajeer123", "John@", "Test_User", "John!! Doe", "John  Doe", "John--Doe"]) {
    assert.equal(registrationSchema.safeParse({ ...validRegistration, name }).success, false, name);
  }
});

test("registration schema rejects mismatched passwords", () => {
  const parsed = registrationSchema.safeParse({ ...validRegistration, confirmPassword: "OtherPass2!" });
  assert.equal(parsed.success, false);
  if (!parsed.success) {
    assert.ok(parsed.error.issues.some((issue) => issue.path[0] === "confirmPassword"));
  }
});

test("registration password requires uppercase, lowercase, number and special character", () => {
  const invalidPasswords = ["weakpass1!", "WEAKPASS1!", "WeakPass!!", "WeakPass1", "Weak Pass1 "];
  for (const password of invalidPasswords) {
    assert.equal(
      registrationSchema.safeParse({ ...validRegistration, password, confirmPassword: password }).success,
      false,
      password,
    );
  }
  assert.equal(registrationSchema.safeParse(validRegistration).success, true);
});

test("verification schema accepts only six numeric digits", () => {
  assert.equal(verifyEmailSchema.safeParse({ email: "user@example.com", otp: "012345" }).success, true);
  assert.equal(verifyEmailSchema.safeParse({ email: "user@example.com", otp: "12A45" }).success, false);
  assert.equal(verifyEmailSchema.safeParse({ email: "user@example.com", otp: "12345" }).success, false);
});
