import { HomeSectionHeader } from "@/components/home/sections/HomeSectionHeader";
import { Avatar } from "@/components/ui/Avatar";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Season } from "@/types/season.types";

type OrganizingClubItem = NonNullable<Season["organizingClubs"]>[number];
type CommitteeMemberItem = NonNullable<Season["organizingCommittee"]>[number];

export interface OrganizersSectionProps {
  season: Season | null;
  loading: boolean;
  title?: string;
  eyebrow?: string;
}

interface SelectableOrderedItem {
  isSelected?: boolean;
  displayOrder: number;
}

function getSelectedSorted<T extends SelectableOrderedItem>(
  items: readonly T[] | undefined,
): T[] {
  return (items ?? [])
    .filter((item) => item.isSelected !== false)
    .sort((left, right) => left.displayOrder - right.displayOrder);
}

function getClubsGridClass(count: number): string {
  if (count === 1) {
    return "grid grid-cols-1";
  }
  if (count === 2) {
    return "grid grid-cols-1 gap-5 md:grid-cols-2";
  }
  return "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3";
}

function SubSectionLabel({ label }: { label: string }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <h3 className="font-sans text-xs font-bold uppercase tracking-[0.16em] text-muted">
        {label}
      </h3>
      <div className="h-px flex-1 bg-line" aria-hidden="true" />
    </div>
  );
}

function OrganizersSkeleton() {
  return (
    <div className="space-y-10">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Skeleton className="h-44 rounded-3xl" />
        <Skeleton className="h-44 rounded-3xl" />
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-48 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

function ClubSpotlightCard({
  club,
  isSingle,
}: {
  club: OrganizingClubItem;
  isSingle: boolean;
}) {
  const clubName = club.clubNameSnapshot?.trim() || "Organizing Club";

  return (
    <article
      className={`group relative overflow-hidden rounded-3xl border border-accent/35 bg-gradient-to-br from-primary/25 via-glass-strong to-bg-secondary p-6 shadow-glass backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-accent/70 sm:p-8 ${
        isSingle
          ? "flex flex-col items-center gap-6 text-center sm:flex-row sm:justify-center sm:gap-8 sm:text-left"
          : "flex flex-col items-center gap-5 text-center"
      }`}
    >
      {/* Subtle pitch stripe & radial spotlight layers */}
      <div
        aria-hidden="true"
        className="pitch-stripes pointer-events-none absolute inset-0 opacity-[0.07]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 left-1/2 h-40 w-72 -translate-x-1/2 rounded-full bg-accent/20 blur-3xl transition-opacity duration-300 group-hover:bg-accent/30"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-accent to-transparent opacity-80"
      />

      {/* Large Crest Pedestal */}
      <div className="relative shrink-0 rounded-2xl bg-surface/95 p-2.5 shadow-lg ring-2 ring-accent/40 transition-transform duration-300 group-hover:scale-105 group-hover:ring-accent">
        <Avatar
          name={clubName}
          asset={club.clubLogoSnapshot}
          className="h-24 w-24 rounded-xl sm:h-28 sm:w-28"
        />
      </div>

      {/* Club Title & Highlight Tag */}
      <div className="relative min-w-0 max-w-full">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-accent">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
          Official Organizing Club
        </span>
        <h4 className="mt-3 break-words font-display text-2xl leading-tight text-fg sm:text-3xl">
          {clubName}
        </h4>
      </div>
    </article>
  );
}

function CommitteePortraitCard({ member }: { member: CommitteeMemberItem }) {
  const memberName = member.user?.name?.trim() || "Committee Member";
  const designation = member.designation?.trim() || "Committee";

  return (
    <article className="group relative flex min-w-0 flex-col items-center overflow-hidden rounded-2xl border border-line bg-glass px-4 py-6 text-center backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:border-gold/45 hover:bg-glass-strong hover:shadow-glass">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-gold/10 to-transparent opacity-60 transition-opacity duration-300 group-hover:opacity-100"
      />

      <div className="relative mb-3.5 rounded-full p-1 ring-1 ring-line transition-all duration-300 group-hover:scale-105 group-hover:ring-gold/60">
        <Avatar
          name={memberName}
          asset={member.user?.profilePic ?? null}
          className="h-20 w-20 rounded-full"
        />
      </div>

      <h4 className="relative w-full truncate font-display text-base leading-snug text-fg">
        {memberName}
      </h4>
      <p className="relative mt-1 w-full truncate text-xs font-semibold uppercase tracking-wider text-gold">
        {designation}
      </p>
    </article>
  );
}

export function OrganizersSection({
  season,
  loading,
  title = "Tournament Organizers",
  eyebrow = "The people behind CSL",
}: OrganizersSectionProps) {
  const clubs = getSelectedSorted(season?.organizingClubs);
  const committee = getSelectedSorted(season?.organizingCommittee);
  const hasOrganizers = clubs.length > 0 || committee.length > 0;

  return (
    <section className="mt-12">
      <HomeSectionHeader title={title} eyebrow={eyebrow} />

      {loading ? (
        <OrganizersSkeleton />
      ) : hasOrganizers ? (
        <div className="space-y-10">
          {clubs.length > 0 ? (
            <div>
              <SubSectionLabel label="Organizing Clubs" />
              <div className={getClubsGridClass(clubs.length)}>
                {clubs.map((club) => (
                  <ClubSpotlightCard
                    key={club.organizingClubRef}
                    club={club}
                    isSingle={clubs.length === 1}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {committee.length > 0 ? (
            <div>
              <SubSectionLabel label="Organizing Committee" />
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {committee.map((member) => (
                  <CommitteePortraitCard
                    key={member.committeeMemberRef}
                    member={member}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted">
          {season
            ? "No organizers are selected for this season."
            : "Organizer details will appear when a season is available."}
        </p>
      )}
    </section>
  );
}