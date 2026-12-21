import { HomeSectionHeader } from "@/components/home/sections/HomeSectionHeader";
import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Organizer } from "@/types/organizer.types";

export function OrganizersSection({ organizers, loading }: { organizers: Organizer[]; loading: boolean }) {
  const activeOrganizers = organizers.filter(person => !("status" in person) || person.status === "active");
  return <section className="mt-10">
    <HomeSectionHeader title="Tournament Organizers" eyebrow="The people behind CSL" />
    {loading ? <Skeleton className="h-24" /> : activeOrganizers.length ? (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {activeOrganizers.map(person => <GlassCard key={person._id} className="flex items-center gap-3 p-4">
          <Avatar name={person.name} asset={person.profilePic} className="h-12 w-12" />
          <div className="min-w-0"><p className="truncate font-semibold text-fg">{person.name}</p><p className="text-sm text-muted">{person.title}</p></div>
        </GlassCard>)}
      </div>
    ) : <p className="text-sm text-muted">Organizer details will appear here.</p>}
  </section>;
}
