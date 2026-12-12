import type { SeasonMatchStage } from "./seasonMatch.types.js";

export interface PairFixtureRecord { _id?: unknown; roundNumber: number; legNumber?: 1 | 2; homeSeasonTeamRef: unknown; awaySeasonTeamRef: unknown; }

export interface KnockoutStageFixtureRecord {
  _id?: unknown;
  tieRef?: unknown;
  stage: SeasonMatchStage;
  homeSeasonTeamRef: unknown;
  awaySeasonTeamRef: unknown;
}

/** A participant may play once per knockout stage. Third-place is intentionally separate from semi_final. */
export function getKnockoutStageTeamAssignmentConflict(
  fixtures: readonly KnockoutStageFixtureRecord[],
  stage: SeasonMatchStage,
  homeId: string,
  awayId: string,
  excludeId?: string,
  tieRef?: string | null,
): string | null {
  if (stage === "group") return null;
  for (const fixture of fixtures) {
    if (fixture.stage !== stage) continue;
    if (tieRef && String(fixture.tieRef ?? "") === tieRef) continue;
    if (excludeId !== undefined && String(fixture._id ?? "") === excludeId) continue;
    for (const participant of [fixture.homeSeasonTeamRef, fixture.awaySeasonTeamRef]) {
      const participantId = String(participant);
      if (participantId === homeId || participantId === awayId) return participantId;
    }
  }
  return null;
}
export type PairFixtureError = "DUPLICATE_PAIR_IN_ROUND" | "DUPLICATE_TEAM_PAIR" | "PAIR_FIXTURE_LIMIT" | "DUPLICATE_HOME_AWAY_ORIENTATION" | "DUPLICATE_LEG" | "LEG_ORDER_INVALID" | "LEG_ORIENTATION_INVALID";
export function isPositiveRoundNumber(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}
export function getPairFixtureError(
  fixtures: PairFixtureRecord[],
  roundNumber: number,
  homeId: string,
  awayId: string,
  twoLegs: boolean,
  excludeId?: string,
  legNumber: 1 | 2 = 1,
): PairFixtureError | null {
  const existing = fixtures.filter(match => String(match._id ?? "") !== (excludeId ?? ""));
  if (!isPositiveRoundNumber(roundNumber)) return "LEG_ORDER_INVALID";
  if (existing.some(match => match.roundNumber === roundNumber)) return "DUPLICATE_PAIR_IN_ROUND";
  if (!twoLegs) return existing.length ? "DUPLICATE_TEAM_PAIR" : null;
  if (existing.length >= 2) return "PAIR_FIXTURE_LIMIT";
  if (existing.some(match => (match.legNumber ?? 1) === legNumber)) return "DUPLICATE_LEG";
  if (legNumber === 1) return existing.length ? "LEG_ORDER_INVALID" : null;
  if (existing.length !== 1 || (existing[0].legNumber ?? 1) !== 1) return "LEG_ORDER_INVALID";
  if (String(existing[0].homeSeasonTeamRef) !== awayId || String(existing[0].awaySeasonTeamRef) !== homeId) return "LEG_ORIENTATION_INVALID";
  return null;
}

export interface LiveFixtureRecord {
  _id?: unknown;
  homeSeasonTeamRef: unknown;
  awaySeasonTeamRef: unknown;
}

export function getLiveMatchConflictingTeamIds(
  fixtures: LiveFixtureRecord[],
  homeId: string,
  awayId: string,
  excludeId?: string,
): string[] {
  const requestedTeamIds = new Set([homeId, awayId]);
  const conflicts = new Set<string>();

  for (const fixture of fixtures) {
    if (String(fixture._id ?? "") === (excludeId ?? "")) continue;

    for (const teamRef of [fixture.homeSeasonTeamRef, fixture.awaySeasonTeamRef]) {
      const teamId = String(teamRef);
      if (requestedTeamIds.has(teamId)) conflicts.add(teamId);
    }
  }

  return [...conflicts];
}


export interface FixtureStageTieBreakingDefaults {
  extraTime: { isAllowedByDefault: boolean; defaultDurationMinutes: number };
  penaltyShootout: { isAllowedByDefault: boolean };
}

export function resolveFixtureTieBreakingRulesForStage(
  previousStage: import("./seasonMatch.types.js").SeasonMatchStage,
  nextStage: import("./seasonMatch.types.js").SeasonMatchStage,
  current: import("./seasonMatch.types.js").MatchTieBreakingRules,
  defaults: FixtureStageTieBreakingDefaults,
): import("./seasonMatch.types.js").MatchTieBreakingRules {
  if (nextStage === "group") {
    return {
      extraTime: { isAllowed: false, durationMinutes: current.extraTime.durationMinutes },
      penaltyShootout: { isAllowed: false },
    };
  }
  if (previousStage === "group") {
    return {
      extraTime: {
        isAllowed: defaults.extraTime.isAllowedByDefault,
        durationMinutes: defaults.extraTime.defaultDurationMinutes,
      },
      penaltyShootout: { isAllowed: defaults.penaltyShootout.isAllowedByDefault },
    };
  }
  return {
    extraTime: { ...current.extraTime },
    penaltyShootout: { ...current.penaltyShootout },
  };
}


export function isActiveFixtureVenue(venue: { status?: string | null } | null | undefined): boolean {
  return venue?.status === "active";
}
