import { HomeSectionHeader } from "@/components/home/sections/HomeSectionHeader";
import { ErrorState } from "@/components/ui/ErrorState";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Season } from "@/types/season.types";
import type { SeasonAward } from "@/types/seasonAward.types";
import { OrganizersSection } from "@/components/home/sections/OrganizersSection";

export function HistoricalSection({ seasons, selectedSeasonId, onSeasonChange, awards, loading, error, onRetry }: {
  seasons: Season[];
  selectedSeasonId: string;
  onSeasonChange: (seasonId: string) => void;
  awards: SeasonAward[];
  loading: boolean;
  error?: string | null;
  onRetry: () => void;
}) {
  const selectedSeason = seasons.find(season => season._id === selectedSeasonId) ?? seasons[0];
  if (!selectedSeason) return null;

  return <section className="mt-10">
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <HomeSectionHeader title={`${selectedSeason.name} · Achievements`} eyebrow="Season history" />
      <label className="sr-only" htmlFor="historical-season">Historical season</label>
      <select id="historical-season" className="rounded-lg border border-line bg-surface p-2 text-sm text-fg" value={selectedSeason._id} onChange={event => onSeasonChange(event.target.value)}>
        {seasons.map(season => <option key={season._id} value={season._id}>{season.name} · {season.year}</option>)}
      </select>
    </div>
    {loading ? <Skeleton className="h-24" /> : error ? <ErrorState message={error} onRetry={onRetry} /> : awards.length ? (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {awards.map(award => <GlassCard key={award._id} className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-accent">{award.title}</p>
          {award.description ? <p className="mt-1 text-sm text-muted">{award.description}</p> : null}
          <div className="mt-3 space-y-3">
            {award.recipients.map(recipient => <div key={recipient._id} className="flex items-center gap-3">
              <img src={recipient.profileImageSnapshot?.url ?? recipient.teamLogoSnapshot?.url ?? "https://placehold.co/96x96?text=CSL"} alt="" loading="lazy" className="h-11 w-11 rounded-full object-cover" />
              <div><p className="text-sm font-semibold text-fg">{recipient.displayNameSnapshot}</p><p className="text-xs text-muted">{recipient.teamNameSnapshot}</p></div>
            </div>)}
          </div>
        </GlassCard>)}
      </div>
    ) : <p className="text-sm text-muted">No achievements recorded for this completed season yet.</p>}
    <OrganizersSection
      season={selectedSeason}
      loading={false}
      title={`${selectedSeason.name} · Organizers`}
      eyebrow="Historical season snapshot"
    />
  </section>;
}
