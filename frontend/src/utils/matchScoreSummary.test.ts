import assert from "node:assert/strict";
import test from "node:test";
import { getMatchSupplementaryScoreRows } from "./matchScoreSummary.js";

const baseMatch = {
  tieRef: null,
  legNumber: 1 as const,
  aggregateScore: null,
  phase: "first_half" as const,
  penaltyShootout: null,
};

test("does not show supplementary scores before a two-leg aggregate or shootout exists", () => {
  assert.deepEqual(getMatchSupplementaryScoreRows(baseMatch, 0, 0), []);
});

test("shows a live first-leg aggregate using the current on-field score", () => {
  const rows = getMatchSupplementaryScoreRows({
    ...baseMatch,
    tieRef: "tie-1",
  }, 2, 1);

  assert.deepEqual(rows, [{
    kind: "aggregate",
    label: "Agg",
    homeScore: 2,
    awayScore: 1,
  }]);
});

test("orients second-leg aggregate to the current fixture home and away teams", () => {
  const rows = getMatchSupplementaryScoreRows({
    ...baseMatch,
    tieRef: "tie-1",
    legNumber: 2,
    aggregateScore: { homeScore: 4, awayScore: 3 },
  }, 1, 2);

  assert.deepEqual(rows, [{
    kind: "aggregate",
    label: "Agg",
    homeScore: 3,
    awayScore: 4,
  }]);
});

test("shows Pen score after a shootout starts and preserves it after Match completion", () => {
  const rows = getMatchSupplementaryScoreRows({
    ...baseMatch,
    phase: "full_time",
    penaltyShootout: {
      status: "completed",
      homeTeamScore: 3,
      awayTeamScore: 2,
      kicks: [],
    },
  }, 1, 1);

  assert.deepEqual(rows, [{
    kind: "penalty",
    label: "Pen",
    homeScore: 3,
    awayScore: 2,
  }]);
});

test("shows 0-0 when the Penalty Shootout phase has started but no kicks are recorded yet", () => {
  const rows = getMatchSupplementaryScoreRows({
    ...baseMatch,
    phase: "penalty_shootout",
  }, 1, 1);

  assert.deepEqual(rows, [{
    kind: "penalty",
    label: "Pen",
    homeScore: 0,
    awayScore: 0,
  }]);
});

test("shows aggregate first and penalty score second for two-legged matches", () => {
  const rows = getMatchSupplementaryScoreRows({
    ...baseMatch,
    tieRef: "tie-1",
    legNumber: 2,
    aggregateScore: { homeScore: 4, awayScore: 3 },
    phase: "penalty_shootout_completed",
    penaltyShootout: {
      status: "completed",
      homeTeamScore: 2,
      awayTeamScore: 1,
      kicks: [],
    },
  }, 1, 1);

  assert.deepEqual(rows, [
    { kind: "aggregate", label: "Agg", homeScore: 3, awayScore: 4 },
    { kind: "penalty", label: "Pen", homeScore: 2, awayScore: 1 },
  ]);
});
