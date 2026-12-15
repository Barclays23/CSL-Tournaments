import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { IconType } from "react-icons";
import { MdBackHand, MdClose, MdSportsSoccer } from "react-icons/md";
import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { ICONS, TONES, ToneGlassSection, ToneIcon, pillClass, type Tone } from "@/components/ui/Tones";
import {
  MatchEventIcon,
  type MatchEventKind,
} from "@/components/matches/MatchEventIcon";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import type { MatchEvent, MatchTeamDetails } from "@/utils/matchDetails";
import {
  formatMatchClock,
  formatMatchEventTime,
  isTimedPlayingMatchPhase,
} from "@/utils/matchTiming";
import { refId } from "@/utils/refs";
import { STATUS_LABEL, STATUS_TONE } from "@/utils/matchDetails";
import { MatchStatusNotice } from "@/components/matches/MatchStatusNotice";
import { getOfficialMatchDecisionSummary } from "@/utils/officialScoreAdjustment";
import { getAdminMatchClockThresholdAlert, MatchClockThresholdTracker } from "@/utils/matchClockAlerts";
import { groupPenaltyShootoutKicks } from "@/utils/penaltyShootout";

/*
 * RESPONSIVE STRATEGY
 * -------------------
 * This component uses Tailwind v4 CONTAINER QUERIES (`@container`, `@sm:`, `@md:` ...)
 * instead of viewport breakpoints (`sm:`, `md:` ...). The admin layout has a sidebar, so
 * the viewport width is NOT the width this card actually gets. Container queries react to
 * the card's own width, which is what we really care about.
 *
 *   @sm  = 384px   @md = 448px   @2xl = 672px   @3xl = 768px
 */

const EVENT_TONE: Record<MatchEventKind, Tone> = {
  goal: "success",
  own_goal: "accent",
  yellow_card: "gold",
  second_yellow: "gold",
  red_card: "info",
};

const EVENT_LABEL: Record<MatchEventKind, string> = {
  goal: "Goal",
  own_goal: "Own Goal",
  yellow_card: "Yellow Card",
  second_yellow: "Second Yellow",
  red_card: "Red Card",
};

/* ---------- Match phase / clock labels ---------- */
const PHASE_LABEL: Record<string, string> = {
  first_half: "First Half",
  half_time: "Half Time",
  second_half: "Second Half",
  full_time: "Full Time",
  extra_time: "Extra Time",
  extra_time_first_half: "Extra Time · 1st Half",
  extra_time_second_half: "Extra Time · 2nd Half",
  extra_time_break: "Extra Time Break",
  penalty_shootout: "Penalty Shootout",
};

const humanize = (value: string) =>
  value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

type Stage = "first" | "second" | "extra";

const stageOf = (period: unknown): Stage => {
  const p = String(period ?? "").toLowerCase();
  if (p.includes("extra") || /^et/.test(p)) return "extra";
  if (p.includes("second") || p.includes("2")) return "second";
  return "first";
};

type TimelineRow =
  | { type: "event"; event: MatchEvent }
  | { type: "marker"; key: string; label: string; score: string; tone: Tone };

const PencilIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3 w-3 @md:h-3.5 @md:w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
  </svg>
);
const TrashIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3 w-3 @md:h-3.5 @md:w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </svg>
);

/* Speaker icon paths for the alarm-sound pill */
const SOUND_ON = "M11 5L6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14";
const SOUND_OFF = "M11 5L6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6";

/* Compact 28px buttons; icons are slightly smaller on small cards. */
const iconBtnBase =
  "inline-flex h-6 w-6 items-center justify-center rounded-full border backdrop-blur-md @md:h-7 @md:w-7 transition-all duration-200 active:scale-95 @2xl:hover:scale-110";

/* ---------- Team ----------
 * Default (small / medium cards): logo ABOVE the name, name wraps at word boundaries.
 * Only when the card is >= 768px wide (@3xl) do we go horizontal
 * (home: name | logo, away: logo | name).
 * Logo and name sizes scale smoothly with the card width using clamp() + cqw units.
 */
function TeamSide({ team, side, adminMode }: { team: MatchTeamDetails; side: "home" | "away"; adminMode: boolean }) {
  const content = (
    <div
      className={`flex w-full min-w-0 flex-col items-center gap-1.5 text-center @md:gap-2 @3xl:gap-4 
        ${side === "home" ? "@3xl:flex-row-reverse @3xl:text-right" : "@3xl:flex-row @3xl:text-left"}
      `}
    >
      <div
        className={`aspect-square shrink-0 rounded-xl p-1 transition-transform duration-300 group-hover:scale-105 @sm:rounded-2xl @sm:p-1.5 
          ${side === "home" ? "bg-primary/10 ring-1 ring-primary/30" : "bg-info/10 ring-1 ring-info/30"}
          `}
        style={{ width: "clamp(3.5rem, 15cqw, 5.5rem)" }}
      >
        <Avatar
          name={team.name}
          asset={team.logo}
          className="h-full w-full shrink-0 rounded-lg bg-transparent object-contain ring-0 [&_img]:h-full [&_img]:w-full [&_img]:object-contain"
        />
      </div>
      <p
        className="min-w-0 max-w-full text-balance wrap-break-word font-display leading-tight text-fg"
        style={{ fontSize: "clamp(0.75rem, 3.8cqw, 1.25rem)" }}
      >
        {team.name}
      </p>
    </div>
  );

  if (!team.teamId) return <div className="min-w-0 p-1 @sm:p-2">{content}</div>;

  return (
    <Link
      to={adminMode ? "/admin/teams/$teamId" : "/teams/$teamId"}
      params={{ teamId: team.teamId }}
      aria-label={"View " + team.name + " team details"}
      className="group min-w-0 rounded-2xl p-1 transition-colors hover:bg-success-fg/40 focus-visible:outline-2 focus-visible:outline-accent @sm:p-2"
    >
      {content}
    </Link>
  );
}

/* ---------- Timeline event row ----------
 * 3-column grid:  [ home side | time pill | away side ]
 * Each side holds the event card (icon + player + label) and the edit/delete actions.
 *
 *  - Small cards (< 672px):  actions sit UNDER the card and are ALWAYS visible
 *                            (touch devices have no hover).
 *  - Wide cards (>= 672px):  actions sit beside the card, and on devices that really
 *                            support hover they only appear on hover / keyboard focus.
 */
function TimelineEventRow({
  event,
  side,
  canManageEvents,
  onEditGoal,
  onDeleteGoal,
  onEditCard,
  onDeleteCard,
}: {
  event: MatchEvent;
  side: "home" | "away";
  canManageEvents: boolean;
  onEditGoal: (id: string) => void;
  onDeleteGoal: (id: string) => void;
  onEditCard: (id: string) => void;
  onDeleteCard: (id: string) => void;
}) {
  const manage = canManageEvents && Boolean(event.goalId || event.cardId);
  const t = TONES[EVENT_TONE[event.kind] ?? "info"];
  const title = EVENT_LABEL[event.kind] ?? "Event";
  const timeStr = formatMatchEventTime(event.period, event.minute, event.addedMinutes);

  const actions = manage ? (
    <div
      className={
        "flex shrink-0 items-center gap-1.5 transition-opacity duration-200 @2xl:gap-1 " +
        // hover-reveal ONLY on wide cards AND on devices that actually support hover
        "@2xl:[@media(hover:hover)]:opacity-0 " +
        "@2xl:[@media(hover:hover)]:group-hover:opacity-100 " +
        "@2xl:[@media(hover:hover)]:focus-within:opacity-100"
      }
    >
      <button
        type="button"
        className={`${iconBtnBase} ${t.iconBtn}`}
        aria-label={`Edit ${title} for ${event.playerName}`}
        onClick={() => (event.goalId ? onEditGoal(event.goalId) : onEditCard(event.cardId!))}
      >
        <PencilIcon />
      </button>
      <button
        type="button"
        className={`${iconBtnBase} border-line bg-surface/60 text-muted hover:bg-glass-strong hover:text-danger`}
        aria-label={`Delete ${title} for ${event.playerName}`}
        onClick={() => (event.goalId ? onDeleteGoal(event.goalId) : onDeleteCard(event.cardId!))}
      >
        <TrashIcon />
      </button>
    </div>
  ) : null;

  const card = (
    <div
      className={`flex min-w-0 items-start gap-1.5 @sm:gap-2.5 ${
        side === "home" ? "flex-row-reverse text-right" : "text-left"
      }`}
    >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg @sm:h-6 @sm:w-6 @md:h-7 @md:w-7">
        {/* add ${t.chip} to the span above for a coloured background / border */}
        <MatchEventIcon kind={event.kind} className="h-3.5 w-3.5 @md:h-4 @md:w-4" />
      </span>
      <div className="flex min-h-5 min-w-0 flex-col justify-center @sm:min-h-6 @md:min-h-7">
        {/* No truncate: the player name wraps to max 2 lines so it is always readable */}
        <p
          className={`line-clamp-2 wrap-break-word text-[11px] font-semibold leading-tight @sm:text-xs @md:text-sm ${
            event.playerName === "To Be Confirmed"
              ? "text-muted"
              : "text-fg"
          }`}
        >
          {event.playerName}
          {event.kind === "own_goal" ? <span className="ml-1 text-[9px] font-medium text-danger @md:text-xs">(OG)</span> : null}
        </p>
        <p className={`text-[10px] font-medium leading-tight @sm:text-[11px] @md:text-xs ${t.text}`}>{title}</p>
      </div>
    </div>
  );

  const sideContent = (
    <div
      className={`flex min-w-0 max-w-full gap-1 ${
        side === "home"
          ? // DOM order is [actions, card]; flip so the card is on top on small screens
            "flex-col-reverse items-end @2xl:flex-row @2xl:items-center @2xl:gap-2"
          : "flex-col items-start @2xl:flex-row @2xl:items-center @2xl:gap-2"
      }`}
    >
      {side === "home" ? (
        <>
          {actions}
          {card}
        </>
      ) : (
        <>
          {card}
          {actions}
        </>
      )}
    </div>
  );

  return (
    <div className="group relative grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-1 py-1 @md:gap-3 @md:py-1.5">
      <div className="flex min-w-0 justify-end">{side === "home" ? sideContent : null}</div>

      <div className="relative z-10 flex justify-center">
        <span className={`inline-flex h-5 min-w-8 items-center justify-center rounded-full border px-1.5 text-[10px] font-bold tabular backdrop-blur-md @sm:h-6 @sm:min-w-9 @md:h-7 @md:min-w-10 @md:px-2 @md:text-[11px] ${t.pill}`}>
          {timeStr}
        </span>
      </div>

      <div className="flex min-w-0 justify-start">{side === "away" ? sideContent : null}</div>
    </div>
  );
}

/* ---------- Phase score divider: two-part capsule  [ HT | 1 - 1 ] ---------- */
function PhaseMarker({ label, score, tone }: { label: string; score: string; tone: Tone }) {
  const t = TONES[tone];
  return (
    <div className={`relative z-10 flex items-center gap-2 py-2 @sm:gap-3 @sm:py-3 ${t.text}`}>
      <span aria-hidden="true" className="h-px flex-1 bg-linear-to-r from-transparent to-current opacity-40" />
      <span className={`inline-flex items-stretch overflow-hidden rounded-full border shadow-sm ${t.divider}`}>
        <span className={`flex items-center px-2.5 py-1 text-[10px] font-bold tracking-wide @sm:px-3 @sm:text-[11px] ${t.chip}`}>{label}</span>
        <span className="flex items-center bg-glass-strong px-3 py-1 font-display text-xs tabular text-fg @sm:px-3.5 @sm:text-sm">{score}</span>
      </span>
      <span aria-hidden="true" className="h-px flex-1 bg-linear-to-l from-transparent to-current opacity-40" />
    </div>
  );
}

/* =====================================================================
 * PENALTY SHOOTOUT · FotMob style, built like the match event timeline
 * ---------------------------------------------------------------------
 *  1. SUMMARY   numbered result dots per team  [ home dots | score | away dots ]
 *  2. KICK ROWS same 3-column grid + centre line as TimelineEventRow:
 *               [ home kick | result icon | away kick ]
 *               Kicks of both teams are merged by `sequence`, so rows alternate.
 *               Each kick shows  Player (home - away)  + Scored / Missed / Saved.
 * ===================================================================== */
type ShootoutKick = ReturnType<typeof groupPenaltyShootoutKicks>["home"][number];

type ShootoutItem = {
  kick: ShootoutKick;
  side: "home" | "away";
  playerName: string;
  homeScore: number;
  awayScore: number;
};

/* goal = green · missed = red · saved = red */
const KICK_META: Record<"scored" | "missed" | "saved", {
  label: string;
  pill: string;
  text: string;
  dot: string;
  Icon: IconType;
}> = {
  scored: {
    label: "Scored",
    pill: "border-success/30 bg-success/5 text-success",
    text: "text-success",
    dot: "bg-success text-success-fg",
    Icon: MdSportsSoccer,
  },
  missed: {
    label: "Missed",
    pill: "border-danger/55 text-danger",
    text: "text-danger",
    dot: "bg-danger text-danger-fg",
    Icon: MdClose,
  },
  saved: {
    label: "Saved",
    pill: "border-danger/55 text-danger",
    text: "text-danger",
    dot: "bg-danger text-danger-fg",
    Icon: MdBackHand,
  },
};

const kickMeta = (result: string) =>
  KICK_META[result as keyof typeof KICK_META] ?? KICK_META.saved;

/* Goal frame with a result glyph inside:
 * scored = ball (green) · missed = ✕ (red) · saved = hand (red).
 * The colour comes from the parent (currentColor). */
function GoalNetIcon({ result, className = "h-3 w-5.5 @md:h-3.75 @md:w-6.5" }: { result: string; className?: string }) {
  const { Icon } = kickMeta(result);
  return (
    <span className={`relative inline-flex shrink-0 ${className}`} aria-hidden="true">
      <svg viewBox="0 0 28 16" className="h-full w-full" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2.5 14.5V3.5A1.5 1.5 0 0 1 4 2h20a1.5 1.5 0 0 1 1.5 1.5v11" />
      </svg>
      <Icon className={`absolute left-1/2 top-[60%] h-1.75 w-1.75 -translate-x-1/2 -translate-y-1/2 @md:h-2.25 @md:w-2.25 ${result === "saved" ? "rotate-20" : ""}`} />
    </span>
  );
}

/* Numbered result dots for one team */
function KickDots({ kicks, align }: { kicks: ShootoutKick[]; align: "start" | "center" | "end" }) {
  if (!kicks.length) return <div className="h-5 @md:h-6" />;
  return (
    <div
      className={`flex flex-wrap gap-1 ${
        align === "end" ? "justify-end" : align === "center" ? "justify-center" : "justify-start"
      }`}
    >
      {kicks.map((kick, i) => (
        <span
          key={kick._id}
          title={`${i + 1}. ${kickMeta(kick.result).label}`}
          className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold tabular @md:h-6 @md:w-6 @md:text-[11px] ${kickMeta(kick.result).dot}`}
        >
          {i + 1}
        </span>
      ))}
    </div>
  );
}


/* Split versus banner:
 * [ logo  name        PEN        name  logo ]
 * [       ● ● ● ●    3 - 4    ● ● ● ●       ]
 * Home half tinted green, away half tinted blue. */
function ShootoutSummary({
  home,
  away,
  homeKicks,
  awayKicks,
  homeScore,
  awayScore,
}: {
  home: MatchTeamDetails;
  away: MatchTeamDetails;
  homeKicks: ShootoutKick[];
  awayKicks: ShootoutKick[];
  homeScore: number;
  awayScore: number;
}) {
  const homeLead = homeScore > awayScore;
  const awayLead = awayScore > homeScore;

  return (
    <div className="relative overflow-hidden rounded-xl border border-accent/20 bg-surface/40">
      {/* tinted halves */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-2">
        <div className="bg-linear-to-r from-primary/25 to-transparent" />
        <div className="bg-linear-to-l from-info/25 to-transparent" />
      </div>

      <div className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-2.5 py-3 @sm:gap-3 @sm:px-4 @sm:py-4">
        {/* HOME: outer-left */}
        <div className="flex min-w-0 items-center gap-2 @sm:gap-3">
          <span className="h-10 w-10 shrink-0 rounded-xl bg-primary/15 p-1 ring-1 ring-primary/40 @sm:h-12 @sm:w-12">
            <Avatar
              name={home.name}
              asset={home.logo}
              className="h-full w-full rounded-lg bg-transparent object-contain ring-0 [&_img]:h-full [&_img]:w-full [&_img]:object-contain"
            />
          </span>
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="line-clamp-2 wrap-break-word text-[11px] font-semibold leading-tight text-fg @sm:text-xs @md:text-sm">
              {home.name}
            </p>
            <KickDots kicks={homeKicks} align="start" />
          </div>
        </div>

        {/* CENTER: score capsule */}
        <div className="flex flex-col items-center gap-1">
          <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-muted @sm:text-[10px]">
            Penalties
          </span>
          <span className="inline-flex items-center rounded-full border border-accent/35 bg-glass-strong px-3 py-1 font-display text-lg leading-none tabular shadow-sm @sm:px-4 @sm:text-2xl">
            <span className={homeLead ? "text-accent" : "text-fg"}>{homeScore}</span>
            <span className="mx-1.5 text-faint @sm:mx-2">-</span>
            <span className={awayLead ? "text-accent" : "text-fg"}>{awayScore}</span>
          </span>
        </div>

        {/* AWAY: outer-right (mirrored) */}
        <div className="flex min-w-0 flex-row-reverse items-center gap-2 text-right @sm:gap-3">
          <span className="h-10 w-10 shrink-0 rounded-xl bg-info/15 p-1 ring-1 ring-info/40 @sm:h-12 @sm:w-12">
            <Avatar
              name={away.name}
              asset={away.logo}
              className="h-full w-full rounded-lg bg-transparent object-contain ring-0 [&_img]:h-full [&_img]:w-full [&_img]:object-contain"
            />
          </span>
          <div className="flex min-w-0 flex-col items-end gap-1.5">
            <p className="line-clamp-2 wrap-break-word text-[11px] font-semibold leading-tight text-fg @sm:text-xs @md:text-sm">
              {away.name}
            </p>
            <KickDots kicks={awayKicks} align="end" />
          </div>
        </div>
      </div>
    </div>
  );
}

/* One kick, same layout as TimelineEventRow:  [ home | result icon | away ] */
function ShootoutKickRow({
  item,
  canManage,
  saving,
  onEdit,
  onDelete,
}: {
  item: ShootoutItem;
  canManage: boolean;
  saving: boolean;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const { kick, side, playerName, homeScore, awayScore } = item;
  const m = kickMeta(kick.result);

  const actions = canManage ? (
    <div
      className={
        "flex shrink-0 items-center gap-1.5 transition-opacity duration-200 @2xl:gap-1 " +
        "@2xl:[@media(hover:hover)]:opacity-0 " +
        "@2xl:[@media(hover:hover)]:group-hover:opacity-100 " +
        "@2xl:[@media(hover:hover)]:focus-within:opacity-100"
      }
    >
      <button
        type="button"
        disabled={saving}
        className={`${iconBtnBase} ${TONES.accent.iconBtn} disabled:opacity-50`}
        aria-label={`Edit kick ${kick.sequence} for ${playerName}`}
        onClick={() => onEdit(kick._id)}
      >
        <PencilIcon />
      </button>
      <button
        type="button"
        disabled={saving}
        className={`${iconBtnBase} border-line bg-surface/60 text-muted hover:bg-glass-strong hover:text-danger disabled:opacity-50`}
        aria-label={`Delete kick ${kick.sequence} for ${playerName}`}
        onClick={() => onDelete(kick._id)}
      >
        <TrashIcon />
      </button>
    </div>
  ) : null;

  const homeNumClass = side === "home" ? m.text : "text-muted";
  const awayNumClass = side === "away" ? m.text : "text-muted";

  const card = (
    <div className={`flex min-w-0 flex-col justify-center ${side === "home" ? "text-right" : "text-left"} min-h-5 @sm:min-h-6 @md:min-h-7`}>
      <p className="line-clamp-2 wrap-break-word text-[11px] font-semibold leading-tight text-fg @sm:text-xs @md:text-sm">
        {playerName}
        <span className="ml-1 text-[10px] font-semibold tabular @md:text-xs">
          <span className="text-faint">(</span>
          <span className={homeNumClass}>{homeScore}</span>
          <span className="text-faint"> - </span>
          <span className={awayNumClass}>{awayScore}</span>
          <span className="text-faint">)</span>
        </span>
      </p>
      <p className={`text-[10px] font-medium leading-tight @sm:text-[11px] @md:text-xs ${m.text}`}>{m.label}</p>
    </div>
  );

  const sideContent = (
    <div
      className={`flex min-w-0 max-w-full gap-1 ${
        side === "home"
          ? "flex-col-reverse items-end @2xl:flex-row @2xl:items-center @2xl:gap-2"
          : "flex-col items-start @2xl:flex-row @2xl:items-center @2xl:gap-2"
      }`}
    >
      {side === "home" ? (
        <>
          {actions}
          {card}
        </>
      ) : (
        <>
          {card}
          {actions}
        </>
      )}
    </div>
  );

  return (
    <div className="group relative grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-1 py-1 @md:gap-3 @md:py-1.5">
      <div className="flex min-w-0 justify-end">{side === "home" ? sideContent : null}</div>

      <div className="relative z-10 flex justify-center">
        <span
          title={`Kick ${kick.sequence}: ${m.label}`}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md @sm:h-8 @sm:w-8 @md:h-9 @md:w-9 ${m.pill}`}
        >
          <GoalNetIcon result={kick.result} />
        </span>
      </div>

      <div className="flex min-w-0 justify-start">{side === "away" ? sideContent : null}</div>
    </div>
  );
}

interface MatchScoreboardProps {
  match: SeasonMatch;
  home: MatchTeamDetails;
  away: MatchTeamDetails;
  adminMode: boolean;
  autoRefreshEnabled: boolean;
  adminClockAlerts?: boolean;
  serverClockElapsedSeconds?: number;
  serverClockNow?: string;
  homeScore: number;
  awayScore: number;
  winnerId: string | null;
  showScore: boolean;
  hasPreMatchGoals: boolean;
  events: MatchEvent[];
  canManageGoals: boolean;
  canAddGoals: boolean;
  canManageCards: boolean;
  canManageShootout: boolean;
  canReopenShootout: boolean;
  onReopenShootout: () => void;
  shootoutPlayers: Array<{ id: string; name: string; seasonTeamId: string }>;
  savingShootoutKick: boolean;
  onAddShootoutKick: () => void;
  onEditShootoutKick: (id: string) => void;
  onDeleteShootoutKick: (id: string) => void;
  onEditGoal: (id: string) => void;
  onDeleteGoal: (id: string) => void;
  onEditCard: (id: string) => void;
  onDeleteCard: (id: string) => void;
  onAddGoal: () => void;
  onAddCard: () => void;
}

export function MatchScoreboard(props: MatchScoreboardProps) {
  const {
    match,
    home,
    away,
    adminMode,
    autoRefreshEnabled,
    adminClockAlerts = false,
    serverClockElapsedSeconds,
    serverClockNow,
    homeScore,
    awayScore,
    winnerId,
    showScore,
    hasPreMatchGoals,
    events,
    canManageGoals,
    canAddGoals,
    canManageCards,
    canManageShootout,
    canReopenShootout,
    onReopenShootout,
    shootoutPlayers,
    savingShootoutKick,
    onAddShootoutKick,
    onEditShootoutKick,
    onDeleteShootoutKick,
    onEditGoal,
    onDeleteGoal,
    onEditCard,
    onDeleteCard,
    onAddGoal,
    onAddCard,
  } = props;

  const tFixture = TONES.primary;
  const tShootout = TONES.accent;
  const canManageEvents = canManageGoals || canManageCards;
  const timedEvents = events;
  const officialMatchDecision = getOfficialMatchDecisionSummary(match);
  const shootoutKicksByTeam = groupPenaltyShootoutKicks(
    match.penaltyShootout?.kicks ?? [],
    home.id,
    away.id,
  );

  /* ----- Penalty shootout kicks -----
   * Both teams' kicks are merged and sorted by `sequence`, so the rows alternate
   * left / right. After each kick we store the running penalty score. */
  const homeKicks = [...shootoutKicksByTeam.home].sort((x, y) => x.sequence - y.sequence);
  const awayKicks = [...shootoutKicksByTeam.away].sort((x, y) => x.sequence - y.sequence);
  let runningHome = 0;
  let runningAway = 0;
  const shootoutItems: ShootoutItem[] = [
    ...homeKicks.map((kick) => ({ kick, side: "home" as const })),
    ...awayKicks.map((kick) => ({ kick, side: "away" as const })),
  ]
    .sort((x, y) => x.kick.sequence - y.kick.sequence)
    .map(({ kick, side }) => {
      if (kick.result === "scored") {
        if (side === "home") runningHome++;
        else runningAway++;
      }
      return {
        kick,
        side,
        playerName: shootoutPlayers.find((player) => player.id === kick.playerRef)?.name ?? "Player unavailable",
        homeScore: runningHome,
        awayScore: runningAway,
      };
    });

  /* ----- Live clock / phase ----- */
  const phaseKey = String(match.phase ?? "").toLowerCase();
  const isLive = match.status === "live";
  const hasTimedPlayingPhase = isTimedPlayingMatchPhase(match.phase);
  const clockRunning = isLive && match.clock.isRunning && hasTimedPlayingPhase;
  // Show the clock only during a timed playing period. A stopped phase (HT, FT,
  // extra-time break/completion, or a shootout) is not a paused in-play clock.
  const clockVisible = isLive && hasTimedPlayingPhase;
  const [now, setNow] = useState(() => Date.now());
  const thresholdTrackerRef = useRef<MatchClockThresholdTracker | null>(null);
  if (thresholdTrackerRef.current == null) thresholdTrackerRef.current = new MatchClockThresholdTracker();
  const audioContextRef = useRef<AudioContext | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundUnavailable, setSoundUnavailable] = useState(false);
  const [clockAlert, setClockAlert] = useState<ReturnType<typeof getAdminMatchClockThresholdAlert>>(null);
  const serverClockAnchor = serverClockElapsedSeconds !== undefined && serverClockNow
    ? { elapsedSeconds: serverClockElapsedSeconds, serverNow: serverClockNow }
    : undefined;
  const currentClockThreshold = getAdminMatchClockThresholdAlert(adminClockAlerts, match, now, serverClockAnchor);

  const playClockAlertTone = useCallback((context: AudioContext) => {
    if (context.state !== "running") {
      setSoundUnavailable(true);
      return;
    }
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(880, context.currentTime);
    oscillator.frequency.setValueAtTime(660, context.currentTime + 0.18);
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, context.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.45);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.46);
  }, []);

  const enableClockAlertSound = async () => {
    try {
      if (!("AudioContext" in window)) {
        setSoundUnavailable(true);
        return;
      }
      const context = audioContextRef.current ?? new window.AudioContext();
      audioContextRef.current = context;
      await context.resume();
      if (context.state !== "running") {
        setSoundUnavailable(true);
        return;
      }
      setSoundEnabled(true);
      setSoundUnavailable(false);
      playClockAlertTone(context);
    } catch {
      setSoundUnavailable(true);
    }
  };

  useEffect(() => {
    if (!adminClockAlerts) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- remove admin-only visual alert after admin access changes
      setClockAlert(null);
      return;
    }
    const nextAlert = thresholdTrackerRef.current?.evaluate(
      match,
      now,
      serverClockElapsedSeconds !== undefined && serverClockNow
        ? { elapsedSeconds: serverClockElapsedSeconds, serverNow: serverClockNow }
        : undefined,
    ) ?? null;
    if (!nextAlert) return;
    setClockAlert(nextAlert);
    if (soundEnabled && audioContextRef.current) playClockAlertTone(audioContextRef.current);
  }, [adminClockAlerts, match, now, playClockAlertTone, serverClockElapsedSeconds, serverClockNow, soundEnabled]);

  useEffect(() => {
    if (!clockRunning) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [clockRunning]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  useEffect(() => () => {
    const context = audioContextRef.current;
    audioContextRef.current = null;
    if (context && context.state !== "closed") void context.close();
  }, []);

  const clockText = clockVisible && match.actualStartedAt ? formatMatchClock(match, now) : null;
  const visibleClockAlert = adminClockAlerts
    && clockAlert
    && currentClockThreshold?.key === clockAlert.key
    && currentClockThreshold.elapsedSeconds >= currentClockThreshold.thresholdSeconds
    ? clockAlert
    : null;
  const phaseLabel = match.actualStartedAt && phaseKey ? (PHASE_LABEL[phaseKey] ?? humanize(phaseKey)) : null;
  const showSoundControl = adminClockAlerts && clockVisible;

  /* ----- Timeline rows with HT / FT / AET / Pen score dividers ----- */
  const goalsIn = (stages: Stage[]): string => {
    let h = 0;
    let a = 0;
    for (const goal of match.goals) {
      if (!stages.includes(stageOf(goal.period))) continue;
      const id = refId(goal.scoringSeasonTeamRef);
      if (id === home.id) h++;
      else if (id === away.id) a++;
    }
    return `${h} - ${a}`;
  };

  const completed = match.status === "completed";
  const hasExtra =
    timedEvents.some((e) => stageOf(e.period) === "extra") ||
    /extra/.test(phaseKey) ||
    Boolean(match.penaltyShootout);
  const pastFirst =
    completed ||
    timedEvents.some((e) => stageOf(e.period) !== "first") ||
    /half_time|second|full_time|extra|penalt|shootout/.test(phaseKey);
  const pastSecond = completed || hasExtra || /full_time/.test(phaseKey);
  const pastExtra =
    hasExtra && (completed || Boolean(match.penaltyShootout) || /penalt|shootout/.test(phaseKey));

  const rows: TimelineRow[] = [];
  const pushStage = (stage: Stage, marker: TimelineRow | null) => {
    for (const event of timedEvents) {
      if (stageOf(event.period) === stage) rows.push({ type: "event", event });
    }
    if (marker) rows.push(marker);
  };
  pushStage(
    "first",
    pastFirst ? { type: "marker", key: "ht", label: "HT", score: goalsIn(["first"]), tone: "info" } : null,
  );
  pushStage(
    "second",
    pastSecond
      ? { type: "marker", key: "ft", label: "FT", score: goalsIn(["first", "second"]), tone: "primary" }
      : null,
  );
  pushStage(
    "extra",
    hasExtra && pastExtra
      ? { type: "marker", key: "aet", label: "AET", score: goalsIn(["first", "second", "extra"]), tone: "gold" }
      : null,
  );
  if (match.penaltyShootout) {
    rows.push({
      type: "marker",
      key: "pen",
      label: "PEN",
      score: `${match.penaltyShootout.homeTeamScore} - ${match.penaltyShootout.awayTeamScore}`,
      tone: "accent",
    });
  }


  const tGoalBtn = TONES.success;
  const tCardBtn = TONES.gold;

  const actionBtn =
    `group inline-flex items-center justify-center gap-2 rounded-full border py-1.5 pl-1.5 pr-4 text-sm font-semibold 
    backdrop-blur-md transition-all duration-200 hover:-translate-y-px active:translate-y-0 active:scale-[0.98] 
    focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset- disabled:pointer-events-none disabled:opacity-50`;

  return (
    /*
     * `@container` makes every `@sm:` / `@md:` / `cqw` inside react to THIS wrapper's width.
     * Outer side spacing is controlled by PageContainer, not by this component.
     */
    <div className="@container mt-3 sm:mt-4">
      <GlassCard className={`relative overflow-hidden border p-0 ${tFixture.glass}`}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 60% 70% at 0% 0%, color-mix(in oklab, var(--csl-primary) 30%, transparent), transparent 65%), radial-gradient(ellipse 50% 60% at 100% 0%, color-mix(in oklab, var(--csl-info) 18%, transparent), transparent 65%), radial-gradient(ellipse 60% 40% at 50% 100%, color-mix(in oklab, var(--csl-accent) 10%, transparent), transparent 70%)",
          }}
        />
        <div aria-hidden="true" className="pitch-lines pointer-events-none absolute inset-0 opacity-15" />

        <div className="relative p-2.5 @sm:p-4 @md:p-5 @3xl:p-8">
          {/* TOP RIGHT: Auto Refresh + Alarm Sound pills */}
          <div className="mt-0 flex flex-col items-end gap-1.5">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span
                role="status"
                aria-label={
                  autoRefreshEnabled
                    ? "Automatic scoreboard refresh is enabled"
                    : "Automatic scoreboard refresh is disabled"
                }
                title={
                  autoRefreshEnabled
                    ? "The scoreboard refreshes automatically while the match clock is running."
                    : "Automatic refresh is inactive because the match is not in a live timed playing phase."
                }
                className={`inline-flex items-center gap-2 rounded-full border py-0.5 pl-0.5 pr-1 text-[10px] font-semibold backdrop-blur-md transition-colors duration-300 @sm:text-[11px] ${
                  autoRefreshEnabled ? TONES.success.pill : "border-line bg-glass text-muted"
                }`}
              >
                {/* icon chip: spins while auto refresh is on */}
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full @sm:h-6 @sm:w-6 ${
                    autoRefreshEnabled ? TONES.success.chip : "bg-surface text-faint"
                  }`}
                >
                  <span
                    className={`flex ${
                      autoRefreshEnabled ? "animate-spin [animation-duration:3s] motion-reduce:animate-none" : ""
                    }`}
                  >
                    <ToneIcon d={ICONS.REFRESH} />
                  </span>
                </span>

                <span className="text-[9px] font-bold uppercase tracking-wider opacity-80 @sm:text-[10px]">
                  Auto Refresh
                </span>

                {/* state badge */}
                <span
                  className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider @sm:text-[10px] ${
                    autoRefreshEnabled
                      ? "bg-success text-success-fg"
                      : "border border-danger/40 bg-danger/15 text-danger"
                  }`}
                >
                  {autoRefreshEnabled ? "On" : "Off"}
                </span>
              </span>

              {/* Alarm sound · gold when off, success when on */}
              {showSoundControl ? (
                <button
                  type="button"
                  aria-pressed={soundEnabled}
                  onClick={() => void enableClockAlertSound()}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold backdrop-blur-md transition-all active:scale-95 @sm:text-[11px] ${
                    soundEnabled
                      ? `${TONES.success.pill} hover:bg-success/20`
                      : `${TONES.gold.pill} hover:bg-gold/20`
                  }`}
                >
                  <ToneIcon d={soundEnabled ? SOUND_ON : SOUND_OFF} />
                  {soundEnabled ? "Sound alerts enabled" : "Enable clock alert sound"}
                </button>
              ) : null}
            </div>

            {showSoundControl && soundUnavailable ? (
              <p role="status" className={`max-w-xs rounded-2xl border px-3 py-1.5 text-right text-[11px] font-semibold backdrop-blur-md ${TONES.gold.note}`}>
                Sound is unavailable or blocked. Click Enable clock alert sound again.
              </p>
            ) : null}
          </div>

          {/* Match status: centred, below the pills and above the score.
              Independent of clock status. */}
          <div className="mt-2 flex justify-center @sm:mt-3">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[11px] font-bold @sm:px-4 @sm:py-1 @sm:text-xs ${STATUS_TONE[match.status]}`}>
              {STATUS_LABEL[match.status]}
            </span>
          </div>

          {/* Teams + Score Row
              minmax(0,1fr) lets the team columns shrink properly so names never get
              squeezed into one-letter-per-line. */}
          <div className="mt-0.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-1 @sm:gap-3 @3xl:items-center @3xl:gap-6">
            <TeamSide team={home} side="home" adminMode={adminMode} />

            {/* Score box has the same height as the logo, so the score sits level with the logo (not the name) */}
            <div className="mt-1 flex h-[clamp(3.5rem,15cqw,5.5rem)] items-center justify-center @sm:mt-2 @3xl:mt-0 @3xl:h-auto">
            {showScore ? (
              <p
                className="whitespace-nowrap px-0.5 text-center font-display leading-none tabular text-fg"
                style={{ fontSize: "clamp(2.25rem, 12cqw, 4.5rem)" }}
              >
                {homeScore}
                <span className="mx-1.5 text-faint @sm:mx-3">-</span>
                {awayScore}
              </p>
            ) : (
              <p
                className="px-0.5 text-center font-display leading-none text-muted"
                style={{ fontSize: "clamp(1.75rem, 9cqw, 3.75rem)" }}
              >
                vs
              </p>
            )}
            </div>

            <TeamSide team={away} side="away" adminMode={adminMode} />
          </div>

          {/* Match phase and clock stay directly below the score (no sound control here). */}
          <div className="mt-0.5 flex w-full flex-col items-center gap-1.5 text-center">
            {/* Phase · accent */}
            {phaseLabel ? (
              <span className="inline-flex items-center rounded-full border border-accent/35 bg-accent/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-accent backdrop-blur-md @sm:text-[11px]">
                {phaseLabel}
              </span>
            ) : null}

            {/* Clock · success while running, info while stopped */}
            {clockText ? (
              <div
                role="timer"
                className={`relative inline-flex items-center gap-2 overflow-hidden rounded-full border px-3 py-0.5 transition-all duration-300 @sm:px-4 @sm:py-1 ${
                  clockRunning ? TONES.success.glass : TONES.info.glass
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 ${clockRunning ? TONES.success.glow : TONES.info.glow}`}
                />
                {clockRunning ? (
                  <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                    <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-70 ${TONES.success.dot}`} />
                    <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${TONES.success.dot}`} />
                  </span>
                ) : null}
                <span
                  className={`relative font-display text-base tabular-nums @sm:text-lg @3xl:text-xl ${
                    clockRunning ? TONES.success.text : "text-fg"
                  }`}
                >
                  {clockText}
                </span>
              </div>
            ) : null}

            {/* Threshold alert · gold glass section */}
            {visibleClockAlert ? (
              <div role="alert" aria-live="assertive" className="w-full max-w-lg text-left">
                <ToneGlassSection
                  tone="gold"
                  icon={<ToneIcon d={ICONS.alert} />}
                  title={`${visibleClockAlert.title} threshold reached`}
                  description={`Next action: ${visibleClockAlert.nextAction}`}
                  aside={
                    <span className={pillClass("gold")}>
                      <span className={`h-2 w-2 animate-pulse rounded-full ${TONES.gold.dot}`} aria-hidden="true" />
                      Alert
                    </span>
                  }
                  className="[&_h3]:text-gold [&_p]:text-sm"
                />
              </div>
            ) : null}
          </div>

          <MatchStatusNotice
            match={match}
            shootoutWinnerName={match.penaltyShootout && winnerId
              ? winnerId === home.id ? home.name : away.name
              : null}
          />

          {match.notes ? <p className="mt-4 text-center text-xs text-muted @sm:mt-6 @sm:text-sm">{match.notes}</p> : null}

          {hasPreMatchGoals ? (
            <p className={`mt-4 rounded-xl border px-3 py-2 text-center text-[11px] @sm:text-xs ${TONES.gold.note}`} role="status">
              This Upcoming fixture contains {match.goals.length} previously saved goal event(s). They are preserved for review, but cannot be edited or removed until the match is Live.
            </p>
          ) : null}

          {/* Match Timeline Section */}
          <div className={`mt-4 border-t pt-4 @sm:mt-6 @sm:pt-5 ${tFixture.divider}`}>
            {canManageEvents ? (
              // 2 equal full-width buttons on phones, right-aligned compact buttons on wider cards
              <div className="mb-3 grid grid-cols-2 gap-2 @sm:mb-4 @sm:flex @sm:justify-end *:w-full @sm:*:w-auto">
                {canAddGoals ? (
                  <button
                    type="button"
                    onClick={onAddGoal}
                    className={`${actionBtn} ${tGoalBtn.cardOff} ${tGoalBtn.text}`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tGoalBtn.checkOn}`}
                    >
                      <MatchEventIcon kind="goal" className="h-4 w-4" />
                    </span>
                    Add Goal
                  </button>
                ) : null}
                {canManageCards ? (
                  <button
                    type="button"
                    onClick={onAddCard}
                    className={`${actionBtn} ${tCardBtn.cardOff} ${tCardBtn.text}`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-surface">
                      <MatchEventIcon kind="second_yellow" className="h-4 w-4" />
                    </span>
                    Add Card
                  </button>
                ) : null}
              </div>
            ) : null}

            {rows.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line py-6 @sm:py-8">
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-glass text-faint @sm:h-12 @sm:w-12">
                  <ToneIcon d={ICONS.list} />
                </span>
                <p className="text-center text-xs text-muted @sm:text-sm">No timed on-field events recorded.</p>
              </div>
            ) : (
              <div className="relative mx-auto max-w-2xl">
                <div aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-linear-to-b from-transparent via-line to-transparent" />

                <ul className="relative flex flex-col">
                  {rows.map((row) => {
                    if (row.type === "marker") {
                      return (
                        <li key={row.key}>
                          <PhaseMarker label={row.label} score={row.score} tone={row.tone} />
                        </li>
                      );
                    }
                    const event = row.event;
                    const side = event.teamId === away.id ? "away" : "home";
                    return (
                      <li key={event.id}>
                        <TimelineEventRow
                          event={event}
                          side={side}
                          canManageEvents={canManageEvents}
                          onEditGoal={onEditGoal}
                          onDeleteGoal={onDeleteGoal}
                          onEditCard={onEditCard}
                          onDeleteCard={onDeleteCard}
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Penalty shootout: round board. The totals below are deliberately
                separate from the normal-time / extra-time match score above. */}
            {match.penaltyShootout || canManageShootout ? (
              <section
                aria-label="Penalty Shootout"
                className="mt-4 rounded-xl border border-accent/25 bg-info-fg/85 bg-linear-to-b from-accent/10 to-transparent p-3 shadow-glass backdrop-blur-md @sm:mt-6 @sm:p-4"
              >
                <div className="mb-3 @sm:mb-4">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                    <span aria-hidden="true" />

                    <p className="text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-muted @sm:text-xs">
                      Penalty Shootout
                    </p>

                    <div className="flex justify-end">
                      {canManageShootout ? (
                        <button
                          type="button"
                          onClick={onAddShootoutKick}
                          disabled={savingShootoutKick}
                          className={`${actionBtn} ${tShootout.cardOff} ${tShootout.text} disabled:cursor-not-allowed disabled:opacity-50`}
                        >
                          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tShootout.checkOn}`}>
                            <GoalNetIcon result="scored" className="h-3.5 w-6" />
                          </span>
                          Add Kick
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {canReopenShootout ? (
                    <div className="mt-2 flex justify-center">
                      <button
                        type="button"
                        onClick={onReopenShootout}
                        disabled={savingShootoutKick}
                        className={`${actionBtn} pr-3 text-xs ${tShootout.cardOff} ${tShootout.text} disabled:opacity-50`}
                      >
                        Reopen Penalty Shootout
                      </button>
                    </div>
                  ) : null}
                </div>

                {match.penaltyShootout?.status === "completed" ? (
                  <p className="mb-3 text-xs font-semibold text-fg">Final penalty score · Winner: {winnerId === home.id ? home.name : winnerId === away.id ? away.name : "Winner unavailable"}</p>
                ) : null}

                {/* Summary: numbered result dots + penalty score */}
                <ShootoutSummary
                  home={home}
                  away={away}
                  homeKicks={homeKicks}
                  awayKicks={awayKicks}
                  homeScore={match.penaltyShootout?.homeTeamScore ?? 0}
                  awayScore={match.penaltyShootout?.awayTeamScore ?? 0}
                />

                {/* Kick timeline: same look as the match event timeline */}
                {shootoutItems.length ? (
                  <div className="relative mx-auto mt-3 max-w-2xl @sm:mt-4">
                    <div aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-linear-to-b from-transparent via-line to-transparent" />
                    <ul className="relative flex flex-col">
                      {shootoutItems.map((item) => (
                        <li key={item.kick._id}>
                          <ShootoutKickRow
                            item={item}
                            canManage={canManageShootout}
                            saving={savingShootoutKick}
                            onEdit={onEditShootoutKick}
                            onDelete={onDeleteShootoutKick}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="mt-3 rounded-lg border border-dashed border-line px-2 py-4 text-center text-[10px] text-muted @sm:text-xs">No kicks recorded</p>
                )}
              </section>
            ) : null}

            {officialMatchDecision ? (
              <section
                aria-label="Official Match Decision"
                className={`mt-4 rounded-xl border p-3 backdrop-blur-md @sm:mt-6 ${TONES.gold.section}`}
              >
                <div>
                  <p className={`text-sm font-semibold ${TONES.gold.text}`}>Official Match Decision</p>
                  <p className="mt-0.5 text-xs text-muted">The final result declared by the committee or match officials.</p>
                </div>
                <dl className="mt-3 grid gap-3 rounded-lg border border-gold/20 bg-surface/50 p-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs text-muted">On-field Score</dt>
                    <dd className="mt-0.5 font-semibold tabular-nums text-fg">
                      {officialMatchDecision.onFieldScore.homeScore} – {officialMatchDecision.onFieldScore.awayScore}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Declared Score</dt>
                    <dd className={`mt-0.5 font-bold tabular-nums ${TONES.gold.text}`}>
                      {officialMatchDecision.declaredScore.homeScore} – {officialMatchDecision.declaredScore.awayScore}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Official Result</dt>
                    <dd className={`mt-0.5 font-semibold ${TONES.gold.text}`}>{officialMatchDecision.outcome}</dd>
                  </div>
                </dl>
                <p className="mt-2 text-xs text-muted">
                  <span className="font-semibold text-fg">Decision reason:</span> {officialMatchDecision.reason}
                </p>
              </section>
            ) : null}
          </div>
        </div>
      </GlassCard>
    </div>
  );
}