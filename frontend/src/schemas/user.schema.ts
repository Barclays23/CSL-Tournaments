import { z } from "zod";
import { emailBase, mobileBase, optionalMobile } from "@/schemas/common.schema";

/**
 * Canonical User field validators.
 * Registration, Profile and Admin User forms must compose these same schemas.
 */
export const userNameBase = z
  .string()
  .trim()
  .min(1, "Full name is required")
  .min(5, "Full name must contain at least 5 characters")
  .max(20, "Name cannot exceed 20 characters")
  .regex(
    /^[\\p{L}\\p{M}]+(?:[ .'-][\\p{L}\\p{M}]+)*\\.?$/u,
    "Enter a real name using letters. (spaces, dots, apostrophes and hyphens are allowed)",
  );

export const userEmailBase = emailBase;
export const userMobileBase = mobileBase;
export const optionalUserMobileBase = optionalMobile;

export const userUsernameBase = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, "Use 3–30 letters, numbers or underscores");

export const optionalUserUsernameBase = z
  .string()
  .trim()
  .toLowerCase()
  .max(30, "Username cannot exceed 30 characters")
  .refine(
    (value) => !value || /^[a-z0-9_]{3,30}$/.test(value),
    "Use 3–30 letters, numbers or underscores",
  )
  .transform((value) => value || null);

export const userPasswordBase = z
  .string()
  .min(1, "Password is required")
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password cannot exceed 128 characters")
  .regex(/[a-z]/, "Include at least one lowercase letter")
  .regex(/[A-Z]/, "Include at least one uppercase letter")
  .regex(/\\d/, "Include at least one number")
  .regex(/[^\\p{L}\\p{N}\\s]/u, "Include at least one special character");

export const userFormSchema = z.object({
  name: userNameBase,
  email: userEmailBase,
  mobile: optionalUserMobileBase,
  username: optionalUserUsernameBase,
  password: z.union([userPasswordBase, z.literal("")]).optional(),
  role: z.enum(["user", "admin"]),
  status: z.enum(["active", "blocked"]),
});
export type UserFormValues = z.infer<typeof userFormSchema>;

export const userProfileSchema = z.object({
  name: userNameBase,
  email: userEmailBase,
  mobile: userMobileBase,
});
export type UserProfileValues = z.infer<typeof userProfileSchema>;
