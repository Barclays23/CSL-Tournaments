import type { Types } from "mongoose";
import type { Asset } from "../../shared/types/common.types.js";

export type OrganizingCommitteeStatus = "active" | "inactive";

export interface OrganizingCommitteeFields {
  userRef: Types.ObjectId;
  designation: string;
  displayOrder: number;
  status: OrganizingCommitteeStatus;
  notes: string | null;
}

export interface CommitteeUserEntity {
  _id: Types.ObjectId;
  name: string;
  email: string;
  mobile: string | null;
  profilePic: Asset | null;
  status: "active" | "blocked";
}

export interface OrganizingCommitteeEntity extends OrganizingCommitteeFields {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
  user: CommitteeUserEntity;
}

export interface OrganizingCommitteeListFilter {
  status?: OrganizingCommitteeStatus;
  search?: string;
}
