import assert from "node:assert/strict";
import test from "node:test";
import { AppError } from "../../shared/errors/appError.js";
import { assertMatchInterruptionAllowed, getMatchInterruptionEligibility } from "./seasonMatch.interruptionRules.js";
import type { SeasonMatchFields } from "./seasonMatch.types.js";

const clock = {
  isRunning: false,
  clockStartedAt: null,
  periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 300, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
};
function match(overrides: Partial<Pick<SeasonMatchFields,
  "status" | "stage" | "actualStartedAt" | "phase" | "clock" | "tieBreakingRules" | "auditHistory"
>> = {}) {
  return {
    status: "live" as const,
    stage: "quarter_final" as const,
    actualStartedAt: new Date("2026-12-01T12:00:00.000Z"),
    phase: "second_half" as const,
    clock,
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
    auditHistory: [{ action: "pause_clock" as const }],
    ...overrides,
  } as Pick<SeasonMatchFields, "status" | "stage" | "actualStartedAt" | "phase" | "clock" | "tieBreakingRules" | "auditHistory">;
}
const score = { homeScore: 1, awayScore: 1 };

test("a not-started Scheduled fixture can be postponed but not abandoned", () => {
  const scheduled = match({ status: "scheduled", actualStartedAt: null, phase: null, auditHistory: [] });
  assert.equal(getMatchInterruptionEligibility(scheduled, "postpone", score).eligible, true);
  assert.equal(getMatchInterruptionEligibility(scheduled, "abandon", score).eligible, false);
});

test("a genuine pause during either regular timed period permits the appropriate interruption", () => {
  for (const phase of ["first_half", "second_half"] as const) {
    const paused = match({ phase });
    assert.equal(getMatchInterruptionEligibility(paused, "postpone", score).eligible, true);
    assert.equal(getMatchInterruptionEligibility(paused, "abandon", score).eligible, true);
  }
});

test("a genuine Extra Time playing pause permits interruption only in its timed periods", () => {
  const rules = { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } };
  for (const phase of ["extra_time_first_half", "extra_time_second_half"] as const) {
    assert.equal(getMatchInterruptionEligibility(match({ stage: "final", phase, tieBreakingRules: rules }), "abandon", score).eligible, true);
  }
});

test("running timed periods cannot be postponed or abandoned", () => {
  const running = match({ clock: { ...clock, isRunning: true, clockStartedAt: new Date() } });
  for (const action of ["postpone", "abandon"] as const) {
    assert.equal(getMatchInterruptionEligibility(running, action, score).errorCode, "MATCH_CLOCK_MUST_BE_STOPPED");
  }
});

test("an arbitrary stopped clock without an active pause audit is not an in-play interruption", () => {
  const manuallyStopped = match({ auditHistory: [] });
  assert.equal(getMatchInterruptionEligibility(manuallyStopped, "postpone", score).errorCode, "MATCH_IN_PLAY_PAUSE_REQUIRED");
  assert.equal(getMatchInterruptionEligibility(manuallyStopped, "abandon", score).errorCode, "MATCH_IN_PLAY_PAUSE_REQUIRED");
  const resumed = match({ auditHistory: [{ action: "pause_clock" }, { action: "resume_clock" }] as never });
  assert.equal(getMatchInterruptionEligibility(resumed, "abandon", score).eligible, false);
});

test("Half Time, Regular Full Time, Extra Time breaks and shootout phases never expose interruption actions", () => {
  const phases = ["half_time", "regular_full_time", "extra_time_half_time", "extra_time_completed", "penalty_shootout", "penalty_shootout_completed", "full_time"] as const;
  for (const phase of phases) {
    const result = getMatchInterruptionEligibility(match({ phase }), "abandon", score);
    assert.equal(result.eligible, false, phase);
    assert.ok(result.reason, phase);
  }
});

test("Regular Full Time reports a pending configured deciding process instead of treating its stopped clock as a pause", () => {
  const extraTime = match({
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  });
  assert.equal(getMatchInterruptionEligibility(extraTime, "postpone", score).errorCode, "MATCH_DECIDING_PROCESS_PENDING");
  const shootoutOnly = match({
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  });
  assert.equal(getMatchInterruptionEligibility(shootoutOnly, "abandon", score).errorCode, "MATCH_DECIDING_PROCESS_PENDING");
});

test("completed matches and completed shootouts reject ordinary interruption actions", () => {
  for (const phase of ["penalty_shootout_completed", "full_time"] as const) {
    assert.equal(getMatchInterruptionEligibility(match({ status: "completed", phase }), "abandon", score).eligible, false);
  }
  assert.throws(
    () => assertMatchInterruptionAllowed(match({ phase: "half_time" }), "postpone", score),
    (error: unknown) => error instanceof AppError && error.errorCode === "MATCH_PHASE_NOT_PLAYING",
  );
});
