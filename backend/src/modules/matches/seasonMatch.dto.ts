import type { Asset } from "../../shared/types/common.types.js";
import type { SeasonMatchResolutionEligibility } from "./seasonMatch.resolutionRules.js";
import type {
  SeasonMatchStage,
  SeasonMatchStatus,
  SeasonGoalType,
  SeasonCardType,
  ShootoutStatus,
  ShootoutKickResult,
  MatchPhase,
  MatchTimedPeriod,
  MatchTieBreakingRules,
  MatchClock,
  MatchAuditHistoryEntry,
  MatchEventType,
  MatchEventOperation,
  MatchPauseReason,
  MatchPauseCategory,
  MatchResolutionDecision,
} from "./seasonMatch.types.js";

export interface SeasonMatchTossDecisionDto { decision: "toss"; winnerSeasonTeamRef: string; reason: string; decidedAt: string; decidedBy: string; }
export interface SeasonMatchResolutionDto {
  decision: MatchResolutionDecision;
  reason: string;
  decidedAt: string | null;
  decidedBy: string | null;
  officialResult: { homeScore: number; awayScore: number; originalHomeScore?: number; originalAwayScore?: number; homeAdjustment?: number; awayAdjustment?: number } | null;
  scheduledAt: string | null;
}
export interface SeasonMatchReplayAttemptDto {
  reason: string;
  archivedAt: string;
  actualStartedAt: string | null;
  phase: MatchPhase;
  clock: Omit<MatchClock, "clockStartedAt"> & { clockStartedAt: string | null };
  goals: Array<{
    _id: string;
    scoringSeasonTeamRef: string;
    scorerPlayerRef: string | null;
    playerSeasonTeamRef: string | null;
    goalType: SeasonGoalType;
    isPenalty?: boolean;
    period?: MatchTimedPeriod | null;
    minute?: number | null;
    addedMinutes?: number | null;
    createdAt: string;
  }>;
  cards: Array<{
    _id: string;
    seasonTeamRef: string;
    playerRef: string;
    cardType: SeasonCardType;
    period?: MatchTimedPeriod | null;
    minute?: number | null;
    addedMinutes?: number | null;
    createdAt: string;
  }>;
  onFieldPenaltyEvents?: SeasonOnFieldPenaltyEventResponseDto[];
  penaltyShootout: SeasonMatchResponseDto["penaltyShootout"];
  homeScore: number;
  awayScore: number;
}
export interface DecideMatchByTossDto { winnerSeasonTeamRef: string; reason: string; }
export interface ReopenOfficialResultDto { reason: string; }
export interface ReopenCompletedMatchDto { reason: string; }
export type ReopenPenaltyShootoutDto = ReopenOfficialResultDto;
export type ReopenVoidedMatchDto = ReopenOfficialResultDto;
export type WithdrawTossDecisionDto = ReopenOfficialResultDto;
export type ResolveSeasonMatchDto =
  | { decision: "reschedule"; kickoffAt: Date; venueRef?: string; reason: string }
  | { decision: "resume" | "replay"; kickoffAt?: Date; venueRef?: string; reason: string }
  | {
      decision: "official_result";
      reason: string;
      homeAdjustment?: number;
      awayAdjustment?: number;
    }
  | { decision: "void"; reason: string };
export interface SeasonMatchStatusHistoryDto {
  fromStatus: SeasonMatchStatus;
  toStatus: SeasonMatchStatus;
  reason: string | null;
  changedBy: string;
  changedAt: string;
  fromKickoffAt: string | null;
  toKickoffAt: string | null;
}
export interface RescheduleSeasonMatchDto {
  kickoffAt: Date;
  reason?: string;
}
export interface SeasonMatchShootoutInput {
  status: ShootoutStatus;
  /** Compatibility-only fields; the service recalculates scores from kicks. */
  homeTeamScore?: number;
  awayTeamScore?: number;
  kicks: Array<{
    _id?: string;
    sequence?: number;
    seasonTeamRef: string;
    playerRef: string;
    result: ShootoutKickResult;
  }>;
}
export interface SetSeasonMatchManOfTheMatchDto { playerRef: string; seasonTeamRef: string; }
export interface CreateShootoutKickDto {
  seasonTeamRef: string;
  playerRef: string;
  result: ShootoutKickResult;
  reason?: string;
}
export interface UpdateShootoutKickDto {
  seasonTeamRef?: string;
  playerRef?: string;
  result?: ShootoutKickResult;
  /** One-based position in the current ordered kick list; editing only. */
  sequence?: number;
  reason?: string;
}
export interface PauseMatchClockDto {
  reason: MatchPauseReason;
  details?: string;
}
export interface UndoAccidentalStartDto {
  reason: string;
}
export interface CorrectCompletedMatchCardDto {
  _id?: string;
  seasonTeamRef: string;
  playerRef: string;
  cardType: SeasonCardType;
  period?: MatchTimedPeriod | null;
  minute?: number | null;
  addedMinutes?: number;
}
export interface CorrectCompletedMatchOnFieldPenaltyDto {
  _id?: string;
  seasonTeamRef: string;
  playerRef: string;
  result: "saved" | "missed";
  period?: MatchTimedPeriod | null;
  minute?: number | null;
  addedMinutes?: number;
}
export interface CorrectCompletedMatchDto {
  reason: string;
  goals: SeasonGoalDto[];
  cards?: CorrectCompletedMatchCardDto[];
  onFieldPenaltyEvents?: CorrectCompletedMatchOnFieldPenaltyDto[];
  penaltyShootout: SeasonMatchShootoutInput | null;
}
export interface SeasonMatchCorrectionGoalDto {
  _id: string;
  scoringSeasonTeamRef: string;
  scorerPlayerRef: string | null;
  playerSeasonTeamRef: string | null;
  goalType: SeasonGoalType;
  isPenalty?: boolean;
  period?: MatchTimedPeriod | null;
  minute?: number | null;
  addedMinutes?: number | null;
  createdAt: string;
}
export interface SeasonMatchCorrectionShootoutDto {
  status: ShootoutStatus;
  homeTeamScore: number;
  awayTeamScore: number;
  kicks: Array<{
    _id: string;
    sequence: number;
    seasonTeamRef: string;
    playerRef: string;
    result: ShootoutKickResult;
    createdAt: string;
    updatedAt: string;
  }>;
}
export interface SeasonMatchCorrectionCardDto {
  _id: string;
  seasonTeamRef: string;
  playerRef: string;
  cardType: SeasonCardType;
  period?: MatchTimedPeriod | null;
  minute?: number | null;
  addedMinutes?: number;
  createdAt: string;
}
export interface SeasonMatchCorrectionResultDto {
  homeScore: number;
  awayScore: number;
  goals: SeasonMatchCorrectionGoalDto[];
  cards: SeasonMatchCorrectionCardDto[];
  onFieldPenaltyEvents?: SeasonOnFieldPenaltyEventResponseDto[];
  penaltyShootout: SeasonMatchCorrectionShootoutDto | null;
  winnerSeasonTeamRef: string | null;
}
export interface SeasonMatchCorrectionHistoryDto {
  reason: string;
  correctedBy: string;
  correctedAt: string;
  originalResult: SeasonMatchCorrectionResultDto;
  correctedResult: SeasonMatchCorrectionResultDto;
}
export interface CreateSeasonMatchDto {
  matchNumber: number;
  roundNumber: number;
  legNumber?: number;
  tieRef?: string | null;
  stage: SeasonMatchStage;
  groupRef?: string | null;
  kickoffAt: Date;
  venueRef: string;
  homeSeasonTeamRef: string;
  awaySeasonTeamRef: string;
  notes?: string | null;
  matchDurationMinutes?: number;
  tieBreakingRules?: MatchTieBreakingRules;
}
export type UpdateSeasonMatchDto = Partial<
  Omit<CreateSeasonMatchDto, "tieBreakingRules">
>;
export interface SeasonMatchQueryDto {
  page: number;
  limit: number;
  stage?: SeasonMatchStage;
  groupRef?: string | null;
  status?: SeasonMatchStatus;
  dateFrom?: Date;
  dateTo?: Date;
  seasonTeamRef?: string;
  search?: string;
  sortBy?: "matchNumber" | "kickoffAt";
}
export interface MatchEventTimingDto {
  period?: MatchTimedPeriod | null;
  minute?: number | null;
  addedMinutes?: number;
}
export interface UpdateMatchTieBreakingRulesDto {
  tieBreakingRules: MatchTieBreakingRules;
  reason?: string;
}
export type MatchStatusActionDto =
  | { action: "postpone" | "cancel" | "abandon"; reason: string }
  | { action: "resume" };
export interface CorrectActualKickoffDto {
  actualStartedAt: Date;
  reason: string;
}
export interface CorrectMatchPhaseDto {
  phase: Exclude<MatchPhase, null | "full_time">;
  reason: string;
}
export interface CorrectMatchClockDto {
  periodElapsedSecondsByPeriod: Partial<
    MatchClock["periodElapsedSecondsByPeriod"]
  >;
  reason: string;
}
export interface MatchAuditSnapshotDto {
  status?: SeasonMatchStatus;
  phase?: MatchPhase;
  actualStartedAt?: string | null;
  clock?: Omit<MatchClock, "clockStartedAt"> & {
    clockStartedAt: string | null;
  };
  tieBreakingRules?: MatchTieBreakingRules;
  kickoffAt?: string;
  winnerSeasonTeamRef?: string | null;
  penaltyShootout?: SeasonMatchCorrectionShootoutDto | null;
  score?: { homeScore: number; awayScore: number };
  officialResult?: SeasonMatchResolutionDto["officialResult"];
  resolution?: SeasonMatchResolutionDto | null;
  tossDecision?: SeasonMatchTossDecisionDto | null;
}
export interface MatchAuditHistoryDto {
  action: MatchAuditHistoryEntry["action"];
  actor: string;
  timestamp: string;
  previousValue: MatchAuditSnapshotDto;
  newValue: MatchAuditSnapshotDto;
  reason: string | null;
  pauseReasonCode?: MatchPauseReason;
  pauseReasonCategory?: MatchPauseCategory;
  pauseDetails?: string | null;
}
export type MatchEventAuditValueDto =
  | {
      eventType: "goal";
      eventId: string;
      scoringSeasonTeamRef: string;
      scorerPlayerRef: string | null;
      playerSeasonTeamRef: string | null;
      goalType: SeasonGoalType;
      isPenalty?: boolean;
      period: MatchTimedPeriod | null;
      minute: number | null;
      addedMinutes: number;
      createdAt: string | null;
    }
  | {
      eventType: "on_field_penalty";
      eventId: string;
      seasonTeamRef: string;
      playerRef: string;
      result: "saved" | "missed";
      period: MatchTimedPeriod | null;
      minute: number | null;
      addedMinutes: number;
      createdAt: string | null;
      updatedAt: string | null;
    }
  | {
      eventType: "card";
      eventId: string;
      seasonTeamRef: string;
      playerRef: string;
      cardType: SeasonCardType;
      period: MatchTimedPeriod | null;
      minute: number | null;
      addedMinutes: number;
      createdAt: string | null;
    }
  | {
      eventType: "shootout_kick";
      eventId: string;
      sequence: number;
      seasonTeamRef: string;
      playerRef: string;
      result: ShootoutKickResult;
      createdAt: string | null;
      updatedAt: string | null;
    };
export interface MatchEventAuditHistoryDto {
  eventId: string;
  eventType: MatchEventType;
  operation: MatchEventOperation;
  actor: string;
  timestamp: string;
  previousValue: MatchEventAuditValueDto | null;
  newValue: MatchEventAuditValueDto | null;
  reason: string | null;
}
export interface SeasonGoalDto extends MatchEventTimingDto {
  scoringSeasonTeamRef: string;
  scorerPlayerRef?: string | null;
  goalType: SeasonGoalType;
  isPenalty?: boolean;
  reason?: string;
}
export interface OnFieldPenaltyEventDto extends MatchEventTimingDto {
  seasonTeamRef: string;
  playerRef: string;
  result: "saved" | "missed";
  reason?: string;
}
export interface SeasonOnFieldPenaltyEventResponseDto {
  _id: string;
  seasonTeamRef: SeasonMatchTeamDto | string;
  playerRef: SeasonMatchPlayerDto | string;
  result: "saved" | "missed";
  period?: MatchTimedPeriod | null;
  minute?: number | null;
  addedMinutes?: number | null;
  createdAt: string;
  updatedAt: string;
}
export interface SeasonMatchCardDto extends MatchEventTimingDto {
  seasonTeamRef: string;
  playerRef: string;
  cardType: SeasonCardType;
  reason?: string;
}
export interface SeasonMatchCardResponseDto {
  _id: string;
  seasonTeamRef: SeasonMatchTeamDto | string;
  playerRef: SeasonMatchPlayerDto | string;
  cardType: SeasonCardType;
  period?: MatchTimedPeriod | null;
  minute?: number | null;
  addedMinutes?: number | null;
  createdAt: string;
}
export interface SeasonMatchTeamDto {
  _id: string;
  displayName: string;
  logoSnapshot: Asset | null;
  team: {
    _id: string;
    name: string;
    logo: Asset | null;
  } | null;
}
export interface SeasonMatchPlayerDto {
  _id: string;
  name: string;
  profilePic: Asset | null;
}
export interface VenueBriefDto {
  _id: string;
  name: string;
  location: string | null;
  image: Asset | null;
}
export interface SeasonGoalResponseDto {
  _id: string;
  scoringSeasonTeamRef: SeasonMatchTeamDto | string;
  scorerPlayerRef: SeasonMatchPlayerDto | string | null;
  playerSeasonTeamRef: SeasonMatchTeamDto | string | null;
  goalType: SeasonGoalType;
  isPenalty?: boolean;
  period?: MatchTimedPeriod | null;
  minute?: number | null;
  addedMinutes?: number | null;
  createdAt: string;
}
export interface SeasonMatchOfficialResultReopenHistoryDto { previousDecision: { reason: string; decidedAt: string; decidedBy: string; officialResult: NonNullable<SeasonMatchResolutionDto["officialResult"]> }; reason: string; reopenedAt: string; reopenedBy: string; }
export interface SeasonMatchVoidReopenHistoryDto { previousDecision: { reason: string; decidedAt: string; decidedBy: string }; reason: string; reopenedAt: string; reopenedBy: string; }

export interface SeasonMatchScoreboardDto {
  status: SeasonMatchStatus;
  phase: MatchPhase;
  actualStartedAt: string | null;
  matchDurationMinutes: number;
  tieBreakingRules: MatchTieBreakingRules;
  clock: Omit<MatchClock, "clockStartedAt"> & { clockStartedAt: string | null };
  elapsedSeconds: number;
  serverNow: string;
  score: { homeScore: number; awayScore: number };
  goals: SeasonGoalResponseDto[];
  cards: SeasonMatchCardResponseDto[];
  onFieldPenaltyEvents: SeasonOnFieldPenaltyEventResponseDto[];
  penaltyShootout: SeasonMatchResponseDto["penaltyShootout"];
  winnerSeasonTeamRef: string | null;
  resolution: SeasonMatchResolutionDto | null;
  tossDecision: SeasonMatchTossDecisionDto | null;
}

export interface SeasonMatchResponseDto {
  _id: string;
  seasonRef: string;
  matchNumber: number;
  roundNumber: number;
  legNumber: 1 | 2;
  tieRef: string | null;
  stage: SeasonMatchStage;
  groupRef: string | null;
  kickoffAt: string;
  venueRef: VenueBriefDto | string;
  venue: string | null;
  homeSeasonTeamRef: SeasonMatchTeamDto | string;
  awaySeasonTeamRef: SeasonMatchTeamDto | string;
  status: SeasonMatchStatus;
  matchDurationMinutes: number;
  tieBreakingRules: MatchTieBreakingRules;
  actualStartedAt: string | null;
  phase: MatchPhase;
  clock: Omit<MatchClock, "clockStartedAt"> & { clockStartedAt: string | null };
  goals: SeasonGoalResponseDto[];
  cards: SeasonMatchCardResponseDto[];
  onFieldPenaltyEvents: SeasonOnFieldPenaltyEventResponseDto[];
  manOfTheMatch: {
    playerRef: SeasonMatchPlayerDto | string;
    seasonTeamRef: SeasonMatchTeamDto | string;
    awardedAt: string;
    updatedAt: string;
  } | null;
  penaltyShootout: {
    status: ShootoutStatus;
    homeTeamScore: number;
    awayTeamScore: number;
    kicks: Array<{
      _id: string;
      sequence: number;
      seasonTeamRef: string;
      playerRef: string;
      result: ShootoutKickResult;
      createdAt: string;
      updatedAt: string;
    }>;
  } | null;
  winnerSeasonTeamRef: SeasonMatchTeamDto | string | null;
  notes: string | null;
  resolutionHistory: Array<{
    status: "cancelled" | "abandoned";
    reason: string;
    decidedAt: string;
  }>;
  resolution: SeasonMatchResolutionDto | null;
  officialResultReopenHistory: SeasonMatchOfficialResultReopenHistoryDto[];
  voidReopenHistory: SeasonMatchVoidReopenHistoryDto[];
  tossDecision: SeasonMatchTossDecisionDto | null;
  tossDecisionReopenHistory: Array<{ previousDecision: SeasonMatchTossDecisionDto; reason: string; withdrawnAt: string; withdrawnBy: string }>;
  tossEligible: boolean;
  aggregateScore?: { homeScore: number; awayScore: number } | null;
  resolutionEligibility: SeasonMatchResolutionEligibility;
  replayHistory: SeasonMatchReplayAttemptDto[];
  statusHistory: SeasonMatchStatusHistoryDto[];
  correctionHistory: SeasonMatchCorrectionHistoryDto[];
  auditHistory: MatchAuditHistoryDto[];
  eventAuditHistory: MatchEventAuditHistoryDto[];
  createdAt: string;
  updatedAt: string;
}
