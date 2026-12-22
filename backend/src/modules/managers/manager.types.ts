import type { Types } from "mongoose";
import type { Asset } from "../../shared/types/common.types.js";

export type ManagerStatus = "active" | "inactive";
export interface ManagerTeamSummary {
  _id: Types.ObjectId;
  name: string;
  shortName?: string | null;
  logo: Asset | null;
}

export interface ManagerFields {
  name: string;
  mobile: string;
  email: string | null;
  dateOfBirth: Date | null;
  role: string | null;
  profilePic: Asset | null;
  defaultTeamRef: Types.ObjectId | null;
  status: ManagerStatus;
}

export interface ManagerEntity extends Omit<ManagerFields, "defaultTeamRef"> {
  defaultTeamRef: Types.ObjectId | ManagerTeamSummary | null;
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface ManagerListFilter {
  $or?: Array<{
    name?: { $regex: string; $options: "i" };
    mobile?: { $regex: string; $options?: "i" };
  }>;
  defaultTeamRef?: Types.ObjectId | null;
  role?: string | null;
  status?: ManagerStatus;
}

export type { IManagerRepository, IManagerService, IManagerController } from "./manager.interfaces.js";
export type { PublicManagerDTO, AdminManagerDTO, ManagerResponseDTO } from "./manager.dto.js";
export type { ManagerCreateDTO, ManagerUpdateDTO, ManagerQueryDTO } from "./manager.dto.js";
