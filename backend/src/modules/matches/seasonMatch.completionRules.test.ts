import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import {
  assertPenaltyShootoutCanBeCompleted,
  calculateCompletedMatchWinner,
  calculateOfficialScoreAdjustment,
  deriveMatchScore,
  deriveOnFieldMatchScore,
} from "./seasonMatch.completionRules.js";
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
    kicks: [
      ...Array.from({ length: 4 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 1, seasonTeamRef: home, playerRef: player, result: "scored" as const })),
      ...Array.from({ length: 3 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 5, seasonTeamRef: away, playerRef: player, result: "scored" as const })),
    ],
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
      ...Array.from({ length: 4 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 1, seasonTeamRef: home, playerRef: player, result: "scored" as const })),
      ...Array.from({ length: 3 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 5, seasonTeamRef: away, playerRef: player, result: "scored" as const })),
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
  const tiedCompletedMatch = completedMatch({
    stage: "final",
    phase: "penalty_shootout_completed",
    goals: [normalGoal(home), normalGoal(away)],
    penaltyShootout: shootout({
      homeTeamScore: 3, awayTeamScore: 3,
      kicks: [
        ...Array.from({ length: 3 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 1, seasonTeamRef: home, playerRef: player, result: "scored" as const })),
        ...Array.from({ length: 3 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 4, seasonTeamRef: away, playerRef: player, result: "scored" as const })),
      ],
    }),
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
  });
  assert.equal(calculateCompletedMatchWinner(tiedCompletedMatch, matchRules, pointsRules), null);
  assert.equal(
    calculateCompletedMatchWinner({
      ...tiedCompletedMatch,
      tossDecision: {
        decision: "toss",
        winnerSeasonTeamRef: home,
        reason: "Recorded tie-break Toss",
        decidedAt: new Date("2026-12-15T10:00:00.000Z"),
        decidedBy: player,
      },
      winnerSeasonTeamRef: home,
    }, matchRules, pointsRules),
    String(home),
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
              ...Array.from({ length: 3 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 1, seasonTeamRef: home, playerRef: player, result: "scored" as const })),
              ...Array.from({ length: 3 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 4, seasonTeamRef: away, playerRef: player, result: "scored" as const })),
            ],
          }),
        }),
        matchRules,
        pointsRules,
      ),
    "SHOOTOUT_SCORE_MISMATCH",
  );
});

test("finishing a shootout requires at least three kicks by each team but allows a tied score", () => {
  const insufficientKicks = shootout({
    status: "completed",
    homeTeamScore: 0,
    awayTeamScore: 0,
    kicks: [
      ...Array.from({ length: 2 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 1, seasonTeamRef: home, playerRef: player, result: "missed" as const })),
      ...Array.from({ length: 3 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 3, seasonTeamRef: away, playerRef: player, result: "saved" as const })),
    ],
  });
  getErrorCode(
    () => assertPenaltyShootoutCanBeCompleted({ homeSeasonTeamRef: home, awaySeasonTeamRef: away } as never, insufficientKicks),
    "SHOOTOUT_MINIMUM_KICKS_NOT_MET",
  );

  const tiedShootout = shootout({
    status: "completed",
    homeTeamScore: 0,
    awayTeamScore: 0,
    kicks: [
      ...Array.from({ length: 3 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 1, seasonTeamRef: home, playerRef: player, result: "missed" as const })),
      ...Array.from({ length: 3 }, (_, index) => ({ _id: new Types.ObjectId(), sequence: index + 4, seasonTeamRef: away, playerRef: player, result: "saved" as const })),
    ],
  });
  assert.doesNotThrow(() => assertPenaltyShootoutCanBeCompleted(
    { homeSeasonTeamRef: home, awaySeasonTeamRef: away } as never,
    tiedShootout,
  ));
});

test("a tied shootout requires equal kick counts, but a decisive score does not", () => {
  const equalFiveEach = shootout({
    homeTeamScore: 3,
    awayTeamScore: 3,
    kicks: Array.from({ length: 10 }, (_, index) => ({
      _id: new Types.ObjectId(),
      sequence: index + 1,
      seasonTeamRef: index % 2 === 0 ? home : away,
      playerRef: player,
      result: index < 6 ? "scored" as const : "missed" as const,
    })),
  });
  assert.doesNotThrow(() => assertPenaltyShootoutCanBeCompleted(
    { homeSeasonTeamRef: home, awaySeasonTeamRef: away } as never,
    equalFiveEach,
  ));

  const tiedFourVsThree = shootout({
    homeTeamScore: 3,
    awayTeamScore: 3,
    kicks: [
      ...Array.from({ length: 4 }, (_, index) => ({
        _id: new Types.ObjectId(), sequence: index * 2 + 1, seasonTeamRef: home,
        playerRef: player, result: index < 3 ? "scored" as const : "missed" as const,
      })),
      ...Array.from({ length: 3 }, (_, index) => ({
        _id: new Types.ObjectId(), sequence: index * 2 + 2, seasonTeamRef: away,
        playerRef: player, result: "scored" as const,
      })),
    ].sort((left, right) => left.sequence - right.sequence),
  });
  getErrorCode(
    () => assertPenaltyShootoutCanBeCompleted(
      { homeSeasonTeamRef: home, awaySeasonTeamRef: away } as never,
      tiedFourVsThree,
    ),
    "SHOOTOUT_TIED_KICK_COUNTS_MISMATCH",
  );
  getErrorCode(
    () => calculateCompletedMatchWinner(completedMatch({
      stage: "final",
      goals: [normalGoal(home), normalGoal(away)],
      penaltyShootout: tiedFourVsThree,
      tieBreakingRules: {
        extraTime: { isAllowed: false, durationMinutes: 10 },
        penaltyShootout: { isAllowed: true },
      },
    }), matchRules, pointsRules),
    "SHOOTOUT_TIED_KICK_COUNTS_MISMATCH",
  );

  // Team A has four successful kicks from four attempts; Team B has
  // two goals from three attempts and cannot win even with its remaining kicks.
  const decisiveFourTwo = shootout({
    homeTeamScore: 4,
    awayTeamScore: 2,
    kicks: [
      ...Array.from({ length: 4 }, (_, index) => ({
        _id: new Types.ObjectId(), sequence: index * 2 + 1, seasonTeamRef: home,
        playerRef: player, result: "scored" as const,
      })),
      ...Array.from({ length: 3 }, (_, index) => ({
        _id: new Types.ObjectId(), sequence: index * 2 + 2, seasonTeamRef: away,
        playerRef: player, result: index < 2 ? "scored" as const : "missed" as const,
      })),
    ].sort((left, right) => left.sequence - right.sequence),
  });
  assert.doesNotThrow(() => assertPenaltyShootoutCanBeCompleted(
    { homeSeasonTeamRef: home, awaySeasonTeamRef: away } as never,
    decisiveFourTwo,
  ));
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


test("Official Score Adjustment calculates the requested examples from on-field goals", () => {
  const cases = [
    { onFieldHome: 0, onFieldAway: 0, homeAdjustment: 1, awayAdjustment: 0, finalHome: 1, finalAway: 0 },
    { onFieldHome: 1, onFieldAway: 2, homeAdjustment: 1, awayAdjustment: 0, finalHome: 2, finalAway: 2 },
    { onFieldHome: 1, onFieldAway: 3, homeAdjustment: 0, awayAdjustment: 1, finalHome: 1, finalAway: 4 },
    { onFieldHome: 1, onFieldAway: 1, homeAdjustment: 0, awayAdjustment: 0, finalHome: 1, finalAway: 1 },
  ];
  for (const example of cases) {
    const match = completedMatch({
      goals: [
        ...Array.from({ length: example.onFieldHome }, () => normalGoal(home)),
        ...Array.from({ length: example.onFieldAway }, () => normalGoal(away)),
      ],
    });
    const result = calculateOfficialScoreAdjustment(match, example.homeAdjustment, example.awayAdjustment);
    assert.deepEqual(result, {
      originalHomeScore: example.onFieldHome,
      originalAwayScore: example.onFieldAway,
      homeAdjustment: example.homeAdjustment,
      awayAdjustment: example.awayAdjustment,
      homeScore: example.finalHome,
      awayScore: example.finalAway,
    });
    assert.equal(match.goals.length, example.onFieldHome + example.onFieldAway, "adjustments must not create goal events");
  }
});

test("Official Score Adjustment rejects negative, fractional and unsafe integer values", () => {
  const match = completedMatch();
  for (const [homeAdjustment, awayAdjustment] of [[-1, 0], [0, -1], [0.5, 0], [0, 1.5], [Number.MAX_SAFE_INTEGER + 1, 0]]) {
    assert.throws(
      () => calculateOfficialScoreAdjustment(match, homeAdjustment, awayAdjustment),
      (error: unknown) => error instanceof AppError && error.errorCode === "OFFICIAL_SCORE_ADJUSTMENT_INVALID",
    );
  }
});

test("saved adjustment breakdown is the authoritative completed result and is validated against unchanged events", () => {
  const goals = [normalGoal(home), normalGoal(away), normalGoal(away)];
  const adjustment = calculateOfficialScoreAdjustment(completedMatch({ goals }), 1, 0);
  const officialMatch = completedMatch({
    goals,
    resolution: {
      decision: "official_result",
      reason: "Official award confirmed",
      decidedAt: new Date("2026-12-01T12:00:00.000Z"),
      decidedBy: player,
      officialResult: adjustment,
      scheduledAt: null,
    },
  });
  assert.equal(calculateCompletedMatchWinner(officialMatch, matchRules, pointsRules), null);
  assert.equal(officialMatch.goals.length, 3);
  getErrorCode(
    () => calculateCompletedMatchWinner({
      ...officialMatch,
      resolution: { ...officialMatch.resolution!, officialResult: { ...adjustment, homeAdjustment: 0 } },
    }, matchRules, pointsRules),
    "OFFICIAL_RESULT_SCORE_MISMATCH",
  );
});
