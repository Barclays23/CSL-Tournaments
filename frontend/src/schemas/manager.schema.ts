import { z } from "zod";
import {
  mobileBase,
  nameBase,
  optionalDate,
  optionalEmail,
} from "@/schemas/common.schema";

export const managerRoleBase = z
  .string()
  .trim()
  .max(60, "Management position cannot exceed 60 characters")
  .transform((value) => value || null);

export const managerFormSchema = z.object({
  name: nameBase,
  mobile: mobileBase,
  email: optionalEmail,
  dateOfBirth: optionalDate,
  role: managerRoleBase,
  defaultTeamRef: z.string(),
  status: z.enum(["active", "inactive"], {
    error: "Select a valid manager status",
  }),
});

export type ManagerFormValues = z.infer<typeof managerFormSchema>;
