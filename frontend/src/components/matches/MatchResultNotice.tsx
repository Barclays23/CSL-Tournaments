import type { SeasonMatch } from "@/types/seasonMatch.types";

interface MatchResultNoticeProps {
  match: SeasonMatch;
}

export function MatchResultNotice({ match }: MatchResultNoticeProps) {
  let title = "";
  let reason = "";
  let tone = "border-line bg-glass text-fg";

  if (match.tossDecision) {
    title = "Decided by Toss";
    reason = match.tossDecision.reason;
    tone = "border-gold/35 bg-gold/10 text-gold";
  } else if (match.resolution?.decision === "official_result") {
    title = "Official Result";
    reason = match.resolution.reason;
    tone = "border-gold/35 bg-gold/10 text-gold";
  } else if (match.status === "cancelled" || match.status === "abandoned") {
    if (match.resolution && match.resolution.decision !== "pending") return null;
    const latest = match.resolutionHistory?.at(-1);
    title = match.status === "cancelled" ? "Match Cancelled" : "Match Abandoned";
    reason = match.resolution?.reason ?? latest?.reason ?? "";
    tone = "border-warning/30 bg-warning/10 text-warning";
  } else {
    return null;
  }

  if (!reason.trim()) return null;

  return (
    <aside className={`mt-4 rounded-xl border px-4 py-3 ${tone}`} aria-label="Match result reason">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.14em]">{title}</p>
      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-fg">{reason}</p>
    </aside>
  );
}
