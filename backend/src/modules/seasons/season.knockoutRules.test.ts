import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_KNOCKOUT_STAGES, getKnockoutFormatIssues } from "./season.knockoutRules.js";

test("supported formats are valid", () => {
  for (const stages of [["semi_final", "final"], ["quarter_final", "semi_final", "final"], ["round_of_16", "quarter_final", "semi_final", "final"], ["final"]]) {
    assert.deepEqual(getKnockoutFormatIssues(stages, false), []);
  }
  assert.deepEqual(DEFAULT_KNOCKOUT_STAGES, ["round_of_16", "quarter_final", "semi_final", "final"]);
});

test("invalid stage combinations, duplicates and ordering are rejected", () => {
  for (const stages of [[], ["group", "final"], ["third_place", "final"], ["semi_final", "semi_final", "final"], ["semi_final", "quarter_final", "final"], ["final", "semi_final"]]) {
    assert.ok(getKnockoutFormatIssues(stages, false).length > 0);
  }
});

test("third place requires semi-final", () => {
  assert.ok(getKnockoutFormatIssues(["final"], true).length > 0);
  assert.deepEqual(getKnockoutFormatIssues(["semi_final", "final"], true), []);
});
