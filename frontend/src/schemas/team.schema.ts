import { z } from "zod";
import { teamNameBase } from "@/schemas/common.schema";

export const teamFormSchema = z.object({
  name: teamNameBase,
  description: z.string().trim().max(1000, "Description must be 1000 characters or fewer").transform((value) => value || null),
  status: z.enum(["active", "inactive"]),
});

export type TeamFormValues = z.infer<typeof teamFormSchema>;
