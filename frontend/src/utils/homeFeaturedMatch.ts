import type { SeasonMatch } from "@/types/seasonMatch.types";

function validTimestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Picks the home hero fixture:
 * 1. Any live fixture always wins.
 * 2. Otherwise compare the distance from now to the closest completed match's
 *    actual kickoff and the closest scheduled match's scheduled kickoff.
 * 3. Legacy completed fixtures without actualStartedAt fall back to kickoffAt.
 */
export function selectHomeFeaturedMatch(
  matches: SeasonMatch[],
  now: number = Date.now(),
): SeasonMatch | undefined {
  const liveMatches = matches
    .filter((match) => match.status === "live")
    .sort((a, b) => {
      const aTime = validTimestamp(a.actualStartedAt) ?? validTimestamp(a.kickoffAt) ?? Number.MAX_SAFE_INTEGER;
      const bTime = validTimestamp(b.actualStartedAt) ?? validTimestamp(b.kickoffAt) ?? Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });

  if (liveMatches[0]) return liveMatches[0];

  const candidates = matches.flatMap((match) => {
    if (match.status === "completed") {
      const timestamp = validTimestamp(match.actualStartedAt) ?? validTimestamp(match.kickoffAt);
      return timestamp === null ? [] : [{ match, timestamp, priority: 1 }];
    }
    if (match.status === "scheduled") {
      const timestamp = validTimestamp(match.kickoffAt);
      return timestamp === null ? [] : [{ match, timestamp, priority: 0 }];
    }
    return [];
  });

  candidates.sort((a, b) => {
    const distanceDifference = Math.abs(a.timestamp - now) - Math.abs(b.timestamp - now);
    return distanceDifference || a.priority - b.priority;
  });

  return candidates[0]?.match;
}
