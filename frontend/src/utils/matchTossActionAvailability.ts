type TossEligibilitySnapshot = {
  eligible: boolean;
  reason: string | null;
};

type TossAttemptMatch = {
  stage: string;
  phase: string | null;
  penaltyShootout: unknown;
  winnerSeasonTeamRef?: unknown;
  tossDecision?: unknown;
  resolutionEligibility?: {
    toss?: TossEligibilitySnapshot;
  } | null;
};

/**
 * Allows the administrator to open and submit the Toss flow only when the
 * backend's current blocker is the post-shootout on-field/aggregate score rule.
 * The API remains authoritative and will reject the decision until corrected.
 */
export function canAttemptTossWithShootoutScoreMismatch(
  match: TossAttemptMatch,
): boolean {
  const hasStartedShootout = Boolean(match.penaltyShootout)
    || match.phase === "penalty_shootout"
    || match.phase === "penalty_shootout_completed";
  const tossEligibility = match.resolutionEligibility?.toss;

  return match.stage !== "group"
    && hasStartedShootout
    && !match.winnerSeasonTeamRef
    && !match.tossDecision
    && tossEligibility?.eligible === false
    && /the on-field score or two-leg aggregate must remain tied before using toss after a penalty shootout/i.test(
      tossEligibility.reason ?? "",
    );
}
