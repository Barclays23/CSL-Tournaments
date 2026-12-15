import type { SeasonMatch } from "@/types/seasonMatch.types";

export type PenaltyShootoutKick = NonNullable<SeasonMatch["penaltyShootout"]>["kicks"][number];

export function groupPenaltyShootoutKicks(
  kicks: readonly PenaltyShootoutKick[],
  homeSeasonTeamId: string,
  awaySeasonTeamId: string,
): { home: PenaltyShootoutKick[]; away: PenaltyShootoutKick[] } {
  const chronological = [...kicks].sort((a, b) => a.sequence - b.sequence);
  return {
    home: chronological.filter((kick) => kick.seasonTeamRef === homeSeasonTeamId),
    away: chronological.filter((kick) => kick.seasonTeamRef === awaySeasonTeamId),
  };
}

export function getPenaltyShootoutDisplayScore(
  shootout: SeasonMatch["penaltyShootout"],
): { home: number; away: number } {
  return shootout
    ? { home: shootout.homeTeamScore, away: shootout.awayTeamScore }
    : { home: 0, away: 0 };
}
