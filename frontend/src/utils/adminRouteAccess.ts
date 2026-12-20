import type { AdminUser } from "../types/auth.types.js";

export type AdminRouteAccess =
  | "loading"
  | "allowed"
  | "login-required"
  | "verification-required"
  | "admin-required";

type AdminRouteUser = Pick<AdminUser, "role" | "emailVerified"> | null;

/**
 * The admin panel requires both an administrator role and a verified email.
 * This is separate from the prediction-specific verification checks.
 */
export function getAdminRouteAccess(user: AdminRouteUser, isLoading: boolean): AdminRouteAccess {
  if (isLoading) return "loading";
  if (!user) return "login-required";
  if (user.role !== "admin") return "admin-required";
  return user.emailVerified === true ? "allowed" : "verification-required";
}
