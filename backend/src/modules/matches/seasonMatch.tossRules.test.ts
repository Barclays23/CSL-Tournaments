import assert from "node:assert/strict";
import test from "node:test";
import { getTossDecisionEligibility, isTossDecisionEligible } from "./seasonMatch.tossRules.js";
import type { SeasonMatchFields } from "./seasonMatch.types.js";

function fixture(overrides: Partial<Pick<SeasonMatchFields,
  "stage" | "status" | "phase" | "actualStartedAt" | "clock" | "winnerSeasonTeamRef" | "tieBreakingRules" | "penaltyShootout" | "resolution" | "tossDecision" | "goals"
>> = {}) {
  return {
    stage: "quarter_final",
    status: "live",
    phase: "regular_full_time",
    actualStartedAt: new Date("2026-12-01T12:00:00.000Z"),
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    winnerSeasonTeamRef: null,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    penaltyShootout: null,
    goals: [],
    resolution: null,
    tossDecision: null,
    ...overrides,
  } as Pick<SeasonMatchFields, "stage" | "status" | "phase" | "actualStartedAt" | "clock" | "winnerSeasonTeamRef" | "tieBreakingRules" | "penaltyShootout" | "resolution" | "tossDecision" | "goals">;
}

const tied = { homeScore: 1, awayScore: 1 };
const notTied = { homeScore: 2, awayScore: 1 };

test("Toss is eligible after tied regular full-time when no deciding methods are enabled", () => {
  assert.equal(isTossDecisionEligible(fixture(), tied), true);
});

test("Toss is rejected when extra time is configured but not completed", () => {
  assert.equal(isTossDecisionEligible(fixture({
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  }), tied), false);
});

test("Toss is rejected when a shootout is configured after regular full-time", () => {
  assert.equal(isTossDecisionEligible(fixture({
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  }), tied), false);
});

test("Toss is eligible after tied extra time when no shootout is configured", () => {
  assert.equal(isTossDecisionEligible(fixture({
    phase: "extra_time_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  }), tied), true);
});

test("Toss is rejected when extra time and shootout are both configured", () => {
  assert.equal(isTossDecisionEligible(fixture({
    phase: "extra_time_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  }), tied), false);
});

test("Toss is rejected for a non-tied score or an existing winner", () => {
  assert.equal(isTossDecisionEligible(fixture(), notTied), false);
  assert.equal(isTossDecisionEligible(fixture({ winnerSeasonTeamRef: "team-a" as never }), tied), false);
});

test("Toss is rejected before kickoff and for cancelled matches", () => {
  assert.equal(isTossDecisionEligible(fixture({ actualStartedAt: null }), tied), false);
  assert.equal(isTossDecisionEligible(fixture({ status: "cancelled" }), tied), false);
});

test("Toss is rejected for abandoned matches without an explicit pending resolution", () => {
  assert.equal(isTossDecisionEligible(fixture({ status: "abandoned", resolution: null }), tied), false);
});

test("Toss is rejected for an abandoned match with a non-pending resolution", () => {
  assert.equal(isTossDecisionEligible(fixture({
    status: "abandoned",
    resolution: { decision: "resume" } as never,
  }), tied), false);
});

test("Toss is rejected when the clock start timestamp is still set even if isRunning is false", () => {
  assert.equal(isTossDecisionEligible(fixture({ clock: { ...fixture().clock, clockStartedAt: new Date("2026-12-01T12:00:00.000Z") } }), tied), false);
});

test("Toss is rejected when a live match already has a final resolution", () => {
  for (const decision of ["official_result", "void", "replay", "reschedule"] as const) {
    assert.equal(isTossDecisionEligible(fixture({ resolution: { decision } as never }), tied), false);
  }
});

test("Toss is rejected for a completed shootout and for group matches", () => {
  assert.equal(isTossDecisionEligible(fixture({
    penaltyShootout: { status: "completed" } as never,
  }), tied), false, "a shootout record cannot be completed when shootout rules are disabled");
  assert.equal(isTossDecisionEligible(fixture({ stage: "group" }), tied), false);
});

test("Toss is eligible after a completed configured Penalty Shootout when no winner exists", () => {
  const match = fixture({
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 4, awayTeamScore: 4, kicks: [] } as never,
  });
  const eligibility = getTossDecisionEligibility(match, tied);
  assert.deepEqual(eligibility, { eligible: true, reason: null });
});

test("Toss provides a useful reason when a configured shootout is not fully completed", () => {
  const eligibility = getTossDecisionEligibility(fixture({
    phase: "penalty_shootout",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "pending", homeTeamScore: 2, awayTeamScore: 2, kicks: [] } as never,
  }), tied);
  assert.equal(eligibility.eligible, false);
  assert.match(eligibility.reason ?? "", /Complete the configured Penalty Shootout/);
});

test("legacy committee-decision goal data blocks Toss and directs the administrator to Official Result", () => {
  const eligibility = getTossDecisionEligibility(fixture({
    goals: [{ goalType: "committee_decision" } as never],
  }), tied);
  assert.equal(eligibility.eligible, false);
  assert.match(eligibility.reason ?? "", /Official Result/);
});
