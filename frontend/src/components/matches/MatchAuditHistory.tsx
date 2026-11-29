import { GlassCard } from "@/components/ui/GlassCard";
import { ICONS, TONES, ToneHeader, ToneIcon } from "@/components/ui/Tones";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { formatDate } from "@/utils/formatDate";
import { getEventAuditSummary } from "@/utils/matchDetails";

export function MatchAuditHistory({ match }: { match: SeasonMatch }) {
  const tEventAudit = TONES.accent, tCorrAudit = TONES.gold;
  return (
    <>
    {/* ============== AUDIT HISTORIES ======================= */}

      {/* Goal & Card Audit History */}
      {match.eventAuditHistory?.length ? (
        <GlassCard className={`mt-3 border p-4 ${tEventAudit.glass}`}>
          <ToneHeader
            as="h2"
            tone="accent"
            icon={<ToneIcon d={ICONS.list} />}
            title="Goal And Card Audit History"
            description="Event timestamps below are record/audit times. The match-event position is shown separately using the stored period, minute and added time."
          />
          <ul className="mt-3 space-y-3">
            {[...match.eventAuditHistory].reverse().map((entry, index) => (
              <li key={`${entry.eventId}:${entry.timestamp}:${index}`} className={`rounded-xl border p-3 text-sm backdrop-blur-md ${tEventAudit.cardOff}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className={tEventAudit.text}>{entry.eventType === "goal" ? "Goal" : "Card"} {entry.operation}</strong>
                  <span className="text-xs text-muted">{formatDate(entry.timestamp)} · {new Date(entry.timestamp).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
                </div>
                <p className="mt-1 text-xs text-muted">Event ID: {entry.eventId} · Admin: {entry.actor}</p>
                {entry.previousValue ? <p className="mt-2 text-xs text-muted">Previous: {getEventAuditSummary(entry.previousValue)}</p> : null}
                {entry.newValue ? <p className="mt-1 text-xs text-fg">New: {getEventAuditSummary(entry.newValue)}</p> : null}
                {entry.reason ? <p className="mt-2 text-xs text-muted">Reason: {entry.reason}</p> : null}
              </li>
            ))}
          </ul>
        </GlassCard>
      ) : null}

      {/* Match Correction Audit History */}
      {match.correctionHistory?.length ? (
        <GlassCard className={`mt-3 border p-4 ${tCorrAudit.glass}`}>
          <ToneHeader
            as="h2"
            tone="gold"
            icon={<ToneIcon d={ICONS.shield} />}
            title="Correction audit history"
          />
          <ul className="mt-3 space-y-3">
            {match.correctionHistory.map((entry, index) => (
              <li
                key={entry.correctedAt + index}
                className={`rounded-xl border p-3 text-sm backdrop-blur-md ${tCorrAudit.cardOff}`}
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <strong className={tCorrAudit.text}>Correction {index + 1}</strong>
                  <span className="text-muted">
                    {formatDate(entry.correctedAt)} ·{" "}
                    {new Date(entry.correctedAt).toLocaleTimeString("en-IN", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="mt-1 text-muted">{entry.reason}</p>
                <p className="mt-2 text-xs text-muted">
                  Original: {entry.originalResult.homeScore} -{" "}
                  {entry.originalResult.awayScore} · Corrected:{" "}
                  {entry.correctedResult.homeScore} -{" "}
                  {entry.correctedResult.awayScore} · Admin: {entry.correctedBy}
                </p>
              </li>
            ))}
          </ul>
        </GlassCard>
      ) : null}


  
    </>
  );
}
