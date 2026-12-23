export interface MockGroupReadinessInput {
  groupStageEnabled?: boolean;
  groups: Array<{ _id: string; groupName: string }>;
  participatingTeams: Array<{ groupRef: string | null }>;
}

export function getMockFixtureGroupReadinessBlockers(input: MockGroupReadinessInput): string[] {
  if (input.groupStageEnabled === false) return [];
  const blockers: string[] = [];
  if (input.groups.length === 0) blockers.push("Create at least one group before creating fixtures");

  const groupIds = new Set(input.groups.map((group) => group._id));
  const counts = new Map(input.groups.map((group) => [group._id, 0]));
  let unassigned = 0;
  for (const team of input.participatingTeams) {
    if (!team.groupRef || !groupIds.has(team.groupRef)) unassigned += 1;
    else counts.set(team.groupRef, (counts.get(team.groupRef) ?? 0) + 1);
  }
  if (unassigned > 0) blockers.push(`${unassigned} participating team(s) are not assigned to a valid group`);

  const emptyGroups = input.groups.filter((group) => (counts.get(group._id) ?? 0) === 0).map((group) => group.groupName);
  if (emptyGroups.length) blockers.push(`Remove empty groups or assign participating teams before creating fixtures: ${emptyGroups.join(", ")}`);

  const undersizedGroups = input.groups.filter((group) => {
    const count = counts.get(group._id) ?? 0;
    return count > 0 && count < 2;
  }).map((group) => group.groupName);
  if (undersizedGroups.length) blockers.push(`Every group must contain at least two participating teams: ${undersizedGroups.join(", ")}`);
  return blockers;
}

export interface MockMatchIncidentSnapshot {
  goals?: unknown[];
  cards?: unknown[];
  onFieldPenaltyEvents?: unknown[];
  penaltyShootout?: { kicks?: unknown[] } | null;
  correctionHistory?: unknown[];
}

export function hasMockMatchIncidents(match: MockMatchIncidentSnapshot): boolean {
  return (match.goals?.length ?? 0) > 0
    || (match.cards?.length ?? 0) > 0
    || (match.onFieldPenaltyEvents?.length ?? 0) > 0
    || (match.penaltyShootout?.kicks?.length ?? 0) > 0
    || (match.correctionHistory?.length ?? 0) > 0;
}


export type MockFixtureStage = "group" | "round_of_16" | "quarter_final" | "semi_final" | "third_place" | "final";
export type MockFixtureLegFormat = "single_leg" | "two_leg";
export function getMockFixtureLegFormat(
  season: { homeAndAwayFixtures?: boolean; fixtureFormats?: import("@/types/season.types").SeasonFixtureFormats },
  stage: MockFixtureStage,
): MockFixtureLegFormat {
  if (stage === "group") return season.fixtureFormats?.groupStage ?? (season.homeAndAwayFixtures ? "two_leg" : "single_leg");
  if (stage === "third_place") return season.fixtureFormats?.thirdPlace ?? "single_leg";
  return season.fixtureFormats?.knockoutStages?.[stage] ?? "single_leg";
}

export interface MockFixtureStageDefaults {
  extraTime: { isAllowedByDefault: boolean; defaultDurationMinutes: number };
  penaltyShootout: { isAllowedByDefault: boolean };
}
export interface MockFixtureTieBreakingRules {
  extraTime: { isAllowed: boolean; durationMinutes: number };
  penaltyShootout: { isAllowed: boolean };
}
export function resolveMockFixtureTieBreakingRulesForStage(
  previousStage: "group" | "round_of_16" | "quarter_final" | "semi_final" | "third_place" | "final",
  nextStage: "group" | "round_of_16" | "quarter_final" | "semi_final" | "third_place" | "final",
  current: MockFixtureTieBreakingRules,
  defaults: MockFixtureStageDefaults,
): MockFixtureTieBreakingRules {
  if (nextStage === "group") {
    return { extraTime: { isAllowed: false, durationMinutes: current.extraTime.durationMinutes }, penaltyShootout: { isAllowed: false } };
  }
  if (previousStage === "group") {
    return {
      extraTime: { isAllowed: defaults.extraTime.isAllowedByDefault, durationMinutes: defaults.extraTime.defaultDurationMinutes },
      penaltyShootout: { isAllowed: defaults.penaltyShootout.isAllowedByDefault },
    };
  }
  return { extraTime: { ...current.extraTime }, penaltyShootout: { ...current.penaltyShootout } };
}


export function isMockActiveFixtureVenue(status: string | null | undefined): boolean {
  return status === "active";
}


export type MockKickoffSeasonDateError = "invalid" | "before_season" | "after_season";

export interface MockKickoffSeasonDateWindow {
  startDate?: string | null;
  endDate?: string | null;
  timeZone?: string;
}

export function getMockKickoffSeasonDateError(
  kickoffAt: Date,
  window: MockKickoffSeasonDateWindow,
): MockKickoffSeasonDateError | null {
  if (!Number.isFinite(kickoffAt.getTime())) return "invalid";
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: window.timeZone ?? "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(kickoffAt);
  const start = window.startDate?.slice(0, 10) ?? null;
  const end = window.endDate?.slice(0, 10) ?? null;
  if (start && day < start) return "before_season";
  if (end && day > end) return "after_season";
  return null;
}

export interface MockKnockoutStageFixture {
  _id?: string;
  tieRef?: string | null;
  stage: "group" | "round_of_16" | "quarter_final" | "semi_final" | "third_place" | "final";
  homeSeasonTeamRef: string;
  awaySeasonTeamRef: string;
}

export function getMockKnockoutStageTeamAssignmentConflict(
  fixtures: readonly MockKnockoutStageFixture[],
  stage: MockKnockoutStageFixture["stage"],
  homeId: string,
  awayId: string,
  excludeId?: string,
  tieRef?: string | null,
): string | null {
  if (stage === "group") return null;
  for (const fixture of fixtures) {
    if (fixture.stage !== stage || (excludeId !== undefined && fixture._id === excludeId) || (tieRef && fixture.tieRef === tieRef)) continue;
    for (const participantId of [fixture.homeSeasonTeamRef, fixture.awaySeasonTeamRef]) {
      if (participantId === homeId || participantId === awayId) return participantId;
    }
  }
  return null;
}
