import { useEffect, useState } from "react";
import { CheckCircle2, Clock3, LockKeyhole, Save } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PredictionTeam } from "@/components/predictions/PredictionUi";
import type { PredictionFixture, PredictionResponse } from "@/types/prediction.types";
import { formatPredictionDateTime, getPredictionCountdown, isPredictionEditable } from "@/utils/predictionRules";

export interface PredictionDraft {
  home: string;
  away: string;
}

export function PredictionMatchCard({
  fixture,
  prediction,
  draft,
  authenticated,
  saving,
  savedMessage,
  errorMessage,
  onDraftChange,
  onSave,
  onRequireAuth,
}: {
  fixture: PredictionFixture;
  prediction: PredictionResponse | null;
  draft: PredictionDraft;
  authenticated: boolean;
  saving: boolean;
  savedMessage?: string;
  errorMessage?: string;
  onDraftChange: (value: PredictionDraft) => void;
  onSave: () => void;
  onRequireAuth: () => void;
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const editable = isPredictionEditable(fixture, now);
  const countdown = getPredictionCountdown(fixture.predictionDeadlineAt, now);
  const valuesValid = draft.home.trim() !== "" && draft.away.trim() !== ""
    && Number.isInteger(Number(draft.home)) && Number.isInteger(Number(draft.away))
    && Number(draft.home) >= 0 && Number(draft.home) <= 99
    && Number(draft.away) >= 0 && Number(draft.away) <= 99;
  const locked = !editable;
  const timeText = countdown.expired
    ? "Prediction window closed"
    : countdown.days > 0
      ? `${countdown.days}d ${countdown.hours}h ${countdown.minutes}m`
      : `${String(countdown.hours).padStart(2, "0")}:${String(countdown.minutes).padStart(2, "0")}:${String(countdown.seconds).padStart(2, "0")}`;

  return (
    <article className="overflow-hidden rounded-card border border-line bg-glass-strong shadow-glass">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface/70 px-4 py-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">Match {fixture.matchNumber}</p>
          <p className="mt-0.5 text-xs text-muted">{fixture.stage.replaceAll("_", " ")}</p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-line bg-glass px-3 py-1.5 text-xs font-semibold text-fg">
          {locked ? <LockKeyhole className="h-3.5 w-3.5 text-muted" /> : <Clock3 className="h-3.5 w-3.5 text-accent" />}
          <span>{locked ? timeText : `Closes in ${timeText}`}</span>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 py-5 sm:px-5">
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
          {fixture.homeTeam.logo?.url ? (
            <img src={fixture.homeTeam.logo.url} alt="" className="h-14 w-14 rounded-full border border-line bg-surface object-contain p-2" />
          ) : (
            <span className="grid h-14 w-14 place-items-center rounded-full bg-surface text-sm font-bold text-muted">{fixture.homeTeam.name.slice(0, 2).toUpperCase()}</span>
          )}
          <p className="line-clamp-2 text-sm font-bold text-fg">{fixture.homeTeam.name}</p>
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">Home</span>
        </div>
        <span className="font-display text-2xl text-muted">VS</span>
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
          {fixture.awayTeam.logo?.url ? (
            <img src={fixture.awayTeam.logo.url} alt="" className="h-14 w-14 rounded-full border border-line bg-surface object-contain p-2" />
          ) : (
            <span className="grid h-14 w-14 place-items-center rounded-full bg-surface text-sm font-bold text-muted">{fixture.awayTeam.name.slice(0, 2).toUpperCase()}</span>
          )}
          <p className="line-clamp-2 text-sm font-bold text-fg">{fixture.awayTeam.name}</p>
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">Away</span>
        </div>
      </div>

      <div className="border-t border-line px-4 py-3 sm:px-5">
        <div className="grid gap-2 text-xs sm:grid-cols-2">
          <p className="text-muted">Kickoff <span className="ml-1 font-semibold text-fg">{formatPredictionDateTime(fixture.kickoffAt)}</span></p>
          <p className="text-muted sm:text-right">Deadline <span className="ml-1 font-semibold text-fg">{formatPredictionDateTime(fixture.predictionDeadlineAt)}</span></p>
        </div>
        <div className="mt-4 rounded-control border border-line bg-surface/70 p-3">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Your prediction</p>
            {prediction ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-success"><CheckCircle2 className="h-3.5 w-3.5" /> Submitted</span>
            ) : (
              <span className="text-xs text-muted">0–99 goals</span>
            )}
          </div>
          <div className="flex items-center justify-center gap-3">
            <label className="grid gap-1 text-center">
              <span className="text-[10px] text-muted">Home</span>
              <input
                type="number" min={0} max={99} step={1} inputMode="numeric"
                aria-label={`Match ${fixture.matchNumber} ${fixture.homeTeam.name} predicted goals`}
                value={draft.home}
                readOnly={!authenticated}
                disabled={locked || saving}
                onClick={() => { if (!authenticated) onRequireAuth(); }}
                onChange={(event) => onDraftChange({ ...draft, home: event.target.value })}
                className="h-12 w-16 rounded-control border border-line bg-glass text-center text-xl font-bold tabular-nums text-fg outline-none focus:border-accent disabled:opacity-55 sm:w-20"
              />
            </label>
            <span className="mt-4 font-display text-xl text-muted">:</span>
            <label className="grid gap-1 text-center">
              <span className="text-[10px] text-muted">Away</span>
              <input
                type="number" min={0} max={99} step={1} inputMode="numeric"
                aria-label={`Match ${fixture.matchNumber} ${fixture.awayTeam.name} predicted goals`}
                value={draft.away}
                readOnly={!authenticated}
                disabled={locked || saving}
                onClick={() => { if (!authenticated) onRequireAuth(); }}
                onChange={(event) => onDraftChange({ ...draft, away: event.target.value })}
                className="h-12 w-16 rounded-control border border-line bg-glass text-center text-xl font-bold tabular-nums text-fg outline-none focus:border-accent disabled:opacity-55 sm:w-20"
              />
            </label>
          </div>
          <Button
            type="button"
            className="mt-4 w-full"
            disabled={saving || (authenticated && (!editable || !valuesValid))}
            onClick={() => authenticated ? onSave() : onRequireAuth()}
          >
            {saving ? "Saving…" : !authenticated ? "Sign in to predict" : prediction ? <><Save className="h-4 w-4" /> Update prediction</> : <><Save className="h-4 w-4" /> Submit prediction</>}
          </Button>
          {!authenticated ? <p className="mt-2 text-center text-xs text-muted">Sign in with an active, email-verified account to submit.</p> : null}
          {locked ? <p className="mt-2 text-center text-xs text-muted">This match is read-only after its individual deadline.</p> : null}
          {savedMessage ? <p role="status" className="mt-2 text-center text-xs font-semibold text-success">{savedMessage}</p> : null}
          {errorMessage ? <p role="alert" className="mt-2 text-center text-xs text-danger">{errorMessage}</p> : null}
        </div>
      </div>
    </article>
  );
}
