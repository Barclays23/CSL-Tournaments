import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { ICONS, TONES } from "@/components/ui/Tones";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { formatDate } from "@/utils/formatDate";
import { getEventAuditSummary } from "@/utils/matchDetails";
import { readTeam } from "@/components/matches/MatchTeamBadge";
import { refId } from "@/utils/refs";

export function MatchAuditHistory({ match }: { match: SeasonMatch }) {
  const eventEntries = match.eventAuditHistory ?? [];
  const correctionEntries = match.correctionHistory ?? [];
  const tossWithdrawals = match.tossDecisionReopenHistory ?? [];
  const shootoutReopenings = (match.auditHistory ?? []).filter((entry) => entry.action === "shootout_reopened");
  const lifecycleEntries = (match.auditHistory ?? []).filter((entry) =>
    entry.action === "completed_match_reopened"
    || (entry.action === "status_change" && entry.previousValue.status === "live"
      && entry.newValue.status === "completed"),
  );

  const teamName = (teamId: string) => teamId === refId(match.homeSeasonTeamRef)
    ? readTeam(match.homeSeasonTeamRef, "Home").name
    : teamId === refId(match.awaySeasonTeamRef)
      ? readTeam(match.awaySeasonTeamRef, "Away").name
      : "Unknown team";

  return (
    <>
      {eventEntries.length > 0 ? (
        <CollapsibleSection
          title="Match Event Audit History"
          description="Goal, card and penalty-kick changes with the responsible admin, correction reason and recorded event details."
          icon={ICONS.list}
          tone="accent"
          className="mt-3"
          meta={
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES.accent.pill}`}>
              {eventEntries.length} {eventEntries.length === 1 ? "record" : "records"}
            </span>
          }
        >
          <ul className="space-y-3">
            {[...eventEntries].reverse().map((entry, index) => (
              <li
                key={`${entry.eventId}:${entry.timestamp}:${index}`}
                className={`rounded-xl border p-3 text-sm backdrop-blur-md ${TONES.accent.cardOff}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className={TONES.accent.text}>
                    {entry.eventType === "goal" ? "Goal" : entry.eventType === "card" ? "Card" : "Penalty kick"} {entry.operation}
                  </strong>
                  <span className="text-xs text-muted">
                    {formatDate(entry.timestamp)} ·{" "}
                    {new Date(entry.timestamp).toLocaleTimeString("en-IN", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Event ID: {entry.eventId} · Admin: {entry.actor}
                </p>
                {entry.previousValue ? (
                  <p className="mt-2 text-xs text-muted">
                    Previous: {getEventAuditSummary(entry.previousValue)}
                  </p>
                ) : null}
                {entry.newValue ? (
                  <p className="mt-1 text-xs text-fg">
                    New: {getEventAuditSummary(entry.newValue)}
                  </p>
                ) : null}
                {entry.reason ? (
                  <p className="mt-2 text-xs text-muted">Reason: {entry.reason}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </CollapsibleSection>
      ) : null}

      {correctionEntries.length > 0 ? (
        <CollapsibleSection
          title="Match Correction Audit History"
          description="Previous and corrected results, correction reasons and the responsible admin."
          icon={ICONS.shield}
          tone="gold"
          className="mt-3"
          meta={
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES.gold.pill}`}>
              {correctionEntries.length} {correctionEntries.length === 1 ? "record" : "records"}
            </span>
          }
        >
          <ul className="space-y-3">
            {correctionEntries.map((entry, index) => (
              <li
                key={entry.correctedAt + index}
                className={`rounded-xl border p-3 text-sm backdrop-blur-md ${TONES.gold.cardOff}`}
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <strong className={TONES.gold.text}>Correction {index + 1}</strong>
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
                  Original match score: {entry.originalResult.homeScore} -{" "}
                  {entry.originalResult.awayScore} · Corrected match score:{" "}
                  {entry.correctedResult.homeScore} -{" "}
                  {entry.correctedResult.awayScore} · Admin: {entry.correctedBy}
                </p>
                {entry.originalResult.penaltyShootout || entry.correctedResult.penaltyShootout ? (
                  <div className="mt-3 grid gap-2 rounded-lg border border-line/70 bg-surface/40 p-2 text-xs">
                    <strong className={TONES.gold.text}>Penalty Shootout correction</strong>
                    {([
                      ["Original", entry.originalResult.penaltyShootout],
                      ["Corrected", entry.correctedResult.penaltyShootout],
                    ] as const).map(([label, shootout]) => (
                      <div key={label}>
                        <p className="font-semibold text-fg">
                          {label}: {shootout ? `${shootout.homeTeamScore} - ${shootout.awayTeamScore}` : "No shootout"}
                          {shootout ? ` · ${shootout.status} · ${shootout.kicks.length} kicks` : ""}
                        </p>
                        {shootout?.kicks.length ? (
                          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-muted">
                            {shootout.kicks.map((kick) => (
                              <li key={kick._id}>
                                #{kick.sequence} {teamName(refId(kick.seasonTeamRef) ?? "")} — {kick.result}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </CollapsibleSection>
      ) : null}

      {shootoutReopenings.length > 0 ? (
        <CollapsibleSection
          title="Penalty Shootout Reopening History"
          description="Previous completed shootout results, reopening reasons and responsible administrators."
          icon={ICONS.shield}
          tone="gold"
          className="mt-3"
          meta={
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES.gold.pill}`}>
              {shootoutReopenings.length} {shootoutReopenings.length === 1 ? "record" : "records"}
            </span>
          }
        >
          <ul className="space-y-3">
            {[...shootoutReopenings].reverse().map((entry, index) => {
              const previousShootout = entry.previousValue.penaltyShootout;
              const previousWinner = entry.previousValue.winnerSeasonTeamRef;
              return (
                <li key={`${entry.timestamp}:${index}`} className={`rounded-xl border p-3 text-sm backdrop-blur-md ${TONES.gold.cardOff}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className={TONES.gold.text}>Penalty Shootout Reopened</strong>
                    <span className="text-xs text-muted">{formatDate(entry.timestamp)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Previous final penalty score: {previousShootout?.homeTeamScore ?? 0} - {previousShootout?.awayTeamScore ?? 0}
                    {previousWinner ? ` · Previous winner: ${teamName(previousWinner)}` : ""}
                  </p>
                  <p className="mt-2 text-xs text-fg">Reason: {entry.reason ?? "Not recorded"} · Admin: {entry.actor}</p>
                </li>
              );
            })}
          </ul>
        </CollapsibleSection>
      ) : null}

      {lifecycleEntries.length > 0 ? (
        <CollapsibleSection
          title="Match Completion & Reopening History"
          description="Original completion, each completed-match reopening, the restored phase and the administrator's reason."
          icon={ICONS.shield}
          tone="gold"
          className="mt-3"
          meta={
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES.gold.pill}`}>
              {lifecycleEntries.length} {lifecycleEntries.length === 1 ? "record" : "records"}
            </span>
          }
        >
          <ul className="space-y-3">
            {[...lifecycleEntries].reverse().map((entry, index) => {
              const reopened = entry.action === "completed_match_reopened";
              return (
                <li key={`${entry.timestamp}:${index}`} className={`rounded-xl border p-3 text-sm backdrop-blur-md ${TONES.gold.cardOff}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className={TONES.gold.text}>{reopened ? "Completed Match Reopened" : "Match Completed"}</strong>
                    <span className="text-xs text-muted">
                      {formatDate(entry.timestamp)} · {new Date(entry.timestamp).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                    </span>
                  </div>
                  {reopened ? (
                    <p className="mt-1 text-xs text-muted">
                      Restored phase: {entry.newValue.phase?.replaceAll("_", " ") ?? "Unavailable"} · Clock stopped
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs text-fg">Reason: {entry.reason ?? "Not recorded"} · Admin: {entry.actor}</p>
                </li>
              );
            })}
          </ul>
        </CollapsibleSection>
      ) : null}

      {tossWithdrawals.length > 0 ? (
        <CollapsibleSection
          title="Toss Decision Withdrawal History"
          description="Withdrawn Toss winners, the correction reason and the responsible administrator."
          icon={ICONS.shield}
          tone="gold"
          className="mt-3"
          meta={
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES.gold.pill}`}>
              {tossWithdrawals.length} {tossWithdrawals.length === 1 ? "record" : "records"}
            </span>
          }
        >
          <ul className="space-y-3">
            {[...tossWithdrawals].reverse().map((entry, index) => (
              <li
                key={`${entry.withdrawnAt}:${index}`}
                className={`rounded-xl border p-3 text-sm backdrop-blur-md ${TONES.gold.cardOff}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className={TONES.gold.text}>Toss decision withdrawn</strong>
                  <span className="text-xs text-muted">
                    {formatDate(entry.withdrawnAt)} ·{" "}
                    {new Date(entry.withdrawnAt).toLocaleTimeString("en-IN", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Previous Toss winner: {teamName(entry.previousDecision.winnerSeasonTeamRef)} · Admin: {entry.withdrawnBy}
                </p>
                <p className="mt-2 text-xs text-fg">Reason: {entry.reason}</p>
              </li>
            ))}
          </ul>
        </CollapsibleSection>
      ) : null}
    </>
  );
}
