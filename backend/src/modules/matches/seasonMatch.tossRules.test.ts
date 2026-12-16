import { Types } from "mongoose";
import assert from "node:assert/strict";
import test from "node:test";
import { getTossDecisionEligibility, isTossDecisionEligible } from "./seasonMatch.tossRules.js";
import type { SeasonMatchFields } from "./seasonMatch.types.js";

function fixture(overrides: Partial<Pick<SeasonMatchFields,
  "stage" | "status" | "phase" | "actualStartedAt" | "clock" | "homeSeasonTeamRef" | "awaySeasonTeamRef" | "winnerSeasonTeamRef" | "tieRef" | "legNumber" | "tieBreakingRules" | "penaltyShootout" | "resolution" | "tossDecision"
>> = {}) {
  return {
    stage: "quarter_final",
    status: "live",
    phase: "regular_full_time",
    actualStartedAt: new Date("2026-12-01T12:00:00.000Z"),
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    homeSeasonTeamRef: homeTeamId,
    awaySeasonTeamRef: awayTeamId,
    winnerSeasonTeamRef: null,
    tieRef: null,
    legNumber: 1,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    penaltyShootout: null,
    resolution: null,
    tossDecision: null,
    ...overrides,
  } as Pick<SeasonMatchFields, "stage" | "status" | "phase" | "actualStartedAt" | "clock" | "homeSeasonTeamRef" | "awaySeasonTeamRef" | "winnerSeasonTeamRef" | "tieRef" | "legNumber" | "tieBreakingRules" | "penaltyShootout" | "resolution" | "tossDecision">;
}

const tied = { homeScore: 1, awayScore: 1 };
const notTied = { homeScore: 2, awayScore: 1 };
const homeTeamId = new Types.ObjectId("507f1f77bcf86cd799439011");
const awayTeamId = new Types.ObjectId("507f1f77bcf86cd799439012");
const homePlayerId = new Types.ObjectId("507f1f77bcf86cd799439013");
const awayPlayerId = new Types.ObjectId("507f1f77bcf86cd799439014");
const threeKicksPerTeam = () => Array.from({ length: 6 }, (_, index) => ({
  _id: new Types.ObjectId(),
  sequence: index + 1,
  seasonTeamRef: index % 2 === 0 ? homeTeamId : awayTeamId,
  playerRef: index % 2 === 0 ? homePlayerId : awayPlayerId,
  result: "scored" as const,
}));

test("Toss is eligible after tied regular full-time when no deciding methods are enabled", () => {
  assert.equal(isTossDecisionEligible(fixture(), tied), true);
});

test("Toss remains eligible in terminal Full Time when both deciding methods are disabled", () => {
  assert.equal(isTossDecisionEligible(fixture({ phase: "full_time" }), tied), true);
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

test("Toss is eligible after a tied completed shootout only when each team has at least three kicks", () => {
  const kicks = threeKicksPerTeam();
  const match = fixture({
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 3, awayTeamScore: 3, kicks } as never,
  });
  assert.equal(isTossDecisionEligible(match, tied), true);

  const insufficientKicks = getTossDecisionEligibility({
    ...match,
    penaltyShootout: { status: "completed", homeTeamScore: 2, awayTeamScore: 3, kicks: kicks.slice(0, 5) } as never,
  }, tied);
  assert.equal(insufficientKicks.eligible, false);
  assert.match(insufficientKicks.reason ?? "", /at least 3 kicks/);
});

test("Toss explains that both Extra Time and the Penalty Shootout must be completed", () => {
  const eligibility = getTossDecisionEligibility(fixture({
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  }), tied);
  assert.equal(eligibility.eligible, false);
  assert.equal(eligibility.reason, "Complete both Extra Time periods and the Penalty Shootout before using Toss.");
});

test("Toss does not ask for Regular Full Time again once Extra Time has started", () => {
  const eligibility = getTossDecisionEligibility(fixture({
    phase: "extra_time_first_half",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  }), tied);
  assert.equal(eligibility.eligible, false);
  assert.equal(eligibility.reason, "Complete both Extra Time periods and the Penalty Shootout before using Toss.");
});

test("Toss explains only the remaining configured stage after Extra Time is complete", () => {
  const eligibility = getTossDecisionEligibility(fixture({
    phase: "extra_time_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  }), tied);
  assert.equal(eligibility.eligible, false);
  assert.equal(eligibility.reason, "Complete the Penalty Shootout before using Toss.");
});

test("Toss explains when only the configured Penalty Shootout remains", () => {
  const eligibility = getTossDecisionEligibility(fixture({
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  }), tied);
  assert.equal(eligibility.reason, "Complete the Penalty Shootout before using Toss.");
});

test("Toss explains when only the configured Extra Time remains", () => {
  const eligibility = getTossDecisionEligibility(fixture({
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  }), tied);
  assert.equal(eligibility.reason, "Complete both Extra Time periods before using Toss.");
});

test("Toss is rejected for a non-tied score or an existing winner", () => {
  assert.equal(isTossDecisionEligible(fixture(), notTied), false);
  assert.equal(isTossDecisionEligible(fixture({ winnerSeasonTeamRef: "team-a" as never }), tied), false);
});

test("live Toss requires kickoff, while a pending cancelled knockout match can be resolved by committee Toss", () => {
  assert.equal(isTossDecisionEligible(fixture({ actualStartedAt: null }), tied), false);
  assert.equal(isTossDecisionEligible(fixture({ status: "cancelled", actualStartedAt: null, phase: null }), tied), true);
});

test("a pending abandoned knockout match can use Toss as a committee resolution before the deciding phases finish", () => {
  assert.equal(isTossDecisionEligible(fixture({
    status: "abandoned",
    phase: "second_half",
    resolution: { decision: "pending" } as never,
  }), notTied), true);
});

test("cancelled and abandoned matches with an existing non-pending resolution cannot use committee Toss", () => {
  assert.equal(isTossDecisionEligible(fixture({
    status: "cancelled",
    actualStartedAt: null,
    phase: null,
    resolution: { decision: "official_result" } as never,
  }), tied), false);
  assert.equal(isTossDecisionEligible(fixture({
    status: "abandoned",
    resolution: { decision: "resume" } as never,
  }), tied), false);
});

test("a legacy abandoned knockout match without a resolution record remains eligible for committee Toss", () => {
  assert.equal(isTossDecisionEligible(fixture({ status: "abandoned", resolution: null }), tied), true);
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

test("Toss after a shootout is blocked when the on-field score is unequal, including pending committee resolution", () => {
  const completedShootout = fixture({
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 3, awayTeamScore: 3, kicks: threeKicksPerTeam() } as never,
  });

  const unequalLive = getTossDecisionEligibility(completedShootout, { homeScore: 2, awayScore: 1 });
  assert.equal(unequalLive.eligible, false);
  assert.match(unequalLive.reason ?? "", /on-field score is 2-1, not level/i);

  const unequalCommittee = getTossDecisionEligibility({
    ...completedShootout,
    status: "abandoned",
    resolution: { decision: "pending" } as never,
  }, { homeScore: 2, awayScore: 1 });
  assert.equal(unequalCommittee.eligible, false);
  assert.match(unequalCommittee.reason ?? "", /on-field score is 2-1, not level/i);

  const unequalAggregate = getTossDecisionEligibility({
    ...completedShootout,
    tieRef: new Types.ObjectId("507f1f77bcf86cd799439050"),
    legNumber: 2,
  }, { homeScore: 2, awayScore: 1 });
  assert.equal(unequalAggregate.eligible, false);
  assert.match(unequalAggregate.reason ?? "", /two-leg aggregate is 2-1, not level/i);

  const committeeBeforeShootout = getTossDecisionEligibility({
    ...completedShootout,
    status: "abandoned",
    phase: "regular_full_time",
    penaltyShootout: null,
    resolution: { decision: "pending" } as never,
  }, { homeScore: 2, awayScore: 1 });
  assert.deepEqual(committeeBeforeShootout, { eligible: true, reason: null });
});

test("Toss is rejected for a completed shootout and for group matches", () => {
  assert.equal(isTossDecisionEligible(fixture({
    penaltyShootout: { status: "completed" } as never,
  }), tied), false, "a shootout record cannot be completed when shootout rules are disabled");
  assert.equal(isTossDecisionEligible(fixture({ stage: "group" }), tied), false);
});

test("Toss is eligible after a completed configured Penalty Shootout only when both match and shootout scores are tied", () => {
  const match = fixture({
    phase: "penalty_shootout_completed",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "completed", homeTeamScore: 3, awayTeamScore: 3, kicks: threeKicksPerTeam() } as never,
  });
  const eligibility = getTossDecisionEligibility(match, tied);
  assert.deepEqual(eligibility, { eligible: true, reason: null });

  const unequalShootout = getTossDecisionEligibility({
    ...match,
    penaltyShootout: { status: "completed", homeTeamScore: 4, awayTeamScore: 3, kicks: threeKicksPerTeam() },
  }, tied);
  assert.equal(unequalShootout.eligible, false);
  assert.match(unequalShootout.reason ?? "", /completed Penalty Shootout score is also tied/);

  const unequalMatch = getTossDecisionEligibility(match, notTied);
  assert.equal(unequalMatch.eligible, false);

  const incomplete = getTossDecisionEligibility({
    ...match,
    penaltyShootout: {
      status: "completed",
      homeTeamScore: 2,
      awayTeamScore: 2,
      kicks: threeKicksPerTeam().slice(0, 4),
    } as never,
  }, tied);
  assert.equal(incomplete.eligible, false);
  assert.match(incomplete.reason ?? "", /at least 3 kicks/);

  const unbalancedTiedKicks = [
    ...threeKicksPerTeam(),
    {
      _id: new Types.ObjectId(),
      sequence: 7,
      seasonTeamRef: homeTeamId,
      playerRef: homePlayerId,
      result: "missed" as const,
    },
  ];
  const unbalancedTied = getTossDecisionEligibility({
    ...match,
    penaltyShootout: {
      status: "completed",
      homeTeamScore: 3,
      awayTeamScore: 3,
      kicks: unbalancedTiedKicks,
    } as never,
  }, tied);
  assert.equal(unbalancedTied.eligible, false);
  assert.match(unbalancedTied.reason ?? "", /equal number of kicks/);
  assert.match(unbalancedTied.reason ?? "", /Home: 4, Away: 3/);
});

test("Toss provides a useful reason when a configured shootout is not fully completed", () => {
  const eligibility = getTossDecisionEligibility(fixture({
    phase: "penalty_shootout",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    penaltyShootout: { status: "pending", homeTeamScore: 2, awayTeamScore: 2, kicks: [] } as never,
  }), tied);
  assert.equal(eligibility.eligible, false);
  assert.match(eligibility.reason ?? "", /Complete the Penalty Shootout/);
});
