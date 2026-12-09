import assert from "node:assert/strict";
import test from "node:test";
import { isResolutionErrorVisible, shouldClearResolutionError } from "./MatchResolutionSection.rules.js";

test("switching away from Reschedule hides and clears its kickoff validation error", () => {
  assert.equal(isResolutionErrorVisible("schedule", "reschedule"), true);
  assert.equal(shouldClearResolutionError("schedule", "reschedule", "official_result"), true);
  assert.equal(isResolutionErrorVisible("schedule", "official_result"), false);
  assert.equal(shouldClearResolutionError("schedule", "reschedule", "void"), true);
});

test("switching between schedule decisions keeps schedule validation relevant", () => {
  assert.equal(shouldClearResolutionError("schedule", "reschedule", "resume"), false);
  assert.equal(isResolutionErrorVisible("schedule", "replay"), true);
});

test("shared reason errors remain relevant when the decision changes", () => {
  assert.equal(shouldClearResolutionError("reason", "reschedule", "official_result"), false);
  assert.equal(isResolutionErrorVisible("reason", "void"), true);
});

test("official-score errors are hidden when another decision is selected", () => {
  assert.equal(shouldClearResolutionError("official_result", "official_result", "reschedule"), true);
  assert.equal(isResolutionErrorVisible("official_result", "reschedule"), false);
});


test("void validation errors are cleared when the committee switches to another option", () => {
  assert.equal(isResolutionErrorVisible("void", "void"), true);
  assert.equal(shouldClearResolutionError("void", "void", "official_result"), true);
  assert.equal(isResolutionErrorVisible("void", "official_result"), false);
});
