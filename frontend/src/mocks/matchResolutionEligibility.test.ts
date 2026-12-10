import assert from "node:assert/strict";
import test from "node:test";
import { getMockMatchResolutionEligibility } from "./matchResolutionEligibility.js";
import type { MockSeasonMatch } from "./seasonSeed.js";

function fixture(overrides: Partial<MockSeasonMatch> = {}): MockSeasonMatch {
  return {
    _id: "match-1",
    seasonRef: "season-1",
    matchNumber: 1,
    roundNumber: 1,
    stage: "quarter_final",
    groupRef: null,
    kickoffAt: "2026-12-01T12:00:00.000Z",
    venueRef: "venue-1",
    venue: null,
    homeSeasonTeamRef: "home-1",
    awaySeasonTeamRef: "away-1",
    status: "abandoned",
    matchDurationMinutes: 30,
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
    actualStartedAt: "2026-12-01T12:00:00.000Z",
    phase: "second_half",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 600, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    goals: [],
    cards: [],
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    notes: null,
    resolution: { decision: "pending", reason: "Waiting for resolution", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    tossDecision: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T12:30:00.000Z",
    ...overrides,
  };
}

const score = { homeScore: 1, awayScore: 1 };

test("mock resolution eligibility returns all five choices and matches backend availability", () => {
  const result = getMockMatchResolutionEligibility(fixture(), { homeScore: 2, awayScore: 1 });
  assert.deepEqual(result.actions.map((item) => item.decision), ["reschedule", "resume", "replay", "official_result", "void"]);
  assert.equal(result.actions.find((item) => item.decision === "resume")?.eligible, true);
  assert.equal(result.actions.find((item) => item.decision === "official_result")?.eligible, true);
});

test("mock Toss is allowed after every configured deciding procedure, including a completed shootout", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 4, awayTeamScore: 4, kicks: [] },
  }), score);
  assert.equal(result.toss.eligible, true);
  assert.equal(result.toss.reason, null);
});

test("mock Toss remains blocked until enabled shootout is complete", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "penalty_shootout",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "pending", homeTeamScore: 2, awayTeamScore: 2, kicks: [] },
  }), score);
  assert.equal(result.toss.eligible, false);
  assert.match(result.toss.reason ?? "", /Complete the configured Penalty Shootout/);
});

test("legacy committee goals make Official Result the only resolution option and prevent Toss", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    goals: [{ _id: "goal-1", scoringSeasonTeamRef: "home-1", scorerPlayerRef: null, playerSeasonTeamRef: null, goalType: "committee_decision", createdAt: "2026-12-01T12:10:00.000Z" }],
  }), score);
  assert.equal(result.actions.find((item) => item.decision === "official_result")?.eligible, true);
  assert.equal(result.actions.filter((item) => item.decision !== "official_result").every((item) => !item.eligible), true);
  assert.equal(result.toss.eligible, false);
});
