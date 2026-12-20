import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import {
  calculatePredictionScore,
  getPredictionMatchOutcome,
  selectAuthoritativePredictionScore,
  selectCurrentPredictionScore,
  PREDICTION_POINTS,
  type PredictionResultMatch,
} from "./prediction.scoring.js";
import type { SeasonGoalFields } from "../matches/seasonMatch.types.js";

const home = new Types.ObjectId("507f1f77bcf86cd799439011");
const away = new Types.ObjectId("507f1f77bcf86cd799439012");
const player = new Types.ObjectId("507f1f77bcf86cd799439013");

function goal(team: Types.ObjectId, period: SeasonGoalFields["period"]): SeasonGoalFields {
  return {
    scoringSeasonTeamRef: team,
    scorerPlayerRef: player,
    playerSeasonTeamRef: team,
    goalType: "normal",
    period,
    minute: 10,
  };
}

function match(overrides: Partial<PredictionResultMatch> = {}): PredictionResultMatch {
  return {
    status: "completed",
    phase: "full_time",
    stage: "group",
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
    goals: [],
    penaltyShootout: null,
    resolution: null,
    ...overrides,
  };
}

test("exact score receives 5 score points, plus correct result and signed goal difference (maximum 10)", () => {
  const breakdown = calculatePredictionScore(
    { predictedHomeScore: 3, predictedAwayScore: 1 },
    { homeScore: 3, awayScore: 1 },
  );
  assert.deepEqual(
    {
      exact: breakdown.exactScorePoints,
      oneTeam: breakdown.oneTeamScorePoints,
      result: breakdown.matchResultPoints,
      difference: breakdown.goalDifferencePoints,
      total: breakdown.totalPoints,
    },
    { exact: 5, oneTeam: 0, result: 3, difference: 2, total: 10 },
  );
  assert.equal(breakdown.exactScoreCorrect, true);
  assert.equal(breakdown.oneTeamScoreCorrect, null);
  assert.equal(breakdown.totalPoints, PREDICTION_POINTS.maximumPerMatch);
});

test("exact score and one-team score categories are mutually exclusive", () => {
  const exact = calculatePredictionScore({ predictedHomeScore: 2, predictedAwayScore: 0 }, { homeScore: 2, awayScore: 0 });
  assert.equal(exact.exactScorePoints, 5);
  assert.equal(exact.oneTeamScorePoints, 0);

  const oneTeam = calculatePredictionScore({ predictedHomeScore: 2, predictedAwayScore: 2 }, { homeScore: 2, awayScore: 1 });
  assert.equal(oneTeam.exactScorePoints, 0);
  assert.equal(oneTeam.oneTeamScorePoints, 2);
  assert.equal(oneTeam.oneTeamScoreCorrect, "home");
  assert.equal(oneTeam.matchResultPoints, 0);
  assert.equal(oneTeam.goalDifferencePoints, 0);
});

test("one correct away-team score is recognized when exactly one score matches", () => {
  const breakdown = calculatePredictionScore({ predictedHomeScore: 4, predictedAwayScore: 1 }, { homeScore: 2, awayScore: 1 });
  assert.equal(breakdown.oneTeamScoreCorrect, "away");
  assert.equal(breakdown.oneTeamScorePoints, 2);
});

test("match result points are awarded for home wins, away wins and draws", () => {
  assert.equal(calculatePredictionScore({ predictedHomeScore: 2, predictedAwayScore: 0 }, { homeScore: 4, awayScore: 1 }).matchResultPoints, 3);
  assert.equal(calculatePredictionScore({ predictedHomeScore: 0, predictedAwayScore: 2 }, { homeScore: 1, awayScore: 3 }).matchResultPoints, 3);
  assert.equal(getPredictionMatchOutcome(2, 2), "draw");
  assert.equal(calculatePredictionScore({ predictedHomeScore: 1, predictedAwayScore: 1 }, { homeScore: 0, awayScore: 0 }).matchResultPoints, 3);
});

test("goal difference uses a signed home-perspective difference for both home and away wins", () => {
  const awayWin = calculatePredictionScore({ predictedHomeScore: 0, predictedAwayScore: 2 }, { homeScore: 1, awayScore: 3 });
  assert.equal(awayWin.goalDifferenceCorrect, true);
  assert.equal(awayWin.goalDifferencePoints, 2);

  const mirroredWrongDirection = calculatePredictionScore({ predictedHomeScore: 3, predictedAwayScore: 1 }, { homeScore: 1, awayScore: 3 });
  assert.equal(mirroredWrongDirection.goalDifferenceCorrect, false);
  assert.equal(mirroredWrongDirection.goalDifferencePoints, 0);
});

test("FT score is derived from match goal events and not from penalty shootout totals", () => {
  const fixture = match({
    goals: [goal(home, "first_half"), goal(away, "second_half")],
    penaltyShootout: { status: "completed", homeTeamScore: 5, awayTeamScore: 4, kicks: [] },
  });
  assert.deepEqual(selectAuthoritativePredictionScore(fixture), { homeScore: 1, awayScore: 1, source: "match" });
});

test("AET score includes extra-time goal events before ignoring shootout scores", () => {
  const fixture = match({
    stage: "final",
    goals: [
      goal(home, "first_half"),
      goal(away, "second_half"),
      goal(home, "extra_time_first_half"),
      goal(home, "extra_time_second_half"),
    ],
    penaltyShootout: { status: "completed", homeTeamScore: 2, awayTeamScore: 4, kicks: [] },
  });
  assert.deepEqual(selectAuthoritativePredictionScore(fixture), { homeScore: 3, awayScore: 1, source: "match" });
});

test("officially declared abandoned-match result uses the recorded official score", () => {
  const fixture = match({
    status: "completed",
    resolution: {
      decision: "official_result",
      reason: "Committee decision",
      decidedAt: new Date("2026-12-01T12:00:00.000Z"),
      decidedBy: player,
      officialResult: { originalHomeScore: 1, originalAwayScore: 1, homeAdjustment: 0, awayAdjustment: 2, homeScore: 1, awayScore: 3 },
      scheduledAt: null,
    },
    goals: [goal(home, "first_half"), goal(away, "second_half")],
  });
  assert.deepEqual(selectAuthoritativePredictionScore(fixture), { homeScore: 1, awayScore: 3, source: "official_result" });
});

test("a live or unresolved abandoned match never receives final prediction points", () => {
  assert.equal(selectAuthoritativePredictionScore(match({ status: "live", phase: "second_half" })), null);
  assert.equal(selectAuthoritativePredictionScore(match({ status: "abandoned", phase: "second_half" })), null);
  assert.equal(selectAuthoritativePredictionScore(match({
    status: "completed",
    resolution: {
      decision: "official_result",
      reason: "Committee decision",
      decidedAt: new Date(),
      decidedBy: player,
      officialResult: null,
      scheduledAt: null,
    },
  })), null);
});

test("malformed goal events do not create a prediction result", () => {
  const invalid = match({
    goals: [{
      scoringSeasonTeamRef: home,
      scorerPlayerRef: null,
      playerSeasonTeamRef: null,
      goalType: "normal",
    }],
  });
  assert.equal(selectAuthoritativePredictionScore(invalid), null);
});

test("a completed record without its final Full Time phase is not settled", () => {
  assert.equal(selectAuthoritativePredictionScore(match({ phase: "regular_full_time" })), null);
});

test("result and signed goal-difference points are independent of score accuracy", () => {
  const breakdown = calculatePredictionScore(
    { predictedHomeScore: 3, predictedAwayScore: 1 },
    { homeScore: 2, awayScore: 0 },
  );
  assert.equal(breakdown.exactScorePoints, 0);
  assert.equal(breakdown.oneTeamScorePoints, 0);
  assert.equal(breakdown.matchResultPoints, 3);
  assert.equal(breakdown.goalDifferencePoints, 2);
  assert.equal(breakdown.totalPoints, 5);
});

test("live matches expose a provisional 0-0 score before the first goal", () => {
  assert.deepEqual(selectCurrentPredictionScore(match({ status: "live", phase: "first_half" })), {
    homeScore: 0, awayScore: 0, source: "live_match",
  });
});

test("live prediction score follows recorded on-field goals and excludes shootout kicks", () => {
  const fixture = match({
    status: "live",
    phase: "second_half",
    goals: [goal(home, "first_half"), goal(away, "second_half"), goal(home, "second_half")],
    penaltyShootout: { status: "pending", homeTeamScore: 4, awayTeamScore: 3, kicks: [] },
  });
  assert.deepEqual(selectCurrentPredictionScore(fixture), { homeScore: 2, awayScore: 1, source: "live_match" });
});

test("scheduled and abandoned matches do not expose a live prediction score", () => {
  assert.equal(selectCurrentPredictionScore(match({ status: "scheduled", phase: null })), null);
  assert.equal(selectCurrentPredictionScore(match({ status: "abandoned", phase: "second_half" })), null);
});
