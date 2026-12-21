import { z } from "zod";

const mobileSchema = z.string().trim().min(7).max(20)
  .regex(/^\+?[0-9()\s-]+$/, "Enter a valid mobile number")
  .transform((value) => value.replace(/[()\s-]/g, "")).nullable().optional();
const usernameSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/).nullable().optional();
const assetSchema = z.object({ url: z.url(), publicId: z.string().min(1) }).strict().nullable();

const userFields = {
  name: z.string().trim().min(2).max(80),
  email: z.email().trim().toLowerCase(),
  mobile: mobileSchema,
  username: usernameSchema,
  profilePic: assetSchema.optional(),
};

export const userCreateSchema = z.object({
  ...userFields,
  role: z.enum(["user", "admin"]).default("user"),
  status: z.enum(["active", "blocked"]).default("active"),
}).strict();

export const userUpdateSchema = z.object({
  name: userFields.name.optional(),
  email: userFields.email.optional(),
  mobile: mobileSchema,
  username: usernameSchema,
  profilePic: assetSchema.optional(),
  password: z.string().min(10).max(128).optional(),
  role: z.union([z.enum(["user", "admin"]), z.literal("")]).optional().transform((value) => value || undefined),
  status: z.union([z.enum(["active", "blocked"]), z.literal("")]).optional().transform((value) => value || undefined),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one user field is required");

const profileMobileSchema = z.string().trim().min(1).max(20)
  .transform((value) => value.replace(/[\s()-]/g, ""))
  .refine((value) => /^(?:\+91)?[6-9]\d{9}$/.test(value), "Enter a valid 10-digit Indian mobile number")
  .transform((value) => value.startsWith("+91") ? value.slice(3) : value);

export const myProfileUpdateSchema = z.object({
  name: z.string().trim().min(2, "Name must contain at least 2 characters").max(80),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  mobile: profileMobileSchema,
  profilePic: assetSchema.optional(),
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
