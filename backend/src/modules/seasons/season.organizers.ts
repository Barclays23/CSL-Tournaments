import type { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import type { OrganizingClubEntity } from "../organizingClubs/organizingClub.types.js";
import type { OrganizingCommitteeFields } from "../organizingCommittee/organizingCommittee.types.js";
import type { SeasonOrganizingClub, SeasonOrganizingCommitteeMember } from "./season.types.js";

type OrganizingClubSource = Pick<OrganizingClubEntity, "_id" | "name" | "logo" | "displayOrder" | "status">;
type OrganizingCommitteeSource = Pick<OrganizingCommitteeFields, "userRef" | "designation" | "displayOrder" | "status"> & { _id: Types.ObjectId };

export interface SeasonOrganizerSnapshots {
  organizingClubs: SeasonOrganizingClub[];
  organizingCommittee: SeasonOrganizingCommitteeMember[];
}

function assertUnique(values: string[], label: string): void {
  if (new Set(values).size !== values.length) {
    throw new AppError(`Duplicate ${label} references are not allowed in a season`, 409, "DUPLICATE_SEASON_ORGANIZER_REFERENCE");
  }
}

export function buildSeasonOrganizerSnapshots(
  clubs: OrganizingClubSource[],
  committeeMembers: OrganizingCommitteeSource[],
): SeasonOrganizerSnapshots {
  const activeClubs = clubs
    .filter((club) => club.status === "active")
    .sort((left, right) =>
      left.displayOrder - right.displayOrder
      || left.name.localeCompare(right.name)
      || String(left._id).localeCompare(String(right._id)),
    );
  const activeCommittee = committeeMembers
    .filter((member) => member.status === "active")
    .sort((left, right) =>
      left.displayOrder - right.displayOrder
      || left.designation.localeCompare(right.designation)
      || String(left._id).localeCompare(String(right._id)),
    );

  assertUnique(activeClubs.map((club) => String(club._id)), "organizing club");
  assertUnique(activeCommittee.map((member) => String(member._id)), "committee member");
  assertUnique(activeCommittee.map((member) => String(member.userRef)), "committee User");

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
