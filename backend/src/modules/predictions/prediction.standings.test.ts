import assert from "node:assert/strict";
import test from "node:test";
import { applyPredictionCompetitionRanks } from "./prediction.standings.js";
import type { PredictionStandingAggregate } from "./prediction.types.js";
import { Types } from "mongoose";

function row(name: string, totalPoints: number): PredictionStandingAggregate {
  return {
    userId: new Types.ObjectId(),
    name,
    profilePic: null,
    exactScorePoints: 0,
    oneTeamScorePoints: 0,
    matchResultPoints: 0,
    goalDifferencePoints: 0,
    totalPoints,
    livePoints: 0,
    liveMatches: 0,
    predictionsSubmitted: 1,
  };
}

test("equal total points share a competition rank and the next rank is skipped", () => {
  const ranked = applyPredictionCompetitionRanks([row("A", 20), row("B", 20), row("C", 14), row("D", 10)]);
  assert.deepEqual(ranked.map((item) => item.rank), [1, 1, 3, 4]);
});

test("empty standings remain empty", () => {
  assert.deepEqual(applyPredictionCompetitionRanks([]), []);
});
