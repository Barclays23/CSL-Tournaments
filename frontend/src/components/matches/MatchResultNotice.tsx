import type { SeasonMatch } from "@/types/seasonMatch.types";
import { formatMatchClock, getMatchPauseDetails } from "../../utils/matchTiming.js";

function referenceId(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object" || !("_id" in value)) return null;
  const id = (value as { _id: unknown })._id;
  return id == null ? null : String(id);
}

function teamName(value: unknown): string {
  if (!value || typeof value !== "object") return "Selected participating team";
  const team = value as { displayName?: string; team?: { name?: string } | string | null };
  return team.displayName
    ?? (team.team && typeof team.team === "object" ? team.team.name : undefined)
    ?? "Selected participating team";
}

function formattedDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : null;
}

function getOnFieldScore(match: SeasonMatch): { home: number; away: number } {
  const homeId = referenceId(match.homeSeasonTeamRef);
  const awayId = referenceId(match.awaySeasonTeamRef);
  return {
    home: match.goals.filter((goal) => referenceId(goal.scoringSeasonTeamRef) === homeId).length,
    away: match.goals.filter((goal) => referenceId(goal.scoringSeasonTeamRef) === awayId).length,
  };
}

export interface MatchResultNoticeData {
  title: string;
  message: string;
  reason: string | null;
  kind: "toss" | "official" | "interruption" | "void" | "schedule" | "paused";
  winner?: string;
}

// eslint-disable-next-line react-refresh/only-export-components -- exported pure mapper is also consumed by unit tests.
export function getMatchResultNoticeData(match: SeasonMatch): MatchResultNoticeData | null {
  const home = teamName(match.homeSeasonTeamRef);
  const away = teamName(match.awaySeasonTeamRef);

  if (match.status === "completed" && match.tossDecision) {
    const winnerId = referenceId(match.tossDecision.winnerSeasonTeamRef);
    const winnerRef = [match.homeSeasonTeamRef, match.awaySeasonTeamRef]
      .find((team) => referenceId(team) === winnerId);
    const winner = teamName(winnerRef);
    return {
      title: "Decided by Toss",
      message: `${winner} was awarded the match by Toss.`,
      reason: match.tossDecision.reason?.trim() || null,
      kind: "toss",
      winner,
    };
  }

  if (match.status === "completed" && match.resolution?.decision === "official_result" && match.resolution.officialResult) {
    const { homeScore, awayScore } = match.resolution.officialResult;
    const outcome = homeScore === awayScore
      ? `The match was declared a draw (${homeScore}–${awayScore}).`
      : homeScore > awayScore
        ? `${home} was declared the winner (${homeScore}–${awayScore}).`
        : `${away} was declared the winner (${homeScore}–${awayScore}).`;
    return {
      title: "Official Result Declared",
      message: outcome,
      reason: match.resolution.reason?.trim() || null,
      kind: "official",
      winner: homeScore === awayScore ? undefined : homeScore > awayScore ? home : away,
    };
  }

  if ((match.status === "cancelled" || match.status === "abandoned") && match.resolution?.decision === "void") {
    return {
      title: "Match Voided",
      message: "This fixture has been voided and does not count towards standings or points.",
      reason: match.resolution.reason?.trim() || null,
      kind: "void",
    };
  }

  const pause = !match.clock.isRunning && !match.clock.clockStartedAt
    ? getMatchPauseDetails(match)
    : null;
  if (pause) {
    return {
      title: "Match Paused",
      message: `Play is paused during the match at ${formatMatchClock(match)}.`,
      reason: pause.reason,
      kind: "paused",
    };
  }

  if (match.resolution?.decision === "reschedule" && match.status === "scheduled") {
    const when = formattedDate(match.resolution.scheduledAt) ?? formattedDate(match.kickoffAt);
    return {
      title: "Match Rescheduled",
      message: when ? `The fixture has been rescheduled for ${when}.` : "The fixture has been rescheduled. The new kickoff time has not been recorded.",
      reason: match.resolution.reason?.trim() || null,
      kind: "schedule",
    };
  }

  if (match.resolution?.decision === "resume") {
    if (match.status === "abandoned") {
      const when = formattedDate(match.resolution.scheduledAt);
      return {
        title: "Continuation Approved",
        message: when
          ? `The abandoned match is approved to resume from its saved score, events and match time on ${when}.`
          : "The abandoned match is approved to resume immediately from its saved score, events and match time.",
        reason: match.resolution.reason?.trim() || null,
        kind: "schedule",
      };
    }
    if (match.status === "live") {
      const score = getOnFieldScore(match);
      return {
        title: "Match Resumed",
        message: `Play has resumed from the saved match state. Current score: ${home} ${score.home}–${score.away} ${away}.`,
        reason: match.resolution.reason?.trim() || null,
        kind: "schedule",
      };
    }
  }

  if (match.resolution?.decision === "replay") {
    const when = formattedDate(match.resolution.scheduledAt);
    if (match.status === "scheduled") {
      return {
        title: "Replay Ready",
        message: when
          ? `The previous attempt has been archived. The replay is scheduled for ${when} and starts at 0–0.`
          : "The previous attempt has been archived. The replay is ready to start at 0–0.",
        reason: match.resolution.reason?.trim() || null,
        kind: "schedule",
      };
    }
    if (match.status === "live") {
      return {
        title: "Replay Started",
        message: "The previous attempt has been archived and the replay has started from a fresh 0–0 score.",
        reason: match.resolution.reason?.trim() || null,
        kind: "schedule",
      };
    }
  }

  if (match.status === "cancelled" || match.status === "abandoned") {
    if (match.resolution && match.resolution.decision !== "pending") return null;
    const latest = match.resolutionHistory?.at(-1);
    return {
      title: match.status === "cancelled" ? "Match Cancelled" : "Match Abandoned",
      message: match.status === "cancelled"
        ? "This fixture has been cancelled and is awaiting a committee resolution."
        : "This match was abandoned and is awaiting a committee resolution.",
      reason: (match.resolution?.reason ?? latest?.reason ?? "").trim() || null,
      kind: "interruption",
    };
  }

  return null;
}

export function MatchResultNotice({ match }: { match: SeasonMatch }) {
  const notice = getMatchResultNoticeData(match);
  if (!notice) return null;
  const tone = notice.kind === "interruption" || notice.kind === "void"
    ? "border-warning/30 bg-warning/10 text-warning"
    : notice.kind === "paused"
      ? "border-info/30 bg-info/10 text-info"
      : "border-gold/35 bg-gold/10 text-gold";

  return (
    <aside className={`mt-4 rounded-xl border px-4 py-3 text-center ${tone}`} aria-label="Match status notice">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.14em]">{notice.title}</p>
      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-fg">{notice.message}</p>
      {notice.reason ? (
        <p className="mt-2 border-t border-current/15 pt-2 text-left text-xs leading-relaxed text-muted">
          <span className="font-semibold text-fg">Recorded reason:</span> {notice.reason}
        </p>
      ) : null}
    </aside>
  );
}
