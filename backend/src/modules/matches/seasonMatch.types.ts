import type {Types} from "mongoose";
import type {Asset} from "../../shared/types/common.types.js";
export type SeasonMatchStage="group"|"round_of_16"|"quarter_final"|"semi_final"|"third_place"|"final";
export type SeasonMatchStatus="scheduled"|"live"|"completed"|"postponed"|"cancelled"|"abandoned";
export type MatchPhase=null|"first_half"|"half_time"|"second_half"|"regular_full_time"|"extra_time_first_half"|"extra_time_half_time"|"extra_time_second_half"|"extra_time_completed"|"penalty_shootout"|"penalty_shootout_completed"|"full_time";
export type MatchTimedPeriod="first_half"|"second_half"|"extra_time_first_half"|"extra_time_second_half";
export interface MatchClock {isRunning:boolean;clockStartedAt:Date|null;periodElapsedSecondsByPeriod:{firstHalf:number;secondHalf:number;extraTimeFirstHalf:number;extraTimeSecondHalf:number};}
export interface MatchTieBreakingRules {extraTime:{isAllowed:boolean;durationMinutes:number};penaltyShootout:{isAllowed:boolean};}
export type SeasonGoalType="normal"|"own_goal";
export type OnFieldPenaltyResult = "saved" | "missed";
export type SeasonCardType="yellow_card"|"red_card"|"second_yellow";
export type ShootoutStatus="pending"|"completed";
export type ShootoutKickResult="scored"|"missed"|"saved";
export type MatchResolutionDecision = "pending" | "reschedule" | "resume" | "replay" | "official_result" | "void";
export interface MatchOfficialResult {
  /** Final official score; retained as the stable consumer-facing score. */
  homeScore: number;
  awayScore: number;
  /** Optional for backwards compatibility with previously settled results. */
  originalHomeScore?: number;
  originalAwayScore?: number;
  homeAdjustment?: number;
  awayAdjustment?: number;
}
export interface SeasonMatchTossDecision { decision: "toss"; winnerSeasonTeamRef: Types.ObjectId; reason: string; decidedAt: Date; decidedBy: Types.ObjectId; }
export interface SeasonMatchResolution {
  decision: MatchResolutionDecision;
  reason: string;
  decidedAt: Date | null;
  decidedBy: Types.ObjectId | null;
  officialResult: MatchOfficialResult | null;
  scheduledAt: Date | null;
}
export interface SeasonMatchReplayAttempt {
  reason: string;
  archivedAt: Date;
  actualStartedAt: Date | null;
  phase: MatchPhase;
  clock: MatchClock;
  goals: SeasonGoalFields[];
  cards: SeasonMatchCardFields[];
  onFieldPenaltyEvents?: SeasonOnFieldPenaltyFields[];
  penaltyShootout: SeasonPenaltyShootout | null;
  homeScore: number;
  awayScore: number;
}
export interface SeasonMatchResolutionEntry { status: "cancelled" | "abandoned"; reason: string; decidedAt: Date; }
export interface SeasonMatchOfficialResultReopenHistoryEntry { previousDecision: { reason: string; decidedAt: Date; decidedBy: Types.ObjectId; officialResult: MatchOfficialResult }; reason: string; reopenedAt: Date; reopenedBy: Types.ObjectId; }
export interface SeasonMatchVoidReopenHistoryEntry { previousDecision: { reason: string; decidedAt: Date; decidedBy: Types.ObjectId }; reason: string; reopenedAt: Date; reopenedBy: Types.ObjectId; }
export interface SeasonMatchTossDecisionReopenHistoryEntry { previousDecision: SeasonMatchTossDecision; reason: string; withdrawnAt: Date; withdrawnBy: Types.ObjectId; }
export interface SeasonMatchCorrectionResult{homeScore:number;awayScore:number;goals:SeasonGoalFields[];cards:SeasonMatchCardFields[];onFieldPenaltyEvents?:SeasonOnFieldPenaltyFields[];penaltyShootout:SeasonPenaltyShootout|null;winnerSeasonTeamRef:Types.ObjectId|null;}
export type MatchPauseCategory =
  | "medical"
  | "weather_ground"
  | "players_team_fights"
  | "referee_decisions_disputes"
  | "discipline_security"
  | "officials_equipment"
  | "other";
export type MatchPauseReason = "player_injury" | "serious_injury" | "medical_emergency" | "heavy_rain" | "lightning_thunderstorm" | "strong_wind" | "poor_ground_conditions" | "floodlight_failure" | "player_fight" | "fight_between_teams" | "argument_between_players" | "fight_involving_substitutes_or_officials" | "goal_controversy" | "offside_controversy" | "penalty_decision_dispute" | "referee_decision_dispute" | "crowd_disturbance" | "spectator_entered_ground" | "security_issue" | "referee_consultation" | "player_equipment_issue" | "goal_net_issue" | "technical_issue" | "other";
export type MatchAuditAction="official_result_reopened"|"void_reopened"|"start_match"|"undo_start"|"pause_clock"|"resume_clock"|"phase_transition"|"phase_correction"|"status_change"|"tie_breaking_rules_change"|"deciding_rules_change"|"actual_kickoff_correction"|"clock_correction"|"shootout_update"|"completed_match_correction"|"toss_decision"|"toss_decision_withdrawn"|"shootout_reopened"|"completed_match_reopened";
export interface MatchAuditSnapshot{
 status?:SeasonMatchStatus;
 phase?:MatchPhase;
 actualStartedAt?:Date|null;
 clock?:MatchClock;
 tieBreakingRules?:MatchTieBreakingRules;
 kickoffAt?:Date;
 winnerSeasonTeamRef?:Types.ObjectId|null;
 penaltyShootout?:SeasonPenaltyShootout|null;
 score?:{homeScore:number;awayScore:number};
 officialResult?: MatchOfficialResult | null;
 resolution?: SeasonMatchResolution | null;
 tossDecision?: SeasonMatchTossDecision | null;
}
export interface MatchAuditHistoryEntry{action:MatchAuditAction;actor:Types.ObjectId;timestamp:Date;previousValue:MatchAuditSnapshot;newValue:MatchAuditSnapshot;reason:string|null;pauseReasonCode?:MatchPauseReason;pauseReasonCategory?:MatchPauseCategory;pauseDetails?:string|null;}
export type MatchEventType = "goal" | "card" | "shootout_kick" | "on_field_penalty";
export type MatchEventOperation = "created" | "updated" | "deleted";
export type MatchEventAuditValue =
  | {
      eventType: "goal";
      eventId: Types.ObjectId;
      scoringSeasonTeamRef: Types.ObjectId;
      scorerPlayerRef: Types.ObjectId | null;
      playerSeasonTeamRef: Types.ObjectId | null;
      goalType: SeasonGoalType;
      isPenalty?: boolean;
      period: MatchTimedPeriod | null;
      minute: number | null;
      addedMinutes: number;
      createdAt: Date | null;
    }
  | {
      eventType: "on_field_penalty";
      eventId: Types.ObjectId;
      seasonTeamRef: Types.ObjectId;
      playerRef: Types.ObjectId;
      result: OnFieldPenaltyResult;
      period: MatchTimedPeriod | null;
      minute: number | null;
      addedMinutes: number;
      createdAt: Date | null;
      updatedAt: Date | null;
    }
  | {
      eventType: "card";
      eventId: Types.ObjectId;
      seasonTeamRef: Types.ObjectId;
      playerRef: Types.ObjectId;
      cardType: SeasonCardType;
      period: MatchTimedPeriod | null;
      minute: number | null;
      addedMinutes: number;
      createdAt: Date | null;
    }
  | {
      eventType: "shootout_kick";
      eventId: Types.ObjectId;
      sequence: number;
      seasonTeamRef: Types.ObjectId;
      playerRef: Types.ObjectId;
      result: ShootoutKickResult;
      createdAt: Date | null;
      updatedAt: Date | null;
    };
export interface MatchEventAuditHistoryEntry {
  eventId: Types.ObjectId;
  eventType: MatchEventType;
  operation: MatchEventOperation;
  actor: Types.ObjectId;
  timestamp: Date;
  previousValue: MatchEventAuditValue | null;
  newValue: MatchEventAuditValue | null;
  reason: string | null;
}
export interface SeasonMatchCorrectionHistoryEntry{reason:string;correctedBy:Types.ObjectId;correctedAt:Date;originalResult:SeasonMatchCorrectionResult;correctedResult:SeasonMatchCorrectionResult;}
export interface SeasonMatchStatusHistoryEntry{fromStatus:SeasonMatchStatus;toStatus:SeasonMatchStatus;reason:string|null;changedBy:Types.ObjectId;changedAt:Date;fromKickoffAt?:Date|null;toKickoffAt?:Date|null;}
export interface SeasonGoalFields{_id?:Types.ObjectId;scoringSeasonTeamRef:Types.ObjectId;scorerPlayerRef:Types.ObjectId|null;playerSeasonTeamRef:Types.ObjectId|null;goalType:SeasonGoalType;isPenalty?:boolean;period?:MatchTimedPeriod|null;minute?:number|null;addedMinutes?:number|null;createdAt?:Date;}
export interface SeasonOnFieldPenaltyFields{_id?:Types.ObjectId;seasonTeamRef:Types.ObjectId;playerRef:Types.ObjectId;result:OnFieldPenaltyResult;period?:MatchTimedPeriod|null;minute?:number|null;addedMinutes?:number|null;createdAt?:Date;updatedAt?:Date;}
export interface SeasonShootoutKick{_id?:Types.ObjectId;sequence:number;seasonTeamRef:Types.ObjectId;playerRef:Types.ObjectId;result:ShootoutKickResult;createdAt?:Date;updatedAt?:Date;}
export interface SeasonMatchCardFields{_id?:Types.ObjectId;seasonTeamRef:Types.ObjectId;playerRef:Types.ObjectId;cardType:SeasonCardType;period?:MatchTimedPeriod|null;minute?:number|null;addedMinutes?:number|null;createdAt?:Date;}
export interface SeasonPenaltyShootout{status:ShootoutStatus;homeTeamScore:number;awayTeamScore:number;kicks:SeasonShootoutKick[];}
export interface SeasonMatchManOfTheMatchFields{playerRef:Types.ObjectId;seasonTeamRef:Types.ObjectId;awardedAt:Date;awardedBy:Types.ObjectId;updatedAt:Date;}
export interface SeasonMatchFields{seasonRef:Types.ObjectId;matchNumber:number;roundNumber:number;legNumber?:1|2;tieRef?:Types.ObjectId|null;stage:SeasonMatchStage;groupRef:Types.ObjectId|null;kickoffAt:Date;venueRef:Types.ObjectId;homeSeasonTeamRef:Types.ObjectId;awaySeasonTeamRef:Types.ObjectId;status:SeasonMatchStatus;matchDurationMinutes:number;tieBreakingRules:MatchTieBreakingRules;actualStartedAt:Date|null;phase:MatchPhase;clock:MatchClock;goals:SeasonGoalFields[];cards?:SeasonMatchCardFields[];onFieldPenaltyEvents?:SeasonOnFieldPenaltyFields[];penaltyShootout:SeasonPenaltyShootout|null;winnerSeasonTeamRef:Types.ObjectId|null;manOfTheMatch?:SeasonMatchManOfTheMatchFields|null;notes:string|null;resolutionHistory:SeasonMatchResolutionEntry[];resolution?:SeasonMatchResolution|null;officialResultReopenHistory?:SeasonMatchOfficialResultReopenHistoryEntry[];voidReopenHistory?:SeasonMatchVoidReopenHistoryEntry[];tossDecision?:SeasonMatchTossDecision|null;tossDecisionReopenHistory?:SeasonMatchTossDecisionReopenHistoryEntry[];replayHistory?:SeasonMatchReplayAttempt[];statusHistory?:SeasonMatchStatusHistoryEntry[];correctionHistory?:SeasonMatchCorrectionHistoryEntry[];auditHistory?:MatchAuditHistoryEntry[];eventAuditHistory?:MatchEventAuditHistoryEntry[];}
export interface SeasonMatchEntity extends SeasonMatchFields{_id:Types.ObjectId;createdAt:Date;updatedAt:Date;}
export interface SeasonMatchListFilter{seasonRef:Types.ObjectId;stage?:SeasonMatchStage;groupRef?:Types.ObjectId|null;status?:SeasonMatchStatus;matchNumber?:number;homeSeasonTeamRef?:Types.ObjectId|{$in:Types.ObjectId[]};awaySeasonTeamRef?:Types.ObjectId|{$in:Types.ObjectId[]};kickoffAt?:{$gte?:Date;$lte?:Date};$or?:Array<Partial<SeasonMatchListFilter>>;$and?:Array<{ $or:Array<Partial<SeasonMatchListFilter>> }>; }
export interface MatchTeamSnapshot{_id:Types.ObjectId;displayName:string;logoSnapshot:Asset|null;teamRef:{_id:Types.ObjectId;name:string;shortName:string|null;logo:Asset|null}|Types.ObjectId;}
export interface MatchPlayerSnapshot{_id:Types.ObjectId;name:string;profilePic:Asset|null;}
export interface PopulatedSeasonGoal extends Omit<SeasonGoalFields,"scoringSeasonTeamRef"|"scorerPlayerRef"|"playerSeasonTeamRef">{_id:Types.ObjectId;scoringSeasonTeamRef:Types.ObjectId|MatchTeamSnapshot;scorerPlayerRef:Types.ObjectId|MatchPlayerSnapshot|null;playerSeasonTeamRef:Types.ObjectId|MatchTeamSnapshot|null;createdAt?:Date;}
export interface PopulatedSeasonMatchCard extends Omit<SeasonMatchCardFields,"seasonTeamRef"|"playerRef">{_id:Types.ObjectId;seasonTeamRef:Types.ObjectId|MatchTeamSnapshot;playerRef:Types.ObjectId|MatchPlayerSnapshot;createdAt?:Date;}
export interface PopulatedSeasonOnFieldPenalty extends Omit<SeasonOnFieldPenaltyFields,"seasonTeamRef"|"playerRef">{_id:Types.ObjectId;seasonTeamRef:Types.ObjectId|MatchTeamSnapshot;playerRef:Types.ObjectId|MatchPlayerSnapshot;createdAt?:Date;updatedAt?:Date;}
export interface PopulatedSeasonManOfTheMatch extends Omit<SeasonMatchManOfTheMatchFields,"playerRef"|"seasonTeamRef">{playerRef:Types.ObjectId|MatchPlayerSnapshot;seasonTeamRef:Types.ObjectId|MatchTeamSnapshot;}
export interface PopulatedSeasonMatch extends Omit<SeasonMatchEntity,"homeSeasonTeamRef"|"awaySeasonTeamRef"|"winnerSeasonTeamRef"|"goals"|"cards"|"onFieldPenaltyEvents"|"venueRef"|"manOfTheMatch">{manOfTheMatch?:PopulatedSeasonManOfTheMatch|null;venueRef:Types.ObjectId|{_id:Types.ObjectId;name:string;location:string|null;image:Asset|null}|null;homeSeasonTeamRef:Types.ObjectId|MatchTeamSnapshot;awaySeasonTeamRef:Types.ObjectId|MatchTeamSnapshot;winnerSeasonTeamRef:Types.ObjectId|MatchTeamSnapshot|null;goals:PopulatedSeasonGoal[];cards?:PopulatedSeasonMatchCard[];onFieldPenaltyEvents?:PopulatedSeasonOnFieldPenalty[];}
