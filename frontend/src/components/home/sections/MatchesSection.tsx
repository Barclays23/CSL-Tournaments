import { SeasonFixtureCard } from "@/components/matches/SeasonFixtureCard";
import { HomeSectionHeader } from "@/components/home/sections/HomeSectionHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import type { SeasonMatch } from "@/types/seasonMatch.types";

export function MatchesSection({ upcoming, recentResults, loading }: {
  upcoming: SeasonMatch[];
  recentResults: SeasonMatch[];
  loading: boolean;
}) {
  return <section aria-label="Upcoming fixtures and recent results" className="mt-10 grid min-w-0 gap-8 lg:grid-cols-2">
    <div>
      <HomeSectionHeader title="Upcoming Fixtures" to="/matches" linkLabel="All Fixtures" />
      <div className="grid gap-3">
        {loading ? Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-40" />) : upcoming.map(match => <SeasonFixtureCard key={match._id} match={match} />)}
        {!loading && !upcoming.length ? <p className="text-sm text-muted">No upcoming fixtures.</p> : null}
      </div>
    </div>
    <div>
      <HomeSectionHeader title="Recent Results" to="/matches" linkLabel="All Results" />
      <div className="grid gap-3">
        {loading ? Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-40" />) : recentResults.map(match => <SeasonFixtureCard key={match._id} match={match} />)}
        {!loading && !recentResults.length ? <p className="text-sm text-muted">No completed matches yet.</p> : null}
      </div>
    </div>
  </section>;
}
