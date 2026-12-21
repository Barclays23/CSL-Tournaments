import { z } from "zod";
import { optionalContactMobile, optionalEmail } from "@/schemas/common.schema";

export const organizerFormSchema = z.object({
  name: z.string().trim().min(2).max(80),
  title: z.string().trim().min(2).max(80),
  mobile: optionalContactMobile,
  email: optionalEmail,
  displayOrder: z.coerce.number().int().min(0).max(10000),
  status: z.enum(["active", "inactive"]),
  notes: z.string().trim().max(1000).transform((value) => value || null),
});
export type OrganizerFormValues = z.infer<typeof organizerFormSchema>;
