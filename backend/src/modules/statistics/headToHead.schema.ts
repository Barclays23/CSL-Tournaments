import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Enter a valid Team ID");

export const headToHeadQuerySchema = z.object({
  teamAId: objectId,
  teamBId: objectId,
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
}).refine((value) => value.teamAId.toLowerCase() !== value.teamBId.toLowerCase(), {
  message: "Choose two different teams",
  path: ["teamBId"],
});

export type HeadToHeadValidatedQuery = z.infer<typeof headToHeadQuerySchema>;
