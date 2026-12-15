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

export interface ShootoutFormPlayer {
  id: string;
  seasonTeamId: string;
}

export function getShootoutKickFormError(
  input: { teamId: string; playerId: string; editing: boolean; reason: string },
  players: readonly ShootoutFormPlayer[],
): string | null {
  if (!input.teamId || !input.playerId || !players.some((player) => player.id === input.playerId && player.seasonTeamId === input.teamId)) {
    return "Choose an active player belonging to the selected kicking team.";
  }
  if (input.editing && input.reason.trim().length < 3) {
    return "Enter a correction reason of at least 3 characters.";
  }
  return null;
}
