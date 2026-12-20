import type { Asset } from "../../shared/types/common.types.js";
import type { OrganizingClubStatus } from "./organizingClub.types.js";

export interface CreateOrganizingClubDto {
  name: string;
  logo?: Asset | null;
  description?: string | null;
  website?: string | null;
  email?: string | null;
  mobile?: string | null;
  address?: string | null;
  displayOrder?: number;
  status?: OrganizingClubStatus;
  notes?: string | null;
}

export type UpdateOrganizingClubDto = Partial<CreateOrganizingClubDto>;

export interface OrganizingClubQueryDto {
  page: number;
  limit: number;
  search?: string;
  status?: OrganizingClubStatus;
}

export interface OrganizingClubListFilter {
  status?: OrganizingClubStatus;
  $or?: Array<{
    name?: { $regex: string; $options: "i" };
    description?: { $regex: string; $options: "i" };
    address?: { $regex: string; $options: "i" };
  }>;
}

export interface AdminOrganizingClubDTO extends OrganizingClubFieldsDto {
  _id: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizingClubFieldsDto {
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
