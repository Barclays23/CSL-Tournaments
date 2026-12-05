import { HomeSectionHeader } from "@/components/home/sections/HomeSectionHeader";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import type { SponsorResponse } from "@/types/sponsor.types";

export function SponsorsSection({ sponsors, loading }: { sponsors: SponsorResponse[]; loading: boolean }) {
  const activeSponsors = sponsors.filter(sponsor => sponsor.status === "active");
  return <section id="active-sponsors" className="mt-10">
    <HomeSectionHeader title="Active Sponsors" eyebrow="With thanks to our partners" />
    {loading ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-36" />)}</div> : activeSponsors.length ? (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {activeSponsors.map(sponsor => <GlassCard key={sponsor._id} className="flex h-full flex-col items-center p-5 text-center">
          {sponsor.logo ? <img src={sponsor.logo.url} alt={sponsor.name} loading="lazy" className="h-16 w-16 rounded-2xl object-contain" /> : null}
          <h3 className="mt-3 font-display text-2xl text-fg">{sponsor.name}</h3>
          {sponsor.tier ? <p className="mt-1 text-xs text-muted">{sponsor.tier}</p> : null}
        </GlassCard>)}
      </div>
    ) : <p className="text-sm text-muted">Sponsor information will appear here.</p>}
  </section>;
}
