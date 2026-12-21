import { useEffect, useState } from "react";
import { CalendarDays, Check, Clock3, LockKeyhole, Save, Sparkles, Timer } from "lucide-react";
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

type CardVisualState = "locked" | "dirty" | "saved" | "idle";

interface SplitDateTime {
  readonly dateLabel: string;
  readonly timeLabel: string | null;
}

const HIDE_SPINNERS =
  "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

function isValidGoal(raw: string): boolean {
  if (raw.trim() === "") return false;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 99;
}

function getVisualState(
  locked: boolean,
  isDirty: boolean,
  hasPrediction: boolean,
): CardVisualState {
  if (locked) return "locked";
  if (isDirty) return "dirty";
  if (hasPrediction) return "saved";
  return "idle";
}

function splitFormattedDateTime(formatted: string): SplitDateTime {
  const separatorIndex = formatted.lastIndexOf(",");
  if (separatorIndex === -1) {
    return { dateLabel: formatted, timeLabel: null };
  }
  const dateLabel = formatted.slice(0, separatorIndex).trim();
  const timeLabel = formatted.slice(separatorIndex + 1).trim();
  return {
    dateLabel: dateLabel || formatted,
    timeLabel: timeLabel || null,
  };
}

function getStageBadgeStyle(stage: string): string {
  const normalized = stage.toLowerCase();
  if (normalized.includes("final") && !normalized.includes("semi") && !normalized.includes("quarter")) {
    return "border-gold/40 bg-gold/12 text-gold";
  }
  if (normalized.includes("semi")) {
    return "border-accent/40 bg-accent/12 text-accent";
  }
  if (normalized.includes("quarter") || normalized.includes("round_of_16")) {
    return "border-primary/45 bg-primary/15 text-success";
  }
  return "border-info/35 bg-info/10 text-info";
}

function KickoffScheduleChip({
  kickoffAt,
  deadlineAt,
  locked,
}: {
  kickoffAt: string;
  deadlineAt: string;
  locked: boolean;
}) {
  const kickoff = splitFormattedDateTime(formatPredictionDateTime(kickoffAt));
  const deadline = splitFormattedDateTime(formatPredictionDateTime(deadlineAt));
  const sameDayDeadline = Boolean(deadline.timeLabel && kickoff.dateLabel === deadline.dateLabel);
  const deadlineDisplay = sameDayDeadline && deadline.timeLabel
    ? deadline.timeLabel
    : formatPredictionDateTime(deadlineAt);

  return (
    <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-start lg:gap-1.5">
      {/* Styled Kickoff Time & Date Chip */}
      <div className="inline-flex items-center gap-2.5 rounded-2xl border border-info/25 bg-linear-to-r from-info/12 via-surface/80 to-surface/55 px-2.5 py-1.5 backdrop-blur-md">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-info/18 text-info">
          <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <div className="min-w-0 leading-tight">
          {kickoff.timeLabel ? (
            <p className="font-display text-sm tracking-wide text-fg uppercase tabular sm:text-[15px]">
              {kickoff.timeLabel}
            </p>
          ) : null}
          <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-info/90 tabular">
            <CalendarDays className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
            <span className="truncate">{kickoff.dateLabel}</span>
          </p>
        </div>
      </div>

      {/* Styled Deadline Micro-Pill (desktop; mobile renders it in the footer) */}
      <span
        className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular lg:inline-flex ${
          locked
            ? "border-line bg-surface/65 text-muted"
            : "border-gold/30 bg-gold/10 text-gold"
        }`}
      >
        <Timer className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Deadline: {deadlineDisplay}</span>
      </span>
    </div>
  );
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
  const haloClass = isHome ? "bg-primary/30" : "bg-info/25";
  const sideColor = isHome ? "text-accent/80" : "text-info/85";

  return (
    <div
      className={`flex min-w-0 flex-col items-center gap-2 text-center sm:gap-3.5 ${
        isHome
          ? "sm:flex-row-reverse sm:justify-start sm:text-right"
          : "sm:flex-row sm:justify-start sm:text-left"
      }`}
    >
      <div className="relative shrink-0">
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-1.5 rounded-3xl opacity-55 blur-md transition-opacity duration-300 group-hover/row:opacity-95 ${haloClass}`}
        />
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-line/90 bg-linear-to-b from-surface to-bg-secondary p-2 shadow-md ring-1 ring-white/5 transition-transform duration-300 group-hover/row:scale-105 sm:h-16 sm:w-16 sm:p-2.5 xl:h-18 xl:w-18">
          {logoUrl ? (
            <img src={logoUrl} alt="" className="h-full w-full object-contain drop-shadow-xs" />
          ) : (
            <span className="font-display text-base tracking-wide text-muted">
              {name.slice(0, 2).toUpperCase()}
            </span>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <p className="line-clamp-2 text-sm font-extrabold leading-tight tracking-tight text-fg sm:text-base xl:text-lg">
          {name}
        </p>
        <span className={`mt-1 block text-[10px] font-bold uppercase tracking-[0.18em] ${sideColor}`}>
          {isHome ? "Home" : "Away"}
        </span>
      </div>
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
  const visualState = getVisualState(locked, isDirty, Boolean(prediction));

  const timeText = countdown.expired
    ? "Closed"
    : countdown.days > 0
      ? `${countdown.days}d ${countdown.hours}h ${countdown.minutes}m`
      : `${String(countdown.hours).padStart(2, "0")}:${String(countdown.minutes).padStart(2, "0")}:${String(countdown.seconds).padStart(2, "0")}`;

  const rowStyle: Record<CardVisualState, string> = {
    locked: "border-l-line/60 opacity-85",
    dirty: "border-l-gold bg-linear-to-r from-gold/[0.08] via-gold/[0.03] to-transparent",
    saved: "border-l-success bg-linear-to-r from-success/[0.07] via-primary/[0.03] to-transparent",
    idle: "border-l-transparent odd:bg-transparent even:bg-surface/20 hover:bg-linear-to-r hover:from-primary/[0.09] hover:via-surface/45 hover:to-info/[0.05]",
  };

  const scoreboardPodStyle: Record<CardVisualState, string> = {
    locked: "border-line/70 bg-surface/50",
    dirty: "border-gold/60 bg-gold/[0.1] shadow-[0_0_28px_-10px_var(--csl-gold)]",
    saved: "border-success/45 bg-success/[0.08] shadow-[0_0_24px_-12px_var(--csl-success)]",
    idle: "border-line/90 bg-bg-secondary/80 shadow-inner focus-within:border-accent/80 focus-within:shadow-[0_0_24px_-10px_var(--csl-accent)]",
  };

  const scoreTileStyle: Record<CardVisualState, string> = {
    locked: "border-line/50 bg-surface/60 text-muted",
    dirty: "border-gold/45 bg-bg/75 text-fg",
    saved: "border-success/40 bg-bg/75 text-fg",
    idle: "border-line/75 bg-surface/95 text-fg hover:border-accent/55 focus:border-accent focus:bg-bg",
  };

  const countdownStyle = locked
    ? "border-line bg-surface/80 text-muted"
    : isUrgent
      ? "border-warning/65 bg-warning/20 text-warning shadow-[0_0_24px_-6px_var(--csl-warning)]"
      : "border-accent/55 bg-accent/15 text-accent shadow-[0_0_24px_-8px_var(--csl-accent)]";

  const buttonStyle = !authenticated
    ? "bg-accent text-accent-fg shadow-[0_10px_28px_-10px_var(--csl-accent)] hover:brightness-105"
    : isDirty
      ? "bg-linear-to-r from-accent to-gold text-accent-fg shadow-[0_10px_28px_-10px_var(--csl-gold)] hover:brightness-105"
      : prediction
        ? "border border-success/45 bg-success/15 text-success"
        : locked
          ? "border border-line bg-surface/70 text-muted"
          : "border border-accent/35 bg-surface/90 text-fg/85";

  const buttonDisabled = saving || (authenticated && (locked || !valid || !isDirty));

  const deadlineHelperText = locked
    ? "Locked after match deadline"
    : "Edit or update anytime before deadline";

  return (
    <div
      className={`group/row relative overflow-hidden border-l-4 px-4 py-5 transition-all duration-200 sm:px-6 sm:py-6 ${rowStyle[visualState]}`}
    >
      {/* Subtle center ambient spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-1/2 w-80 -translate-x-1/2 bg-radial from-primary/10 via-transparent to-transparent opacity-60 transition-opacity duration-300 group-hover/row:opacity-100"
      />

      <div className="relative grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)_13rem] lg:items-center lg:gap-5 xl:grid-cols-[15rem_minmax(0,1fr)_13.5rem]">
        {/* Left: Match Badge, Stage Pill & Styled Kickoff/Deadline Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 lg:flex-col lg:items-start lg:gap-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex items-center rounded-xl border border-accent/40 bg-linear-to-br from-accent/20 to-primary/15 px-2.5 py-1 font-display text-sm tracking-wider text-accent tabular sm:text-base">
              M{String(fixture.matchNumber).padStart(2, "0")}
            </span>
            <span
              className={`truncate rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${getStageBadgeStyle(fixture.stage)}`}
            >
              {fixture.stage.replaceAll("_", " ")}
            </span>
          </div>

          <KickoffScheduleChip
            kickoffAt={fixture.kickoffAt}
            deadlineAt={fixture.predictionDeadlineAt}
            locked={locked}
          />
        </div>

        {/* Center: Larger Logos + Recessed Scoreboard + Centered Countdown */}
        <div className="flex flex-col items-center gap-3">
          <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 sm:gap-4 xl:gap-6">
            <TeamBadge name={fixture.homeTeam.name} logoUrl={fixture.homeTeam.logo?.url} align="home" />

            <div
              className={`inline-flex items-center gap-1.5 rounded-2xl border p-1.5 backdrop-blur-md transition-all sm:gap-2 sm:p-2 ${scoreboardPodStyle[visualState]}`}
            >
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
                className={`h-12 w-12 rounded-xl border text-center font-display text-2xl leading-none outline-none transition-colors tabular placeholder:text-muted/60 disabled:opacity-60 sm:h-14 sm:w-14 sm:text-3xl ${scoreTileStyle[visualState]} ${HIDE_SPINNERS}`}
              />

              <span className="font-display text-xl text-muted sm:text-2xl" aria-hidden="true">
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
                className={`h-12 w-12 rounded-xl border text-center font-display text-2xl leading-none outline-none transition-colors tabular placeholder:text-muted/60 disabled:opacity-60 sm:h-14 sm:w-14 sm:text-3xl ${scoreTileStyle[visualState]} ${HIDE_SPINNERS}`}
              />
            </div>

            <TeamBadge name={fixture.awayTeam.name} logoUrl={fixture.awayTeam.logo?.url} align="away" />
          </div>

          {/* Highlighted Countdown Timer — Dead Center Below Scoreboard */}
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 tabular transition-colors ${countdownStyle}`}
          >
            {locked ? (
              <LockKeyhole className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  isUrgent ? "animate-ping bg-warning" : "animate-pulse bg-accent"
                }`}
              />
            )}
            {!locked ? (
              <span className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                Closes in
              </span>
            ) : null}
            <span className="text-sm font-extrabold tracking-wide">
              {locked ? "Window closed" : timeText}
            </span>
          </span>
        </div>

        {/* Right: Primary Action Button + Editable Note */}
        <div className="flex flex-col gap-2 border-t border-line/50 pt-3.5 sm:flex-row sm:items-center sm:justify-between lg:flex-col lg:items-stretch lg:justify-center lg:border-t-0 lg:pt-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs lg:hidden">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular ${
                locked ? "border-line bg-surface/65 text-muted" : "border-gold/30 bg-gold/10 text-gold"
              }`}
            >
              <Timer className="h-3 w-3 shrink-0" aria-hidden="true" />
              Deadline: {formatPredictionDateTime(fixture.predictionDeadlineAt)}
            </span>
            <span className="text-[11px] text-muted">{deadlineHelperText}</span>
          </div>

          <button
            type="button"
            disabled={buttonDisabled}
            onClick={() => (authenticated ? onSave() : onRequireAuth())}
            className={`inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold tracking-wide transition-all disabled:cursor-not-allowed disabled:opacity-75 sm:w-auto sm:min-w-40 lg:w-full ${buttonStyle}`}
          >
            {saving ? (
              "Saving…"
            ) : !authenticated ? (
              <>
                <Sparkles className="h-4 w-4" /> Sign in to predict
              </>
            ) : locked ? (
              <>
                <LockKeyhole className="h-4 w-4" />
                {prediction
                  ? `Locked · ${prediction.predictedHomeScore}–${prediction.predictedAwayScore}`
                  : "Closed"}
              </>
            ) : isDirty ? (
              <>
                <Save className="h-4 w-4" />
                {prediction ? "Update Score" : "Save Prediction"}
              </>
            ) : prediction ? (
              <>
                <Check className="h-4 w-4" /> Saved
              </>
            ) : (
              "Enter Scores"
            )}
          </button>

          <p className="hidden mt-1 text-center text-[11px] font-medium leading-snug text-muted lg:block">
            {deadlineHelperText}
          </p>
        </div>
      </div>

      {/* Inline Feedback */}
      {savedMessage || errorMessage ? (
        <div className="relative mt-2.5 flex justify-center lg:justify-end">
          {savedMessage ? (
            <p role="status" className="text-xs font-semibold text-success">
              {savedMessage}
            </p>
          ) : null}
          {errorMessage ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {errorMessage}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}