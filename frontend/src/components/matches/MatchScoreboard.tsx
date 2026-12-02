import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { ICONS, TONES, ToneIcon, type Tone } from "@/components/ui/Tones";
import {
  MatchEventIcon,
  type MatchEventKind,
} from "@/components/matches/MatchEventIcon";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import type { MatchEvent, MatchTeamDetails } from "@/utils/matchDetails";
import { formatDate, formatTime } from "@/utils/formatDate";
import {
  formatMatchClock,
  formatMatchEventTime,
  getMatchPauseDetails,
  getMatchStoppedMinuteLabel,
} from "@/utils/matchTiming";
import { refId } from "@/utils/refs";
import { STATUS_LABEL, STATUS_TONE, STAGE_LABEL } from "@/utils/matchDetails";

const EVENT_TONE: Record<MatchEventKind, Tone> = {
  goal: "success",
  own_goal: "accent",
  yellow_card: "gold",
  second_yellow: "gold",
  red_card: "info",
};

const EVENT_LABEL: Record<MatchEventKind, string> = {
  goal: "Goal",
  own_goal: "Own goal",
  yellow_card: "Yellow card",
  second_yellow: "Second yellow",
  red_card: "Red card",
};

/* ---------- Match phase / clock helpers ----------
 * ASSUMPTION: `match.phase` is a snake_case string (e.g. "first_half",
 * "half_time", "second_half", "full_time", "extra_time", "penalty_shootout").
 * Unknown values fall back to a humanised version of the raw string.
 * Edit PHASE_LABEL / NON_TIMED_PHASE below to match your real phase values.
 */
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

// Phases where the match clock is NOT running
const NON_TIMED_PHASE = /half_time|full_time|break|penalt|shootout|not_started|pending|ended/;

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

/* ---------- Icons ---------- */
const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M8 3v4M16 3v4M3.5 10h17" />
  </svg>
);
const PinIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </svg>
);
const PencilIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
  </svg>
);
const TrashIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </svg>
);

const iconBtnBase =
  "inline-flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md transition-all duration-200 hover:scale-110 active:scale-95";

/* ---------- Team ----------
 * Mobile: logo above name. sm+: horizontal (home: name | logo, away: logo | name)
 */
function TeamSide({ team, side, adminMode }: { team: MatchTeamDetails; side: "home" | "away"; adminMode: boolean }) {
  const content = (
    <div
      className={`flex flex-col items-center gap-2 text-center sm:gap-4 ${
        side === "home" ? "sm:flex-row-reverse sm:text-right" : "sm:flex-row sm:text-left"
      }`}
    >
      <div className={`shrink-0 rounded-2xl p-1.5 transition-transform duration-300 group-hover:scale-105 ${side === "home" ? "bg-primary/10 ring-1 ring-primary/30" : "bg-info/10 ring-1 ring-info/30"}`}>
        <Avatar
          name={team.name}
          asset={team.logo}
          className="h-14 w-14 shrink-0 rounded-xl bg-transparent object-contain ring-0 sm:h-20 sm:w-20 [&_img]:h-full [&_img]:w-full [&_img]:object-contain"
        />
      </div>
      <p className="min-w-0 max-w-32.5 wrap-break-word font-display text-sm leading-tight text-fg sm:max-w-none sm:text-xl">
        {team.name}
      </p>
    </div>
  );

  if (!team.teamId) return content;

  return (
    <Link
      to={adminMode ? "/admin/teams/$teamId" : "/teams/$teamId"}
      params={{ teamId: team.teamId }}
      aria-label={"View " + team.name + " team details"}
      className="group min-w-0 rounded-2xl p-2 transition-colors hover:bg-glass focus-visible:outline-2 focus-visible:outline-accent"
    >
      {content}
    </Link>
  );
}

/* ---------- Timeline event row ---------- */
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
    <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100">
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
      className={`flex min-w-0 items-center gap-2.5 px-2.5 py-1.5 ${
        side === "home" ? "flex-row-reverse text-right" : "text-left"
      }`}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
        {/* use ${t.chip} on the span above if you want a background shade / colour / border */}
        <MatchEventIcon kind={event.kind} className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-fg">
          {event.playerName}
          {event.kind === "own_goal" ? <span className="ml-1 text-xs font-medium text-danger">(OG)</span> : null}
        </p>
        <p className={`text-xs font-medium ${t.text}`}>{title}</p>
      </div>
    </div>
  );

  return (
    <div className="group relative flex w-full items-center py-0">
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {side === "home" ? (
          <>
            {actions}
            {card}
          </>
        ) : null}
      </div>

      <div className="relative z-10 flex w-14 shrink-0 justify-center">
        <span className={`inline-flex min-w-10 items-center justify-center rounded-full border px-2 py-1 text-[11px] font-bold tabular backdrop-blur-md ${t.pill}`}>
          {timeStr}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-start gap-2">
        {side === "away" ? (
          <>
            {card}
            {actions}
          </>
        ) : null}
      </div>
    </div>
  );
}

/* ---------- Phase score divider: two-part capsule  [ HT | 1 - 1 ] ----------
 * Label segment is tinted with the phase tone, score segment is neutral.
 * Flanking lines fade out from the capsule in the same tone.
 */
function PhaseMarker({ label, score, tone }: { label: string; score: string; tone: Tone }) {
  const t = TONES[tone];
  return (
    <div className={`relative z-10 flex items-center gap-3 py-3 ${t.text}`}>
      <span aria-hidden="true" className="h-px flex-1 bg-linear-to-r from-transparent to-current opacity-40" />
      <span className={`inline-flex items-stretch overflow-hidden rounded-full border shadow-sm ${t.divider}`}>
        <span className={`flex items-center px-3 py-1 text-[11px] font-bold tracking-wide ${t.chip}`}>{label}</span>
        <span className="flex items-center bg-glass-strong px-3.5 py-1 font-display text-sm tabular text-fg">{score}</span>
      </span>
      <span aria-hidden="true" className="h-px flex-1 bg-linear-to-l from-transparent to-current opacity-40" />
    </div>
  );
}

interface MatchScoreboardProps {
  match: SeasonMatch;
  home: MatchTeamDetails;
  away: MatchTeamDetails;
  adminMode: boolean;
  groupName: string | null;
  venueName: string | null;
  homeScore: number;
  awayScore: number;
  winnerId: string | null;
  showScore: boolean;
  hasPreMatchGoals: boolean;
  events: MatchEvent[];
  canManageGoals: boolean;
  canManageCards: boolean;
  canManageShootout: boolean;
  onEditGoal: (id: string) => void;
  onDeleteGoal: (id: string) => void;
  onEditCard: (id: string) => void;
  onDeleteCard: (id: string) => void;
  onAddGoal: () => void;
  onAddCard: () => void;
  onOpenShootout: () => void;
}

export function MatchScoreboard(props: MatchScoreboardProps) {
  const {
    match,
    home,
    away,
    adminMode,
    groupName,
    venueName,
    homeScore,
    awayScore,
    winnerId,
    showScore,
    hasPreMatchGoals,
    events,
    canManageGoals,
    canManageCards,
    canManageShootout,
    onEditGoal,
    onDeleteGoal,
    onEditCard,
    onDeleteCard,
    onAddGoal,
    onAddCard,
    onOpenShootout,
  } = props;

  const tFixture = TONES.primary;
  const tShootout = TONES.accent;
  const tResolution = TONES.gold;
  const canManageEvents = canManageGoals || canManageCards;

  /* ----- Live clock / phase ----- */
  const phaseKey = String(match.phase ?? "").toLowerCase();
  const isLive = match.status === "live";
  const clockRunning = isLive && match.clock.isRunning && !NON_TIMED_PHASE.test(phaseKey);
  const clockVisible = isLive || match.status === "completed";
  const pauseDetails = getMatchPauseDetails(match);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!clockRunning) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [clockRunning]);

  const clockText = clockVisible && match.actualStartedAt ? formatMatchClock(match, now) : null;
  const phaseLabel = match.actualStartedAt && phaseKey ? (PHASE_LABEL[phaseKey] ?? humanize(phaseKey)) : null;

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
    events.some((e) => stageOf(e.period) === "extra") ||
    /extra/.test(phaseKey) ||
    Boolean(match.penaltyShootout);
  const pastFirst =
    completed ||
    events.some((e) => stageOf(e.period) !== "first") ||
    /half_time|second|full_time|extra|penalt|shootout/.test(phaseKey);
  const pastSecond = completed || hasExtra || /full_time/.test(phaseKey);
  const pastExtra =
    hasExtra && (completed || Boolean(match.penaltyShootout) || /penalt|shootout/.test(phaseKey));

  const rows: TimelineRow[] = [];
  const pushStage = (stage: Stage, marker: TimelineRow | null) => {
    for (const event of events) {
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

  return (
    <GlassCard className={`relative mt-4 overflow-hidden border p-0 ${tFixture.glass}`}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 60% 70% at 0% 0%, color-mix(in oklab, var(--csl-primary) 30%, transparent), transparent 65%), radial-gradient(ellipse 50% 60% at 100% 0%, color-mix(in oklab, var(--csl-info) 18%, transparent), transparent 65%), radial-gradient(ellipse 60% 40% at 50% 100%, color-mix(in oklab, var(--csl-accent) 10%, transparent), transparent 70%)",
        }}
      />
      <div aria-hidden="true" className="pitch-lines pointer-events-none absolute inset-0 opacity-15" />

      <div className="relative p-5 sm:p-8">
        {/* Match Header Section */}
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <p className="font-display text-base text-fg sm:text-lg">
              Match {match.matchNumber} <span className="text-faint">·</span> Round {match.roundNumber}
            </p>
            <p className="text-xs text-muted">
              {STAGE_LABEL[match.stage]}
              {groupName ? <span className="text-faint"> · {groupName}</span> : null}
            </p>
          </div>
          <div className="flex flex-col gap-1 text-xs text-muted sm:items-end">
            <span className="inline-flex items-center gap-1.5">
              <CalendarIcon />
              {formatDate(match.kickoffAt)} · {formatTime(match.kickoffAt)}
            </span>
            {venueName ? (
              <span className="inline-flex items-center gap-1.5">
                <PinIcon />
                {venueName}
              </span>
            ) : null}
          </div>
        </div>
        <div aria-hidden="true" className="mt-4 h-px bg-linear-to-r from-transparent via-line to-transparent" />

        {/* Match status is intentionally above the score, independent of clock status. */}
        <div className="mt-4 flex justify-center">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1 text-xs font-bold ${STATUS_TONE[match.status]}`}>
            {STATUS_LABEL[match.status]}
          </span>
        </div>
        {/* Teams + Score Row */}
        <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-6">
          <TeamSide team={home} side="home" adminMode={adminMode} />

          {showScore ? (
            <p className="px-1 text-center font-display text-5xl leading-none tabular text-fg sm:text-7xl">
              {homeScore}
              <span className="mx-2 text-faint sm:mx-3">-</span>
              {awayScore}
            </p>
          ) : (
            <p className="px-1 text-center font-display text-4xl leading-none text-muted sm:text-6xl">vs</p>
          )}

          <TeamSide team={away} side="away" adminMode={adminMode} />
        </div>

        {/* Match status is independent from clock status. */}
        <div className="mt-2 flex flex-col items-center gap-1.5 text-center">
          {clockText ? (
            <>
              <span
                role="timer"
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-1 font-display text-xl tabular-nums sm:text-2xl ${clockRunning ? "border-success/40 bg-success/10 text-success" : "border-line bg-surface text-fg"}`}
              >
                {clockRunning ? <span className="h-2 w-2 animate-pulse rounded-full bg-success" aria-hidden="true" /> : null}
                {clockText}
              </span>
              {isLive ? (
                <span className={`rounded-full border px-3 py-1 text-[11px] font-bold ${clockRunning ? TONES.gold.pill : "border-line bg-surface text-muted"}`}>
                  {clockRunning ? "Clock Running" : pauseDetails ? "Match Stopped" : "Between Periods"}
                </span>
              ) : null}
              {pauseDetails ? (
                <span className="text-xs text-muted">
                  Match stopped at {getMatchStoppedMinuteLabel(match, now) ?? "the current match minute"} minute{pauseDetails.reason ? ` due to ${pauseDetails.reason}` : ""}
                </span>
              ) : null}
            </>
          ) : null}
          {phaseLabel ? <span className="text-[11px] font-semibold text-muted">{phaseLabel}</span> : null}
          {match.penaltyShootout && winnerId ? (
            <span className="text-xs font-semibold text-gold">
              {winnerId === home.id ? home.name : away.name} win on pens
            </span>
          ) : null}
        </div>

        {match.notes ? <p className="mt-6 text-center text-sm text-muted">{match.notes}</p> : null}
        {hasPreMatchGoals ? (
          <p className={`mt-4 rounded-xl border px-3 py-2 text-center text-xs ${TONES.gold.note}`} role="status">
            This Upcoming fixture contains {match.goals.length} previously saved goal event(s). They are preserved for review, but cannot be edited or removed until the match is Live.
          </p>
        ) : null}

        {/* Match Timeline Section */}
        <div className={`mt-6 border-t pt-5 ${tFixture.divider}`}>
          {canManageEvents ? (
            <div className="mb-4 flex flex-wrap justify-end gap-2">
              {canManageGoals ? <Button size="sm" onClick={onAddGoal}>Add goal</Button> : null}
              {canManageCards ? <Button size="sm" variant="surface" onClick={onAddCard}>Add card</Button> : null}
            </div>
          ) : null}

          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line py-8">
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-glass text-faint">
                <ToneIcon d={ICONS.list} />
              </span>
              <p className="text-center text-sm text-muted">No match events recorded yet.</p>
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

          {/* Penalty shootout */}
          {canManageShootout ? (
            <div className={`mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 backdrop-blur-md ${tShootout.section}`}>
              <div className="flex items-center gap-3">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tShootout.chip}`}>
                  <ToneIcon d={ICONS.target} />
                </span>
                <div>
                  <p className={`text-sm font-semibold ${tShootout.text}`}>Penalty shootout</p>
                  <p className="text-xs text-muted">
                    {match.penaltyShootout
                      ? `Pens ${match.penaltyShootout.homeTeamScore} - ${match.penaltyShootout.awayTeamScore} · ${match.penaltyShootout.status}`
                      : "No shootout recorded"}
                  </p>
                </div>
              </div>
              <Button size="sm" variant="surface" onClick={onOpenShootout}>
                {match.penaltyShootout ? "Edit shootout" : "Record shootout"}
              </Button>
            </div>
          ) : null}
        </div>

        {/* Match Resolution History */}
        {match.resolutionHistory?.length ? (
          <CollapsibleSection
            title="Fixture Resolution History"
            description="Recorded postponement, cancellation and abandonment decisions."
            icon={ICONS.list}
            tone="gold"
            className="mt-8"
            meta={
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES.gold.pill}`}>
                {match.resolutionHistory.length} {match.resolutionHistory.length === 1 ? "record" : "records"}
              </span>
            }
          >
            <ul className="space-y-2">
              {match.resolutionHistory.map((entry, index) => (
                <li key={entry.decidedAt + entry.status + index} className={`rounded-control border p-3 text-sm backdrop-blur-md ${tResolution.cardOff}`}>
                  <p className="font-medium text-fg">
                    {entry.status === "cancelled" ? "Cancelled" : "Abandoned"} · {formatDate(entry.decidedAt)}
                  </p>
                  <p className="mt-1 text-muted">{entry.reason}</p>
                </li>
              ))}
            </ul>
          </CollapsibleSection>
        ) : null}
      </div>
    </GlassCard>
  );
}