import { HomeSectionHeader } from "@/components/home/sections/HomeSectionHeader";
import { TopScorerCard } from "@/components/standings/TopScorerCard";
import { Skeleton } from "@/components/ui/Skeleton";
import type { TopScorer } from "@/types/statistics.types";

export function TopScorersSection({ scorers, loading }: { scorers: TopScorer[]; loading: boolean }) {
  return <section className="mt-10">
    <HomeSectionHeader title="Top Scorers" to="/standings" linkLabel="All Scorers" />
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {loading ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20" />) : scorers.slice(0, 5).map(scorer => <TopScorerCard key={scorer.player._id} scorer={scorer} />)}
      {!loading && !scorers.length ? <p className="text-sm text-muted">No goals recorded for this season yet.</p> : null}
    </div>
  </section>;
}
