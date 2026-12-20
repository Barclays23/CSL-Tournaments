import assert from "node:assert/strict";
import test from "node:test";
import { getAdminRouteAccess } from "./adminRouteAccess.js";

test("waits for the current-user request before deciding admin access", () => {
  assert.equal(getAdminRouteAccess(null, true), "loading");
});

test("allows an authenticated administrator whose email is verified", () => {
  assert.equal(getAdminRouteAccess({ role: "admin", emailVerified: true }, false), "allowed");
});

test("requires email verification before an administrator can access admin routes", () => {
  assert.equal(getAdminRouteAccess({ role: "admin", emailVerified: false }, false), "verification-required");
});

test("requires email verification when an administrator has no verified status", () => {
  assert.equal(getAdminRouteAccess({ role: "admin" }, false), "verification-required");
});

test("requires login when there is no authenticated user", () => {
  assert.equal(getAdminRouteAccess(null, false), "login-required");
});

test("rejects a signed-in non-admin account from admin routes", () => {
  assert.equal(getAdminRouteAccess({ role: "user", emailVerified: true }, false), "admin-required");
});
