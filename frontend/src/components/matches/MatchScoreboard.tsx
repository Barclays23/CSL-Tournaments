import { Link } from "@tanstack/react-router";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import {
  ICONS,
  TONES,
  ToneIcon,
  pillClass,
  type Tone,
} from "@/components/ui/Tones";
import {
  MatchEventIcon,
  type MatchEventKind,
} from "@/components/matches/MatchEventIcon";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import type { MatchEvent, MatchTeamDetails } from "@/utils/matchDetails";
import { formatDate, formatTime } from "@/utils/formatDate";
import { formatMatchEventTime } from "@/utils/matchTiming";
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

function TeamSide({ team, side, adminMode }: { team: MatchTeamDetails; side: "home" | "away"; adminMode: boolean }) {
  const content = (
    <div className="flex flex-col items-center gap-2.5 text-center">
      <span className={`text-[10px] font-semibold tracking-wide ${side === "home" ? "text-success" : "text-info"}`}>
        {side === "home" ? "Home" : "Away"}
      </span>
      <div className={`rounded-full p-1.5 transition-transform duration-300 group-hover:scale-105 ${side === "home" ? "bg-primary/10 ring-2 ring-primary/30" : "bg-info/10 ring-2 ring-info/30"}`}>
        <Avatar name={team.name} asset={team.logo} className="h-14 w-14 shrink-0 rounded-full ring-0 sm:h-20 sm:w-20" />
      </div>
      <p className="min-w-0 max-w-32.5 wrap-break-word font-display text-sm leading-tight text-fg sm:max-w-42.5 sm:text-lg">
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
      className="group rounded-2xl p-2 transition-colors hover:bg-glass focus-visible:outline-2 focus-visible:outline-accent"
    >
      {content}
    </Link>
  );
}

function ScoreTile({ value, leading }: { value: number; leading: boolean }) {
  return (
    <span
      className={`flex h-14 w-12 items-center justify-center rounded-xl border font-display text-3xl tabular backdrop-blur-xl sm:h-20 sm:w-16 sm:text-5xl ${
        leading ? "border-accent/50 bg-accent/10 text-fg" : "border-line bg-glass text-muted"
      }`}
    >
      {value}
    </span>
  );
}

// Timeline row: event card on the team's side, time chip in the centre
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
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg `}>
      {/* <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${t.chip}`}> IF NEEDED BACKGROUND SHADE/COLOUR/BORDER */}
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
    <div className="group relative flex w-full items-center py-1.5">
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
        {/* Match header */}
        <div className="flex flex-col items-center gap-4">
          <div className="flex w-full items-center gap-3">
            <span aria-hidden="true" className="h-px flex-1 bg-linear-to-r from-transparent to-line" />
            <p className="text-center text-xs font-semibold text-muted">
              {STAGE_LABEL[match.stage]}
              {groupName ? <span className="text-faint"> · {groupName}</span> : null}
            </p>
            <span aria-hidden="true" className="h-px flex-1 bg-linear-to-l from-transparent to-line" />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className={pillClass("primary")}>Match {match.matchNumber}</span>
            <span className={pillClass("info")}>Round {match.roundNumber}</span>
            <span className={pillClass("gold")}>
              <CalendarIcon />
              {formatDate(match.kickoffAt)} · {formatTime(match.kickoffAt)}
            </span>
            {venueName ? (
              <span className={pillClass("accent")}>
                <PinIcon />
                {venueName}
              </span>
            ) : null}
          </div>
        </div>

        {/* Teams + score */}
        <div className="mt-8 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-10">
          <TeamSide team={home} side="home" adminMode={adminMode} />

          <div className="flex flex-col items-center gap-3">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${STATUS_TONE[match.status]}`}>
              {match.status === "live" ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" aria-hidden="true" /> : null}
              {STATUS_LABEL[match.status]}
            </span>

            {showScore ? (
              <div className="flex items-center gap-2 sm:gap-3">
                <ScoreTile value={homeScore} leading={homeScore >= awayScore} />
                <span aria-hidden="true" className="font-display text-xl text-faint sm:text-3xl">:</span>
                <ScoreTile value={awayScore} leading={awayScore >= homeScore} />
              </div>
            ) : (
              <div className="rounded-2xl border border-line bg-glass px-6 py-3 shadow-glass backdrop-blur-xl sm:px-8">
                <p className="font-display text-3xl text-muted sm:text-5xl">vs</p>
              </div>
            )}

            {match.penaltyShootout ? (
              <p className="rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-center text-xs font-semibold text-gold">
                Pens {match.penaltyShootout.homeTeamScore} - {match.penaltyShootout.awayTeamScore}
                {winnerId ? ` · ${winnerId === home.id ? home.name : away.name} win` : ""}
              </p>
            ) : null}
          </div>

          <TeamSide team={away} side="away" adminMode={adminMode} />
        </div>

        {match.notes ? <p className="mt-6 text-center text-sm text-muted">{match.notes}</p> : null}
        {hasPreMatchGoals ? (
          <p className={`mt-4 rounded-xl border px-3 py-2 text-center text-xs ${TONES.gold.note}`} role="status">
            This Upcoming fixture contains {match.goals.length} previously saved goal event(s). They are preserved for review, but cannot be edited or removed until the match is Live.
          </p>
        ) : null}

        {/* Timeline */}
        <div className={`mt-8 border-t pt-5 ${tFixture.divider}`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-fg">Match timeline</h3>
              {events.length > 0 ? <span className={pillClass("info")}>{events.length}</span> : null}
            </div>
            {canManageEvents ? (
              <div className="flex flex-wrap gap-2">
                {canManageGoals ? <Button size="sm" onClick={onAddGoal}>Add goal</Button> : null}
                {canManageCards ? <Button size="sm" variant="surface" onClick={onAddCard}>Add card</Button> : null}
              </div>
            ) : null}
          </div>

          {events.length === 0 ? (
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
                {events.map((event) => {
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

        {/* Resolution history */}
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