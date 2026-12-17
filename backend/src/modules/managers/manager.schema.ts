import { z } from "zod";
import { MANAGEMENT_ROLE_VALUES } from "./manager.roles.js";
import {
  assetSchema,
  mobileBase,
  nameBase,
  optionalDate,
  optionalEmail,
} from "../../shared/schemas/common.schema.js";

const managerRoleSchema = z.enum(MANAGEMENT_ROLE_VALUES, {
  error: "Select a valid management position",
});

const managerBaseSchema = z.object({
  name: nameBase,
  mobile: mobileBase,
  email: optionalEmail.optional(),
  dateOfBirth: optionalDate.optional(),
  role: managerRoleSchema.optional(),
  profilePic: assetSchema.nullable().optional(),
  defaultTeamRef: z.string().regex(/^[a-fA-F0-9]{24}$/, "Select a valid default team").nullable().optional(),
  status: z.enum(["active", "inactive"], {
    error: "Select a valid manager status",
  }),
});

export const managerCreateSchema = managerBaseSchema
  .extend({
    role: managerRoleSchema,
    status: z.enum(["active", "inactive"]).default("active"),
  })
  .strict();

export const managerUpdateSchema = managerBaseSchema
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one manager field is required",
  });

export const managerQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(40).optional(),
    status: z
      .union([z.enum(["active", "inactive"]), z.literal("")])
      .optional()
      .transform((value) => value || undefined),
    defaultTeamRef: z
      .union([z.string().regex(/^[a-fA-F0-9]{24}$/, "Select a valid default team"), z.literal("none")])
      .optional(),
    role: z.string().trim().max(60).optional(),
  })
  .strict();
