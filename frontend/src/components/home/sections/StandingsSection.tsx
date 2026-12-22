import { HomeSectionHeader } from "@/components/home/sections/HomeSectionHeader";
import { StandingsTable } from "@/components/standings/StandingsTable";
import { ErrorState } from "@/components/ui/ErrorState";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import type { GroupStanding } from "@/types/statistics.types";

export function StandingsSection({ groups, loading, error, onRetry, isGroupStageCompleted }: {
  groups: GroupStanding[];
  loading: boolean;
  error?: string | null;
  onRetry: () => void;
  isGroupStageCompleted: boolean;
}) {
  return <section className="mt-10">
    <HomeSectionHeader title="Standings Preview" to="/standings" linkLabel="Full Standings" />
    {loading ? <Skeleton className="h-48" /> : error ? <ErrorState message={error} onRetry={onRetry} /> : groups.length ? (
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        {groups.slice(0, 2).map(group => <GlassCard key={group.groupName} className="min-w-0 max-w-full p-3">
          <h3 className="mb-2 font-display text-2xl text-fg">{group.groupName}</h3>
          <StandingsTable group={{ ...group, rows: group.rows.slice(0, 3) }} isGroupStageCompleted={isGroupStageCompleted} />
        </GlassCard>)}
      </div>
    ) : <p className="text-sm text-muted">Standings will appear when the season data is available.</p>}
  </section>;
}
