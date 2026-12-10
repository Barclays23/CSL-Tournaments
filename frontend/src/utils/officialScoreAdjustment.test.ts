import assert from "node:assert/strict";
import test from "node:test";
import type { SeasonMatch } from "../types/seasonMatch.types";
import {
  calculateOfficialScoreAdjustment,
  getOfficialMatchDecisionSummary,
  getOnFieldScore,
  parseNonNegativeInteger,
} from "./officialScoreAdjustment.js";

function matchFixture(overrides: Partial<SeasonMatch> = {}): SeasonMatch {
  return {
    _id: "match-1",
    seasonRef: "season-1",
    matchNumber: 1,
    roundNumber: 1,
    stage: "group",
    groupRef: null,
    kickoffAt: "2026-12-01T10:00:00.000Z",
    venueRef: "venue-1",
    venue: "Ground",
    homeSeasonTeamRef: "home",
    awaySeasonTeamRef: "away",
    status: "abandoned",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    actualStartedAt: null,
    phase: null,
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 0,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    resolutionHistory: [],
    resolution: {
      decision: "pending",
      reason: "Awaiting decision",
      decidedAt: null,
      decidedBy: null,
      officialResult: null,
      scheduledAt: null,
    },
    replayHistory: [],
    correctionHistory: [],
    statusHistory: [],
    goals: [],
    cards: [],
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    notes: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  } as SeasonMatch;
}

function event(team: string, goalType: "normal" | "own_goal" = "normal") {
  return {
    _id: "event-" + team + "-" + goalType,
    scoringSeasonTeamRef: team,
    scorerPlayerRef: "player-1",
    playerSeasonTeamRef: goalType === "normal" ? team : "opponent",
    goalType,
    period: "first_half" as const,
    minute: 10,
    addedMinutes: 0,
    createdAt: "2026-12-01T10:10:00.000Z",
  };
}

test("frontend declared-score preview calculates the existing score-entry examples", () => {
  const examples = [
    { original: { homeScore: 0, awayScore: 0 }, home: 1, away: 0, expected: { homeScore: 1, awayScore: 0 } },
    { original: { homeScore: 1, awayScore: 2 }, home: 1, away: 0, expected: { homeScore: 2, awayScore: 2 } },
    { original: { homeScore: 1, awayScore: 3 }, home: 0, away: 1, expected: { homeScore: 1, awayScore: 4 } },
    { original: { homeScore: 0, awayScore: 0 }, home: 0, away: 0, expected: { homeScore: 0, awayScore: 0 } },
  ];
  for (const example of examples) {
    assert.deepEqual(
      calculateOfficialScoreAdjustment(example.original, example.home, example.away),
      example.expected,
    );
  }
});

test("Official Match Decision identifies home and away wins from the declared score", () => {
  const cases = [
    { homeScore: 2, awayScore: 1, outcome: "Home Team Won" as const },
    { homeScore: 1, awayScore: 2, outcome: "Away Team Won" as const },
  ];
  for (const result of cases) {
    const match = matchFixture({
      goals: [event("home")] as unknown as SeasonMatch["goals"],
      resolution: {
        decision: "official_result",
        reason: "The officials declared the final result",
        decidedAt: "2026-12-01T12:00:00.000Z",
        decidedBy: "admin-1",
        officialResult: {
          originalHomeScore: 1,
          originalAwayScore: 0,
          homeAdjustment: result.homeScore - 1,
          awayAdjustment: result.awayScore,
          homeScore: result.homeScore,
          awayScore: result.awayScore,
        },
        scheduledAt: null,
      },
    });
    assert.equal(getOfficialMatchDecisionSummary(match)?.outcome, result.outcome);
  }
});

test("zero-zero declared score is shown as a draw", () => {
  const match = matchFixture({
    resolution: {
      decision: "official_result",
      reason: "The committee declared a goalless draw",
      decidedAt: "2026-12-01T12:00:00.000Z",
      decidedBy: "admin-1",
      officialResult: {
        originalHomeScore: 0,
        originalAwayScore: 0,
        homeAdjustment: 0,
        awayAdjustment: 0,
        homeScore: 0,
        awayScore: 0,
      },
      scheduledAt: null,
    },
  });
  assert.deepEqual(getOfficialMatchDecisionSummary(match), {
    onFieldScore: { homeScore: 0, awayScore: 0 },
    declaredScore: { homeScore: 0, awayScore: 0 },
    outcome: "Draw",
    reason: "The committee declared a goalless draw",
  });
});

test("a withdrawn Official Result is not presented as the active match decision", () => {
  const match = matchFixture({
    status: "abandoned",
    resolution: {
      decision: "pending",
      reason: "Unsafe weather conditions",
      decidedAt: null,
      decidedBy: null,
      officialResult: null,
      scheduledAt: null,
    },
  });
  assert.equal(getOfficialMatchDecisionSummary(match), null);
});

test("frontend rejects negative, decimal and malformed adjustment input", () => {
  for (const value of ["-1", "1.5", "1e2", " 1", "", "9007199254740992"]) {
    assert.equal(parseNonNegativeInteger(value), null, value);
  }
  assert.equal(parseNonNegativeInteger("0"), 0);
  assert.equal(parseNonNegativeInteger("12"), 12);
});

test("active Official Result summary shows on-field and declared scores with the correct outcome", () => {
  const match = matchFixture({
    goals: [event("home"), event("away"), event("away")] as unknown as SeasonMatch["goals"],
    resolution: {
      decision: "official_result",
      reason: "Committee confirmed 2–2",
      decidedAt: "2026-12-01T12:00:00.000Z",
      decidedBy: "admin-1",
      officialResult: {
        originalHomeScore: 1,
        originalAwayScore: 2,
        homeAdjustment: 1,
        awayAdjustment: 0,
        homeScore: 2,
        awayScore: 2,
      },
      scheduledAt: null,
    },
  });
  assert.deepEqual(getOfficialMatchDecisionSummary(match), {
    onFieldScore: { homeScore: 1, awayScore: 2 },
    declaredScore: { homeScore: 2, awayScore: 2 },
    outcome: "Draw",
    reason: "Committee confirmed 2–2",
  });
  assert.equal(match.goals.length, 3, "Official Result must not create or mutate player goal records");
});
