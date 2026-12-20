import { z } from "zod";

export const uploadPurposeSchema = z.enum([
  "user-profile",
  "organizer-profile",
  "organizing-club-logo",
  "player-profile",
  "team-logo",
  "team-poster",
  "manager-profile",
  "sponsor-logo",
  "news-cover",
  "venue-photo",
]);

export const imageUploadSchema = z.object({
  purpose: uploadPurposeSchema,
}).strict();
