import { Crown, Flame } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import type { TopScorer } from "@/types/statistics.types";

interface ScorerRankTheme {
  readonly leftBar: string;
  readonly surface: string;
  readonly rankBadge: string;
  readonly avatarRing: string;
  readonly goalBox: string;
  readonly goalValue: string;
}

function getScorerRankTheme(rank: number): ScorerRankTheme {
  if (rank === 1) {
    return {
      leftBar: "border-l-gold",
      surface: "border-gold/40 bg-linear-to-r from-gold/14 via-surface/80 to-surface/45 shadow-[0_12px_30px_-18px_var(--csl-gold)]",
      rankBadge: "border-gold/50 bg-gold/20 text-gold",
      avatarRing: "ring-2 ring-gold/70",
      goalBox: "border-gold/45 bg-gold/15",
      goalValue: "text-gold",
    };
  }
  if (rank === 2) {
    return {
      leftBar: "border-l-info",
      surface: "border-info/35 bg-linear-to-r from-info/12 via-surface/75 to-surface/45",
      rankBadge: "border-info/45 bg-info/15 text-info",
      avatarRing: "ring-2 ring-info/60",
      goalBox: "border-info/35 bg-info/12",
      goalValue: "text-info",
    };
  }
  if (rank === 3) {
    return {
      leftBar: "border-l-success",
      surface: "border-primary/40 bg-linear-to-r from-primary/16 via-surface/75 to-surface/45",
      rankBadge: "border-primary/45 bg-primary/20 text-success",
      avatarRing: "ring-2 ring-success/55",
      goalBox: "border-primary/40 bg-primary/15",
      goalValue: "text-success",
    };
  }
  return {
    leftBar: "border-l-transparent",
    surface: "border-line/80 bg-surface/55 hover:border-accent/40 hover:bg-surface/80",
    rankBadge: "border-line bg-bg/60 text-muted",
    avatarRing: "ring-1 ring-line",
    goalBox: "border-accent/30 bg-accent/10",
    goalValue: "text-accent",
  };
}

export function TopScorerCard({ scorer }: { scorer: TopScorer }) {
  const theme = getScorerRankTheme(scorer.rank);
  const isLeader = scorer.rank === 1;
  const goalLabel = scorer.goals === 1 ? "goal" : "goals";

  return (
    <article
      className={`group relative flex items-center gap-3 overflow-hidden rounded-2xl border border-l-4 px-3.5 py-3 backdrop-blur-md transition-all duration-200 sm:gap-4 sm:px-4 sm:py-3.5 ${theme.leftBar} ${theme.surface}`}
    >
      {/* Rank Badge */}
      <span
        className={`inline-flex h-9 min-w-10 shrink-0 items-center justify-center gap-1 rounded-xl border px-2 font-display text-sm tabular ${theme.rankBadge}`}
      >
        {isLeader ? <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
        #{scorer.rank}
      </span>

      {/* Player Avatar */}
      <Avatar
        name={scorer.player.name}
        asset={scorer.player.profilePic}
        className={`h-11 w-11 shrink-0 rounded-full sm:h-12 sm:w-12 ${theme.avatarRing}`}
      />

      {/* Player & Team Identity */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-extrabold tracking-tight text-fg sm:text-base">
            {scorer.player.name}
          </p>
          {isLeader ? (
            <span className="hidden items-center gap-1 rounded-full border border-gold/40 bg-gold/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold sm:inline-flex">
              <Flame className="h-2.5 w-2.5" aria-hidden="true" />
              Leader
            </span>
          ) : null}
        </div>

        <div className="mt-1 flex min-w-0 items-center gap-1.5">
          {scorer.team ? (
            <Avatar
              name={scorer.team.name}
              asset={scorer.team.logo}
              className="h-5 w-5 shrink-0 rounded-md border border-line/70 bg-surface"
            />
          ) : null}
          <p className="truncate text-xs font-semibold text-muted">
            {scorer.team?.name ?? "Team not recorded"}
          </p>
        </div>
      </div>

      {/* Sculpted Goal Counter */}
      <div
        className={`flex shrink-0 flex-col items-center justify-center rounded-2xl border px-3.5 py-1.5 text-center sm:min-w-18 sm:px-4 ${theme.goalBox}`}
      >
        <span className={`font-display text-2xl leading-none tabular sm:text-3xl ${theme.goalValue}`}>
          {scorer.goals}
        </span>
        <span className="mt-0.5 text-[9px] font-bold uppercase tracking-widest text-muted">
          {goalLabel}
        </span>
      </div>
    </article>
  );
}