import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Activity, CalendarDays, ChevronLeft, ChevronRight, Flag, ShieldCheck, Trophy } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { getHeadToHead } from "@/services/headToHeadService";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { STAGE_LABEL } from "@/utils/matchDetails";
import { formatDate } from "@/utils/formatDate";
import type {
  HeadToHeadMatchHistory,
  HeadToHeadOutcome,
  HeadToHeadRecord,
  HeadToHeadTeam,
  HeadToHeadTeamSummary,
} from "@/types/headToHead.types";

const PAGE_SIZE = 10;

const METHOD_LABEL: Record<string, string> = {
  regular_time: "Regular time",
  extra_time: "Extra time",
  penalty_shootout: "Penalty shootout",
  toss: "Toss decision",
  official_result: "Official result",
};

function SectionHeading({ icon: Icon, title, subtitle }: { icon: typeof Activity; title: string; subtitle?: string }) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon size={18} />
      </span>
      <div className="min-w-0">
        <h3 className="font-display text-lg text-fg">{title}</h3>
        {subtitle ? <p className="mt-0.5 text-xs text-muted">{subtitle}</p> : null}
      </div>
    </div>
  );
}

function StatValue({ label, value, detail }: { label: string; value: string | number; detail?: string }) {
  return (
    <div className="rounded-xl border border-line/70 bg-surface/55 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 font-display text-xl tabular-nums text-fg">{value}</p>
      {detail ? <p className="mt-0.5 text-[11px] text-muted">{detail}</p> : null}
    </div>
  );
}

function TeamHeader({ team, side }: { team: HeadToHeadTeam; side: "a" | "b" }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={team.name} asset={team.logo} className={side === "a" ? "h-12 w-12 rounded-xl bg-primary/10 object-contain p-1" : "h-12 w-12 rounded-xl bg-info/10 object-contain p-1"} />
      <div className="min-w-0">
        <p className="truncate font-display text-base text-fg">{team.name}</p>
        {team.shortName ? <p className="text-xs text-muted">{team.shortName}</p> : null}
      </div>
    </div>
  );
}

function MethodBadge({ method }: { method: string }) {
  return <Badge tone={method === "penalty_shootout" || method === "toss" ? "gold" : method === "official_result" ? "info" : "neutral"}>{METHOD_LABEL[method] ?? method}</Badge>;
}

function OutcomeBadge({ outcome }: { outcome: HeadToHeadOutcome }) {
  const tone = outcome === "W" ? "accent" : outcome === "D" ? "neutral" : "danger";
  return <Badge tone={tone}>{outcome === "W" ? "Win" : outcome === "D" ? "Draw" : "Loss"}</Badge>;
}

function RecordLink({ record, label }: { record: HeadToHeadRecord | null; label: string }) {
  if (!record) {
    return (
      <div className="rounded-xl border border-line/70 bg-surface/45 p-3">
        <p className="text-xs text-muted">{label}</p>
        <p className="mt-2 text-sm text-muted">No recorded meeting yet</p>
      </div>
    );
  }
  return (
    <Link
      to="/matches/$matchId"
      params={{ matchId: record.matchId }}
      search={{ seasonId: record.seasonId }}
      className="block rounded-xl border border-line/70 bg-surface/45 p-3 transition hover:border-accent/50 hover:bg-surface"
    >
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-semibold text-fg">{record.goalsFor}–{record.goalsAgainst}</p>
      <p className="mt-1 text-xs text-muted">{record.opponentName} · {record.seasonName}</p>
      <p className="mt-0.5 text-[11px] text-muted">{formatDate(record.matchDate)} · {STAGE_LABEL[record.stage]}</p>
    </Link>
  );
}

function FormRow({ team, outcomes }: { team: HeadToHeadTeam; outcomes: HeadToHeadOutcome[] }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-28 truncate text-xs font-semibold text-fg">{team.shortName || team.name}</span>
      <div className="flex flex-wrap gap-1.5">
        {outcomes.length ? outcomes.map((outcome, index) => (
          <span key={index} title={outcome === "W" ? "Win" : outcome === "D" ? "Draw" : "Loss"} className={"flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold " + (outcome === "W" ? "bg-success/15 text-success" : outcome === "D" ? "bg-surface text-muted" : "bg-danger/15 text-danger")}>{outcome}</span>
        )) : <span className="text-xs text-muted">No completed meetings</span>}
      </div>
    </div>
  );
}

function TeamStats({ team, summary, side }: { team: HeadToHeadTeam; summary: HeadToHeadTeamSummary; side: "a" | "b" }) {
  return (
    <div className="min-w-0 space-y-3">
      <TeamHeader team={team} side={side} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatValue label="Goals scored" value={summary.goalsScored} />
        <StatValue label="Goals conceded" value={summary.goalsConceded} />
        <StatValue label="Goal difference" value={summary.goalDifference > 0 ? "+" + summary.goalDifference : summary.goalDifference} />
        <StatValue label="Avg goals / meeting" value={summary.averageGoalsScoredPerMeeting.toFixed(2)} />
        <StatValue label="Clean sheets" value={summary.cleanSheets} />
        <StatValue label="Win rate" value={summary.winPercentage.toFixed(1) + "%"} />
      </div>
      <div className="rounded-xl border border-line/70 bg-surface/45 p-3">
        <p className="mb-2 text-xs font-semibold text-fg">Home / away record</p>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <p className="text-muted">At home</p>
            <p className="mt-1 font-semibold tabular-nums text-fg">{summary.homeRecord.wins}W · {summary.homeRecord.draws}D · {summary.homeRecord.losses}L</p>
          </div>
          <div>
            <p className="text-muted">Away</p>
            <p className="mt-1 font-semibold tabular-nums text-fg">{summary.awayRecord.wins}W · {summary.awayRecord.draws}D · {summary.awayRecord.losses}L</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function HistoryCard({ meeting }: { meeting: HeadToHeadMatchHistory }) {
  const resultLabel = meeting.winner
    ? meeting.winner.teamName + " won"
    : "Draw";
  const tone = meeting.winner ? "accent" : "neutral";
  return (
    <Link
      to="/matches/$matchId"
      params={{ matchId: meeting.matchId }}
      search={{ seasonId: meeting.seasonId }}
      className="block rounded-2xl border border-line/70 bg-surface/45 p-3 transition hover:border-accent/50 hover:bg-surface sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="font-semibold text-fg">{meeting.seasonName}</span>
          <span>·</span><span>Match {meeting.matchNumber}</span>
          <span>·</span><span>{formatDate(meeting.matchDate)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={tone}>{resultLabel}</Badge>
          {meeting.isTwoLeggedTie ? <Badge tone="info">Two-legged · Leg {meeting.legNumber}</Badge> : null}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Avatar name={meeting.homeTeam.name} asset={meeting.homeTeam.logo} className="h-9 w-9 rounded-lg object-contain p-0.5" />
          <span className="min-w-0 truncate text-sm font-semibold text-fg">{meeting.homeTeam.name}</span>
        </div>
        <div className="text-center">
          <p className="font-display text-2xl tabular-nums text-fg">{meeting.homeScore} <span className="text-muted">–</span> {meeting.awayScore}</p>
          <p className="text-[10px] text-muted">Actual goals</p>
        </div>
        <div className="flex min-w-0 items-center justify-end gap-2 text-right">
          <span className="min-w-0 truncate text-sm font-semibold text-fg">{meeting.awayTeam.name}</span>
          <Avatar name={meeting.awayTeam.name} asset={meeting.awayTeam.logo} className="h-9 w-9 rounded-lg object-contain p-0.5" />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>{STAGE_LABEL[meeting.stage]}</span>
          <span>·</span><MethodBadge method={meeting.decidingMethod} />
        </div>
        {meeting.penaltyShootout ? <p className="text-xs font-semibold text-gold">Pen {meeting.penaltyShootout.homeTeamScore}–{meeting.penaltyShootout.awayTeamScore}</p> : null}
      </div>
    </Link>
  );
}

export function HeadToHeadSection({ teamAId, teamBId }: { teamAId: string | null; teamBId: string | null }) {
  const [pageState, setPageState] = useState({ identity: "", page: 1 });
  const identity = (teamAId ?? "") + ":" + (teamBId ?? "");
  const page = pageState.identity === identity ? pageState.page : 1;
  const setPage = (next: number | ((value: number) => number)) => {
    setPageState((current) => ({ identity, page: typeof next === "function" ? next(current.identity === identity ? current.page : 1) : next }));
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
        <p className="text-sm text-muted">Historical comparison is unavailable because permanent team details are missing for this fixture.</p>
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
        <Skeleton className="h-24" />
        <Skeleton className="h-40" />
        <Skeleton className="h-48" />
      </GlassCard>
    );
  }
  if (query.error || !data) {
    return (
      <GlassCard className="p-5">
        <div className="flex items-start justify-between gap-4">
          <SectionHeading icon={Activity} title="Head-to-Head" />
          <button type="button" onClick={query.reload} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface">Retry</button>
        </div>
        <p className="text-sm text-danger">{query.error || "Head-to-Head statistics could not be loaded."}</p>
      </GlassCard>
    );
  }

  const { teamA, teamB } = data.teams;
  const a = data.summary.teamA;
  const b = data.summary.teamB;
  const total = Math.max(1, a.wins + b.wins + data.summary.draws);
  const aWidth = (a.wins / total) * 100;
  const drawWidth = (data.summary.draws / total) * 100;
  const bWidth = (b.wins / total) * 100;
  const recentA = data.recentMeetings.map((meeting) => meeting.teamAOutcome);
  const recentB = data.recentMeetings.map((meeting) => meeting.teamBOutcome);
  const disciplineMax = Math.max(a.discipline.totalRecordedCards, b.discipline.totalRecordedCards, 1);

  return (
    <section className="space-y-5">
      <GlassCard className="overflow-hidden p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">Historical rivalry</p>
            <h2 className="mt-1 font-display text-xl text-fg sm:text-2xl">Head-to-Head</h2>
            <p className="mt-1 text-xs text-muted">All seasons · Permanent team identity · Actual match goals</p>
          </div>
          <Badge tone="info">{data.summary.totalMeetings} meetings</Badge>
        </div>
        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <TeamHeader team={teamA} side="a" />
          <span className="rounded-full border border-line px-2 py-1 text-[10px] font-black text-muted">VS</span>
          <div className="flex justify-end"><TeamHeader team={teamB} side="b" /></div>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-2 text-center">
          <div><p className="font-display text-2xl text-primary">{a.wins}</p><p className="text-[11px] text-muted">{teamA.shortName || "Team A"} wins</p></div>
          <div><p className="font-display text-2xl text-fg">{data.summary.draws}</p><p className="text-[11px] text-muted">Draws</p></div>
          <div><p className="font-display text-2xl text-info">{b.wins}</p><p className="text-[11px] text-muted">{teamB.shortName || "Team B"} wins</p></div>
        </div>
        <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-surface">
          <span className="bg-primary transition-all" style={{ width: aWidth + "%" }} />
          <span className="bg-muted/50 transition-all" style={{ width: drawWidth + "%" }} />
          <span className="bg-info transition-all" style={{ width: bWidth + "%" }} />
        </div>
        <div className="mt-2 flex justify-between text-[10px] text-muted"><span>{a.wins} wins</span><span>{data.summary.draws} draws</span><span>{b.wins} wins</span></div>
        {!data.completeness.isComplete ? (
          <div className="mt-5 rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs text-fg">
            <p className="font-semibold">Historical records are not fully verified</p>
            <p className="mt-1 text-muted">{data.completeness.fullyVerifiedSeasons} of {data.completeness.participatingSeasons} shared seasons are marked complete. Totals below include available eligible records and may be incomplete.</p>
            {data.completeness.incompleteSeasons.length ? <p className="mt-1 text-[11px] text-muted">Needs verification: {data.completeness.incompleteSeasons.map((season) => season.seasonName).join(", ")}</p> : null}
          </div>
        ) : null}
        {data.summary.totalMeetings === 0 ? <p className="mt-5 rounded-xl bg-surface/60 p-4 text-sm text-muted">No eligible completed meetings between these teams have been recorded yet.</p> : null}
      </GlassCard>

      <GlassCard className="p-4 sm:p-5">
        <SectionHeading icon={Activity} title="Goals comparison" subtitle="Actual on-field goals only; extra-time goals are included and shootout kicks are excluded." />
        <div className="grid gap-5 md:grid-cols-2">
          <TeamStats team={teamA} summary={a} side="a" />
          <TeamStats team={teamB} summary={b} side="b" />
        </div>
        <div className="mt-4 rounded-xl border border-line/70 bg-surface/45 p-3">
          <p className="text-xs font-semibold text-fg">Deciding methods — wins only</p>
          <div className="mt-2 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div><p className="text-muted">Regular / ET</p><p className="font-semibold text-fg">{a.decidingMethodWins.regularTimeOrExtraTime} – {b.decidingMethodWins.regularTimeOrExtraTime}</p></div>
            <div><p className="text-muted">Shootout</p><p className="font-semibold text-fg">{a.decidingMethodWins.penaltyShootout} – {b.decidingMethodWins.penaltyShootout}</p></div>
            <div><p className="text-muted">Toss</p><p className="font-semibold text-fg">{a.decidingMethodWins.toss} – {b.decidingMethodWins.toss}</p></div>
            <div><p className="text-muted">Official result</p><p className="font-semibold text-fg">{a.decidingMethodWins.officialResult} – {b.decidingMethodWins.officialResult}</p></div>
          </div>
          {data.summary.officialResultMeetings > 0 ? <p className="mt-2 text-[11px] text-muted">{data.summary.officialResultMeetings} meeting(s) were formally resolved through an Official Result. Official score adjustments do not alter the goal totals above.</p> : null}
        </div>
      </GlassCard>

      <GlassCard className="p-4 sm:p-5">
        <SectionHeading icon={Trophy} title="Historical records" subtitle="Victory margins and highest-scoring matches use actual goals, not shootout or administrative scores." />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-fg">{teamA.name}</p>
            <RecordLink record={a.records.biggestVictory} label="Biggest victory" />
            <RecordLink record={a.records.biggestDefeat} label="Biggest defeat" />
            <RecordLink record={a.records.mostRecentVictory} label="Most recent victory" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-fg">{teamB.name}</p>
            <RecordLink record={b.records.biggestVictory} label="Biggest victory" />
            <RecordLink record={b.records.biggestDefeat} label="Biggest defeat" />
            <RecordLink record={b.records.mostRecentVictory} label="Most recent victory" />
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line/70 bg-surface/45 p-3">
            <p className="text-xs text-muted">Most recent meeting</p>
            {data.summary.mostRecentMeeting ? <Link to="/matches/$matchId" params={{ matchId: data.summary.mostRecentMeeting.matchId }} search={{ seasonId: data.summary.mostRecentMeeting.seasonId }} className="mt-1 block font-semibold text-fg hover:text-primary">{data.summary.mostRecentMeeting.homeScore}–{data.summary.mostRecentMeeting.awayScore} · {data.summary.mostRecentMeeting.seasonName} · {formatDate(data.summary.mostRecentMeeting.matchDate)}</Link> : <p className="mt-1 text-sm text-muted">No completed meetings</p>}
          </div>
          <div className="rounded-xl border border-line/70 bg-surface/45 p-3">
            <p className="text-xs text-muted">Highest-scoring meeting</p>
            {data.summary.highestScoringMeeting ? <Link to="/matches/$matchId" params={{ matchId: data.summary.highestScoringMeeting.matchId }} search={{ seasonId: data.summary.highestScoringMeeting.seasonId }} className="mt-1 block font-semibold text-fg hover:text-primary">{data.summary.highestScoringMeeting.homeScore}–{data.summary.highestScoringMeeting.awayScore} · {data.summary.highestScoringMeeting.seasonName} · {formatDate(data.summary.highestScoringMeeting.matchDate)} · {STAGE_LABEL[data.summary.highestScoringMeeting.stage]}</Link> : <p className="mt-1 text-sm text-muted">No completed meetings</p>}
          </div>
          <div className="rounded-xl border border-line/70 bg-surface/45 p-3">
            <p className="text-xs text-muted">Longest unbeaten run</p>
            <p className="mt-1 font-semibold text-fg">{teamA.name}: {a.records.longestUnbeatenRun.matches} matches</p>
            <p className="mt-1 font-semibold text-fg">{teamB.name}: {b.records.longestUnbeatenRun.matches} matches</p>
          </div>
        </div>
        <div className="mt-4 space-y-3">
          <p className="text-xs font-semibold text-fg">Recent form · latest meeting first</p>
          <FormRow team={teamA} outcomes={recentA} />
          <FormRow team={teamB} outcomes={recentB} />
        </div>
      </GlassCard>

      <GlassCard className="p-4 sm:p-5">
        <SectionHeading icon={ShieldCheck} title="Discipline comparison" subtitle="Cards recorded in eligible meetings; second yellow is separate from direct red." />
        <div className="grid grid-cols-2 gap-4">
          {[{ team: teamA, discipline: a.discipline }, { team: teamB, discipline: b.discipline }].map(({ team, discipline }) => (
            <div key={team._id} className="min-w-0 rounded-xl border border-line/70 bg-surface/45 p-3">
              <p className="truncate text-sm font-semibold text-fg">{team.name}</p>
              <p className="mt-3 text-xs text-muted">Yellow cards <strong className="float-right text-gold">{discipline.yellowCards}</strong></p>
              <p className="mt-2 text-xs text-muted">Second yellow <strong className="float-right text-warning">{discipline.secondYellowCards}</strong></p>
              <p className="mt-2 text-xs text-muted">Direct red <strong className="float-right text-danger">{discipline.directRedCards}</strong></p>
              <div className="mt-3 border-t border-line/60 pt-2 text-xs"><span className="text-muted">Total cards</span><strong className="float-right text-fg">{discipline.totalRecordedCards}</strong></div>
              <p className="mt-1 text-xs"><span className="text-muted">Discipline points</span><strong className="float-right text-fg">{discipline.disciplinePoints}</strong></p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-warning" style={{ width: (discipline.totalRecordedCards / disciplineMax) * 100 + "%" }} /></div>
            </div>
          ))}
        </div>
      </GlassCard>

      <GlassCard className="p-4 sm:p-5">
        <SectionHeading icon={CalendarDays} title="Match history" subtitle="Each completed fixture is counted once, including each leg of a two-legged tie." />
        <div className="space-y-3">
          {data.history.items.length ? data.history.items.map((meeting) => <HistoryCard key={meeting.matchId} meeting={meeting} />) : <p className="rounded-xl bg-surface/50 p-4 text-sm text-muted">No eligible match history is available.</p>}
        </div>
        {data.history.pagination.totalPages > 1 ? (
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line/60 pt-4">
            <p className="text-xs tabular-nums text-muted">Page {page} of {data.history.pagination.totalPages} · {data.history.pagination.total} meetings</p>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1 || query.loading} onClick={() => setPage((value) => Math.max(1, value - 1))} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-fg enabled:hover:bg-surface disabled:opacity-40"><ChevronLeft size={14} /> Previous</button>
              <button type="button" disabled={page >= data.history.pagination.totalPages || query.loading} onClick={() => setPage((value) => Math.min(data.history.pagination.totalPages, value + 1))} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-fg enabled:hover:bg-surface disabled:opacity-40">Next <ChevronRight size={14} /></button>
            </div>
          </div>
        ) : null}
      </GlassCard>

      <GlassCard className="p-4 sm:p-5">
        <SectionHeading icon={Flag} title="Season-wise history" subtitle="Only seasons in which both permanent teams participated are included." />
        {data.seasonBreakdown.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-xs">
              <thead><tr className="border-b border-line text-muted"><th className="px-2 py-3 font-semibold">Season</th><th className="px-2 py-3 text-center font-semibold">Meetings</th><th className="px-2 py-3 text-center font-semibold">{teamA.shortName || "A"} W</th><th className="px-2 py-3 text-center font-semibold">Draw</th><th className="px-2 py-3 text-center font-semibold">{teamB.shortName || "B"} W</th><th className="px-2 py-3 text-center font-semibold">Goals</th><th className="px-2 py-3 text-center font-semibold">Clean sheets</th></tr></thead>
              <tbody>{data.seasonBreakdown.map((season) => <tr key={season.seasonId} className="border-b border-line/50 last:border-0"><td className="px-2 py-3 font-semibold text-fg">{season.seasonName}</td><td className="px-2 py-3 text-center tabular-nums">{season.meetings}</td><td className="px-2 py-3 text-center tabular-nums">{season.teamAWins}</td><td className="px-2 py-3 text-center tabular-nums">{season.draws}</td><td className="px-2 py-3 text-center tabular-nums">{season.teamBWins}</td><td className="px-2 py-3 text-center tabular-nums">{season.teamAGoalsScored}–{season.teamBGoalsScored}</td><td className="px-2 py-3 text-center tabular-nums">{season.teamACleanSheets}–{season.teamBCleanSheets}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <p className="text-sm text-muted">No shared historical season participation is recorded.</p>}
      </GlassCard>
    </section>
  );
}
