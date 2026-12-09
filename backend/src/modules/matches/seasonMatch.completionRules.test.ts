import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { calculateCompletedMatchWinner } from "./seasonMatch.completionRules.js";
import type {
  SeasonMatchFields,
  SeasonGoalFields,
  SeasonPenaltyShootout,
} from "./seasonMatch.types.js";
import { assertMatchStatusTransition } from "./seasonMatch.statusRules.js";

const home = new Types.ObjectId("507f1f77bcf86cd799439011");
const away = new Types.ObjectId("507f1f77bcf86cd799439012");
const player = new Types.ObjectId("507f1f77bcf86cd799439013");
const outsider = new Types.ObjectId("507f1f77bcf86cd799439014");

const matchRules = {
  groupStageDrawAllowed: true,
  knockoutDrawRequiresShootout: true,
};
const pointsRules = { win: 3, draw: 1, loss: 0 };

function normalGoal(team: Types.ObjectId): SeasonGoalFields {
  return {
    scoringSeasonTeamRef: team,
    scorerPlayerRef: player,
    playerSeasonTeamRef: team,
    goalType: "normal",
  };
}

function completedMatch(
  overrides: Partial<SeasonMatchFields> = {},
): Pick<
  SeasonMatchFields,
  | "status"
  | "stage"
  | "homeSeasonTeamRef"
  | "awaySeasonTeamRef"
  | "goals"
  | "penaltyShootout"
> &
  Partial<Pick<SeasonMatchFields, "phase" | "tieBreakingRules" | "winnerSeasonTeamRef" | "tossDecision" | "resolution">> {
  const stage = overrides.stage ?? "group";
  return {
    status: "completed",
    stage,
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
    goals: [],
    penaltyShootout: null,
    phase: "full_time",
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: stage !== "group" },
    },
    ...overrides,
  };
}

function shootout(
  overrides: Partial<SeasonPenaltyShootout> = {},
): SeasonPenaltyShootout {
  return {
    status: "completed",
    homeTeamScore: 4,
    awayTeamScore: 3,
    kicks: [],
    ...overrides,
  };
}

function getErrorCode(work: () => unknown, code: string): void {
  assert.throws(
    work,
    (error: unknown) => error instanceof AppError && error.errorCode === code,
  );
}

test("Toss decision is the authoritative winner and inconsistent winner references are rejected", () => {
  const decision = {
    decision: "toss" as const,
    winnerSeasonTeamRef: home,
    reason: "Committee Toss decision",
    decidedAt: new Date("2026-12-01T12:00:00.000Z"),
    decidedBy: player,
  };
  const tossMatch = completedMatch({
    stage: "final",
    goals: [normalGoal(home), normalGoal(away)],
    winnerSeasonTeamRef: home,
    tossDecision: decision,
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  });
  assert.equal(calculateCompletedMatchWinner(tossMatch, matchRules, pointsRules), String(home));
  getErrorCode(() => calculateCompletedMatchWinner({ ...tossMatch, winnerSeasonTeamRef: away }, matchRules, pointsRules), "MATCH_TOSS_WINNER_CONFLICT");
});

test("saved Official Result snapshot is used and must agree with preserved goal events", () => {
  const officialMatch = completedMatch({
    stage: "group",
    goals: [normalGoal(home), normalGoal(away)],
    resolution: {
      decision: "official_result",
      reason: "Committee decision",
      decidedAt: new Date("2026-12-01T12:00:00.000Z"),
      decidedBy: player,
      officialResult: { homeScore: 1, awayScore: 1 },
      scheduledAt: null,
    },
  });
  assert.equal(calculateCompletedMatchWinner(officialMatch, matchRules, pointsRules), null);
  getErrorCode(() => calculateCompletedMatchWinner({ ...officialMatch, resolution: { ...officialMatch.resolution!, officialResult: { homeScore: 2, awayScore: 1 } } }, matchRules, pointsRules), "OFFICIAL_RESULT_SCORE_MISMATCH");
});

test("valid group-stage completion calculates the winner from recorded goal events", () => {
  const winner = calculateCompletedMatchWinner(
    completedMatch({
      goals: [normalGoal(home), normalGoal(home), normalGoal(away)],
    }),
    matchRules,
    pointsRules,
  );

  assert.equal(winner, String(home));
});

test("an incomplete or inconsistent goal record blocks match completion", () => {
  getErrorCode(
    () =>
      calculateCompletedMatchWinner(
        completedMatch({
          goals: [
            {
              scoringSeasonTeamRef: home,
              scorerPlayerRef: null,
              playerSeasonTeamRef: null,
              goalType: "normal",
            },
          ],
        }),
        matchRules,
        pointsRules,
      ),
    "MATCH_SCORE_INVALID",
  );

  getErrorCode(
    () =>
      calculateCompletedMatchWinner(
        completedMatch({ goals: [normalGoal(outsider)] }),
        matchRules,
        pointsRules,
      ),
    "MATCH_SCORE_INVALID",
  );

  getErrorCode(
    () =>
      calculateCompletedMatchWinner(
        completedMatch({ goals: undefined as unknown as SeasonGoalFields[] }),
        matchRules,
        pointsRules,
      ),
    "MATCH_RESULT_INCOMPLETE",
  );
});

test("a tied Group Stage fixture completes as a draw under the Section 17 rule", () => {
  const draw = completedMatch({ goals: [normalGoal(home), normalGoal(away)] });

  assert.equal(
    calculateCompletedMatchWinner(draw, matchRules, pointsRules),
    null,
  );
  // The legacy season toggle cannot override the authoritative Match phase rule.
  assert.equal(
    calculateCompletedMatchWinner(
      draw,
      { ...matchRules, groupStageDrawAllowed: false },
      pointsRules,
    ),
    null,
  );

  getErrorCode(
    () => calculateCompletedMatchWinner(draw, matchRules, null),
    "SEASON_POINTS_RULES_UNAVAILABLE",
  );
});

test("a valid knockout win without a shootout is accepted", () => {
  assert.equal(
    calculateCompletedMatchWinner(
      completedMatch({
        stage: "final",
        goals: [normalGoal(home)],
      }),
      matchRules,
      pointsRules,
    ),
    String(home),
  );
});

test("a tied knockout match requires a completed shootout when configured", () => {
  getErrorCode(
    () =>
      calculateCompletedMatchWinner(
        completedMatch({
          stage: "semi_final",
          goals: [normalGoal(home), normalGoal(away)],
          tieBreakingRules: {
            extraTime: { isAllowed: false, durationMinutes: 10 },
            penaltyShootout: { isAllowed: true },
          },
        }),
        matchRules,
        pointsRules,
      ),
    "SHOOTOUT_REQUIRED",
  );
});

test("a tied knockout match without another configured method is rejected until Toss exists", () => {
  getErrorCode(() => calculateCompletedMatchWinner(completedMatch({ stage: "semi_final", goals: [normalGoal(home), normalGoal(away)], tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } } }), matchRules, pointsRules), "KNOCKOUT_DECISION_REQUIRED");
});

test("a valid knockout shootout determines the winner without changing normal-time score", () => {
  const recordedShootout = shootout({
    homeTeamScore: 4,
    awayTeamScore: 3,
    kicks: [
      ...Array.from({ length: 4 }, () => ({
        seasonTeamRef: home,
        playerRef: player,
        result: "scored" as const,
      })),
      ...Array.from({ length: 3 }, () => ({
        seasonTeamRef: away,
        playerRef: player,
        result: "scored" as const,
      })),
    ],
  });

  assert.equal(
    calculateCompletedMatchWinner(
      completedMatch({
        stage: "final",
        phase: "penalty_shootout_completed",
        goals: [normalGoal(home), normalGoal(away)],
        penaltyShootout: recordedShootout,
        tieBreakingRules: {
          extraTime: { isAllowed: false, durationMinutes: 10 },
          penaltyShootout: { isAllowed: true },
        },
      }),
      matchRules,
      pointsRules,
    ),
    String(home),
  );
});

test("invalid completed shootouts are rejected when tied or inconsistent with successful kicks", () => {
  getErrorCode(
    () =>
      calculateCompletedMatchWinner(
        completedMatch({
          stage: "final",
          phase: "penalty_shootout_completed",
          goals: [normalGoal(home), normalGoal(away)],
          penaltyShootout: shootout({ homeTeamScore: 3, awayTeamScore: 3 }),
          tieBreakingRules: {
            extraTime: { isAllowed: false, durationMinutes: 10 },
            penaltyShootout: { isAllowed: true },
          },
        }),
        matchRules,
        pointsRules,
      ),
    "SHOOTOUT_TIED",
  );

  getErrorCode(
    () =>
      calculateCompletedMatchWinner(
        completedMatch({
          stage: "final",
          phase: "penalty_shootout_completed",
          goals: [normalGoal(home), normalGoal(away)],
          penaltyShootout: shootout({
            homeTeamScore: 4,
            awayTeamScore: 3,
            kicks: [
              ...Array.from({ length: 3 }, () => ({
                seasonTeamRef: home,
                playerRef: player,
                result: "scored" as const,
              })),
              ...Array.from({ length: 3 }, () => ({
                seasonTeamRef: away,
                playerRef: player,
                result: "scored" as const,
              })),
            ],
          }),
        }),
        matchRules,
        pointsRules,
      ),
    "SHOOTOUT_SCORE_MISMATCH",
  );
});

test("shootout scores must be non-negative whole numbers", () => {
  getErrorCode(
    () =>
      calculateCompletedMatchWinner(
        completedMatch({
          stage: "final",
          phase: "penalty_shootout_completed",
          goals: [normalGoal(home), normalGoal(away)],
          penaltyShootout: shootout({ homeTeamScore: -1 }),
        }),
        matchRules,
        pointsRules,
      ),
    "SHOOTOUT_SCORE_INVALID",
  );
});

test("Scheduled and Postponed fixtures cannot transition directly to Completed", () => {
  for (const status of ["scheduled", "postponed"] as const) {
    assert.throws(
      () => assertMatchStatusTransition(status, "completed"),
      (error: unknown) =>
        error instanceof AppError &&
        error.errorCode === "INVALID_MATCH_STATUS_TRANSITION",
    );
  }
});
