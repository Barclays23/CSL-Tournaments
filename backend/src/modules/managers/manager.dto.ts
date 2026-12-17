import type { Asset } from "../../shared/types/common.types.js";
import type { ManagerStatus } from "./manager.types.js";
import type { ManagementRoleValue } from "./manager.roles.js";

export interface CreateManagerDto {
  name: string;
  mobile: string;
  email?: string | null;
  dateOfBirth?: Date | null;
  role: ManagementRoleValue;
  profilePic?: Asset | null;
  defaultTeamRef?: string | null;
  status?: ManagerStatus;
}
export type UpdateManagerDto = Partial<CreateManagerDto>;
export interface ManagerQueryDto {
  page: number;
  limit: number;
  search?: string;
  status?: ManagerStatus;
  defaultTeamRef?: string;
  role?: string;
}

export type ManagerCreateInput = CreateManagerDto;
export type ManagerUpdateInput = UpdateManagerDto;
export type ManagerQueryInput = ManagerQueryDto;
export type ManagerCreateDTO = CreateManagerDto;
export type ManagerUpdateDTO = UpdateManagerDto;
export type ManagerQueryDTO = ManagerQueryDto;

export interface PublicManagerDTO {
  _id: string;
  name: string;
  role: string | null;
  profilePic: Asset | null;
  status: ManagerStatus;
  defaultTeamRef: string | null;
  defaultTeam: { _id: string; name: string; shortName: string | null; logo: Asset | null } | null;
}
export interface AdminManagerDTO extends PublicManagerDTO {
  mobile: string;
  email: string | null;
  dateOfBirth: string | null;
}
export type ManagerResponseDTO = PublicManagerDTO | AdminManagerDTO;
