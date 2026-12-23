import type { SeasonMatch, SeasonMatchTeamRef, MatchTimedPeriod, MatchEventAuditValue } from "@/types/seasonMatch.types";
import type { AuctionLot } from "@/types/season.types";
import type { MatchEventKind } from "@/components/matches/MatchEventIcon";
import { refId } from "@/utils/refs";
import { formatMatchEventTime, MATCH_TIMED_PERIODS } from "@/utils/matchTiming";

export const STAGE_LABEL: Record<SeasonMatch["stage"], string> = { group: "Group Stage", round_of_16: "Round of 16", quarter_final: "Quarter-Final", semi_final: "Semi-Final", third_place: "Third-Place Playoff", final: "Final" };
export const STATUS_LABEL: Record<SeasonMatch["status"], string> = { scheduled: "Upcoming", live: "Live", completed: "Finished", postponed: "Postponed", cancelled: "Cancelled", abandoned: "Abandoned" };
export const STATUS_TONE: Record<SeasonMatch["status"], string> = { scheduled: "bg-info/15 text-info", live: "bg-success/15 text-success", completed: "bg-fg/10 text-muted", postponed: "bg-warning/15 text-warning", cancelled: "bg-danger/15 text-danger", abandoned: "bg-danger/15 text-danger" };

export interface MatchEvent { id: string; kind: MatchEventKind; teamId: string; playerName: string; period: MatchTimedPeriod | null; minute: number | null; addedMinutes: number; auditReason?: string | null; goalId?: string; cardId?: string; onFieldPenaltyEventId?: string; }

export function teamDetails(ref: SeasonMatchTeamRef) {
  if (typeof ref === "string") return { id: ref, teamId: null as string | null, name: "Team", logo: null };
  return { id: ref._id, teamId: ref.team?._id ?? null, name: ref.displayName, logo: ref.logoSnapshot ?? ref.team?.logo ?? null };
}
export type MatchTeamDetails = ReturnType<typeof teamDetails>;
export function lotTeamId(lot: AuctionLot): string { return typeof lot.seasonTeamRef === "string" ? lot.seasonTeamRef : (lot.seasonTeamRef?._id ?? ""); }
export function lotPlayer(lot: AuctionLot) { return typeof lot.playerRef === "string" ? null : lot.playerRef; }

export function buildEvents(
  goals: SeasonMatch["goals"],
  cards: NonNullable<SeasonMatch["cards"]> = [],
  eventAuditHistory: NonNullable<SeasonMatch["eventAuditHistory"]> = [],
  onFieldPenaltyEvents: NonNullable<SeasonMatch["onFieldPenaltyEvents"]> = [],
): MatchEvent[] {
  const auditReasons = new Map<string, string | null>();
  for (const entry of eventAuditHistory) {
    if (entry.operation !== "deleted") auditReasons.set(entry.eventId, entry.reason);
  }
  const goalEvents: MatchEvent[] = goals.map((goal) => {
    const scorer = goal.scorerPlayerRef && typeof goal.scorerPlayerRef !== "string" ? goal.scorerPlayerRef.name : null;
    return { id: `goal-${goal._id}`, kind: goal.goalType === "own_goal" ? "own_goal" : goal.isPenalty ? "penalty_goal" : "goal", teamId: refId(goal.scoringSeasonTeamRef) ?? "", playerName: scorer ?? (goal.goalType === "own_goal" ? "Player" : "To Be Confirmed"), period: goal.period ?? null, minute: goal.minute ?? null, addedMinutes: goal.addedMinutes ?? 0, auditReason: auditReasons.get(goal._id) ?? null, goalId: goal._id };
  });
  const cardEvents: MatchEvent[] = cards.map((card) => ({ id: `card-${card._id}`, kind: card.cardType, teamId: refId(card.seasonTeamRef) ?? "", playerName: typeof card.playerRef === "string" ? "Player" : card.playerRef.name, period: card.period ?? null, minute: card.minute ?? null, addedMinutes: card.addedMinutes ?? 0, auditReason: auditReasons.get(card._id) ?? null, cardId: card._id }));
  const penaltyEvents: MatchEvent[] = onFieldPenaltyEvents.map((event) => ({
    id: `on-field-penalty-${event._id}`,
    kind: event.result === "saved" ? "penalty_saved" : "penalty_missed",
    teamId: refId(event.seasonTeamRef) ?? "",
    playerName: typeof event.playerRef === "string" ? "Player" : event.playerRef.name,
    period: event.period ?? null,
    minute: event.minute ?? null,
    addedMinutes: event.addedMinutes ?? 0,
    auditReason: auditReasons.get(event._id) ?? null,
    onFieldPenaltyEventId: event._id,
  }));
  const periodOrder = (period: MatchTimedPeriod | null) => period ? MATCH_TIMED_PERIODS.indexOf(period) : 99;
  // Match chronology comes from the stored period/minute, never createdAt.
  return [...goalEvents, ...cardEvents, ...penaltyEvents].sort((a, b) => periodOrder(a.period) - periodOrder(b.period) || (a.minute ?? Number.MAX_SAFE_INTEGER) - (b.minute ?? Number.MAX_SAFE_INTEGER) || a.addedMinutes - b.addedMinutes || a.id.localeCompare(b.id));
}
export function getEventAuditSummary(value: MatchEventAuditValue | null): string {
  if (!value) return "No event";
  if (value.eventType === "shootout_kick") return `Penalty kick · ${value.result.replaceAll("_", " ")} · Kick ${value.sequence} · Team ${value.seasonTeamRef}`;
  const time = formatMatchEventTime(value.period, value.minute, value.addedMinutes);
  if (value.eventType === "goal") return `${value.isPenalty ? "Penalty Goal" : "Goal"} · ${value.goalType === "own_goal" ? "Own Goal" : "Normal"} · ${time} · Team ${value.scoringSeasonTeamRef}`;
  if (value.eventType === "on_field_penalty") return `Penalty ${value.result} · ${time} · Team ${value.seasonTeamRef}`;
  return `Card · ${value.cardType.replaceAll("_", " ")} · ${time} · Team ${value.seasonTeamRef}`;
}
