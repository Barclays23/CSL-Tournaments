import type { SeasonMatch } from "@/types/seasonMatch.types";

const TIMED_PLAYING_PHASES = new Set<NonNullable<SeasonMatch["phase"]>>([
  "first_half",
  "second_half",
  "extra_time_first_half",
  "extra_time_second_half",
]);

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

export function getMatchInterruptionActions(match: SeasonMatch): {
  canPostpone: boolean;
  canAbandon: boolean;
} {
  return {
    canPostpone: (match.status === "scheduled" && !match.actualStartedAt)
      || (match.status === "live" && isGenuinelyPausedInPlay(match)),
    canAbandon: (match.status === "live" || match.status === "postponed")
      && isGenuinelyPausedInPlay(match),
  };
}
