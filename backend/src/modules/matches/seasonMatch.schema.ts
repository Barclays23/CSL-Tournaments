import { z } from "zod";
import { paginationSchema } from "../../shared/dto/pagination.dto.js";
const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");
const stage = z.enum([
  "group",
  "round_of_16",
  "quarter_final",
  "semi_final",
  "third_place",
  "final",
]);
const status = z.enum(["scheduled","live","completed","postponed","cancelled","abandoned"]);
const regularDuration=z.coerce.number().int().min(10).max(120).refine(v=>v%2===0);
const extraDuration=z.coerce.number().int().positive().refine(v=>v%2===0);
const tieBreakingRules=z.object({extraTime:z.object({isAllowed:z.boolean(),durationMinutes:extraDuration}).strict(),penaltyShootout:z.object({isAllowed:z.boolean()}).strict()}).strict();
const eventTiming=z.object({period:z.enum(["first_half","second_half","extra_time_first_half","extra_time_second_half"]).nullable().optional(),minute:z.number().int().positive().nullable().optional(),addedMinutes:z.number().int().nonnegative().optional()}).strict();
const kick = z
  .object({
    _id: objectId.optional(),
    sequence: z.number().int().positive().optional(),
    seasonTeamRef: objectId,
    playerRef: objectId,
    result: z.enum(["scored", "missed", "saved"]),
  })
  .strict();
const shootout = z
  .object({
    status: z.enum(["pending", "completed"]),
    // Compatibility fields only: scores are always derived by the service.
    homeTeamScore: z.coerce.number().int().min(0).optional(),
    awayTeamScore: z.coerce.number().int().min(0).optional(),
    kicks: z.array(kick).max(30),
  })
  .strict();
const fields = {
  matchNumber: z.coerce.number().int().min(1).max(100),
  roundNumber: z.coerce.number().int().positive(),
  legNumber: z.coerce.number().int().min(1).max(2).optional(),
  tieRef: objectId.nullable().optional(),
  stage,
  groupRef: objectId.nullable().optional(),
  kickoffAt: z.coerce.date(),
  venueRef: objectId,
  homeSeasonTeamRef: objectId,
  awaySeasonTeamRef: objectId,
  notes: z.string().trim().max(1000).nullable().optional(),
  matchDurationMinutes:regularDuration.optional(),
  tieBreakingRules:tieBreakingRules.optional(),
};
export const seasonMatchCreateSchema = z
  .object(fields)
  .strict()
  .superRefine((v, context) => {
    if (v.homeSeasonTeamRef === v.awaySeasonTeamRef)
      context.addIssue({
        code: "custom",
        path: ["awaySeasonTeamRef"],
        message: "Home and away teams must be different",
      });
    if (v.stage === "group" && !v.groupRef)
      context.addIssue({
        code: "custom",
        path: ["groupRef"],
        message: "Choose a group for a group-stage fixture",
      });
    if (v.stage !== "group" && v.groupRef)
      context.addIssue({
        code: "custom",
        path: ["groupRef"],
        message: "Knockout fixtures cannot belong to a group",
      });
    if (v.stage === "group" && (v.tieBreakingRules?.extraTime.isAllowed || v.tieBreakingRules?.penaltyShootout.isAllowed))
      context.addIssue({
        code: "custom",
        path: ["tieBreakingRules"],
        message: "Group-stage fixtures must have Extra Time and Penalty Shootout disabled",
      });
  });
export const seasonMatchUpdateSchema = z
  .object({
    matchNumber: fields.matchNumber.optional(),
    roundNumber: fields.roundNumber.optional(),
    legNumber: fields.legNumber.optional(),
    tieRef: fields.tieRef.optional(),
    stage: fields.stage.optional(),
    groupRef: fields.groupRef.optional(),
    kickoffAt: fields.kickoffAt.optional(),
    venueRef: fields.venueRef.optional(),
    homeSeasonTeamRef: fields.homeSeasonTeamRef.optional(),
    awaySeasonTeamRef: fields.awaySeasonTeamRef.optional(),
    notes: fields.notes.optional(),
    matchDurationMinutes: fields.matchDurationMinutes.optional(),
  })
  .strict()
  .superRefine((v, context) => {
    if (Object.keys(v).length === 0) {
      context.addIssue({ code: "custom", message: "At least one fixture field is required" });
    }
    if (v.homeSeasonTeamRef && v.awaySeasonTeamRef && v.homeSeasonTeamRef === v.awaySeasonTeamRef) {
      context.addIssue({
        code: "custom",
        path: ["awaySeasonTeamRef"],
        message: "Home and away teams must be different",
      });
    }
    if (v.stage === "group" && v.groupRef === null) {
      context.addIssue({
        code: "custom",
        path: ["groupRef"],
        message: "Choose a group for a group-stage fixture",
      });
    }
    if (v.stage && v.stage !== "group" && v.groupRef) {
      context.addIssue({
        code: "custom",
        path: ["groupRef"],
        message: "Knockout fixtures cannot belong to a group",
      });
    }
  });

export const seasonMatchCorrectionSchema = z
  .object({
    reason: z.string().trim().min(3).max(200),
    goals: z
      .array(
        z
          .object({
            scoringSeasonTeamRef: objectId,
            scorerPlayerRef: objectId.nullable().optional(),
            goalType:z.enum(["normal","own_goal"]),isPenalty:z.boolean().optional(),...eventTiming.shape,
    reason: z.string().trim().min(3).max(200).optional(),
          })
          .strict(),
      )
      .max(100),
    penaltyShootout: shootout.nullable(),
    cards: z.array(z.object({ _id: objectId.optional(), seasonTeamRef: objectId, playerRef: objectId, cardType: z.enum(["yellow_card", "red_card", "second_yellow"]), ...eventTiming.shape }).strict()).max(100).optional(),
    onFieldPenaltyEvents: z.array(z.object({ _id: objectId.optional(), seasonTeamRef: objectId, playerRef: objectId, result: z.enum(["saved", "missed"]), ...eventTiming.shape }).strict()).max(100).optional(),
  })
  .strict();
export const seasonMatchRescheduleSchema = z
  .object({
    kickoffAt: z.coerce.date(),
    reason: z.string().trim().min(3).max(200).optional(),
  })
  .strict();

export const tieBreakingRulesUpdateSchema = z.object({
  tieBreakingRules,
  reason: z.string().trim().min(3).max(200).optional(),
}).strict();

export const pauseMatchClockSchema = z.object({
  reason: z.enum(["player_injury", "serious_injury", "medical_emergency", "heavy_rain", "lightning_thunderstorm", "strong_wind", "poor_ground_conditions", "floodlight_failure", "player_fight", "fight_between_teams", "argument_between_players", "fight_involving_substitutes_or_officials", "goal_controversy", "offside_controversy", "penalty_decision_dispute", "referee_decision_dispute", "crowd_disturbance", "spectator_entered_ground", "security_issue", "referee_consultation", "player_equipment_issue", "goal_net_issue", "technical_issue", "other"]),
  details: z.string().trim().min(3).max(200).optional(),
}).strict().refine((value) => value.reason !== "other" || Boolean(value.details?.trim()), {
  message: "Please describe the reason when Other Reason is selected.",
  path: ["details"],
});
export const undoAccidentalStartSchema = z.object({ reason: z.string().trim().min(3).max(200) }).strict();

export const matchStatusActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("postpone"), reason: z.string().trim().min(3).max(200) }).strict(),
  z.object({ action: z.literal("cancel"), reason: z.string().trim().min(3).max(200) }).strict(),
  z.object({ action: z.literal("abandon"), reason: z.string().trim().min(3).max(200) }).strict(),
  z.object({ action: z.literal("resume") }).strict(),
]);

export const actualKickoffCorrectionSchema = z.object({
  actualStartedAt: z.coerce.date(),
  reason: z.string().trim().min(3).max(200),
}).strict();

export const matchClockCorrectionSchema = z.object({
  periodElapsedSecondsByPeriod: z.object({
    firstHalf: z.number().int().nonnegative().optional(),
    secondHalf: z.number().int().nonnegative().optional(),
    extraTimeFirstHalf: z.number().int().nonnegative().optional(),
    extraTimeSecondHalf: z.number().int().nonnegative().optional(),
  }).strict().refine(v => Object.keys(v).length > 0, "Provide at least one period correction"),
  reason: z.string().trim().min(3).max(200),
}).strict();

export const matchPhaseTransitionSchema = z.object({
  action: z.enum(["half_time", "start_second_half", "regular_full_time", "start_extra_time", "extra_time_half_time", "start_extra_time_second_half", "end_extra_time", "start_penalty_shootout", "complete_penalty_shootout"]),
}).strict();

export const matchPhaseCorrectionSchema = z.object({
  phase: z.enum(["first_half", "half_time", "second_half", "regular_full_time", "extra_time_first_half", "extra_time_half_time", "extra_time_second_half", "extra_time_completed", "penalty_shootout", "penalty_shootout_completed"]),
  reason: z.string().trim().min(3).max(200),
}).strict();

export const seasonMatchQuerySchema = paginationSchema
  .extend({
    stage: stage.optional(),
    groupRef: objectId.nullable().optional(),
    status: status.optional(),
    dateFrom: z.coerce.date().optional(),
    dateTo: z.coerce.date().optional(),
    seasonTeamRef: objectId.optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(["matchNumber", "kickoffAt"]).optional(),
  })
  .strict();
export const seasonGoalSchema = z
  .object({
    scoringSeasonTeamRef: objectId,
    scorerPlayerRef: objectId.nullable().optional(),
    goalType:z.enum(["normal","own_goal"]),isPenalty:z.boolean().optional(),...eventTiming.shape,
    reason: z.string().trim().min(3).max(200).optional(),
  })
  .strict();
export const onFieldPenaltyEventSchema = z.object({
  seasonTeamRef: objectId,
  playerRef: objectId,
  result: z.enum(["saved", "missed"]),
  ...eventTiming.shape,
  reason: z.string().trim().min(3).max(200).optional(),
}).strict();

export const seasonMatchManOfTheMatchSchema = z.object({
  playerRef: objectId,
  seasonTeamRef: objectId,
}).strict();

export const seasonMatchCardSchema = z
  .object({
    seasonTeamRef: objectId,
    playerRef: objectId,
    cardType:z.enum(["yellow_card","red_card","second_yellow"]),...eventTiming.shape,
    reason: z.string().trim().min(3).max(200).optional(),
  })
  .strict();


export const matchEventDeleteSchema = z.object({
  reason: z.string().trim().min(3).max(200).optional(),
}).strict();

export const shootoutKickCreateSchema = z.object({
  seasonTeamRef: objectId,
  playerRef: objectId,
  result: z.enum(["scored", "missed", "saved"]),
  reason: z.string().trim().min(3).max(200).optional(),
}).strict();

export const shootoutKickUpdateSchema = z.object({
  seasonTeamRef: objectId.optional(),
  playerRef: objectId.optional(),
  result: z.enum(["scored", "missed", "saved"]).optional(),
  sequence: z.number().int().positive().optional(),
  reason: z.string().trim().min(3).max(200).optional(),
}).strict().refine(
  (value) => value.seasonTeamRef !== undefined || value.playerRef !== undefined || value.result !== undefined || value.sequence !== undefined,
  "At least one kick field is required",
);

export const decideMatchByTossSchema = z.object({ winnerSeasonTeamRef: objectId, reason: z.string().trim().min(3).max(200) }).strict();

export const reopenOfficialResultSchema = z.object({ reason: z.string().trim().min(3).max(200) }).strict();
export const reopenCompletedMatchSchema = reopenOfficialResultSchema;
export const reopenVoidedMatchSchema = reopenOfficialResultSchema;
export const withdrawTossDecisionSchema = reopenOfficialResultSchema;

export const resolveSeasonMatchSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("reschedule"), kickoffAt: z.coerce.date(), venueRef: objectId.optional(), reason: z.string().trim().min(3).max(200) }).strict(),
  z.object({ decision: z.literal("resume"), kickoffAt: z.coerce.date().optional(), venueRef: objectId.optional(), reason: z.string().trim().min(3).max(200) }).strict(),
  z.object({ decision: z.literal("replay"), kickoffAt: z.coerce.date().optional(), venueRef: objectId.optional(), reason: z.string().trim().min(3).max(200) }).strict(),
  z.object({ decision: z.literal("official_result"), reason: z.string().trim().min(3).max(200), homeAdjustment: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0), awayAdjustment: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0) }).strict(),
  z.object({ decision: z.literal("void"), reason: z.string().trim().min(3).max(200) }).strict(),
]);
