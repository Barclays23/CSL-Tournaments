import assert from "node:assert/strict";
import test from "node:test";
import { getMatchInterruptionActions } from "./matchInterruptionRules.js";
import type { SeasonMatch } from "@/types/seasonMatch.types";

function fixture(overrides: Record<string, unknown> = {}) {
  return {
    status: "live",
    stage: "final",
    actualStartedAt: "2026-12-01T12:00:00.000Z",
    phase: "second_half",
    homeSeasonTeamRef: "home",
    awaySeasonTeamRef: "away",
    goals: [],
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    tossDecision: null,
    tossEligible: false,
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 300, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    auditHistory: [{ action: "pause_clock", actor: "admin", timestamp: "2026-12-01T12:05:00.000Z", previousValue: {}, newValue: {}, reason: "Injury" }],
    ...overrides,
  } as unknown as SeasonMatch;
}

test("only a not-started Scheduled fixture may be postponed before kickoff", () => {
  assert.deepEqual(getMatchInterruptionActions(fixture({ status: "scheduled", actualStartedAt: null, phase: null, auditHistory: [] })), {
    canPostpone: true, canAbandon: false,
  });
  assert.equal(getMatchInterruptionActions(fixture({ status: "scheduled", actualStartedAt: "2026-12-01T12:00:00.000Z" })).canPostpone, false);
});

test("genuine in-play pauses allow Postpone and Abandon", () => {
  assert.deepEqual(getMatchInterruptionActions(fixture()), { canPostpone: true, canAbandon: true });
  assert.deepEqual(getMatchInterruptionActions(fixture({ status: "postponed" })), { canPostpone: false, canAbandon: true });
});

test("running timed periods do not allow Postpone or Abandon", () => {
  assert.deepEqual(getMatchInterruptionActions(fixture({
    clock: { ...fixture().clock, isRunning: true, clockStartedAt: "2026-12-01T12:05:00.000Z" },
  })), { canPostpone: false, canAbandon: false });
});

test("an arbitrary stopped clock is not treated as a genuine in-play pause", () => {
  assert.deepEqual(getMatchInterruptionActions(fixture({ auditHistory: [] })), { canPostpone: false, canAbandon: false });
  assert.deepEqual(getMatchInterruptionActions(fixture({ auditHistory: [
    ...fixture().auditHistory,
    { action: "resume_clock", actor: "admin", timestamp: "2026-12-01T12:06:00.000Z", previousValue: {}, newValue: {}, reason: null },
  ] })), { canPostpone: false, canAbandon: false });
});

test("Half Time and Extra Time Half Time expose Abandon during their normal stopped breaks", () => {
  assert.deepEqual(getMatchInterruptionActions(fixture({ phase: "half_time", auditHistory: [] })), {
    canPostpone: false, canAbandon: true,
  });
  assert.deepEqual(getMatchInterruptionActions(fixture({
    phase: "extra_time_half_time",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    auditHistory: [],
  })), { canPostpone: false, canAbandon: true });
});

test("Regular Full Time exposes Abandon only when Extra Time, shootout or Toss is still pending", () => {
  const extraTime = fixture({
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  });
  assert.equal(getMatchInterruptionActions(extraTime).canAbandon, true);

  const shootoutOnly = fixture({
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  });
  assert.equal(getMatchInterruptionActions(shootoutOnly).canAbandon, true);

  const tossOnly = fixture({ phase: "regular_full_time", tossEligible: true });
  assert.equal(getMatchInterruptionActions(tossOnly).canAbandon, true);

  const noMorePlay = fixture({
    phase: "regular_full_time",
    stage: "group",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  });
  assert.equal(getMatchInterruptionActions(noMorePlay).canAbandon, false);

  const leadAtFullTime = fixture({
    phase: "regular_full_time",
    goals: [{ scoringSeasonTeamRef: "home" }],
    tossEligible: false,
  });
  assert.equal(getMatchInterruptionActions(leadAtFullTime).canAbandon, false);
});

test("Extra Time Full Time exposes Abandon only when shootout or a final Toss is still pending", () => {
  const shootout = fixture({
    phase: "extra_time_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  });
  assert.equal(getMatchInterruptionActions(shootout).canAbandon, true);

  const toss = fixture({
    phase: "extra_time_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
    tossEligible: true,
  });
  assert.equal(getMatchInterruptionActions(toss).canAbandon, true);

  const decided = fixture({
    phase: "extra_time_completed",
    goals: [{ scoringSeasonTeamRef: "home" }],
    tossEligible: false,
  });
  assert.equal(getMatchInterruptionActions(decided).canAbandon, false);
});

test("An unfinished Penalty Shootout can be abandoned; a completed one can only await Toss", () => {
  const active = fixture({
    phase: "penalty_shootout",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "pending", homeTeamScore: 1, awayTeamScore: 1, kicks: [] },
    auditHistory: [],
  });
  assert.equal(getMatchInterruptionActions(active).canAbandon, true);

  const tiedCompleted = fixture({
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 2, awayTeamScore: 2, kicks: [] },
    tossEligible: true,
    auditHistory: [],
  });
  assert.equal(getMatchInterruptionActions(tiedCompleted).canAbandon, true);

  const decisiveCompleted = fixture({
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 3, awayTeamScore: 2, kicks: [] },
    tossEligible: false,
    auditHistory: [],
  });
  assert.equal(getMatchInterruptionActions(decisiveCompleted).canAbandon, false);
});

test("Completed fixtures never expose ordinary interruption actions", () => {
  assert.deepEqual(getMatchInterruptionActions(fixture({ status: "completed" })), { canPostpone: false, canAbandon: false });
});


test("a non-null clock start timestamp blocks interruption even when isRunning is false", () => {
  const invalidStopped = fixture({
    clock: { ...fixture().clock, clockStartedAt: "2026-12-01T12:05:00.000Z" },
  });
  assert.deepEqual(getMatchInterruptionActions(invalidStopped), { canPostpone: false, canAbandon: false });
});
