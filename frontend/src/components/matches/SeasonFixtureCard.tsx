import { Link } from "@tanstack/react-router";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  ICONS,
  TONES,
  ToneIcon,
  pillClass,
  type Tone,
} from "@/components/ui/Tones";
import type {
  SeasonMatch,
  SeasonMatchTeamRef,
} from "@/types/seasonMatch.types";
import { formatDate, formatTime } from "@/utils/formatDate";
import { refId } from "@/utils/refs";
import { canEditSeasonMatch } from "@/utils/seasonMatchPermissions";

const STAGE_LABEL: Record<SeasonMatch["stage"], string> = {
  group: "Group Stage",
  round_of_16: "Round of 16",
  quarter_final: "Quarter-Final",
  semi_final: "Semi-Final",
  third_place: "Third-Place Playoff",
  final: "Final",
};

const STATUS_LABEL: Record<SeasonMatch["status"], string> = {
  scheduled: "Upcoming",
  live: "Live",
  completed: "Finished",
  postponed: "Postponed",
  cancelled: "Cancelled",
  abandoned: "Abandoned",
};

const STATUS_TONE: Record<SeasonMatch["status"], Tone> = {
  scheduled: "info",
  live: "success",
  completed: "primary",
  postponed: "gold",
  cancelled: "accent",
  abandoned: "accent",
};

function teamDetails(ref: SeasonMatchTeamRef) {
  if (typeof ref === "string") return { id: ref, name: "Team", logo: null };
  return {
    id: ref._id,
    name: ref.displayName,
    logo: ref.logoSnapshot ?? ref.team?.logo ?? null,
  };
}

/** Large, faded logo used as a decorative backdrop on one side of the card. */
function Watermark({
  name,
  logo,
  side,
}: {
  name: string;
  logo: ReturnType<typeof teamDetails>["logo"];
  side: "left" | "right";
}) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 opacity-[0.14] saturate-150 ${
        side === "left" ? "-left-8" : "-right-8"
      }`}
    >
      <Avatar name={name} asset={logo} className="h-44 w-44 rounded-none" />
    </div>
  );
}

function TeamSide({
  name,
  logo,
  tone,
  align,
  isWinner,
  isLoser,
}: {
  name: string;
  logo: ReturnType<typeof teamDetails>["logo"];
  tone: Tone;
  align: "end" | "start";
  isWinner: boolean;
  isLoser: boolean;
}) {
  const t = TONES[tone];
  const home = align === "end";
  return (
    <div
      className={`flex w-full min-w-0 flex-col items-center gap-1.5 @sm:flex-row @sm:gap-3 ${
        // home: logo goes to the right edge (next to the score), name fills the rest
        home ? "@sm:flex-row-reverse" : ""
      } ${isLoser ? "opacity-70" : ""}`}
    >
      <span className={`shrink-0 rounded-xl p-0.5 ${t.chip}`}>
        <Avatar
          name={name}
          asset={logo}
          className="h-11 w-11 rounded-[0.65rem] @lg:h-12 @lg:w-12"
        />
      </span>
      <p
        className={`min-w-0 text-center text-sm leading-5 text-balance line-clamp-2 @sm:flex-1 @lg:text-base ${
          home ? "@sm:text-right" : "@sm:text-left"
        } ${isWinner ? `font-bold ${t.text}` : "font-semibold text-fg"}`}
      >
        {name}
      </p>
    </div>
  );
}

export function SeasonFixtureCard({
  match,
  groupName,
  onEdit,
  onDelete,
  managementMode = false,
}: {
  match: SeasonMatch;
  groupName?: string | null;
  managementMode?: boolean;
  onEdit?: (match: SeasonMatch) => void;
  onDelete?: (match: SeasonMatch) => void;
}) {
  const home = teamDetails(match.homeSeasonTeamRef);
  const away = teamDetails(match.awaySeasonTeamRef);
  const officialResult = match.resolution?.decision === "official_result"
    ? match.resolution.officialResult
    : null;
  const isVoided = match.resolution?.decision === "void";
  const homeScore = isVoided
    ? 0
    : officialResult?.homeScore ?? match.goals.filter(
        (goal) => refId(goal.scoringSeasonTeamRef) === home.id,
      ).length;
  const awayScore = isVoided
    ? 0
    : officialResult?.awayScore ?? match.goals.filter(
        (goal) => refId(goal.scoringSeasonTeamRef) === away.id,
      ).length;
  const showScore = !isVoided && (
    match.status === "live" ||
    match.status === "completed" ||
    Boolean(officialResult) ||
    (match.status !== "scheduled" && match.goals.length > 0)
  );

  // Display-only winner highlight.
  const pens = match.penaltyShootout;
  const resolvedWinnerId = refId(match.winnerSeasonTeamRef);
  const decided = match.status === "completed" || Boolean(officialResult);
  const homeWins = decided && (resolvedWinnerId
    ? resolvedWinnerId === home.id
    : homeScore > awayScore || (
        homeScore === awayScore && !!pens && pens.homeTeamScore > pens.awayTeamScore
      ));
  const awayWins = decided && (resolvedWinnerId
    ? resolvedWinnerId === away.id
    : awayScore > homeScore || (
        homeScore === awayScore && !!pens && pens.awayTeamScore > pens.homeTeamScore
      ));

  const tone: Tone = officialResult ? "gold" : STATUS_TONE[match.status] ?? "primary";
  const statusLabel = officialResult ? "Official Result" : isVoided ? "Voided" : STATUS_LABEL[match.status];
  const t = TONES[tone];

  return (
    <GlassCard className={`@container relative overflow-hidden p-3 @sm:p-4 backdrop-blur-xl shadow-glass transition duration-200 ${t.cardOff}`}>

      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${t.glow}`}
      />
      <Watermark name={home.name} logo={home.logo} side="left" />
      <Watermark name={away.name} logo={away.logo} side="right" />

      <div className="relative">
        {/* header: match details left, status right */}
        <div className="mb-3 flex items-start justify-between gap-3">
          {/* Match information - top left */}
          <div className="min-w-0 text-left">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Match {match.matchNumber} · Round {match.roundNumber} ·{" "}
              {STAGE_LABEL[match.stage]}
              {groupName ? ` · ${groupName}` : ""}
            </p>
          </div>

          {/* Match status - top right */}
          <span className={`${pillClass(tone)} shrink-0`}>
            <span className="relative flex h-2 w-2">
              {match.status === "live" ? (
                <span
                  aria-hidden="true"
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 motion-reduce:animate-none ${t.dot}`}
                />
              ) : null}
              <span
                aria-hidden="true"
                className={`relative inline-flex h-2 w-2 rounded-full ${t.dot}`}
              />
            </span>
            {statusLabel}
          </span>
        </div>

        <Link
          to={managementMode ? "/admin/matches/$matchId" : "/matches/$matchId"}
          params={{ matchId: match._id }}
          search={{ seasonId: match.seasonRef }}
          className="block rounded-lg focus-visible:outline-2 focus-visible:outline-accent"
        >
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 @sm:gap-3">
            <TeamSide
              name={home.name}
              logo={home.logo}
              tone={tone}
              align="end"
              isWinner={homeWins}
              isLoser={awayWins}
            />
            <p
              className={`tabular whitespace-nowrap px-1 text-center font-display text-3xl leading-none @lg:text-4xl ${
                showScore ? t.text : "text-muted"
              }`}
            >
              {showScore ? `${homeScore} – ${awayScore}` : "vs"}
            </p>
            <TeamSide
              name={away.name}
              logo={away.logo}
              tone={tone}
              align="start"
              isWinner={awayWins}
              isLoser={homeWins}
            />
          </div>

          {pens ? (
            <p className="mt-3 flex justify-center">
              <span className={pillClass("gold")}>
                Penalties {pens.homeTeamScore} – {pens.awayTeamScore}
              </span>
            </p>
          ) : null}

          <p className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className={t.text}>
                <ToneIcon d={ICONS.clock} />
              </span>
              {formatDate(match.kickoffAt)} · {formatTime(match.kickoffAt)}
            </span>
            {match.venue ? (
              <span className="inline-flex items-center gap-1.5">
                <span className={t.text}>
                  <ToneIcon d={ICONS.flag} />
                </span>
                {match.venue}
              </span>
            ) : null}
          </p>
        </Link>

        {onEdit || onDelete ? (
          <div className={`mt-3 flex justify-end gap-2 border-t pt-2.5 ${t.divider}`}>
            {onEdit && canEditSeasonMatch(match) ? (
              <Button size="sm" variant="surface" onClick={() => onEdit(match)}>
                Edit
              </Button>
            ) : null}
            {onDelete ? (
              <Button
                size="sm"
                variant="danger"
                onClick={() => onDelete(match)}
              >
                Delete
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </GlassCard>
  );
}