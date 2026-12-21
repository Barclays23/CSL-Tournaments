import assert from "node:assert/strict";
import test from "node:test";
import { arePredictionResultsAvailable, getPredictionDeadline, getPredictionDeadlineState, isPredictionDeadlineOpen } from "./prediction.deadline.js";

test("prediction deadline is exactly 15 minutes before the scheduled kickoff", () => {
  const kickoff = new Date("2026-12-21T14:30:00.000Z");
  assert.equal(getPredictionDeadline(kickoff).toISOString(), "2026-12-21T14:15:00.000Z");
});

test("submissions are accepted before the deadline but rejected at and after it", () => {
  const kickoff = new Date("2026-12-21T14:30:00.000Z");
  const deadline = getPredictionDeadline(kickoff);
  assert.equal(isPredictionDeadlineOpen(kickoff, new Date(deadline.getTime() - 1)), true);
  assert.equal(isPredictionDeadlineOpen(kickoff, deadline), false);
  assert.equal(isPredictionDeadlineOpen(kickoff, new Date(deadline.getTime() + 1)), false);
});

test("results become public at actual kickoff even when the scheduled kickoff is still ahead", () => {
  const scheduledKickoff = new Date("2026-12-21T14:30:00.000Z");
  const actualStartedAt = new Date("2026-12-21T13:45:00.000Z");
  const now = new Date("2026-12-21T14:00:00.000Z");

  assert.equal(isPredictionDeadlineOpen(scheduledKickoff, now), true);
  assert.equal(arePredictionResultsAvailable(scheduledKickoff, null, now), false);
  assert.equal(arePredictionResultsAvailable(scheduledKickoff, actualStartedAt, now), true);
});

test("results remain private before the scheduled deadline when the match has not started", () => {
  const scheduledKickoff = new Date("2026-12-21T14:30:00.000Z");
  assert.equal(
    arePredictionResultsAvailable(scheduledKickoff, null, new Date("2026-12-21T14:14:59.999Z")),
    false,
  );
  assert.equal(
    arePredictionResultsAvailable(scheduledKickoff, null, new Date("2026-12-21T14:15:00.000Z")),
    true,
  );
});

test("a fixture reschedule automatically recalculates its deadline from the new kickoff", () => {
  const originalKickoff = new Date("2026-12-21T14:30:00.000Z");
  const changedKickoff = new Date("2026-12-21T15:30:00.000Z");
  assert.equal(getPredictionDeadline(originalKickoff).toISOString(), "2026-12-21T14:15:00.000Z");
  assert.equal(getPredictionDeadline(changedKickoff).toISOString(), "2026-12-21T15:15:00.000Z");
  const now = new Date("2026-12-21T15:00:00.000Z");
  assert.equal(getPredictionDeadlineState(changedKickoff, now).isOpen, true);
});
