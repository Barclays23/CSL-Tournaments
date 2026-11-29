import { Link } from "@tanstack/react-router";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { ICONS, TONES, ToneIcon, pillClass, type Tone } from "@/components/ui/Tones";
import { MatchEventIcon, type MatchEventKind } from "@/components/matches/MatchEventIcon";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import type { MatchEvent, MatchTeamDetails } from "@/utils/matchDetails";
import { formatDate, formatTime } from "@/utils/formatDate";
import { formatMatchEventTime } from "@/utils/matchTiming";
import { STATUS_LABEL, STATUS_TONE, STAGE_LABEL } from "@/utils/matchDetails";

const EVENT_TONE: Record<MatchEventKind, Tone> = { goal: "success", own_goal: "accent", yellow_card: "gold", second_yellow: "gold", red_card: "info" };
const CalendarIcon = () => (
  <svg
    viewBox="0 0 24 24"
    className="h-4 w-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M8 3v4M16 3v4M3.5 10h17" />
  </svg>
);
const PinIcon = () => (
  <svg
    viewBox="0 0 24 24"
    className="h-4 w-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </svg>
);
const PencilIcon = () => (
  <svg
    viewBox="0 0 24 24"
    className="h-3.5 w-3.5"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
  </svg>
);
const TrashIcon = () => (
  <svg
    viewBox="0 0 24 24"
    className="h-3.5 w-3.5"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </svg>
);

const iconBtnBase =
  "inline-flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md transition-colors";

function TeamSide({
  team,
  side,
  adminMode,
}: {
  team: MatchTeamDetails;
  side: "home" | "away";
  adminMode: boolean;
}) {
  // Home = primary, Away = info, so the two sides are told apart at a glance
  const content = (
    <div
      className={`flex min-w-0 flex-col items-center gap-3 text-center ${
        side === "home"
          ? "sm:flex-row-reverse sm:justify-start sm:text-right"
          : "sm:flex-row sm:justify-start sm:text-left"
      }`}
    >
      <Avatar
        name={team.name}
        asset={team.logo}
        className={`h-14 w-14 shrink-0 rounded-xl ring-0 sm:h-16 sm:w-16 ${side === "home" ? "ring-primary/50" : "ring-info/50"}`}
      />
      <p className="min-w-0 wrap-break-word font-display text-lg leading-tight text-fg sm:text-2xl">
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
      className={`rounded-xl p-2 transition hover:bg-glass focus-visible:outline-2 focus-visible:outline-accent ${side === "home" ? "hover:text-success" : "hover:text-info"}`}
    >
      {content}
    </Link>
  );
}

function EventText({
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
  const title =
    event.kind === "yellow_card"
      ? "Yellow card"
      : event.kind === "red_card"
        ? "Red card"
        : event.kind === "second_yellow"
          ? "Second yellow card"
          : event.kind === "own_goal"
            ? "Own goal"
            : "Goal";
  const content = (
    <div className={`min-w-0 ${side === "home" ? "text-right" : "text-left"}`}>
      <p className="truncate text-sm font-semibold text-fg">
        {event.playerName}
        {event.kind === "own_goal" ? (
          <span className="ml-1 font-medium text-danger">(OG)</span>
        ) : null}
      </p>
      <p className={`text-xs font-medium ${t.text}`}>{title}</p>
      <p className="text-xs tabular text-faint">{formatMatchEventTime(event.period, event.minute, event.addedMinutes)}</p>
    </div>
  );
  const actions = manage ? (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        className={`${iconBtnBase} ${t.iconBtn}`}
        aria-label={`Edit ${title} for ${event.playerName}`}
        onClick={() =>
          event.goalId ? onEditGoal(event.goalId) : onEditCard(event.cardId!)
        }
      >
        <PencilIcon />
      </button>
      <button
        type="button"
        className={`${iconBtnBase} border-line bg-surface/60 text-muted hover:bg-glass-strong hover:text-danger`}
        aria-label={`Delete ${title} for ${event.playerName}`}
        onClick={() =>
          event.goalId
            ? onDeleteGoal(event.goalId)
            : onDeleteCard(event.cardId!)
        }
      >
        <TrashIcon />
      </button>
    </div>
  ) : null;

  return (
    <div
      className={`flex min-w-0 items-center gap-2 ${side === "home" ? "justify-end" : "justify-start"}`}
    >
      {side === "home" ? (
        <>
          {actions}
          {content}
        </>
      ) : (
        <>
          {content}
          {actions}
        </>
      )}
    </div>
  );
}


interface MatchScoreboardProps {
  match: SeasonMatch; home: MatchTeamDetails; away: MatchTeamDetails; adminMode: boolean;
  groupName: string | null; venueName: string | null; homeScore: number; awayScore: number; winnerId: string | null;
  showScore: boolean; hasPreMatchGoals: boolean; events: MatchEvent[]; canManageGoals: boolean; canManageCards: boolean; canManageShootout: boolean;
  onEditGoal: (id: string) => void; onDeleteGoal: (id: string) => void; onEditCard: (id: string) => void; onDeleteCard: (id: string) => void;
  onAddGoal: () => void; onAddCard: () => void; onOpenShootout: () => void;
}
export function MatchScoreboard(props: MatchScoreboardProps) {
  const { match, home, away, adminMode, groupName, venueName, homeScore, awayScore, winnerId, showScore, hasPreMatchGoals, events, canManageGoals, canManageCards, canManageShootout, onEditGoal, onDeleteGoal, onEditCard, onDeleteCard, onAddGoal, onAddCard, onOpenShootout } = props;
  const tFixture = TONES.primary, tShootout = TONES.accent, tResolution = TONES.gold;
  return (
    <GlassCard className={`relative mt-4 overflow-hidden border p-5 sm:p-8 ${tFixture.glass}`}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 60% 70% at 0% 0%, color-mix(in oklab, var(--csl-primary) 30%, transparent), transparent 65%), radial-gradient(ellipse 50% 60% at 100% 0%, color-mix(in oklab, var(--csl-info) 18%, transparent), transparent 65%), radial-gradient(ellipse 60% 40% at 50% 100%, color-mix(in oklab, var(--csl-accent) 10%, transparent), transparent 70%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pitch-lines pointer-events-none absolute inset-0 opacity-20"
        />

        <div className="relative">
          {/* Match Header Info - Stage, Date, Round, Group, Venue */}
          <div className="flex flex-col items-center gap-3">
            <p className="text-center font-display text-lg text-fg sm:text-xl">
              {STAGE_LABEL[match.stage]}
              {groupName ? ` · ${groupName}` : ""}
            </p>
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

          {/* Teams + Score */}
          <div
            className={`mt-8 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6 ${match.penaltyShootout ? "pb-20" : "pb-10"}`}
          >
            <TeamSide team={home} side="home" adminMode={adminMode} />
            {/* Only the score is in the flow, so it centres on the team row.
                Status (and penalties) hang below it without shifting it. */}
            <div className="relative flex justify-center">
              <p className="rounded-2xl border border-line bg-glass px-4 py-1 font-display text-4xl tabular text-fg backdrop-blur-md sm:px-6 sm:text-6xl">
                {showScore ? `${homeScore} - ${awayScore}` : "vs"}
              </p>
              <div className="absolute left-1/2 top-full mt-2 flex -translate-x-1/2 flex-col items-center gap-2 whitespace-nowrap">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${STATUS_TONE[match.status]}`}
                >
                  {match.status === "live" ? (
                    <span
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-success"
                      aria-hidden="true"
                    />
                  ) : null}
                  {STATUS_LABEL[match.status]}
                </span>
                {match.penaltyShootout ? (
                  <p className="text-center text-xs font-semibold text-gold">
                    Pens {match.penaltyShootout.homeTeamScore} -{" "}
                    {match.penaltyShootout.awayTeamScore}
                    {winnerId
                      ? ` · ${winnerId === home.id ? home.name : away.name} win`
                      : ""}
                  </p>
                ) : null}
              </div>
            </div>
            <TeamSide team={away} side="away" adminMode={adminMode} />
          </div>

          {match.notes ? (
            <p className="mt-5 text-center text-sm text-muted">{match.notes}</p>
          ) : null}
          {hasPreMatchGoals ? (
            <p className={`mt-4 rounded-xl border px-3 py-2 text-center text-xs ${TONES.gold.note}`} role="status">
              This Upcoming fixture contains {match.goals.length} previously
              saved goal event(s). They are preserved for review, but cannot be
              edited or removed until the match is Live.
            </p>
          ) : null}

          {/* Match Events/Incidents (Goals, Cards) under each team, icon on the centre line */}
          <div className={`mt-8 border-t pt-5 ${tFixture.divider}`}>
            {events.length === 0 ? (
              <p className="text-center text-sm text-muted">
                No match events recorded.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {events.map((event) => {
                  const side = event.teamId === away.id ? "away" : "home";
                  const et = TONES[EVENT_TONE[event.kind] ?? "info"];
                  return (
                    <li
                      key={event.id}
                      className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6"
                    >
                      {side === "home" ? (
                        <EventText
                          event={event}
                          side="home"
                          canManageEvents={canManageGoals || canManageCards}
                          onEditGoal={onEditGoal}
                          onDeleteGoal={onDeleteGoal}
                          onEditCard={onEditCard}
                          onDeleteCard={onDeleteCard}
                        />
                      ) : (
                        <span />
                      )}
                      <span className={`flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md ${et.pill}`}>
                        <MatchEventIcon kind={event.kind} className="h-5 w-5" />
                      </span>
                      {side === "away" ? (
                        <EventText
                          event={event}
                          side="away"
                          canManageEvents={canManageGoals || canManageCards}
                          onEditGoal={onEditGoal}
                          onDeleteGoal={onDeleteGoal}
                          onEditCard={onEditCard}
                          onDeleteCard={onDeleteCard}
                        />
                      ) : (
                        <span />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Manage Goal & Cards */}
            {canManageGoals || canManageCards ? (
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {canManageGoals ? (
                  <Button
                    size="sm"
                    onClick={onAddGoal}
                  >
                    Add Goal
                  </Button>
                ) : null}
                {canManageCards ? (
                  <Button
                    size="sm"
                    variant="surface"
                    onClick={onAddCard}
                  >
                    Add Card
                  </Button>
                ) : null}
              </div>
            ) : null}
            {canManageShootout ? (
              <div className={`mt-5 flex flex-wrap items-center justify-center gap-3 rounded-xl border p-3 backdrop-blur-md ${tShootout.section}`}>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tShootout.chip}`}><ToneIcon d={ICONS.target} /></span>
                <div className="text-center">
                  <p className={`text-sm font-semibold ${tShootout.text}`}>
                    Penalty Shootout
                  </p>
                  <p className="text-xs text-muted">
                    {match.penaltyShootout
                      ? `Pens ${match.penaltyShootout.homeTeamScore} - ${match.penaltyShootout.awayTeamScore} · ${match.penaltyShootout.status}`
                      : "No shootout recorded"}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="surface"
                  onClick={onOpenShootout}
                >
                  {match.penaltyShootout ? "Edit shootout" : "Record shootout"}
                </Button>
              </div>
            ) : null}
          </div>

          {match.resolutionHistory?.length ? (
            <CollapsibleSection
              title="Fixture Resolution History"
              description="Recorded postponement, cancellation and abandonment decisions."
              icon={ICONS.list}
              tone="gold"
              className="mt-6"
              meta={
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES.gold.pill}`}>
                  {match.resolutionHistory.length} {match.resolutionHistory.length === 1 ? "record" : "records"}
                </span>
              }
            >
            <ul className="space-y-2">
                  {match.resolutionHistory.map((entry, index) => (
                    <li
                      key={entry.decidedAt + entry.status + index}
                      className={`rounded-control border p-3 text-sm backdrop-blur-md ${tResolution.cardOff}`}
                    >
                      <p className="font-medium text-fg">
                        {entry.status === "cancelled" ? "Cancelled" : "Abandoned"}{" "}
                        · {formatDate(entry.decidedAt)}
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
