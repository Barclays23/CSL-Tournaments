import type { SeasonTieBreaker } from "./season.types.js";
export type SeasonLifecycleState = "draft" | "upcoming" | "active" | "completed" | "archived";

export function normalizeSeasonTieBreakers(tieBreakers: readonly SeasonTieBreaker[] | null | undefined, groupStageEnabled = true): SeasonTieBreaker[] {
  const defaults: SeasonTieBreaker[] = groupStageEnabled
    ? ["points", "goalDifference", "goalsScored", "fairPlayScore"]
    : ["points", "goalDifference", "goalsScored"];
  const source = tieBreakers ?? defaults;
  const selected = new Set<SeasonTieBreaker>();

  for (const tieBreaker of source) {
    if (tieBreaker === "teamNameAsc" || (!groupStageEnabled && tieBreaker === "fairPlayScore")) continue;
    selected.add(tieBreaker);
  }

  return [...selected, "teamNameAsc"];
}
export interface SeasonDateWindow {
  startDate: Date | null;
  endDate: Date | null;
  timeZone: string;
}

export function normalizeSeasonName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
}

export function isAllowedSeasonTransition(current: SeasonLifecycleState, next: SeasonLifecycleState): boolean {
  return (current === "draft" && next === "upcoming")
    || (current === "upcoming" && (next === "draft" || next === "active"))
    || (current === "active" && (next === "draft" || next === "upcoming" || next === "completed"))
    || (current === "completed" && next === "archived");
}

export function seasonCalendarDate(value: Date, timeZone: string): string {
  if (Number.isNaN(value.getTime())) throw new RangeError("A valid date is required");
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
}

export function isKickoffWithinSeasonDateWindow(kickoffAt: Date, window: SeasonDateWindow): boolean {
  const day = seasonCalendarDate(kickoffAt, window.timeZone);
  const start = window.startDate ? window.startDate.toISOString().slice(0, 10) : null;
  const end = window.endDate ? window.endDate.toISOString().slice(0, 10) : null;
  return (!start || day >= start) && (!end || day <= end);
}


export const ELIGIBLE_SEASON_TEAM_STATUSES = ["registered", "active"] as const;

export function isEligibleSeasonTeamStatus(
  status: "registered" | "active" | "withdrawn" | "eliminated" | "completed",
): boolean {
  return ELIGIBLE_SEASON_TEAM_STATUSES.includes(status as (typeof ELIGIBLE_SEASON_TEAM_STATUSES)[number]);
}

export function isSeasonReadOnly(status: SeasonLifecycleState): boolean {
  return status === "completed" || status === "archived";
}

export function isSeasonIdentityEditable(status: SeasonLifecycleState, hasDependencies: boolean): boolean {
  return status === "draft" && !hasDependencies;
}


export function isWinnerOfMatch(
  homeSeasonTeamRef: string,
  awaySeasonTeamRef: string,
  winnerSeasonTeamRef: string | null,
): boolean {
  return winnerSeasonTeamRef !== null
    && (winnerSeasonTeamRef === homeSeasonTeamRef || winnerSeasonTeamRef === awaySeasonTeamRef);
}
