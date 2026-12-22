import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flag,
  Home,
  LayoutDashboard,
  ShieldCheck,
  Swords,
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
  HeadToHeadOverallRecentForm,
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

/*
 * Colour language (theme tokens only → works in light + dark):
 *   Team A = gold     Team B = accent (lime)
 * Every number, bar, ring and tint below follows that rule so the eye never has to re-learn it.
 */
const GLASS_PANEL = "border border-line/60 bg-glass/60 backdrop-blur-xl shadow-glass";
const GLASS_INSET = "border border-line/50 bg-surface/40 backdrop-blur-md";
const GLASS_INSET_LINK =
  GLASS_INSET + " transition duration-200 hover:-translate-y-0.5 hover:border-fg/30 hover:bg-surface/70 hover:shadow-glass";
const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-fg";

const GLOW_A = "shadow-[0_0_16px_color-mix(in_oklab,var(--csl-gold)_60%,transparent)]";
const GLOW_B = "shadow-[0_0_16px_color-mix(in_oklab,var(--csl-accent)_60%,transparent)]";
const TEXT_GLOW_A = "drop-shadow-[0_0_18px_color-mix(in_oklab,var(--csl-gold)_55%,transparent)]";
const TEXT_GLOW_B = "drop-shadow-[0_0_18px_color-mix(in_oklab,var(--csl-accent)_55%,transparent)]";

type TabId = "overview" | "goals" | "discipline" | "outcomes" | "records" | "history";

const TABS: { id: TabId; label: string; icon: typeof Activity }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "goals", label: "Goals", icon: Target },
  { id: "discipline", label: "Discipline", icon: ShieldCheck },
  { id: "outcomes", label: "Outcomes", icon: Activity },
  { id: "records", label: "Records", icon: Trophy },
  { id: "history", label: "History", icon: CalendarDays },
];

interface ComparisonRow {
  label: string;
  leftValue: string | number;
  rightValue: string | number;
  leftBarValue?: number;
  rightBarValue?: number;
  /** Optional signed values used to decide who leads (defaults to the bar values). */
  leftRank?: number;
  rightRank?: number;
  /** When true the smaller number is the better one (e.g. cards). */
  lowerIsBetter?: boolean;
}

/* ───────────────────────── small building blocks ───────────────────────── */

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
    <div className="mb-6 flex items-start gap-3.5">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-gold/25 bg-linear-to-br from-gold/25 to-gold/5 text-gold shadow-glass backdrop-blur-md">
        <Icon size={20} />
      </span>
      <div className="min-w-0">
        <h3 className="font-display text-xl leading-tight text-fg sm:text-2xl">{title}</h3>
        {subtitle ? (
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted sm:text-sm">{subtitle}</p>
        ) : null}
      </div>
    </div>
  );
}

function VsPill({ small = false }: { small?: boolean }) {
  return (
    <span
      className={
        "rounded-full border border-line bg-glass-strong/80 font-black tracking-wider text-muted shadow-glass backdrop-blur-md " +
        (small ? "px-2 py-1 text-[9px] sm:text-[10px]" : "px-3.5 py-1.5 text-xs sm:text-sm")
      }
    >
      VS
    </span>
  );
}

/** Compact team chip used on top of every comparison card. */
function TeamChip({ team, side }: { team: HeadToHeadTeam; side: "a" | "b" }) {
  const isRight = side === "b";
  return (
    <div className={"flex min-w-0 items-center gap-2.5 " + (isRight ? "flex-row-reverse text-right" : "text-left")}>
      <span className={"shrink-0 rounded-xl p-0.5 ring-1 " + (isRight ? "bg-accent/15 ring-accent/40" : "bg-gold/15 ring-gold/40")}>
        <Avatar name={team.name} asset={team.logo} className="h-9 w-9 rounded-lg object-contain p-1" />
      </span>
      <div className="min-w-0">
        <p className={"truncate font-display text-sm leading-tight sm:text-base " + (isRight ? "text-accent" : "text-gold")}>
          {team.name}
        </p>
      </div>
    </div>
  );
}

/** Radial win-share gauge: a donut, not a scoreline, so it can't be mistaken for the match score. */
function HeroGauge({
  aWins,
  draws,
  bWins,
  meetings,
  nameA,
  nameB,
}: {
  aWins: number;
  draws: number;
  bWins: number;
  meetings: number;
  nameA: string;
  nameB: string;
}) {
  const total = aWins + draws + bWins;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const parts = [
    { key: "a", value: aWins, arc: "text-gold", dot: "bg-gold", label: nameA },
    { key: "d", value: draws, arc: "text-muted/60", dot: "bg-muted/60", label: "Draws" },
    { key: "b", value: bWins, arc: "text-accent", dot: "bg-accent", label: nameB },
  ];
  const visible = parts.filter((part) => part.value > 0).length;
  const gap = visible > 1 ? 5 : 0;
  let cursor = 0;
  const arcs = parts.map((part) => {
    const length = total > 0 ? (part.value / total) * circumference : 0;
    const arc = { ...part, dash: Math.max(0, length - gap), offset: cursor + gap / 2 };
    cursor += length;
    return arc;
  });

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative">
        <svg viewBox="0 0 140 140" className="h-44 w-44 -rotate-90 sm:h-56 sm:w-56" role="img" aria-label="Win share">
          <circle cx="70" cy="70" r={radius} fill="none" strokeWidth="14" className="stroke-line/60" />
          {arcs.map((arc) =>
            arc.dash > 0 ? (
              <circle
                key={arc.key}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="14"
                className={arc.arc}
                strokeDasharray={arc.dash + " " + (circumference - arc.dash)}
                strokeDashoffset={-arc.offset}
              />
            ) : null,
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <p className="font-display text-5xl leading-none tabular-nums text-fg sm:text-6xl">{meetings}</p>
          <p className="mt-1.5 text-xs font-semibold text-muted sm:text-sm">{meetings === 1 ? "meeting" : "meetings"}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
        {parts.map((part) => (
          <span key={part.key} className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums text-muted">
            <span className={"h-2.5 w-2.5 rounded-full " + part.dot} />
            <span className="max-w-28 truncate text-fg">{part.label}</span>
            {part.value} · {total > 0 ? Math.round((part.value / total) * 100) : 0}%
          </span>
        ))}
      </div>
    </div>
  );
}

/** One team's identity in the hero: logo + name, no card. */
function HeroTeamPanel({ team, side }: { team: HeadToHeadTeam; side: "a" | "b" }) {
  const isRight = side === "b";
  return (
    <div className="flex min-w-0 flex-col items-center gap-3 text-center">
      <span
        className={
          "rounded-2xl p-1 ring-1 backdrop-blur-md " +
          (isRight ? "bg-accent/15 ring-accent/40 " + GLOW_B : "bg-gold/15 ring-gold/40 " + GLOW_A)
        }
      >
        <Avatar
          name={team.name}
          asset={team.logo}
          className="h-14 w-14 rounded-xl object-contain p-1.5 sm:h-20 sm:w-20"
        />
      </span>
      <div className="min-w-0">
        <p className={"line-clamp-2 font-display text-sm leading-tight sm:text-xl " + (isRight ? "text-accent" : "text-gold")}>
          {team.name}
        </p>

      </div>
    </div>
  );
}

/** Butterfly comparison: values at the edges, label in the middle, bars grow outward from a shared axis. */
function MirroredComparison({
  teamA,
  teamB,
  rows,
  showHeader = true,
}: {
  teamA: HeadToHeadTeam;
  teamB: HeadToHeadTeam;
  rows: ComparisonRow[];
  showHeader?: boolean;
}) {
  return (
    <div>
      {showHeader ? (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-line/50 bg-surface/40 p-3 backdrop-blur-md">
          <TeamChip team={teamA} side="a" />
          <VsPill small />
          <TeamChip team={teamB} side="b" />
        </div>
      ) : null}

      <div className={(showHeader ? "mt-2 " : "") + "divide-y divide-line/30"}>
        {rows.map((row) => {
          const leftBar = row.leftBarValue === undefined ? 0 : Math.max(0, row.leftBarValue);
          const rightBar = row.rightBarValue === undefined ? 0 : Math.max(0, row.rightBarValue);
          const maximum = Math.max(leftBar, rightBar, 1);
          const hasBars = row.leftBarValue !== undefined || row.rightBarValue !== undefined;
          const leftWidth = (leftBar / maximum) * 100;
          const rightWidth = (rightBar / maximum) * 100;

          const leftRank = row.leftRank ?? row.leftBarValue;
          const rightRank = row.rightRank ?? row.rightBarValue;
          let leader: "left" | "right" | null = null;
          if (leftRank !== undefined && rightRank !== undefined && leftRank !== rightRank) {
            const leftWins = row.lowerIsBetter ? leftRank < rightRank : leftRank > rightRank;
            leader = leftWins ? "left" : "right";
          }
          const leftDim = leader === "right";
          const rightDim = leader === "left";

          return (
            <div key={row.label} className="rounded-2xl px-1 py-4 transition hover:bg-surface/30 sm:px-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-3">
                <p
                  className={
                    "truncate text-left font-display tabular-nums " +
                    (leftDim ? "text-base text-muted sm:text-xl" : "text-xl text-gold sm:text-3xl")
                  }
                >
                  {row.leftValue}
                </p>
                <p className="max-w-32 text-center text-xs font-semibold leading-tight text-muted sm:max-w-none sm:text-sm">
                  {row.label}
                </p>
                <p
                  className={
                    "truncate text-right font-display tabular-nums " +
                    (rightDim ? "text-base text-muted sm:text-xl" : "text-xl text-accent sm:text-3xl")
                  }
                >
                  {row.rightValue}
                </p>
              </div>

              {hasBars ? (
                <div className="mt-3 grid grid-cols-2 gap-0.5">
                  <div className="flex h-2.5 justify-end overflow-hidden rounded-l-full bg-surface/70 ring-1 ring-line/40">
                    <span
                      className={
                        "h-full rounded-l-full bg-gold transition-[width] duration-700 " +
                        (leftDim ? "opacity-35" : GLOW_A)
                      }
                      style={{ width: leftWidth + "%" }}
                    />
                  </div>
                  <div className="flex h-2.5 justify-start overflow-hidden rounded-r-full bg-surface/70 ring-1 ring-line/40">
                    <span
                      className={
                        "h-full rounded-r-full bg-accent transition-[width] duration-700 " +
                        (rightDim ? "opacity-35" : GLOW_B)
                      }
                      style={{ width: rightWidth + "%" }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** One headline stat: big numbers on each side + a proportional split bar. */
function DuelTile({
  label,
  left,
  right,
  leftText,
  rightText,
}: {
  label: string;
  left: number;
  right: number;
  leftText: string | number;
  rightText: string | number;
}) {
  const total = left + right;
  const leftShare = total > 0 ? (left / total) * 100 : 50;
  return (
    <div className={"rounded-3xl p-4 sm:p-5 " + GLASS_INSET}>
      <p className="text-center text-xs font-semibold text-muted sm:text-sm">{label}</p>
      <div className="mt-3 flex items-end justify-between gap-3">
        <p className={"font-display text-4xl leading-none tabular-nums text-gold sm:text-5xl " + (left >= right && total > 0 ? TEXT_GLOW_A : "")}>
          {leftText}
        </p>
        <p className={"font-display text-4xl leading-none tabular-nums text-accent sm:text-5xl " + (right >= left && total > 0 ? TEXT_GLOW_B : "")}>
          {rightText}
        </p>
      </div>
      <div className={"mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full " + (total > 0 ? "" : "opacity-30")}>
        <span className="rounded-l-full bg-gold transition-[width] duration-700" style={{ width: leftShare + "%" }} />
        <span className="flex-1 rounded-r-full bg-accent" />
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
  const tone = side === "a" ? "text-gold" : "text-accent";

  if (!record) {
    return (
      <div aria-label={label} className={"rounded-2xl border border-dashed border-line/60 bg-surface/20 p-3 " + alignment}>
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
      className={"block min-w-0 rounded-2xl p-3 sm:p-4 " + GLASS_INSET_LINK + " " + FOCUS_RING + " " + alignment}
    >
      <p className="truncate text-[11px] font-semibold text-muted">{record.seasonName}</p>
      <p className={"mt-1 font-display text-2xl tabular-nums sm:text-3xl " + tone}>
        {record.goalsFor}–{record.goalsAgainst}
      </p>
      <p className="mt-1 truncate text-xs font-semibold text-fg">{record.opponentName}</p>
      <p className="mt-0.5 text-[11px] text-muted">
        {formatDate(record.matchDate)} · {STAGE_LABEL[record.stage]}
      </p>
    </Link>
  );
}

function FormTokens({ outcomes, scores, side }: { outcomes: HeadToHeadOutcome[]; scores?: string[]; side: "a" | "b" }) {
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
            "flex h-10 min-w-9 flex-col items-center justify-center rounded-xl border px-1 text-xs font-black leading-none backdrop-blur-md " +
            (outcome === "W"
              ? "border-success/35 bg-success/15 text-success"
              : outcome === "D"
                ? "border-line/60 bg-surface/60 text-muted"
                : "border-danger/35 bg-danger/15 text-danger")
          }
        >
          <span>{outcome}</span>
          {scores?.[index] ? <span className="text-[8px] font-semibold opacity-80">{scores[index]}</span> : null}
        </span>
      ))}
    </div>
  );
}


function OverallRecentFormColumn({
  team,
  form,
  side,
}: {
  team: HeadToHeadTeam;
  form: HeadToHeadOverallRecentForm;
  side: "a" | "b";
}) {
  const tone = side === "a" ? "text-gold" : "text-accent";
  return (
    <div className={"rounded-2xl p-3 sm:p-4 " + GLASS_INSET}>
      <TeamChip team={team} side={side} />
      <p className="mt-3 text-[11px] font-semibold text-muted">
        Last {form.played} recorded {form.played === 1 ? "match" : "matches"} · W {form.wins} · D {form.draws} · L {form.losses}
      </p>
      {form.items.length ? (
        <div className="mt-3 space-y-2">
          {form.items.map((item) => (
            <Link
              key={item.matchId}
              to="/matches/$matchId"
              params={{ matchId: item.matchId }}
              search={{ seasonId: item.seasonId }}
              className={"flex min-w-0 items-center gap-2 rounded-xl p-2 " + GLASS_INSET_LINK + " " + FOCUS_RING}
            >
              <Avatar name={item.opponentName} asset={item.opponentLogo} className="h-9 w-9 shrink-0 rounded-lg object-contain p-1" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-fg">{item.opponentName}</p>
                <p className="truncate text-[10px] text-muted">{item.seasonName} · {formatDate(item.matchDate)}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className={"font-display text-base tabular-nums " + tone}>{item.teamScore}–{item.opponentScore}</span>
                <span className={
                  "flex h-7 w-7 items-center justify-center rounded-lg border text-[11px] font-black " +
                  (item.outcome === "W"
                    ? "border-success/35 bg-success/15 text-success"
                    : item.outcome === "D"
                      ? "border-line/60 bg-surface/60 text-muted"
                      : "border-danger/35 bg-danger/15 text-danger")
                }>{item.outcome}</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted">No completed matches are recorded for this team yet.</p>
      )}
    </div>
  );
}

function HistoryCard({ meeting, teamAName }: { meeting: HeadToHeadMatchHistory; teamAName: string }) {
  const resultLabel = meeting.winner ? meeting.winner.teamName + " won" : "Draw";
  const homeIsA = meeting.homeTeam.name === teamAName;
  const winnerIsA = meeting.winner ? meeting.winner.teamName === teamAName : null;
  const homeWon = meeting.winner ? meeting.winner.teamName === meeting.homeTeam.name : false;
  const awayWon = meeting.winner ? meeting.winner.teamName === meeting.awayTeam.name : false;
  const stripe = winnerIsA === null ? "bg-muted/40" : winnerIsA ? "bg-gold " + GLOW_A : "bg-accent " + GLOW_B;

  return (
    <Link
      to="/matches/$matchId"
      params={{ matchId: meeting.matchId }}
      search={{ seasonId: meeting.seasonId }}
      className={"group relative block overflow-hidden rounded-3xl p-4 pl-5 sm:p-5 sm:pl-6 " + GLASS_INSET_LINK + " " + FOCUS_RING}
    >
      <span aria-hidden className={"absolute inset-y-4 left-0 w-1 rounded-r-full " + stripe} />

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

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar
            name={meeting.homeTeam.name}
            asset={meeting.homeTeam.logo}
            className={"h-10 w-10 shrink-0 rounded-xl object-contain p-0.5 sm:h-12 sm:w-12 " + (homeIsA ? "bg-gold/15" : "bg-accent/15")}
          />
          <span className={"min-w-0 truncate text-xs sm:text-sm " + (homeWon ? "font-bold text-fg" : "font-medium text-muted")}>
            {meeting.homeTeam.name}
          </span>
        </div>
        <div className="rounded-2xl border border-line/50 bg-glass-strong/70 px-4 py-2 text-center backdrop-blur-md sm:px-6">
          <p className="font-display text-2xl tabular-nums text-fg sm:text-3xl">
            {meeting.homeScore} <span className="text-muted">–</span> {meeting.awayScore}
          </p>
          <p className="text-[10px] text-muted">Actual goals</p>
        </div>
        <div className="flex min-w-0 items-center justify-end gap-2.5 text-right">
          <span className={"min-w-0 truncate text-xs sm:text-sm " + (awayWon ? "font-bold text-fg" : "font-medium text-muted")}>
            {meeting.awayTeam.name}
          </span>
          <Avatar
            name={meeting.awayTeam.name}
            asset={meeting.awayTeam.logo}
            className={"h-10 w-10 shrink-0 rounded-xl object-contain p-0.5 sm:h-12 sm:w-12 " + (homeIsA ? "bg-accent/15" : "bg-gold/15")}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/40 pt-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>{STAGE_LABEL[meeting.stage]}</span>
          <span>·</span>
          <MethodBadge method={meeting.decidingMethod} />
        </div>
        {meeting.penaltyShootout ? (
          <p className="text-xs font-semibold text-fg">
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
    <div className={"rounded-3xl p-4 sm:p-5 " + GLASS_INSET}>
      <p className="text-xs font-semibold text-muted sm:text-sm">{title}</p>
      {meeting ? (
        <Link
          to="/matches/$matchId"
          params={{ matchId: meeting.matchId }}
          search={{ seasonId: meeting.seasonId }}
          className={"mt-2 block rounded-lg transition hover:text-gold " + FOCUS_RING}
        >
          <div className="mt-2 flex items-center justify-center gap-3">
            <Avatar name={meeting.homeTeam.name} asset={meeting.homeTeam.logo} className="h-9 w-9 rounded-lg object-contain p-1" />
            <p className="font-display text-3xl tabular-nums text-fg">
              {meeting.homeScore}–{meeting.awayScore}
            </p>
            <Avatar name={meeting.awayTeam.name} asset={meeting.awayTeam.logo} className="h-9 w-9 rounded-lg object-contain p-1" />
          </div>
          <p className="mt-1 truncate text-xs font-semibold text-fg sm:text-sm">
            {meeting.homeTeam.name} vs {meeting.awayTeam.name}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {meeting.seasonName} · {formatDate(meeting.matchDate)}
          </p>
        </Link>
      ) : (
        <p className="mt-3 text-sm text-muted">No completed meetings</p>
      )}
    </div>
  );
}

/* ───────────────────────────── main section ───────────────────────────── */

export function HeadToHeadSection({
  teamAId,
  teamBId,
}: {
  teamAId: string | null;
  teamBId: string | null;
}) {
  const [pageState, setPageState] = useState({ identity: "", page: 1 });
  const [tab, setTab] = useState<TabId>("overview");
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
      <GlassCard className="mt-5 p-5 sm:p-6">
        <SectionHeading icon={Activity} title="Head-to-Head" />
        <p className="text-sm text-muted">
          Historical comparison is unavailable because permanent team details are missing for this fixture.
        </p>
      </GlassCard>
    );
  }

  if (!enabled) {
    return (
      <GlassCard className="mt-5 p-5 sm:p-6">
        <SectionHeading icon={Activity} title="Head-to-Head" />
        <p className="text-sm text-muted">A comparison requires two different permanent teams.</p>
      </GlassCard>
    );
  }

  if (query.loading && !data) {
    return (
      <GlassCard className="mt-5 space-y-4 p-5 sm:p-6">
        <SectionHeading icon={Activity} title="Head-to-Head" subtitle="Loading all-season meetings and records" />
        <Skeleton className="h-64 rounded-3xl" />
        <Skeleton className="h-12 rounded-2xl" />
        <Skeleton className="h-48 rounded-3xl" />
      </GlassCard>
    );
  }

  if (query.error || !data) {
    return (
      <GlassCard className="mt-5 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <SectionHeading icon={Activity} title="Head-to-Head" />
          <button
            type="button"
            onClick={query.reload}
            className={"rounded-xl border border-line bg-surface/50 px-3.5 py-2 text-xs font-semibold text-fg backdrop-blur-md transition hover:bg-surface " + FOCUS_RING}
          >
            Retry
          </button>
        </div>
        <p className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          {query.error || "Head-to-Head statistics could not be loaded."}
        </p>
      </GlassCard>
    );
  }

  const { teamA, teamB } = data.teams;
  const a = data.summary.teamA;
  const b = data.summary.teamB;
  const recentA = data.recentMeetings.map((meeting) => meeting.teamAOutcome);
  const recentB = data.recentMeetings.map((meeting) => meeting.teamBOutcome);

  const goalsRows: ComparisonRow[] = [
    { label: "Goals scored", leftValue: a.goalsScored, rightValue: b.goalsScored, leftBarValue: a.goalsScored, rightBarValue: b.goalsScored },
    { label: "Goals conceded", leftValue: a.goalsConceded, rightValue: b.goalsConceded, leftBarValue: a.goalsConceded, rightBarValue: b.goalsConceded, lowerIsBetter: true },
    {
      label: "Goal difference",
      leftValue: a.goalDifference > 0 ? "+" + a.goalDifference : a.goalDifference,
      rightValue: b.goalDifference > 0 ? "+" + b.goalDifference : b.goalDifference,
      leftBarValue: Math.abs(a.goalDifference),
      rightBarValue: Math.abs(b.goalDifference),
      leftRank: a.goalDifference,
      rightRank: b.goalDifference,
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
    { label: "Yellow cards", leftValue: a.discipline.yellowCards, rightValue: b.discipline.yellowCards, leftBarValue: a.discipline.yellowCards, rightBarValue: b.discipline.yellowCards, lowerIsBetter: true },
    {
      label: "Second yellows",
      leftValue: a.discipline.secondYellowCards,
      rightValue: b.discipline.secondYellowCards,
      leftBarValue: a.discipline.secondYellowCards,
      rightBarValue: b.discipline.secondYellowCards,
      lowerIsBetter: true,
    },
    {
      label: "Direct reds",
      leftValue: a.discipline.directRedCards,
      rightValue: b.discipline.directRedCards,
      leftBarValue: a.discipline.directRedCards,
      rightBarValue: b.discipline.directRedCards,
      lowerIsBetter: true,
    },
    {
      label: "Total cards",
      leftValue: a.discipline.totalRecordedCards,
      rightValue: b.discipline.totalRecordedCards,
      leftBarValue: a.discipline.totalRecordedCards,
      rightBarValue: b.discipline.totalRecordedCards,
      lowerIsBetter: true,
    },
    {
      label: "Fair Play points",
      leftValue: a.discipline.disciplinePoints,
      rightValue: b.discipline.disciplinePoints,
      leftBarValue: a.discipline.disciplinePoints,
      rightBarValue: b.discipline.disciplinePoints,
      lowerIsBetter: true,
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
      leftRank: a.homeRecord.wins - a.homeRecord.losses,
      rightRank: b.homeRecord.wins - b.homeRecord.losses,
    },
    {
      label: "Away record",
      leftValue: a.awayRecord.wins + "W · " + a.awayRecord.draws + "D · " + a.awayRecord.losses + "L",
      rightValue: b.awayRecord.wins + "W · " + b.awayRecord.draws + "D · " + b.awayRecord.losses + "L",
      leftRank: a.awayRecord.wins - a.awayRecord.losses,
      rightRank: b.awayRecord.wins - b.awayRecord.losses,
    },
  ];

  const heroRows: ComparisonRow[] = [
    { label: "Wins", leftValue: a.wins, rightValue: b.wins, leftBarValue: a.wins, rightBarValue: b.wins },
    { label: "Goals scored", leftValue: a.goalsScored, rightValue: b.goalsScored, leftBarValue: a.goalsScored, rightBarValue: b.goalsScored },
    {
      label: "Win rate",
      leftValue: a.winPercentage.toFixed(0) + "%",
      rightValue: b.winPercentage.toFixed(0) + "%",
      leftBarValue: a.winPercentage,
      rightBarValue: b.winPercentage,
    },
  ];

  const sectionCard = "p-4 sm:p-6";

  return (
    <section className="mt-5 space-y-4 sm:space-y-5">
      {/* ═════════════ HERO — a comparison, not a scoreline ═════════════ */}
      <GlassCard className="relative overflow-hidden p-4 sm:p-8">
        <div aria-hidden className="pointer-events-none absolute -left-24 top-1/4 h-72 w-72 rounded-full bg-gold/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -right-24 top-1/4 h-72 w-72 rounded-full bg-accent/20 blur-3xl" />

        <div className="relative">
          <div className="flex flex-col items-center text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line/60 bg-glass-strong/70 text-fg shadow-glass backdrop-blur-md">
              <Swords size={22} />
            </span>
            <h2 className="mt-3 font-display text-3xl leading-none text-fg sm:text-4xl">Head-to-Head</h2>
            <p className="mt-2 max-w-md text-xs text-muted sm:text-sm">
              Head-to-head results from seasons recorded in CSL. Overall team form is shown separately below.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-2 items-center gap-x-3 gap-y-6 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-x-8">
            <div className="order-first col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
              <HeroGauge
                aWins={a.wins}
                draws={data.summary.draws}
                bWins={b.wins}
                meetings={data.summary.totalMeetings}
                nameA={teamA.name}
                nameB={teamB.name}
              />
            </div>
            <div className="sm:col-start-1 sm:row-start-1">
              <HeroTeamPanel team={teamA} side="a" />
            </div>
            <div className="sm:col-start-3 sm:row-start-1">
              <HeroTeamPanel team={teamB} side="b" />
            </div>
          </div>

          <div className="mx-auto mt-8 max-w-3xl">
            <MirroredComparison teamA={teamA} teamB={teamB} rows={heroRows} showHeader={false} />
          </div>

          <div className="mt-4 rounded-xl border border-info/30 bg-info/8 px-3 py-2.5 text-xs leading-relaxed text-muted">
            Historical match data for CSL Seasons 1–8 is not available in this application and is not included in these statistics. The comparison uses only recorded season data.
          </div>

          {!data.completeness.isComplete ? (
            <div className="mt-6 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-xs text-fg backdrop-blur-md">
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
            <p className={"mt-4 rounded-2xl p-4 text-sm text-muted " + GLASS_INSET}>
              No eligible completed meetings between these teams have been recorded yet.
            </p>
          ) : null}
        </div>
      </GlassCard>

      {/* ═════════════ TABS ═════════════ */}
      <div
        role="tablist"
        aria-label="Head-to-head sections"
        className={"sticky top-3 z-20 flex gap-1 overflow-x-auto rounded-2xl p-1.5 scrollbar-none " + GLASS_PANEL}
      >
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={"h2h-tab-" + id}
              aria-selected={active}
              aria-controls={"h2h-panel-" + id}
              onClick={() => setTab(id)}
              className={
                "flex shrink-0 items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition sm:flex-1 sm:text-sm " +
                FOCUS_RING +
                " " +
                (active
                  ? "bg-gold text-gold-fg " + GLOW_A
                  : "text-muted hover:bg-surface/60 hover:text-fg")
              }
            >
              <Icon size={16} />
              {label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={"h2h-panel-" + tab} aria-labelledby={"h2h-tab-" + tab} className="space-y-4 sm:space-y-5">
        {/* ───────── Overview ───────── */}
        {tab === "overview" ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
              <DuelTile label="Goals scored" left={a.goalsScored} right={b.goalsScored} leftText={a.goalsScored} rightText={b.goalsScored} />
              <DuelTile label="Win rate" left={a.winPercentage} right={b.winPercentage} leftText={a.winPercentage.toFixed(0) + "%"} rightText={b.winPercentage.toFixed(0) + "%"} />
              <DuelTile label="Clean sheets" left={a.cleanSheets} right={b.cleanSheets} leftText={a.cleanSheets} rightText={b.cleanSheets} />
              <DuelTile
                label="Total cards"
                left={a.discipline.totalRecordedCards}
                right={b.discipline.totalRecordedCards}
                leftText={a.discipline.totalRecordedCards}
                rightText={b.discipline.totalRecordedCards}
              />
            </div>

            <GlassCard className={sectionCard}>
              <SectionHeading icon={Activity} title="Recent H2H form" subtitle="Results from the latest meetings between these two teams." />
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-6">
                <FormTokens outcomes={recentA} scores={data.recentMeetings.map((meeting) => `${meeting.teamAScore}–${meeting.teamBScore}`)} side="a" />
                <p className="text-center text-xs font-semibold text-muted">Last {data.recentMeetings.length}</p>
                <FormTokens outcomes={recentB} scores={data.recentMeetings.map((meeting) => `${meeting.teamBScore}–${meeting.teamAScore}`)} side="b" />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line/40 pt-3 text-xs font-semibold">
                <p className="text-right text-gold">{teamA.name}</p>
                <p className="text-left text-accent">{teamB.name}</p>
              </div>
            </GlassCard>

            <GlassCard className={sectionCard}>
              <SectionHeading
                icon={Activity}
                title="Overall recent form"
                subtitle="Each team's latest completed matches across all recorded seasons, regardless of opponent."
              />
              <div className="grid gap-3 lg:grid-cols-2">
                <OverallRecentFormColumn team={teamA} form={data.overallRecentForm.teamA} side="a" />
                <OverallRecentFormColumn team={teamB} form={data.overallRecentForm.teamB} side="b" />
              </div>
            </GlassCard>

            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
              <SharedMeetingCard title="Most recent meeting" meeting={data.summary.mostRecentMeeting} />
              <SharedMeetingCard title="Highest-scoring meeting" meeting={data.summary.highestScoringMeeting} />
            </div>
          </>
        ) : null}

        {/* ───────── Goals ───────── */}
        {tab === "goals" ? (
          <GlassCard className={sectionCard}>
            <SectionHeading
              icon={Target}
              title="Goals comparison"
              subtitle="Actual on-field goals only. Extra-time goals are included; penalty shootout kicks and administrative score adjustments are excluded."
            />
            <MirroredComparison teamA={teamA} teamB={teamB} rows={goalsRows} />
          </GlassCard>
        ) : null}

        {/* ───────── Discipline ───────── */}
        {tab === "discipline" ? (
          <GlassCard className={sectionCard}>
            <SectionHeading
              icon={ShieldCheck}
              title="Discipline comparison"
              subtitle="Cards shown side by side across eligible meetings. Fair Play points use the season discipline scoring rules; lower points indicate better discipline."
            />
            <MirroredComparison teamA={teamA} teamB={teamB} rows={disciplineRows} />
          </GlassCard>
        ) : null}

        {/* ───────── Outcomes ───────── */}
        {tab === "outcomes" ? (
          <div className="grid gap-4 sm:gap-5 xl:grid-cols-2">
            <GlassCard className={sectionCard}>
              <SectionHeading
                icon={Activity}
                title="How matches were decided"
                subtitle="Winning methods only. Each completed meeting contributes at most one deciding result."
              />
              <MirroredComparison teamA={teamA} teamB={teamB} rows={decidingRows} />
              {data.summary.officialResultMeetings > 0 ? (
                <p className={"mt-4 rounded-2xl p-3 text-[11px] leading-relaxed text-muted " + GLASS_INSET}>
                  {data.summary.officialResultMeetings} meeting(s) were resolved through an Official Result. Administrative score adjustments do not alter the goal totals.
                </p>
              ) : null}
            </GlassCard>

            <GlassCard className={sectionCard}>
              <SectionHeading
                icon={Home}
                title="Home & away comparison"
                subtitle="Each team’s record when listed as the home or away side in these head-to-head fixtures."
              />
              <MirroredComparison teamA={teamA} teamB={teamB} rows={venueRows} />
            </GlassCard>
          </div>
        ) : null}

        {/* ───────── Records ───────── */}
        {tab === "records" ? (
          <GlassCard className={sectionCard}>
            <SectionHeading
              icon={Trophy}
              title="Historical records"
              subtitle="Best and worst results are based on actual on-field goals, not shootout or administrative scores."
            />

            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 rounded-2xl border border-line/50 bg-surface/40 p-3 backdrop-blur-md sm:gap-4">
              <TeamChip team={teamA} side="a" />
              <TeamChip team={teamB} side="b" />
            </div>

            <div className="mt-4 space-y-5">
              {[
                { label: "Biggest victory", teamARecord: a.records.biggestVictory, teamBRecord: b.records.biggestVictory },
                { label: "Biggest defeat", teamARecord: a.records.biggestDefeat, teamBRecord: b.records.biggestDefeat },
                { label: "Most recent victory", teamARecord: a.records.mostRecentVictory, teamBRecord: b.records.mostRecentVictory },
              ].map((recordRow) => (
                <div key={recordRow.label}>
                  <p className="mb-2 text-center text-xs font-semibold text-muted sm:text-sm">{recordRow.label}</p>
                  <div className="grid grid-cols-2 gap-2 sm:gap-4">
                    <RecordLink record={recordRow.teamARecord} label={recordRow.label} side="a" />
                    <RecordLink record={recordRow.teamBRecord} label={recordRow.label} side="b" />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6">
              <DuelTile
                label="Longest unbeaten run"
                left={a.records.longestUnbeatenRun.matches}
                right={b.records.longestUnbeatenRun.matches}
                leftText={a.records.longestUnbeatenRun.matches}
                rightText={b.records.longestUnbeatenRun.matches}
              />
            </div>
          </GlassCard>
        ) : null}

        {/* ───────── History ───────── */}
        {tab === "history" ? (
          <>
            <GlassCard className={sectionCard}>
              <SectionHeading
                icon={CalendarDays}
                title="Match history"
                subtitle="Each eligible completed fixture is counted once, including each leg of a two-legged tie."
              />
              <div className="space-y-3">
                {data.history.items.length ? (
                  data.history.items.map((meeting) => (
                    <HistoryCard key={meeting.matchId} meeting={meeting} teamAName={teamA.name} />
                  ))
                ) : (
                  <p className={"rounded-2xl p-4 text-sm text-muted " + GLASS_INSET}>No eligible match history is available.</p>
                )}
              </div>

              {data.history.pagination.totalPages > 1 ? (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line/40 pt-4">
                  <p className="text-xs tabular-nums text-muted">
                    Page {page} of {data.history.pagination.totalPages} · {data.history.pagination.total} meetings
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page <= 1 || query.loading}
                      onClick={() => setPage((value) => Math.max(1, value - 1))}
                      className={"inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold text-fg transition enabled:hover:border-fg/30 enabled:hover:bg-surface/70 disabled:opacity-40 " + GLASS_INSET + " " + FOCUS_RING}
                    >
                      <ChevronLeft size={14} /> Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= data.history.pagination.totalPages || query.loading}
                      onClick={() => setPage((value) => Math.min(data.history.pagination.totalPages, value + 1))}
                      className={"inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold text-fg transition enabled:hover:border-fg/30 enabled:hover:bg-surface/70 disabled:opacity-40 " + GLASS_INSET + " " + FOCUS_RING}
                    >
                      Next <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              ) : null}
            </GlassCard>

            <GlassCard className={sectionCard}>
              <SectionHeading
                icon={Flag}
                title="Season-wise history"
                subtitle="Only seasons in which both permanent teams participated are included."
              />
              {data.seasonBreakdown.length ? (
                <div className="overflow-x-auto rounded-2xl">
                  <table className="w-full min-w-162.5 border-separate border-spacing-y-1.5 text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="text-muted">
                        <th className="px-3 py-2 font-semibold">Season</th>
                        <th className="px-3 py-2 text-center font-semibold">Meetings</th>
                        <th className="px-3 py-2 text-center font-semibold text-gold">{teamA.name} W</th>
                        <th className="px-3 py-2 text-center font-semibold">Draw</th>
                        <th className="px-3 py-2 text-center font-semibold text-accent">{teamB.name} W</th>
                        <th className="px-3 py-2 text-center font-semibold">Goals</th>
                        <th className="px-3 py-2 text-center font-semibold">Clean sheets</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.seasonBreakdown.map((season) => (
                        <tr key={season.seasonId} className="bg-surface/40 text-fg transition hover:bg-surface/70">
                          <td className="rounded-l-xl border-y border-l border-line/40 px-3 py-3 font-semibold">{season.seasonName}</td>
                          <td className="border-y border-line/40 px-3 py-3 text-center tabular-nums">{season.meetings}</td>
                          <td className="border-y border-line/40 px-3 py-3 text-center font-display text-base tabular-nums text-gold">{season.teamAWins}</td>
                          <td className="border-y border-line/40 px-3 py-3 text-center tabular-nums text-muted">{season.draws}</td>
                          <td className="border-y border-line/40 px-3 py-3 text-center font-display text-base tabular-nums text-accent">{season.teamBWins}</td>
                          <td className="border-y border-line/40 px-3 py-3 text-center tabular-nums">
                            {season.teamAGoalsScored}–{season.teamBGoalsScored}
                          </td>
                          <td className="rounded-r-xl border-y border-r border-line/40 px-3 py-3 text-center tabular-nums">
                            {season.teamACleanSheets}–{season.teamBCleanSheets}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted">No shared historical season participation is recorded.</p>
              )}
            </GlassCard>
          </>
        ) : null}
      </div>
    </section>
  );
}