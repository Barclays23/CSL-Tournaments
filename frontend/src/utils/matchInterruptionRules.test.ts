import assert from "node:assert/strict";
import test from "node:test";
import { getMatchInterruptionActions } from "./matchInterruptionRules.js";
import type { SeasonMatch } from "@/types/seasonMatch.types";

function fixture(overrides: Record<string, unknown> = {}) {
  return {
    status: "live",
    actualStartedAt: "2026-12-01T12:00:00.000Z",
    phase: "second_half",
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

test("Half Time, Regular Full Time and Extra Time breaks do not expose interruption actions", () => {
  for (const phase of ["half_time", "regular_full_time", "extra_time_half_time", "extra_time_completed"] as const) {
    assert.deepEqual(getMatchInterruptionActions(fixture({ phase })), { canPostpone: false, canAbandon: false }, phase);
  }
});

test("Extra Time running, shootout and completed shootout phases do not expose interruption actions", () => {
  for (const phase of ["extra_time_first_half", "extra_time_second_half", "penalty_shootout", "penalty_shootout_completed", "full_time"] as const) {
    const running = phase.startsWith("extra_time_") && phase !== "extra_time_completed";
    assert.deepEqual(getMatchInterruptionActions(fixture({
      phase,
      clock: { ...fixture().clock, isRunning: running, clockStartedAt: running ? "2026-12-01T12:05:00.000Z" : null },
    })), { canPostpone: false, canAbandon: false }, phase);
  }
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
