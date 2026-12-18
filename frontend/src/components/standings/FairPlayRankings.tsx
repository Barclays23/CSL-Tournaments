import { Link } from "@tanstack/react-router";
import { ShieldCheck, Trophy } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import type { SeasonDisciplineRankings } from "@/types/seasonStatistics.types";

function SummaryTile({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <GlassCard className="p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl tabular text-fg">{value}</p>
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </GlassCard>
  );
}

export function FairPlayRankings({ rankings }: { rankings: SeasonDisciplineRankings | null | undefined }) {
  if (!rankings) {
    return <p className="py-8 text-center text-sm text-muted">Season-wide discipline rankings are not available for this season.</p>;
  }
  const { participatingTeams, totalRecordedCards, lowestDisciplineScore } = rankings.summary;
  return (
    <div className="grid min-w-0 gap-4">
      <div>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-accent" />
          <h2 className="font-display text-2xl text-fg">Fair Play Rankings</h2>
        </div>
        <p className="mt-1 text-sm text-muted">Season-wide disciplinary record of participating teams. Lower scores indicate better discipline.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryTile label="Participating teams" value={participatingTeams} hint="Teams included in this season's rankings" />
        <SummaryTile label="Recorded cards" value={totalRecordedCards} hint="Across all match stages and statuses" />
        <SummaryTile label="Lowest discipline score" value={lowestDisciplineScore ?? "—"} hint="Season-wide best score" />
      </div>
      {rankings.groups.map((group) => (
        <GlassCard key={group.groupRef ?? group.groupName} className="min-w-0 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-2xl text-fg">{group.groupName}</h3>
              <p className="text-xs text-muted">{group.rows.length} participating team{group.rows.length === 1 ? "" : "s"}</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-accent">
              <ShieldCheck className="h-3.5 w-3.5" /> Lowest score ranks highest
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-wide text-faint">
                  <th className="px-2 py-2 text-center">#</th>
                  <th className="px-2 py-2 text-left">Team</th>
                  <th className="px-2 py-2 text-center text-yellow-500">YC</th>
                  <th className="px-2 py-2 text-center text-orange-500">2YC</th>
                  <th className="px-2 py-2 text-center text-danger">RC</th>
                  <th className="px-3 py-2 text-right">Score</th>
                </tr>
              </thead>
              <tbody>
                {group.rows.map((row) => (
                  <tr key={row.team._id} className="border-b border-line/60 last:border-0">
                    <td className="px-2 py-3 text-center tabular text-muted">
                      {row.rank === 1 ? <Trophy className="mx-auto h-4 w-4 text-gold" aria-label="Top discipline ranking" /> : row.rank}
                    </td>
                    <td className="px-2 py-3">
                      <Link to="/teams/$teamId" params={{ teamId: row.team.teamId }} className="flex min-w-0 items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent">
                        <Avatar name={row.team.displayName} asset={row.team.logo} className="h-8 w-8 shrink-0 rounded-lg" />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-fg">{row.team.displayName}</span>
                          <span className="block truncate text-[10px] text-muted">{row.team.groupName ?? "No group assigned"}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-2 py-3 text-center tabular">{row.yellowCards}</td>
                    <td className="px-2 py-3 text-center tabular">{row.secondYellowCards}</td>
                    <td className="px-2 py-3 text-center tabular">{row.directRedCards}</td>
                    <td className="px-3 py-3 text-right font-display text-xl font-semibold tabular text-accent">{row.seasonDisciplineScore}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      ))}
      {totalRecordedCards === 0 && participatingTeams > 0 ? (
        <p className="rounded-xl border border-line bg-surface/50 px-4 py-3 text-center text-xs text-muted">
          No card events have been recorded yet. All participating teams currently have a discipline score of zero.
        </p>
      ) : null}
      {!rankings.groups.length ? <p className="py-8 text-center text-sm text-muted">No participating teams are available for this season.</p> : null}
    </div>
  );
}
