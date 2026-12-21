import { z } from "zod";
import { optionalContactMobile, optionalEmail, optionalUrl } from "@/schemas/common.schema";

export const organizingClubFormSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(1000).transform((value) => value || null),
  website: optionalUrl,
  email: optionalEmail,
  mobile: optionalContactMobile,
  address: z.string().trim().max(500).transform((value) => value || null),
  displayOrder: z.coerce.number().int().min(0).max(10000),
  status: z.enum(["active", "inactive"]),
  notes: z.string().trim().max(1000).transform((value) => value || null),
});
export type OrganizingClubFormValues = z.infer<typeof organizingClubFormSchema>;

export const organizingCommitteeFormSchema = z.object({
  userRef: z.string().regex(/^[a-f0-9]{24}$/i, "Select an existing user"),
  designation: z.string().trim().min(2).max(80),
  displayOrder: z.coerce.number().int().min(0).max(10000),
  status: z.enum(["active", "inactive"]),
  notes: z.string().trim().max(1000).transform((value) => value || null),
});
export type OrganizingCommitteeFormValues = z.infer<typeof organizingCommitteeFormSchema>;
