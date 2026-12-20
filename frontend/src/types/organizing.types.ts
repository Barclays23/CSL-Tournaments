import type { Asset } from "@/types/api.types";

export type OrganizingRecordStatus = "active" | "inactive";

export interface OrganizingQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: OrganizingRecordStatus | "";
}

export interface AdminOrganizingClub {
  _id: string;
  name: string;
  logo: Asset | null;
  description: string | null;
  website: string | null;
  email: string | null;
  mobile: string | null;
  address: string | null;
  displayOrder: number;
  status: OrganizingRecordStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizingClubWrite {
  name: string;
  logo?: Asset | null;
  description?: string | null;
  website?: string | null;
  email?: string | null;
  mobile?: string | null;
  address?: string | null;
  displayOrder: number;
  status: OrganizingRecordStatus;
  notes?: string | null;
}

export interface CommitteeUser {
  _id: string;
  name: string;
  email: string;
  mobile: string | null;
  profilePic: Asset | null;
}

export interface AdminOrganizingCommittee {
  _id: string;
  userRef: string;
  user: CommitteeUser;
  designation: string;
  displayOrder: number;
  status: OrganizingRecordStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizingCommitteeWrite {
  userRef: string;
  designation: string;
  displayOrder: number;
  status: OrganizingRecordStatus;
  notes?: string | null;
}
