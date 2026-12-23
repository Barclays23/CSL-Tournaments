import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { ICONS, TONES, ToneHeader, ToneIcon, fieldClass } from "@/components/ui/Tones";
import type { GoalPlayerOption, GoalTeamOption } from "@/components/matches/GoalManagementDrawer";
import { GoalNetIcon } from "@/components/matches/PenaltyShootoutSection";
import { KICK_META } from "@/utils/penaltyShootoutMeta";
import type { MatchTimedPeriod, SeasonMatch } from "@/types/seasonMatch.types";
import { formatMatchClock, formatMatchEventTime, getPeriodLabel, isEventTimeAheadOfClock } from "@/utils/matchTiming";

export type OnFieldPenaltyOutcome = "scored" | "saved" | "missed";

const OUTCOMES: Array<{
  value: OnFieldPenaltyOutcome;
  title: string;
  description: string;
  tone: "success" | "danger";
}> = [
  { value: "scored", title: "Scored", description: "Converted · counts as a regular goal", tone: "success" },
  { value: "saved", title: "Saved", description: "Stopped by the goalkeeper · no goal", tone: "danger" },
  { value: "missed", title: "Missed", description: "Missed the target · no goal", tone: "danger" },
];

const T_TEAM = TONES.primary;
const T_PLAYER = TONES.info;
const T_TIME = TONES.gold;
const T_REASON = TONES.primary;

export function PenaltyManagementDrawer({
  open,
  onClose,
  editing,
  home,
  away,
  teamId,
  onTeamChange,
  playerId,
  onPlayerChange,
  players,
  outcome,
  onOutcomeChange,
  period,
  periodOptions,
  onPeriodChange,
  minute,
  onMinuteChange,
  addedMinutes,
  onAddedMinutesChange,
  reason,
  onReasonChange,
  match,
  stoppageTimeAllowed,
  saving,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  editing: boolean;
  home: GoalTeamOption;
  away: GoalTeamOption;
  teamId: string;
  onTeamChange: (id: string) => void;
  playerId: string;
  onPlayerChange: (id: string) => void;
  players: GoalPlayerOption[];
  outcome: OnFieldPenaltyOutcome;
  onOutcomeChange: (value: OnFieldPenaltyOutcome) => void;
  period: MatchTimedPeriod | null;
  periodOptions: MatchTimedPeriod[];
  onPeriodChange: (value: MatchTimedPeriod | null) => void;
  minute: number;
  onMinuteChange: (value: number) => void;
  addedMinutes: number;
  onAddedMinutesChange: (value: number) => void;
  reason: string;
  onReasonChange: (value: string) => void;
  match: SeasonMatch;
  stoppageTimeAllowed: boolean;
  saving: boolean;
  error?: string | null;
  onSubmit: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!open || !match.clock.isRunning) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open, match.clock.isRunning]);

  const timeIsAhead = isEventTimeAheadOfClock(match, period, minute, addedMinutes, now);
  const clockPosition = formatMatchClock(match, now);
  const selectedTeam = teamId === away.id ? away : home;
  const requiresAuditReason = editing || match.status === "abandoned";
  const canSave = !saving
    && Boolean(teamId && playerId && period)
    && minute > 0
    && !timeIsAhead
    && (!requiresAuditReason || reason.trim().length >= 3);

  return (
    <Drawer
      open={open}
      title={editing ? "Edit Penalty" : "Record a Penalty"}
      description="Manage a regular on-field penalty. Penalty-shootout kicks are recorded separately."
      onClose={onClose}
    >
      <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); if (canSave) onSubmit(); }}>
        <section className="rounded-2xl border border-line bg-glass/70 p-3 shadow-sm backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between gap-2">
            <ToneHeader tone="success" icon={<ToneIcon d={ICONS.flag} />} title="Penalty outcome" />
            <span className="rounded-full border border-line bg-surface/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Choose one</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {OUTCOMES.map((item) => {
              const selected = outcome === item.value;
              const meta = KICK_META[item.value];
              const Icon = meta.Icon;
              const toneClass = item.tone === "success"
                ? selected ? "border-success/60 bg-success/10 ring-2 ring-success/15 text-success" : "border-success/20 bg-success/5 hover:border-success/45"
                : selected ? "border-danger/60 bg-danger/10 ring-2 ring-danger/15 text-danger" : "border-danger/20 bg-danger/5 hover:border-danger/45";
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onOutcomeChange(item.value)}
                  className={`group flex min-w-0 flex-col items-center rounded-xl border p-2 text-center transition duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] ${toneClass}`}
                >
                  <span className={`mb-2 flex h-10 w-10 items-center justify-center rounded-xl border border-current/15 bg-surface/70 ${selected ? "shadow-sm" : ""}`}>
                    {item.value === "scored"
                      ? <GoalNetIcon result="scored" className="h-6 w-9" />
                      : <Icon className={`h-5 w-5 ${item.value === "saved" ? "rotate-6" : ""}`} aria-hidden="true" />}
                  </span>
                  <span className="text-xs font-bold @sm:text-sm">{item.title}</span>
                  <span className="mt-1 hidden text-[10px] leading-tight text-muted @sm:block">{item.description}</span>
                  {selected ? <span className="mt-1.5 rounded-full bg-current/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide">Selected</span> : null}
                </button>
              );
            })}
          </div>
          <p className="mt-3 rounded-xl border border-line/70 bg-surface/60 px-3 py-2 text-[11px] leading-relaxed text-muted">
            {outcome === "scored"
              ? "A scored penalty is saved as a normal goal with a penalty marker. It updates the match score, standings, player statistics and predictions through the existing goal workflow."
              : "A saved or missed penalty is stored as a separate match incident. It appears in the timeline but does not affect the score or goal statistics."}
          </p>
        </section>

        <section className={`rounded-2xl border p-3 backdrop-blur-xl ${T_TEAM.section}`}>
          <ToneHeader tone="primary" icon={<ToneIcon d={ICONS.users} />} title="Taking team" className="mb-3" />
          <div className="grid grid-cols-2 gap-2">
            {[home, away].map((team) => {
              const selected = teamId === team.id;
              return (
                <button
                  key={team.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onTeamChange(team.id)}
                  className={`flex min-w-0 items-center gap-2 rounded-xl border p-2.5 text-left transition ${selected ? `${T_TEAM.cardOn} ring-1 ring-accent/30` : T_TEAM.cardOff}`}
                >
                  <Avatar name={team.name} asset={team.logo} className="h-9 w-9 shrink-0 rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[9px] font-semibold uppercase tracking-wide text-muted">{team.id === home.id ? "Home" : "Away"}</span>
                    <span className="block truncate text-xs font-bold text-fg @sm:text-sm">{team.name}</span>
                  </span>
                  {selected ? <span className="text-sm font-bold text-success">✓</span> : null}
                </button>
              );
            })}
          </div>
        </section>

        <section className={`rounded-2xl border p-3 backdrop-blur-xl ${T_PLAYER.section}`}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <ToneHeader tone="info" icon={<ToneIcon d={ICONS.users} />} title="Penalty taker" />
            <span className={`max-w-[48%] truncate rounded-full border px-2.5 py-1 text-[10px] font-semibold ${T_PLAYER.pill}`}>{selectedTeam.name}</span>
          </div>
          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {players.length ? players.map((player) => {
              const selected = playerId === player.id;
              return (
                <button
                  key={player.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onPlayerChange(player.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition ${selected ? `${T_PLAYER.cardOn} ring-1 ring-info/20` : T_PLAYER.cardOff}`}
                >
                  <Avatar name={player.name} asset={player.profilePic} className="h-10 w-10 shrink-0" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">{player.name}</span>
                  <span className={`rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${T_PLAYER.chipOn}`}>#{player.jerseyNo ?? "—"}</span>
                  {selected ? <span className={T_PLAYER.text}>✓</span> : null}
                </button>
              );
            }) : <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">No eligible players found for {selectedTeam.name}.</p>}
          </div>
          <p className="mt-2 text-[11px] text-muted">Only active players registered to the selected SeasonTeam are available.</p>
        </section>

        <section className={`rounded-2xl border p-3 backdrop-blur-xl ${T_TIME.section} ${T_TIME.labels}`}>
          <div className="flex items-center justify-between gap-2">
            <ToneHeader tone="gold" icon={<ToneIcon d={ICONS.clock} />} title="Match timing" />
            <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${T_TIME.pill}`}>Clock · {clockPosition}</span>
          </div>
          <label className="mt-3 block text-sm">Match period
            <select className={fieldClass("gold", "mt-1 w-full")} required value={period ?? ""} onChange={(event) => onPeriodChange((event.target.value || null) as MatchTimedPeriod | null)}>
              <option value="">Select match period</option>
              {periodOptions.map((value) => <option key={value} value={value}>{getPeriodLabel(value)}</option>)}
            </select>
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="block text-sm">Match minute
              <input className={fieldClass("gold", "mt-1 w-full")} type="number" min={1} step={1} required value={minute} onChange={(event) => onMinuteChange(Number(event.target.value))} />
            </label>
            <label className="block text-sm">Added minutes
              <input className={fieldClass("gold", "mt-1 w-full disabled:opacity-50")} type="number" min={0} step={1} value={addedMinutes} disabled={!period || !stoppageTimeAllowed} onChange={(event) => onAddedMinutesChange(Number(event.target.value))} />
            </label>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">Use the cumulative match minute. Added time is available at the period boundary, following the existing match timing rules.</p>
          <p className={`mt-2 rounded-lg border px-3 py-2 text-sm font-semibold ${T_TIME.note}`}>Event notation · {period ? formatMatchEventTime(period, minute, addedMinutes) : "Not selected"}</p>
          {period && timeIsAhead ? <p className="mt-2 text-xs text-danger" role="alert">This event time is later than the current or stored Match clock position, or belongs to an unavailable period.</p> : null}
        </section>

        {requiresAuditReason ? (
          <section className={`rounded-2xl border p-3 backdrop-blur-xl ${T_REASON.section} ${T_REASON.labels}`}>
            <label className="grid gap-1 text-sm">{editing ? "Correction reason" : "Reason for recording this penalty now"}
              <input className={fieldClass("primary")} maxLength={200} minLength={3} required value={reason} onChange={(event) => onReasonChange(event.target.value)} placeholder="Explain why this incident is being added or changed" />
            </label>
            <p className="mt-1 text-[11px] text-muted">This reason is stored in the match event audit history.</p>
          </section>
        ) : null}

        {error ? <p className="rounded-xl border border-danger/30 bg-danger/5 px-3 py-2 text-xs text-danger" role="alert">{error}</p> : null}
        <div className="flex gap-2 border-t border-line pt-4">
          <Button type="button" variant="surface" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button type="submit" className="flex-1" disabled={!canSave}>{saving ? "Saving…" : editing ? "Update Penalty" : "Save Penalty"}</Button>
        </div>
      </form>
    </Drawer>
  );
}
