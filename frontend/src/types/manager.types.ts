import type { Asset } from "@/types/api.types";

export type PersonStatus = "active" | "inactive";

export interface ManagerDefaultTeam {
  _id: string;
  name: string;
  shortName: string | null;
  logo: Asset | null;
}

/** Public Management Personnel profile. Seasonal assignments are returned by SeasonTeam. */
export interface PublicManager {
  _id: string;
  name: string;
  role: string | null;
  profilePic: Asset | null;
  status: PersonStatus;
  defaultTeamRef: string | null;
  defaultTeam: ManagerDefaultTeam | null;
}

export interface AdminManager extends PublicManager {
  mobile: string;
  email: string | null;
  dateOfBirth: string | null;
}

export interface ManagerQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: PersonStatus | "";
  defaultTeamRef?: string;
  role?: string;
}

export interface ManagerWrite {
  defaultTeamRef?: string | null;
  name: string;
  mobile: string;
  email?: string | null;
  dateOfBirth?: string | null;
  role?: string | null;
  profilePic?: Asset | null;
  status: PersonStatus;
}

export type ManagerResponse = PublicManager | AdminManager;

export interface ManagerRoleGroup {
  category: string;
  roles: string[];
}

export type ManagerPatch = Partial<ManagerWrite>;
