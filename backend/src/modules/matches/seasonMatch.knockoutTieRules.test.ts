import assert from "node:assert/strict";
import test from "node:test";
import { calculateKnockoutTieAggregate, getFixtureLegFormat, getKnockoutTieDecidingWinner } from "./seasonMatch.knockoutTieRules.js";

const formats = { groupStage: "two_leg" as const, knockoutStages: { quarter_final: "two_leg" as const, semi_final: "single_leg" as const }, thirdPlace: "single_leg" as const };
const leg = (legNumber: 1 | 2, home: string, away: string, goals: string[], status = "completed") => ({
  legNumber, stage: "quarter_final" as const, status, homeSeasonTeamRef: home, awaySeasonTeamRef: away,
  goals: goals.map(scoringSeasonTeamRef => ({ scoringSeasonTeamRef })),
});

test("stage-specific fixture formats are resolved independently with single-leg fallback", () => {
  assert.equal(getFixtureLegFormat("group", formats), "two_leg");
  assert.equal(getFixtureLegFormat("quarter_final", formats), "two_leg");
  assert.equal(getFixtureLegFormat("semi_final", formats), "single_leg");
  assert.equal(getFixtureLegFormat("third_place", formats), "single_leg");
});

test("two-leg aggregate normalizes the reversed second-leg orientation", () => {
  const aggregate = calculateKnockoutTieAggregate([
    leg(1, "A", "B", ["A", "A", "B"]),
    leg(2, "B", "A", ["B", "A"]),
  ]);
  assert.deepEqual(aggregate, { homeTeamRef: "A", awayTeamRef: "B", homeScore: 3, awayScore: 2, completedLegs: 2, isComplete: true, winnerSeasonTeamRef: "A" });
});

test("first-leg completion never resolves a tie winner", () => {
  const aggregate = calculateKnockoutTieAggregate([leg(1, "A", "B", ["A"])]);
  assert.equal(aggregate, null);
});

test("aggregate tie waits for the final deciding procedure", () => {
  const aggregate = calculateKnockoutTieAggregate([leg(1, "A", "B", ["A"]), leg(2, "B", "A", ["B"])]);
  assert.equal(aggregate?.isComplete, true);
  assert.equal(aggregate?.winnerSeasonTeamRef, null);
  assert.equal(getKnockoutTieDecidingWinner(aggregate!, leg(2, "B", "A", ["B"])), null);
  const tossLeg = { ...leg(2, "B", "A", ["B"]), tossDecision: { winnerSeasonTeamRef: "B" } };
  assert.equal(getKnockoutTieDecidingWinner(aggregate!, tossLeg), "B");
});

test("incomplete or invalid leg orientation cannot produce an aggregate winner", () => {
  assert.equal(calculateKnockoutTieAggregate([leg(1, "A", "B", ["A"]), leg(2, "A", "B", ["A"])]), null);
  assert.equal(calculateKnockoutTieAggregate([leg(1, "A", "B", ["A"]), leg(2, "B", "A", ["B"], "scheduled")])?.isComplete, false);
});

test("official result scores, not unadjusted goal counts, drive aggregate scoring", () => {
  const first = { ...leg(1, "A", "B", ["A"]), resolution: { decision: "official_result", officialResult: { homeScore: 1, awayScore: 3 } } };
  const second = leg(2, "B", "A", ["A", "B"]);
  assert.equal(calculateKnockoutTieAggregate([first, second])?.winnerSeasonTeamRef, "B");
});

test("incomplete legacy fixture format objects safely default missing knockout stages", () => {
  const partial = { groupStage: "single_leg", thirdPlace: "single_leg" } as const;
  assert.equal(getFixtureLegFormat("group", partial), "single_leg");
  assert.equal(getFixtureLegFormat("third_place", partial), "single_leg");
  assert.equal(getFixtureLegFormat("semi_final", partial), "single_leg");
});
