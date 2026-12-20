import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import type { Asset, Pagination } from "@/types/api.types";
import type { PredictionStanding } from "@/types/prediction.types";
import { Button } from "@/components/ui/Button";

export function ProfileAvatar({ profilePic, name }: { profilePic: Asset | null; name: string }) {
  return profilePic?.url ? (
    <img src={profilePic.url} alt="" className="h-10 w-10 shrink-0 rounded-full border border-line object-cover" />
  ) : (
    <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/15 text-sm font-bold text-accent">
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export function PredictionTeam({ name, logo }: { name: string; logo: Asset | null }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {logo?.url ? (
        <img src={logo.url} alt="" className="h-9 w-9 shrink-0 rounded-full border border-line bg-surface object-contain p-1" />
      ) : (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface text-xs font-bold text-muted">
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
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
      <p className="text-xs text-muted">
        Page <span className="font-semibold text-fg">{pagination.page}</span> of {pagination.totalPages}
        <span className="ml-2">· {pagination.total} entries</span>
      </p>
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="surface" disabled={pagination.page <= 1} onClick={() => onPageChange(pagination.page - 1)}>
          <ChevronLeft className="h-4 w-4" /> Previous
        </Button>
        <Button type="button" size="sm" variant="surface" disabled={pagination.page >= pagination.totalPages} onClick={() => onPageChange(pagination.page + 1)}>
          Next <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function Points({ value }: { value: number }) {
  return <span className="tabular-nums font-semibold text-fg">{value}</span>;
}

export function PredictionStandingsTable({
  rows,
  loading = false,
}: {
  rows: PredictionStanding[];
  loading?: boolean;
}) {
  if (loading) {
    return (
      <div className="grid gap-2" aria-label="Loading prediction standings">
        {Array.from({ length: 5 }, (_, index) => <div key={index} className="h-16 animate-pulse rounded-card border border-line bg-surface/70" />)}
      </div>
    );
  }
  if (rows.length === 0) {
    return <div className="rounded-card border border-dashed border-line px-4 py-10 text-center text-sm text-muted">No prediction standings are available yet.</div>;
  }

  return (
    <>
      <div className="hidden overflow-x-auto rounded-card border border-line md:block">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-surface text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3">Rank</th>
              <th className="px-4 py-3">Participant</th>
              <th className="px-3 py-3 text-center">Exact</th>
              <th className="px-3 py-3 text-center">One score</th>
              <th className="px-3 py-3 text-center">Result</th>
              <th className="px-3 py-3 text-center">Goal diff.</th>
              <th className="px-4 py-3 text-right">Points</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.user._id} className="border-t border-line">
                <td className="px-4 py-3 font-display text-lg text-accent">#{row.rank}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <ProfileAvatar profilePic={row.user.profilePic} name={row.user.name} />
                    <span className="font-semibold text-fg">{row.user.name}</span>
                  </div>
                </td>
                <td className="px-3 py-3 text-center"><Points value={row.exactScorePoints} /></td>
                <td className="px-3 py-3 text-center"><Points value={row.oneTeamScorePoints} /></td>
                <td className="px-3 py-3 text-center"><Points value={row.matchResultPoints} /></td>
                <td className="px-3 py-3 text-center"><Points value={row.goalDifferencePoints} /></td>
                <td className="px-4 py-3 text-right"><span className="font-display text-xl text-accent">{row.totalPoints}</span>
                    {row.liveMatches > 0 ? <p className="text-[10px] font-semibold text-danger">Live points: {row.livePoints} · {row.liveMatches} {row.liveMatches === 1 ? "match" : "matches"}</p> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-2 md:hidden">
        {rows.map((row) => (
          <article key={row.user._id} className="rounded-card border border-line bg-glass-strong p-3">
            <div className="flex items-center gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/15 text-sm font-bold text-accent">#{row.rank}</span>
              <ProfileAvatar profilePic={row.user.profilePic} name={row.user.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-fg">{row.user.name}</p>
                <p className="text-xs text-muted">{row.predictionsSubmitted} predictions submitted</p>
              </div>
              <div className="text-right">
                <span className="font-display text-2xl text-accent">{row.totalPoints}</span>
                {row.liveMatches > 0 ? <p className="text-[10px] font-semibold text-danger">{row.livePoints} provisional live points</p> : null}
              </div>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2 border-t border-line pt-3 text-center">
              {[
                ["Exact", row.exactScorePoints],
                ["One score", row.oneTeamScorePoints],
                ["Result", row.matchResultPoints],
                ["Goal diff.", row.goalDifferencePoints],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <p className="text-[10px] text-muted">{label}</p>
                  <p className="text-sm font-semibold tabular-nums text-fg">{value}</p>
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

export function SectionHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-display text-2xl text-fg sm:text-3xl">{title}</h2>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function PredictionHeroIcon() {
  return <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accent/15 text-accent"><Trophy className="h-6 w-6" /></span>;
}
