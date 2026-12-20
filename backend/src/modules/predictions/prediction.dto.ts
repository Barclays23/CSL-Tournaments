import type { Asset } from "../../shared/types/common.types.js";
import type { SeasonMatchStage, SeasonMatchStatus } from "../matches/seasonMatch.types.js";
import type { PredictionScoreBreakdown, PredictionScoreSource } from "./prediction.scoring.js";

export interface PredictionSubmissionDto {
  matchRef: string;
  predictedHomeScore: number;
  predictedAwayScore: number;
}
export interface PredictionResponseDto {
  _id: string;
  userRef: string;
  seasonRef: string;
  matchRef: string;
  match?: {
    matchNumber: number;
    stage: SeasonMatchStage;
    kickoffAt: string;
    status: SeasonMatchStatus;
    homeTeam: { _id: string; name: string; logo: Asset | null };
    awayTeam: { _id: string; name: string; logo: Asset | null };
  } | null;
  predictedHomeScore: number;
  predictedAwayScore: number;
  points: number | null;
  scoreBreakdown: PredictionScoreBreakdown | null;
  scoreSource: PredictionScoreSource | null;
  submittedAt: string;
  updatedAt: string;
  settledAt: string | null;
}
export interface PredictionFixtureDto {
  _id: string;
  seasonRef: string;
  matchNumber: number;
  stage: SeasonMatchStage;
  kickoffAt: string;
  actualStartedAt: string | null;
  predictionDeadlineAt: string;
  predictionOpen: boolean;
  status: SeasonMatchStatus;
  homeTeam: { _id: string; name: string; logo: Asset | null };
  awayTeam: { _id: string; name: string; logo: Asset | null };
}
export interface BulkPredictionItemResultDto {
  matchRef: string;
  status: "created" | "updated" | "rejected";
  prediction: PredictionResponseDto | null;
  errorCode: string | null;
  message: string | null;
}
export interface BulkPredictionResponseDto {
  total: number;
  created: number;
  updated: number;
  rejected: number;
  results: BulkPredictionItemResultDto[];
}
export interface PredictionStandingDto {
  rank: number;
  user: { _id: string; name: string; profilePic: Asset | null };
  exactScorePoints: number;
  oneTeamScorePoints: number;
  matchResultPoints: number;
  goalDifferencePoints: number;
  totalPoints: number;
  livePoints: number;
  liveMatches: number;
  predictionsSubmitted: number;
}
export interface PredictionMatchResultsDto {
  match: {
    _id: string;
    seasonRef: string;
    matchNumber: number;
    stage: SeasonMatchStage;
    kickoffAt: string;
    predictionDeadlineAt: string;
    status: SeasonMatchStatus;
    homeTeam: { _id: string; name: string; logo: Asset | null };
    awayTeam: { _id: string; name: string; logo: Asset | null };
  };
  actualScore: { homeScore: number; awayScore: number; source: PredictionScoreSource } | null;
  items: Array<{
    user: { _id: string; name: string; profilePic: Asset | null };
    predictedHomeScore: number;
    predictedAwayScore: number;
    points: number | null;
    scoreBreakdown: PredictionScoreBreakdown | null;
    submittedAt: string;
    settledAt: string | null;
  }>;
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface AdminSeasonPredictionsDto {
  season: {
    _id: string;
    name: string;
    seasonNumber: number;
    year: number;
    status: string;
  };
  matches: Array<{
    match: {
      _id: string;
      matchNumber: number;
      stage: SeasonMatchStage;
      kickoffAt: string;
      status: SeasonMatchStatus;
      homeTeam: { _id: string; name: string; logo: Asset | null };
      awayTeam: { _id: string; name: string; logo: Asset | null };
    };
    predictions: Array<{
      _id: string;
      user: { _id: string; name: string; email: string; profilePic: Asset | null; emailVerified: boolean };
      predictedHomeScore: number;
      predictedAwayScore: number;
      points: number | null;
      scoreSource: PredictionScoreSource | null;
      submittedAt: string;
      updatedAt: string;
      settledAt: string | null;
    }>;
  }>;
}
