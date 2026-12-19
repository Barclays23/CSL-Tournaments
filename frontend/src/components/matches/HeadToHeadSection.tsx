import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flag,
  ShieldCheck,
  Target,
  Trophy,
} from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getHeadToHead } from "@/services/headToHeadService";
import type {
  HeadToHeadMatchHistory,
  HeadToHeadOutcome,
  HeadToHeadRecord,
  HeadToHeadTeam,
} from "@/types/headToHead.types";
import { formatDate } from "@/utils/formatDate";
import { STAGE_LABEL } from "@/utils/matchDetails";

const PAGE_SIZE = 10;

const METHOD_LABEL: Record<string, string> = {
  regular_time: "Regular time",
  extra_time: "Extra time",
  penalty_shootout: "Penalty shootout",
  toss: "Toss decision",
  official_result: "Official result",
};

interface ComparisonRow {
  label: string;
  leftValue: string | number;
  rightValue: string | number;
  leftBarValue?: number;
  rightBarValue?: number;
}

function SectionHeading({
  icon: Icon,
  title,
  subtitle,
}: {
  icon: typeof Activity;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-primary/15 bg-primary/10 text-primary">
        <Icon size={19} />
      </span>
      <div className="min-w-0">
        <h3 className="font-display text-lg text-fg sm:text-xl">{title}</h3>
        {subtitle ? <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted sm:text-sm">{subtitle}</p> : null}
      </div>
    </div>
  );
}

function TeamHeader({
  team,
  side,
  compact = false,
}: {
  team: HeadToHeadTeam;
  side: "a" | "b";
  compact?: boolean;
}) {
  const isRight = side === "b";

  return (
    <div className={"flex min-w-0 items-center gap-2 " + (isRight ? "flex-row-reverse justify-start text-right" : "justify-start text-left")}>
      <Avatar
        name={team.name}
        asset={team.logo}
        className={
          (compact ? "h-8 w-8 rounded-xl" : "h-12 w-12 rounded-2xl") +
          (isRight ? " bg-info/10" : " bg-primary/10") +
          " shrink-0 object-contain p-1"
        }
      />
      <div className="min-w-0">
        <p className={(compact ? "text-xs sm:text-sm" : "text-sm sm:text-base") + " line-clamp-2 font-display leading-tight text-fg"}>
          {team.name}
        </p>
        {team.shortName ? <p className="mt-0.5 truncate text-[10px] text-muted sm:text-xs">{team.shortName}</p> : null}
      </div>
    </div>
  );
}

function MirroredComparison({
  teamA,
  teamB,
  rows,
}: {
  teamA: HeadToHeadTeam;
  teamB: HeadToHeadTeam;
  rows: ComparisonRow[];
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[minmax(0,1fr)_38px_minmax(0,1fr)] items-center gap-2 border-b border-line/60 pb-4 sm:grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)] sm:gap-4">
        <TeamHeader team={teamA} side="a" compact />
        <div className="flex justify-center">
          <span className="rounded-full border border-line bg-surface/80 px-2 py-1 text-[9px] font-black tracking-wider text-muted sm:text-[10px]">
            VS
          </span>
        </div>
        <TeamHeader team={teamB} side="b" compact />
      </div>

      <div className="space-y-4">
        {rows.map((row) => {
          const leftBar = row.leftBarValue === undefined ? 0 : Math.max(0, row.leftBarValue);
          const rightBar = row.rightBarValue === undefined ? 0 : Math.max(0, row.rightBarValue);
          const maximum = Math.max(leftBar, rightBar, 1);
          const hasBars = row.leftBarValue !== undefined || row.rightBarValue !== undefined;
          const leftWidth = (leftBar / maximum) * 100;
          const rightWidth = (rightBar / maximum) * 100;

          return (
            <div
              key={row.label}
              className="grid grid-cols-[minmax(0,1fr)_88px_minmax(0,1fr)] items-center gap-x-2 sm:grid-cols-[minmax(0,1fr)_148px_minmax(0,1fr)] sm:gap-x-5"
            >
              <div className="min-w-0 space-y-1.5 text-right">
                <p className="truncate text-sm font-bold tabular-nums text-fg sm:text-base">{row.leftValue}</p>
                {hasBars ? (
                  <div className="flex h-2 w-full justify-end overflow-hidden rounded-full bg-surface">
                    <span className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: leftWidth + "%" }} />
                  </div>
                ) : null}
              </div>

              <p className="px-0.5 text-center text-[10px] font-semibold leading-tight text-muted sm:text-xs">
                {row.label}
              </p>

              <div className="min-w-0 space-y-1.5 text-left">
                <p className="truncate text-sm font-bold tabular-nums text-fg sm:text-base">{row.rightValue}</p>
                {hasBars ? (
                  <div className="flex h-2 w-full justify-start overflow-hidden rounded-full bg-surface">
                    <span className="h-full rounded-full bg-info transition-[width] duration-500" style={{ width: rightWidth + "%" }} />
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MethodBadge({ method }: { method: string }) {
  return (
    <Badge tone={method === "penalty_shootout" || method === "toss" ? "gold" : method === "official_result" ? "info" : "neutral"}>
      {METHOD_LABEL[method] ?? method}
    </Badge>
  );
}

function RecordLink({
  record,
  label,
  side,
}: {
  record: HeadToHeadRecord | null;
  label: string;
  side: "a" | "b";
}) {
  const alignment = side === "a" ? "text-right" : "text-left";

  if (!record) {
    return (
      <div aria-label={label} className={"rounded-xl border border-dashed border-line/70 bg-surface/35 p-3 " + alignment}>
        <p className="text-xs text-muted">No record</p>
      </div>
    );
  }

  return (
    <Link
      to="/matches/$matchId"
      params={{ matchId: record.matchId }}
      search={{ seasonId: record.seasonId }}
      aria-label={label}
      className={"block min-w-0 rounded-xl border border-line/70 bg-surface/45 p-3 transition hover:border-accent/50 hover:bg-surface " + alignment}
    >
      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted">{record.seasonName}</p>
      <p className="mt-1 font-display text-lg tabular-nums text-fg">{record.goalsFor}–{record.goalsAgainst}</p>
      <p className="mt-1 truncate text-xs font-semibold text-fg">{record.opponentName}</p>
      <p className="mt-0.5 text-[10px] text-muted">{formatDate(record.matchDate)} · {STAGE_LABEL[record.stage]}</p>
    </Link>
  );
}

function FormTokens({ outcomes, side }: { outcomes: HeadToHeadOutcome[]; side: "a" | "b" }) {
  const justify = side === "a" ? "justify-end" : "justify-start";

  if (!outcomes.length) {
    return <p className={"text-[11px] text-muted " + (side === "a" ? "text-right" : "text-left")}>No completed meetings</p>;
  }

  return (
    <div className={"flex flex-wrap gap-1.5 " + justify}>
      {outcomes.map((outcome, index) => (
        <span
          key={index}
          title={outcome === "W" ? "Win" : outcome === "D" ? "Draw" : "Loss"}
          className={
            "flex h-7 w-7 items-center justify-center rounded-lg text-[11px] font-black " +
            (outcome === "W"
              ? "bg-success/15 text-success"
              : outcome === "D"
                ? "bg-surface text-muted"
                : "bg-danger/15 text-danger")
          }
        >
          {outcome}
        </span>
      ))}
    </div>
  );
}

function HistoryCard({ meeting }: { meeting: HeadToHeadMatchHistory }) {
  const resultLabel = meeting.winner ? meeting.winner.teamName + " won" : "Draw";

  return (
    <Link
      to="/matches/$matchId"
      params={{ matchId: meeting.matchId }}
      search={{ seasonId: meeting.seasonId }}
      className="block rounded-2xl border border-line/70 bg-surface/40 p-3 transition hover:border-accent/50 hover:bg-surface/80 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted sm:text-xs">
          <span className="font-semibold text-fg">{meeting.seasonName}</span>
          <span>·</span>
          <span>Match {meeting.matchNumber}</span>
          <span>·</span>
          <span>{formatDate(meeting.matchDate)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={meeting.winner ? "accent" : "neutral"}>{resultLabel}</Badge>
          {meeting.isTwoLeggedTie ? <Badge tone="info">Leg {meeting.legNumber} · Two-legged</Badge> : null}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Avatar name={meeting.homeTeam.name} asset={meeting.homeTeam.logo} className="h-8 w-8 shrink-0 rounded-xl object-contain p-0.5 sm:h-9 sm:w-9" />
          <span className="min-w-0 truncate text-xs font-semibold text-fg sm:text-sm">{meeting.homeTeam.name}</span>
        </div>
        <div className="text-center">
          <p className="font-display text-xl tabular-nums text-fg sm:text-2xl">
            {meeting.homeScore} <span className="text-muted">–</span> {meeting.awayScore}
          </p>
          <p className="text-[9px] text-muted sm:text-[10px]">Actual goals</p>
        </div>
        <div className="flex min-w-0 items-center justify-end gap-2 text-right">
          <span className="min-w-0 truncate text-xs font-semibold text-fg sm:text-sm">{meeting.awayTeam.name}</span>
          <Avatar name={meeting.awayTeam.name} asset={meeting.awayTeam.logo} className="h-8 w-8 shrink-0 rounded-xl object-contain p-0.5 sm:h-9 sm:w-9" />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>{STAGE_LABEL[meeting.stage]}</span>
          <span>·</span>
          <MethodBadge method={meeting.decidingMethod} />
        </div>
        {meeting.penaltyShootout ? (
          <p className="text-xs font-semibold text-gold">
            Pen {meeting.penaltyShootout.homeTeamScore}–{meeting.penaltyShootout.awayTeamScore}
          </p>
        ) : null}
      </div>
    </Link>
  );
}

function SharedMeetingCard({
  title,
  meeting,
}: {
  title: string;
  meeting: HeadToHeadMatchHistory | null;
}) {
  return (
    <div className="rounded-2xl border border-line/70 bg-surface/40 p-3 sm:p-4">
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{title}</p>
      {meeting ? (
        <Link
          to="/matches/$matchId"
          params={{ matchId: meeting.matchId }}
          search={{ seasonId: meeting.seasonId }}
          className="mt-2 block rounded-lg transition hover:text-primary"
        >
          <p className="font-display text-xl tabular-nums text-fg">{meeting.homeScore}–{meeting.awayScore}</p>
          <p className="mt-1 truncate text-xs font-semibold text-fg">{meeting.homeTeam.name} vs {meeting.awayTeam.name}</p>
          <p className="mt-1 text-[11px] text-muted">{meeting.seasonName} · {formatDate(meeting.matchDate)}</p>
        </Link>
      ) : (
        <p className="mt-3 text-sm text-muted">No completed meetings</p>
      )}
    </div>
  );
}

export function HeadToHeadSection({
  teamAId,
  teamBId,
}: {
  teamAId: string | null;
  teamBId: string | null;
}) {
  const [pageState, setPageState] = useState({ identity: "", page: 1 });
  const identity = (teamAId ?? "") + ":" + (teamBId ?? "");
  const page = pageState.identity === identity ? pageState.page : 1;
  const setPage = (next: number | ((value: number) => number)) => {
    setPageState((current) => ({
      identity,
      page: typeof next === "function" ? next(current.identity === identity ? current.page : 1) : next,
    }));
  };
  const enabled = Boolean(teamAId && teamBId && teamAId !== teamBId);
  const query = useServiceQuery(
    () => getHeadToHead(teamAId ?? "", teamBId ?? "", page, PAGE_SIZE),
    [teamAId, teamBId, page],
    enabled,
  );
  const data = query.data?.data;

  if (!teamAId || !teamBId) {
    return (
      <GlassCard className="p-5">
        <SectionHeading icon={Activity} title="Head-to-Head" />
        <p className="text-sm text-muted">
          Historical comparison is unavailable because permanent team details are missing for this fixture.
        </p>
      </GlassCard>
    );
  }

  if (!enabled) {
    return (
      <GlassCard className="p-5">
        <SectionHeading icon={Activity} title="Head-to-Head" />
        <p className="text-sm text-muted">A comparison requires two different permanent teams.</p>
      </GlassCard>
    );
  }

  if (query.loading && !data) {
    return (
      <GlassCard className="space-y-4 p-5">
        <SectionHeading icon={Activity} title="Head-to-Head" subtitle="Loading all-season meetings and records" />
        <Skeleton className="h-28" />
        <Skeleton className="h-56" />
        <Skeleton className="h-48" />
      </GlassCard>
    );
  }

  if (query.error || !data) {
    return (
      <GlassCard className="p-5">
        <div className="flex items-start justify-between gap-4">
          <SectionHeading icon={Activity} title="Head-to-Head" />
          <button
            type="button"
            onClick={query.reload}
            className="rounded-xl border border-line px-3 py-1.5 text-xs font-semibold text-fg transition hover:bg-surface"
          >
            Retry
          </button>
        </div>
        <p className="text-sm text-danger">{query.error || "Head-to-Head statistics could not be loaded."}</p>
      </GlassCard>
    );
  }

  const { teamA, teamB } = data.teams;
  const a = data.summary.teamA;
  const b = data.summary.teamB;
  const outcomeTotal = Math.max(1, a.wins + b.wins + data.summary.draws);
  const aWidth = (a.wins / outcomeTotal) * 100;
  const drawWidth = (data.summary.draws / outcomeTotal) * 100;
  const bWidth = (b.wins / outcomeTotal) * 100;
  const recentA = data.recentMeetings.map((meeting) => meeting.teamAOutcome);
  const recentB = data.recentMeetings.map((meeting) => meeting.teamBOutcome);

  const goalsRows: ComparisonRow[] = [
    { label: "Goals scored", leftValue: a.goalsScored, rightValue: b.goalsScored, leftBarValue: a.goalsScored, rightBarValue: b.goalsScored },
    { label: "Goals conceded", leftValue: a.goalsConceded, rightValue: b.goalsConceded, leftBarValue: a.goalsConceded, rightBarValue: b.goalsConceded },
    {
      label: "Goal difference",
      leftValue: a.goalDifference > 0 ? "+" + a.goalDifference : a.goalDifference,
      rightValue: b.goalDifference > 0 ? "+" + b.goalDifference : b.goalDifference,
      leftBarValue: Math.abs(a.goalDifference),
      rightBarValue: Math.abs(b.goalDifference),
    },
    {
      label: "Goals / match",
      leftValue: a.averageGoalsScoredPerMeeting.toFixed(2),
      rightValue: b.averageGoalsScoredPerMeeting.toFixed(2),
      leftBarValue: a.averageGoalsScoredPerMeeting,
      rightBarValue: b.averageGoalsScoredPerMeeting,
    },
    { label: "Clean sheets", leftValue: a.cleanSheets, rightValue: b.cleanSheets, leftBarValue: a.cleanSheets, rightBarValue: b.cleanSheets },
    {
      label: "Win rate",
      leftValue: a.winPercentage.toFixed(1) + "%",
      rightValue: b.winPercentage.toFixed(1) + "%",
      leftBarValue: a.winPercentage,
      rightBarValue: b.winPercentage,
    },
  ];

  const disciplineRows: ComparisonRow[] = [
    { label: "Yellow cards", leftValue: a.discipline.yellowCards, rightValue: b.discipline.yellowCards, leftBarValue: a.discipline.yellowCards, rightBarValue: b.discipline.yellowCards },
    {
      label: "Second yellows",
      leftValue: a.discipline.secondYellowCards,
      rightValue: b.discipline.secondYellowCards,
      leftBarValue: a.discipline.secondYellowCards,
      rightBarValue: b.discipline.secondYellowCards,
    },
    {
      label: "Direct reds",
      leftValue: a.discipline.directRedCards,
      rightValue: b.discipline.directRedCards,
      leftBarValue: a.discipline.directRedCards,
      rightBarValue: b.discipline.directRedCards,
    },
    {
      label: "Total cards",
      leftValue: a.discipline.totalRecordedCards,
      rightValue: b.discipline.totalRecordedCards,
      leftBarValue: a.discipline.totalRecordedCards,
      rightBarValue: b.discipline.totalRecordedCards,
    },
    {
      label: "Fair Play points",
      leftValue: a.discipline.disciplinePoints,
      rightValue: b.discipline.disciplinePoints,
      leftBarValue: a.discipline.disciplinePoints,
      rightBarValue: b.discipline.disciplinePoints,
    },
  ];

  const decidingRows: ComparisonRow[] = [
    {
      label: "Regular time / ET",
      leftValue: a.decidingMethodWins.regularTimeOrExtraTime,
      rightValue: b.decidingMethodWins.regularTimeOrExtraTime,
      leftBarValue: a.decidingMethodWins.regularTimeOrExtraTime,
      rightBarValue: b.decidingMethodWins.regularTimeOrExtraTime,
    },
    {
      label: "Penalty shootout",
      leftValue: a.decidingMethodWins.penaltyShootout,
      rightValue: b.decidingMethodWins.penaltyShootout,
      leftBarValue: a.decidingMethodWins.penaltyShootout,
      rightBarValue: b.decidingMethodWins.penaltyShootout,
    },
    {
      label: "Toss decision",
      leftValue: a.decidingMethodWins.toss,
      rightValue: b.decidingMethodWins.toss,
      leftBarValue: a.decidingMethodWins.toss,
      rightBarValue: b.decidingMethodWins.toss,
    },
    {
      label: "Official result",
      leftValue: a.decidingMethodWins.officialResult,
      rightValue: b.decidingMethodWins.officialResult,
      leftBarValue: a.decidingMethodWins.officialResult,
      rightBarValue: b.decidingMethodWins.officialResult,
    },
  ];

  const venueRows: ComparisonRow[] = [
    {
      label: "Home record",
      leftValue: a.homeRecord.wins + "W · " + a.homeRecord.draws + "D · " + a.homeRecord.losses + "L",
      rightValue: b.homeRecord.wins + "W · " + b.homeRecord.draws + "D · " + b.homeRecord.losses + "L",
    },
    {
      label: "Away record",
      leftValue: a.awayRecord.wins + "W · " + a.awayRecord.draws + "D · " + a.awayRecord.losses + "L",
      rightValue: b.awayRecord.wins + "W · " + b.awayRecord.draws + "D · " + b.awayRecord.losses + "L",
    },
  ];

  return (
    <section className="space-y-4 sm:space-y-5">
      <GlassCard className="overflow-hidden border-primary/15 bg-gradient-to-br from-glass via-glass to-primary/5 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">All-time rivalry</p>
            <h2 className="mt-1 font-display text-2xl text-fg sm:text-3xl">Head-to-Head</h2>
            <p className="mt-1 text-xs text-muted sm:text-sm">A complete comparison across every shared season.</p>
          </div>
          <Badge tone="info" className="px-3 py-1.5">{data.summary.totalMeetings} meetings</Badge>
        </div>

        <div className="mt-6 rounded-2xl border border-line/70 bg-surface/45 p-3 sm:p-5">
          <div className="grid grid-cols-[minmax(0,1fr)_38px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)] sm:gap-4">
            <TeamHeader team={teamA} side="a" />
            <div className="flex justify-center">
              <span className="rounded-full border border-line bg-glass px-2.5 py-1.5 text-[10px] font-black tracking-wider text-muted">VS</span>
            </div>
            <div className="flex justify-end">
              <TeamHeader team={teamB} side="b" />
            </div>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-2 text-center">
            <div className="min-w-0">
              <p className="font-display text-3xl tabular-nums text-primary sm:text-4xl">{a.wins}</p>
              <p className="mt-1 truncate text-[10px] font-semibold text-muted sm:text-xs">{teamA.shortName || teamA.name} wins</p>
            </div>
            <div className="min-w-0 border-x border-line/60 px-1">
              <p className="font-display text-3xl tabular-nums text-fg sm:text-4xl">{data.summary.draws}</p>
              <p className="mt-1 text-[10px] font-semibold text-muted sm:text-xs">Draws</p>
            </div>
            <div className="min-w-0">
              <p className="font-display text-3xl tabular-nums text-info sm:text-4xl">{b.wins}</p>
              <p className="mt-1 truncate text-[10px] font-semibold text-muted sm:text-xs">{teamB.shortName || teamB.name} wins</p>
            </div>
          </div>

          <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-surface shadow-inner">
            <span className="bg-primary transition-all duration-500" style={{ width: aWidth + "%" }} />
            <span className="bg-muted/50 transition-all duration-500" style={{ width: drawWidth + "%" }} />
            <span className="bg-info transition-all duration-500" style={{ width: bWidth + "%" }} />
          </div>
          <div className="mt-2 flex justify-between text-[10px] font-medium tabular-nums text-muted">
            <span>{a.wins} wins</span>
            <span>{data.summary.draws} draws</span>
            <span>{b.wins} wins</span>
          </div>
        </div>

        {!data.completeness.isComplete ? (
          <div className="mt-4 rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs text-fg">
            <p className="font-semibold">Historical records are not fully verified</p>
            <p className="mt-1 leading-relaxed text-muted">
              {data.completeness.fullyVerifiedSeasons} of {data.completeness.participatingSeasons} shared seasons are marked complete.
              Totals include available eligible records and may be incomplete.
            </p>
            {data.completeness.incompleteSeasons.length ? (
              <p className="mt-1 text-[11px] text-muted">
                Needs verification: {data.completeness.incompleteSeasons.map((season) => season.seasonName).join(", ")}
              </p>
            ) : null}
          </div>
        ) : null}

        {data.summary.totalMeetings === 0 ? (
          <p className="mt-4 rounded-xl border border-line/60 bg-surface/50 p-4 text-sm text-muted">
            No eligible completed meetings between these teams have been recorded yet.
          </p>
        ) : null}
      </GlassCard>

      <GlassCard className="p-4 sm:p-6">
        <SectionHeading
          icon={Target}
          title="Goals comparison"
          subtitle="Actual on-field goals only. Extra-time goals are included; penalty shootout kicks and administrative score adjustments are excluded."
        />
        <MirroredComparison teamA={teamA} teamB={teamB} rows={goalsRows} />
      </GlassCard>

      <GlassCard className="p-4 sm:p-6">
        <SectionHeading
          icon={ShieldCheck}
          title="Discipline comparison"
          subtitle="Cards shown side by side across eligible meetings. Fair Play points use the season discipline scoring rules; lower points indicate better discipline."
        />
        <MirroredComparison teamA={teamA} teamB={teamB} rows={disciplineRows} />
      </GlassCard>

      <GlassCard className="p-4 sm:p-6">
        <SectionHeading
          icon={Activity}
          title="How matches were decided"
          subtitle="Winning methods only. Each completed meeting contributes at most one deciding result."
        />
        <MirroredComparison teamA={teamA} teamB={teamB} rows={decidingRows} />
        {data.summary.officialResultMeetings > 0 ? (
          <p className="mt-4 rounded-xl border border-line/60 bg-surface/40 p-3 text-[11px] leading-relaxed text-muted">
            {data.summary.officialResultMeetings} meeting(s) were resolved through an Official Result. Administrative score adjustments do not alter the goal totals above.
          </p>
        ) : null}
      </GlassCard>

      <GlassCard className="p-4 sm:p-6">
        <SectionHeading
          icon={Activity}
          title="Home & away comparison"
          subtitle="Each team’s record when listed as the home or away side in these head-to-head fixtures."
        />
        <MirroredComparison teamA={teamA} teamB={teamB} rows={venueRows} />
      </GlassCard>

      <GlassCard className="p-4 sm:p-6">
        <SectionHeading
          icon={Trophy}
          title="Historical records"
          subtitle="Best and worst results are based on actual on-field goals, not shootout or administrative scores."
        />

        <div className="space-y-3">
          {[
            { label: "Biggest victory", teamARecord: a.records.biggestVictory, teamBRecord: b.records.biggestVictory },
            { label: "Biggest defeat", teamARecord: a.records.biggestDefeat, teamBRecord: b.records.biggestDefeat },
            { label: "Most recent victory", teamARecord: a.records.mostRecentVictory, teamBRecord: b.records.mostRecentVictory },
          ].map((recordRow) => (
            <div
              key={recordRow.label}
              className="grid grid-cols-[minmax(0,1fr)_76px_minmax(0,1fr)] items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)] sm:gap-4"
            >
              <RecordLink record={recordRow.teamARecord} label={recordRow.label} side="a" />
              <div className="flex items-center justify-center rounded-xl bg-surface/35 px-1 text-center text-[10px] font-semibold leading-tight text-muted sm:text-xs">
                {recordRow.label}
              </div>
              <RecordLink record={recordRow.teamBRecord} label={recordRow.label} side="b" />
            </div>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-line/70 bg-surface/40 p-3 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Longest unbeaten run</p>
            <p className="mt-1 font-display text-2xl tabular-nums text-primary">{a.records.longestUnbeatenRun.matches}</p>
            <p className="text-[10px] text-muted">{teamA.shortName || teamA.name}</p>
          </div>
          <div className="rounded-xl border border-line/70 bg-surface/40 p-3 text-left">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Longest unbeaten run</p>
            <p className="mt-1 font-display text-2xl tabular-nums text-info">{b.records.longestUnbeatenRun.matches}</p>
            <p className="text-[10px] text-muted">{teamB.shortName || teamB.name}</p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <SharedMeetingCard title="Most recent meeting" meeting={data.summary.mostRecentMeeting} />
          <SharedMeetingCard title="Highest-scoring meeting" meeting={data.summary.highestScoringMeeting} />
        </div>

        <div className="mt-5 rounded-2xl border border-line/60 bg-surface/30 p-3 sm:p-4">
          <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">Recent form · latest meeting first</p>
          <div className="grid grid-cols-[minmax(0,1fr)_76px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)] sm:gap-4">
            <FormTokens outcomes={recentA} side="a" />
            <p className="text-center text-[10px] font-semibold text-muted">Last {data.recentMeetings.length}</p>
            <FormTokens outcomes={recentB} side="b" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-line/50 pt-3 text-[10px] text-muted">
            <p className="text-right">{teamA.shortName || teamA.name}: W / D / L</p>
            <p className="text-left">{teamB.shortName || teamB.name}: W / D / L</p>
          </div>
        </div>
      </GlassCard>

      <GlassCard className="p-4 sm:p-6">
        <SectionHeading
          icon={CalendarDays}
          title="Match history"
          subtitle="Each eligible completed fixture is counted once, including each leg of a two-legged tie."
        />
        <div className="space-y-3">
          {data.history.items.length ? (
            data.history.items.map((meeting) => <HistoryCard key={meeting.matchId} meeting={meeting} />)
          ) : (
            <p className="rounded-xl bg-surface/50 p-4 text-sm text-muted">No eligible match history is available.</p>
          )}
        </div>

        {data.history.pagination.totalPages > 1 ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-4">
            <p className="text-xs tabular-nums text-muted">
              Page {page} of {data.history.pagination.totalPages} · {data.history.pagination.total} meetings
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1 || query.loading}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-line px-3 py-2 text-xs font-semibold text-fg transition enabled:hover:bg-surface disabled:opacity-40"
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <button
                type="button"
                disabled={page >= data.history.pagination.totalPages || query.loading}
                onClick={() => setPage((value) => Math.min(data.history.pagination.totalPages, value + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-line px-3 py-2 text-xs font-semibold text-fg transition enabled:hover:bg-surface disabled:opacity-40"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        ) : null}
      </GlassCard>

      <GlassCard className="p-4 sm:p-6">
        <SectionHeading
          icon={Flag}
          title="Season-wise history"
          subtitle="Only seasons in which both permanent teams participated are included."
        />
        {data.seasonBreakdown.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] border-separate border-spacing-y-1 text-left text-xs">
              <thead>
                <tr className="text-muted">
                  <th className="px-3 py-2 font-semibold">Season</th>
                  <th className="px-3 py-2 text-center font-semibold">Meetings</th>
                  <th className="px-3 py-2 text-center font-semibold">{teamA.shortName || "A"} W</th>
                  <th className="px-3 py-2 text-center font-semibold">Draw</th>
                  <th className="px-3 py-2 text-center font-semibold">{teamB.shortName || "B"} W</th>
                  <th className="px-3 py-2 text-center font-semibold">Goals</th>
                  <th className="px-3 py-2 text-center font-semibold">Clean sheets</th>
                </tr>
              </thead>
              <tbody>
                {data.seasonBreakdown.map((season) => (
                  <tr key={season.seasonId} className="bg-surface/45 text-fg">
                    <td className="rounded-l-lg px-3 py-3 font-semibold">{season.seasonName}</td>
                    <td className="px-3 py-3 text-center tabular-nums">{season.meetings}</td>
                    <td className="px-3 py-3 text-center tabular-nums text-primary">{season.teamAWins}</td>
                    <td className="px-3 py-3 text-center tabular-nums text-muted">{season.draws}</td>
                    <td className="px-3 py-3 text-center tabular-nums text-info">{season.teamBWins}</td>
                    <td className="px-3 py-3 text-center tabular-nums">{season.teamAGoalsScored}–{season.teamBGoalsScored}</td>
                    <td className="rounded-r-lg px-3 py-3 text-center tabular-nums">{season.teamACleanSheets}–{season.teamBCleanSheets}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted">No shared historical season participation is recorded.</p>
        )}
      </GlassCard>
    </section>
  );
}
