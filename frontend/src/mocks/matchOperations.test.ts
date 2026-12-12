import assert from "node:assert/strict";
import test from "node:test";
import type { MockSeasonMatch } from "./seasonSeed.ts";
import type { MockFail } from "./matchLifecycleRules.ts";
import { formatMatchClock, getMatchPauseDetails, getMatchStoppedMinuteLabel, getMinimumClockCorrectionSeconds } from "../utils/matchTiming.ts";
import { getMatchPhaseCorrectionOptions } from "../utils/matchPhaseCorrection.ts";
import {
  assertMockPhaseTransitionAllowed,
  assertMockTimedPeriodMayEnd,
  getMockExtraTimeOutcome,
  getMockRegularFullTimeOutcome,
  mockPeriodElapsedSeconds,
  resolveMockEventTiming,
  startMockMatchClock,
  stopMockMatchClock,
} from "./matchOperations.ts";

const start = new Date("2026-11-27T12:00:00.000Z");
const fail: MockFail = (status, message, errorCode, details) => {
  throw Object.assign(new Error(message), { status, errorCode, details });
};

function match(overrides: Partial<MockSeasonMatch> = {}): MockSeasonMatch {
  return {
    _id: "match-1",
    seasonRef: "season-1",
    matchNumber: 1,
    roundNumber: 1,
    stage: "final",
    groupRef: null,
    kickoffAt: start.toISOString(),
    venueRef: "venue-1",
    venue: "Main Ground",
    homeSeasonTeamRef: "home",
    awaySeasonTeamRef: "away",
    status: "live",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    actualStartedAt: start.toISOString(),
    phase: "first_half",
    clock: {
      isRunning: true,
      clockStartedAt: start.toISOString(),
      periodElapsedSecondsByPeriod: {
        firstHalf: 0,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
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
    createdAt: start.toISOString(),
    updatedAt: start.toISOString(),
    ...overrides,
  };
}

function expectCode(run: () => unknown, code: string) {
  assert.throws(run, (error: unknown) =>
    error instanceof Error && "errorCode" in error && error.errorCode === code,
  );
}

test("mock pause and resume preserve elapsed seconds and exclude paused time", () => {
  const original = match();
  const pauseAt = new Date(start.getTime() + 23 * 60_000);
  const elapsedBeforePause = mockPeriodElapsedSeconds(original, "first_half", pauseAt.getTime());
  assert.equal(elapsedBeforePause, 23 * 60);

  const stoppedClock = stopMockMatchClock(original, fail, pauseAt);
  assert.equal(stoppedClock.isRunning, false);
  assert.equal(stoppedClock.clockStartedAt, null);
  assert.equal(stoppedClock.periodElapsedSecondsByPeriod.firstHalf, 23 * 60);

  const pausedMatch = { ...original, clock: stoppedClock };
  const resumeAt = new Date(pauseAt.getTime() + 7 * 60_000);
  const resumedClock = startMockMatchClock(pausedMatch, "first_half", fail, resumeAt);
  const resumedMatch = { ...pausedMatch, clock: resumedClock };
  const sevenMinutesAfterResume = new Date(resumeAt.getTime() + 7 * 60_000);
  assert.equal(
    mockPeriodElapsedSeconds(resumedMatch, "first_half", sevenMinutesAfterResume.getTime()),
    30 * 60,
  );
  assert.equal(resumedClock.periodElapsedSecondsByPeriod.firstHalf, 23 * 60);
});

test("mock event timing rejects future stoppage minutes and accepts elapsed added time", () => {
  const current = match();
  const atFifteenPlusOneTwenty = new Date(start.getTime() + (15 * 60 + 80) * 1000);
  const valid = resolveMockEventTiming(
    current,
    { period: "first_half", minute: 15, addedMinutes: 1 },
    fail,
    atFifteenPlusOneTwenty.getTime(),
  );
  assert.deepEqual(valid, { period: "first_half", minute: 15, addedMinutes: 1 });

  expectCode(() => resolveMockEventTiming(
    current,
    { period: "first_half", minute: 15, addedMinutes: 2 },
    fail,
    atFifteenPlusOneTwenty.getTime(),
  ), "MATCH_EVENT_IN_FUTURE");
});

test("completed-match mock timing correction requires explicit period/minute and preserves added time", () => {
  const completed = match({
    status: "completed",
    phase: "full_time",
    actualStartedAt: start.toISOString(),
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  const corrected = resolveMockEventTiming(completed, { minute: 28, addedMinutes: 0 }, fail, Date.now(), {
    period: "second_half", minute: 27, addedMinutes: 0,
  }, true);
  assert.deepEqual(corrected, { period: "second_half", minute: 28, addedMinutes: 0 });
  expectCode(() => resolveMockEventTiming(completed, {}, fail, Date.now(), undefined, true), "MATCH_EVENT_PERIOD_REQUIRED");
  expectCode(() => resolveMockEventTiming(completed, { period: "second_half" }, fail, Date.now(), undefined, true), "MATCH_EVENT_MINUTE_REQUIRED");
});

test("mock event timing rejects a future period even if the user supplies a valid minute", () => {
  expectCode(() => resolveMockEventTiming(
    match(),
    { period: "second_half", minute: 16 },
    fail,
  ), "MATCH_EVENT_FUTURE_PERIOD");
});

test("mock Regular Full Time supports all four independent Extra Time and shootout combinations", () => {
  const tiedScore = [0, 0] as const;
  const combinations = [
    { extraTime: true, shootout: true, outcome: "extra_time" },
    { extraTime: true, shootout: false, outcome: "extra_time" },
    { extraTime: false, shootout: true, outcome: "penalty_shootout" },
    { extraTime: false, shootout: false, outcome: "unresolved" },
  ] as const;
  for (const option of combinations) {
    const current = match({
      tieBreakingRules: {
        extraTime: { isAllowed: option.extraTime, durationMinutes: 10 },
        penaltyShootout: { isAllowed: option.shootout },
      },
    });
    assert.equal(getMockRegularFullTimeOutcome(current, ...tiedScore), option.outcome);
  }
});

test("mock Extra Time decides directly unless the score is tied and shootout is enabled", () => {
  const withShootout = match({ tieBreakingRules: {
    extraTime: { isAllowed: true, durationMinutes: 10 },
    penaltyShootout: { isAllowed: true },
  } });
  const withoutShootout = match({ tieBreakingRules: {
    extraTime: { isAllowed: true, durationMinutes: 10 },
    penaltyShootout: { isAllowed: false },
  } });
  assert.equal(getMockExtraTimeOutcome(withShootout, 1, 0), "complete");
  assert.equal(getMockExtraTimeOutcome(withShootout, 1, 1), "penalty_shootout");
  assert.equal(getMockExtraTimeOutcome(withoutShootout, 1, 1), "unresolved");
});

test("mock Group Stage cannot enter Extra Time even when the fixture is tied", () => {
  const group = match({
    stage: "group",
    groupRef: "group-1",
    phase: "regular_full_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 900,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
  });
  expectCode(() => assertMockPhaseTransitionAllowed(group, "start_extra_time", 1, 1, fail), "GROUP_EXTRA_TIME");
});


test("mock clock correction never moves a period clock before a recorded goal or card", async () => {
  const { resolveMockClockCorrection } = await import("./matchOperations.ts");
  const firstHalfGoal = match({
    phase: "first_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 13 * 60, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    goals: [{
      _id: "goal-1", scoringSeasonTeamRef: "home", scorerPlayerRef: "p1",
      playerSeasonTeamRef: "home", goalType: "normal", period: "first_half", minute: 12, addedMinutes: 0,
      createdAt: start.toISOString(),
    }],
  });
  expectCode(() => resolveMockClockCorrection(firstHalfGoal, { firstHalf: 11 * 60 }, fail), "MATCH_CLOCK_BEFORE_EXISTING_EVENT");

  const secondHalfCard = match({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 8 * 60, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    cards: [{
      _id: "card-1", seasonTeamRef: "home", playerRef: "p1",
      cardType: "yellow_card", period: "second_half", minute: 22, addedMinutes: 0,
      createdAt: start.toISOString(),
    }],
  });
  expectCode(() => resolveMockClockCorrection(secondHalfCard, { secondHalf: 6 * 60 }, fail), "MATCH_CLOCK_BEFORE_EXISTING_EVENT");
  assert.deepEqual(resolveMockClockCorrection(secondHalfCard, { secondHalf: 7 * 60 }, fail), {
    firstHalf: 900, secondHalf: 7 * 60, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0,
  });
});

test("mock clock correction rejects elapsed time in a period the Match has not reached", async () => {
  const { resolveMockClockCorrection } = await import("./matchOperations.ts");
  const firstHalf = match({
    phase: "first_half",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  });
  expectCode(() => resolveMockClockCorrection(firstHalf, { secondHalf: 1 }, fail), "MATCH_CLOCK_FUTURE_PERIOD");
  expectCode(() => resolveMockClockCorrection(firstHalf, { extraTimeFirstHalf: 1 }, fail), "MATCH_CLOCK_FUTURE_PERIOD");
});

test("mock clock correction rejects Extra Time values when Extra Time is disabled", async () => {
  const { resolveMockClockCorrection } = await import("./matchOperations.ts");
  const afterRegularTime = match({
    phase: "regular_full_time",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  });
  expectCode(() => resolveMockClockCorrection(afterRegularTime, { extraTimeFirstHalf: 1 }, fail), "EXTRA_TIME_DISABLED");
});

test("mock phase correction allows elapsed-only rollback and resets later-period clocks", async () => {
  const { assertMockPhaseCorrectionAllowed, resetMockElapsedPeriodsAfterPhaseCorrection } = await import("./matchOperations.ts");
  const secondHalf = match({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 225, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  assert.doesNotThrow(() => assertMockPhaseCorrectionAllowed(secondHalf, "half_time", 0, 0, fail));
  assert.doesNotThrow(() => assertMockPhaseCorrectionAllowed(secondHalf, "first_half", 0, 0, fail));
  assert.deepEqual(resetMockElapsedPeriodsAfterPhaseCorrection(secondHalf, "half_time"), {
    firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0,
  });
  assert.deepEqual(resetMockElapsedPeriodsAfterPhaseCorrection(secondHalf, "first_half"), {
    firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0,
  });

  const secondHalfWithGoal = {
    ...secondHalf,
    goals: [{
      _id: "goal-2", scoringSeasonTeamRef: "home", scorerPlayerRef: "p1",
      playerSeasonTeamRef: "home", goalType: "normal" as const, period: "second_half" as const,
      minute: 17, addedMinutes: 0, createdAt: start.toISOString(),
    }],
  };
  expectCode(() => assertMockPhaseCorrectionAllowed(secondHalfWithGoal, "half_time", 0, 0, fail), "MATCH_PHASE_BEFORE_EVENT");

  const stoppedGroup = match({
    stage: "group",
    phase: "regular_full_time",
    clock: {
      isRunning: false, clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  });
  expectCode(() => assertMockPhaseCorrectionAllowed(stoppedGroup, "extra_time_first_half", 0, 0, fail), "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED");
  expectCode(() => assertMockPhaseCorrectionAllowed({ ...stoppedGroup, clock: { ...stoppedGroup.clock, isRunning: true } }, "second_half", 0, 0, fail), "MATCH_PHASE_CORRECTION_NOT_ALLOWED");
  expectCode(() => assertMockPhaseCorrectionAllowed(secondHalf, "regular_full_time", 0, 0, fail), "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED");
});


test("match clock display uses stored elapsed time for completed and paused matches", () => {
  const completed = match({
    status: "completed",
    phase: "full_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 980, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  assert.equal(formatMatchClock(completed), "30+01:20");

  const paused = match({
    status: "live",
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 240, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    auditHistory: [{
      action: "pause_clock",
      actor: "admin",
      timestamp: "2026-11-27T12:10:00.000Z",
      previousValue: {},
      newValue: {},
      reason: "Injury — Player treatment",
    }],
  });
  assert.equal(formatMatchClock(paused), "19:00");
  assert.deepEqual(getMatchPauseDetails(paused), {
    reason: "Injury — Player treatment",
    pausedAt: "2026-11-27T12:10:00.000Z",
  });
});

test("match pause display clears after a resume and does not show for non-live statuses", () => {
  const resumed = match({
    status: "live",
    clock: { ...match().clock, isRunning: true, clockStartedAt: start.toISOString() },
    auditHistory: [
      { action: "pause_clock", actor: "admin", timestamp: start.toISOString(), previousValue: {}, newValue: {}, reason: "Weather" },
      { action: "resume_clock", actor: "admin", timestamp: new Date(start.getTime() + 60000).toISOString(), previousValue: {}, newValue: {}, reason: null },
    ],
  });
  assert.equal(getMatchPauseDetails(resumed), null);
  assert.equal(getMatchPauseDetails({ ...resumed, status: "abandoned", clock: { ...resumed.clock, isRunning: false } }), null);
});

test("scheduled fixtures do not expose a started clock", () => {
  const scheduled = match({ status: "scheduled", actualStartedAt: null, phase: null });
  assert.equal(formatMatchClock(scheduled), "Not Started");
});


test("mock timed phase endings reject a manually paused clock", () => {
  const paused = match({
    phase: "first_half",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  });
  expectCode(() => assertMockTimedPeriodMayEnd(paused, "first_half", "Half Time", fail), "MATCH_PHASE_CLOCK_PAUSED");
});

test("mock timed phase endings require the full scheduled duration and accept added time", () => {
  const current = match({
    phase: "first_half",
    clock: { isRunning: true, clockStartedAt: start.toISOString(), periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  });
  expectCode(
    () => assertMockTimedPeriodMayEnd(current, "first_half", "Half Time", fail, start.getTime() + (15 * 60 - 1) * 1000),
    "MATCH_PHASE_EARLY",
  );
  assert.doesNotThrow(() => assertMockTimedPeriodMayEnd(current, "first_half", "Half Time", fail, start.getTime() + 15 * 60 * 1000));
  assert.doesNotThrow(() => assertMockTimedPeriodMayEnd(current, "first_half", "Half Time", fail, start.getTime() + (15 * 60 + 180) * 1000));
});


test("public stopped-minute label uses ordinal current minute and added time", () => {
  const stoppedAtTwelve = match({
    phase: "first_half",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 12 * 60, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    auditHistory: [{ action: "pause_clock", actor: "admin", timestamp: start.toISOString(), previousValue: {}, newValue: {}, reason: null }],
  });
  assert.equal(getMatchStoppedMinuteLabel(stoppedAtTwelve), "12th");

  const stoppedAtStoppage = {
    ...stoppedAtTwelve,
    clock: { ...stoppedAtTwelve.clock, periodElapsedSecondsByPeriod: { ...stoppedAtTwelve.clock.periodElapsedSecondsByPeriod, firstHalf: 15 * 60 + 80 } },
  };
  assert.equal(getMatchStoppedMinuteLabel(stoppedAtStoppage), "16th");
  assert.equal(getMatchPauseDetails(stoppedAtTwelve)?.reason, null);
});

test("pause reason remains in timed phases but is hidden at Half Time and Regular Full Time", () => {
  const paused = match({
    phase: "second_half",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 12 * 60, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    auditHistory: [
      { action: "pause_clock", actor: "admin", timestamp: start.toISOString(), previousValue: {}, newValue: {}, reason: "Injury" },
      { action: "clock_correction", actor: "admin", timestamp: new Date(start.getTime() + 60_000).toISOString(), previousValue: {}, newValue: {}, reason: "Adjust to 15:00" },
    ],
  });
  assert.equal(getMatchPauseDetails(paused)?.reason, "Injury");

  const rolledBackToFirstHalf = {
    ...paused,
    phase: "first_half" as const,
    auditHistory: [...paused.auditHistory, {
      action: "phase_correction" as const,
      actor: "admin",
      timestamp: new Date(start.getTime() + 120_000).toISOString(),
      previousValue: { phase: "second_half" },
      newValue: { phase: "first_half" },
      reason: "The saved phase was advanced by mistake",
    }],
  };
  assert.equal(getMatchPauseDetails(rolledBackToFirstHalf)?.reason, "Injury");

  for (const phase of ["half_time", "regular_full_time"] as const) {
    assert.equal(getMatchPauseDetails({ ...paused, phase }), null, phase);
  }

  const resumed = {
    ...rolledBackToFirstHalf,
    clock: { ...rolledBackToFirstHalf.clock, isRunning: true, clockStartedAt: new Date(start.getTime() + 180_000).toISOString() },
    auditHistory: [...rolledBackToFirstHalf.auditHistory, { action: "resume_clock" as const, actor: "admin", timestamp: new Date(start.getTime() + 180_000).toISOString(), previousValue: {}, newValue: {}, reason: null }],
  };
  assert.equal(getMatchPauseDetails(resumed), null);
});

test("pause details are hidden during Extra Time breaks, completion and shootout phases", () => {
  const paused = match({
    phase: "extra_time_second_half",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 300, extraTimeSecondHalf: 300 } },
    auditHistory: [{ action: "pause_clock", actor: "admin", timestamp: start.toISOString(), previousValue: {}, newValue: {}, reason: "Weather" }],
  });
  for (const phase of [
    "extra_time_half_time",
    "extra_time_completed",
    "penalty_shootout",
    "penalty_shootout_completed",
  ] as const) {
    assert.equal(getMatchPauseDetails({ ...paused, phase }), null, phase);
  }
});

test("mock phase transition remains blocked after a stopped clock correction reaches full duration", () => {
  const stoppedAfterCorrection = match({
    phase: "first_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    auditHistory: [
      { action: "clock_correction", actor: "admin", timestamp: start.toISOString(), previousValue: { phase: "first_half", clock: { periodElapsedSecondsByPeriod: { firstHalf: 600 } } }, newValue: { phase: "first_half", clock: { periodElapsedSecondsByPeriod: { firstHalf: 900 } } }, reason: "Correct elapsed time" },
    ],
  });
  expectCode(() => assertMockTimedPeriodMayEnd(stoppedAfterCorrection, "first_half", "Half Time", fail), "MATCH_PHASE_CLOCK_PAUSED");
});

test("mock phase correction cannot skip unfinished Extra Time periods", async () => {
  const { assertMockPhaseCorrectionAllowed } = await import("./matchOperations.ts");
  const incompleteExtraTime = match({
    stage: "final",
    phase: "extra_time_second_half",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 300, extraTimeSecondHalf: 0 },
    },
  });
  expectCode(() => assertMockPhaseCorrectionAllowed(incompleteExtraTime, "extra_time_completed", 0, 0, fail), "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED");
  expectCode(() => assertMockPhaseCorrectionAllowed(incompleteExtraTime, "penalty_shootout_completed", 0, 0, fail), "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED");
});


test("mock tied knockout matches stay unresolved when no Toss or further deciding method exists", () => {
  const noDecider = match({ tieBreakingRules: {
    extraTime: { isAllowed: false, durationMinutes: 10 },
    penaltyShootout: { isAllowed: false },
  } });
  assert.equal(getMockRegularFullTimeOutcome(noDecider, 1, 1), "unresolved");
  assert.equal(getMockExtraTimeOutcome(noDecider, 1, 1), "unresolved");
  assert.equal(getMockRegularFullTimeOutcome(noDecider, 2, 1), "complete");
});


test("mock clock correction cannot shorten periods after their phases have ended", async () => {
  const { resolveMockClockCorrection } = await import("./matchOperations.ts");
  const halfTime = match({
    phase: "half_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  expectCode(
    () => resolveMockClockCorrection(halfTime, { firstHalf: 14 * 60 + 36 }, fail),
    "MATCH_CLOCK_BELOW_COMPLETED_PERIOD",
  );
  assert.equal(
    resolveMockClockCorrection(halfTime, { firstHalf: 900 }, fail).firstHalf,
    900,
  );

  const regularFullTime = match({
    phase: "regular_full_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 900,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  expectCode(
    () => resolveMockClockCorrection(regularFullTime, { secondHalf: 899 }, fail),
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
        firstHalf: 900,
        secondHalf: 900,
        extraTimeFirstHalf: 300,
        extraTimeSecondHalf: 0,
      },
    },
  });
  expectCode(
    () => resolveMockClockCorrection(extraTimeHalfTime, { extraTimeFirstHalf: 299 }, fail),
    "MATCH_CLOCK_BELOW_COMPLETED_PERIOD",
  );

  const extraTimeCompleted = match({
    phase: "extra_time_completed",
    tieBreakingRules: extraTimeRules,
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 900,
        extraTimeFirstHalf: 300,
        extraTimeSecondHalf: 300,
      },
    },
  });
  expectCode(
    () => resolveMockClockCorrection(extraTimeCompleted, { extraTimeSecondHalf: 299 }, fail),
    "MATCH_CLOCK_BELOW_COMPLETED_PERIOD",
  );
});


test("clock correction UI minimums follow each completed match phase", () => {
  const halfTime = match({ phase: "half_time" }) as unknown as Parameters<typeof getMinimumClockCorrectionSeconds>[0];
  assert.equal(getMinimumClockCorrectionSeconds(halfTime, "first_half"), 900);
  assert.equal(getMinimumClockCorrectionSeconds(halfTime, "second_half"), 0);

  const regularFullTime = match({ phase: "regular_full_time" }) as unknown as Parameters<typeof getMinimumClockCorrectionSeconds>[0];
  assert.equal(getMinimumClockCorrectionSeconds(regularFullTime, "second_half"), 900);

  const extraTimeHalfTime = match({
    phase: "extra_time_half_time",
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
  }) as unknown as Parameters<typeof getMinimumClockCorrectionSeconds>[0];
  assert.equal(getMinimumClockCorrectionSeconds(extraTimeHalfTime, "extra_time_first_half"), 300);
  assert.equal(getMinimumClockCorrectionSeconds(extraTimeHalfTime, "extra_time_second_half"), 0);

  const extraTimeCompleted = match({
    phase: "extra_time_completed",
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
  }) as unknown as Parameters<typeof getMinimumClockCorrectionSeconds>[0];
  assert.equal(getMinimumClockCorrectionSeconds(extraTimeCompleted, "extra_time_second_half"), 300);
});


type PhaseCorrectionMatch = Parameters<typeof getMatchPhaseCorrectionOptions>[0];

function phaseCorrectionMatch(
  overrides: Partial<PhaseCorrectionMatch> = {},
): PhaseCorrectionMatch {
  return {
    status: "live",
    resolution: null,
    phase: "half_time",
    stage: "group",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    goals: [],
    cards: [],
    penaltyShootout: null,
    homeSeasonTeamRef: "home",
    awaySeasonTeamRef: "away",
    ...overrides,
  };
}

test("Phase Correction keeps First Half selectable after Half Time", () => {
  // This also covers an older stored clock value such as 14:36 that existed
  // before completed-period clock correction minimums were introduced.
  const halfTime = phaseCorrectionMatch({
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 14 * 60 + 36,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  const firstHalfOption = getMatchPhaseCorrectionOptions(halfTime).find(
    option => option.phase === "first_half",
  );

  assert.deepEqual(firstHalfOption, {
    phase: "first_half",
    eligible: true,
    reason: null,
  });
});

test("clock correction UI minimums include the latest goal or card in each period", () => {
  const firstHalfWithGoal = match({
    phase: "first_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 13 * 60, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    goals: [{
      _id: "goal-clock-min", scoringSeasonTeamRef: "home", scorerPlayerRef: "p1",
      playerSeasonTeamRef: "home", goalType: "normal", period: "first_half", minute: 12,
      addedMinutes: 0, createdAt: start.toISOString(),
    }],
  }) as unknown as Parameters<typeof getMinimumClockCorrectionSeconds>[0];
  assert.equal(getMinimumClockCorrectionSeconds(firstHalfWithGoal, "first_half"), 12 * 60);

  const secondHalfWithCard = match({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 8 * 60, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    cards: [{
      _id: "card-clock-min", seasonTeamRef: "home", playerRef: "p1",
      cardType: "yellow_card", period: "second_half", minute: 22, addedMinutes: 0,
      createdAt: start.toISOString(),
    }],
  }) as unknown as Parameters<typeof getMinimumClockCorrectionSeconds>[0];
  assert.equal(getMinimumClockCorrectionSeconds(secondHalfWithCard, "second_half"), 7 * 60);
});

test("Phase Correction allows rollback when a later period has elapsed time but no events", () => {
  const secondHalfWithElapsedTime = phaseCorrectionMatch({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 19 * 60 + 29,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  const options = getMatchPhaseCorrectionOptions(secondHalfWithElapsedTime);
  const firstHalfOption = options.find(option => option.phase === "first_half");
  const halfTimeOption = options.find(option => option.phase === "half_time");

  assert.deepEqual(firstHalfOption, { phase: "first_half", eligible: true, reason: null });
  assert.deepEqual(halfTimeOption, { phase: "half_time", eligible: true, reason: null });
});

test("Phase Correction blocks rollback while an event remains in a later period", () => {
  const secondHalfWithGoal = phaseCorrectionMatch({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 19 * 60 + 29,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    goals: [{
      _id: "goal-phase-block", scoringSeasonTeamRef: "home", scorerPlayerRef: "p1",
      playerSeasonTeamRef: "home", goalType: "normal", period: "second_half", minute: 20,
      addedMinutes: 0, createdAt: start.toISOString(),
    }] as unknown as PhaseCorrectionMatch["goals"],
  });
  const firstHalfOption = getMatchPhaseCorrectionOptions(secondHalfWithGoal).find(
    option => option.phase === "first_half",
  );

  assert.equal(firstHalfOption?.eligible, false);
  assert.match(firstHalfOption?.reason ?? "", /event is still recorded in that period/);
});
