import type { Types } from "mongoose";
import type { Asset } from "../../shared/types/common.types.js";
import type { OrganizingClubListFilter } from "./organizingClub.dto.js";

export type OrganizingClubStatus = "active" | "inactive";

export interface OrganizingClubFields {
  name: string;
  logo: Asset | null;
  description: string | null;
  website: string | null;
  email: string | null;
  mobile: string | null;
  address: string | null;
  displayOrder: number;
  status: OrganizingClubStatus;
  notes: string | null;
}

export interface OrganizingClubEntity extends OrganizingClubFields {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type { OrganizingClubListFilter };
