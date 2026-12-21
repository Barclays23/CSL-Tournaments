import { z } from "zod";

const userRefSchema = z.string().regex(/^[a-f0-9]{24}$/i, "Select a valid existing user");

const fields = {
  userRef: userRefSchema,
  designation: z.string().trim().min(2).max(80),
  displayOrder: z.coerce.number().int().min(0).max(10000),
  status: z.enum(["active", "inactive"]),
  notes: z.string().trim().max(1000).nullable(),
};

export const organizingCommitteeCreateSchema = z.object({
  userRef: fields.userRef,
  designation: fields.designation.default("Committee Member"),
  displayOrder: fields.displayOrder.default(0),
  status: fields.status.default("active"),
  notes: fields.notes.optional(),
}).strict();

export const organizingCommitteeUpdateSchema = z.object({
  userRef: fields.userRef.optional(),
  designation: fields.designation.optional(),
  displayOrder: fields.displayOrder.optional(),
  status: fields.status.optional(),
  notes: fields.notes.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one organizing committee field is required");

export const organizingCommitteeQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.union([z.enum(["active", "inactive"]), z.literal("")]).optional().transform((value) => value || undefined),
}).strict();
