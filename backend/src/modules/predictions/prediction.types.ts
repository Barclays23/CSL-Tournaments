import type { Types } from "mongoose";
import type { Asset } from "../../shared/types/common.types.js";
import type { SeasonMatchStage, SeasonMatchStatus } from "../matches/seasonMatch.types.js";
import type { PredictionScoreBreakdown, PredictionScoreSource } from "./prediction.scoring.js";

export interface PredictionFields {
  userRef: Types.ObjectId;
  seasonRef: Types.ObjectId;
  matchRef: Types.ObjectId;
  predictedHomeScore: number;
  predictedAwayScore: number;
  points: number | null;
  scoreBreakdown: PredictionScoreBreakdown | null;
  scoreSource: PredictionScoreSource | null;
  resultFingerprint: string | null;
  settledAt: Date | null;
}
export interface PredictionEntity extends PredictionFields {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
export interface PredictionMatchTeamSnapshot {
  _id: Types.ObjectId;
  displayName: string;
  logoSnapshot: Asset | null;
  teamRef: { _id: Types.ObjectId; name: string; shortName: string | null; logo: Asset | null } | Types.ObjectId;
}
export interface PredictionMatchSnapshot {
  _id: Types.ObjectId;
  seasonRef: Types.ObjectId;
  matchNumber: number;
  stage: SeasonMatchStage;
  kickoffAt: Date;
  status: SeasonMatchStatus;
  actualStartedAt: Date | null;
  homeSeasonTeamRef: Types.ObjectId | PredictionMatchTeamSnapshot;
  awaySeasonTeamRef: Types.ObjectId | PredictionMatchTeamSnapshot;
}
export interface PredictionUserSnapshot {
  _id: Types.ObjectId;
  name: string;
  profilePic: Asset | null;
}
export interface PopulatedUserPrediction extends Omit<PredictionEntity, "matchRef"> {
  matchRef: Types.ObjectId | PredictionMatchSnapshot | null;
}
export interface PopulatedMatchPrediction extends Omit<PredictionEntity, "userRef"> {
  userRef: Types.ObjectId | PredictionUserSnapshot | null;
}
export interface AdminPredictionUserSnapshot extends PredictionUserSnapshot {
  email: string;
  emailVerified?: boolean;
  emailVerifiedAt?: Date | null;
}
export interface PopulatedAdminSeasonPrediction extends Omit<PredictionEntity, "userRef" | "matchRef"> {
  userRef: Types.ObjectId | AdminPredictionUserSnapshot | null;
  matchRef: Types.ObjectId | PredictionMatchSnapshot | null;
}
export interface PredictionStandingAggregate {
  userId: Types.ObjectId;
  name: string;
  profilePic: Asset | null;
  exactScorePoints: number;
  oneTeamScorePoints: number;
  matchResultPoints: number;
  goalDifferencePoints: number;
  totalPoints: number;
  livePoints: number;
  liveMatches: number;
  predictionsSubmitted: number;
}
export interface PredictionStanding extends PredictionStandingAggregate { rank: number; }
export interface PredictionFixtureQuery { page: number; limit: number; }
export interface PredictionListQuery { page: number; limit: number; seasonId?: string; }
export interface PredictionResultsQuery { page: number; limit: number; }
export type {
  PredictionScoreBreakdown,
  PredictionScoreSource,
  PredictionMatchOutcome,
} from "./prediction.scoring.js";
