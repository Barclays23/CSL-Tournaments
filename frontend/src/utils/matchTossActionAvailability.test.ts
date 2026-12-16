import assert from "node:assert/strict";
import test from "node:test";
import { canAttemptTossWithShootoutScoreMismatch } from "./matchTossActionAvailability.js";

const scoreMismatchReason =
  "The on-field score is 2-1, not level. Correct the on-field goal events before using Toss after a Penalty Shootout.";

type TestMatch = {
  stage: string;
  status: string;
  tieRef?: unknown;
  legNumber?: 1 | 2;
  phase: string | null;
  actualStartedAt: unknown;
  penaltyShootout: { status?: string } | null;
  winnerSeasonTeamRef?: unknown;
  tossDecision?: unknown;
  resolution?: { decision: string } | null;
  resolutionEligibility?: {
    toss: { eligible: boolean; reason: string | null };
  };
};

function match(overrides: Partial<TestMatch> = {}): TestMatch {
  return {
    stage: "final",
    status: "live",
    tieRef: null,
    legNumber: 1,
    phase: "penalty_shootout_completed",
    actualStartedAt: "2026-12-15T08:00:00.000Z",
    penaltyShootout: { status: "completed" },
    resolution: null,
    resolutionEligibility: {
      toss: { eligible: false, reason: scoreMismatchReason },
    },
    ...overrides,
  };
}

test("Toss can be opened for a completed shootout when score mismatch is the backend blocker", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match()), true);
});

test("Toss can be opened for an unequal two-leg aggregate only in the deciding leg", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({
    tieRef: "two-leg-tie",
    legNumber: 2,
    resolutionEligibility: {
      toss: {
        eligible: false,
        reason: "The two-leg aggregate is 2-1, not level. Correct the on-field goal events before using Toss after a Penalty Shootout.",
      },
    },
  })), true);
});

test("Toss remains unavailable for unrelated backend eligibility failures", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({
    resolutionEligibility: {
      toss: { eligible: false, reason: "Stop the match clock completely before recording a Toss decision." },
    },
  })), false);
});

test("Toss is not exposed before the shootout is completed", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({
    phase: "penalty_shootout",
    penaltyShootout: { status: "pending" },
  })), false);
});

test("Toss is not exposed for scheduled, already-finalized or first-leg tie states", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({
    tieRef: "two-leg-tie",
    legNumber: 1,
  })), false);
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({
    status: "scheduled",
    actualStartedAt: null,
  })), false);
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({
    resolution: { decision: "official_result" },
  })), false);
});

test("a pending interrupted knockout match can still open the committee Toss flow", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({
    status: "abandoned",
    actualStartedAt: null,
    resolution: { decision: "pending" },
  })), true);
});

test("Toss is not exposed for group matches or matches that already have a winner", () => {
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({ stage: "group" })), false);
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({ winnerSeasonTeamRef: "team-home" })), false);
  assert.equal(canAttemptTossWithShootoutScoreMismatch(match({ tossDecision: { decision: "toss" } })), false);
});
