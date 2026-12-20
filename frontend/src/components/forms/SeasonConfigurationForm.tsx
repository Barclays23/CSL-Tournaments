import type { ChangeEvent, FormEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarDays,
  Check,
  Clock,
  Coins,
  Flag,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { TONES, ToneGlassSection, pillClass, type Tone } from "@/components/ui/Tones";
import type { SeasonFixtureFormats, SeasonTieBreaker } from "@/types/season.types";
import { normalizeSeasonTieBreakers } from "@/utils/fairPlayScoring";

export type SeasonFormState = {
  seasonNumber: number;
  name: string;
  year: number;
  startDate: string;
  endDate: string;
  groupStageEnabled: boolean;
  knockoutQualifiersPerGroup: number;
  knockoutStages: Array<"round_of_16" | "quarter_final" | "semi_final" | "final">;
  thirdPlaceMatchEnabled: boolean;
  homeAndAwayFixtures: boolean;
  fixtureFormats: SeasonFixtureFormats;
  budgetPerTeam: number;
  playersCount: number;
  seasonTeamCount: number;
  teamSquadSize: number;
  iconPlayerLimit: number;
  goalkeeperLimit: number;
  win: number;
  draw: number;
  loss: number;
  defaultMatchDurationMinutes: number;
  extraTimeAllowedByDefault: boolean;
  extraTimeDurationMinutes: number;
  penaltyShootoutAllowedByDefault: boolean;
  standingsTieBreakers: SeasonTieBreaker[];
};

type KnockoutStageKey = SeasonFormState["knockoutStages"][number];
type FixtureLegFormat = "single_leg" | "two_leg";
type PointsFieldKey = "win" | "draw" | "loss";

type OnFieldChange = <K extends keyof SeasonFormState>(key: K, value: SeasonFormState[K]) => void;

export type Props = {
  value: SeasonFormState;
  onChange: OnFieldChange;
  mode: "create" | "edit";
  disabled?: boolean;
  identityLocked?: boolean;
  auctionLocked?: boolean;
  matchRulesLocked?: boolean;
  matchRulesLockReason?: string;
};

type FixtureFormatRow =
  | { readonly kind: "groupStage"; readonly id: "groupStage"; readonly label: string; readonly enabled: boolean }
  | { readonly kind: "thirdPlace"; readonly id: "thirdPlace"; readonly label: string; readonly enabled: boolean }
  | { readonly kind: "knockout"; readonly id: KnockoutStageKey; readonly label: string; readonly enabled: boolean };

interface ValidationResult {
  readonly regularDurationError?: string;
  readonly extraTimeDurationError?: string;
  readonly squadLimitsExceeded: boolean;
  readonly knockoutInvalid: boolean;
  readonly missingTieBreakers: boolean;
}

const KNOCKOUT_STAGES: readonly { readonly key: KnockoutStageKey; readonly short: string; readonly label: string }[] = [
  { key: "round_of_16", short: "R16", label: "Round of 16" },
  { key: "quarter_final", short: "QF", label: "Quarter-Final" },
  { key: "semi_final", short: "SF", label: "Semi-Final" },
  { key: "final", short: "Final", label: "Final" },
];

const POINTS_TILES: readonly {
  readonly key: PointsFieldKey;
  readonly label: string;
  readonly code: string;
  readonly card: string;
  readonly badge: string;
  readonly valueText: string;
}[] = [
  { key: "win", label: "Win", code: "W", card: "border-success/35 bg-success/[0.08]", badge: "bg-success/20 text-success", valueText: "text-success" },
  { key: "draw", label: "Draw", code: "D", card: "border-gold/35 bg-gold/[0.08]", badge: "bg-gold/20 text-gold", valueText: "text-gold" },
  { key: "loss", label: "Loss", code: "L", card: "border-danger/30 bg-danger/[0.06]", badge: "bg-danger/15 text-danger", valueText: "text-fg" },
];

const TIE_BREAKERS: readonly { readonly key: SeasonTieBreaker; readonly label: string; readonly desc: string }[] = [
  { key: "points", label: "Points", desc: "Total points earned" },
  { key: "goalDifference", label: "Goal difference", desc: "Goals scored minus conceded" },
  { key: "goalsScored", label: "Goals scored", desc: "Total goals scored" },
  { key: "fairPlayScore", label: "Fair Play Score", desc: "Lower Group Stage card score ranks higher" },
  { key: "teamNameAsc", label: "Team name (A–Z)", desc: "Alphabetical final fallback" },
];

const REGULAR_PRESETS: readonly number[] = [20, 30, 40, 60, 90];
const EXTRA_TIME_PRESETS: readonly number[] = [10, 14, 20, 30];
const NUM_INPUT_RESET = "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

const INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const formatInr = (amount: number): string => (Number.isFinite(amount) && amount >= 0 ? INR.format(amount) : "₹0");

const clamp = (n: number, min?: number, max?: number): number => {
  let out = n;
  if (min !== undefined) out = Math.max(min, out);
  if (max !== undefined) out = Math.min(max, out);
  return out;
};

// eslint-disable-next-line react-refresh/only-export-components
export function validateSeasonConfiguration(v: SeasonFormState): ValidationResult {
  const regularOk =
    Number.isSafeInteger(v.defaultMatchDurationMinutes) &&
    v.defaultMatchDurationMinutes >= 10 &&
    v.defaultMatchDurationMinutes <= 120 &&
    v.defaultMatchDurationMinutes % 2 === 0;
  const extraOk =
    Number.isSafeInteger(v.extraTimeDurationMinutes) &&
    v.extraTimeDurationMinutes > 0 &&
    v.extraTimeDurationMinutes % 2 === 0;

  return {
    regularDurationError: regularOk ? undefined : "Regular duration must be an even whole number (10–120 min).",
    extraTimeDurationError: extraOk ? undefined : "Extra Time duration must be a positive even whole number.",
    squadLimitsExceeded: v.iconPlayerLimit > v.teamSquadSize || v.goalkeeperLimit > v.teamSquadSize,
    knockoutInvalid: !v.knockoutStages.includes("final") || (v.thirdPlaceMatchEnabled && !v.knockoutStages.includes("semi_final")),
    missingTieBreakers: v.standingsTieBreakers.length === 0,
  };
}

// eslint-disable-next-line react-refresh/only-export-components
export function isSeasonConfigurationInvalid(value: SeasonFormState, matchRulesLocked: boolean): boolean {
  const r = validateSeasonConfiguration(value);
  return (
    r.missingTieBreakers ||
    r.squadLimitsExceeded ||
    (!matchRulesLocked && (Boolean(r.regularDurationError) || Boolean(r.extraTimeDurationError) || r.knockoutInvalid))
  );
}

/* -------------------------------------------------------------------------- */
/* Compact UI Primitives                                                      */
/* -------------------------------------------------------------------------- */

function LockNote({ message, tone = "warning" }: { message: string; tone?: "warning" | Tone }) {
  const box = tone === "warning" ? "border-warning/35 bg-warning/10" : TONES[tone].note;
  const icon = tone === "warning" ? "text-warning" : TONES[tone].text;
  return (
    <div className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed ${box}`} role="status">
      <Lock className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${icon}`} aria-hidden="true" />
      <p className="text-muted">{message}</p>
    </div>
  );
}

function SwitchCard({
  tone,
  label,
  description,
  badge,
  checked,
  disabled,
  onChange,
}: {
  tone: Tone;
  label: string;
  description: string;
  badge?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const t = TONES[tone];
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition-all ${
        checked ? t.cardOn : t.cardOff
      } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
    >
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-semibold text-fg">{label}</span>
          {badge ? (
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${t.pill}`}>
              {badge}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{description}</span>
      </span>
      <span
        aria-hidden="true"
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors ${
          checked ? t.checkOn : "border-line bg-surface"
        }`}
      >
        <span
          className={`h-4 w-4 rounded-full transition-transform ${
            checked ? "translate-x-5 bg-current" : "translate-x-0.5 bg-muted"
          }`}
        />
      </span>
    </button>
  );
}

function Stepper({
  tone,
  label,
  hint,
  value,
  min = 0,
  max,
  step = 1,
  prefix,
  unit,
  disabled,
  required,
  error,
  presets,
  onChange,
}: {
  tone: Tone;
  label: string;
  hint?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  prefix?: string;
  unit?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  presets?: readonly number[];
  onChange: (value: number) => void;
}) {
  const t = TONES[tone];
  const adjust = (delta: number) => onChange(clamp((Number.isFinite(value) ? value : min) + delta, min, max));

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-1.5">
        <span className="truncate text-xs font-semibold text-fg">{label}</span>
        {hint ? <span className="shrink-0 text-[11px] text-muted tabular">{hint}</span> : null}
      </div>

      <div
        className={`grid grid-cols-[2rem_minmax(0,1fr)_2rem] items-center overflow-hidden rounded-xl border bg-surface/85 transition-colors focus-within:ring-2 ${
          error ? "border-danger/70 focus-within:ring-danger/25" : `${t.divider} focus-within:border-current`
        } ${disabled ? "opacity-60" : ""}`}
      >
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          disabled={disabled || (min !== undefined && value - step < min)}
          onClick={() => adjust(-step)}
          className="flex h-9 w-8 items-center justify-center border-r border-line text-muted transition hover:bg-surface hover:text-fg disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <div className="flex min-w-0 items-center justify-center px-1">
          {prefix ? <span className={`shrink-0 text-xs font-semibold ${t.text}`}>{prefix}</span> : null}
          <input
            type="number"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            required={required}
            disabled={disabled}
            value={value}
            onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(Number(e.target.value))}
            className={`h-9 w-full min-w-0 bg-transparent px-1 text-center text-sm font-semibold text-fg outline-none tabular ${NUM_INPUT_RESET}`}
          />
          {unit ? <span className="shrink-0 text-[11px] font-medium text-muted">{unit}</span> : null}
        </div>

        <button
          type="button"
          aria-label={`Increase ${label}`}
          disabled={disabled || (max !== undefined && value + step > max)}
          onClick={() => adjust(step)}
          className="flex h-9 w-8 items-center justify-center border-l border-line text-muted transition hover:bg-surface hover:text-fg disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {presets ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={disabled}
              onClick={() => onChange(preset)}
              className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold tabular transition-colors ${
                value === preset ? t.checkOn : "border-line bg-surface/60 text-muted hover:text-fg"
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {preset}{unit ? ` ${unit}` : ""}
            </button>
          ))}
        </div>
      ) : null}

      {error ? <span className="mt-1 block text-xs text-danger" role="alert">{error}</span> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main Fields Component                                                      */
/* -------------------------------------------------------------------------- */

export function SeasonConfigurationFields({
  value,
  onChange,
  mode,
  disabled = false,
  identityLocked = false,
  auctionLocked = false,
  matchRulesLocked = false,
  matchRulesLockReason,
}: Props) {
  const editionDisabled = disabled || (mode === "edit" && identityLocked);
  const auctionDisabled = disabled || (mode === "edit" && auctionLocked);
  const matchDisabled = disabled || (mode === "edit" && matchRulesLocked);
  const validation = validateSeasonConfiguration(value);

  const hasSemiFinal = value.knockoutStages.includes("semi_final");
  const totalPurse = Math.max(0, value.budgetPerTeam) * Math.max(0, value.seasonTeamCount);
  const safeSquad = Math.max(1, value.teamSquadSize);
  const iconPct = Math.min(100, Math.round((Math.max(0, value.iconPlayerLimit) / safeSquad) * 100));
  const gkPct = Math.min(100 - iconPct, Math.round((Math.max(0, value.goalkeeperLimit) / safeSquad) * 100));
  const openSlots = Math.max(0, value.teamSquadSize - value.iconPlayerLimit - value.goalkeeperLimit);

  const activeFormatRows: readonly FixtureFormatRow[] = (
    [
      { kind: "groupStage", id: "groupStage", label: "Group Stage", enabled: value.groupStageEnabled },
      { kind: "knockout", id: "round_of_16", label: "Round of 16", enabled: value.knockoutStages.includes("round_of_16") },
      { kind: "knockout", id: "quarter_final", label: "Quarter-Final", enabled: value.knockoutStages.includes("quarter_final") },
      { kind: "knockout", id: "semi_final", label: "Semi-Final", enabled: hasSemiFinal },
      { kind: "knockout", id: "final", label: "Final", enabled: value.knockoutStages.includes("final") },
      { kind: "thirdPlace", id: "thirdPlace", label: "Third-Place Playoff", enabled: value.thirdPlaceMatchEnabled && hasSemiFinal },
    ] as const
  ).filter((row) => row.enabled);

  const getLegFormat = (row: FixtureFormatRow): FixtureLegFormat =>
    row.kind === "groupStage"
      ? value.fixtureFormats.groupStage
      : row.kind === "thirdPlace"
        ? value.fixtureFormats.thirdPlace
        : value.fixtureFormats.knockoutStages[row.id] ?? "single_leg";

  const setLegFormat = (row: FixtureFormatRow, next: FixtureLegFormat) => {
    const updated: SeasonFixtureFormats = {
      ...value.fixtureFormats,
      knockoutStages: { ...value.fixtureFormats.knockoutStages },
    };
    if (row.kind === "groupStage") {
      updated.groupStage = next;
      onChange("fixtureFormats", updated);
      onChange("homeAndAwayFixtures", next === "two_leg");
    } else if (row.kind === "thirdPlace") {
      updated.thirdPlace = next;
      onChange("fixtureFormats", updated);
    } else {
      updated.knockoutStages[row.id] = next;
      onChange("fixtureFormats", updated);
    }
  };

  const toggleKnockout = (stage: KnockoutStageKey) => {
    if (stage === "final") return;
    const exists = value.knockoutStages.includes(stage);
    const next = exists ? value.knockoutStages.filter((s) => s !== stage) : [...value.knockoutStages, stage];
    if (stage === "semi_final" && exists) onChange("thirdPlaceMatchEnabled", false);
    onChange("knockoutStages", KNOCKOUT_STAGES.map((s) => s.key).filter((k) => next.includes(k)));
  };

  const availableTieBreakers = TIE_BREAKERS.filter((tb) => tb.key !== "fairPlayScore" || value.groupStageEnabled);
  const tbMap = new Map(availableTieBreakers.map((tb) => [tb.key, tb]));
  const movableSelected = value.standingsTieBreakers.filter((k) => k !== "teamNameAsc" && tbMap.has(k));
  const orderedTieBreakers = [
    ...movableSelected.map((k) => tbMap.get(k)).filter((x): x is (typeof TIE_BREAKERS)[number] => x !== undefined),
    ...availableTieBreakers.filter((tb) => tb.key !== "teamNameAsc" && !movableSelected.includes(tb.key)),
    ...(tbMap.get("teamNameAsc") ? [tbMap.get("teamNameAsc")!] : []),
  ];

  const updateTieBreakers = (next: SeasonTieBreaker[]) =>
    onChange("standingsTieBreakers", normalizeSeasonTieBreakers(next, value.groupStageEnabled));

  const moveTieBreaker = (key: SeasonTieBreaker, dir: -1 | 1) => {
    const idx = movableSelected.indexOf(key);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= movableSelected.length) return;
    const next = [...movableSelected];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateTieBreakers(next);
  };

  return (
    <div className="grid gap-4">
      {/* 1. Season Details (Tone: info) */}
      <ToneGlassSection
        tone="info"
        icon={<CalendarDays className="h-4.5 w-4.5" />}
        title="Season details"
        description="Identity and schedule window for this edition."
        aside={
          <span className={pillClass("info")}>
            {mode === "edit" && identityLocked ? <Lock className="h-3 w-3" /> : null}
            <span className="tabular">#{value.seasonNumber || "—"} · {value.year || "—"}</span>
          </span>
        }
      >
        <label className="block min-w-0">
          <span className="text-xs font-semibold text-info">Season name</span>
          <Input
            className="mt-1.5 border-info/35 bg-surface/85 text-sm font-semibold focus:border-info sm:text-base"
            required
            minLength={2}
            maxLength={100}
            disabled={disabled}
            placeholder="e.g. Season 9 — Winter Edition"
            value={value.name}
            onChange={(e) => onChange("name", e.target.value)}
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Stepper tone="info" label="Edition number" prefix="#" value={value.seasonNumber} min={1} required disabled={editionDisabled}
            onChange={(n) => onChange("seasonNumber", n)} />
          <Stepper tone="info" label="Season year" value={value.year} min={2000} max={2200} required disabled={editionDisabled}
            onChange={(n) => onChange("year", n)} />
        </div>

        <div className="rounded-xl border border-info/25 bg-surface/55 p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-info">Schedule window</p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-end">
            <label className="block min-w-0">
              <span className="text-xs font-medium text-muted">Start date</span>
              <Input className="mt-1 border-info/30 bg-surface/90 focus:border-info" type="date" disabled={disabled}
                value={value.startDate} onChange={(e) => onChange("startDate", e.target.value)} />
            </label>
            <span aria-hidden="true" className="hidden h-10 items-center justify-center text-info sm:flex">
              <ArrowRight className="h-4 w-4" />
            </span>
            <label className="block min-w-0">
              <span className="text-xs font-medium text-muted">End date</span>
              <Input className="mt-1 border-info/30 bg-surface/90 focus:border-info" type="date" disabled={disabled}
                value={value.endDate} onChange={(e) => onChange("endDate", e.target.value)} />
            </label>
          </div>
        </div>

        {mode === "edit" && identityLocked ? (
          <LockNote tone="info" message="Edition number and year are locked because this season has left Draft or has teams, groups, auction lots, or fixtures. Season name stays editable until activation." />
        ) : null}
      </ToneGlassSection>

      {/* 2. Competition Format (Tone: primary) */}
      <ToneGlassSection
        tone="primary"
        icon={<Flag className="h-4.5 w-4.5" />}
        title="Competition format"
        description="Group stage, knockout progression, and leg formats."
        aside={
          <span className={pillClass("primary")}>
            {value.groupStageEnabled ? "Groups + " : ""}{value.knockoutStages.length} KO
          </span>
        }
      >
        <div className={`grid grid-cols-1 gap-3 ${value.groupStageEnabled ? "sm:grid-cols-2" : ""}`}>
          <SwitchCard
            tone="primary"
            label="Group stage enabled"
            description="Organise teams into groups before knockouts."
            checked={value.groupStageEnabled}
            disabled={matchDisabled}
            onChange={(next) => {
              onChange("groupStageEnabled", next);
              onChange("standingsTieBreakers", normalizeSeasonTieBreakers(value.standingsTieBreakers, next));
            }}
          />
          {value.groupStageEnabled ? (
            <div className="flex flex-col justify-center rounded-xl border border-primary/30 bg-surface/60 p-3">
              <Stepper tone="primary" label="Qualifiers per group" unit="teams" value={value.knockoutQualifiersPerGroup}
                min={1} max={64} required disabled={matchDisabled} onChange={(n) => onChange("knockoutQualifiersPerGroup", n)} />
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-primary/30 bg-surface/55 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-fg">Knockout stages</p>
            <span className="text-[11px] text-muted">Final is always required</span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {KNOCKOUT_STAGES.map((stage) => {
              const active = value.knockoutStages.includes(stage.key);
              const isFinal = stage.key === "final";
              return (
                <button
                  key={stage.key}
                  type="button"
                  aria-pressed={active}
                  disabled={matchDisabled || isFinal}
                  onClick={() => toggleKnockout(stage.key)}
                  className={`flex min-w-0 items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-left transition-all ${
                    active ? TONES.primary.cardOn : TONES.primary.cardOff
                  } ${matchDisabled || isFinal ? "cursor-default opacity-80" : ""}`}
                >
                  <span className="min-w-0">
                    <span className={`block text-[10px] font-bold uppercase tracking-wider ${active ? TONES.primary.text : "text-muted"}`}>
                      {stage.short}
                    </span>
                    <span className="block truncate text-xs font-semibold text-fg">{stage.label}</span>
                  </span>
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${active ? TONES.primary.checkOn : "border-line bg-surface text-transparent"}`}>
                    {isFinal ? <Lock className="h-3 w-3" /> : <Check className="h-3 w-3" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-2.5">
            <SwitchCard
              tone="primary"
              label="Third-place match"
              badge={hasSemiFinal ? "Optional" : "Needs SF"}
              description="Uses the two losing semi-finalists."
              checked={value.thirdPlaceMatchEnabled}
              disabled={matchDisabled || !hasSemiFinal}
              onChange={(next) => onChange("thirdPlaceMatchEnabled", next)}
            />
          </div>

          {validation.knockoutInvalid ? (
            <p className="mt-2 rounded-lg border border-danger/35 bg-danger/10 px-2.5 py-1.5 text-xs text-danger" role="alert">
              Final must be selected. Third-place match requires Semi-Final.
            </p>
          ) : null}
        </div>

        <div className="rounded-xl border border-primary/30 bg-surface/55 p-3">
          <p className="text-sm font-semibold text-fg">Fixture format by stage</p>
          <p className="mt-0.5 text-xs text-muted">Choose single-leg or two-legged ties per active stage.</p>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {activeFormatRows.map((row) => {
              const current = getLegFormat(row);
              return (
                <div key={`${row.kind}-${row.id}`} className="rounded-xl border border-line/80 bg-surface/70 p-2.5">
                  <span className="block truncate text-xs font-semibold text-fg">{row.label}</span>
                  <div
                    role="radiogroup"
                    aria-label={`${row.label} fixture format`}
                    className="mt-2 grid grid-cols-2 rounded-lg border border-line bg-bg/40 p-0.5"
                  >
                    {(["single_leg", "two_leg"] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        role="radio"
                        aria-checked={current === fmt}
                        disabled={matchDisabled}
                        onClick={() => setLegFormat(row, fmt)}
                        className={`rounded-md py-1 text-[11px] font-semibold transition-all ${
                          current === fmt ? TONES.primary.checkOn : "text-muted hover:text-fg"
                        } disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        {fmt === "single_leg" ? "Single-leg" : "Two-legged"}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {mode === "edit" && matchRulesLocked ? (
          <LockNote tone="primary" message="Competition format is locked because fixtures already exist." />
        ) : null}
      </ToneGlassSection>

      {/* 3. Auction Settings (Tone: gold) */}
      <ToneGlassSection
        tone="gold"
        icon={<Coins className="h-4.5 w-4.5" />}
        title="Auction settings"
        description="Purse budget, player pool, and squad composition limits."
        aside={<span className={pillClass("gold")}><span className="tabular">{formatInr(totalPurse)}</span></span>}
      >
        <div className="rounded-xl border border-gold/35 bg-surface/75 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label htmlFor="budget-per-team" className="text-xs font-semibold uppercase tracking-wider text-gold">
              Budget per team
            </label>
            <span className="text-xs font-semibold text-muted tabular">
              {formatInr(value.budgetPerTeam)} × {value.seasonTeamCount || 0} teams
            </span>
          </div>
          <div className="mt-2 flex items-center rounded-xl border border-gold/40 bg-bg/40 px-3 focus-within:ring-2 focus-within:ring-gold/25">
            <span className="text-base font-bold text-gold">₹</span>
            <input
              id="budget-per-team"
              type="number"
              min={0}
              max={100000000}
              required
              disabled={auctionDisabled}
              value={value.budgetPerTeam}
              onChange={(e) => onChange("budgetPerTeam", Number(e.target.value))}
              className={`h-10 w-full min-w-0 bg-transparent px-2 text-base font-bold text-fg outline-none tabular disabled:opacity-60 sm:text-lg ${NUM_INPUT_RESET}`}
            />
            <span className="shrink-0 text-[11px] font-semibold text-muted">INR</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Stepper tone="gold" label="Participating teams" hint="2–64" value={value.seasonTeamCount} min={2} max={64} required disabled={auctionDisabled}
            onChange={(n) => onChange("seasonTeamCount", n)} />
          <Stepper tone="gold" label="Player nominations" hint="1–500" value={value.playersCount} min={1} max={500} required disabled={auctionDisabled}
            onChange={(n) => onChange("playersCount", n)} />
        </div>

        <div className="rounded-xl border border-gold/25 bg-surface/55 p-3">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-gold">Squad composition</p>
            <span className="text-[11px] text-muted tabular">
              {value.iconPlayerLimit} Icon · {value.goalkeeperLimit} GK · {openSlots} Open
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stepper tone="gold" label="Squad size" value={value.teamSquadSize} min={1} max={40} required disabled={auctionDisabled}
              onChange={(n) => onChange("teamSquadSize", n)} />
            <Stepper tone="gold" label="Icon limit" value={value.iconPlayerLimit} min={0} max={40} required disabled={auctionDisabled}
              error={value.iconPlayerLimit > value.teamSquadSize ? "Exceeds squad" : undefined}
              onChange={(n) => onChange("iconPlayerLimit", n)} />
            <Stepper tone="gold" label="GK limit" value={value.goalkeeperLimit} min={0} max={40} required disabled={auctionDisabled}
              error={value.goalkeeperLimit > value.teamSquadSize ? "Exceeds squad" : undefined}
              onChange={(n) => onChange("goalkeeperLimit", n)} />
          </div>
          <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-surface">
            <div className={`h-full transition-all ${validation.squadLimitsExceeded ? "bg-danger" : "bg-gold"}`} style={{ width: `${iconPct}%` }} />
            <div className={`h-full transition-all ${validation.squadLimitsExceeded ? "bg-danger/70" : "bg-info"}`} style={{ width: `${gkPct}%` }} />
            <div className="h-full flex-1 bg-primary/35" />
          </div>
          {validation.squadLimitsExceeded ? (
            <p className="mt-2 text-xs text-danger" role="alert">Icon player and goalkeeper limits cannot exceed the squad size.</p>
          ) : null}
        </div>

        {mode === "edit" && auctionLocked ? (
          <LockNote tone="gold" message="Auction settings are locked because auction lots already exist for this season." />
        ) : null}
      </ToneGlassSection>

      {/* 4. Points System (Semantic Scoreboard Tiles) */}
      <section className="rounded-2xl border border-line bg-surface/75 p-3.5 shadow-glass sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TONES.success.chip}`}>
              <Trophy className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-fg">Points system</h3>
              <p className="text-xs text-muted">Points awarded per match outcome.</p>
            </div>
          </div>
          <span className="rounded-full border border-line bg-bg/50 px-2.5 py-1 text-xs font-semibold text-muted tabular">
            W {value.win} · D {value.draw} · L {value.loss}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {POINTS_TILES.map((tile) => {
            const pts = value[tile.key];
            return (
              <div key={tile.key} className={`min-w-0 rounded-2xl border p-3 ${tile.card}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-fg">
                    {tile.label} <span className="font-normal lowercase text-muted">pts</span>
                  </span>
                  <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${tile.badge}`}>{tile.code}</span>
                </div>
                <div className="mt-2.5 grid grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Decrease ${tile.label} points`}
                    disabled={matchDisabled || pts <= 0}
                    onClick={() => onChange(tile.key, Math.max(0, pts - 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface/80 text-muted transition hover:text-fg disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    required
                    disabled={matchDisabled}
                    aria-label={`${tile.label} points`}
                    value={pts}
                    onChange={(e) => onChange(tile.key, Number(e.target.value))}
                    className={`w-full min-w-0 bg-transparent text-center font-display text-2xl font-bold outline-none tabular sm:text-3xl ${tile.valueText} ${NUM_INPUT_RESET}`}
                  />
                  <button
                    type="button"
                    aria-label={`Increase ${tile.label} points`}
                    disabled={matchDisabled}
                    onClick={() => onChange(tile.key, pts + 1)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface/80 text-muted transition hover:text-fg disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Match & Standings Rules (Tone: accent) */}
      <ToneGlassSection
        tone="accent"
        icon={<ShieldCheck className="h-4.5 w-4.5" />}
        title="Match & standings rules"
        description="Match clock defaults, knockout tiebreakers, and standings order."
        aside={
          <span className={pillClass("accent")}>
            <Clock className="h-3 w-3" />
            <span className="tabular">{value.defaultMatchDurationMinutes}m</span>
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-accent/25 bg-surface/55 p-3">
            <Stepper tone="accent" label="Regular match" hint="10–120 even" unit="m" value={value.defaultMatchDurationMinutes}
              min={10} max={120} step={2} required disabled={matchDisabled} error={validation.regularDurationError}
              presets={REGULAR_PRESETS} onChange={(n) => onChange("defaultMatchDurationMinutes", n)} />
          </div>
          <div className="rounded-xl border border-accent/25 bg-surface/55 p-3">
            <Stepper tone="accent" label="Extra Time" hint="Positive even" unit="m" value={value.extraTimeDurationMinutes}
              min={2} step={2} required disabled={matchDisabled} error={validation.extraTimeDurationError}
              presets={EXTRA_TIME_PRESETS} onChange={(n) => onChange("extraTimeDurationMinutes", n)} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <SwitchCard tone="accent" label="Allow Extra Time" badge="Knockout"
            description="Inherited by new knockout fixtures; disabled for group matches."
            checked={value.extraTimeAllowedByDefault} disabled={matchDisabled}
            onChange={(next) => onChange("extraTimeAllowedByDefault", next)} />
          <SwitchCard tone="accent" label="Allow Penalties" badge="Independent"
            description="Can be enabled independently of Extra Time."
            checked={value.penaltyShootoutAllowedByDefault} disabled={matchDisabled}
            onChange={(next) => onChange("penaltyShootoutAllowedByDefault", next)} />
        </div>

        <div className="rounded-xl border border-accent/25 bg-surface/55 p-3">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-fg">Standings tiebreaker priority</h4>
              <p className="text-xs text-muted">Evaluated top-to-bottom. Team name (A–Z) is always last.</p>
            </div>
            <span className={pillClass("accent")}>{value.standingsTieBreakers.length} active</span>
          </div>

          <div className="grid gap-1.5">
            {orderedTieBreakers.map((opt) => {
              const isFinal = opt.key === "teamNameAsc";
              const idx = isFinal ? -1 : movableSelected.indexOf(opt.key);
              const selected = isFinal || idx >= 0;
              const rank = isFinal ? value.standingsTieBreakers.length : idx + 1;

              return (
                <div
                  key={opt.key}
                  className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 transition-all ${
                    isFinal
                      ? "border-dashed border-line bg-surface/40"
                      : selected
                        ? TONES.accent.cardOn
                        : "border-line/70 bg-surface/45 opacity-80"
                  }`}
                >
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold tabular ${selected ? TONES.accent.chipOn : "bg-surface text-muted"}`}>
                    {selected ? `#${rank}` : "—"}
                  </span>

                  <label className={`flex min-w-0 flex-1 items-center gap-2.5 ${isFinal || matchDisabled ? "cursor-default" : "cursor-pointer"}`}>
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-accent"
                      checked={selected}
                      disabled={isFinal || matchDisabled}
                      onChange={() => {
                        if (isFinal) return;
                        updateTieBreakers(selected ? movableSelected.filter((k) => k !== opt.key) : [...movableSelected, opt.key]);
                      }}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-fg">{opt.label}</span>
                      <span className="block text-xs text-muted">{opt.desc}</span>
                    </span>
                  </label>

                  {selected && !isFinal ? (
                    <div className="flex shrink-0 gap-1">
                      <button type="button" aria-label={`Move ${opt.label} up`} disabled={matchDisabled || idx === 0}
                        onClick={() => moveTieBreaker(opt.key, -1)}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg border transition disabled:opacity-30 ${TONES.accent.iconBtn}`}>
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" aria-label={`Move ${opt.label} down`} disabled={matchDisabled || idx === movableSelected.length - 1}
                        onClick={() => moveTieBreaker(opt.key, 1)}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg border transition disabled:opacity-30 ${TONES.accent.iconBtn}`}>
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : isFinal ? (
                    <Lock className="mr-1 h-3.5 w-3.5 shrink-0 text-muted" aria-label="Locked final tiebreaker" />
                  ) : null}
                </div>
              );
            })}
          </div>

          {validation.missingTieBreakers ? (
            <p className="mt-2 text-xs text-danger" role="alert">Select at least one tiebreaker.</p>
          ) : null}
        </div>

        {mode === "edit" && matchRulesLocked ? (
          <LockNote
            tone="warning"
            message={`${matchRulesLockReason ?? "Match and standings rules are locked for this season."} Existing fixtures and historical results are not recalculated.`}
          />
        ) : null}
      </ToneGlassSection>
    </div>
  );
}

type SeasonConfigurationFormProps = Props & {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  submitLabel: string;
  submitDisabled?: boolean;
};

export function SeasonConfigurationForm({
  onSubmit,
  submitLabel,
  submitDisabled = false,
  ...fields
}: SeasonConfigurationFormProps) {
  return (
    <form className="grid gap-4" onSubmit={onSubmit}>
      <SeasonConfigurationFields {...fields} />
      <div className="sticky bottom-0 z-10 flex flex-col gap-2 rounded-2xl border border-line bg-glass-strong/95 px-3.5 py-3 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted">
          {submitDisabled
            ? "Fix highlighted issues before saving."
            : fields.mode === "edit"
              ? "Changes apply only to unlocked sections."
              : "Review settings before creating the season."}
        </p>
        <Button type="submit" className="w-full sm:w-auto" disabled={fields.disabled || submitDisabled}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}