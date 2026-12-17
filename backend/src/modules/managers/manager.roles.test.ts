import assert from "node:assert/strict";
import test from "node:test";
import { MANAGEMENT_ROLE_GROUPS, MANAGEMENT_ROLE_VALUES } from "./manager.roles.js";
import { managerCreateSchema, managerQuerySchema, managerUpdateSchema } from "./manager.schema.js";

const createBase = {
  name: "Test Personnel",
  mobile: "9847012345",
  status: "active" as const,
};

test("management role catalogue contains all six grouped categories without duplicate values", () => {
  assert.equal(MANAGEMENT_ROLE_GROUPS.length, 6);
  assert.equal(new Set(MANAGEMENT_ROLE_VALUES).size, MANAGEMENT_ROLE_VALUES.length);
  assert.ok(MANAGEMENT_ROLE_GROUPS.some((group) => group.category === "Coaching Staff"));
  assert.ok(MANAGEMENT_ROLE_VALUES.includes("Team Manager"));
  assert.ok(MANAGEMENT_ROLE_VALUES.includes("Youth / Academy Coach"));
});

test("manager create schema accepts every catalogue role and requires a supported position", () => {
  for (const role of MANAGEMENT_ROLE_VALUES) {
    const result = managerCreateSchema.safeParse({ ...createBase, role });
    assert.equal(result.success, true, result.success ? role : JSON.stringify(result.error.issues));
  }
  assert.equal(managerCreateSchema.safeParse({ ...createBase, role: "Unlisted role" }).success, false);
  assert.equal(managerCreateSchema.safeParse(createBase).success, false);
});

test("manager update schema rejects unsupported new roles but permits profile updates that leave legacy roles unchanged", () => {
  assert.equal(managerUpdateSchema.safeParse({ role: "Unlisted role" }).success, false);
  assert.equal(managerUpdateSchema.safeParse({ role: "Head Coach" }).success, true);
  assert.equal(managerUpdateSchema.safeParse({ status: "inactive" }).success, true);
});


test("manager query schema accepts name/mobile, default-team, position and status filters", () => {
  const valid = managerQuerySchema.safeParse({
    page: "2",
    limit: "12",
    search: "Sajeer",
    status: "active",
    defaultTeamRef: "6af7020e0b6d06e8dc213fa2",
    role: "Team Manager",
  });
  assert.equal(valid.success, true);

  assert.equal(managerQuerySchema.safeParse({ defaultTeamRef: "none", role: "none" }).success, true);
  assert.equal(managerQuerySchema.safeParse({ defaultTeamRef: "not-an-object-id" }).success, false);
  assert.equal(managerQuerySchema.safeParse({ role: "x".repeat(61) }).success, false);
});
