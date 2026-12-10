import assert from "node:assert/strict";
import test from "node:test";
import { getMatchResolutionEligibility } from "./seasonMatch.resolutionRules.js";
import type { SeasonMatchFields } from "./seasonMatch.types.js";

function fixture(overrides: Partial<Pick<SeasonMatchFields,
  | "status" | "stage" | "actualStartedAt" | "phase" | "clock" | "tieBreakingRules"
  | "penaltyShootout" | "goals" | "winnerSeasonTeamRef" | "resolution" | "tossDecision" | "voidReopenHistory"
>> = {}) {
  return {
    status: "abandoned" as const,
    stage: "group" as const,
    actualStartedAt: new Date("2026-12-01T12:00:00.000Z"),
    phase: "second_half" as const,
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 600, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
    penaltyShootout: null,
    goals: [],
    winnerSeasonTeamRef: null,
    resolution: { decision: "pending" as const, reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    tossDecision: null,
    ...overrides,
  } as Pick<SeasonMatchFields, "status" | "stage" | "actualStartedAt" | "phase" | "clock" | "tieBreakingRules" | "penaltyShootout" | "goals" | "winnerSeasonTeamRef" | "resolution" | "tossDecision">;
}

const score = { homeScore: 1, awayScore: 0 };

function option(match: ReturnType<typeof fixture>, decision: "reschedule" | "resume" | "replay" | "official_result" | "void") {
  return getMatchResolutionEligibility(match, score).actions.find((item) => item.decision === decision)!;
}

test("all resolution actions are returned with their eligibility and reasons", () => {
  const result = getMatchResolutionEligibility(fixture(), score);
  assert.deepEqual(result.actions.map((item) => item.decision), ["reschedule", "resume", "replay", "official_result", "void"]);
  assert.equal(result.actions.every((item) => typeof item.eligible === "boolean"), true);
  assert.equal(result.actions.every((item) => item.eligible || Boolean(item.reason)), true);
});

test("Cancelled fixtures can be rescheduled but cannot be resumed or replayed", () => {
  const match = fixture({ status: "cancelled", actualStartedAt: null, phase: null });
  assert.equal(option(match, "reschedule").eligible, true);
  assert.equal(option(match, "resume").eligible, false);
  assert.equal(option(match, "replay").eligible, false);
  assert.equal(option(match, "official_result").eligible, true);
});

test("Abandoned fixtures require a started match and a resumable saved phase for continuation", () => {
  const match = fixture({ stage: "quarter_final" });
  assert.equal(option(match, "resume").eligible, true);
  assert.equal(option(match, "replay").eligible, true);
  assert.equal(option(fixture({ actualStartedAt: null }), "resume").eligible, false);
  assert.equal(option(fixture({ phase: null }), "resume").eligible, false);
});

test("A running or not fully stopped clock blocks Resume and Replay", () => {
  const match = fixture({ stage: "quarter_final", clock: { ...fixture().clock, isRunning: true } });
  assert.equal(option(match, "resume").eligible, false);
  assert.equal(option(match, "replay").eligible, false);
});

test("Void is available only for group fixtures", () => {
  assert.equal(option(fixture({ stage: "group" }), "void").eligible, true);
  assert.equal(option(fixture({ stage: "final" }), "void").eligible, false);
  const reopened = fixture({ voidReopenHistory: [{ reason: "Reopening reason" }] as never });
  assert.equal(option(reopened, "void").eligible, false);
  assert.match(option(reopened, "void").reason ?? "", /Reschedule, Resume, Replay or Official Result/);
});

test("legacy committee-decision goal records permit only Official Result", () => {
  const match = fixture({ stage: "quarter_final", goals: [{ goalType: "committee_decision" } as never] });
  for (const decision of ["reschedule", "resume", "replay", "void"] as const) {
    assert.equal(option(match, decision).eligible, false);
    assert.match(option(match, decision).reason ?? "", /Official Result/);
  }
  assert.equal(option(match, "official_result").eligible, true);
  assert.equal(getMatchResolutionEligibility(match, { homeScore: 0, awayScore: 0 }).toss.eligible, false);
});

test("resolved and ordinary Live matches do not expose actionable committee resolutions", () => {
  const live = fixture({ status: "live" });
  const completed = fixture({ status: "completed", resolution: { decision: "official_result" } as never });
  assert.equal(getMatchResolutionEligibility(live, score).actions.every((item) => !item.eligible), true);
  assert.equal(getMatchResolutionEligibility(completed, score).actions.every((item) => !item.eligible), true);
});
