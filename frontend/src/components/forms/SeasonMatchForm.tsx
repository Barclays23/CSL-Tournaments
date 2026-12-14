import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getSeasonMatches } from "@/services/seasonMatchService";
import { Controller, useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Check,
  ChevronDown,
  Clock,
  Hash,
  Info,
  Lock,
  MapPin,
  Minus,
  Plus,
  Save,
  StickyNote,
  Swords,
  Users,
} from "lucide-react";
import { FieldError } from "@/components/forms/FieldError";
import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import type { Season, SeasonTeam } from "@/types/season.types";
import type { SeasonGroup, SeasonMatch, SeasonMatchStage, SeasonMatchWrite } from "@/types/seasonMatch.types";
import { fromDateTimeInput, toDateTimeInput } from "@/utils/formatDate";
import { refId } from "@/utils/refs";
import { seasonMatchFormSchema, type SeasonMatchFormInput, type SeasonMatchFormValues } from "@/schemas/seasonMatch.schema";
import type { Venue } from "@/types/venue.types";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import {
  ICONS,
  TONES,
  ToneGlassSection,
  ToneIcon,
  fieldClass as toneFieldClass,
  pillClass,
  type Tone,
} from "@/components/ui/Tones";

const STAGES: Array<{ value: SeasonMatchStage; label: string }> = [
  { value: "group", label: "Group Stage" },
  { value: "round_of_16", label: "Round of 16" },
  { value: "quarter_final", label: "Quarter-Final" },
  { value: "semi_final", label: "Semi-Final" },
  { value: "third_place", label: "3rd Place Playoff" },
  { value: "final", label: "Final" },
];

type SeasonMatchFormField =
  | "matchNumber"
  | "roundNumber"
  | "legNumber"
  | "tieRef"
  | "stage"
  | "groupRef"
  | "kickoffAt"
  | "venueRef"
  | "homeSeasonTeamRef"
  | "awaySeasonTeamRef"
  | "notes"
  | "matchDurationMinutes";

const FORM_FIELD_NAMES: readonly SeasonMatchFormField[] = [
  "matchNumber",
  "roundNumber",
  "legNumber",
  "tieRef",
  "stage",
  "groupRef",
  "kickoffAt",
  "venueRef",
  "homeSeasonTeamRef",
  "awaySeasonTeamRef",
  "notes",
  "matchDurationMinutes",
];

function isSeasonMatchFormField(field: string): field is SeasonMatchFormField {
  return (FORM_FIELD_NAMES as readonly string[]).includes(field);
}

function getDefaultValues(match?: SeasonMatch | null, season?: Season | null): SeasonMatchFormInput {
  const existingVenueRef = match?.venueRef;
  return {
    matchNumber: match?.matchNumber ?? "",
    roundNumber: match?.roundNumber ?? 1,
    legNumber: match?.legNumber ?? 1,
    tieRef: match?.tieRef ?? "",
    stage: (match?.stage ?? "") as SeasonMatchFormInput["stage"],
    groupRef: match?.groupRef ?? "",
    kickoffAt: match ? toDateTimeInput(match.kickoffAt) : "",
    venueRef: existingVenueRef && typeof existingVenueRef === "object" ? existingVenueRef._id : existingVenueRef ?? "",
    homeSeasonTeamRef: refId(match?.homeSeasonTeamRef) ?? "",
    awaySeasonTeamRef: refId(match?.awaySeasonTeamRef) ?? "",
    notes: match?.notes ?? "",
    matchDurationMinutes: match?.matchDurationMinutes ?? season?.matchRules?.defaultMatchDurationMinutes ?? 30,
    extraTimeIsAllowed: match?.tieBreakingRules.extraTime.isAllowed ?? season?.matchRules?.extraTime.isAllowedByDefault ?? false,
    extraTimeDurationMinutes: match?.tieBreakingRules.extraTime.durationMinutes ?? season?.matchRules?.extraTime.defaultDurationMinutes ?? 10,
    penaltyShootoutIsAllowed: match?.tieBreakingRules.penaltyShootout.isAllowed ?? season?.matchRules?.penaltyShootout.isAllowedByDefault ?? false,
  };
}

const EMPTY_FORM_VALUES = getDefaultValues(null);

/* ────────────────────────────────────────────────────────────────────────────
 * Colour roles (full class strings so Tailwind can detect them)
 *   • every form-field label  → gold   (same in every section)
 *   • every section heading   → accent (same in every section)
 * Section border / background / icon chip / inputs still follow each section's
 * own tone from TONES.
 * ──────────────────────────────────────────────────────────────────────────── */
const LABEL_COLOR = "[&_label]:text-gold [&_label]:font-semibold [&_label]:text-sm";
const HEADING_COLOR = "[&_h3]:text-accent";
const SECTION_BASE = `${LABEL_COLOR} ${HEADING_COLOR} min-w-0`;

/** Extra emphasis for a field that has a value. */
const FILLED_RING: Record<Tone, string> = {
  info: "ring-2 ring-info/45 font-semibold",
  gold: "ring-2 ring-gold/45 font-semibold",
  primary: "ring-2 ring-primary/45 font-semibold",
  success: "ring-2 ring-success/45 font-semibold",
  accent: "ring-2 ring-accent/45 font-semibold",
};

const FOCUS_WITHIN: Record<Tone, string> = {
  info: "focus-within:ring-2 focus-within:ring-info/45",
  gold: "focus-within:ring-2 focus-within:ring-gold/45",
  primary: "focus-within:ring-2 focus-within:ring-primary/45",
  success: "focus-within:ring-2 focus-within:ring-success/45",
  accent: "focus-within:ring-2 focus-within:ring-accent/45",
};

const has = (value: unknown) => String(value ?? "").trim() !== "";

/** Input / Select / Textarea class: the section's tone, plus a ring + bold text once it has a value. */
const inputClass = (tone: Tone, filled: boolean, extra = "") =>
  toneFieldClass(tone, `w-full min-w-0 max-w-full ${filled ? FILLED_RING[tone] : ""} ${extra}`);

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/* ────────────────────────────────────────────────────────────────────────────
 * Images (Cloudinary strings)
 * ──────────────────────────────────────────────────────────────────────────── */

const CLOUD_NAME = import.meta.env?.VITE_CLOUDINARY_CLOUD_NAME as string | undefined;

/**
 * Accepts a full Cloudinary URL or a bare public id.
 *  - full URL      → a delivery transform is injected after /upload/
 *  - public id     → built with VITE_CLOUDINARY_CLOUD_NAME
 */
function cloudinaryUrl(src: string | null | undefined, transform: string): string | undefined {
  const value = typeof src === "string" ? src.trim() : "";
  if (!value) return undefined;
  if (value.startsWith("data:")) return value;
  if (/^https?:\/\//i.test(value)) {
    return value.includes("res.cloudinary.com") && value.includes("/upload/")
      ? value.replace("/upload/", `/upload/${transform}/`)
      : value;
  }
  if (!CLOUD_NAME) return undefined;
  return `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/${transform}/${value.replace(/^\/+/, "")}`;
}

const asStr = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);
const asRecord = (value: unknown) =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;

/** Team logo from a SeasonTeam. Adjust the keys here if your type names it differently. */
function teamLogoOf(team?: SeasonTeam | null): string | undefined {
  if (!team) return undefined;
  const record = asRecord(team);
  const nested = asRecord(record?.teamRef);
  const raw =
    asStr(record?.logo) ?? asStr(record?.logoUrl) ?? asStr(record?.image) ??
    asStr(nested?.logo) ?? asStr(nested?.logoUrl) ?? asStr(nested?.image);
  return cloudinaryUrl(raw, "c_fit,w_160,h_160,f_auto,q_auto");
}

const venueThumbOf = (venue?: Venue | null) =>
  cloudinaryUrl(venue?.image as string | undefined, "c_fill,w_96,h_96,f_auto,q_auto");
const venueBannerOf = (venue?: Venue | null) =>
  cloudinaryUrl(venue?.image as string | undefined, "c_fill,w_900,h_360,f_auto,q_auto");

/** Round / square image with an initials fallback when the image is missing or fails to load. */
function MediaThumb({
  src,
  name,
  shape = "circle",
  className = "h-9 w-9",
  placeholder,
}: {
  src?: string;
  name: string;
  shape?: "circle" | "square";
  className?: string;
  placeholder?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const round = shape === "circle";
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden border border-line bg-surface/70 font-display text-xs text-muted ${
        round ? "rounded-full" : "rounded-xl"
      } ${className}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={name ? `${name} ${round ? "logo" : "photo"}` : ""}
          loading="lazy"
          onError={() => setFailed(true)}
          className={round ? "h-full w-full object-contain p-1" : "h-full w-full object-cover"}
        />
      ) : (
        placeholder ?? (initialsOf(name) || "?")
      )}
    </span>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
 * Small building blocks
 * ──────────────────────────────────────────────────────────────────────────── */

/** Selectable tiles (radio semantics). The chosen tile is filled with its tone and shows a check. */
function ChoiceTiles({
  tone,
  options,
  value,
  onChange,
  disabled,
  label,
  className = "grid-cols-2 @lg:grid-cols-3",
}: {
  tone: Tone;
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  label: string;
  className?: string;
}) {
  const t = TONES[tone];
  return (
    <div role="radiogroup" aria-label={label} className={`grid min-w-0 gap-2 ${className}`}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`flex min-w-0 items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-left text-sm font-semibold transition-all duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
              on ? `${t.cardOn} text-fg shadow-glass` : `${t.cardOff} text-muted hover:text-fg`
            }`}
          >
            <span className="min-w-0 wrap-break-word">{option.label}</span>
            <span
              aria-hidden="true"
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all ${
                on ? t.checkOn : "border-line bg-transparent text-transparent"
              }`}
            >
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** − [ value ] + counter. Replaces plain number inputs. */
function Stepper({
  tone,
  id,
  value,
  onChange,
  onBlur,
  inputRef,
  min,
  max,
  step = 1,
  suffix,
  prefix,
  big = false,
  disabled,
  readOnly,
  invalid,
  placeholder,
}: {
  tone: Tone;
  id?: string;
  value: unknown;
  onChange: (next: string) => void;
  onBlur?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  min: number;
  max?: number;
  step?: number;
  suffix?: string;
  prefix?: string;
  big?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  placeholder?: string;
}) {
  const t = TONES[tone];
  const filled = has(value);
  const locked = Boolean(disabled || readOnly);

  const bump = (direction: 1 | -1) => {
    const current = Number(value);
    if (!has(value) || !Number.isFinite(current)) {
      onChange(String(min));
      return;
    }
    const next = current + direction * step;
    const clamped = Math.max(min, max === undefined ? next : Math.min(max, next));
    onChange(String(clamped));
  };

  const roundBtn = `flex shrink-0 items-center justify-center rounded-xl border transition-all active:scale-90 disabled:cursor-not-allowed disabled:opacity-40 ${t.iconBtn} ${
    big ? "h-11 w-11" : "h-9 w-9"
  }`;

  return (
    <div
      className={`flex min-w-0 items-center gap-2 rounded-2xl border p-1.5 transition-all duration-200 ${
        filled ? `${t.cardOn} ${FILLED_RING[tone]}` : t.cardOff
      } ${FOCUS_WITHIN[tone]}`}
    >
      <button type="button" aria-label="Decrease" disabled={locked} onClick={() => bump(-1)} className={roundBtn}>
        <Minus className="h-4 w-4" strokeWidth={2.5} />
      </button>

      <div className="flex min-w-0 flex-1 items-baseline justify-center gap-1">
        {prefix ? <span className={`font-display ${big ? "text-2xl" : "text-lg"} ${t.text}`}>{prefix}</span> : null}
        <input
          id={id}
          ref={inputRef}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={step}
          value={value === undefined || value === null ? "" : String(value)}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={invalid || undefined}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          className={`min-w-0 w-full max-w-24 bg-transparent text-center font-display tabular-nums text-fg outline-none [appearance:textfield] placeholder:text-faint [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
            big ? "text-3xl" : "text-xl"
          }`}
        />
        {suffix ? <span className="shrink-0 text-xs font-semibold text-muted">{suffix}</span> : null}
      </div>

      <button type="button" aria-label="Increase" disabled={locked} onClick={() => bump(1)} className={roundBtn}>
        <Plus className="h-4 w-4" strokeWidth={2.5} />
      </button>
    </div>
  );
}

/** One half of the fixture "ticket": label on top, big number, round − / + buttons. */
function NumberTile({
  tone,
  id,
  label,
  prefix,
  value,
  onChange,
  onBlur,
  inputRef,
  min,
  max,
  disabled,
  invalid,
  required,
}: {
  tone: Tone;
  id: string;
  label: string;
  prefix: string;
  value: unknown;
  onChange: (next: string) => void;
  onBlur?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  min: number;
  max?: number;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
}) {
  const t = TONES[tone];
  const bump = (direction: 1 | -1) => {
    const current = Number(value);
    if (!has(value) || !Number.isFinite(current)) {
      onChange(String(min));
      return;
    }
    const next = current + direction;
    onChange(String(Math.max(min, max === undefined ? next : Math.min(max, next))));
  };
  const btn = `flex h-8 w-12 items-center justify-center rounded-full border transition-all active:scale-90 disabled:cursor-not-allowed disabled:opacity-40 ${t.iconBtn}`;
  return (
    <div className="grid min-w-0 justify-items-center gap-1 p-3 sm:p-4">
      <label htmlFor={id} className="text-center leading-tight">
        {label}
        {required ? <span aria-hidden="true" className="ml-1 text-danger">*</span> : null}
      </label>
      <div className="flex items-baseline justify-center gap-1">
        <span className={`font-display text-2xl ${t.text}`}>{prefix}</span>
        <input
          id={id}
          ref={inputRef}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value === undefined || value === null ? "" : String(value)}
          placeholder="–"
          disabled={disabled}
          aria-invalid={invalid || undefined}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          className="w-20 bg-transparent text-center font-display text-4xl tabular-nums text-fg outline-none [appearance:textfield] placeholder:text-faint [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      </div>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={`Decrease ${label}`} disabled={disabled} onClick={() => bump(-1)} className={btn}>
          <Minus className="h-4 w-4" strokeWidth={2.5} />
        </button>
        <button type="button" aria-label={`Increase ${label}`} disabled={disabled} onClick={() => bump(1)} className={btn}>
          <Plus className="h-4 w-4" strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}

/** Quick preset chips + a stepper, for durations. */
function DurationPicker({
  tone,
  value,
  onChange,
  onBlur,
  inputRef,
  presets,
  min,
  max,
  step = 2,
  readOnly,
  invalid,
}: {
  tone: Tone;
  value: unknown;
  onChange: (next: string) => void;
  onBlur?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  presets: number[];
  min: number;
  max?: number;
  step?: number;
  readOnly?: boolean;
  invalid?: boolean;
}) {
  const t = TONES[tone];
  const current = Number(value);
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap gap-1.5">
        {presets.map((preset) => {
          const on = has(value) && current === preset;
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={on}
              disabled={readOnly}
              onClick={() => onChange(String(preset))}
              className={`rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                on ? `${t.cardOn} ${t.text}` : `${t.cardOff} text-muted hover:text-fg`
              }`}
            >
              {preset} min
            </button>
          );
        })}
      </div>
      <Stepper
        tone={tone}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        inputRef={inputRef}
        min={min}
        max={max}
        step={step}
        suffix="min"
        readOnly={readOnly}
        invalid={invalid}
      />
    </div>
  );
}

/** Bare switch row (no border); put it inside a tinted card. */
function SwitchRow({
  tone,
  checked,
  onChange,
  title,
  hint,
}: {
  tone: Tone;
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  hint: string;
}) {
  const t = TONES[tone];
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full min-w-0 items-center justify-between gap-4 text-left"
    >
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-fg">{title}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 ${
          checked ? t.checkOn : "border-line bg-surface"
        }`}
      >
        <span
          className={`absolute left-0.5 h-[18px] w-[18px] rounded-full shadow-sm transition-transform duration-200 ${
            checked ? "translate-x-5 bg-white" : "translate-x-0 bg-muted"
          }`}
        />
      </span>
    </button>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
 * Picker with images in the options (teams, venues)
 * The list opens inline (not as a floating popover) so the glass sections'
 * overflow-hidden never clips it.
 * ──────────────────────────────────────────────────────────────────────────── */

type PickerOption = {
  value: string;
  label: string;
  sub?: string;
  image?: string;
  disabled?: boolean;
};

function RichPicker({
  tone,
  id,
  value,
  onChange,
  onBlur,
  options,
  placeholder,
  disabled,
  invalid,
  shape = "circle",
}: {
  tone: Tone;
  id?: string;
  value: string;
  onChange: (next: string) => void;
  onBlur?: () => void;
  options: PickerOption[];
  placeholder: string;
  disabled?: boolean;
  invalid?: boolean;
  shape?: "circle" | "square";
}) {
  const t = TONES[tone];
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        onBlur?.();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onBlur]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  return (
    <div ref={rootRef} onClick={(event) => event.preventDefault()} className="grid min-w-0 gap-2">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        className={`${inputClass(tone, Boolean(selected), "flex items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-50")}`}
      >
        {selected ? (
          <MediaThumb src={selected.image} name={selected.label} shape={shape} className="h-7 w-7" />
        ) : null}
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${selected ? "text-fg" : "text-faint"}`}>
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform duration-200 ${t.text} ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="listbox"
          className={`grid max-h-64 gap-1 overflow-y-auto rounded-2xl border bg-glass-strong p-1.5 shadow-glass backdrop-blur-xl ${t.divider}`}
        >
          <button
            type="button"
            role="option"
            aria-selected={!value}
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
            className="rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-faint transition-colors hover:bg-glass hover:text-fg"
          >
            {placeholder}
          </button>
          {options.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-muted">Nothing to choose from yet.</p>
          ) : null}
          {options.map((option) => {
            const on = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={on}
                disabled={option.disabled}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                  onBlur?.();
                }}
                className={`flex min-w-0 items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  on ? `${t.chipOn} font-semibold` : "text-fg hover:bg-glass"
                }`}
              >
                <MediaThumb src={option.image} name={option.label} shape={shape} className="h-9 w-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{option.label}</span>
                  {option.sub ? <span className="block truncate text-xs font-normal text-muted">{option.sub}</span> : null}
                </span>
                {on ? <Check className="h-4 w-4 shrink-0" strokeWidth={3} aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
 * Kick-off picker: a week strip + an hour/minute dial instead of a calendar
 * Value format matches <input type="datetime-local">: YYYY-MM-DDTHH:mm
 * ──────────────────────────────────────────────────────────────────────────── */

const pad = (n: number) => String(n).padStart(2, "0");

function parseLocal(value: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value || "");
  if (!m) return null;
  return { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5] };
}

const composeLocal = (y: number, mo: number, d: number, h: number, mi: number) =>
  `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}`;

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

const formatTime = (h: number, mi: number) => `${h % 12 || 12}:${pad(mi)} ${h >= 12 ? "PM" : "AM"}`;

const navBtn = (t: (typeof TONES)[Tone]) =>
  `flex h-7 w-7 items-center justify-center rounded-lg border transition-all active:scale-90 disabled:cursor-not-allowed disabled:opacity-40 ${t.iconBtn}`;

/** Month grid. Any month or year can be reached, past dates included. */
function CalendarPanel({
  tone,
  selectedKey,
  onPick,
  disabled,
}: {
  tone: Tone;
  selectedKey: string;
  onPick: (date: Date) => void;
  disabled?: boolean;
}) {
  const t = TONES[tone];
  const [view, setView] = useState(() => {
    if (selectedKey) {
      const [y, m] = selectedKey.split("-").map(Number);
      return { y, m: m - 1 };
    }
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() };
  });

  useEffect(() => {
    if (!selectedKey) return;
    const [y, m] = selectedKey.split("-").map(Number);
    setView((prev) => (prev.y === y && prev.m === m - 1 ? prev : { y, m: m - 1 }));
  }, [selectedKey]);

  const go = (months: number) => {
    const next = new Date(view.y, view.m + months, 1);
    setView({ y: next.getFullYear(), m: next.getMonth() });
  };

  const lead = new Date(view.y, view.m, 1).getDay();
  const rows = Math.ceil((lead + new Date(view.y, view.m + 1, 0).getDate()) / 7);
  const cells = Array.from({ length: rows * 7 }, (_, i) => new Date(view.y, view.m, 1 - lead + i));
  const todayKey = dayKey(new Date());

  return (
    <div className="mx-auto grid w-full max-w-[15rem] gap-1.5">
      <div className="flex items-center justify-between gap-1">
        <div className="flex gap-1">
          <button type="button" aria-label="Previous year" disabled={disabled} onClick={() => go(-12)} className={navBtn(t)}>
            <ChevronsLeft className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Previous month" disabled={disabled} onClick={() => go(-1)} className={navBtn(t)}>
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
        <p className="min-w-0 truncate text-center font-display text-sm text-fg">
          {new Date(view.y, view.m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
        </p>
        <div className="flex gap-1">
          <button type="button" aria-label="Next month" disabled={disabled} onClick={() => go(1)} className={navBtn(t)}>
            <ChevronRight className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Next year" disabled={disabled} onClick={() => go(12)} className={navBtn(t)}>
            <ChevronsRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-muted" aria-hidden="true">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i}>{d}</span>)}
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((date) => {
          const key = dayKey(date);
          const on = key === selectedKey;
          const inMonth = date.getMonth() === view.m;
          return (
            <button
              key={date.getTime()}
              type="button"
              aria-pressed={on}
              aria-label={date.toLocaleDateString(undefined, { dateStyle: "full" })}
              disabled={disabled}
              onClick={() => onPick(date)}
              className={`h-7 rounded-lg border text-xs font-semibold tabular-nums transition-all active:scale-90 disabled:cursor-not-allowed disabled:opacity-50 ${
                on
                  ? `${t.checkOn} shadow-glass`
                  : key === todayKey
                    ? `border-gold/60 ${t.text} hover:bg-glass`
                    : `border-transparent hover:bg-glass ${inMonth ? "text-fg" : "text-faint/60"}`
              }`}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            const now = new Date();
            setView({ y: now.getFullYear(), m: now.getMonth() });
            onPick(now);
          }}
          className={`rounded-full border px-3 py-1 text-xs font-semibold transition-all active:scale-95 disabled:opacity-40 ${t.iconBtn}`}
        >
          Today
        </button>
      </div>
    </div>
  );
}

type KickoffPhase = "date" | "hour" | "minute" | "period" | "closed";

/**
 * Analog clock, one step at a time: hour → minute → AM/PM.
 * Releasing the dial moves on to the next step; choosing AM/PM closes the picker.
 */
function ClockPanel({
  tone,
  phase,
  setPhase,
  hour24,
  minute,
  onChange,
  disabled,
}: {
  tone: Tone;
  phase: "hour" | "minute" | "period";
  setPhase: (next: KickoffPhase) => void;
  hour24: number | null;
  minute: number | null;
  onChange: (hour24: number, minute: number) => void;
  disabled?: boolean;
}) {
  const t = TONES[tone];
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const latest = useRef<{ read: (x: number, y: number) => void; finish: () => void }>({
    read: () => {},
    finish: () => {},
  });

  const isSet = hour24 !== null;
  const h24 = hour24 ?? 16;
  const mi = minute ?? 0;
  const hour12 = h24 % 12 || 12;
  const isPM = h24 >= 12;
  const R = 86;

  const setPeriod = (pm: boolean) => onChange((h24 % 12) + (pm ? 12 : 0), mi);
  const armed = useRef(false); // true only after a fresh press on an AM/PM button

  // Re-created on every render so it always sees the current step and time.
  latest.current = {
    read: (clientX, clientY) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = clientX - (rect.left + rect.width / 2);
      const y = clientY - (rect.top + rect.height / 2);
      let angle = (Math.atan2(x, -y) * 180) / Math.PI;
      if (angle < 0) angle += 360;
      if (phase === "hour") {
        const pos = Math.round(angle / 30) % 12;
        onChange(((pos === 0 ? 12 : pos) % 12) + (isPM ? 12 : 0), mi);
      } else if (phase === "minute") {
        onChange(h24, Math.round(angle / 6) % 60);
      }
    },
    finish: () => {
      if (!dragging.current) return;
      dragging.current = false;
      setPhase(phase === "hour" ? "minute" : "period");
    },
  };

  // Window-level listeners: the step always advances on release, wherever the pointer ends up.
  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (dragging.current) latest.current.read(event.clientX, event.clientY);
    };
    const up = () => latest.current.finish();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  const angle = (((phase === "hour" ? (hour12 % 12) * 30 : mi * 6)) * Math.PI) / 180;
  const hx = 120 + R * Math.sin(angle);
  const hy = 120 - R * Math.cos(angle);
  const offDial = phase === "minute" && mi % 5 !== 0;

  const seg = (on: boolean) =>
    `rounded-xl border px-2 py-0.5 font-display text-2xl tabular-nums transition-all disabled:opacity-50 ${
      on ? `${t.cardOn} ${t.text}` : "border-transparent text-fg hover:bg-glass"
    }`;

  const hint =
    phase === "hour" ? "Select the hour" : phase === "minute" ? "Select the minute" : "Select AM or PM";

  return (
    <div className="mx-auto grid w-full max-w-[13rem] gap-1.5">
      <div className={`flex items-center justify-center ${isSet ? "" : "opacity-60"}`}>
        <button type="button" disabled={disabled} onClick={() => setPhase("hour")} className={seg(phase === "hour")} aria-label="Set hour">
          {pad(hour12)}
        </button>
        <span className="font-display text-2xl text-muted" aria-hidden="true">:</span>
        <button type="button" disabled={disabled} onClick={() => setPhase("minute")} className={seg(phase === "minute")} aria-label="Set minute">
          {pad(mi)}
        </button>
        <button type="button" disabled={disabled} onClick={() => setPhase("period")} className={`${seg(phase === "period")} ml-1 text-xl`} aria-label="Set AM or PM">
          {isPM ? "PM" : "AM"}
        </button>
      </div>

      {phase === "period" ? (
        <div className="grid grid-cols-2 gap-2 py-1">
          {([false, true] as const).map((pm) => (
            <button
              key={String(pm)}
              type="button"
              disabled={disabled}
              aria-pressed={isPM === pm}
              onPointerDown={() => {
                armed.current = true;
              }}
              onKeyDown={() => {
                armed.current = true;
              }}
              onClick={() => {
                if (!armed.current) return;
                armed.current = false;
                setPeriod(pm);
                setPhase("closed");
              }}
              className={`rounded-2xl border py-8 font-display text-2xl transition-all active:scale-95 disabled:opacity-50 ${
                isPM === pm ? `${t.checkOn} shadow-glass` : `${t.cardOff} text-muted hover:text-fg`
              }`}
            >
              {pm ? "PM" : "AM"}
            </button>
          ))}
        </div>
      ) : (
        <svg
          ref={svgRef}
          viewBox="0 0 240 240"
          role="slider"
          aria-label={phase === "hour" ? "Hour" : "Minute"}
          aria-valuenow={phase === "hour" ? hour12 : mi}
          className={`mx-auto h-auto w-full max-w-[160px] touch-none select-none ${disabled ? "opacity-50" : "cursor-pointer"}`}
          onPointerDown={(event) => {
            if (disabled) return;
            event.preventDefault();
            dragging.current = true;
            latest.current.read(event.clientX, event.clientY);
          }}
        >
          <circle cx="120" cy="120" r="116" className="fill-surface/70 stroke-gold/30" strokeWidth="2" />
          <line x1="120" y1="120" x2={hx} y2={hy} className="stroke-gold" strokeWidth="2.5" />
          <circle cx={hx} cy={hy} r={offDial ? 6 : 21} className="fill-gold" />
          <circle cx="120" cy="120" r="4" className="fill-gold" />
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i * 30 * Math.PI) / 180;
            const n = phase === "hour" ? (i === 0 ? 12 : i) : i * 5;
            const on = phase === "hour" ? n === hour12 : n === mi;
            return (
              <text
                key={i}
                x={120 + R * Math.sin(a)}
                y={120 - R * Math.cos(a)}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="19"
                pointerEvents="none"
                className={`font-display ${on ? "fill-gold-fg" : "fill-fg"}`}
              >
                {phase === "hour" ? n : pad(n)}
              </text>
            );
          })}
        </svg>
      )}
      <p className="text-center text-xs font-semibold text-muted">{hint}</p>
    </div>
  );
}

/**
 * Kick-off picker flow: date → hour → minute → AM/PM → closed.
 * The two summary tiles always show the current choice; tap one to reopen it.
 */
function KickoffPicker({
  tone,
  value,
  onChange,
  phase,
  setPhase,
  disabled,
  invalid,
}: {
  tone: Tone;
  value: string;
  onChange: (next: string) => void;
  phase: KickoffPhase;
  setPhase: (next: KickoffPhase) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const t = TONES[tone];
  const parsed = parseLocal(value);
  const selectedKey = parsed ? `${parsed.y}-${parsed.mo}-${parsed.d}` : "";

  const pickDay = (date: Date) => {
    onChange(composeLocal(date.getFullYear(), date.getMonth() + 1, date.getDate(), parsed?.h ?? 16, parsed?.mi ?? 0));
    setPhase("hour");
  };
  const pickTime = (h: number, m: number) => {
    const now = new Date();
    const base = parsed ?? { y: now.getFullYear(), mo: now.getMonth() + 1, d: now.getDate() };
    onChange(composeLocal(base.y, base.mo, base.d, h, m));
  };

  const dateText = parsed
    ? new Date(parsed.y, parsed.mo - 1, parsed.d).toLocaleDateString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Pick a date";
  const timeText = parsed ? formatTime(parsed.h, parsed.mi) : "Pick a time";
  const timeOpen = phase === "hour" || phase === "minute" || phase === "period";

  const tabBtn = (on: boolean) =>
    `flex min-w-0 items-center gap-2 rounded-2xl border p-2 text-left transition-all ${
      on ? `${t.cardOn} shadow-glass` : `${t.cardOff} hover:text-fg`
    }`;

  return (
    <div
      role="group"
      aria-label="Kick-off date and time"
      // FormField wraps its children in a <label>: without this, a click on the dial (not a button)
      // is forwarded to the first button inside it (the Date tile) and flips the picker back.
      onClick={(event) => event.preventDefault()}
      className={`grid min-w-0 gap-2 rounded-2xl border p-2.5 ${t.cardOff} ${invalid ? "ring-2 ring-danger/50" : ""}`}
    >
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2">
        <button type="button" aria-pressed={phase === "date"} disabled={disabled} onClick={() => setPhase(phase === "date" ? "closed" : "date")} className={tabBtn(phase === "date")}>
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${t.chip}`}>
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-[10px] font-semibold text-muted">Date</span>
            <span className={`block truncate font-display text-sm ${parsed ? "text-fg" : "text-faint"}`}>{dateText}</span>
          </span>
        </button>
        <button type="button" aria-pressed={timeOpen} disabled={disabled} onClick={() => setPhase(timeOpen ? "closed" : "hour")} className={tabBtn(timeOpen)}>
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${t.chip}`}>
            <Clock className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-[10px] font-semibold text-muted">Time</span>
            <span className={`block truncate font-display text-sm ${parsed ? "text-fg" : "text-faint"}`}>{timeText}</span>
          </span>
        </button>
      </div>

      {phase === "date" ? (
        <CalendarPanel tone={tone} selectedKey={selectedKey} onPick={pickDay} disabled={disabled} />
      ) : timeOpen ? (
        <ClockPanel
          tone={tone}
          phase={phase}
          setPhase={setPhase}
          hour24={parsed ? parsed.h : null}
          minute={parsed ? parsed.mi : null}
          onChange={pickTime}
          disabled={disabled}
        />
      ) : null}
    </div>
  );
}

/** Wide venue photo shown under the venue picker. */
function VenueBanner({ venue }: { venue: Venue }) {
  const src = venueBannerOf(venue);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return null;
  return (
    <div className="relative h-36 overflow-hidden rounded-2xl border border-gold/40 shadow-glass">
      <img src={src} alt={`${venue.name} photo`} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 p-3 text-white">
        <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="min-w-0 truncate font-display text-sm">
          {venue.name}
          {venue.location ? <span className="font-sans font-normal text-white/80"> · {venue.location}</span> : null}
        </p>
      </div>
    </div>
  );
}

/** One team card: logo + full name on top, the picker underneath. */
function TeamSlot({
  side,
  name,
  logo,
  children,
}: {
  side: "home" | "away";
  name: string;
  logo?: string;
  children: ReactNode;
}) {
  const t = TONES.primary;
  const filled = Boolean(name);
  return (
    <div
      className={`relative min-w-0 overflow-hidden rounded-2xl border p-3 transition-all duration-300 sm:p-4 ${
        filled ? `${t.cardOn} shadow-glass` : t.cardOff
      }`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 from-primary/25 via-transparent to-transparent ${
          side === "home" ? "bg-gradient-to-br" : "bg-gradient-to-bl"
        }`}
      />
      <div className="relative grid gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <MediaThumb
            src={logo}
            name={name}
            shape="circle"
            className={`h-14 w-14 text-base ${filled ? "" : "border-dashed border-primary/40 bg-primary/5"}`}
            placeholder={name ? undefined : <span className="text-success"><ToneIcon d={ICONS.shield} /></span>}
          />
          <div className="min-w-0 flex-1">
            <p className={`text-xs font-semibold ${t.text}`}>{side === "home" ? "Home side" : "Away side"}</p>
            <p className={`wrap-break-word font-display text-base leading-snug ${filled ? "text-fg" : "text-faint"}`}>
              {name || "Not selected yet"}
            </p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

const NOTE_PROMPTS = ["Referee:", "Kit colours:", "Special instructions:"];

export function SeasonMatchForm({
  season,
  seasonTeams,
  groups,
  venues,
  match,
  submitting,
  onSubmit,
}: {
  season: Season | null | undefined;
  seasonTeams: SeasonTeam[];
  groups: SeasonGroup[];
  venues: Venue[];
  match?: SeasonMatch | null;
  submitting: boolean;
  onSubmit: (values: SeasonMatchWrite) => Promise<void>;
}) {
  const defaultValues = useMemo(() => getDefaultValues(match, season), [match, season]);
  const {
    control,
    register,
    handleSubmit,
    getValues,
    setValue,
    reset,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<SeasonMatchFormInput, unknown, SeasonMatchFormValues>({
    resolver: zodResolver(seasonMatchFormSchema),
    defaultValues,
    mode: "onBlur",
    reValidateMode: "onChange",
    shouldFocusError: true,
  });

  useEffect(() => {
    reset(defaultValues);
  }, [defaultValues, reset]);

  const fixtureLocked = Boolean(match?.actualStartedAt);
  const stage = useWatch({ control, name: "stage" });
  const groupRef = useWatch({ control, name: "groupRef" }) ?? "";
  const homeTeamRef = useWatch({ control, name: "homeSeasonTeamRef" }) ?? "";
  const awayTeamRef = useWatch({ control, name: "awaySeasonTeamRef" }) ?? "";
  const legNumber = useWatch({ control, name: "legNumber" }) ?? 1;
  const selectedTieRef = useWatch({ control, name: "tieRef" }) ?? "";
  const kickoffValue = useWatch({ control, name: "kickoffAt" }) ?? "";
  const venueValue = useWatch({ control, name: "venueRef" }) ?? "";
  const matchNumberValue = useWatch({ control, name: "matchNumber" });
  const roundNumberValue = useWatch({ control, name: "roundNumber" });
  const durationValue = useWatch({ control, name: "matchDurationMinutes" });
  const extraAllowed = Boolean(useWatch({ control, name: "extraTimeIsAllowed" }));
  const penaltyAllowed = Boolean(useWatch({ control, name: "penaltyShootoutIsAllowed" }));
  const notesValue = String(useWatch({ control, name: "notes" }) ?? "");
  const fixtureFormat = stage === "group"
    ? season?.fixtureFormats?.groupStage ?? (season?.homeAndAwayFixtures ? "two_leg" : "single_leg")
    : stage === "third_place" ? season?.fixtureFormats?.thirdPlace ?? "single_leg"
    : season?.fixtureFormats?.knockoutStages?.[stage as keyof NonNullable<Season["fixtureFormats"]>["knockoutStages"]] ?? "single_leg";
  const usesTwoLegs = fixtureFormat === "two_leg";

  // Kick-off picker step: date → hour → minute → period → closed. Lives here so it survives picker re-renders.
  const [kickoffPhase, setKickoffPhase] = useState<KickoffPhase>(() => (match?.kickoffAt ? "closed" : "date"));
  useEffect(() => {
    if (!kickoffValue) setKickoffPhase("date");
  }, [kickoffValue]);

  const stageFixturesQuery = useServiceQuery(
    () => getSeasonMatches(season!._id, { page: 1, limit: 60, stage: stage as SeasonMatchStage }),
    [season?._id, stage],
    Boolean(season?._id && stage && stage !== "group"),
  );
  const stageFixtures = stageFixturesQuery.data?.data ?? [];

  useEffect(() => {
    if (stage === "group") {
      setValue("extraTimeIsAllowed", false, { shouldValidate: true });
      setValue("penaltyShootoutIsAllowed", false, { shouldValidate: true });
    }
  }, [stage, setValue]);

  const eligibleTeams = useMemo(
    () => seasonTeams.filter((team) => ["registered", "active"].includes(team.status)),
    [seasonTeams],
  );
  const alreadyAssignedTeamIds = useMemo(() => {
    if (!stage || stage === "group") return new Set<string>();
    return new Set(stageFixtures
      .filter((fixture) => fixture.stage === stage && fixture._id !== match?._id && !(legNumber === 2 && selectedTieRef && fixture.tieRef === selectedTieRef))
      .flatMap((fixture) => [
        refId(fixture.homeSeasonTeamRef),
        refId(fixture.awaySeasonTeamRef),
      ])
      .filter((teamId): teamId is string => Boolean(teamId)));
  }, [legNumber, match?._id, selectedTieRef, stage, stageFixtures]);

  const selectableTeams = useMemo(
    () => stage === "group"
      ? eligibleTeams.filter((team) => team.groupRef === groupRef && Boolean(groupRef))
      : eligibleTeams.filter((team) =>
          !alreadyAssignedTeamIds.has(team._id) || team._id === homeTeamRef || team._id === awayTeamRef,
        ),
    [alreadyAssignedTeamIds, awayTeamRef, eligibleTeams, groupRef, homeTeamRef, stage],
  );

  const toTeamOption = (team: SeasonTeam): PickerOption => ({
    value: team._id,
    label: team.displayName,
    image: teamLogoOf(team),
  });
  const homeOptions = useMemo(() => selectableTeams.map(toTeamOption), [selectableTeams]);
  const awayOptions = useMemo(
    () => selectableTeams.filter((team) => team._id !== homeTeamRef).map(toTeamOption),
    [selectableTeams, homeTeamRef],
  );

  const venueOptions = useMemo<PickerOption[]>(() => {
    const list: PickerOption[] = venues
      .filter((venue) => venue.status === "active")
      .map((venue) => ({
        value: venue._id,
        label: venue.name,
        sub: venue.location || undefined,
        image: venueThumbOf(venue),
      }));
    if (venueValue && !venues.some((venue) => venue._id === venueValue && venue.status === "active")) {
      const existing = typeof match?.venueRef === "object" ? match.venueRef : null;
      list.push({
        value: venueValue,
        label: existing?.name ?? "Inactive venue",
        sub: "Inactive",
        disabled: true,
      });
    }
    return list;
  }, [match?.venueRef, venueValue, venues]);
  const selectedVenue = venues.find((venue) => venue._id === venueValue);

  /** Stages the Season allows (same rules as the original dropdown). */
  const availableStages = useMemo(() => {
    const knockout = season?.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"];
    return STAGES.filter((item) =>
      item.value === "group" || item.value === "third_place"
        ? item.value === "group" ||
          ((season?.thirdPlaceMatchEnabled ?? true) && knockout.includes("semi_final"))
        : knockout.includes(item.value) || item.value === stage,
    );
  }, [season?.knockoutStages, season?.thirdPlaceMatchEnabled, stage]);

  const changeGroup = (nextGroup: string) => {
    const allowed = new Set(
      eligibleTeams.filter((team) => team.groupRef === nextGroup).map((team) => team._id),
    );

    if (!allowed.has(getValues("homeSeasonTeamRef"))) {
      setValue("homeSeasonTeamRef", "", { shouldDirty: true, shouldValidate: true });
    }
    if (!allowed.has(getValues("awaySeasonTeamRef"))) {
      setValue("awaySeasonTeamRef", "", { shouldDirty: true, shouldValidate: true });
    }
  };

  const submitForm = async (values: SeasonMatchFormValues) => {
    clearErrors("root.serverError");

    try {
      await onSubmit({
        matchNumber: values.matchNumber,
        roundNumber: values.roundNumber,
        legNumber: values.legNumber as 1 | 2,
        ...(values.tieRef ? { tieRef: values.tieRef } : {}),
        stage: values.stage,
        groupRef: values.stage === "group" ? values.groupRef : null,
        ...(match?.status === "postponed" ? {} : { kickoffAt: fromDateTimeInput(values.kickoffAt) }),
        venueRef: values.venueRef,
        homeSeasonTeamRef: values.homeSeasonTeamRef,
        awaySeasonTeamRef: values.awaySeasonTeamRef,
        notes: values.notes,
        matchDurationMinutes: values.matchDurationMinutes,
        ...(!match ? {
          tieBreakingRules: {
            extraTime: { isAllowed: values.stage === "group" ? false : values.extraTimeIsAllowed, durationMinutes: values.extraTimeDurationMinutes },
            penaltyShootout: { isAllowed: values.stage === "group" ? false : values.penaltyShootoutIsAllowed },
          },
        } : {}),
      });

      if (!match) reset(EMPTY_FORM_VALUES);
    } catch (error) {
      const apiError = error as { fieldErrors?: Record<string, string>; message?: string };
      const fieldErrors = apiError.fieldErrors ?? {};
      let mappedFields = 0;
      const unmappedErrors: string[] = [];

      for (const [field, message] of Object.entries(fieldErrors)) {
        if (isSeasonMatchFormField(field)) {
          setError(field as FieldPath<SeasonMatchFormInput>, { type: "server", message });
          mappedFields += 1;
        } else {
          unmappedErrors.push(message);
        }
      }

      if (mappedFields === 0 || unmappedErrors.length > 0) {
        setError("root.serverError", {
          type: "server",
          message: unmappedErrors[0] || apiError.message || "Unable to save fixture. Please try again.",
        });
      }

      throw error;
    }
  };

  const rootError = errors.root?.serverError?.message;

  /* ── Progress (shown in the action bar) ────────────────────────────────── */
  const findTeam = (id: string) => seasonTeams.find((team) => team._id === id);
  const homeTeam = findTeam(homeTeamRef);
  const awayTeam = findTeam(awayTeamRef);
  const requiredChecks = [
    has(matchNumberValue),
    has(roundNumberValue),
    has(stage),
    stage !== "group" || has(groupRef),
    has(kickoffValue),
    has(venueValue),
    has(homeTeamRef),
    has(awayTeamRef),
    has(durationValue),
  ];
  const doneCount = requiredChecks.filter(Boolean).length;
  const progress = Math.round((doneCount / requiredChecks.length) * 100);
  const complete = doneCount === requiredChecks.length;

  const lockedAside = fixtureLocked ? (
    <span className={pillClass("gold")}>
      <Lock className="h-3 w-3" aria-hidden="true" />
      Locked
    </span>
  ) : undefined;

  const showRules = !match;
  const noteCountTone = notesValue.length > 900 ? TONES.gold.pill : TONES.success.pill;
  const teamsDisabled = fixtureLocked || !stage || (stage === "group" && !groupRef);
  const teamPlaceholder = (side: "home" | "away") =>
    stage === "group" && !groupRef ? "Choose a group first" : `Choose ${side} team`;

  return (
    <form
      className="@container w-full min-w-0 max-w-full"
      noValidate
      aria-busy={submitting}
      onSubmit={handleSubmit(submitForm)}
    >
      <div className="grid min-w-0 gap-4 @3xl:grid-cols-2">
        {fixtureLocked ? (
          <p
            className={`flex items-start gap-2 rounded-2xl border p-3 text-xs leading-relaxed backdrop-blur-md @3xl:col-span-2 ${TONES.gold.note}`}
            role="status"
          >
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Fixture details are locked because this Match has already started. Postponing it does not unlock its original fixture details.
            </span>
          </p>
        ) : null}

        {/* ── Match details · info ─────────────────────────────────────────── */}
        <ToneGlassSection
          tone="info"
          icon={<Hash className="h-4 w-4" />}
          title="Match details"
          description="Number, round and stage of this fixture."
          aside={lockedAside}
          className={`${SECTION_BASE} @3xl:col-span-2`}
        >
          <div className="grid min-w-0 gap-1.5">
            <div className={`grid grid-cols-2 divide-x divide-dashed divide-info/40 overflow-hidden rounded-2xl border ${TONES.info.cardOff}`}>
              <Controller
                name="matchNumber"
                control={control}
                render={({ field }) => (
                  <NumberTile
                    tone="info"
                    id="matchNumber"
                    label="Match number"
                    prefix="#"
                    min={1}
                    max={100}
                    required
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    inputRef={field.ref}
                    disabled={fixtureLocked}
                    invalid={Boolean(errors.matchNumber)}
                  />
                )}
              />
              <Controller
                name="roundNumber"
                control={control}
                render={({ field }) => (
                  <NumberTile
                    tone="info"
                    id="roundNumber"
                    label="Round / matchday"
                    prefix="R"
                    min={1}
                    required
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    inputRef={field.ref}
                    disabled={fixtureLocked}
                    invalid={Boolean(errors.roundNumber)}
                  />
                )}
              />
            </div>
            <FieldError message={errors.matchNumber?.message} />
            <FieldError message={errors.roundNumber?.message} />
            <p className="px-1 text-xs text-muted">Round groups fixtures by matchday. It is not the total number of rounds and does not need to be continuous.</p>
          </div>

          <FormField label="Stage" required>
            <Controller
              name="stage"
              control={control}
              render={({ field }) => (
                <ChoiceTiles
                  tone="info"
                  label="Stage"
                  options={availableStages}
                  value={field.value || ""}
                  disabled={fixtureLocked}
                  onChange={(next) => {
                    field.onChange(next);

                    if (next !== stage) {
                      setValue("groupRef", "", { shouldDirty: true, shouldValidate: true });
                      setValue("homeSeasonTeamRef", "", { shouldDirty: true, shouldValidate: true });
                      setValue("awaySeasonTeamRef", "", { shouldDirty: true, shouldValidate: true });
                    }
                  }}
                />
              )}
            />
            <FieldError message={errors.stage?.message} />
          </FormField>

          {usesTwoLegs ? (
            <FormField label="Leg" required>
              <Controller
                name="legNumber"
                control={control}
                render={({ field }) => (
                  <ChoiceTiles
                    tone="info"
                    label="Leg"
                    className="grid-cols-2"
                    options={[
                      { value: "1", label: "1st leg" },
                      { value: "2", label: "2nd leg" },
                    ]}
                    value={String(field.value)}
                    disabled={fixtureLocked}
                    onChange={(raw) => {
                      const next = Number(raw) as 1 | 2;
                      field.onChange(next);
                      if (next === 1) setValue("tieRef", "", { shouldDirty: true });
                    }}
                  />
                )}
              />
            </FormField>
          ) : null}
        </ToneGlassSection>

        {/* ── Group · accent (group stage only) ────────────────────────────── */}
        {stage === "group" ? (
          <ToneGlassSection
            tone="accent"
            icon={<Users className="h-4 w-4" />}
            title="Group"
            description="Only teams from this group can be picked."
            aside={lockedAside}
            className={`${SECTION_BASE} @3xl:col-span-2`}
          >
            <FormField label="Group" required>
              <Controller
                name="groupRef"
                control={control}
                render={({ field }) => (
                  <Select
                    {...field}
                    className={inputClass("accent", has(field.value))}
                    value={field.value ?? ""}
                    required
                    disabled={fixtureLocked}
                    aria-invalid={Boolean(errors.groupRef)}
                    onChange={(event) => {
                      const nextGroup = event.target.value;
                      field.onChange(nextGroup);
                      changeGroup(nextGroup);
                    }}
                  >
                    <option value="">Choose a group</option>
                    {groups.map((group) => <option key={group._id} value={group._id}>{group.groupName}</option>)}
                  </Select>
                )}
              />
              <FieldError message={errors.groupRef?.message} />
            </FormField>
          </ToneGlassSection>
        ) : null}

        {/* ── Knockout tie · accent (second leg only) ──────────────────────── */}
        {usesTwoLegs && stage !== "group" && legNumber === 2 ? (
          <ToneGlassSection
            tone="accent"
            icon={<Info className="h-4 w-4" />}
            title="Knockout tie"
            description="Select the existing first leg. The second leg must reverse its home and away teams."
            aside={lockedAside}
            className={`${SECTION_BASE} @3xl:col-span-2`}
          >
            <FormField label="First-leg tie" required>
              <Controller name="tieRef" control={control} render={({ field }) => (
                <Select {...field} className={inputClass("accent", has(field.value))} value={field.value ?? ""} disabled={fixtureLocked}
                  onChange={(event) => {
                    const tie = stageFixtures.find(item => item.tieRef === event.target.value && item.legNumber === 1);
                    field.onChange(event.target.value);
                    if (tie) {
                      setValue("homeSeasonTeamRef", refId(tie.awaySeasonTeamRef) ?? "", { shouldDirty: true, shouldValidate: true });
                      setValue("awaySeasonTeamRef", refId(tie.homeSeasonTeamRef) ?? "", { shouldDirty: true, shouldValidate: true });
                    }
                  }}>
                  <option value="">Choose first leg</option>
                  {stageFixtures.filter(item => item.legNumber === 1 && item.tieRef && !stageFixtures.some(second => second.tieRef === item.tieRef && second.legNumber === 2 && second._id !== match?._id)).map(item => (
                    <option key={item.tieRef!} value={item.tieRef!}>Match {item.matchNumber}: {typeof item.homeSeasonTeamRef === "object" ? item.homeSeasonTeamRef.displayName : "Home"} vs {typeof item.awaySeasonTeamRef === "object" ? item.awaySeasonTeamRef.displayName : "Away"}</option>
                  ))}
                </Select>
              )} />
            </FormField>
          </ToneGlassSection>
        ) : null}

        {/* ── Teams · primary (home on the left, away on the right) ────────── */}
        <ToneGlassSection
          tone="primary"
          icon={<Swords className="h-4 w-4" />}
          title="Teams"
          description="Choose the home and away sides."
          aside={lockedAside}
          className={`${SECTION_BASE} @3xl:col-span-2`}
        >
          <div className="grid min-w-0 gap-2">
            <TeamSlot side="home" name={homeTeam?.displayName ?? ""} logo={teamLogoOf(homeTeam)}>
              <FormField label="Home team" required>
                <Controller
                  name="homeSeasonTeamRef"
                  control={control}
                  render={({ field }) => (
                    <RichPicker
                      tone="primary"
                      id="homeSeasonTeamRef"
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      options={homeOptions}
                      placeholder={teamPlaceholder("home")}
                      disabled={teamsDisabled}
                      invalid={Boolean(errors.homeSeasonTeamRef)}
                    />
                  )}
                />
                <FieldError message={errors.homeSeasonTeamRef?.message} />
              </FormField>
            </TeamSlot>

            <div aria-hidden="true" className="flex items-center gap-3">
              <span className="h-px flex-1 bg-gold/30" />
              <span className={`flex h-9 w-9 items-center justify-center rounded-full border border-gold/50 font-display text-xs shadow-glass ${TONES.gold.chip}`}>
                VS
              </span>
              <span className="h-px flex-1 bg-gold/30" />
            </div>

            <TeamSlot side="away" name={awayTeam?.displayName ?? ""} logo={teamLogoOf(awayTeam)}>
              <FormField label="Away team" required>
                <Controller
                  name="awaySeasonTeamRef"
                  control={control}
                  render={({ field }) => (
                    <RichPicker
                      tone="primary"
                      id="awaySeasonTeamRef"
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      options={awayOptions}
                      placeholder={teamPlaceholder("away")}
                      disabled={teamsDisabled}
                      invalid={Boolean(errors.awaySeasonTeamRef)}
                    />
                  )}
                />
                <FieldError message={errors.awaySeasonTeamRef?.message} />
              </FormField>
            </TeamSlot>
          </div>
        </ToneGlassSection>

        {/* ── Schedule & venue · gold ──────────────────────────────────────── */}
        <ToneGlassSection
          tone="gold"
          icon={<CalendarClock className="h-4 w-4" />}
          title="Schedule & venue"
          description="When and where the match is played."
          aside={lockedAside}
          className={`${SECTION_BASE} ${showRules ? "" : "@3xl:col-span-2"}`}
        >
          <FormField label="Kick-off" required>
            <Controller
              name="kickoffAt"
              control={control}
              render={({ field }) => (
                <KickoffPicker
                  tone="gold"
                  value={field.value ?? ""}
                  onChange={field.onChange}
                  phase={kickoffPhase}
                  setPhase={setKickoffPhase}
                  disabled={fixtureLocked || match?.status === "postponed"}
                  invalid={Boolean(errors.kickoffAt)}
                />
              )}
            />
            <FieldError message={errors.kickoffAt?.message} />
          </FormField>

          <FormField label="Venue / ground" required>
            <Controller
              name="venueRef"
              control={control}
              render={({ field }) => (
                <RichPicker
                  tone="gold"
                  id="venueRef"
                  shape="square"
                  value={field.value ?? ""}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  options={venueOptions}
                  placeholder="Choose a venue / ground"
                  disabled={fixtureLocked}
                  invalid={Boolean(errors.venueRef)}
                />
              )}
            />
            <FieldError message={errors.venueRef?.message} />
          </FormField>
          {selectedVenue ? <VenueBanner venue={selectedVenue} /> : null}

          <FormField label="Regular match duration" required>
            <Controller
              name="matchDurationMinutes"
              control={control}
              render={({ field }) => (
                <DurationPicker
                  tone="gold"
                  presets={[20, 30, 45, 60, 90]}
                  min={10}
                  max={120}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  inputRef={field.ref}
                  readOnly={Boolean(match?.actualStartedAt)}
                  invalid={Boolean(errors.matchDurationMinutes)}
                />
              )}
            />
            <FieldError message={errors.matchDurationMinutes?.message} />
            <p className="mt-1 text-xs text-muted">Even whole number from 10 to 120 minutes. Season default: {season?.matchRules?.defaultMatchDurationMinutes ?? "Not configured"} minutes.</p>
          </FormField>

          {match?.status === "postponed" ? (
            <p className={"flex items-start gap-2 rounded-xl border p-2.5 text-xs leading-relaxed " + TONES.gold.note}>
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>The original kick-off is preserved. Use Reschedule Match in the status manager to set a new date and time.</span>
            </p>
          ) : null}
        </ToneGlassSection>

        {/* ── Initial tie-breaking rules · accent (create only) ────────────── */}
        {showRules ? (
          <ToneGlassSection
            tone="accent"
            icon={<Info className="h-4 w-4" />}
            title="Initial tie-breaking rules"
            description="Season defaults are copied into this fixture. Change them later from Match Details."
            className={SECTION_BASE}
          >
            {stage === "group" ? (
              <p className={"rounded-xl border p-3 text-xs leading-relaxed " + TONES.accent.note}>
                Group Stage fixtures always have Extra Time and Penalty Shootout disabled. Both settings are saved as false.
              </p>
            ) : (
              <div className="grid min-w-0 items-start gap-3">
                {/* Extra Time: switch + duration in one card */}
                <div
                  className={`grid gap-3 rounded-2xl border p-3 transition-all duration-200 ${
                    extraAllowed ? `${TONES.accent.cardOn} shadow-glass` : TONES.accent.cardOff
                  }`}
                >
                  <Controller
                    name="extraTimeIsAllowed"
                    control={control}
                    render={({ field }) => (
                      <SwitchRow
                        tone="accent"
                        checked={Boolean(field.value)}
                        onChange={field.onChange}
                        title="Allow Extra Time"
                        hint={`Season default: ${season?.matchRules?.extraTime.isAllowedByDefault ? "Enabled" : "Disabled"}`}
                      />
                    )}
                  />
                  <div className={`grid gap-2 border-t pt-3 transition-opacity ${TONES.accent.divider} ${extraAllowed ? "" : "opacity-60"}`}>
                    <FormField label="Extra Time duration" required>
                      <Controller
                        name="extraTimeDurationMinutes"
                        control={control}
                        render={({ field }) => (
                          <DurationPicker
                            tone="accent"
                            presets={[10, 15, 20, 30]}
                            min={2}
                            value={field.value}
                            onChange={field.onChange}
                            onBlur={field.onBlur}
                            inputRef={field.ref}
                            invalid={Boolean(errors.extraTimeDurationMinutes)}
                          />
                        )}
                      />
                      <FieldError message={errors.extraTimeDurationMinutes?.message} />
                      <p className="mt-1 text-xs text-muted">Season default: {season?.matchRules?.extraTime.defaultDurationMinutes ?? "Not configured"} minutes. Positive even whole number; no upper limit is imposed.</p>
                    </FormField>
                  </div>
                </div>

                {/* Penalty shootout */}
                <div
                  className={`rounded-2xl border p-3 transition-all duration-200 ${
                    penaltyAllowed ? `${TONES.gold.cardOn} shadow-glass` : TONES.gold.cardOff
                  }`}
                >
                  <Controller
                    name="penaltyShootoutIsAllowed"
                    control={control}
                    render={({ field }) => (
                      <SwitchRow
                        tone="gold"
                        checked={Boolean(field.value)}
                        onChange={field.onChange}
                        title="Allow Penalty Shootout"
                        hint={`Season default: ${season?.matchRules?.penaltyShootout.isAllowedByDefault ? "Enabled" : "Disabled"}`}
                      />
                    )}
                  />
                </div>
              </div>
            )}
          </ToneGlassSection>
        ) : null}

        {/* ── Notes · success ──────────────────────────────────────────────── */}
        <ToneGlassSection
          tone="success"
          icon={<StickyNote className="h-4 w-4" />}
          title="Notes"
          description="Optional details about this fixture."
          aside={<span className={`${pillClass("success")} tabular-nums`}>Optional</span>}
          className={`${SECTION_BASE} @3xl:col-span-2`}
        >
          <FormField label="Notes">
            <div className="grid min-w-0 gap-2">
              <Textarea
                {...register("notes")}
                className={inputClass("success", has(notesValue), "min-h-28 resize-y leading-relaxed")}
                maxLength={1000}
                placeholder="Anything officials and teams should know about this fixture…"
                aria-invalid={Boolean(errors.notes)}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted">Quick add</span>
                  {NOTE_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() =>
                        setValue(
                          "notes",
                          `${notesValue}${notesValue && !notesValue.endsWith("\n") ? "\n" : ""}${prompt} `,
                          { shouldDirty: true },
                        )
                      }
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-all active:scale-95 ${TONES.success.cardOff} text-success`}
                    >
                      + {prompt.replace(":", "")}
                    </button>
                  ))}
                </div>
                <span className={`${noteCountTone} inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums`}>
                  {notesValue.length}/1000
                </span>
              </div>
            </div>
            <FieldError message={errors.notes?.message} />
          </FormField>
        </ToneGlassSection>

        {rootError ? (
          <p className="rounded-2xl border border-danger/40 bg-danger/10 p-3 text-sm font-semibold text-danger @3xl:col-span-2" role="alert">
            {rootError}
          </p>
        ) : null}

        <p className={"flex items-start gap-2 rounded-2xl border p-3 text-xs leading-relaxed @3xl:col-span-2 " + TONES.info.note}>
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {match
              ? "Editing fixture details does not change its recorded goals or current result."
              : "The fixture is created as scheduled. Record goals and update its status from its match page."}
          </span>
        </p>
      </div>

      {/* ── Action bar: progress + save ────────────────────────────────────── */}
      <div className="sticky bottom-0 z-10 mt-4 rounded-2xl border border-line bg-glass-strong/90 p-3 shadow-glass backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-semibold text-fg">
                {complete ? "Ready to save" : `${doneCount} of ${requiredChecks.length} required fields`}
              </span>
              <span className={`font-bold tabular-nums ${complete ? TONES.success.text : "text-muted"}`}>{progress}%</span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-label="Form completion"
              className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line"
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ${complete ? "bg-success" : "bg-primary"}`}
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
          <div className="shrink-0">
            <Button type="submit" disabled={submitting || fixtureLocked}>
              <span className="inline-flex items-center justify-center gap-2">
                <Save className="h-4 w-4" aria-hidden="true" />
                {submitting ? "Saving…" : match ? "Save changes" : "Save fixture"}
              </span>
            </Button>
          </div>
        </div>
      </div>

      {submitting && (
        <LoadingSpinner
          label={match ? "Saving changes..." : "Creating fixture..."}
          size="md"
          mode="cover"
        />
      )}
    </form>
  );
}