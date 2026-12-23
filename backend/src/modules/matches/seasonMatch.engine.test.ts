import assert from "node:assert/strict";
import test from "node:test";
import { AppError } from "../../shared/errors/appError.js";
import {
  assertPhaseCorrectionIsRollback,
  assertPhaseCorrectionPeriodsComplete,
  resetElapsedPeriodsAfterPhaseCorrection,
  assertClockCorrectionDoesNotPrecedeRecordedEvents,
  assertClockCorrectionDoesNotRegressCompletedPeriods,
  assertTimedPeriodMayEnd,
  eventElapsedSeconds,
  getPeriodElapsedSeconds,
  resolveMatchEventTiming,
  startTimedPeriodClock,
  stopTimedPeriodClock,
  type MatchEventTimingInput,
} from "./seasonMatch.engine.js";
import type { SeasonMatchEntity } from "./seasonMatch.types.js";

const zeroElapsed = {
  firstHalf: 0,
  secondHalf: 0,
  extraTimeFirstHalf: 0,
  extraTimeSecondHalf: 0,
};

function match(overrides: Partial<SeasonMatchEntity> = {}): SeasonMatchEntity {
  return {
    _id: "507f1f77bcf86cd799439011" as unknown as SeasonMatchEntity["_id"],
    seasonRef:
      "507f1f77bcf86cd799439012" as unknown as SeasonMatchEntity["seasonRef"],
    matchNumber: 1,
    roundNumber: 1,
    stage: "group",
    groupRef: null,
    kickoffAt: new Date("2026-11-27T10:00:00.000Z"),
    venueRef:
      "507f1f77bcf86cd799439013" as unknown as SeasonMatchEntity["venueRef"],
    homeSeasonTeamRef:
      "507f1f77bcf86cd799439014" as unknown as SeasonMatchEntity["homeSeasonTeamRef"],
    awaySeasonTeamRef:
      "507f1f77bcf86cd799439015" as unknown as SeasonMatchEntity["awaySeasonTeamRef"],
    status: "live",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    actualStartedAt: new Date("2026-11-27T10:00:00.000Z"),
    phase: "first_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { ...zeroElapsed },
    },
    goals: [],
    cards: [],
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    notes: null,
    resolutionHistory: [],
    statusHistory: [],
    correctionHistory: [],
    auditHistory: [],
    createdAt: new Date("2026-11-27T09:00:00.000Z"),
    updatedAt: new Date("2026-11-27T10:00:00.000Z"),
    ...overrides,
  } as SeasonMatchEntity;
}

function errorCode(fn: () => unknown, expected: string): void {
  assert.throws(
    fn,
    (error: unknown) =>
      error instanceof AppError && error.errorCode === expected,
  );
}

test("pause and resume persist only running seconds and preserve the period", () => {
  const start = new Date("2026-11-27T10:00:00.000Z");
  const clock = startTimedPeriodClock(
    {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: 90 },
    },
    "first_half",
    start,
  );
  const running = match({ phase: "first_half", clock });
  const pausedAt = new Date("2026-11-27T10:02:10.000Z");
  const stopped = stopTimedPeriodClock(running, pausedAt);
  assert.equal(stopped.isRunning, false);
  assert.equal(stopped.clockStartedAt, null);
  assert.equal(stopped.periodElapsedSecondsByPeriod.firstHalf, 220);

  const resumedAt = new Date("2026-11-27T10:15:00.000Z");
  const resumed = startTimedPeriodClock(stopped, "first_half", resumedAt);
  const resumedMatch = match({ phase: "first_half", clock: resumed });
  assert.equal(
    getPeriodElapsedSeconds(
      resumedMatch,
      "first_half",
      new Date("2026-11-27T10:16:00.000Z"),
    ),
    280,
  );
  assert.equal(resumedMatch.phase, "first_half");
});

test("pause does not include time spent stopped", () => {
  const stored = match({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: 900,
        secondHalf: 420,
      },
    },
  });
  assert.equal(
    getPeriodElapsedSeconds(
      stored,
      "second_half",
      new Date("2026-11-27T12:00:00.000Z"),
    ),
    420,
  );
});

test("stoppage-time defaults use the added minute currently in progress", () => {
  const start = new Date("2026-11-27T10:00:00.000Z");
  const running = match({
    matchDurationMinutes: 30,
    clock: {
      isRunning: true,
      clockStartedAt: start,
      periodElapsedSecondsByPeriod: { ...zeroElapsed },
    },
  });

  // At 15+01:20, the second added minute is in progress and is the default.
  const atOneMinuteTwenty = new Date("2026-11-27T10:16:20.000Z");
  assert.deepEqual(resolveMatchEventTiming(running, {}, atOneMinuteTwenty), {
    period: "first_half",
    minute: 15,
    addedMinutes: 2,
  });
  assert.deepEqual(
    resolveMatchEventTiming(
      running,
      { period: "first_half", minute: 15, addedMinutes: 2 },
      atOneMinuteTwenty,
    ),
    { period: "first_half", minute: 15, addedMinutes: 2 },
  );
  errorCode(
    () =>
      resolveMatchEventTiming(
        running,
        { period: "first_half", minute: 15, addedMinutes: 3 },
        atOneMinuteTwenty,
      ),
    "MATCH_EVENT_IN_FUTURE",
  );

  // At 15+02:00, the third added minute begins.
  const atTwoMinutes = new Date("2026-11-27T10:17:00.000Z");
  assert.deepEqual(resolveMatchEventTiming(running, {}, atTwoMinutes), {
    period: "first_half",
    minute: 15,
    addedMinutes: 2,
  });
  errorCode(
    () =>
      resolveMatchEventTiming(
        running,
        { period: "first_half", minute: 15, addedMinutes: 3 },
        atTwoMinutes,
      ),
    "MATCH_EVENT_IN_FUTURE",
  );
  assert.deepEqual(
    resolveMatchEventTiming(
      running,
      { period: "first_half", minute: 15, addedMinutes: 3 },
      new Date(atTwoMinutes.getTime() + 1_000),
    ),
    { period: "first_half", minute: 15, addedMinutes: 3 },
  );
  assert.equal(
    eventElapsedSeconds(running, {
      period: "first_half",
      minute: 15,
      addedMinutes: 1,
    }),
    16 * 60,
  );
  assert.equal(
    eventElapsedSeconds(running, {
      period: "first_half",
      minute: 15,
      addedMinutes: 2,
    }),
    17 * 60,
  );
});

test("second-half event minutes are cumulative match minutes", () => {
  const start = new Date("2026-11-27T10:00:00.000Z");
  const secondHalf = match({
    phase: "second_half",
    clock: {
      isRunning: true,
      clockStartedAt: start,
      periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: 900 },
    },
  });
  const timing = resolveMatchEventTiming(
    secondHalf,
    {},
    new Date("2026-11-27T10:12:00.000Z"),
  );
  assert.deepEqual(timing, {
    period: "second_half",
    minute: 27,
    addedMinutes: 0,
  });
});

test("regular-time event defaults round up to the minute currently in progress", () => {
  const start = new Date("2026-11-27T10:00:00.000Z");
  const running = match({
    clock: {
      isRunning: true,
      clockStartedAt: start,
      periodElapsedSecondsByPeriod: { ...zeroElapsed },
    },
  });

  const cases = [
    { now: new Date(start.getTime() + 25_000), minute: 1 },
    { now: new Date(start.getTime() + (7 * 60 + 25) * 1_000), minute: 8 },
    { now: new Date(start.getTime() + (11 * 60 + 59) * 1_000), minute: 12 },
  ];

  for (const item of cases) {
    assert.deepEqual(
      resolveMatchEventTiming(running, {}, item.now),
      { period: "first_half", minute: item.minute, addedMinutes: 0 },
    );
  }
});

test("second-half stoppage clock at 30+04:27 defaults to 30+5'", () => {
  const secondHalfStartedAt = new Date("2026-11-27T10:15:00.000Z");
  const secondHalf = match({
    phase: "second_half",
    clock: {
      isRunning: true,
      clockStartedAt: secondHalfStartedAt,
      periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: 900 },
    },
  });
  const now = new Date("2026-11-27T10:34:27.000Z");

  assert.deepEqual(resolveMatchEventTiming(secondHalf, {}, now), {
    period: "second_half",
    minute: 30,
    addedMinutes: 5,
  });
  assert.deepEqual(
    resolveMatchEventTiming(secondHalf, { period: "second_half", minute: 30, addedMinutes: 5 }, now),
    { period: "second_half", minute: 30, addedMinutes: 5 },
  );
});

test("a first-minute event defaults to 1' and is not rejected as a future minute", () => {
  const start = new Date("2026-11-27T10:00:00.000Z");
  const running = match({
    clock: {
      isRunning: true,
      clockStartedAt: start,
      periodElapsedSecondsByPeriod: { ...zeroElapsed },
    },
  });
  assert.deepEqual(
    resolveMatchEventTiming(running, {}, new Date("2026-11-27T10:00:30.000Z")),
    { period: "first_half", minute: 1, addedMinutes: 0 },
  );
});

test("future event times and future periods are rejected", () => {
  const start = new Date("2026-11-27T10:00:00.000Z");
  const running = match({
    clock: {
      isRunning: true,
      clockStartedAt: start,
      periodElapsedSecondsByPeriod: { ...zeroElapsed },
    },
  });
  const now = new Date("2026-11-27T10:12:00.000Z");
  errorCode(
    () => resolveMatchEventTiming(running, { minute: 15 }, now),
    "MATCH_EVENT_IN_FUTURE",
  );
  errorCode(
    () =>
      resolveMatchEventTiming(
        running,
        { period: "second_half", minute: 16 },
        now,
      ),
    "MATCH_EVENT_FUTURE_PERIOD",
  );
});

test("events may be assigned to a previously completed period", () => {
  const halfTime = match({
    phase: "half_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: 900 },
    },
  });
  assert.deepEqual(resolveMatchEventTiming(halfTime, { minute: 14 }), {
    period: "first_half",
    minute: 14,
    addedMinutes: 0,
  });
  const secondHalf = match({
    phase: "second_half",
    clock: {
      isRunning: true,
      clockStartedAt: new Date("2026-11-27T10:00:00.000Z"),
      periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: 900 },
    },
  });
  assert.deepEqual(
    resolveMatchEventTiming(
      secondHalf,
      { period: "first_half", minute: 15 },
      new Date("2026-11-27T10:12:00.000Z"),
    ),
    {
      period: "first_half",
      minute: 15,
      addedMinutes: 0,
    },
  );
});

test("a live shootout accepts corrections only for explicitly selected completed timed periods", () => {
  const withoutExtraTime = match({
    stage: "final",
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    phase: "penalty_shootout",
    penaltyShootout: {
      status: "pending",
      homeTeamScore: 0,
      awayTeamScore: 0,
      kicks: [],
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: 900,
        secondHalf: 900,
      },
    },
  });

  errorCode(
    () => resolveMatchEventTiming(withoutExtraTime, {}),
    "MATCH_EVENT_PERIOD_REQUIRED",
  );
  assert.deepEqual(
    resolveMatchEventTiming(withoutExtraTime, {
      period: "second_half",
      minute: 28,
    }),
    { period: "second_half", minute: 28, addedMinutes: 0 },
  );
  errorCode(
    () =>
      resolveMatchEventTiming(withoutExtraTime, {
        period: "extra_time_first_half",
        minute: 31,
      }),
    "MATCH_EVENT_FUTURE_PERIOD",
  );

  const extraTimeReachedByCorrection = match({
    stage: "final",
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    phase: "penalty_shootout",
    penaltyShootout: {
      status: "pending",
      homeTeamScore: 0,
      awayTeamScore: 0,
      kicks: [],
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { ...zeroElapsed },
    },
    auditHistory: [
      {
        action: "phase_correction",
        actor:
          "507f1f77bcf86cd799439016" as unknown as SeasonMatchEntity["seasonRef"],
        timestamp: new Date("2026-11-27T11:00:00.000Z"),
        previousValue: { phase: "regular_full_time" },
        newValue: { phase: "extra_time_first_half" },
        reason: "Corrected missing Extra Time phase transition",
      },
    ] as unknown as SeasonMatchEntity["auditHistory"],
  });

  assert.deepEqual(
    resolveMatchEventTiming(extraTimeReachedByCorrection, {
      period: "extra_time_second_half",
      minute: 36,
    }),
    { period: "extra_time_second_half", minute: 36, addedMinutes: 0 },
  );
});

test("completed-match corrections require explicit event period and minute", () => {
  const completed = match({
    status: "completed",
    phase: "full_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: 900,
        secondHalf: 900,
      },
    },
  });
  errorCode(
    () => resolveMatchEventTiming(completed, {}, new Date(), undefined, true),
    "MATCH_EVENT_PERIOD_REQUIRED",
  );
  errorCode(
    () =>
      resolveMatchEventTiming(
        completed,
        { period: "first_half" },
        new Date(),
        undefined,
        true,
      ),
    "MATCH_EVENT_MINUTE_REQUIRED",
  );
  assert.deepEqual(
    resolveMatchEventTiming(
      completed,
      { period: "first_half", minute: 14 },
      new Date(),
      undefined,
      true,
    ),
    {
      period: "first_half",
      minute: 14,
      addedMinutes: 0,
    },
  );
});

test("unresolved abandoned matches accept audited event times only within periods already played", () => {
  const abandoned = match({
    status: "abandoned",
    phase: "half_time",
    resolution: {
      decision: "pending",
      reason: "Goal controversy",
      decidedAt: null,
      decidedBy: null,
      officialResult: null,
      scheduledAt: null,
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: 900,
      },
    },
  });
  errorCode(
    () => resolveMatchEventTiming(abandoned, {}, new Date(), undefined, false, true),
    "MATCH_EVENT_PERIOD_REQUIRED",
  );
  errorCode(
    () => resolveMatchEventTiming(abandoned, { period: "first_half" }, new Date(), undefined, false, true),
    "MATCH_EVENT_MINUTE_REQUIRED",
  );
  assert.deepEqual(
    resolveMatchEventTiming(abandoned, { period: "first_half", minute: 12 }, new Date(), undefined, false, true),
    { period: "first_half", minute: 12, addedMinutes: 0 },
  );
  errorCode(
    () => resolveMatchEventTiming(abandoned, { period: "first_half", minute: 15, addedMinutes: 1 }, new Date(), undefined, false, true),
    "MATCH_EVENT_IN_FUTURE",
  );
  const settled = { ...abandoned, resolution: { ...abandoned.resolution!, decision: "void" as const } };
  errorCode(
    () => resolveMatchEventTiming(settled, { period: "first_half", minute: 12 }, new Date(), undefined, false, true),
    "MATCH_EVENT_MANAGEMENT_NOT_ALLOWED",
  );
  const running = {
    ...abandoned,
    clock: { ...abandoned.clock, isRunning: true, clockStartedAt: new Date("2026-11-27T10:00:00.000Z") },
  };
  errorCode(
    () => resolveMatchEventTiming(running, { period: "first_half", minute: 12 }, new Date(), undefined, false, true),
    "MATCH_EVENT_MANAGEMENT_NOT_ALLOWED",
  );
});

test("scheduled matches cannot add timed events", () => {
  const scheduled = match({
    status: "scheduled",
    actualStartedAt: null,
    phase: null,
  });
  errorCode(
    () =>
      resolveMatchEventTiming(scheduled, { period: "first_half", minute: 1 }),
    "MATCH_EVENT_MANAGEMENT_NOT_ALLOWED",
  );
});

test("editing event details preserves existing time unless a new time is supplied", () => {
  const running = match({
    clock: {
      isRunning: true,
      clockStartedAt: new Date("2026-11-27T10:00:00.000Z"),
      periodElapsedSecondsByPeriod: { ...zeroElapsed },
    },
  });
  const existing: MatchEventTimingInput = {
    period: "first_half",
    minute: 8,
    addedMinutes: 0,
  };
  assert.deepEqual(
    resolveMatchEventTiming(
      running,
      {},
      new Date("2026-11-27T10:12:00.000Z"),
      existing,
    ),
    existing,
  );
  errorCode(
    () =>
      resolveMatchEventTiming(
        running,
        { minute: 15 },
        new Date("2026-11-27T10:12:00.000Z"),
        existing,
      ),
    "MATCH_EVENT_IN_FUTURE",
  );

  const stoppage = match({
    clock: {
      isRunning: true,
      clockStartedAt: new Date("2026-11-27T10:00:00.000Z"),
      periodElapsedSecondsByPeriod: { ...zeroElapsed },
    },
  });
  const previousStoppageTime = {
    period: "first_half" as const,
    minute: 15,
    addedMinutes: 1,
  };
  assert.deepEqual(
    resolveMatchEventTiming(
      stoppage,
      { minute: 14 },
      new Date("2026-11-27T10:16:20.000Z"),
      previousStoppageTime,
    ),
    { period: "first_half", minute: 14, addedMinutes: 0 },
  );
});

test("timed phase cannot change when the live clock is manually paused", () => {
  const paused = match({
    phase: "first_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: 900 },
    },
  });
  errorCode(
    () => assertTimedPeriodMayEnd(paused, "first_half", "Half Time"),
    "MATCH_PHASE_CLOCK_PAUSED",
  );
});

test("timed phase cannot end before the configured period duration", () => {
  const startedAt = new Date("2026-11-27T10:00:00.000Z");
  const running = match({
    matchDurationMinutes: 30,
    phase: "first_half",
    clock: {
      isRunning: true,
      clockStartedAt: startedAt,
      periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: 0 },
    },
  });
  errorCode(
    () =>
      assertTimedPeriodMayEnd(
        running,
        "first_half",
        "Half Time",
        new Date("2026-11-27T10:14:59.000Z"),
      ),
    "MATCH_PHASE_EARLY",
  );
  assert.doesNotThrow(() =>
    assertTimedPeriodMayEnd(
      running,
      "first_half",
      "Half Time",
      new Date("2026-11-27T10:15:00.000Z"),
    ),
  );
  assert.doesNotThrow(() =>
    assertTimedPeriodMayEnd(
      running,
      "first_half",
      "Half Time",
      new Date("2026-11-27T10:18:20.000Z"),
    ),
  );
});

test("Extra Time phase endings use the configured Extra Time half duration", () => {
  const startedAt = new Date("2026-11-27T10:30:00.000Z");
  const running = match({
    stage: "final",
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    phase: "extra_time_first_half",
    clock: {
      isRunning: true,
      clockStartedAt: startedAt,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: 900,
        secondHalf: 900,
      },
    },
  });
  errorCode(
    () =>
      assertTimedPeriodMayEnd(
        running,
        "extra_time_first_half",
        "Extra Time Half Time",
        new Date("2026-11-27T10:34:59.000Z"),
      ),
    "MATCH_PHASE_EARLY",
  );
  assert.doesNotThrow(() =>
    assertTimedPeriodMayEnd(
      running,
      "extra_time_first_half",
      "Extra Time Half Time",
      new Date("2026-11-27T10:35:00.000Z"),
    ),
  );
});

test("a clock correction to the nominal duration does not allow a paused phase transition", () => {
  const pausedAfterCorrection = match({
    phase: "first_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: 900 },
    },
    auditHistory: [
      {
        action: "clock_correction",
        actor: "507f1f77bcf86cd799439016" as unknown as NonNullable<
          SeasonMatchEntity["auditHistory"]
        >[number]["actor"],
        timestamp: new Date("2026-11-27T10:15:00.000Z"),
        previousValue: {
          phase: "first_half",
          clock: {
            isRunning: false,
            clockStartedAt: null,
            periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: 600 },
          },
        },
        newValue: {
          phase: "first_half",
          clock: {
            isRunning: false,
            clockStartedAt: null,
            periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: 900 },
          },
        },
        reason: "Corrected the recorded period length",
      },
    ],
  });
  errorCode(
    () =>
      assertTimedPeriodMayEnd(pausedAfterCorrection, "first_half", "Half Time"),
    "MATCH_PHASE_CLOCK_PAUSED",
  );
});

test("phase correction cannot skip any required timed period", () => {
  const incompleteSecondHalf = match({
    stage: "final",
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: 900,
        secondHalf: 900,
        extraTimeFirstHalf: 300,
        extraTimeSecondHalf: 0,
      },
    },
  });
  assert.throws(
    () =>
      assertPhaseCorrectionPeriodsComplete(
        incompleteSecondHalf,
        "extra_time_completed",
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_PHASE_PERIOD_INCOMPLETE",
  );
  assert.throws(
    () =>
      assertPhaseCorrectionPeriodsComplete(
        incompleteSecondHalf,
        "penalty_shootout_completed",
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_PHASE_PERIOD_INCOMPLETE",
  );
});

test("phase correction accepts completed periods and configured Extra Time duration", () => {
  const completedExtraTime = match({
    stage: "final",
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: 900,
        secondHalf: 900,
        extraTimeFirstHalf: 300,
        extraTimeSecondHalf: 300,
      },
    },
  });
  assert.doesNotThrow(() =>
    assertPhaseCorrectionPeriodsComplete(
      completedExtraTime,
      "extra_time_completed",
    ),
  );
  assert.doesNotThrow(() =>
    assertPhaseCorrectionPeriodsComplete(
      completedExtraTime,
      "penalty_shootout_completed",
    ),
  );
});

test("phase correction allows only a rollback to an earlier phase", () => {
  const secondHalf = match({ phase: "second_half" });
  assert.doesNotThrow(() =>
    assertPhaseCorrectionIsRollback(secondHalf, "half_time"),
  );
  assert.doesNotThrow(() =>
    assertPhaseCorrectionIsRollback(secondHalf, "first_half"),
  );
  assert.throws(
    () => assertPhaseCorrectionIsRollback(secondHalf, "second_half"),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED",
  );
  assert.throws(
    () => assertPhaseCorrectionIsRollback(secondHalf, "regular_full_time"),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED",
  );
  const regularFullTime = match({ phase: "regular_full_time" });
  assert.doesNotThrow(() =>
    assertPhaseCorrectionIsRollback(regularFullTime, "second_half"),
  );
  const completed = match({ phase: "full_time" });
  assert.throws(
    () => assertPhaseCorrectionIsRollback(completed, "second_half"),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED",
  );
});

test("phase rollback resets every later period and preserves earlier elapsed time", () => {
  const elapsed = {
    firstHalf: 900,
    secondHalf: 225,
    extraTimeFirstHalf: 150,
    extraTimeSecondHalf: 60,
  };

  assert.deepEqual(resetElapsedPeriodsAfterPhaseCorrection(elapsed, 0), {
    firstHalf: 900,
    secondHalf: 0,
    extraTimeFirstHalf: 0,
    extraTimeSecondHalf: 0,
  });
  assert.deepEqual(resetElapsedPeriodsAfterPhaseCorrection(elapsed, 2), {
    firstHalf: 900,
    secondHalf: 225,
    extraTimeFirstHalf: 150,
    extraTimeSecondHalf: 0,
  });
});

test("phase correction cannot roll back before recorded penalty shootout kicks", () => {
  const inShootout = match({
    phase: "penalty_shootout",
    penaltyShootout: {
      status: "pending",
      homeTeamScore: 1,
      awayTeamScore: 0,
      kicks: [
        {
          seasonTeamRef:
            "507f1f77bcf86cd799439014" as unknown as SeasonMatchEntity["homeSeasonTeamRef"],
          playerRef: "507f1f77bcf86cd799439016" as unknown as NonNullable<SeasonMatchEntity["penaltyShootout"]>["kicks"][number]["playerRef"],
          sequence: 1,
          result: "scored",
        },
      ],
    },
  });

  errorCode(
    () => assertPhaseCorrectionIsRollback(inShootout, "regular_full_time"),
    "MATCH_PHASE_CORRECTION_SHOOTOUT_HISTORY",
  );
});


test("clock correction cannot place a recorded goal or card after its period clock", () => {
  const firstHalfGoal = match({
    phase: "first_half",
    goals: [
      { period: "first_half", minute: 12, addedMinutes: 0 } as SeasonMatchEntity["goals"][number],
    ],
  });
  errorCode(
    () => assertClockCorrectionDoesNotPrecedeRecordedEvents(firstHalfGoal, {
      ...zeroElapsed,
      firstHalf: 11 * 60 + 59,
    }),
    "MATCH_CLOCK_BEFORE_EXISTING_EVENT",
  );
  assert.doesNotThrow(() =>
    assertClockCorrectionDoesNotPrecedeRecordedEvents(firstHalfGoal, {
      ...zeroElapsed,
      firstHalf: 12 * 60,
    }),
  );

  const secondHalfCard = match({
    phase: "second_half",
    cards: [
      { period: "second_half", minute: 22, addedMinutes: 0 } as NonNullable<SeasonMatchEntity["cards"]>[number],
    ],
  });
  errorCode(
    () => assertClockCorrectionDoesNotPrecedeRecordedEvents(secondHalfCard, {
      ...zeroElapsed,
      firstHalf: 15 * 60,
      secondHalf: 6 * 60 + 59,
    }),
    "MATCH_CLOCK_BEFORE_EXISTING_EVENT",
  );
  assert.doesNotThrow(() =>
    assertClockCorrectionDoesNotPrecedeRecordedEvents(secondHalfCard, {
      ...zeroElapsed,
      firstHalf: 15 * 60,
      secondHalf: 7 * 60,
    }),
  );
});

test("clock corrections cannot shorten a period after its phase has ended", () => {
  const regularDuration = 15 * 60;
  const halfTime = match({
    phase: "half_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { ...zeroElapsed, firstHalf: regularDuration },
    },
  });
  errorCode(
    () =>
      assertClockCorrectionDoesNotRegressCompletedPeriods(halfTime, {
        ...zeroElapsed,
        firstHalf: regularDuration - 24,
      }),
    "MATCH_CLOCK_BELOW_COMPLETED_PERIOD",
  );
  assert.doesNotThrow(() =>
    assertClockCorrectionDoesNotRegressCompletedPeriods(halfTime, {
      ...zeroElapsed,
      firstHalf: regularDuration,
    }),
  );

  const secondHalf = match({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: regularDuration,
        secondHalf: 8 * 60,
      },
    },
  });
  assert.doesNotThrow(() =>
    assertClockCorrectionDoesNotRegressCompletedPeriods(secondHalf, {
      ...zeroElapsed,
      firstHalf: regularDuration,
      secondHalf: 0,
    }),
  );

  const regularFullTime = match({
    phase: "regular_full_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: regularDuration,
        secondHalf: regularDuration,
      },
    },
  });
  errorCode(
    () =>
      assertClockCorrectionDoesNotRegressCompletedPeriods(regularFullTime, {
        ...zeroElapsed,
        firstHalf: regularDuration,
        secondHalf: regularDuration - 1,
      }),
    "MATCH_CLOCK_BELOW_COMPLETED_PERIOD",
  );

  const extraTimeRules = {
    extraTime: { isAllowed: true, durationMinutes: 10 },
    penaltyShootout: { isAllowed: true },
  };
  const extraTimeHalfTime = match({
    phase: "extra_time_half_time",
    tieBreakingRules: extraTimeRules,
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: regularDuration,
        secondHalf: regularDuration,
        extraTimeFirstHalf: 300,
      },
    },
  });
  errorCode(
    () =>
      assertClockCorrectionDoesNotRegressCompletedPeriods(extraTimeHalfTime, {
        ...zeroElapsed,
        firstHalf: regularDuration,
        secondHalf: regularDuration,
        extraTimeFirstHalf: 299,
      }),
    "MATCH_CLOCK_BELOW_COMPLETED_PERIOD",
  );

  const extraTimeSecondHalf = match({
    phase: "extra_time_second_half",
    tieBreakingRules: extraTimeRules,
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: regularDuration,
        secondHalf: regularDuration,
        extraTimeFirstHalf: 300,
        extraTimeSecondHalf: 90,
      },
    },
  });
  assert.doesNotThrow(() =>
    assertClockCorrectionDoesNotRegressCompletedPeriods(extraTimeSecondHalf, {
      ...zeroElapsed,
      firstHalf: regularDuration,
      secondHalf: regularDuration,
      extraTimeFirstHalf: 300,
      extraTimeSecondHalf: 0,
    }),
  );

  const extraTimeCompleted = match({
    phase: "extra_time_completed",
    tieBreakingRules: extraTimeRules,
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: regularDuration,
        secondHalf: regularDuration,
        extraTimeFirstHalf: 300,
        extraTimeSecondHalf: 300,
      },
    },
  });
  errorCode(
    () =>
      assertClockCorrectionDoesNotRegressCompletedPeriods(extraTimeCompleted, {
        ...zeroElapsed,
        firstHalf: regularDuration,
        secondHalf: regularDuration,
        extraTimeFirstHalf: 300,
        extraTimeSecondHalf: 299,
      }),
    "MATCH_CLOCK_BELOW_COMPLETED_PERIOD",
  );
});


test("phase correction can roll back an accidental Half Time transition before the nominal duration", () => {
  const accidentalHalfTime = match({
    phase: "half_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        ...zeroElapsed,
        firstHalf: 14 * 60 + 36,
      },
    },
  });

  assert.doesNotThrow(() =>
    assertPhaseCorrectionIsRollback(accidentalHalfTime, "first_half"),
  );
  assert.doesNotThrow(() =>
    assertPhaseCorrectionPeriodsComplete(accidentalHalfTime, "first_half"),
  );
});
