import assert from "node:assert/strict";
import test from "node:test";
import {
  myProfileUpdateSchema,
  optionalUserMobileSchema,
  optionalUserNameSchema,
  optionalUserEmailSchema,
  userCreateSchema,
  userEmailSchema,
  userMobileSchema,
  userNameSchema,
  userPasswordSchema,
  userUpdateSchema,
  userDateOfBirthSchema,
} from "./user.schema.js";
import { registrationSchema } from "../auth/auth.schema.js";

const validProfile = {
  name: "CSL Member",
  email: "  Member@Example.com  ",
  mobile: "9876543210",
  dateOfBirth: "1990-01-01",
};

test("Profile, registration and Admin User schemas reuse canonical User field validators", () => {
  assert.equal(myProfileUpdateSchema.shape.name, userNameSchema);
  assert.equal(userCreateSchema.shape.name, userNameSchema);
  assert.equal(userUpdateSchema.shape.name, optionalUserNameSchema);
  assert.equal(registrationSchema.shape.name, userNameSchema);
  assert.equal(myProfileUpdateSchema.shape.email, userEmailSchema);
  assert.equal(userCreateSchema.shape.email, userEmailSchema);
  assert.equal(userUpdateSchema.shape.email, optionalUserEmailSchema);
  assert.equal(registrationSchema.shape.email, userEmailSchema);
  assert.equal(myProfileUpdateSchema.shape.mobile, userMobileSchema);
  assert.equal(myProfileUpdateSchema.shape.dateOfBirth, userDateOfBirthSchema);
  assert.equal(userCreateSchema.shape.dateOfBirth, userDateOfBirthSchema);
  assert.equal(registrationSchema.shape.dateOfBirth, userDateOfBirthSchema);
  assert.equal(registrationSchema.shape.mobile, userMobileSchema);
  assert.equal(userCreateSchema.shape.mobile, optionalUserMobileSchema);
});

test("User name validation rejects numbers and symbols in every User write schema", () => {
  for (const name of ["HYT6%77%gfdd4$#", "Sajeer123", "John@", "Test_User", "John!! Doe"]) {
    assert.equal(myProfileUpdateSchema.safeParse({ ...validProfile, name }).success, false, name);
    assert.equal(userCreateSchema.safeParse({ ...validProfile, name, username: null }).success, false, name);
    assert.equal(userUpdateSchema.safeParse({ name }).success, false, name);
    assert.equal(registrationSchema.safeParse({
      ...validProfile, name, password: "StrongPass1!", confirmPassword: "StrongPass1!",
    }).success, false, name);
  }
});

test("User email is normalized and malformed email is rejected consistently", () => {
  assert.equal(myProfileUpdateSchema.parse(validProfile).email, "member@example.com");
  for (const email of [undefined, "", "not-an-email", "@example.com", "member@"]) {
    assert.equal(myProfileUpdateSchema.safeParse({ ...validProfile, email }).success, false, String(email));
    assert.equal(userCreateSchema.safeParse({ ...validProfile, email }).success, false, String(email));
  }
});

test("User mobile schema is shared and normalizes Indian country code", () => {
  assert.equal(myProfileUpdateSchema.parse(validProfile).mobile, "9876543210");
  assert.equal(userMobileSchema.parse("+91 98765 43210"), "9876543210");
  assert.equal(optionalUserMobileSchema.parse(""), null);
  assert.equal(optionalUserMobileSchema.parse(undefined), undefined);
  const partialUpdate = userUpdateSchema.parse({ name: "CSL Member" });
  assert.equal(partialUpdate.mobile, undefined);
  assert.equal(partialUpdate.username, undefined);
  for (const mobile of ["1234567890", "98765ABC10", "987654321"]) {
    assert.equal(userMobileSchema.safeParse(mobile).success, false, mobile);
    assert.equal(optionalUserMobileSchema.safeParse(mobile).success, false, mobile);
  }
});

test("User password strength is the same for account creation and password updates", () => {
  assert.equal(userPasswordSchema.safeParse("StrongPass1!").success, true);
  for (const password of ["weakpass1!", "WEAKPASS1!", "WeakPass!!", "WeakPass1", "Weak Pass1 "]) {
    assert.equal(userPasswordSchema.safeParse(password).success, false, password);
    assert.equal(userUpdateSchema.safeParse({ password }).success, false, password);
  }
});

test("date of birth rejects future, invalid calendar dates and ages outside the allowed range", () => {
  for (const value of ["2999-01-01", "2018-01-01", "1800-01-01", "1990-02-30", "1990-13-01", "19900101"]) {
    assert.equal(userDateOfBirthSchema.safeParse(value).success, false, value);
  }
  const parsed = userDateOfBirthSchema.parse("1990-01-01");
  assert.ok(parsed instanceof Date);
  assert.equal(parsed.toISOString(), "1990-01-01T00:00:00.000Z");
});
