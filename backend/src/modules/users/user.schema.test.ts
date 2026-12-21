import assert from "node:assert/strict";
import test from "node:test";
import { myProfileUpdateSchema, userQuerySchema } from "./user.schema.js";

const validProfile = {
  name: "CSL Member",
  email: "  Member@Example.com  ",
  mobile: "9876543210",
};

test("profile update schema normalizes and accepts a valid email address", () => {
  const parsed = myProfileUpdateSchema.parse(validProfile);
  assert.equal(parsed.email, "member@example.com");
});

test("profile update schema rejects missing, malformed, and blank email addresses", () => {
  for (const email of [undefined, "", "not-an-email", "@example.com", "member@"]) {
    assert.equal(
      myProfileUpdateSchema.safeParse({ ...validProfile, email }).success,
      false,
      String(email),
    );
  }
});

test("profile update schema keeps strict validation for unexpected fields", () => {
  assert.equal(
    myProfileUpdateSchema.safeParse({ ...validProfile, emailVerified: true }).success,
    false,
  );
});


test("user query supports committee-availability filtering", () => {
  assert.equal(userQuerySchema.parse({ availableForCommittee: "true" }).availableForCommittee, true);
  assert.equal(userQuerySchema.parse({ availableForCommittee: "false" }).availableForCommittee, false);
  assert.equal(userQuerySchema.parse({}).availableForCommittee, undefined);
});
