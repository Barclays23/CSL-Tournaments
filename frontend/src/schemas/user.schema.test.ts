import assert from "node:assert/strict";
import test from "node:test";
import { registrationFormSchema } from "./auth.schema.js";
import {
  optionalUserMobileBase,
  userEmailBase,
  userFormSchema,
  userMobileBase,
  userNameBase,
  userPasswordBase,
  userDateOfBirthBase,
  userProfileSchema,
  userUsernameBase,
} from "./user.schema.js";

const validUser = {
  name: "Test User",
  email: "Member@Example.com",
  mobile: "9876543210",
  dateOfBirth: "1990-01-01",
};

test("Profile, registration and Admin User forms reuse the same User name schema", () => {
  assert.equal(userProfileSchema.shape.name, userNameBase);
  assert.equal(userProfileSchema.shape.dateOfBirth, userDateOfBirthBase);
  assert.equal(userFormSchema.shape.dateOfBirth, userDateOfBirthBase);
  assert.equal(registrationFormSchema.shape.dateOfBirth, userDateOfBirthBase);
  assert.equal(userFormSchema.shape.name, userNameBase);
  assert.equal(registrationFormSchema.shape.name, userNameBase);
  for (const name of ["Anne-Marie O'Neil", "Sajeer M.", "José García", "മുഹമ്മദ് സാജിർ"]) {
    assert.equal(userNameBase.safeParse(name).success, true, name);
  }
  for (const name of ["HYT6%77%gfdd4$#", "Sajeer123", "John@", "Test_User", "John!! Doe"]) {
    assert.equal(userNameBase.safeParse(name).success, false, name);
    assert.equal(userProfileSchema.safeParse({ ...validUser, name }).success, false, name);
    assert.equal(userFormSchema.safeParse({ ...validUser, name, username: "", password: "", role: "user", status: "active" }).success, false, name);
  }
});

test("User forms reuse one normalized email schema", () => {
  assert.equal(userProfileSchema.shape.email, userEmailBase);
  assert.equal(userFormSchema.shape.email, userEmailBase);
  assert.equal(registrationFormSchema.shape.email, userEmailBase);
  assert.equal(userEmailBase.parse(" Member@Example.com "), "member@example.com");
  for (const email of ["", "not-an-email", "@example.com", "member@"]) {
    assert.equal(userEmailBase.safeParse(email).success, false, email);
  }
});

test("registration, profile and Admin User forms share User mobile rules", () => {
  assert.equal(userProfileSchema.shape.mobile, userMobileBase);
  assert.equal(userFormSchema.shape.mobile, optionalUserMobileBase);
  assert.equal(registrationFormSchema.shape.mobile, userMobileBase);
  assert.equal(userMobileBase.parse("+91 98765 43210"), "9876543210");
  assert.equal(optionalUserMobileBase.parse(""), null);
  assert.equal(optionalUserMobileBase.parse(undefined), undefined);
  assert.equal(userFormSchema.safeParse({ ...validUser, mobile: undefined, username: "", password: "", role: "user", status: "active" }).success, true);
  for (const mobile of ["1234567890", "98765ABC10", "987654321"]) {
    assert.equal(userMobileBase.safeParse(mobile).success, false, mobile);
    assert.equal(optionalUserMobileBase.safeParse(mobile).success, false, mobile);
  }
});

test("User password creation rules are shared by registration and password setup", () => {
  assert.equal(registrationFormSchema.shape.password, userPasswordBase);
  assert.equal(userPasswordBase.safeParse("StrongPass1!").success, true);
  for (const password of ["weakpass1!", "WEAKPASS1!", "WeakPass!!", "WeakPass1", "Weak Pass1 "]) {
    assert.equal(userPasswordBase.safeParse(password).success, false, password);
  }
  assert.equal(
    userFormSchema.safeParse({ ...validUser, username: "", password: "WeakPass1", role: "user", status: "active" }).success,
    false,
  );
});

test("User username validator accepts only 3–30 lowercase letters, numbers and underscores", () => {
  assert.equal(userUsernameBase.safeParse("member_01").success, true);
  for (const username of ["ab", "member name", "member-01", "member@01"]) {
    assert.equal(userUsernameBase.safeParse(username).success, false, username);
  }
});

test("DOB validation rejects future, invalid and out-of-range dates", () => {
  for (const value of ["2999-01-01", "2018-01-01", "1800-01-01", "1990-02-30"]) {
    assert.equal(userDateOfBirthBase.safeParse(value).success, false, value);
  }
  assert.equal(userDateOfBirthBase.safeParse("1990-01-01").success, true);
});
