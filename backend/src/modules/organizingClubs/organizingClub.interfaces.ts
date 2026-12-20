import type { ControllerMethod } from "../../shared/types/common.types.js";
import type {
  CreateOrganizingClubDto,
  UpdateOrganizingClubDto,
  OrganizingClubQueryDto,
  AdminOrganizingClubDTO,
  OrganizingClubListFilter,
} from "./organizingClub.dto.js";
import type { OrganizingClubEntity } from "./organizingClub.types.js";

export type OrganizingClubInput = Omit<OrganizingClubEntity, "_id" | "createdAt" | "updatedAt">;

export interface IOrganizingClubRepository {
  findMany(filter: OrganizingClubListFilter, page: number, limit: number): Promise<{ items: OrganizingClubEntity[]; total: number }>;
  findById(id: string): Promise<OrganizingClubEntity | null>;
  create(data: OrganizingClubInput): Promise<OrganizingClubEntity>;
  update(id: string, data: Partial<OrganizingClubInput>): Promise<OrganizingClubEntity | null>;
  isReferenced(id: string): Promise<boolean>;
  delete(id: string): Promise<boolean>;
}

export interface IOrganizingClubService {
  list(query: OrganizingClubQueryDto): Promise<{ items: AdminOrganizingClubDTO[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>;
  get(id: string): Promise<AdminOrganizingClubDTO>;
  create(input: CreateOrganizingClubDto): Promise<AdminOrganizingClubDTO>;
  update(id: string, input: UpdateOrganizingClubDto): Promise<AdminOrganizingClubDTO>;
  delete(id: string): Promise<void>;
}

export interface IOrganizingClubController {
  list: ControllerMethod;
  get: ControllerMethod;
  create: ControllerMethod;
  update: ControllerMethod;
  delete: ControllerMethod;
}
