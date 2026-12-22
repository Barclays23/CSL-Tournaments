import { z } from "zod";
import {
  assetSchema,
  emailBase,
  mobileBase,
  optionalMobile,
} from "../../shared/schemas/common.schema.js";

/**
 * Canonical User field validators.
 * Auth registration, Profile updates and Admin User management compose these schemas.
 */
export const userDateOfBirthSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date of birth")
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
  }, "User must be at least 13 years old and no older than 120 years")
  .transform((value) => new Date(value + "T00:00:00.000Z"));

export const userNameSchema = z
  .string()
  .trim()
  .min(1, "Full name is required")
  .min(5, "Full name must contain at least 5 characters")
  .max(20, "Name cannot exceed 20 characters")
  .regex(
    /^[\p{L}\p{M}]+(?:[ .'-][\p{L}\p{M}]+)*\.?$/u,
    "Enter a real name using letters. (spaces, dots, apostrophes and hyphens are allowed)",
  );

export const optionalUserNameSchema = userNameSchema.optional();
export const userEmailSchema = emailBase;
export const optionalUserEmailSchema = userEmailSchema.optional();
export const userMobileSchema = mobileBase;
export const optionalUserMobileSchema = optionalMobile;

export const userUsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, "Use 3–30 letters, numbers or underscores");

const optionalUserUsernameValueSchema = z
  .union([z.string(), z.null()])
  .transform((value) => typeof value === "string" ? value.trim().toLowerCase() : "")
  .refine(
    (value) => !value || /^[a-z0-9_]{3,30}$/.test(value),
    "Use 3–30 letters, numbers or underscores",
  )
  .transform((value) => value || null);

export const optionalUserUsernameSchema = optionalUserUsernameValueSchema.optional();

export const userPasswordSchema = z
  .string()
  .min(1, "Password is required")
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password cannot exceed 128 characters")
  .regex(/[a-z]/, "Include at least one lowercase letter")
  .regex(/[A-Z]/, "Include at least one uppercase letter")
  .regex(/\d/, "Include at least one number")
  .regex(/[^\p{L}\p{N}\s]/u, "Include at least one special character");

const userAssetSchema = assetSchema.strict().nullable();

const userFields = {
  name: userNameSchema,
  email: userEmailSchema,
  mobile: optionalUserMobileSchema,
  dateOfBirth: userDateOfBirthSchema,
  username: optionalUserUsernameSchema,
  profilePic: userAssetSchema.optional(),
};

export const userCreateSchema = z.object({
  ...userFields,
  role: z.enum(["user", "admin"]).default("user"),
  status: z.enum(["active", "blocked"]).default("active"),
}).strict();

export const userUpdateSchema = z.object({
  name: optionalUserNameSchema,
  email: optionalUserEmailSchema,
  mobile: optionalUserMobileSchema,
  dateOfBirth: userDateOfBirthSchema.optional(),
  username: optionalUserUsernameSchema,
  profilePic: userAssetSchema.optional(),
  password: userPasswordSchema.optional(),
  role: z.union([z.enum(["user", "admin"]), z.literal("")]).optional().transform((value) => value || undefined),
  status: z.union([z.enum(["active", "blocked"]), z.literal("")]).optional().transform((value) => value || undefined),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one user field is required");

export const myProfileUpdateSchema = z.object({
  name: userNameSchema,
  email: userEmailSchema,
  mobile: userMobileSchema,
  dateOfBirth: userDateOfBirthSchema,
  profilePic: userAssetSchema.optional(),
}).strict();

export const userStatusSchema = z.object({ status: z.enum(["active", "blocked"]) }).strict();

export const userQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(80).optional(),
  role: z.union([z.enum(["user", "admin"]), z.literal("")]).optional().transform((value) => value || undefined),
  status: z.union([z.enum(["active", "blocked"]), z.literal("")]).optional().transform((value) => value || undefined),
  availableForCommittee: z.enum(["true", "false"]).optional().transform((value) => value === undefined ? undefined : value === "true"),
}).strict();
