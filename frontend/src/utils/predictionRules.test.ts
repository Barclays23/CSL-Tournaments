import assert from "node:assert/strict";
import test from "node:test";
import type { PredictionFixture, PredictionResponse } from "../types/prediction.types.js";
import {
  buildPredictionHistoryRows,
  getPredictionCountdown,
  getRevealedPredictionFixtures,
  isPredictionEditable,
  safeReturnPath,
  selectPredictionMatchDay,
} from "./predictionRules.js";

function fixture(id: string, kickoffAt: string, open = true): PredictionFixture {
  const kickoff = new Date(kickoffAt);
  return {
    _id: id,
    seasonRef: "season",
    matchNumber: Number(id),
    stage: "group",
    kickoffAt: kickoff.toISOString(),
    predictionDeadlineAt: new Date(kickoff.getTime() - 15 * 60 * 1000).toISOString(),
    predictionOpen: open,
    status: "scheduled",
    homeTeam: { _id: "home", name: "Home", logo: null },
    awayTeam: { _id: "away", name: "Away", logo: null },
  };
}

function prediction(matchRef: string): PredictionResponse {
  return {
    _id: `prediction-${matchRef}`,
    userRef: "user",
    seasonRef: "season",
    matchRef,
    match: null,
    predictedHomeScore: 2,
    predictedAwayScore: 1,
    points: 0,
    scoreBreakdown: null,
    scoreSource: null,
    submittedAt: "2026-12-19T10:00:00.000Z",
    updatedAt: "2026-12-19T10:00:00.000Z",
    settledAt: null,
  };
}

test("reveals scheduled fixtures once their prediction deadline closes", () => {
  const now = new Date("2026-12-19T10:20:00.000Z");
  const scheduled = fixture("1", "2026-12-19T10:30:00.000Z");
  const live = {
    ...fixture("2", "2026-12-19T11:00:00.000Z"),
    status: "live" as const,
    actualStartedAt: "2026-12-19T10:00:00.000Z",
  };
  const completed = {
    ...fixture("3", "2026-12-19T12:00:00.000Z"),
    status: "completed" as const,
    actualStartedAt: "2026-12-19T10:05:00.000Z",
  };
  const unopened = fixture("4", "2026-12-19T11:00:00.000Z");
  const postponed = { ...fixture("5", "2026-12-19T08:30:00.000Z"), status: "postponed" as const };
  const liveWithoutActualStart = {
    ...fixture("7", "2026-12-19T11:00:00.000Z"),
    status: "live" as const,
  };
  const startedAndPostponed = {
    ...fixture("6", "2026-12-19T12:30:00.000Z"),
    status: "postponed" as const,
    actualStartedAt: "2026-12-19T10:10:00.000Z",
  };

  const result = getRevealedPredictionFixtures(
    [scheduled, live, completed, unopened, postponed, startedAndPostponed, liveWithoutActualStart],
    now,
  );
  assert.deepEqual(result.map((item) => item._id), ["6", "3", "2", "1", "5"]);
});

test("builds prediction history from every season fixture and leaves unattempted matches unsubmitted", () => {
  const first = fixture("1", "2026-12-19T10:00:00.000Z");
  const second = fixture("2", "2026-12-19T11:00:00.000Z");
  const third = fixture("3", "2026-12-19T12:00:00.000Z");

  const rows = buildPredictionHistoryRows([third, first, second], [prediction("2")]);

  assert.deepEqual(rows.map((row) => row.fixture._id), ["1", "2", "3"]);
  assert.equal(rows[0]?.prediction, null);
  assert.equal(rows[1]?.prediction?.matchRef, "2");
  assert.equal(rows[2]?.prediction, null);
  assert.equal(buildPredictionHistoryRows([first, second, third], []).every((row) => row.prediction === null), true);
});

test("selects all eligible fixtures from today's match day", () => {
  const now = new Date("2026-12-19T11:00:00.000Z");
  const result = selectPredictionMatchDay([
    fixture("1", "2026-12-19T14:30:00.000Z"),
    fixture("2", "2026-12-19T15:00:00.000Z"),
    fixture("3", "2026-12-20T14:30:00.000Z"),
  ], now);
  assert.equal(result?.dateKey, "2026-12-19");
  assert.deepEqual(result?.fixtures.map((item) => item._id), ["1", "2"]);
});

test("skips expired days and selects the next upcoming eligible match day", () => {
  const now = new Date("2026-12-19T15:00:00.000Z");
  const result = selectPredictionMatchDay([
    fixture("1", "2026-12-19T14:30:00.000Z"),
    fixture("2", "2026-12-20T14:30:00.000Z"),
  ], now);
  assert.equal(result?.dateKey, "2026-12-20");
  assert.deepEqual(result?.fixtures.map((item) => item._id), ["2"]);
});

test("returns no match day when every fixture is closed or expired", () => {
  const now = new Date("2026-12-19T15:00:00.000Z");
  assert.equal(selectPredictionMatchDay([fixture("1", "2026-12-19T14:30:00.000Z")], now), null);
  assert.equal(selectPredictionMatchDay([fixture("2", "2026-12-20T14:30:00.000Z", false)], now), null);
});

test("each fixture becomes read-only at its own deadline", () => {
  const now = new Date("2026-12-19T14:50:00.000Z");
  const first = fixture("1", "2026-12-19T15:00:00.000Z");
  const second = fixture("2", "2026-12-19T15:30:00.000Z");
  assert.equal(isPredictionEditable(first, now), false);
  assert.equal(isPredictionEditable(second, now), true);
});

test("countdown clamps at zero and tracks independent deadlines", () => {
  const now = new Date("2026-12-19T14:00:00.000Z");
  assert.deepEqual(getPredictionCountdown("2026-12-19T14:15:00.000Z", now), {
    days: 0, hours: 0, minutes: 15, seconds: 0, expired: false,
  });
  assert.equal(getPredictionCountdown("2026-12-19T13:45:00.000Z", now).expired, true);
});

test("return paths must be local application paths", () => {
  assert.equal(safeReturnPath("/predictions?seasonId=123"), "/predictions?seasonId=123");
  assert.equal(safeReturnPath("https://example.com"), undefined);
  assert.equal(safeReturnPath("//example.com"), undefined);
});
