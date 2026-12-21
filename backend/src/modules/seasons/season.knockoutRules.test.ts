import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_KNOCKOUT_STAGES, getKnockoutFormatIssues } from "./season.knockoutRules.js";
import { getSeasonFixtureFormats } from "./season.types.js";

test("supported formats are valid", () => {
  for (const stages of [["semi_final", "final"], ["quarter_final", "semi_final", "final"], ["round_of_16", "quarter_final", "semi_final", "final"], ["final"], ["semi_final", "quarter_final"], ["final", "semi_final"]]) {
    assert.deepEqual(getKnockoutFormatIssues(stages, false), []);
  }
  assert.deepEqual(DEFAULT_KNOCKOUT_STAGES, ["round_of_16", "quarter_final", "semi_final", "final"]);
});

test("invalid unsupported stages and duplicates are rejected while configured stage order remains flexible", () => {
  for (const stages of [[], ["group", "final"], ["third_place", "final"], ["semi_final", "semi_final", "final"]]) {
    assert.ok(getKnockoutFormatIssues(stages, false).length > 0);
  }
});

test("third place requires semi-final", () => {
  assert.ok(getKnockoutFormatIssues(["final"], true).length > 0);
  assert.deepEqual(getKnockoutFormatIssues(["semi_final", "final"], true), []);
});

test("legacy seasons map the old Home/Away flag to group-stage format only", () => {
  assert.deepEqual(getSeasonFixtureFormats(undefined, true), {
    groupStage: "two_leg",
    knockoutStages: {},
    thirdPlace: "single_leg",
  });
  assert.deepEqual(getSeasonFixtureFormats(undefined, false), {
    groupStage: "single_leg",
    knockoutStages: {},
    thirdPlace: "single_leg",
  });
});

test("partially populated fixture formats receive nested defaults and preserve explicit leg choices", () => {
  assert.deepEqual(getSeasonFixtureFormats({
    groupStage: "single_leg",
    thirdPlace: "two_leg",
    knockoutStages: { semi_final: "two_leg" },
  }), {
    groupStage: "single_leg",
    knockoutStages: { semi_final: "two_leg" },
    thirdPlace: "two_leg",
  });

  assert.deepEqual(getSeasonFixtureFormats({
    groupStage: "single_leg",
    thirdPlace: "single_leg",
  }), {
    groupStage: "single_leg",
    knockoutStages: {},
    thirdPlace: "single_leg",
  });
});
