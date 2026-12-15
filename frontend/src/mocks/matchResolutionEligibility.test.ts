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

function threeKicksPerTeam() {
  return Array.from({ length: 6 }, (_, index) => ({
    _id: "shootout-kick-" + (index + 1),
    sequence: index + 1,
    seasonTeamRef: index % 2 === 0 ? "home-1" : "away-1",
    playerRef: index % 2 === 0 ? "home-player" : "away-player",
    result: "missed" as const,
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-01T12:00:00.000Z",
  }));
}

test("mock resolution eligibility returns all five choices and matches backend availability", () => {
  const result = getMockMatchResolutionEligibility(fixture(), { homeScore: 2, awayScore: 1 });
  assert.deepEqual(result.actions.map((item) => item.decision), ["reschedule", "resume", "replay", "official_result", "void"]);
  assert.equal(result.actions.find((item) => item.decision === "resume")?.eligible, true);
  assert.equal(result.actions.find((item) => item.decision === "official_result")?.eligible, true);
});

test("mock Toss remains eligible in Full Time after deciding methods have been disabled", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live", phase: "full_time",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  }), score);
  assert.equal(result.toss.eligible, true);
});

test("mock Toss lists both required deciding stages when both are enabled", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  }), score);
  assert.equal(result.toss.eligible, false);
  assert.equal(result.toss.reason, "Complete both Extra Time periods and the Penalty Shootout before using Toss.");
});

test("mock Toss does not ask for Regular Full Time again once Extra Time has started", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "extra_time_first_half",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  }), score);
  assert.equal(result.toss.reason, "Complete both Extra Time periods and the Penalty Shootout before using Toss.");
});

test("mock Toss lists only the shootout when Extra Time is disabled or already complete", () => {
  const onlyShootout = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  }), score);
  assert.equal(onlyShootout.toss.reason, "Complete the Penalty Shootout before using Toss.");

  const afterExtraTime = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "extra_time_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  }), score);
  assert.equal(afterExtraTime.toss.reason, "Complete the Penalty Shootout before using Toss.");
});

test("mock Toss is allowed after every configured deciding procedure, including a completed shootout", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 4, awayTeamScore: 4, kicks: threeKicksPerTeam() },
  }), score);
  assert.equal(result.toss.eligible, true);
  assert.equal(result.toss.reason, null);
});

test("mock committee resolution allows Toss for a pending cancelled knockout match without requiring a tie or kickoff", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "cancelled",
    actualStartedAt: null,
    phase: null,
    goals: [],
    resolution: { decision: "pending", reason: "Fixture cancelled", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  }), { homeScore: 0, awayScore: 2 });
  assert.equal(result.toss.eligible, true);
  assert.equal(result.toss.reason, null);
});

test("mock Toss is eligible after a completed tied shootout when extra time is disabled", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 3, awayTeamScore: 3, kicks: threeKicksPerTeam() },
  }), score);
  assert.equal(result.toss.eligible, true);
  assert.equal(result.toss.reason, null);
});

test("mock Toss requires the completed shootout score to remain tied", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 5, awayTeamScore: 4, kicks: threeKicksPerTeam() },
  }), score);
  assert.equal(result.toss.eligible, false);
  assert.match(result.toss.reason ?? "", /completed Penalty Shootout score is also tied/);
});

test("mock Toss stays unavailable when the completed shootout has fewer than three kicks per team", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 2, awayTeamScore: 2, kicks: threeKicksPerTeam().slice(0, 4) },
  }), score);
  assert.equal(result.toss.eligible, false);
  assert.match(result.toss.reason ?? "", /at least 3 kicks/);
});

test("mock Toss is unavailable after a tied shootout with unequal kick counts", () => {
  const scoredKicks = threeKicksPerTeam().map((kick) => ({ ...kick, result: "scored" as const }));
  const unbalancedTiedKicks = [
    ...scoredKicks,
    {
      _id: "shootout-kick-7",
      sequence: 7,
      seasonTeamRef: "home-1",
      playerRef: "home-player",
      result: "missed" as const,
      createdAt: "2026-12-01T12:00:00.000Z",
      updatedAt: "2026-12-01T12:00:00.000Z",
    },
  ];
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 3, awayTeamScore: 3, kicks: unbalancedTiedKicks },
  }), score);
  assert.equal(result.toss.eligible, false);
  assert.match(result.toss.reason ?? "", /equal number of kicks/);
  assert.match(result.toss.reason ?? "", /Home: 4, Away: 3/);
});

test("mock Toss remains blocked until enabled shootout is complete", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    status: "live",
    phase: "penalty_shootout",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "pending", homeTeamScore: 2, awayTeamScore: 2, kicks: [] },
  }), score);
  assert.equal(result.toss.eligible, false);
  assert.match(result.toss.reason ?? "", /Complete the Penalty Shootout/);
});

test("mock does not allow a second Void decision after the same fixture has been reopened", () => {
  const result = getMockMatchResolutionEligibility(fixture({
    stage: "group",
    status: "abandoned",
    voidReopenHistory: [{
      previousDecision: { reason: "Fixture not required", decidedAt: "2026-12-01T12:00:00.000Z", decidedBy: "admin-1" },
      reason: "Schedule requires the fixture",
      reopenedAt: "2026-12-02T12:00:00.000Z",
      reopenedBy: "admin-2",
    }],
  }), score);
  const voidAction = result.actions.find(item => item.decision === "void");
  assert.equal(voidAction?.eligible, false);
  assert.equal(voidAction?.errorCode, "MATCH_VOID_REOPENED_NOT_ALLOWED");
  assert.match(voidAction?.reason ?? "", /Reschedule, Resume, Replay or Official Result/);
});
