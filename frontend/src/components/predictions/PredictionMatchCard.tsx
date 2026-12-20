import { useEffect, useState } from "react";
import { Check, Clock3, LockKeyhole, Save, Sparkles } from "lucide-react";
import type { PredictionFixture, PredictionResponse } from "@/types/prediction.types";
import { formatPredictionDateTime, getPredictionCountdown, isPredictionEditable } from "@/utils/predictionRules";

export interface PredictionDraft {
  home: string;
  away: string;
}

interface PredictionMatchCardProps {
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
}

const HIDE_SPINNERS =
  "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

function isValidGoal(raw: string): boolean {
  if (raw.trim() === "") return false;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 99;
}

function TeamBadge({
  name,
  logoUrl,
  align,
}: {
  name: string;
  logoUrl?: string | null;
  align: "home" | "away";
}) {
  const isHome = align === "home";
  return (
    <div
      className={`flex min-w-0 flex-col items-center gap-1.5 text-center sm:gap-2.5 ${
        isHome ? "sm:flex-row-reverse sm:justify-start sm:text-right" : "sm:flex-row sm:justify-start sm:text-left"
      }`}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line/70 bg-surface/90 p-1.5 shadow-xs sm:h-10 sm:w-10">
        {logoUrl ? (
          <img src={logoUrl} alt="" className="h-full w-full object-contain" />
        ) : (
          <span className="font-display text-xs text-muted">{name.slice(0, 2).toUpperCase()}</span>
        )}
      </div>
      <span className="line-clamp-2 min-w-0 text-xs font-bold leading-snug text-fg sm:text-sm">
        {name}
      </span>
    </div>
  );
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
}: PredictionMatchCardProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const editable = isPredictionEditable(fixture, now);
  const locked = !editable;
  const countdown = getPredictionCountdown(fixture.predictionDeadlineAt, now);
  const valid = isValidGoal(draft.home) && isValidGoal(draft.away);

  const isDirty =
    valid &&
    (!prediction ||
      prediction.predictedHomeScore !== Number(draft.home) ||
      prediction.predictedAwayScore !== Number(draft.away));

  const isUrgent = !locked && countdown.days === 0 && countdown.hours === 0;

  const timeText = countdown.expired
    ? "Closed"
    : countdown.days > 0
      ? `${countdown.days}d ${countdown.hours}h ${countdown.minutes}m`
      : `${String(countdown.hours).padStart(2, "0")}:${String(countdown.minutes).padStart(2, "0")}:${String(countdown.seconds).padStart(2, "0")}`;

  const rowIndicator = locked
    ? "border-l-transparent opacity-80"
    : isDirty
      ? "border-l-gold bg-gold/[0.04]"
      : prediction
        ? "border-l-success bg-success/[0.03]"
        : "border-l-transparent hover:bg-surface/45";

  const countdownStyle = locked
    ? "border-line bg-surface/75 text-muted"
    : isUrgent
      ? "border-warning/65 bg-warning/20 text-warning shadow-[0_0_20px_-6px_var(--csl-warning)]"
      : "border-accent/55 bg-accent/15 text-accent shadow-[0_0_20px_-6px_var(--csl-accent)]";

  const scorePillStyle = isDirty
    ? "border-gold/60 bg-gold/[0.09] shadow-[0_0_20px_-8px_var(--csl-gold)]"
    : prediction
      ? "border-success/40 bg-success/[0.07]"
      : "border-line bg-bg/55 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20";

  const buttonStyle = !authenticated
    ? "bg-accent text-accent-fg hover:brightness-105"
    : isDirty
      ? "bg-gradient-to-r from-accent to-gold text-accent-fg shadow-sm hover:brightness-105"
      : prediction
        ? "border border-success/35 bg-success/12 text-success"
        : "border border-line bg-surface/75 text-muted";

  const buttonDisabled = saving || (authenticated && (locked || !valid || !isDirty));

  const deadlineHelperText = locked
    ? "Locked after match deadline"
    : "Edit or update anytime before deadline";

  return (
    <div className={`border-l-[3px] px-3.5 py-3.5 transition-colors sm:px-5 sm:py-4 ${rowIndicator}`}>
      <div className="grid gap-3 lg:grid-cols-[11rem_minmax(0,1fr)_11rem] lg:items-center lg:gap-4">
        {/* Left: Match meta + kickoff time */}
        <div className="flex items-center justify-between gap-2 lg:flex-col lg:items-start lg:gap-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="font-display text-xs tracking-wider text-accent tabular">
              M{String(fixture.matchNumber).padStart(2, "0")}
            </span>
            <span className="h-1 w-1 shrink-0 rounded-full bg-faint" aria-hidden="true" />
            <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted">
              {fixture.stage.replaceAll("_", " ")}
            </span>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-faint tabular">
            <Clock3 className="h-3 w-3 shrink-0 text-info" />
            {formatPredictionDateTime(fixture.kickoffAt)}
          </span>
        </div>

        {/* Center: Symmetrical Team — Score Pill — Team + Centered Countdown Below */}
        <div className="flex flex-col items-center gap-2.5">
          <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3.5">
            <TeamBadge name={fixture.homeTeam.name} logoUrl={fixture.homeTeam.logo?.url} align="home" />

            <div className={`inline-flex items-center rounded-2xl border px-1.5 py-1 transition-all ${scorePillStyle}`}>
              <input
                type="number"
                min={0}
                max={99}
                step={1}
                inputMode="numeric"
                placeholder="–"
                aria-label={`Match ${fixture.matchNumber} ${fixture.homeTeam.name} predicted goals`}
                value={draft.home}
                readOnly={!authenticated}
                disabled={locked || saving}
                onClick={() => {
                  if (!authenticated) onRequireAuth();
                }}
                onChange={(e) => onDraftChange({ ...draft, home: e.target.value })}
                className={`h-9 w-10 bg-transparent text-center font-display text-2xl leading-none text-fg outline-none tabular placeholder:text-faint/60 disabled:opacity-55 sm:h-10 sm:w-12 ${HIDE_SPINNERS}`}
              />
              <span className="px-0.5 font-display text-lg text-faint" aria-hidden="true">
                :
              </span>
              <input
                type="number"
                min={0}
                max={99}
                step={1}
                inputMode="numeric"
                placeholder="–"
                aria-label={`Match ${fixture.matchNumber} ${fixture.awayTeam.name} predicted goals`}
                value={draft.away}
                readOnly={!authenticated}
                disabled={locked || saving}
                onClick={() => {
                  if (!authenticated) onRequireAuth();
                }}
                onChange={(e) => onDraftChange({ ...draft, away: e.target.value })}
                className={`h-9 w-10 bg-transparent text-center font-display text-2xl leading-none text-fg outline-none tabular placeholder:text-faint/60 disabled:opacity-55 sm:h-10 sm:w-12 ${HIDE_SPINNERS}`}
              />
            </div>

            <TeamBadge name={fixture.awayTeam.name} logoUrl={fixture.awayTeam.logo?.url} align="away" />
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 tabular transition-colors ${countdownStyle}`}
          >
            {locked ? (
              <LockKeyhole className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${isUrgent ? "animate-ping bg-warning" : "animate-pulse bg-accent"}`}
              />
            )}
            {!locked ? (
              <span className="text-[10px] font-semibold uppercase tracking-wider opacity-80">
                Closes in
              </span>
            ) : null}
            <span className="text-xs font-extrabold tracking-wide sm:text-sm">
              {locked ? "Window closed" : timeText}
            </span>
          </span>
        </div>

        {/* Right: Action Pill + Editable-before-deadline note */}
        <div className="flex items-center justify-between gap-3 border-t border-line/40 pt-2.5 lg:flex-col lg:items-end lg:justify-center lg:gap-1.5 lg:border-t-0 lg:pt-0">
          <div className="min-w-0 lg:hidden">
            <p className="truncate text-[11px] font-medium text-muted tabular">
              Cutoff {formatPredictionDateTime(fixture.predictionDeadlineAt)}
            </p>
            <p className="text-[10px] text-faint">{deadlineHelperText}</p>
          </div>

          <button
            type="button"
            disabled={buttonDisabled}
            onClick={() => (authenticated ? onSave() : onRequireAuth())}
            className={`inline-flex h-9 min-w-31 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-bold tracking-wide transition-all disabled:cursor-not-allowed disabled:opacity-65 lg:w-full ${buttonStyle}`}
          >
            {saving ? (
              "Saving…"
            ) : !authenticated ? (
              <>
                <Sparkles className="h-3.5 w-3.5" /> Sign in
              </>
            ) : locked ? (
              <>
                <LockKeyhole className="h-3.5 w-3.5" />
                {prediction ? `${prediction.predictedHomeScore}–${prediction.predictedAwayScore}` : "Closed"}
              </>
            ) : isDirty ? (
              <>
                <Save className="h-3.5 w-3.5" />
                {prediction ? "Update" : "Predict"}
              </>
            ) : prediction ? (
              <>
                <Check className="h-3.5 w-3.5" /> Saved
              </>
            ) : (
              "Enter score"
            )}
          </button>

          <p className="hidden w-full text-center text-[10px] leading-tight text-muted lg:block">
            {deadlineHelperText}
          </p>
        </div>
      </div>

      {/* Inline Feedback */}
      {savedMessage || errorMessage ? (
        <div className="mt-2 flex justify-end lg:pr-1">
          {savedMessage ? (
            <p role="status" className="text-[11px] font-semibold text-success">
              {savedMessage}
            </p>
          ) : null}
          {errorMessage ? (
            <p role="alert" className="text-[11px] font-medium text-danger">
              {errorMessage}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}