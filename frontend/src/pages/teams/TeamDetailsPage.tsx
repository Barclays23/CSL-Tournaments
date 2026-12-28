import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  Award,
  Calendar,
  ChevronRight,
  Flame,
  LayoutGrid,
  Shield,
  Shirt,
  Sparkles,
  Swords,
  Trophy,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { PageContainer } from "@/components/layout/PageContainer";
import { StandingsTable } from "@/components/standings/StandingsTable";
import { AdminPageBanner } from "@/components/admin/AdminPageBanner";
import { FieldError } from "@/components/forms/FieldError";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { ErrorState } from "@/components/ui/ErrorState";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { Select } from "@/components/ui/Select";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getTeamById } from "@/services/teamService";
import {
  getSeasons,
  updateSeasonTeamJerseyNumbers,
} from "@/services/seasonService";
import {
  getSeasonStandings,
  getSeasonTeamDashboard,
} from "@/services/seasonStatisticsService";
import { getSeasonAwards } from "@/services/seasonAwardService";
import { formatCurrency } from "@/utils/formatCurrency";
import type { ApiResponse } from "@/types/api.types";
import type {
  SeasonStandings,
  SeasonTeamDashboard,
} from "@/types/seasonStatistics.types";
import type { GroupStanding } from "@/types/statistics.types";
import type { SeasonAward } from "@/types/seasonAward.types";
import { getDefaultSeason } from "@/utils/defaultSeason";
import { errorMessage } from "@/utils/errorHandler";
import {
  seasonTeamJerseyNumbersFormSchema,
  type SeasonTeamJerseyNumbersFormValues,
} from "@/schemas/seasonTeamJerseyNumber.schema";

const EMPTY_DASHBOARD: ApiResponse<SeasonTeamDashboard> = {
  success: true,
  message: "",
  data: null as unknown as SeasonTeamDashboard,
};

const EMPTY_STANDINGS: ApiResponse<SeasonStandings> = {
  success: true,
  message: "",
  data: {
    season: null as never,
    groups: [],
    disciplineRankings: {
      summary: {
        participatingTeams: 0,
        totalRecordedCards: 0,
        lowestDisciplineScore: null,
      },
      groups: [],
    },
  },
};

const POSITION_ORDER = ["goalkeeper", "defender", "midfielder", "forward"] as const;

const POSITION_LABEL: Record<string, string> = {
  goalkeeper: "Goalkeepers",
  defender: "Defenders",
  midfielder: "Midfielders",
  forward: "Forwards",
};

const POSITION_SHORT: Record<string, string> = {
  goalkeeper: "GK",
  defender: "DEF",
  midfielder: "MID",
  forward: "FWD",
};

type TeamTab = "overview" | "squad" | "staff" | "matches" | "table";
type Fixture = SeasonTeamDashboard["recentFixtures"][number];
type SquadPlayer = SeasonTeamDashboard["squad"][number];
type TeamManager = SeasonTeamDashboard["managers"][number];
type TeamStats = SeasonTeamDashboard["stats"];
type TopScorerItem = SeasonTeamDashboard["stats"]["topScorers"][number];

/* ------------------------------------------------------------------ */
/* Shared Primitives                                                  */
/* ------------------------------------------------------------------ */

function EmptyNote({
  icon,
  children,
}: {
  readonly icon?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-line bg-glass/50 px-6 py-10 text-center backdrop-blur-md">
      {icon ? (
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-surface/80 text-muted">
          {icon}
        </span>
      ) : null}
      <p className="max-w-md text-sm text-muted">{children}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Broadcast Fixture Card                                             */
/* ------------------------------------------------------------------ */

function BroadcastFixtureCard({
  fixture,
  completed,
}: {
  readonly fixture: Fixture;
  readonly completed: boolean;
}) {
  const dateLabel = completed
    ? new Date(fixture.kickoffAt).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
      })
    : new Date(fixture.kickoffAt).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });

  return (
    <article className="group relative overflow-hidden rounded-2xl border border-line bg-surface/70 p-4 backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/45 hover:bg-surface hover:shadow-glass">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 w-1 ${
          completed ? "bg-gold/70" : "bg-accent/80"
        }`}
      />
      <div className="flex items-center justify-between gap-2 pl-2 text-[11px] font-bold uppercase tracking-wider text-muted">
        <span className="truncate">
          M{fixture.matchNumber} · {fixture.stage.replaceAll("_", " ")}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-fg/80 tabular">
          <Calendar className="h-3 w-3 text-accent" aria-hidden="true" />
          {dateLabel}
        </span>
      </div>

      <div className="mt-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-3 pl-2">
        <p className="truncate text-sm font-bold text-fg sm:text-base">
          {fixture.home.displayName}
        </p>
        {completed ? (
          <div className="flex items-center gap-1.5 rounded-xl border border-gold/30 bg-bg-secondary px-3 py-1.5 font-display text-xl leading-none text-fg tabular">
            <span>{fixture.homeScore}</span>
            <span className="text-xs text-muted">:</span>
            <span>{fixture.awayScore}</span>
          </div>
        ) : (
          <span className="rounded-xl border border-accent/35 bg-accent/12 px-3 py-1.5 text-xs font-extrabold tracking-widest text-accent">
            VS
          </span>
        )}
        <p className="truncate text-right text-sm font-bold text-fg sm:text-base">
          {fixture.away.displayName}
        </p>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Overview Bento Tab                                                 */
/* ------------------------------------------------------------------ */

function OverviewBento({
  stats,
  topScorers,
  squad,
  recentFixtures,
  upcomingFixtures,
  teamAwards,
  adminMode,
  onSwitchTab,
}: {
  readonly stats: TeamStats;
  readonly topScorers: readonly TopScorerItem[];
  readonly squad: readonly SquadPlayer[];
  readonly recentFixtures: readonly Fixture[];
  readonly upcomingFixtures: readonly Fixture[];
  readonly teamAwards: readonly SeasonAward[];
  readonly adminMode: boolean;
  readonly onSwitchTab: (tab: TeamTab) => void;
}) {
  const totalMatches = Math.max(stats.played, 1);
  const winPct = Math.round((stats.won / totalMatches) * 100);
  const drawPct = Math.round((stats.drawn / totalMatches) * 100);
  const lossPct = Math.max(0, 100 - winPct - drawPct);

  const totalGoals = Math.max(stats.goalsScored + stats.goalsConceded, 1);
  const scoredShare = Math.round((stats.goalsScored / totalGoals) * 100);
  const leader = topScorers[0] ?? null;
  const leaderSquad = leader
    ? squad.find((p) => p.player._id === leader.player._id)
    : null;

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* LEFT 8 COLS: Season Pulse + Match Spotlight */}
      <div className="grid gap-5 lg:col-span-8">
        {/* Season Pulse Card */}
        <div className="relative overflow-hidden rounded-3xl border border-line bg-glass p-6 shadow-glass backdrop-blur-xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-primary/20 blur-3xl"
          />
          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">
                Season Pulse
              </p>
              <h2 className="mt-0.5 font-display text-2xl text-fg sm:text-3xl">
                Match Performance
              </h2>
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-success/35 bg-success/12 px-4 py-2">
              <Flame className="h-4 w-4 text-success" aria-hidden="true" />
              <span className="font-display text-2xl leading-none text-success tabular">
                {stats.played > 0 ? `${winPct}%` : "—"}
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-success/85">
                Win Rate
              </span>
            </div>
          </div>

          {/* W-D-L Meter */}
          <div className="relative mt-6 grid gap-5 sm:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface/65 p-4">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-muted">
                <span>Result Split</span>
                <span className="text-fg tabular">{stats.played} Played</span>
              </div>
              <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-bg-secondary p-0.5 ring-1 ring-line">
                {stats.won > 0 ? (
                  <div
                    style={{ width: `${winPct}%` }}
                    className="h-full rounded-l-full bg-success"
                  />
                ) : null}
                {stats.drawn > 0 ? (
                  <div
                    style={{ width: `${drawPct}%` }}
                    className="h-full bg-gold"
                  />
                ) : null}
                {stats.lost > 0 ? (
                  <div
                    style={{ width: `${lossPct}%` }}
                    className="h-full rounded-r-full bg-danger"
                  />
                ) : null}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-success/10 py-2">
                  <p className="font-display text-2xl leading-none text-success tabular">
                    {stats.won}
                  </p>
                  <p className="mt-1 text-[10px] font-bold uppercase text-muted">
                    Won
                  </p>
                </div>
                <div className="rounded-xl bg-gold/10 py-2">
                  <p className="font-display text-2xl leading-none text-gold tabular">
                    {stats.drawn}
                  </p>
                  <p className="mt-1 text-[10px] font-bold uppercase text-muted">
                    Drawn
                  </p>
                </div>
                <div className="rounded-xl bg-danger/10 py-2">
                  <p className="font-display text-2xl leading-none text-danger tabular">
                    {stats.lost}
                  </p>
                  <p className="mt-1 text-[10px] font-bold uppercase text-muted">
                    Lost
                  </p>
                </div>
              </div>
            </div>

            {/* Attack vs Defense Meter */}
            <div className="rounded-2xl border border-line bg-surface/65 p-4">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-muted">
                <span>Goals Balance</span>
                <span
                  className={`tabular ${
                    stats.goalDifference > 0
                      ? "text-success"
                      : stats.goalDifference < 0
                        ? "text-danger"
                        : "text-fg"
                  }`}
                >
                  GD {stats.goalDifference > 0 ? `+${stats.goalDifference}` : stats.goalDifference}
                </span>
              </div>
              <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-bg-secondary p-0.5 ring-1 ring-line">
                <div
                  style={{ width: `${scoredShare}%` }}
                  className="h-full rounded-l-full bg-accent"
                />
                <div
                  style={{ width: `${100 - scoredShare}%` }}
                  className="h-full rounded-r-full bg-info/60"
                />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-accent/10 py-2">
                  <p className="font-display text-2xl leading-none text-accent tabular">
                    {stats.goalsScored}
                  </p>
                  <p className="mt-1 text-[10px] font-bold uppercase text-muted">
                    Scored
                  </p>
                </div>
                <div className="rounded-xl bg-surface py-2 ring-1 ring-line">
                  <p className="font-display text-2xl leading-none text-fg tabular">
                    {stats.goalsConceded}
                  </p>
                  <p className="mt-1 text-[10px] font-bold uppercase text-muted">
                    Conceded
                  </p>
                </div>
                <div className="rounded-xl bg-info/10 py-2">
                  <p className="font-display text-2xl leading-none text-info tabular">
                    {stats.cleanSheets}
                  </p>
                  <p className="mt-1 text-[10px] font-bold uppercase text-muted">
                    Clean
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Latest & Next Match Preview */}
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="rounded-3xl border border-line bg-glass p-5 shadow-glass backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-widest text-gold">
                Latest Result
              </p>
              <button
                type="button"
                onClick={() => onSwitchTab("matches")}
                className="inline-flex items-center gap-0.5 text-xs font-bold text-accent hover:underline"
              >
                All <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {recentFixtures[0] ? (
              <BroadcastFixtureCard fixture={recentFixtures[0]} completed />
            ) : (
              <EmptyNote>No completed matches yet.</EmptyNote>
            )}
          </div>

          <div className="rounded-3xl border border-line bg-glass p-5 shadow-glass backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-widest text-accent">
                Up Next
              </p>
              <button
                type="button"
                onClick={() => onSwitchTab("matches")}
                className="inline-flex items-center gap-0.5 text-xs font-bold text-accent hover:underline"
              >
                Schedule <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {upcomingFixtures[0] ? (
              <BroadcastFixtureCard
                fixture={upcomingFixtures[0]}
                completed={false}
              />
            ) : (
              <EmptyNote>No upcoming fixtures scheduled.</EmptyNote>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT 4 COLS: Golden Boot Spotlight + Trophy Cabinet Preview */}
      <div className="grid gap-5 lg:col-span-4">
        {/* Golden Boot Spotlight */}
        <div className="relative overflow-hidden rounded-3xl border border-gold/35 bg-linear-to-b from-gold/15 via-glass-strong to-glass p-5 shadow-glass backdrop-blur-xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gold/25 blur-3xl"
          />
          <div className="relative flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-gold">
              <Trophy className="h-4 w-4" aria-hidden="true" />
              Top Scorers
            </span>
            <Badge tone="gold">{topScorers.length}</Badge>
          </div>

          {leader ? (
            <div className="relative mt-4">
              <Link
                to={
                  adminMode
                    ? "/admin/players/$playerId"
                    : "/players/$playerId"
                }
                params={{ playerId: leader.player._id }}
                className="group flex flex-col items-center rounded-2xl border border-gold/40 bg-surface/80 p-5 text-center transition hover:border-gold hover:bg-surface"
              >
                <div className="relative">
                  <Avatar
                    name={leader.player.name}
                    asset={leader.player.profilePic}
                    className="h-20 w-20 rounded-full ring-2 ring-gold transition-transform duration-300 group-hover:scale-105"
                  />
                  <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-gold text-gold-fg shadow-md">
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 font-display text-xl text-fg transition-colors group-hover:text-gold">
                  {leader.player.name}
                </p>
                <p className="text-xs text-muted">
                  {leaderSquad ? POSITION_SHORT[leaderSquad.position] : "Player"}
                  {leaderSquad?.jerseyNo ? ` · #${leaderSquad.jerseyNo}` : ""}
                </p>
                <div className="mt-3 inline-flex items-baseline gap-1.5 rounded-full border border-gold/35 bg-gold/15 px-4 py-1">
                  <span className="font-display text-2xl leading-none text-gold tabular">
                    {leader.goals}
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gold/90">
                    {leader.goals === 1 ? "Goal" : "Goals"}
                  </span>
                </div>
              </Link>

              {topScorers.length > 1 ? (
                <div className="mt-3 space-y-2">
                  {topScorers.slice(1, 4).map((scorer) => (
                    <Link
                      key={scorer.player._id}
                      to={
                        adminMode
                          ? "/admin/players/$playerId"
                          : "/players/$playerId"
                      }
                      params={{ playerId: scorer.player._id }}
                      className="flex items-center gap-3 rounded-xl border border-line bg-surface/60 px-3 py-2 transition hover:border-accent/50 hover:bg-surface"
                    >
                      <span className="w-5 text-center font-display text-sm text-muted tabular">
                        #{scorer.rank}
                      </span>
                      <Avatar
                        name={scorer.player.name}
                        asset={scorer.player.profilePic}
                        className="h-8 w-8 rounded-full"
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">
                        {scorer.player.name}
                      </span>
                      <span className="font-display text-lg text-accent tabular">
                        {scorer.goals}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="mt-4">
              <EmptyNote>No goals scored yet this season.</EmptyNote>
            </div>
          )}
        </div>

        {/* Honours Teaser */}
        <div className="flex flex-col justify-between rounded-3xl border border-line bg-glass p-5 shadow-glass backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-accent">
              <Award className="h-4 w-4" aria-hidden="true" />
              Season Honours
            </span>
            <span className="font-display text-2xl text-gold tabular">
              {teamAwards.length}
            </span>
          </div>
          <p className="mt-2 text-xs text-muted">
            {teamAwards.length > 0
              ? `${teamAwards.map((a) => a.title).slice(0, 2).join(" · ")}${teamAwards.length > 2 ? " …" : ""}`
              : "No awards recorded for this club in the selected season yet."}
          </p>
          <button
            type="button"
            onClick={() => onSwitchTab("table")}
            className="mt-4 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-accent hover:underline"
          >
            View Standings &amp; Honours
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* FIFA / Matchday Trading-Card Style Player Card                     */
/* ------------------------------------------------------------------ */

function PlayerShowcaseCard({
  player,
  adminMode,
}: {
  readonly player: SquadPlayer;
  readonly adminMode: boolean;
}) {
  const withdrawn = player.auctionStatus === "withdrawn";
  const posCode = POSITION_SHORT[player.position] ?? "PLR";

  return (
    <Link
      to={adminMode ? "/admin/players/$playerId" : "/players/$playerId"}
      params={{ playerId: player.player._id }}
      className={
        "group relative flex flex-col overflow-hidden rounded-3xl border bg-linear-to-b from-surface/95 via-glass-strong to-bg-secondary p-4 shadow-glass transition-all duration-300 hover:-translate-y-1.5 " +
        (player.isIconPlayer
          ? "border-gold/45 hover:border-gold"
          : "border-line hover:border-accent/65") +
        (withdrawn ? " opacity-60 grayscale-[35%]" : "")
      }
    >
      {/* Top Glow */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-10 left-1/2 h-28 w-40 -translate-x-1/2 rounded-full blur-2xl transition-opacity duration-300 ${
          player.isIconPlayer
            ? "bg-gold/25 group-hover:bg-gold/35"
            : "bg-primary/20 group-hover:bg-accent/25"
        }`}
      />

      {/* Top Row: Jersey Number & Position */}
      <div className="relative flex items-start justify-between">
        <span
          className={`font-display text-3xl leading-none tabular ${
            player.isIconPlayer ? "text-gold" : "text-accent"
          }`}
        >
          {player.jerseyNo ? `#${player.jerseyNo}` : "—"}
        </span>
        <div className="flex flex-col items-end gap-1">
          <span className="rounded-lg border border-line bg-bg/70 px-2 py-0.5 text-[10px] font-extrabold tracking-widest text-fg">
            {posCode}
          </span>
          {player.isIconPlayer ? (
            <span className="rounded-lg border border-gold/40 bg-gold/15 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-gold">
              Icon
            </span>
          ) : null}
        </div>
      </div>

      {/* Centered Portrait */}
      <div className="relative my-4 flex justify-center">
        <div
          className={`rounded-full p-1 ring-2 transition-transform duration-300 group-hover:scale-105 ${
            player.isIconPlayer
              ? "ring-gold/60 group-hover:ring-gold"
              : "ring-line group-hover:ring-accent"
          }`}
        >
          <Avatar
            name={player.player.name}
            asset={player.player.profilePic}
            className="h-20 w-20 rounded-full"
          />
        </div>
      </div>

      {/* Name & Footer */}
      <div className="relative mt-auto text-center">
        <h4 className="truncate font-display text-lg leading-tight text-fg transition-colors group-hover:text-accent">
          {player.player.name}
        </h4>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/70 pt-2.5 text-xs">
          <span className="font-bold text-fg tabular">
            {player.purchasePrice === null
              ? "No price"
              : formatCurrency(player.purchasePrice)}
          </span>
          <Badge tone={withdrawn ? undefined : "primary"}>
            {withdrawn ? "Withdrawn" : "Active"}
          </Badge>
        </div>
      </div>
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Group Standings Card                                               */
/* ------------------------------------------------------------------ */

function GroupStandingsCard({
  group,
  teamId,
  adminMode,
  fairPlayApplicable,
  isGroupStageCompleted,
}: {
  readonly group: SeasonStandings["groups"][number];
  readonly teamId: string;
  readonly adminMode: boolean;
  readonly fairPlayApplicable: boolean;
  readonly isGroupStageCompleted: boolean;
}) {
  const tableGroup: GroupStanding = {
    groupName: group.groupName,
    rows: group.rows.map((row) => ({
      position: row.position,
      team: {
        _id: row.team.teamId,
        name: row.team.displayName,
        logo: row.team.logo,
      },
      played: row.played,
      won: row.won,
      drawn: row.drawn,
      lost: row.lost,
      goalsFor: row.goalsScored,
      goalsAgainst: row.goalsConceded,
      goalDifference: row.goalDifference,
      points: row.points,
      fairPlayScore: row.fairPlayScore,
      qualified: row.qualified,
    })),
  };

  return (
    <GlassCard className="min-w-0 rounded-3xl p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-2xl text-fg">{group.groupName}</h3>
        <Badge tone="accent">{group.rows.length} teams</Badge>
      </div>
      <div className="min-w-0 max-w-full rounded-2xl border border-line bg-surface/50 p-2.5 sm:p-4">
        <StandingsTable
          group={tableGroup}
          fairPlayApplicable={fairPlayApplicable}
          adminMode={adminMode}
          currentTeamId={teamId}
          isGroupStageCompleted={isGroupStageCompleted}
        />
      </div>
      <p className="mt-3 text-xs text-muted">
        Points and positions are calculated from completed group-stage matches
        only.
      </p>
    </GlassCard>
  );
}

/* ------------------------------------------------------------------ */
/* Main Page                                                          */
/* ------------------------------------------------------------------ */

export function TeamDetailsPage({
  teamId,
  adminMode = false,
}: {
  readonly teamId: string;
  readonly adminMode?: boolean;
}) {
  const team = useServiceQuery(() => getTeamById(teamId), [teamId]);
  const seasons = useServiceQuery(() => getSeasons(), []);
  const [seasonId, setSeasonId] = useState("");
  const [activeTab, setActiveTab] = useState<TeamTab>("overview");
  const [jerseyManagementOpen, setJerseyManagementOpen] = useState(false);
  const [jerseySaving, setJerseySaving] = useState(false);

  const {
    register: registerJersey,
    handleSubmit: handleJerseySubmit,
    reset: resetJerseyForm,
    trigger: triggerJerseyValidation,
    formState: { errors: jerseyErrors },
  } = useForm<SeasonTeamJerseyNumbersFormValues>({
    resolver: zodResolver(
      seasonTeamJerseyNumbersFormSchema,
    ) as Resolver<SeasonTeamJerseyNumbersFormValues>,
    mode: "onChange",
    defaultValues: { players: [] },
  });

  useEffect(() => {
    if (!seasonId && seasons.data?.data.length) {
      const preferred = getDefaultSeason(seasons.data.data);
      if (preferred) setSeasonId(preferred._id);
    }
  }, [seasonId, seasons.data]);

  const dashboard = useServiceQuery(
    () =>
      seasonId
        ? getSeasonTeamDashboard(teamId, seasonId)
        : Promise.resolve(EMPTY_DASHBOARD),
    [teamId, seasonId],
  );
  const standings = useServiceQuery(
    () =>
      seasonId
        ? getSeasonStandings(seasonId)
        : Promise.resolve(EMPTY_STANDINGS),
    [seasonId],
  );
  const awardsQuery = useServiceQuery(
    () =>
      seasonId
        ? getSeasonAwards(seasonId)
        : Promise.resolve({
            success: true,
            message: "",
            data: [],
          } as { success: boolean; message: string; data: SeasonAward[] }),
    [seasonId],
  );

  const record = team.data?.data;
  const data = dashboard.data?.data;
  const teamAwards = (
    Array.isArray(awardsQuery.data?.data) ? awardsQuery.data.data : []
  ).filter(
    (award) =>
      award &&
      Array.isArray(award.recipients) &&
      award.recipients.some(
        (recipient) => recipient.seasonTeamRef === data?.seasonTeam?._id,
      ),
  );
  const manOfTheMatchAwards = data?.manOfTheMatchAwards ?? [];
  const jerseyPlayers =
    data?.squad.filter((player) => player.auctionStatus === "sold") ?? [];

  const openJerseyManagement = () => {
    resetJerseyForm({
      players: jerseyPlayers.map((player) => ({
        auctionLotId: player.auctionLotId,
        playerName: player.player.name,
        jerseyNo: player.jerseyNo === null ? "" : String(player.jerseyNo),
      })),
    });
    void triggerJerseyValidation("players");
    setJerseyManagementOpen(true);
  };

  const saveJerseyNumbers = async (
    values: SeasonTeamJerseyNumbersFormValues,
  ) => {
    if (!seasonId || !data?.seasonTeam?._id) return;

    const items = values.players.map((player) => ({
      auctionLotId: player.auctionLotId,
      jerseyNo: player.jerseyNo === "" ? null : Number(player.jerseyNo),
    }));

    setJerseySaving(true);
    try {
      await updateSeasonTeamJerseyNumbers(
        seasonId,
        data.seasonTeam._id,
        items,
      );
      toast.success("Jersey numbers updated successfully.");
      setJerseyManagementOpen(false);
      dashboard.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setJerseySaving(false);
    }
  };

  if (team.loading) {
    return (
      <PageContainer>
        <div className="space-y-6">
          <Skeleton className="h-80 rounded-4xl" />
          <Skeleton className="h-64 rounded-3xl" />
        </div>
      </PageContainer>
    );
  }

  if (team.error || !record) {
    return (
      <PageContainer>
        <ErrorState
          message={team.error || "Team not found"}
          onRetry={team.reload}
        />
      </PageContainer>
    );
  }

  const soldCount =
    data?.squad?.filter((player) => player.auctionStatus === "sold").length ??
    0;
  const withdrawnCount =
    data?.squad?.filter((player) => player.auctionStatus === "withdrawn")
      .length ?? 0;

  const topScorers: TopScorerItem[] =
    data?.stats.topScorers ??
    (data?.stats.topScorer
      ? [
          {
            rank: 1,
            player: data.stats.topScorer.player,
            goals: data.stats.topScorer.goals,
          },
        ]
      : []);

  const groupedSquad = POSITION_ORDER.map((pos) => ({
    position: pos,
    label: POSITION_LABEL[pos],
    players: (data?.squad ?? []).filter((p) => p.position === pos),
  })).filter((group) => group.players.length > 0);

  const tabs: ReadonlyArray<{
    readonly id: TeamTab;
    readonly label: string;
    readonly icon: ReactNode;
    readonly count?: number;
  }> = [
    {
      id: "overview",
      label: "Overview",
      icon: <LayoutGrid className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: "staff",
      label: "Management & Staff",
      icon: <UsersRound className="h-4 w-4" aria-hidden="true" />,
      count: data?.managers.length ?? 0,
    },
    {
      id: "squad",
      label: "Squad",
      icon: <Shirt className="h-4 w-4" aria-hidden="true" />,
      count: soldCount,
    },
    {
      id: "matches",
      label: "Matches",
      icon: <Swords className="h-4 w-4" aria-hidden="true" />,
      count:
        (data?.recentFixtures.length ?? 0) +
        (data?.upcomingFixtures.length ?? 0),
    },
    {
      id: "table",
      label: "Table & Honours",
      icon: <Trophy className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  return (
    <PageContainer>
      {adminMode ? (
        <div className="mb-4 space-y-3">
          <AdminPageBanner
            breadcrumb="Admin / Teams"
            title={record.name}
            description="Manage season-specific team activity, squad jerseys, and competition history."
          />
          <Link
            to="/admin/teams"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to teams
          </Link>
        </div>
      ) : null}

      {/* ===================== CINEMATIC STADIUM HERO ===================== */}
      <section className="relative isolate overflow-hidden rounded-4xl border border-line bg-bg-secondary shadow-glass">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-linear-to-r from-primary/60 via-accent to-gold/70"
        />

        {/* Backdrop Image or Pitch */}
        {record.poster ? (
          <img
            src={record.poster.url}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover opacity-45"
          />
        ) : (
          <div
            aria-hidden="true"
            className="pitch-stripes pointer-events-none absolute inset-0 -z-20 opacity-45"
          />
        )}
        <div
          aria-hidden="true"
          className="pitch-lines pointer-events-none absolute inset-0 -z-10 opacity-35"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-t from-bg-secondary via-bg-secondary/75 to-bg/40"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 -z-10 h-72 w-72 rounded-full bg-accent/20 blur-3xl"
        />

        {/* Giant Subtle Watermark */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-6 right-6 -z-10 hidden select-none font-display text-[8rem] leading-none tracking-tight text-fg/[0.04] lg:block"
        >
          {record.name}
        </span>

        {/* Hero Main Content */}
        <div className="relative flex flex-col gap-6 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between lg:p-10">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {/* Glowing Crest Pedestal */}
            <div className="relative w-fit shrink-0">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-2 rounded-3xl bg-accent/25 blur-xl"
              />
              <div className="relative rounded-3xl border border-accent/40 bg-glass-strong p-2 shadow-glass backdrop-blur-xl">
                {record.logo ? (
                  <img
                    src={record.logo.url}
                    alt={`${record.name} logo`}
                    className="h-24 w-24 rounded-2xl object-cover sm:h-28 sm:w-28"
                  />
                ) : (
                  <Avatar
                    name={record.name}
                    className="h-24 w-24 rounded-2xl sm:h-28 sm:w-28"
                  />
                )}
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-accent">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  CSL Club
                </span>
                {data?.participates ? (
                  <span className="rounded-full border border-line bg-bg/60 px-3 py-0.5 text-[11px] font-bold text-fg/85 backdrop-blur-md">
                    {soldCount} Squad Players
                  </span>
                ) : null}
              </div>

              <h1 className="mt-2.5 font-display text-4xl leading-[0.95] tracking-tight text-fg sm:text-5xl lg:text-6xl">
                {record.name}
              </h1>

              {/* Quick Hero Stat Strip */}
              {data?.participates ? (
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-muted">
                  <span>
                    <strong className="font-display text-base text-fg tabular">
                      {data.stats.played}
                    </strong>{" "}
                    Played
                  </span>
                  <span>
                    <strong className="font-display text-base text-success tabular">
                      {data.stats.won}
                    </strong>{" "}
                    Won
                  </span>
                  <span>
                    <strong className="font-display text-base text-accent tabular">
                      {data.stats.goalsScored}
                    </strong>{" "}
                    Goals
                  </span>
                  <span>
                    <strong className="font-display text-base text-info tabular">
                      {data.stats.cleanSheets}
                    </strong>{" "}
                    Clean Sheets
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          {/* Season Switcher */}
          <div className="w-full rounded-2xl border border-line bg-bg/70 p-3 backdrop-blur-xl lg:w-72 lg:shrink-0">
            <label
              htmlFor="team-season"
              className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-[0.16em] text-accent"
            >
              Season Archive
            </label>
            <Select
              id="team-season"
              value={seasonId}
              onChange={(event) => setSeasonId(event.target.value)}
            >
              <option value="">Select season</option>
              {seasons.data?.data.map((season) => (
                <option key={season._id} value={season._id}>
                  {season.name} · {season.year}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* ===================== INTEGRATED TAB BAR ===================== */}
        {data?.participates ? (
          <div className="relative border-t border-line/70 bg-bg/65 px-4 py-3 backdrop-blur-xl sm:px-8">
            <div
              role="tablist"
              aria-label="Team sections"
              className="flex flex-wrap items-center gap-2"
            >
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition-all sm:text-sm ${
                      isActive
                        ? "bg-accent text-accent-fg shadow-[0_8px_24px_-8px_var(--csl-accent)]"
                        : "border border-transparent bg-surface/50 text-muted hover:border-line hover:bg-surface hover:text-fg"
                    }`}
                  >
                    {tab.icon}
                    {tab.label}
                    {typeof tab.count === "number" ? (
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] tabular ${
                          isActive
                            ? "bg-accent-fg/15 text-accent-fg"
                            : "bg-bg-secondary text-muted"
                        }`}
                      >
                        {tab.count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      {/* ===================== LOADING / ERROR / NON-PARTICIPANT ===================== */}
      {dashboard.loading ? (
        <div className="mt-6 grid gap-5 lg:grid-cols-12">
          <Skeleton className="h-72 rounded-3xl lg:col-span-8" />
          <Skeleton className="h-72 rounded-3xl lg:col-span-4" />
        </div>
      ) : null}

      {dashboard.error ? (
        <div className="mt-6">
          <ErrorState message={dashboard.error} onRetry={dashboard.reload} />
        </div>
      ) : null}

      {data && !data.participates ? (
        <div className="mt-6">
          <EmptyNote icon={<Shield className="h-5 w-5" />}>
            This permanent team did not participate in the selected season.
          </EmptyNote>
        </div>
      ) : null}

      {/* ===================== TAB PANELS ===================== */}
      {data?.participates ? (
        <div className="mt-6">
          {/* TAB 1: OVERVIEW BENTO */}
          {activeTab === "overview" ? (
            <OverviewBento
              stats={data.stats}
              topScorers={topScorers}
              squad={data.squad}
              recentFixtures={data.recentFixtures}
              upcomingFixtures={data.upcomingFixtures}
              teamAwards={teamAwards}
              adminMode={adminMode}
              onSwitchTab={setActiveTab}
            />
          ) : null}

          {/* TAB 2: MANAGEMENT & SUPPORT STAFF */}
          {activeTab === "staff" ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line bg-glass px-5 py-4 backdrop-blur-xl">
                <div>
                  <h2 className="font-display text-2xl text-fg">
                    Management &amp; Support Staff
                  </h2>
                  <p className="text-xs text-muted">
                    Leadership, coaching, and backroom personnel assigned to
                    this club for the selected season
                  </p>
                </div>
                <span className="inline-flex items-center gap-2 rounded-full border border-info/30 bg-info/10 px-3.5 py-1.5 text-xs font-bold text-info">
                  <UsersRound className="h-3.5 w-3.5" aria-hidden="true" />
                  {data.managers.length}{" "}
                  {data.managers.length === 1 ? "Personnel" : "Personnel"}
                </span>
              </div>

              {data.managers.length ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {data.managers.map((manager: TeamManager) => (
                    <article
                      key={manager._id}
                      className="group relative flex flex-col items-center overflow-hidden rounded-3xl border border-line bg-linear-to-b from-surface/95 via-glass-strong to-bg-secondary px-4 py-6 text-center shadow-glass transition-all duration-300 hover:-translate-y-1 hover:border-info/55"
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-10 left-1/2 h-24 w-36 -translate-x-1/2 rounded-full bg-info/15 blur-2xl transition-opacity duration-300 group-hover:bg-info/25"
                      />

                      <div className="relative rounded-full p-1 ring-2 ring-info/35 transition-transform duration-300 group-hover:scale-105 group-hover:ring-info">
                        <Avatar
                          name={manager.name}
                          asset={manager.profilePic}
                          className="h-20 w-20 rounded-full"
                        />
                      </div>

                      <h3 className="relative mt-4 w-full truncate font-display text-lg leading-tight text-fg">
                        {manager.name}
                      </h3>

                      <span className="relative mt-2 inline-flex max-w-full items-center truncate rounded-lg border border-info/35 bg-info/12 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-info">
                        {manager.role ?? "Team Personnel"}
                      </span>
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyNote icon={<UsersRound className="h-5 w-5" />}>
                  No management or support personnel have been assigned to this
                  team for this season.
                </EmptyNote>
              )}
            </div>
          ) : null}

          {/* TAB 3: SQUAD (GROUPED TRADING CARDS) */}
          {activeTab === "squad" ? (
            <div className="space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line bg-glass px-5 py-4 backdrop-blur-xl">
                <div>
                  <h2 className="font-display text-2xl text-fg">
                    First-Team Squad
                  </h2>
                  <p className="text-xs text-muted">
                    {soldCount} active player(s) · {withdrawnCount} withdrawn in
                    history
                  </p>
                </div>
                {adminMode &&
                soldCount > 0 &&
                ["upcoming", "active"].includes(data.season.status) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="gold"
                    onClick={openJerseyManagement}
                  >
                    <Shirt className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    Manage Jersey Numbers
                  </Button>
                ) : null}
              </div>

              {groupedSquad.length ? (
                groupedSquad.map((group) => (
                  <div key={group.position}>
                    <div className="mb-4 flex items-center gap-3">
                      <h3 className="font-sans text-xs font-extrabold uppercase tracking-[0.18em] text-accent">
                        {group.label}
                      </h3>
                      <span className="h-px flex-1 bg-line" aria-hidden="true" />
                      <span className="text-xs font-bold text-muted tabular">
                        {group.players.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                      {group.players.map((player) => (
                        <PlayerShowcaseCard
                          key={player.player._id}
                          player={player}
                          adminMode={adminMode}
                        />
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <EmptyNote icon={<Shirt className="h-5 w-5" />}>
                  No players purchased for this season yet.
                </EmptyNote>
              )}
            </div>
          ) : null}

          {/* TAB 4: MATCHES */}
          {activeTab === "matches" ? (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-4 rounded-3xl border border-line bg-glass p-5 shadow-glass backdrop-blur-xl">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-2xl text-fg">
                    Recent Results
                  </h2>
                  <Badge tone="gold">{data.recentFixtures.length}</Badge>
                </div>
                {data.recentFixtures.length ? (
                  <div className="space-y-3">
                    {data.recentFixtures.map((fixture) => (
                      <BroadcastFixtureCard
                        key={fixture._id}
                        fixture={fixture}
                        completed
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyNote>No completed fixtures yet.</EmptyNote>
                )}
              </div>

              <div className="space-y-4 rounded-3xl border border-line bg-glass p-5 shadow-glass backdrop-blur-xl">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-2xl text-fg">
                    Upcoming Fixtures
                  </h2>
                  <Badge tone="accent">{data.upcomingFixtures.length}</Badge>
                </div>
                {data.upcomingFixtures.length ? (
                  <div className="space-y-3">
                    {data.upcomingFixtures.map((fixture) => (
                      <BroadcastFixtureCard
                        key={fixture._id}
                        fixture={fixture}
                        completed={false}
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyNote>No upcoming fixtures scheduled.</EmptyNote>
                )}
              </div>
            </div>
          ) : null}

          {/* TAB 5: TABLE, HONOURS & STAFF */}
          {activeTab === "table" ? (
            <div className="space-y-8">
              {/* Standings */}
              <div>
                {standings.loading ? (
                  <Skeleton className="h-52 rounded-3xl" />
                ) : standings.error ? (
                  <ErrorState
                    message={standings.error}
                    onRetry={standings.reload}
                  />
                ) : standings.data?.data.groups.length ? (
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
                    {standings.data.data.groups.map((group) => (
                      <GroupStandingsCard
                        key={group.groupRef ?? group.groupName}
                        group={group}
                        teamId={teamId}
                        adminMode={adminMode}
                        fairPlayApplicable={
                          standings.data?.data.season.groupStageEnabled !==
                          false
                        }
                        isGroupStageCompleted={
                          standings.data?.data.season.isGroupStageCompleted ===
                          true
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyNote>
                    No group standings are available for this season yet.
                  </EmptyNote>
                )}
              </div>

              {/* Trophy Cabinet */}
              <div className="relative overflow-hidden rounded-3xl border border-gold/30 bg-glass p-5 shadow-glass backdrop-blur-xl sm:p-6">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-gold/20 blur-3xl"
                />
                <div className="relative mb-4 flex items-center justify-between">
                  <h2 className="font-display text-2xl text-fg">
                    Season Honours &amp; Awards
                  </h2>
                  <Badge tone="gold">{teamAwards.length + manOfTheMatchAwards.length} honour(s)</Badge>
                </div>
                {awardsQuery.loading ? (
                  <Skeleton className="h-24 rounded-2xl" />
                ) : awardsQuery.error ? (
                  <ErrorState
                    message={awardsQuery.error}
                    onRetry={awardsQuery.reload}
                  />
                ) : teamAwards.length || manOfTheMatchAwards.length ? (
                  <div className="relative grid gap-4 sm:grid-cols-2">
                    {teamAwards.map((award) => (
                      <article
                        key={award._id}
                        className="rounded-2xl border border-gold/30 bg-surface/80 p-4"
                      >
                        <div className="flex items-start gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-gold">
                            <Award className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <div>
                            <h3 className="font-display text-lg text-fg">
                              {award.title}
                            </h3>
                            <p className="text-xs font-semibold capitalize text-gold">
                              {award.awardType.replaceAll("_", " ")}
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {award.recipients
                            .filter(
                              (recipient) =>
                                recipient.seasonTeamRef ===
                                data.seasonTeam?._id,
                            )
                            .map((recipient) => (
                              <div
                                key={recipient._id}
                                className="flex items-center gap-2 rounded-xl border border-line bg-bg-secondary/80 p-2 pr-3"
                              >
                                <img
                                  src={
                                    recipient.profileImageSnapshot?.url ??
                                    recipient.teamLogoSnapshot?.url ??
                                    "https://placehold.co/64x64?text=CSL"
                                  }
                                  alt=""
                                  className="h-8 w-8 rounded-full object-cover"
                                />
                                <div>
                                  <p className="text-sm font-semibold text-fg">
                                    {recipient.displayNameSnapshot}
                                  </p>
                                  <p className="text-[11px] text-muted">
                                    {recipient.teamNameSnapshot}
                                  </p>
                                </div>
                              </div>
                            ))}
                        </div>
                      </article>
                    ))}
                    {manOfTheMatchAwards.map((honour) => (
                      <article key={honour._id} className="rounded-2xl border border-gold/30 bg-surface/80 p-4">
                        <div className="flex items-start gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-gold"><Trophy className="h-5 w-5" aria-hidden="true" /></span>
                          <div className="min-w-0">
                            <h3 className="font-display text-lg text-fg">Man of the Match</h3>
                            <p className="text-xs font-semibold text-gold">Match {honour.matchNumber} · {honour.stage.replaceAll("_", " ")}</p>
                            {honour.opponent ? (
                              <div className="mt-1.5 flex min-w-0 items-center gap-2 text-xs text-muted">
                                <span className="shrink-0 font-semibold uppercase tracking-wide">vs</span>
                                {honour.opponent.logo?.url ? (
                                  <img
                                    src={honour.opponent.logo.url}
                                    alt=""
                                    className="h-5 w-5 shrink-0 rounded object-contain"
                                  />
                                ) : (
                                  <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
                                )}
                                <span className="truncate font-semibold text-fg">{honour.opponent.displayName}</span>
                              </div>
                            ) : null}
                            <p className="mt-1 text-xs text-muted">{honour.season.name} · {honour.season.year}</p>
                            <Link to={adminMode ? "/admin/players/$playerId" : "/players/$playerId"} params={{ playerId: honour.player._id }} className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-accent hover:underline">
                              <Avatar name={honour.player.name} asset={honour.player.profilePic} className="h-7 w-7" />
                              {honour.player.name}
                            </Link>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <EmptyNote icon={<Award className="h-5 w-5" />}>
                    No season achievements recorded for this team yet.
                  </EmptyNote>
                )}
              </div>


            </div>
          ) : null}
        </div>
      ) : null}

      {/* ===================== JERSEY MANAGEMENT MODAL ===================== */}
      <Modal
        open={jerseyManagementOpen}
        title="Manage Jersey Numbers"
        description="Assign or change numbers for this season's current squad. Numbers must be unique within this team; leave a field blank when a player has no number."
        onClose={() => setJerseyManagementOpen(false)}
      >
        <form
          className="grid gap-4"
          onSubmit={handleJerseySubmit(saveJerseyNumbers)}
        >
          <div className="grid gap-2.5">
            {jerseyPlayers.map((player, index) => {
              const fieldError =
                jerseyErrors.players?.[index]?.jerseyNo?.message;
              const jerseyField = registerJersey(`players.${index}.jerseyNo`);
              return (
                <div
                  key={player.auctionLotId}
                  className="flex items-center gap-3 rounded-2xl border border-line bg-glass p-3"
                >
                  <Avatar
                    name={player.player.name}
                    asset={player.player.profilePic}
                    className="h-11 w-11 shrink-0 rounded-xl"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-fg">
                      {player.player.name}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {POSITION_SHORT[player.position] ?? player.position}
                    </p>
                  </div>
                  <div className="w-32 shrink-0">
                    <label
                      htmlFor={`jersey-${player.auctionLotId}`}
                      className="mb-1 block text-[11px] font-semibold text-muted"
                    >
                      Jersey no.
                    </label>
                    <Input
                      id={`jersey-${player.auctionLotId}`}
                      type="number"
                      min="1"
                      max="99"
                      step="1"
                      inputMode="numeric"
                      placeholder="—"
                      aria-label={`Jersey number for ${player.player.name}`}
                      aria-invalid={Boolean(fieldError)}
                      {...jerseyField}
                      onChange={async (event) => {
                        await jerseyField.onChange(event);
                        await triggerJerseyValidation("players");
                      }}
                    />
                    <FieldError message={fieldError} />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted">
            Saving jersey numbers does not reopen or modify the auction,
            purchase prices, player designations or team assignments.
          </p>
          <div className="flex flex-col-reverse justify-end gap-2 border-t border-line pt-4 sm:flex-row">
            <Button
              type="button"
              variant="surface"
              disabled={jerseySaving}
              onClick={() => setJerseyManagementOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={jerseySaving}>
              {jerseySaving ? "Saving…" : "Save jersey numbers"}
            </Button>
          </div>
        </form>
      </Modal>
    </PageContainer>
  );
}