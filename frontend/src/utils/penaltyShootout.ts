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

export interface ShootoutKickOrderItem {
  id: string;
  sequence: number;
  seasonTeamId: string;
}

export function getNextShootoutTeamId(
  kicks: readonly ShootoutKickOrderItem[],
  homeTeamId: string,
  awayTeamId: string,
): string | null {
  const lastKick = [...kicks].sort((a, b) => a.sequence - b.sequence).at(-1);
  if (!lastKick) return null;
  if (lastKick.seasonTeamId === homeTeamId) return awayTeamId;
  if (lastKick.seasonTeamId === awayTeamId) return homeTeamId;
  return null;
}

export function getShootoutKickOrderError(input: {
  kicks: readonly ShootoutKickOrderItem[];
  homeTeamId: string;
  awayTeamId: string;
  teamId: string;
  editingKickId: string | null;
  sequence: number;
}): string | null {
  if (input.teamId !== input.homeTeamId && input.teamId !== input.awayTeamId) {
    return "The kicking team must be one of the two teams participating in this match.";
  }
  const ordered = [...input.kicks].sort((a, b) => a.sequence - b.sequence);
  let candidate: ShootoutKickOrderItem[];

  if (input.editingKickId) {
    const currentIndex = ordered.findIndex((kick) => kick.id === input.editingKickId);
    if (currentIndex < 0) return "The selected penalty kick could not be found. Refresh and try again.";
    if (!Number.isSafeInteger(input.sequence) || input.sequence < 1 || input.sequence > ordered.length) {
      return `Kick number must be between 1 and ${ordered.length}.`;
    }
    candidate = [...ordered];
    const [editedKick] = candidate.splice(currentIndex, 1);
    if (!editedKick) return "The selected penalty kick could not be found. Refresh and try again.";
    candidate.splice(input.sequence - 1, 0, { ...editedKick, seasonTeamId: input.teamId });
    if (input.sequence !== currentIndex + 1) {
      candidate = candidate.map((kick, index) => ({ ...kick, sequence: index + 1 }));
    }
  } else {
    const lastSequence = ordered.at(-1)?.sequence ?? 0;
    candidate = [...ordered, {
      id: "new-kick",
      sequence: lastSequence + 1,
      seasonTeamId: input.teamId,
    }];
  }

  for (let index = 1; index < candidate.length; index += 1) {
    const previous = candidate[index - 1]!;
    const current = candidate[index]!;
    if (current.seasonTeamId === previous.seasonTeamId) {
      return "Penalty kicks must alternate between the home and away teams. This order would create consecutive kicks for the same team.";
    }
  }
  return null;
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
