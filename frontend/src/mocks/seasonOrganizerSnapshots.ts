import type { SeasonOrganizingClub, SeasonOrganizingCommitteeMember } from "@/types/season.types";
import type { MockOrganizingClub, MockOrganizingCommittee } from "@/mocks/seasonSeed";

export function buildMockSeasonOrganizerSnapshots(
  clubs: MockOrganizingClub[],
  committeeMembers: MockOrganizingCommittee[],
): {
  organizingClubs: SeasonOrganizingClub[];
  organizingCommittee: SeasonOrganizingCommitteeMember[];
} {
  const activeClubs = clubs
    .filter((club) => club.status === "active")
    .sort((left, right) => left.displayOrder - right.displayOrder || left.name.localeCompare(right.name) || left._id.localeCompare(right._id));
  const activeCommittee = committeeMembers
    .filter((member) => member.status === "active")
    .sort((left, right) => left.displayOrder - right.displayOrder || left.designation.localeCompare(right.designation) || left._id.localeCompare(right._id));

  const clubRefs = activeClubs.map((club) => club._id);
  const committeeRefs = activeCommittee.map((member) => member._id);
  const userRefs = activeCommittee.map((member) => member.userRef);
  if (new Set(clubRefs).size !== clubRefs.length || new Set(committeeRefs).size !== committeeRefs.length || new Set(userRefs).size !== userRefs.length) {
    throw new Error("Duplicate organizing club, committee member or User references are not allowed in a season");
  }

  return {
    organizingClubs: activeClubs.map((club) => ({
      organizingClubRef: club._id,
      clubNameSnapshot: club.name,
      clubLogoSnapshot: club.logo ? { url: club.logo.url, publicId: club.logo.publicId } : null,
      isSelected: true,
      displayOrder: club.displayOrder,
    })),
    organizingCommittee: activeCommittee.map((member) => ({
      committeeMemberRef: member._id,
      userRef: member.userRef,
      designation: member.designation,
      isSelected: true,
      displayOrder: member.displayOrder,
    })),
  };
}
