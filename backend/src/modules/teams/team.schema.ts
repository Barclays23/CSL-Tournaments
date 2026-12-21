import { z } from "zod";
import { assetSchema, teamNameBase } from "../../shared/schemas/common.schema.js";

const teamAssetSchema = assetSchema.nullable();

export const teamCreateSchema = z.object({
  name: teamNameBase,
  shortName: z.string().trim().max(8).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  logo: teamAssetSchema.optional(),
  poster: teamAssetSchema.optional(),
  status: z.enum(["active", "inactive"]).default("active"),
}).strict();

export const teamUpdateSchema = teamCreateSchema.partial().strict().refine(
  (value) => Object.keys(value).length > 0,
  "At least one team field is required",
);

export const teamQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(80).optional(),
  status: z.enum(["active", "inactive"]).optional(),
}).strict();
