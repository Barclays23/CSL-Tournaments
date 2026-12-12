import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { getScoreboardScore } from "./seasonMatch.scoreboardRules.js";

const home = new Types.ObjectId("507f1f77bcf86cd799439011");
const away = new Types.ObjectId("507f1f77bcf86cd799439012");
function fixture() {
  const goal = (scoringSeasonTeamRef: Types.ObjectId) => ({
    _id: new Types.ObjectId(),
    scoringSeasonTeamRef,
    scorerPlayerRef: null,
    playerSeasonTeamRef: null,
    goalType: "normal" as const,
    createdAt: new Date(),
  });
  return {
    homeSeasonTeamRef: home, awaySeasonTeamRef: away,
    goals: [goal(home), goal(home), goal(away)],
    resolution: null,
  };
}
test("scoreboard score counts only goals credited to the participating teams", () => {
  assert.deepEqual(getScoreboardScore(fixture()), { homeScore: 2, awayScore: 1 });
});
test("scoreboard score uses the declared Official Result instead of on-field events", () => {
  const match = { ...fixture(), resolution: { decision: "official_result" as const, reason: "Committee ruling", decidedAt: new Date(), decidedBy: new Types.ObjectId(), officialResult: { homeScore: 0, awayScore: 3 }, scheduledAt: null } };
  assert.deepEqual(getScoreboardScore(match), { homeScore: 0, awayScore: 3 });
});
test("void matches show no scoreboard points or goals", () => {
  const match = { ...fixture(), resolution: { decision: "void" as const, reason: "Void", decidedAt: new Date(), decidedBy: new Types.ObjectId(), officialResult: null, scheduledAt: null } };
  assert.deepEqual(getScoreboardScore(match), { homeScore: 0, awayScore: 0 });
});
