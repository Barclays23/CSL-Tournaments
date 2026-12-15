import assert from "node:assert/strict";
import test from "node:test";
import { canAttemptTossWithShootoutScoreMismatch } from "./matchTossActionAvailability.js";

const scoreMismatchReason =
  "The on-field score or two-leg aggregate must remain tied before using Toss after a Penalty Shootout.";

function match(overrides: Record<string, unknown> = {}) {
  return {
    stage: "final",
    phase: "penalty_shootout_completed",
    penaltyShootout: { status: "completed" },
    resolutionEligibility: {
      toss: { eligible: false, reason: scoreMismatchReason },
    },
    ...overrides,
  };
}

test("Toss can be opened for a backend-reported post-shootout score mismatch", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match()), true);
});

test("Toss remains unavailable for unrelated backend eligibility failures", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({
    resolutionEligibility: {
      toss: { eligible: false, reason: "Stop the match clock completely before recording a Toss decision." },
    },
  })), false);
});

test("Toss is not exposed for a score mismatch before a shootout has started", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({
    phase: "regular_full_time",
    penaltyShootout: null,
  })), false);
});

test("Toss is not exposed for group matches or matches that already have a winner", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({ stage: "group" })), false);
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({ winnerSeasonTeamRef: "team-home" })), false);
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({ tossDecision: { decision: "toss" } })), false);
});
