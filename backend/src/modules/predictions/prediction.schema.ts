import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");
const predictionScore = z.coerce.number().int().min(0).max(99, "Predicted score cannot exceed 99");

export const predictionSubmissionSchema = z.object({
  matchRef: objectId,
  predictedHomeScore: predictionScore,
  predictedAwayScore: predictionScore,
}).strict();

export const bulkPredictionSubmissionSchema = z.object({
  predictions: z.array(predictionSubmissionSchema).min(1, "Submit at least one prediction").max(100, "A bulk request can contain at most 100 predictions"),
}).strict();

export const predictionUpdateSchema = z.object({
  predictedHomeScore: predictionScore,
  predictedAwayScore: predictionScore,
}).strict().refine((value) => Object.keys(value).length > 0, "At least one score is required");

const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const predictionFixtureQuerySchema = z.object(paginationFields).strict();
export const predictionResultsQuerySchema = z.object(paginationFields).strict();
export const predictionMineQuerySchema = z.object({
  ...paginationFields,
  seasonId: objectId.optional(),
}).strict();
export const predictionStandingsQuerySchema = z.object(paginationFields).strict();
