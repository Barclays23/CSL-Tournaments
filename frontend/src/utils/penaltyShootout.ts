import type { SeasonMatch } from "@/types/seasonMatch.types";

export type PenaltyShootoutKick = NonNullable<SeasonMatch["penaltyShootout"]>["kicks"][number];

type PenaltyShootoutReopenEligibilityMatch = Pick<
  SeasonMatch,
  | "status"
  | "phase"
  | "stage"
  | "tieBreakingRules"
  | "penaltyShootout"
  | "resolution"
  | "tossDecision"
>;

export function canReopenPenaltyShootout(
  match: PenaltyShootoutReopenEligibilityMatch,
  canManageActiveSeason: boolean,
  shootoutOnFieldScoreIsLevel: boolean,
): boolean {
  return Boolean(
    canManageActiveSeason
    && match.status === "live"
    && (match.phase === "penalty_shootout_completed" || match.phase === "penalty_shootout")
    && match.stage !== "group"
    && match.tieBreakingRules.penaltyShootout.isAllowed
    && match.penaltyShootout?.status === "completed"
    && shootoutOnFieldScoreIsLevel
    && !match.resolution
    && !match.tossDecision,
  );
}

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

/** Returns a winner only when a completed shootout has an unequal score. */
export function getPenaltyShootoutWinnerTeamId(
  shootout: SeasonMatch["penaltyShootout"],
  homeTeamId: string,
  awayTeamId: string,
): string | null {
  if (
    !shootout
    || shootout.status !== "completed"
    || !homeTeamId
    || !awayTeamId
    || homeTeamId === awayTeamId
    || shootout.homeTeamScore === shootout.awayTeamScore
  ) {
    return null;
  }

  return shootout.homeTeamScore > shootout.awayTeamScore
    ? homeTeamId
    : awayTeamId;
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

export const MINIMUM_PENALTY_SHOOTOUT_KICKS_PER_TEAM = 3;

export function getPenaltyShootoutKickProgress(
  kickingTeamIds: readonly string[],
  homeTeamId: string,
  awayTeamId: string,
  shootoutScore?: { homeTeamScore: number; awayTeamScore: number } | null,
): {
  homeKickCount: number;
  awayKickCount: number;
  canComplete: boolean;
  reason: string | null;
} {
  const homeKickCount = kickingTeamIds.filter((teamId) => teamId === homeTeamId).length;
  const awayKickCount = kickingTeamIds.filter((teamId) => teamId === awayTeamId).length;
  const hasMinimumKicks =
    homeKickCount >= MINIMUM_PENALTY_SHOOTOUT_KICKS_PER_TEAM &&
    awayKickCount >= MINIMUM_PENALTY_SHOOTOUT_KICKS_PER_TEAM;
  const tiedScoreHasUnequalAttempts = Boolean(
    shootoutScore &&
    shootoutScore.homeTeamScore === shootoutScore.awayTeamScore &&
    homeKickCount !== awayKickCount,
  );
  const reason = !hasMinimumKicks
    ? "Finish Penalty Shootout is disabled until each team has taken at least 3 kicks."
    : tiedScoreHasUnequalAttempts
      ? `A tied Penalty Shootout can be finished only when both teams have taken the same number of kicks. Home: ${homeKickCount}, Away: ${awayKickCount}.`
      : null;

  return {
    homeKickCount,
    awayKickCount,
    canComplete: reason === null,
    reason,
  };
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

  if (input.editingKickId) {
    const currentIndex = ordered.findIndex((kick) => kick.id === input.editingKickId);
    if (currentIndex < 0) return "The selected penalty kick could not be found. Refresh and try again.";
    if (!Number.isSafeInteger(input.sequence) || input.sequence < 1 || input.sequence > ordered.length) {
      return `Kick number must be between 1 and ${ordered.length}.`;
    }
    const editedKick = ordered[currentIndex];
    if (!editedKick) return "The selected penalty kick could not be found. Refresh and try again.";

    if (input.sequence !== currentIndex + 1 || editedKick.seasonTeamId !== input.teamId) {
      const remaining = ordered.filter((kick) => kick.id !== input.editingKickId);
      const selectedTeamKicks = remaining.filter((kick) => kick.seasonTeamId === input.teamId);
      const otherTeamId = input.teamId === input.homeTeamId ? input.awayTeamId : input.homeTeamId;
      const otherTeamKicks = remaining.filter((kick) => kick.seasonTeamId === otherTeamId);
      const expectedSelectedCount = input.sequence % 2 === 1
        ? Math.ceil(ordered.length / 2)
        : Math.floor(ordered.length / 2);

      if (
        selectedTeamKicks.length + 1 !== expectedSelectedCount ||
        otherTeamKicks.length !== ordered.length - expectedSelectedCount ||
        selectedTeamKicks.length + otherTeamKicks.length + 1 !== ordered.length
      ) {
        return "This kick cannot be moved to that position while keeping every recorded kick in alternating team order. Choose a position that matches the teams' recorded kick counts.";
      }

      selectedTeamKicks.splice(Math.ceil(input.sequence / 2) - 1, 0, {
        ...editedKick,
        seasonTeamId: input.teamId,
      });
      for (let index = 0; index < ordered.length; index += 1) {
        const sequence = index + 1;
        const belongsToSelectedTeam = sequence % 2 === input.sequence % 2;
        const teamKicks = belongsToSelectedTeam ? selectedTeamKicks : otherTeamKicks;
        if (!teamKicks[Math.floor(index / 2)]) {
          return "The recorded penalty kick order cannot be normalized for the selected position.";
        }
      }
      return null;
    }

    const candidate = ordered.map((kick) => kick.id === input.editingKickId
      ? { ...kick, seasonTeamId: input.teamId }
      : kick);
    for (let index = 1; index < candidate.length; index += 1) {
      if (candidate[index]!.seasonTeamId === candidate[index - 1]!.seasonTeamId) {
        return "Penalty kicks must alternate between the home and away teams. This order would create consecutive kicks for the same team.";
      }
    }
    return null;
  }

  const lastSequence = ordered.at(-1)?.sequence ?? 0;
  const candidate = [...ordered, {
    id: "new-kick",
    sequence: lastSequence + 1,
    seasonTeamId: input.teamId,
  }];
  for (let index = 1; index < candidate.length; index += 1) {
    if (candidate[index]!.seasonTeamId === candidate[index - 1]!.seasonTeamId) {
      return "Penalty kicks must alternate between the home and away teams. This order would create consecutive kicks for the same team.";
    }
  }
  return null;
}

export function getShootoutKickDeleteError(input: {
  kicks: readonly ShootoutKickOrderItem[];
  kickId: string;
  homeTeamId: string;
  awayTeamId: string;
  homeTeamName?: string;
  awayTeamName?: string;
}): string | null {
  const ordered = [...input.kicks].sort((a, b) => a.sequence - b.sequence);
  if (!ordered.some((kick) => kick.id === input.kickId)) {
    return "The selected penalty kick could not be found. Refresh and try again.";
  }

  const remaining = ordered.filter((kick) => kick.id !== input.kickId);
  const homeCount = remaining.filter((kick) => kick.seasonTeamId === input.homeTeamId).length;
  const awayCount = remaining.filter((kick) => kick.seasonTeamId === input.awayTeamId).length;
  if (homeCount + awayCount !== remaining.length) {
    return "The recorded kick list contains a team that does not belong to this match. Refresh the match before deleting a kick.";
  }
  if (Math.abs(homeCount - awayCount) <= 1) return null;

  const homeName = input.homeTeamName ?? "the home team";
  const awayName = input.awayTeamName ?? "the away team";
  return `Cannot delete this kick and keep a valid alternating order. After deletion, ${homeName} would have ${homeCount} kick${homeCount === 1 ? "" : "s"} and ${awayName} would have ${awayCount} kick${awayCount === 1 ? "" : "s"}. The counts must be equal or differ by one. Correct a kick's team/number first, or delete a kick from the team with the extra recorded attempt.`;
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
