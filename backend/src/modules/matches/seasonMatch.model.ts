import { Schema, model } from "mongoose";
import type {
  SeasonMatchFields,
  SeasonGoalFields,
  SeasonMatchCardFields,
  SeasonOnFieldPenaltyFields,
  MatchClock,
} from "./seasonMatch.types.js";

const eventTimingFields = {
  period: {
    type: String,
    enum: [
      "first_half",
      "second_half",
      "extra_time_first_half",
      "extra_time_second_half",
    ],
    default: null,
  },
  minute: {
    type: Number,
    default: null,
    min: 1,
    validate: {
      validator: (v: number | null) => v === null || Number.isInteger(v),
    },
  },
  addedMinutes: {
    type: Number,
    default: 0,
    min: 0,
    validate: {
      validator: (v: number | null) => v === null || Number.isInteger(v),
    },
  },
};
const goalSchema = new Schema<SeasonGoalFields>(
  {
    scoringSeasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      required: true,
    },
    scorerPlayerRef: {
      type: Schema.Types.ObjectId,
      ref: "Player",
      default: null,
    },
    playerSeasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      default: null,
    },
    goalType: { type: String, enum: ["normal", "own_goal"], required: true },
    isPenalty: { type: Boolean, default: false },
    ...eventTimingFields,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const cardSchema = new Schema<SeasonMatchCardFields>(
  {
    seasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      required: true,
    },
    playerRef: { type: Schema.Types.ObjectId, ref: "Player", required: true },
    cardType: {
      type: String,
      enum: ["yellow_card", "red_card", "second_yellow"],
      required: true,
    },
    ...eventTimingFields,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const onFieldPenaltyEventSchema = new Schema<SeasonOnFieldPenaltyFields>(
  {
    seasonTeamRef: { type: Schema.Types.ObjectId, ref: "SeasonTeam", required: true },
    playerRef: { type: Schema.Types.ObjectId, ref: "Player", required: true },
    result: { type: String, enum: ["saved", "missed"], required: true },
    ...eventTimingFields,
  },
  { timestamps: true },
);

const kickSchema = new Schema(
  {
    sequence: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    seasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      required: true,
    },
    playerRef: { type: Schema.Types.ObjectId, ref: "Player", required: true },
    result: {
      type: String,
      enum: ["scored", "missed", "saved"],
      required: true,
    },
  },
  { timestamps: true },
);

const shootoutSchema = new Schema(
  {
    status: { type: String, enum: ["pending", "completed"], required: true },
    homeTeamScore: { type: Number, min: 0, required: true },
    awayTeamScore: { type: Number, min: 0, required: true },
    kicks: { type: [kickSchema], default: [] },
  },
  { _id: false },
);

const statusHistorySchema = new Schema(
  {
    fromStatus: {
      type: String,
      enum: [
        "scheduled",
        "live",
        "completed",
        "postponed",
        "cancelled",
        "abandoned",
      ],
      required: true,
    },
    toStatus: {
      type: String,
      enum: [
        "scheduled",
        "live",
        "completed",
        "postponed",
        "cancelled",
        "abandoned",
      ],
      required: true,
    },
    reason: { type: String, default: null, trim: true, maxlength: 200 },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    changedAt: { type: Date, required: true },
    fromKickoffAt: { type: Date, default: null },
    toKickoffAt: { type: Date, default: null },
  },
  { _id: false, timestamps: false },
);

const correctionResultSchema = new Schema(
  {
    homeScore: { type: Number, min: 0, required: true },
    awayScore: { type: Number, min: 0, required: true },
    goals: { type: [goalSchema], default: [] },
    cards: { type: [cardSchema], default: [] },
    onFieldPenaltyEvents: { type: [onFieldPenaltyEventSchema], default: [] },
    penaltyShootout: { type: shootoutSchema, default: null },
    winnerSeasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      default: null,
    },
  },
  { _id: false, timestamps: false },
);
const correctionHistorySchema = new Schema(
  {
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 200,
    },
    correctedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    correctedAt: { type: Date, required: true },
    originalResult: { type: correctionResultSchema, required: true },
    correctedResult: { type: correctionResultSchema, required: true },
  },
  { _id: false, timestamps: false },
);
const officialResultSchema = new Schema(
  {
    homeScore: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    awayScore: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    originalHomeScore: { type: Number, min: 0, validate: Number.isSafeInteger },
    originalAwayScore: { type: Number, min: 0, validate: Number.isSafeInteger },
    homeAdjustment: { type: Number, min: 0, validate: Number.isSafeInteger },
    awayAdjustment: { type: Number, min: 0, validate: Number.isSafeInteger },
  },
  { _id: false },
);
const matchResolutionSchema = new Schema(
  {
    decision: {
      type: String,
      enum: [
        "pending",
        "reschedule",
        "resume",
        "replay",
        "official_result",
        "void",
      ],
      required: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 200,
    },
    decidedAt: { type: Date, default: null },
    decidedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    officialResult: { type: officialResultSchema, default: null },
    scheduledAt: { type: Date, default: null },
  },
  { _id: false, timestamps: false },
);
const replayAttemptSchema = new Schema(
  {
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 200,
    },
    archivedAt: { type: Date, required: true },
    actualStartedAt: { type: Date, default: null },
    phase: { type: String, default: null },
    clock: {
      type: new Schema(
        {
          isRunning: { type: Boolean, required: true },
          clockStartedAt: { type: Date, default: null },
          periodElapsedSecondsByPeriod: {
            type: new Schema(
              {
                firstHalf: { type: Number, default: 0 },
                secondHalf: { type: Number, default: 0 },
                extraTimeFirstHalf: { type: Number, default: 0 },
                extraTimeSecondHalf: { type: Number, default: 0 },
              },
              { _id: false },
            ),
            required: true,
          },
        },
        { _id: false },
      ),
      required: true,
    },
    goals: { type: [goalSchema], default: [] },
    cards: { type: [cardSchema], default: [] },
    onFieldPenaltyEvents: { type: [onFieldPenaltyEventSchema], default: [] },
    penaltyShootout: { type: shootoutSchema, default: null },
    homeScore: { type: Number, required: true, min: 0 },
    awayScore: { type: Number, required: true, min: 0 },
  },
  { _id: false, timestamps: false },
);
const tossDecisionSchema = new Schema({
  decision: { type: String, enum: ["toss"], required: true, default: "toss" },
  winnerSeasonTeamRef: { type: Schema.Types.ObjectId, ref: "SeasonTeam", required: true },
  reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
  decidedAt: { type: Date, required: true },
  decidedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { _id: false, timestamps: false });
const officialResultReopenHistorySchema = new Schema(
  {
    previousDecision: {
      reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
      decidedAt: { type: Date, required: true },
      decidedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
      officialResult: { type: officialResultSchema, required: true },
    },
    reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
    reopenedAt: { type: Date, required: true },
    reopenedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { _id: false, timestamps: false },
);
const tossDecisionReopenHistorySchema = new Schema({ previousDecision: { type: tossDecisionSchema, required: true }, reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 }, withdrawnAt: { type: Date, required: true }, withdrawnBy: { type: Schema.Types.ObjectId, ref: "User", required: true } }, { _id: false, timestamps: false });
const voidReopenHistorySchema = new Schema(
  {
    previousDecision: {
      reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
      decidedAt: { type: Date, required: true },
      decidedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    },
    reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
    reopenedAt: { type: Date, required: true },
    reopenedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { _id: false, timestamps: false },
);
const resolutionSchema = new Schema(
  {
    status: { type: String, enum: ["cancelled", "abandoned"], required: true },
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 200,
    },
    decidedAt: { type: Date, required: true },
  },
  { _id: false, timestamps: false },
);

const extraTimeRuleSchema = new Schema(
  {
    isAllowed: { type: Boolean, required: true },
    durationMinutes: {
      type: Number,
      required: true,
      validate: {
        validator: (v: number) => Number.isInteger(v) && v > 0 && v % 2 === 0,
      },
    },
  },
  { _id: false },
);
const tieBreakingRulesSchema = new Schema(
  {
    extraTime: { type: extraTimeRuleSchema, required: true },
    penaltyShootout: {
      type: new Schema(
        { isAllowed: { type: Boolean, required: true } },
        { _id: false },
      ),
      required: true,
    },
  },
  { _id: false },
);
const clockSchema = new Schema<MatchClock>(
  {
    isRunning: { type: Boolean, required: true, default: false },
    clockStartedAt: { type: Date, default: null },
    periodElapsedSecondsByPeriod: {
      type: new Schema(
        {
          firstHalf: {
            type: Number,
            default: 0,
            min: 0,
            validate: Number.isInteger,
          },
          secondHalf: {
            type: Number,
            default: 0,
            min: 0,
            validate: Number.isInteger,
          },
          extraTimeFirstHalf: {
            type: Number,
            default: 0,
            min: 0,
            validate: Number.isInteger,
          },
          extraTimeSecondHalf: {
            type: Number,
            default: 0,
            min: 0,
            validate: Number.isInteger,
          },
        },
        { _id: false },
      ),
      required: true,
      default: () => ({}),
    },
  },
  { _id: false },
);
const auditSnapshotSchema = new Schema(
  {
    status: {
      type: String,
      enum: [
        "scheduled",
        "live",
        "completed",
        "postponed",
        "cancelled",
        "abandoned",
      ],
      default: undefined,
    },
    phase: {
      type: String,
      enum: [
        "first_half",
        "half_time",
        "second_half",
        "regular_full_time",
        "extra_time_first_half",
        "extra_time_half_time",
        "extra_time_second_half",
        "extra_time_completed",
        "penalty_shootout",
        "penalty_shootout_completed",
        "full_time",
      ],
      default: undefined,
    },
    actualStartedAt: { type: Date, default: undefined },
    clock: { type: clockSchema, default: undefined },
    tieBreakingRules: { type: tieBreakingRulesSchema, default: undefined },
    kickoffAt: { type: Date, default: undefined },
    winnerSeasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      default: undefined,
    },
    penaltyShootout: { type: shootoutSchema, default: undefined },
    score: {
      type: new Schema(
        {
          homeScore: { type: Number, required: true },
          awayScore: { type: Number, required: true },
        },
        { _id: false },
      ),
      default: undefined,
    },
    officialResult: { type: officialResultSchema, default: undefined },
    resolution: { type: matchResolutionSchema, default: undefined },
    tossDecision: { type: tossDecisionSchema, default: undefined },
  },
  { _id: false, strict: true },
);
const auditHistorySchema = new Schema(
  {
    action: {
      type: String,
      enum: [
        "start_match",
        "undo_start",
        "pause_clock",
        "resume_clock",
        "phase_transition",
        "phase_correction",
        "status_change",
        "tie_breaking_rules_change",
        "deciding_rules_change", // Legacy audit entries
        "actual_kickoff_correction",
        "clock_correction",
        "shootout_update",
        "completed_match_correction",
        "toss_decision",
        "toss_decision_withdrawn",
        "shootout_reopened",
        "official_result_reopened",
        "void_reopened",
        "completed_match_reopened",
      ],
      required: true,
    },
    actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
    timestamp: { type: Date, required: true },
    previousValue: { type: auditSnapshotSchema, required: true },
    newValue: { type: auditSnapshotSchema, required: true },
    reason: { type: String, default: null, trim: true, maxlength: 200 },
    pauseReasonCode: {
      type: String,
      enum: [
        "player_injury",
        "serious_injury",
        "medical_emergency",
        "heavy_rain",
        "lightning_thunderstorm",
        "strong_wind",
        "poor_ground_conditions",
        "floodlight_failure",
        "player_fight",
        "fight_between_teams",
        "argument_between_players",
        "fight_involving_substitutes_or_officials",
        "goal_controversy",
        "offside_controversy",
        "penalty_decision_dispute",
        "referee_decision_dispute",
        "crowd_disturbance",
        "spectator_entered_ground",
        "security_issue",
        "referee_consultation",
        "player_equipment_issue",
        "goal_net_issue",
        "technical_issue",
        "other",
      ],
      default: undefined,
    },
    pauseReasonCategory: {
      type: String,
      enum: [
        "medical",
        "weather_ground",
        "players_team_fights",
        "referee_decisions_disputes",
        "discipline_security",
        "officials_equipment",
        "other",
      ],
      default: undefined,
    },
    pauseDetails: {
      type: String,
      default: undefined,
      trim: true,
      maxlength: 200,
    },
  },
  { _id: false, timestamps: false },
);
const eventAuditValueSchema = new Schema(
  {
    eventType: { type: String, enum: ["goal", "card", "shootout_kick", "on_field_penalty"], required: true },
    eventId: { type: Schema.Types.ObjectId, required: true },
    scoringSeasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      default: undefined,
    },
    scorerPlayerRef: {
      type: Schema.Types.ObjectId,
      ref: "Player",
      default: undefined,
    },
    playerSeasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      default: undefined,
    },
    goalType: {
      type: String,
      enum: ["normal", "own_goal"],
      default: undefined,
    },
    isPenalty: { type: Boolean, default: undefined },
    seasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      default: undefined,
    },
    playerRef: {
      type: Schema.Types.ObjectId,
      ref: "Player",
      default: undefined,
    },
    cardType: {
      type: String,
      enum: ["yellow_card", "red_card", "second_yellow"],
      default: undefined,
    },
    period: {
      type: String,
      enum: [
        "first_half",
        "second_half",
        "extra_time_first_half",
        "extra_time_second_half",
      ],
      default: null,
    },
    minute: { type: Number, min: 1, default: null },
    addedMinutes: { type: Number, min: 0, default: 0 },
    sequence: { type: Number, min: 1, default: undefined },
    result: { type: String, enum: ["scored", "missed", "saved"], default: undefined },
    updatedAt: { type: Date, default: null },
    createdAt: { type: Date, default: null },
  },
  { _id: false, strict: true },
);
const eventAuditHistorySchema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, required: true },
    eventType: { type: String, enum: ["goal", "card", "shootout_kick", "on_field_penalty"], required: true },
    operation: {
      type: String,
      enum: ["created", "updated", "deleted"],
      required: true,
    },
    actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
    timestamp: { type: Date, required: true },
    previousValue: { type: eventAuditValueSchema, default: null },
    newValue: { type: eventAuditValueSchema, default: null },
    reason: { type: String, default: null, trim: true, maxlength: 200 },
  },
  { _id: false, timestamps: false },
);

const manOfTheMatchSchema = new Schema({
  playerRef: { type: Schema.Types.ObjectId, ref: "Player", required: true },
  seasonTeamRef: { type: Schema.Types.ObjectId, ref: "SeasonTeam", required: true },
  awardedAt: { type: Date, required: true },
  awardedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  updatedAt: { type: Date, required: true },
}, { _id: false, timestamps: false });

const schema = new Schema<SeasonMatchFields>(
  {
    seasonRef: {
      type: Schema.Types.ObjectId,
      ref: "Season",
      required: true,
      immutable: true,
    },
    matchNumber: { type: Number, required: true, min: 1 },
    roundNumber: { type: Number, required: true, min: 1, validate: { validator: Number.isSafeInteger, message: "Round number must be a positive integer" } },
    legNumber: { type: Number, enum: [1, 2], default: 1, required: true },
    tieRef: { type: Schema.Types.ObjectId, default: null },
    stage: {
      type: String,
      enum: [
        "group",
        "round_of_16",
        "quarter_final",
        "semi_final",
        "third_place",
        "final",
      ],
      required: true,
    },
    groupRef: { type: Schema.Types.ObjectId, ref: "Group", default: null },
    kickoffAt: { type: Date, required: true },
    venueRef: { type: Schema.Types.ObjectId, ref: "Venue", required: true },
    homeSeasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      required: true,
    },
    awaySeasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      required: true,
    },
    status: {
      type: String,
      enum: [
        "scheduled",
        "live",
        "completed",
        "postponed",
        "cancelled",
        "abandoned",
      ],
      default: "scheduled",
    },
    matchDurationMinutes: {
      type: Number,
      required: true,
      validate: {
        validator: (v: number) =>
          Number.isInteger(v) && v >= 10 && v <= 120 && v % 2 === 0,
      },
    },
    tieBreakingRules: { type: tieBreakingRulesSchema, required: true },
    actualStartedAt: { type: Date, default: null },
    phase: {
      type: String,
      enum: [
        "first_half",
        "half_time",
        "second_half",
        "regular_full_time",
        "extra_time_first_half",
        "extra_time_half_time",
        "extra_time_second_half",
        "extra_time_completed",
        "penalty_shootout",
        "penalty_shootout_completed",
        "full_time",
      ],
      default: null,
    },
    clock: {
      type: clockSchema as Schema<MatchClock>,
      required: true,
      default: () => ({
        isRunning: false,
        clockStartedAt: null,
        periodElapsedSecondsByPeriod: {
          firstHalf: 0,
          secondHalf: 0,
          extraTimeFirstHalf: 0,
          extraTimeSecondHalf: 0,
        },
      }),
    },
    goals: { type: [goalSchema], default: [] },
    cards: { type: [cardSchema], default: [] },
    onFieldPenaltyEvents: { type: [onFieldPenaltyEventSchema], default: [] },
    penaltyShootout: { type: shootoutSchema, default: null },
    manOfTheMatch: { type: manOfTheMatchSchema, default: null },
    winnerSeasonTeamRef: {
      type: Schema.Types.ObjectId,
      ref: "SeasonTeam",
      default: null,
    },
    notes: { type: String, default: null, trim: true },
    resolutionHistory: { type: [resolutionSchema], default: [] },
    resolution: { type: matchResolutionSchema, default: null },
    officialResultReopenHistory: { type: [officialResultReopenHistorySchema], default: [] },
    voidReopenHistory: { type: [voidReopenHistorySchema], default: [] },
    tossDecision: { type: tossDecisionSchema, default: null },
    tossDecisionReopenHistory: { type: [tossDecisionReopenHistorySchema], default: [] },
    replayHistory: { type: [replayAttemptSchema], default: [] },
    statusHistory: { type: [statusHistorySchema], default: [] },
    correctionHistory: { type: [correctionHistorySchema], default: [] },
    auditHistory: { type: [auditHistorySchema], default: [] },
    eventAuditHistory: { type: [eventAuditHistorySchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

// Group-stage tie-breaking-rule restrictions are enforced in Zod and the service layer.
schema.index({ seasonRef: 1, matchNumber: 1 }, { unique: true });
schema.index({ seasonRef: 1, kickoffAt: 1 });
schema.index({ seasonRef: 1, stage: 1, groupRef: 1, roundNumber: 1 });
schema.index({ seasonRef: 1, tieRef: 1, legNumber: 1 }, { unique: true, partialFilterExpression: { tieRef: { $type: "objectId" } } });
schema.index({
  seasonRef: 1,
  stage: 1,
  groupRef: 1,
  homeSeasonTeamRef: 1,
  awaySeasonTeamRef: 1,
});
schema.index({ seasonRef: 1, stage: 1, groupRef: 1, status: 1 });
schema.index({ seasonRef: 1, homeSeasonTeamRef: 1, kickoffAt: -1 });
schema.index({ seasonRef: 1, awaySeasonTeamRef: 1, kickoffAt: -1 });
schema.index({ "manOfTheMatch.playerRef": 1, seasonRef: 1 });

export const SeasonMatchModel = model<SeasonMatchFields>("SeasonMatch", schema);
