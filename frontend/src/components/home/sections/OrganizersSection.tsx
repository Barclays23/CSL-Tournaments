import { HomeSectionHeader } from "@/components/home/sections/HomeSectionHeader";
import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Season } from "@/types/season.types";

export function OrganizersSection({
  season,
  loading,
  title = "Tournament Organizers",
  eyebrow = "The people behind CSL",
}: {
  season: Season | null;
  loading: boolean;
  title?: string;
  eyebrow?: string;
}) {
  // Treat legacy snapshots without an explicit selection flag as selected.
  const clubs = (season?.organizingClubs ?? [])
    .filter((club) => club.isSelected !== false)
    .sort((left, right) => left.displayOrder - right.displayOrder);
  const committee = (season?.organizingCommittee ?? [])
    .filter((member) => member.isSelected !== false)
    .sort((left, right) => left.displayOrder - right.displayOrder);

  return (
    <section className="mt-10">
      <HomeSectionHeader title={title} eyebrow={eyebrow} />
      {loading ? <Skeleton className="h-28" /> : clubs.length || committee.length ? (
        <div className="space-y-5">
          {clubs.length ? (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Organizing Clubs</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {clubs.map((club) => (
                  <GlassCard key={club.organizingClubRef} className="flex min-w-0 items-center gap-3 p-4">
                    <Avatar name={club.clubNameSnapshot} asset={club.clubLogoSnapshot} className="h-12 w-12 shrink-0 rounded-lg" />
                    <p className="min-w-0 truncate font-semibold text-fg">{club.clubNameSnapshot}</p>
                  </GlassCard>
                ))}
              </div>
            </div>
          ) : null}

          {committee.length ? (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Organizing Committee</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {committee.map((member) => (
                  <GlassCard key={member.committeeMemberRef} className="flex min-w-0 items-center gap-3 p-4">
                    <Avatar name={member.user?.name ?? "Committee Member"} asset={member.user?.profilePic ?? null} className="h-12 w-12 shrink-0" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-fg">{member.user?.name ?? "Committee Member"}</p>
                      <p className="truncate text-sm text-muted">{member.designation}</p>
                    </div>
                  </GlassCard>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted">
          {season ? "No organizers are selected for this season." : "Organizer details will appear when a season is available."}
        </p>
      )}
    </section>
  );
}
