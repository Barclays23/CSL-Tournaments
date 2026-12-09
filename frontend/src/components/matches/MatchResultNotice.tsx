import type { SeasonMatch } from "@/types/seasonMatch.types";
import { readTeam } from "@/components/matches/MatchTeamBadge";
import { refId } from "@/utils/refs";

export interface MatchResultNoticeData {
  title: string;
  reason: string;
  kind: "toss" | "official" | "interruption";
  finalScore?: string;
  winner?: string;
}

export function getMatchResultNoticeData(match: SeasonMatch): MatchResultNoticeData | null {
  if (match.tossDecision) {
    const winnerId = refId(match.tossDecision.winnerSeasonTeamRef);
    const winnerRef = [match.homeSeasonTeamRef, match.awaySeasonTeamRef].find((team) => refId(team) === winnerId);
    const winner = winnerRef
      ? readTeam(winnerRef, "Selected team").name
      : "Selected participating team";
    return { title: "Decided by Toss", reason: match.tossDecision.reason, kind: "toss", winner };
  }
  if (match.resolution?.decision === "official_result") {
    const score = match.resolution.officialResult;
    return { title: "Official Result · Committee Decision", reason: match.resolution.reason, kind: "official", ...(score ? { finalScore: `${score.homeScore} – ${score.awayScore}` } : {}) };
  }
  if (match.status !== "cancelled" && match.status !== "abandoned") return null;
  if (match.resolution && match.resolution.decision !== "pending") return null;
  const latest = match.resolutionHistory?.at(-1);
  const reason = match.resolution?.reason ?? latest?.reason ?? "";
  if (!reason.trim()) return null;
  return {
    title: match.status === "cancelled" ? "Match Cancelled" : "Match Abandoned",
    reason,
    kind: "interruption",
  };
}

export function MatchResultNotice({ match }: { match: SeasonMatch }) {
  const notice = getMatchResultNoticeData(match);
  if (!notice) return null;
  const tone = notice.kind === "interruption"
    ? "border-warning/30 bg-warning/10 text-warning"
    : "border-gold/35 bg-gold/10 text-gold";

  return (
    <aside className={`mt-4 rounded-xl border px-4 py-3 ${tone}`} aria-label="Match result reason">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.14em]">{notice.title}</p>
      {notice.winner ? <p className="mt-1 text-sm font-semibold text-fg">Winner: {notice.winner}</p> : null}
      {notice.finalScore ? <p className="mt-1 font-display text-2xl font-bold tabular-nums text-fg" aria-label="Official score">{notice.finalScore}</p> : null}
      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-fg">{notice.reason}</p>
    </aside>
  );
}
