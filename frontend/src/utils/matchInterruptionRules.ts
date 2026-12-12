import type { SeasonMatch } from "@/types/seasonMatch.types";

const TIMED_PLAYING_PHASES = new Set<NonNullable<SeasonMatch["phase"]>>([
  "first_half",
  "second_half",
  "extra_time_first_half",
  "extra_time_second_half",
]);

function referenceId(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object" || !("_id" in value)) return null;
  const id = (value as { _id: unknown })._id;
  return id == null ? null : String(id);
}

function matchScore(match: SeasonMatch): { homeScore: number; awayScore: number } {
  const homeId = referenceId(match.homeSeasonTeamRef);
  const awayId = referenceId(match.awaySeasonTeamRef);
  return {
    homeScore: match.goals.filter(goal => referenceId(goal.scoringSeasonTeamRef) === homeId).length,
    awayScore: match.goals.filter(goal => referenceId(goal.scoringSeasonTeamRef) === awayId).length,
  };
}

function hasUnresolvedPause(match: SeasonMatch): boolean {
  const latestClockAction = [...(match.auditHistory ?? [])]
    .reverse()
    .find((entry) => entry.action === "pause_clock" || entry.action === "resume_clock");
  return latestClockAction?.action === "pause_clock";
}

function isGenuinelyPausedInPlay(match: SeasonMatch): boolean {
  return (match.status === "live" || match.status === "postponed")
    && Boolean(match.actualStartedAt)
    && Boolean(match.phase && TIMED_PLAYING_PHASES.has(match.phase))
    && !match.clock.isRunning
    && !match.clock.clockStartedAt
    && hasUnresolvedPause(match);
}

/** Mirrors the backend Toss eligibility rule for raw mock data and older responses. */
function canUseTossAsNextDecision(
  match: SeasonMatch,
  score: { homeScore: number; awayScore: number },
): boolean {
  if (
    match.stage === "group"
    || match.status !== "live"
    || !match.actualStartedAt
    || match.clock.isRunning
    || match.clock.clockStartedAt
    || match.winnerSeasonTeamRef
    || match.tossDecision
    || score.homeScore !== score.awayScore
    || (match.resolution && !["pending", "resume"].includes(match.resolution.decision))
  ) return false;

  const phaseAfterConfiguredStages = match.tieBreakingRules.extraTime.isAllowed
    ? ["extra_time_completed", "penalty_shootout", "penalty_shootout_completed"].includes(match.phase ?? "")
    : ["regular_full_time", "penalty_shootout", "penalty_shootout_completed"].includes(match.phase ?? "");
  if (!phaseAfterConfiguredStages) return false;

  if (match.tieBreakingRules.penaltyShootout.isAllowed) {
    return match.phase === "penalty_shootout_completed"
      && match.penaltyShootout?.status === "completed"
      && match.penaltyShootout.homeTeamScore === match.penaltyShootout.awayTeamScore;
  }

  return match.phase !== "penalty_shootout"
    && match.phase !== "penalty_shootout_completed"
    && match.penaltyShootout?.status !== "completed";
}

function canAbandonDuringBreakOrDecidingPhase(match: SeasonMatch): boolean {
  if (
    (match.status !== "live" && match.status !== "postponed")
    || !match.actualStartedAt
    || match.clock.isRunning
    || match.clock.clockStartedAt
  ) return false;

  const score = matchScore(match);
  const tied = score.homeScore === score.awayScore;
  const tossEligible = match.tossEligible ?? canUseTossAsNextDecision(match, score);

  switch (match.phase) {
    // Half Time is a normal stopped break; the Second Half is still to be played.
    case "half_time":
      return true;
    case "extra_time_half_time":
      return match.stage !== "group" && match.tieBreakingRules.extraTime.isAllowed;
    case "regular_full_time":
      if (!tied || match.stage === "group") return false;
      if (match.tieBreakingRules.extraTime.isAllowed) return true;
      if (match.tieBreakingRules.penaltyShootout.isAllowed) return true;
      return tossEligible;
    case "extra_time_completed":
      if (!tied || match.stage === "group") return false;
      if (match.tieBreakingRules.penaltyShootout.isAllowed) return true;
      return tossEligible;
    case "penalty_shootout":
      return match.stage !== "group"
        && match.tieBreakingRules.penaltyShootout.isAllowed
        && tied
        && match.penaltyShootout?.status !== "completed";
    case "penalty_shootout_completed":
      return tossEligible;
    default:
      return false;
  }
}

export function getMatchInterruptionActions(match: SeasonMatch): {
  canPostpone: boolean;
  canAbandon: boolean;
} {
  return {
    canPostpone: (match.status === "scheduled" && !match.actualStartedAt)
      || (match.status === "live" && isGenuinelyPausedInPlay(match)),
    canAbandon: (match.status === "live" || match.status === "postponed")
      && (isGenuinelyPausedInPlay(match) || canAbandonDuringBreakOrDecidingPhase(match)),
  };
}
