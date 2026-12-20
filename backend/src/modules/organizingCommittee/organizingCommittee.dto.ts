import type { Asset } from "../../shared/types/common.types.js";
import type { OrganizingCommitteeStatus } from "./organizingCommittee.types.js";

export interface CreateOrganizingCommitteeDto {
  userRef: string;
  designation?: string;
  displayOrder?: number;
  status?: OrganizingCommitteeStatus;
  notes?: string | null;
}

export type UpdateOrganizingCommitteeDto = Partial<CreateOrganizingCommitteeDto>;

export interface OrganizingCommitteeQueryDto {
  page: number;
  limit: number;
  search?: string;
  status?: OrganizingCommitteeStatus;
}

export interface CommitteeUserDTO {
  _id: string;
  name: string;
  email: string;
  mobile: string | null;
  profilePic: Asset | null;
}

export interface AdminOrganizingCommitteeDTO {
  _id: string;
  userRef: string;
  user: CommitteeUserDTO;
  designation: string;
  displayOrder: number;
  status: OrganizingCommitteeStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}
