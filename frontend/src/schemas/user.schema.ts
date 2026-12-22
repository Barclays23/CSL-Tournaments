import { z } from "zod";
import { emailBase, mobileBase, optionalMobile } from "./common.schema.js";

/**
 * Canonical User field validators.
 * Registration, Profile and Admin User forms must compose these same schemas.
 */
export const userDateOfBirthBase = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth is required")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }, "Enter a valid date of birth")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const today = new Date();
    let age = today.getUTCFullYear() - year;
    if (today.getUTCMonth() + 1 < month || (today.getUTCMonth() + 1 === month && today.getUTCDate() < day)) age -= 1;
    return age >= 13 && age <= 120;
  }, "User must be at least 13 years old and no older than 120 years");

export const userNameBase = z
  .string()
  .trim()
  .min(1, "Full name is required")
  .min(5, "Full name must contain at least 5 characters")
  .max(20, "Name cannot exceed 20 characters")
  .regex(
    /^[\p{L}\p{M}]+(?:[ .'-][\p{L}\p{M}]+)*\.?$/u,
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
  .regex(/\d/, "Include at least one number")
  .regex(/[^\p{L}\p{N}\s]/u, "Include at least one special character");

export const userFormSchema = z.object({
  name: userNameBase,
  email: userEmailBase,
  mobile: optionalUserMobileBase,
  dateOfBirth: userDateOfBirthBase,
  dateOfBirth: userDateOfBirthBase,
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
  dateOfBirth: userDateOfBirthBase,
  dateOfBirth: userDateOfBirthBase,
});
export type UserProfileValues = z.infer<typeof userProfileSchema>;
