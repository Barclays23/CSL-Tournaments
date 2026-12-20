import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Crown, Flame, Trophy } from "lucide-react";
import type { Asset, Pagination } from "@/types/api.types";
import type { PredictionStanding } from "@/types/prediction.types";
import { Button } from "@/components/ui/Button";

interface RankStyle {
  readonly leftBar: string;
  readonly rowBg: string;
  readonly rankText: string;
  readonly pointsText: string;
}

function getRankStyle(rank: number): RankStyle {
  if (rank === 1) {
    return {
      leftBar: "border-l-gold",
      rowBg: "bg-gold/[0.06]",
      rankText: "text-gold",
      pointsText: "text-gold",
    };
  }
  if (rank === 2) {
    return {
      leftBar: "border-l-info",
      rowBg: "bg-info/[0.04]",
      rankText: "text-info",
      pointsText: "text-fg",
    };
  }
  if (rank === 3) {
    return {
      leftBar: "border-l-primary",
      rowBg: "bg-primary/[0.05]",
      rankText: "text-success",
      pointsText: "text-fg",
    };
  }
  return {
    leftBar: "border-l-transparent",
    rowBg: "",
    rankText: "text-muted",
    pointsText: "text-accent",
  };
}

export function ProfileAvatar({ profilePic, name }: { profilePic: Asset | null; name: string }) {
  return profilePic?.url ? (
    <img src={profilePic.url} alt="" className="h-9 w-9 shrink-0 rounded-full border border-line object-cover" />
  ) : (
    <span
      aria-hidden="true"
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-accent/25 bg-accent/12 font-display text-xs text-accent"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export function PredictionTeam({ name, logo }: { name: string; logo: Asset | null }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {logo?.url ? (
        <img src={logo.url} alt="" className="h-9 w-9 shrink-0 rounded-xl border border-line bg-surface object-contain p-1" />
      ) : (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-surface text-xs font-bold text-muted">
          {name.slice(0, 2).toUpperCase()}
        </span>
      )}
      <span className="min-w-0 truncate text-sm font-semibold text-fg">{name}</span>
    </div>
  );
}

export function PredictionPagination({
  pagination,
  onPageChange,
}: {
  pagination: Pagination | null;
  onPageChange: (page: number) => void;
}) {
  if (!pagination || pagination.totalPages <= 1) return null;

  return (
    <div className="flex flex-col gap-3 border-t border-line/70 bg-surface/35 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <p className="text-xs text-muted tabular">
        Page <span className="font-bold text-fg">{pagination.page}</span> of {pagination.totalPages}
        <span className="ml-2 text-faint">· {pagination.total} competitors</span>
      </p>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Button
          type="button"
          size="sm"
          variant="surface"
          disabled={pagination.page <= 1}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          <ChevronLeft className="h-4 w-4" /> Previous
        </Button>
        <Button
          type="button"
          size="sm"
          variant="surface"
          disabled={pagination.page >= pagination.totalPages}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          Next <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function LiveIndicator({ points, matches }: { points: number; matches: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-danger tabular">
      <Flame className="h-2.5 w-2.5 animate-pulse" />
      +{points} live ({matches})
    </span>
  );
}

export function PredictionStandingsTable({
  rows,
  loading = false,
  currentUserId,
}: {
  rows: PredictionStanding[];
  loading?: boolean;
  currentUserId?: string;
}) {
  if (loading) {
    return (
      <div className="divide-y divide-line/50" aria-label="Loading prediction standings">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center justify-between gap-4 px-5 py-3.5">
            <div className="flex items-center gap-3">
              <div className="h-5 w-6 animate-pulse rounded bg-surface/80" />
              <div className="h-9 w-9 animate-pulse rounded-full bg-surface/80" />
              <div className="h-4 w-32 animate-pulse rounded bg-surface/80" />
            </div>
            <div className="h-6 w-12 animate-pulse rounded bg-surface/80" />
          </div>
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="px-6 py-12 text-center">
        <Trophy className="mx-auto h-8 w-8 text-faint" />
        <p className="mt-3 text-sm font-semibold text-fg">No prediction standings yet</p>
        <p className="mt-1 text-xs text-muted">Rankings appear automatically once matches begin.</p>
      </div>
    );
  }

  return (
    <>
      {/* Desktop Broadcast Standings Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-175 border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line/70 bg-linear-to-r from-gold/8 via-surface/75 to-surface/50 text-[11px] font-bold uppercase tracking-wider text-muted">
              <th className="w-16 py-3.5 pl-5 pr-2">#</th>
              <th className="px-3 py-3.5">Competitor</th>
              <th className="px-3 py-3.5 text-center text-faint">Picks</th>
              <th className="px-3 py-3.5 text-center text-gold">Exact Score</th>
              <th className="px-3 py-3.5 text-center text-accent">1 Score</th>
              <th className="px-3 py-3.5 text-center text-success">Result (W/D/L)</th>
              <th className="px-3 py-3.5 text-center text-info">GD</th>
              <th className="py-3.5 pl-3 pr-5 text-right text-fg">Pts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/50">
            {rows.map((row) => {
              const style = getRankStyle(row.rank);
              const isMe = Boolean(currentUserId && row.user._id === currentUserId);
              return (
                <tr
                  key={row.user._id}
                  className={`border-l-[3px] transition-colors hover:bg-surface/65 ${style.leftBar} ${
                    isMe ? "bg-accent/8" : style.rowBg
                  }`}
                >
                  <td className="py-3 pl-4 pr-2">
                    <div className={`inline-flex items-center gap-1 font-display text-base tabular ${style.rankText}`}>
                      <span>{row.rank}</span>
                      {row.rank === 1 ? <Crown className="h-3.5 w-3.5 text-gold" aria-hidden="true" /> : null}
                    </div>
                  </td>

                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <ProfileAvatar profilePic={row.user.profilePic} name={row.user.name} />
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-semibold text-fg">{row.user.name}</span>
                        {isMe ? (
                          <span className="shrink-0 rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold uppercase text-accent">
                            You
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-3 text-center text-xs font-medium text-muted tabular">
                    {row.predictionsSubmitted}
                  </td>
                  <td className={`px-3 py-3 text-center text-sm font-semibold tabular ${row.exactScorePoints > 0 ? "text-gold" : "text-faint"}`}>
                    {row.exactScorePoints}
                  </td>
                  <td className={`px-3 py-3 text-center text-sm font-semibold tabular ${row.oneTeamScorePoints > 0 ? "text-accent" : "text-faint"}`}>
                    {row.oneTeamScorePoints}
                  </td>
                  <td className={`px-3 py-3 text-center text-sm font-semibold tabular ${row.matchResultPoints > 0 ? "text-success" : "text-faint"}`}>
                    {row.matchResultPoints}
                  </td>
                  <td className={`px-3 py-3 text-center text-sm font-semibold tabular ${row.goalDifferencePoints > 0 ? "text-info" : "text-faint"}`}>
                    {row.goalDifferencePoints}
                  </td>

                  <td className="py-3 pl-3 pr-5 text-right">
                    <div className="flex flex-col items-end">
                      <span className={`font-display text-xl leading-none tabular ${style.pointsText}`}>
                        {row.totalPoints}
                      </span>
                      {row.liveMatches > 0 ? (
                        <div className="mt-1">
                          <LiveIndicator points={row.livePoints} matches={row.liveMatches} />
                        </div>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Compact Standings Table (single unified list, no boxy cards) */}
      <div className="md:hidden">
        <div className="flex items-center justify-between border-b border-line/70 bg-surface/65 px-3.5 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted">
          <span># · Competitor</span>
          <span>Pts</span>
        </div>

        <div className="divide-y divide-line/50">
          {rows.map((row) => {
            const style = getRankStyle(row.rank);
            const isMe = Boolean(currentUserId && row.user._id === currentUserId);
            return (
              <div
                key={row.user._id}
                className={`flex items-center gap-2.5 border-l-[3px] px-3 py-3 ${style.leftBar} ${
                  isMe ? "bg-accent/8" : style.rowBg
                }`}
              >
                <div className={`flex w-6 shrink-0 flex-col items-center font-display text-sm tabular ${style.rankText}`}>
                  {row.rank === 1 ? <Crown className="mb-0.5 h-3 w-3 text-gold" aria-hidden="true" /> : null}
                  <span>{row.rank}</span>
                </div>

                <ProfileAvatar profilePic={row.user.profilePic} name={row.user.name} />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-semibold text-fg">{row.user.name}</p>
                    {isMe ? (
                      <span className="shrink-0 rounded-full bg-accent/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">
                        You
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] tabular">
                    <span className="text-muted">
                      EX <strong className={row.exactScorePoints > 0 ? "text-gold" : "text-faint"}>{row.exactScorePoints}</strong>
                    </span>
                    <span className="text-muted">
                      1S <strong className={row.oneTeamScorePoints > 0 ? "text-accent" : "text-faint"}>{row.oneTeamScorePoints}</strong>
                    </span>
                    <span className="text-muted">
                      R <strong className={row.matchResultPoints > 0 ? "text-success" : "text-faint"}>{row.matchResultPoints}</strong>
                    </span>
                    <span className="text-muted">
                      GD <strong className={row.goalDifferencePoints > 0 ? "text-info" : "text-faint"}>{row.goalDifferencePoints}</strong>
                    </span>
                  </div>

                  {row.liveMatches > 0 ? (
                    <div className="mt-0.5">
                      <LiveIndicator points={row.livePoints} matches={row.liveMatches} />
                    </div>
                  ) : null}
                </div>

                <div className="shrink-0 text-right">
                  <span className={`block font-display text-xl leading-none tabular ${style.pointsText}`}>
                    {row.totalPoints}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-faint tabular">
                    {row.predictionsSubmitted} picks
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

export function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-display text-2xl tracking-tight text-fg sm:text-3xl">{title}</h2>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function PredictionHeroIcon() {
  return (
    <span className="grid h-12 w-12 place-items-center rounded-2xl border border-accent/35 bg-accent/15 text-accent shadow-[0_0_24px_-6px_var(--csl-accent)]">
      <Trophy className="h-6 w-6" />
    </span>
  );
}