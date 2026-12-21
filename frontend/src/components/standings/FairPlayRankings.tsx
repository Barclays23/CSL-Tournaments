import { Link } from "@tanstack/react-router";
import { Award, ChevronRight, ShieldCheck, Sparkles } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import type { SeasonDisciplineRankings } from "@/types/seasonStatistics.types";

type DisciplineGroup = SeasonDisciplineRankings["groups"][number];
type DisciplineRow = DisciplineGroup["rows"][number];
type RefereeCardKind = "yc" | "2yc" | "rc";

interface RowVisualTheme {
  readonly leftRail: string;
  readonly rowSurface: string;
  readonly rankBadge: string;
  readonly scoreBox: string;
  readonly scoreText: string;
}

const CARD_STYLES: Record<
  RefereeCardKind,
  { readonly label: string; readonly activePill: string; readonly countText: string }
> = {
  yc: {
    label: "YC",
    activePill: "border-amber-500/45 bg-amber-500/12",
    countText: "text-amber-500",
  },
  "2yc": {
    label: "2YC",
    activePill: "border-orange-500/45 bg-orange-500/12",
    countText: "text-orange-500",
  },
  rc: {
    label: "RC",
    activePill: "border-danger/45 bg-danger/12",
    countText: "text-danger",
  },
};

function getRowVisualTheme(rank: number, score: number): RowVisualTheme {
  if (rank === 1) {
    return {
      leftRail: "border-l-gold",
      rowSurface: "bg-linear-to-r from-gold/12 via-gold/[0.03] to-transparent",
      rankBadge: "border-gold/50 bg-gold/18 text-gold",
      scoreBox: "border-gold/45 bg-gold/14 shadow-[0_0_20px_-10px_var(--csl-gold)]",
      scoreText: "text-gold",
    };
  }
  if (score === 0) {
    return {
      leftRail: "border-l-success/65",
      rowSurface: "odd:bg-transparent even:bg-surface/20",
      rankBadge: "border-success/35 bg-success/12 text-success",
      scoreBox: "border-success/35 bg-success/10",
      scoreText: "text-success",
    };
  }
  return {
    leftRail: "border-l-transparent",
    rowSurface: "odd:bg-transparent even:bg-surface/20",
    rankBadge: "border-line bg-bg/60 text-muted",
    scoreBox: "border-line/85 bg-bg/60",
    scoreText: "text-fg",
  };
}

function MiniRefereeCard({ kind }: { kind: RefereeCardKind }) {
  if (kind === "yc") {
    return (
      <span
        aria-hidden="true"
        className="inline-block h-3.5 w-2.5 shrink-0 -rotate-6 rounded-xs bg-amber-400 shadow-xs"
      />
    );
  }
  if (kind === "2yc") {
    return (
      <span aria-hidden="true" className="relative inline-flex h-3.5 w-3.5 shrink-0 items-center">
        <span className="h-3 w-2 -rotate-12 rounded-xs bg-amber-400" />
        <span className="-ml-1 mt-0.5 h-3 w-2 rotate-6 rounded-xs bg-danger ring-1 ring-bg-secondary" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-block h-3.5 w-2.5 shrink-0 -rotate-6 rounded-xs bg-danger shadow-xs"
    />
  );
}

function RefereeCardChip({ kind, count }: { kind: RefereeCardKind; count: number }) {
  const style = CARD_STYLES[kind];
  const hasCards = count > 0;

  return (
    <div
      title={`${style.label}: ${count}`}
      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 transition-colors ${
        hasCards ? style.activePill : "border-line/55 bg-surface/40 opacity-55"
      }`}
    >
      <MiniRefereeCard kind={kind} />
      <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
        {style.label}
      </span>
      <span
        className={`min-w-3 text-right font-display text-sm leading-none tabular ${
          hasCards ? style.countText : "text-faint"
        }`}
      >
        {count}
      </span>
    </div>
  );
}

interface DisciplineMeterProps {
  readonly score: number;
  readonly yellowCards: number;
  readonly redCards: number;
  readonly maxCardCount: number;
}

function getCardBarWidth(count: number, maxCardCount: number): number {
  if (count <= 0 || maxCardCount <= 0) return 0;
  return Math.min(100, Math.max(14, Math.round((count / maxCardCount) * 100)));
}

function DisciplineMeter({
  score,
  yellowCards,
  redCards,
  maxCardCount,
}: DisciplineMeterProps) {
  if (yellowCards === 0 && redCards === 0 && score === 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-success">
        <Sparkles className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
        Clean record
      </span>
    );
  }

  const yellowWidth = getCardBarWidth(yellowCards, maxCardCount);
  const redWidth = getCardBarWidth(redCards, maxCardCount);

  return (
    <div className="grid gap-1">
      {/* Yellow Cards Line */}
      <div
        className="flex items-center gap-2"
        title={`Yellow cards: ${yellowCards}`}
      >
        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface sm:w-28">
          <div
            className="h-full rounded-full bg-amber-400 transition-all duration-300"
            style={{ width: `${yellowWidth}%` }}
          />
        </div>
        <span
          className={`text-[10px] font-semibold leading-none tabular ${
            yellowCards > 0 ? "text-amber-500" : "text-faint"
          }`}
        >
          {yellowCards} yellow
        </span>
      </div>

      {/* Red Cards Line (Direct Red + 2nd Yellow) */}
      <div
        className="flex items-center gap-2"
        title={`Red cards: ${redCards}`}
      >
        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface sm:w-28">
          <div
            className="h-full rounded-full bg-danger transition-all duration-300"
            style={{ width: `${redWidth}%` }}
          />
        </div>
        <span
          className={`text-[10px] font-semibold leading-none tabular ${
            redCards > 0 ? "text-danger" : "text-faint"
          }`}
        >
          {redCards} red
        </span>
      </div>
    </div>
  );
}

function TeamDisciplineRow({
  row,
  maxGroupCardCount,
}: {
  row: DisciplineRow;
  maxGroupCardCount: number;
}) {
  const theme = getRowVisualTheme(row.rank, row.seasonDisciplineScore);
  const redCards = row.directRedCards + row.secondYellowCards;
  const isLeader = row.rank === 1;

  return (
    <div
      className={`group/row border-l-4 px-4 py-3.5 transition-colors hover:bg-surface/55 sm:px-5 sm:py-4 ${theme.leftRail} ${theme.rowSurface}`}
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
        {/* Left: Rank + Backlit Crest + Team Identity & Discipline Meter */}
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-3.5">
          <span
            className={`inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-xl border px-2 font-display text-sm tabular sm:h-10 sm:min-w-10 sm:text-base ${theme.rankBadge}`}
          >
            {isLeader ? (
              <Award className="h-3.5 w-3.5 shrink-0" aria-label="Top discipline ranking" />
            ) : null}
            <span>#{row.rank}</span>
          </span>

          <Link
            to="/teams/$teamId"
            params={{ teamId: row.team.teamId }}
            className="group/team flex min-w-0 flex-1 items-center gap-3 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="relative shrink-0">
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute -inset-1 rounded-2xl opacity-55 blur-sm ${
                  isLeader ? "bg-gold/30" : "bg-primary/20"
                }`}
              />
              <Avatar
                name={row.team.displayName}
                asset={row.team.logo}
                className="relative h-11 w-11 rounded-2xl border border-line/85 bg-surface shadow-sm transition-transform duration-200 group-hover/team:scale-105 sm:h-12 sm:w-12"
              />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-extrabold tracking-tight text-fg transition-colors group-hover/team:text-accent sm:text-base">
                  {row.team.displayName}
                </p>
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 text-faint opacity-0 transition-all group-hover/team:translate-x-0.5 group-hover/team:opacity-100"
                  aria-hidden="true"
                />
              </div>
                <div className="mt-1.5">
                  <DisciplineMeter
                    score={row.seasonDisciplineScore}
                    yellowCards={row.yellowCards}
                    redCards={redCards}
                    maxCardCount={maxGroupCardCount}
                  />
                </div>
            </div>
          </Link>

          {/* Mobile Score Pod (sits inline on top-right) */}
          <div
            className={`flex min-w-14 shrink-0 flex-col items-center justify-center rounded-2xl border px-2.5 py-1.5 text-center md:hidden ${theme.scoreBox}`}
          >
            <span className={`font-display text-2xl leading-none tabular ${theme.scoreText}`}>
              {row.seasonDisciplineScore}
            </span>
            <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-muted">
              Score
            </span>
          </div>
        </div>

        {/* Right: Referee Card Chips + Desktop Score Pod */}
        <div className="flex items-center justify-between gap-2 pl-12 md:justify-end md:gap-4 md:pl-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <RefereeCardChip kind="yc" count={row.yellowCards} />
            <RefereeCardChip kind="2yc" count={row.secondYellowCards} />
            <RefereeCardChip kind="rc" count={row.directRedCards} />
          </div>

          <div
            className={`hidden min-w-18 shrink-0 flex-col items-center justify-center rounded-2xl border px-3 py-1.5 text-center md:flex ${theme.scoreBox}`}
          >
            <span className={`font-display text-2xl leading-none tabular ${theme.scoreText}`}>
              {row.seasonDisciplineScore}
            </span>
            <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-muted">
              Score
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FairPlayRankings({
  rankings,
}: {
  rankings: SeasonDisciplineRankings | null | undefined;
}) {
  if (!rankings) {
    return (
      <div className="rounded-3xl border border-dashed border-line bg-surface/40 px-6 py-14 text-center backdrop-blur-md">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-info/30 bg-info/15 text-info">
          <ShieldCheck className="h-7 w-7" aria-hidden="true" />
        </span>
        <h3 className="mt-4 font-display text-2xl text-fg">Fair Play rankings unavailable</h3>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">
          Season-wide discipline rankings are not available for this season yet.
        </p>
      </div>
    );
  }

  const { participatingTeams, totalRecordedCards, lowestDisciplineScore } = rankings.summary;

  return (
    <div className="grid min-w-0 gap-5">
      {/* Compact Broadcast Rule & Status Strip (replaces redundant KPI cards) */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line/80 bg-glass-strong/85 px-4 py-3 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-info/35 bg-info/15 text-info">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="text-muted">
            <strong className="font-bold text-fg">Lowest score ranks highest</strong>
            {totalRecordedCards === 0 && participatingTeams > 0
              ? " — no cards recorded yet; all teams currently sit at 0."
              : " — season-wide disciplinary tally across all stages."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs tabular">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/80 px-2.5 py-1 font-semibold text-muted">
            <strong className="font-bold text-fg">{participatingTeams}</strong> teams
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/80 px-2.5 py-1 font-semibold text-muted">
            <strong className="font-bold text-gold">{totalRecordedCards}</strong> cards
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-1 font-semibold text-success">
            Best: <strong className="font-bold">{lowestDisciplineScore ?? "—"}</strong>
          </span>
        </div>
      </div>

      {/* Group Discipline Broadcast Sheets */}
      {rankings.groups.length > 0 ? (
        <div className="grid min-w-0 gap-6">
          {rankings.groups.map((group) => {
            const maxGroupCardCount = group.rows.reduce(
              (max, item) =>
                Math.max(
                  max,
                  item.yellowCards,
                  item.directRedCards + item.secondYellowCards,
                ),
              0,
            );

            return (
              <section
                key={group.groupRef ?? group.groupName}
                className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass backdrop-blur-xl"
              >
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 bg-linear-to-r from-info/16 via-surface/80 to-surface/50 px-4 py-3.5 sm:px-6">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-info/35 bg-info/15 text-info">
                      <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-2xl leading-tight text-fg sm:text-3xl">
                        {group.groupName}
                      </h3>
                      <p className="text-xs font-medium text-muted tabular">
                        {group.rows.length} participating {group.rows.length === 1 ? "team" : "teams"}
                      </p>
                    </div>
                  </div>

                  <div className="hidden items-center gap-3 text-[11px] font-semibold text-muted sm:flex">
                    <span className="inline-flex items-center gap-1.5">
                      <MiniRefereeCard kind="yc" /> Yellow
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MiniRefereeCard kind="2yc" /> 2nd Yellow
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MiniRefereeCard kind="rc" /> Red
                    </span>
                  </div>
                </header>

                <div className="divide-y divide-line/50">
                  {group.rows.map((row) => (
                    <TeamDisciplineRow
                      key={row.team._id}
                      row={row}
                      maxGroupCardCount={maxGroupCardCount}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-line bg-surface/40 px-6 py-12 text-center backdrop-blur-md">
          <ShieldCheck className="mx-auto h-8 w-8 text-faint" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-fg">No participating teams yet</p>
          <p className="mt-1 text-xs text-muted">
            Teams will appear in Fair Play rankings once registered for this season.
          </p>
        </div>
      )}
    </div>
  );
}