import { Types } from "mongoose";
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
  "status" | "stage" | "homeSeasonTeamRef" | "awaySeasonTeamRef" | "actualStartedAt" | "phase" | "clock" | "tieBreakingRules" | "auditHistory"
  | "penaltyShootout" | "winnerSeasonTeamRef" | "tossDecision" | "resolution"
>> = {}) {
  return {
    status: "live" as const,
    stage: "quarter_final" as const,
    homeSeasonTeamRef: new Types.ObjectId("507f1f77bcf86cd799439011"),
    awaySeasonTeamRef: new Types.ObjectId("507f1f77bcf86cd799439012"),
    actualStartedAt: new Date("2026-12-01T12:00:00.000Z"),
    phase: "second_half" as const,
    clock,
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    tossDecision: null,
    resolution: null,
    auditHistory: [{ action: "pause_clock" as const }],
    ...overrides,
  } as Pick<SeasonMatchFields, "status" | "stage" | "homeSeasonTeamRef" | "awaySeasonTeamRef" | "actualStartedAt" | "phase" | "clock" | "tieBreakingRules" | "auditHistory"> & Partial<Pick<SeasonMatchFields, "penaltyShootout" | "winnerSeasonTeamRef" | "tossDecision" | "resolution">>;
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

test("Half Time can be abandoned during its normal stopped break without a pause-clock audit", () => {
  const halfTime = match({ phase: "half_time", auditHistory: [] });
  assert.equal(getMatchInterruptionEligibility(halfTime, "abandon", score).eligible, true);
  assert.equal(getMatchInterruptionEligibility(halfTime, "postpone", score).errorCode, "MATCH_PHASE_NOT_PLAYING");
});

test("Regular Full Time can be abandoned only while another configured or Toss decision remains", () => {
  const extraTime = match({
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  });
  assert.equal(getMatchInterruptionEligibility(extraTime, "abandon", score).eligible, true);
  assert.equal(getMatchInterruptionEligibility(extraTime, "postpone", score).errorCode, "MATCH_DECIDING_PROCESS_PENDING");

  const shootoutOnly = match({
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  });
  assert.equal(getMatchInterruptionEligibility(shootoutOnly, "abandon", score).eligible, true);

  const tossOnly = match({ phase: "regular_full_time" });
  assert.equal(getMatchInterruptionEligibility(tossOnly, "abandon", score).eligible, true);

  const decidedInRegularTime = match({ phase: "regular_full_time" });
  assert.equal(getMatchInterruptionEligibility(decidedInRegularTime, "abandon", { homeScore: 2, awayScore: 1 }).eligible, false);

  const tiedGroup = match({ stage: "group", phase: "regular_full_time" });
  assert.equal(getMatchInterruptionEligibility(tiedGroup, "abandon", score).eligible, false);
});

test("Extra Time Half Time and Extra Time Full Time allow abandonment only while the next stage is pending", () => {
  const rules = { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } };
  const extraTimeBreak = match({ stage: "final", phase: "extra_time_half_time", tieBreakingRules: rules, auditHistory: [] });
  assert.equal(getMatchInterruptionEligibility(extraTimeBreak, "abandon", score).eligible, true);

  const extraTimeCompleted = match({ stage: "final", phase: "extra_time_completed", tieBreakingRules: rules, auditHistory: [] });
  assert.equal(getMatchInterruptionEligibility(extraTimeCompleted, "abandon", score).eligible, true);

  const tossAfterExtraTime = match({
    stage: "final",
    phase: "extra_time_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
    auditHistory: [],
  });
  assert.equal(getMatchInterruptionEligibility(tossAfterExtraTime, "abandon", score).eligible, true);

  const extraTimeWinner = match({ stage: "final", phase: "extra_time_completed", tieBreakingRules: rules });
  assert.equal(getMatchInterruptionEligibility(extraTimeWinner, "abandon", { homeScore: 2, awayScore: 1 }).eligible, false);
});

test("An active Penalty Shootout can be abandoned, while a completed decisive shootout cannot", () => {
  const rules = { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } };
  const active = match({
    stage: "final",
    phase: "penalty_shootout",
    tieBreakingRules: rules,
    penaltyShootout: { status: "pending", homeTeamScore: 2, awayTeamScore: 2, kicks: [] },
    auditHistory: [],
  });
  assert.equal(getMatchInterruptionEligibility(active, "abandon", score).eligible, true);

  const tiedCompleted = match({
    stage: "final",
    phase: "penalty_shootout_completed",
    tieBreakingRules: rules,
    penaltyShootout: {
      status: "completed",
      homeTeamScore: 3,
      awayTeamScore: 3,
      kicks: Array.from({ length: 6 }, (_, index) => ({
        _id: new Types.ObjectId(),
        sequence: index + 1,
        seasonTeamRef: new Types.ObjectId(index % 2 === 0 ? "507f1f77bcf86cd799439011" : "507f1f77bcf86cd799439012"),
        playerRef: new Types.ObjectId("507f1f77bcf86cd799439013"),
        result: "scored" as const,
      })),
    },
    auditHistory: [],
  });
  assert.equal(getMatchInterruptionEligibility(tiedCompleted, "abandon", score).eligible, true);

  const decisiveCompleted = match({
    stage: "final",
    phase: "penalty_shootout_completed",
    tieBreakingRules: rules,
    penaltyShootout: { status: "completed", homeTeamScore: 4, awayTeamScore: 3, kicks: [] },
    auditHistory: [],
  });
  assert.equal(getMatchInterruptionEligibility(decisiveCompleted, "abandon", score).eligible, false);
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
