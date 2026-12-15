type TossEligibilitySnapshot = {
  eligible: boolean;
  reason: string | null;
};

type TossAttemptMatch = {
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
    toss?: TossEligibilitySnapshot;
  } | null;
};

/**
 * Allows the administrator to open and submit the Toss flow only when:
 * - a configured Penalty Shootout is completed;
 * - the fixture is otherwise in a state where Toss can be considered; and
 * - the backend's current blocker is the on-field/aggregate score mismatch.
 *
 * The API remains authoritative and rejects the decision until the score is fixed.
 */
export function canAttemptTossWithShootoutScoreMismatch(
  match: TossAttemptMatch,
): boolean {
  const hasCompletedShootout = match.phase === "penalty_shootout_completed"
    && match.penaltyShootout?.status === "completed";
  const isEligibleLiveState = match.status === "live"
    && Boolean(match.actualStartedAt)
    && (!match.resolution || ["pending", "resume"].includes(match.resolution.decision));
  const isPendingCommitteeResolution = (match.status === "cancelled" || match.status === "abandoned")
    && (!match.resolution || match.resolution.decision === "pending");
  const tossEligibility = match.resolutionEligibility?.toss;

  return match.stage !== "group"
    && hasCompletedShootout
    && (!match.tieRef || match.legNumber === 2)
    && (isEligibleLiveState || isPendingCommitteeResolution)
    && !match.winnerSeasonTeamRef
    && !match.tossDecision
    && tossEligibility?.eligible === false
    && /the (?:on-field score|two-leg aggregate) is \d+-\d+, not level\. correct the on-field goal events before using toss after a penalty shootout/i.test(
      tossEligibility.reason ?? "",
    );
}
