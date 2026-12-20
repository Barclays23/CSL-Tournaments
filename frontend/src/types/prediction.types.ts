import type { Asset, Pagination } from "@/types/api.types";
import type { SeasonMatchStage, SeasonMatchStatus } from "@/types/seasonMatch.types";
import type { SeasonStatus } from "@/types/season.types";

export interface PredictionScoreBreakdown {
  exactScoreCorrect: boolean;
  oneTeamScoreCorrect: "home" | "away" | null;
  matchResultCorrect: boolean;
  goalDifferenceCorrect: boolean;
  exactScorePoints: number;
  oneTeamScorePoints: number;
  matchResultPoints: number;
  goalDifferencePoints: number;
  totalPoints: number;
}
export type PredictionScoreSource = "live_match" | "match" | "official_result";

export interface PredictionTeamDto {
  _id: string;
  name: string;
  logo: Asset | null;
}
export interface PredictionFixture {
  _id: string;
  seasonRef: string;
  matchNumber: number;
  stage: SeasonMatchStage;
  kickoffAt: string;
  actualStartedAt?: string | null;
  predictionDeadlineAt: string;
  predictionOpen: boolean;
  status: SeasonMatchStatus;
  homeTeam: PredictionTeamDto;
  awayTeam: PredictionTeamDto;
}
export interface PredictionResponse {
  _id: string;
  userRef: string;
  seasonRef: string;
  matchRef: string;
  match?: {
    matchNumber: number;
    stage: SeasonMatchStage;
    kickoffAt: string;
    status: SeasonMatchStatus;
    homeTeam: PredictionTeamDto;
    awayTeam: PredictionTeamDto;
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
export interface PredictionSubmission {
  matchRef: string;
  predictedHomeScore: number;
  predictedAwayScore: number;
}
export interface BulkPredictionItemResult {
  matchRef: string;
  status: "created" | "updated" | "rejected";
  prediction: PredictionResponse | null;
  errorCode: string | null;
  message: string | null;
}
export interface BulkPredictionResponse {
  total: number;
  created: number;
  updated: number;
  rejected: number;
  results: BulkPredictionItemResult[];
}
export interface PredictionStanding {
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
export interface PredictionMatchResults {
  match: {
    _id: string;
    seasonRef: string;
    matchNumber: number;
    stage: SeasonMatchStage;
    kickoffAt: string;
    predictionDeadlineAt: string;
    status: SeasonMatchStatus;
    homeTeam: PredictionTeamDto;
    awayTeam: PredictionTeamDto;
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
  pagination: Pagination;
}
export type PredictionApiPage<T> = { data: T[]; pagination: Pagination };

export interface AdminSeasonPredictions {
  season: {
    _id: string;
    name: string;
    seasonNumber: number;
    year: number;
    status: SeasonStatus;
  };
  matches: Array<{
    match: {
      _id: string;
      matchNumber: number;
      stage: SeasonMatchStage;
      kickoffAt: string;
      status: SeasonMatchStatus;
      homeTeam: PredictionTeamDto;
      awayTeam: PredictionTeamDto;
    };
    predictions: Array<{
      _id: string;
      user: {
        _id: string;
        name: string;
        email: string;
        profilePic: Asset | null;
        emailVerified: boolean;
      };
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
