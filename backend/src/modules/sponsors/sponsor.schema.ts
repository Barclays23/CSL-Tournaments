import { z } from "zod";
import {
  assetSchema,
  nameBase,
  optionalEmail,
  optionalMobile,
  optionalUrl,
} from "../../shared/schemas/common.schema.js";

export const sponsorCreateSchema = z.object({
  name: nameBase,
  logo: assetSchema.nullable().optional(),
  tier: z.string().trim().max(40).nullable().optional(),
  website: optionalUrl,
  contactPerson: z.string().trim().max(80).nullable().optional(),
  contactMobile: optionalMobile,
  email: optionalEmail,
  displayOrder: z.coerce.number().int().min(0).max(10000).optional(),
  notes: z.string().trim().max(400).nullable().optional(),
  status: z.enum(["active", "inactive"]).default("active"),
}).strict();

export const sponsorUpdateSchema = sponsorCreateSchema.partial().strict().refine(
  (value) => Object.keys(value).length > 0,
  "At least one sponsor field is required",
);
export const getSponsorsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["active", "inactive"]).optional(),
}).strict();
