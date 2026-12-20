import type { PredictionEntity, PredictionFixtureQuery, PredictionListQuery, PredictionResultsQuery, PredictionStandingAggregate, PopulatedMatchPrediction, PopulatedUserPrediction, PopulatedAdminSeasonPrediction } from "./prediction.types.js";
import type { PredictionSubmissionDto, AdminSeasonPredictionsDto } from "./prediction.dto.js";
import type { SeasonMatchEntity, PopulatedSeasonMatch } from "../matches/seasonMatch.types.js";
import type { SeasonEntity } from "../seasons/season.types.js";
import type { PredictionScoreBreakdown, PredictionScoreSource } from "./prediction.scoring.js";
import type { ControllerMethod } from "../../shared/types/common.types.js";

export interface PredictionStandingRecord extends PredictionStandingAggregate { rank: number; }
export interface PredictionScoreUpdate {
  points: number | null;
  scoreBreakdown: PredictionScoreBreakdown | null;
  scoreSource: PredictionScoreSource | null;
  resultFingerprint: string;
  settledAt: Date | null;
}
export interface IPredictionRepository {
  findMatchById(matchId: string): Promise<SeasonMatchEntity | null>;
  findPopulatedMatchById(matchId: string): Promise<PopulatedSeasonMatch | null>;
  findSeasonById(seasonId: string): Promise<SeasonEntity | null>;
  findVerifiedActiveUser(userId: string): Promise<boolean>;
  findActiveUser(userId: string): Promise<boolean>;
  findPredictionByIdForUser(predictionId: string, userId: string): Promise<PopulatedUserPrediction | null>;
  findPredictionByUserAndMatch(userId: string, matchId: string): Promise<PredictionEntity | null>;
  createPrediction(data: Pick<PredictionEntity, "userRef" | "seasonRef" | "matchRef" | "predictedHomeScore" | "predictedAwayScore">): Promise<PredictionEntity>;
  updatePrediction(predictionId: string, userId: string, data: Pick<PredictionSubmissionDto, "predictedHomeScore" | "predictedAwayScore">): Promise<PredictionEntity | null>;
  listPredictionFixtures(seasonId: string, query: PredictionFixtureQuery): Promise<{ items: PopulatedSeasonMatch[]; total: number }>;
  listUserPredictions(userId: string, query: PredictionListQuery): Promise<{ items: PopulatedUserPrediction[]; total: number }>;
  listMatchPredictions(matchId: string, query: PredictionResultsQuery): Promise<{ items: PopulatedMatchPrediction[]; total: number }>;
  listAdminSeasonMatches(seasonId: string): Promise<PopulatedSeasonMatch[]>;
  listAdminSeasonPredictions(seasonId: string): Promise<PopulatedAdminSeasonPrediction[]>;
  getSeasonStandings(seasonId: string, page: number, limit: number): Promise<{ items: PredictionStandingRecord[]; total: number }>;
  findPredictedMatchIdsForSeason(seasonId: string): Promise<string[]>;
  findPredictionsByMatch(matchId: string): Promise<PredictionEntity[]>;
  updatePredictionScoreIfStale(predictionId: string, resultFingerprint: string, update: PredictionScoreUpdate): Promise<void>;
  hasPredictionsForMatch(matchId: string): Promise<boolean>;
}
export interface IPredictionScoringSync {
  recalculateMatch(matchId: string): Promise<void>;
  hasPredictionsForMatch(matchId: string): Promise<boolean>;
}
export interface IPredictionService extends IPredictionScoringSync {
  submit(userId: string, input: PredictionSubmissionDto): Promise<import("./prediction.dto.js").PredictionResponseDto>;
  update(userId: string, predictionId: string, input: Pick<PredictionSubmissionDto, "predictedHomeScore" | "predictedAwayScore">): Promise<import("./prediction.dto.js").PredictionResponseDto>;
  submitBulk(userId: string, items: PredictionSubmissionDto[]): Promise<import("./prediction.dto.js").BulkPredictionResponseDto>;
  listFixtures(seasonId: string, query: PredictionFixtureQuery): Promise<{ items: import("./prediction.dto.js").PredictionFixtureDto[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>;
  listMine(userId: string, query: PredictionListQuery): Promise<{ items: import("./prediction.dto.js").PredictionResponseDto[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>;
  getMine(userId: string, predictionId: string): Promise<import("./prediction.dto.js").PredictionResponseDto>;
  getStandings(seasonId: string, page: number, limit: number): Promise<{ items: import("./prediction.dto.js").PredictionStandingDto[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>;
  getMatchResults(matchId: string, query: PredictionResultsQuery): Promise<import("./prediction.dto.js").PredictionMatchResultsDto>;
  listSeasonPredictionsAdmin(seasonId: string): Promise<AdminSeasonPredictionsDto>;
}
export interface IPredictionController {
  submit: ControllerMethod; submitBulk: ControllerMethod; update: ControllerMethod;
  listFixtures: ControllerMethod; listMine: ControllerMethod; getMine: ControllerMethod;
  getStandings: ControllerMethod; getMatchResults: ControllerMethod; listSeasonPredictionsAdmin: ControllerMethod;
}
