import { z } from "zod";
import {
  assetSchema,
  optionalContactMobile,
  optionalEmail,
} from "../../shared/schemas/common.schema.js";

const organizerAssetSchema = assetSchema.strict().nullable();

const fields = {
  name: z.string().trim().min(2).max(80),
  title: z.string().trim().min(2).max(80),
  mobile: optionalContactMobile,
  email: optionalEmail,
  profilePic: organizerAssetSchema.optional(),
  displayOrder: z.coerce.number().int().min(0).max(10000).optional(),
  status: z.union([z.enum(["active", "inactive"]), z.literal("")]).optional().transform((value) => value || undefined),
  notes: z.string().trim().max(1000).nullable().optional(),
};

export const organizerCreateSchema = z.object({
  ...fields,
  displayOrder: z.coerce.number().int().min(0).max(10000).default(0),
  status: z.enum(["active", "inactive"]).default("active"),
}).strict();

export const organizerUpdateSchema = z.object({
  name: fields.name.optional(),
  title: fields.title.optional(),
  mobile: fields.mobile,
  email: fields.email,
  profilePic: organizerAssetSchema.optional(),
  displayOrder: fields.displayOrder,
  status: fields.status,
  notes: fields.notes,
}).strict().refine((value) => Object.keys(value).length > 0, "At least one organizer field is required");

export const organizerQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(80).optional(),
  title: z.string().trim().max(80).optional(),
  status: z.union([z.enum(["active", "inactive"]), z.literal("")]).optional().transform((value) => value || undefined),
}).strict();
