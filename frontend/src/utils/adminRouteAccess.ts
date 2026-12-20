import type { AdminUser } from "../types/auth.types.js";

export type AdminRouteAccess = "loading" | "allowed" | "login-required" | "admin-required";

type AdminRouteUser = Pick<AdminUser, "role" | "emailVerified"> | null;

/**
 * Admin route access depends on an active authenticated administrator role.
 * Email verification is required for prediction access, not admin operations.
 */
export function getAdminRouteAccess(user: AdminRouteUser, isLoading: boolean): AdminRouteAccess {
  if (isLoading) return "loading";
  if (!user) return "login-required";
  return user.role === "admin" ? "allowed" : "admin-required";
}
