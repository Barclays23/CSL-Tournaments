import { z } from "zod";

const assetSchema = z.object({
  url: z.url(),
  publicId: z.string().trim().min(1),
}).strict().nullable();

const mobileSchema = z.string().trim().min(7).max(20)
  .regex(/^\+?[0-9()\s-]+$/, "Enter a valid mobile number")
  .transform((value) => value.replace(/[()\s-]/g, "")).nullable().optional();

const fields = {
  name: z.string().trim().min(2).max(100),
  logo: assetSchema.optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  website: z.union([z.url(), z.literal(""), z.null()]).transform((value) => value || null).optional(),
  email: z.union([z.email().trim().toLowerCase(), z.literal(""), z.null()]).transform((value) => value || null).optional(),
  mobile: mobileSchema,
  address: z.string().trim().max(500).nullable().optional(),
  displayOrder: z.coerce.number().int().min(0).max(10000).optional(),
  status: z.enum(["active", "inactive"]).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
};

export const organizingClubCreateSchema = z.object({
  ...fields,
  displayOrder: z.coerce.number().int().min(0).max(10000).default(0),
  status: z.enum(["active", "inactive"]).default("active"),
}).strict();

export const organizingClubUpdateSchema = z.object({
  name: fields.name.optional(),
  logo: assetSchema.optional(),
  description: fields.description,
  website: fields.website,
  email: fields.email,
  mobile: fields.mobile,
  address: fields.address,
  displayOrder: fields.displayOrder,
  status: fields.status,
  notes: fields.notes,
}).strict().refine((value) => Object.keys(value).length > 0, "At least one organizing club field is required");

export const organizingClubQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.union([z.enum(["active", "inactive"]), z.literal("")]).optional().transform((value) => value || undefined),
}).strict();
