import type { ControllerMethod } from "../../shared/types/common.types.js";
import type {
  CreateOrganizingCommitteeDto,
  UpdateOrganizingCommitteeDto,
  OrganizingCommitteeQueryDto,
  AdminOrganizingCommitteeDTO,
} from "./organizingCommittee.dto.js";
import type {
  OrganizingCommitteeEntity,
  OrganizingCommitteeListFilter,
  CommitteeUserEntity,
  OrganizingCommitteeFields,
} from "./organizingCommittee.types.js";

export type OrganizingCommitteeInput = Omit<OrganizingCommitteeFields, "userRef"> & { userRef: import("mongoose").Types.ObjectId };

export interface IOrganizingCommitteeRepository {
  findMany(filter: OrganizingCommitteeListFilter, page: number, limit: number): Promise<{ items: OrganizingCommitteeEntity[]; total: number }>;
  findById(id: string): Promise<OrganizingCommitteeEntity | null>;
  findByUserRef(userRef: string, exceptId?: string): Promise<boolean>;
  findUserById(userRef: string): Promise<CommitteeUserEntity | null>;
  create(data: OrganizingCommitteeInput): Promise<OrganizingCommitteeEntity>;
  update(id: string, data: Partial<OrganizingCommitteeInput>): Promise<OrganizingCommitteeEntity | null>;
  isReferenced(id: string): Promise<boolean>;
  delete(id: string): Promise<boolean>;
}

export interface IOrganizingCommitteeService {
  list(query: OrganizingCommitteeQueryDto): Promise<{ items: AdminOrganizingCommitteeDTO[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>;
  get(id: string): Promise<AdminOrganizingCommitteeDTO>;
  create(input: CreateOrganizingCommitteeDto): Promise<AdminOrganizingCommitteeDTO>;
  update(id: string, input: UpdateOrganizingCommitteeDto): Promise<AdminOrganizingCommitteeDTO>;
  delete(id: string): Promise<void>;
}

export interface IOrganizingCommitteeController {
  list: ControllerMethod;
  get: ControllerMethod;
  create: ControllerMethod;
  update: ControllerMethod;
  delete: ControllerMethod;
}
