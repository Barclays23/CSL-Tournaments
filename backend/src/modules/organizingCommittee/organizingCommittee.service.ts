import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import type { IOrganizingCommitteeRepository, IOrganizingCommitteeService, OrganizingCommitteeInput } from "./organizingCommittee.interfaces.js";
import type {
  CreateOrganizingCommitteeDto,
  UpdateOrganizingCommitteeDto,
  OrganizingCommitteeQueryDto,
  AdminOrganizingCommitteeDTO,
} from "./organizingCommittee.dto.js";
import type { OrganizingCommitteeEntity, OrganizingCommitteeListFilter } from "./organizingCommittee.types.js";

export class OrganizingCommitteeService implements IOrganizingCommitteeService {
  constructor(private readonly repository: IOrganizingCommitteeRepository) {}

  async list(query: OrganizingCommitteeQueryDto) {
    const filter: OrganizingCommitteeListFilter = {};
    if (query.status) filter.status = query.status;
    if (query.search) {
      const regexMetaCharacters = ".*+?^${}()|[]" + String.fromCharCode(92);
      filter.search = query.search.split("").map((character) => regexMetaCharacters.includes(character) ? String.fromCharCode(92) + character : character).join("");
    }
    const result = await this.repository.findMany(filter, query.page, query.limit);
    return {
      items: result.items.map((item) => this.toDto(item)),
      pagination: { page: query.page, limit: query.limit, total: result.total, totalPages: Math.ceil(result.total / query.limit) },
    };
  }

  async get(id: string): Promise<AdminOrganizingCommitteeDTO> {
    this.ensureId(id);
    const item = await this.repository.findById(id);
    if (!item) throw new AppError("Organizing committee record not found", 404, "ORGANIZING_COMMITTEE_NOT_FOUND");
    return this.toDto(item);
  }

  async create(input: CreateOrganizingCommitteeDto): Promise<AdminOrganizingCommitteeDTO> {
    this.ensureId(input.userRef);
    await this.assertUserExists(input.userRef, true);
    if (await this.repository.findByUserRef(input.userRef)) {
      throw new AppError("This user is already an organizing committee member", 409, "USER_ALREADY_ON_COMMITTEE");
    }
    const data: OrganizingCommitteeInput = {
      userRef: new Types.ObjectId(input.userRef),
      designation: input.designation?.trim() || "Committee Member",
      displayOrder: input.displayOrder ?? 0,
      status: input.status ?? "active",
      notes: input.notes?.trim() || null,
    };
    try {
      return this.toDto(await this.repository.create(data));
    } catch (error) {
      this.rethrowDuplicateUser(error);
    }
  }

  async update(id: string, input: UpdateOrganizingCommitteeDto): Promise<AdminOrganizingCommitteeDTO> {
    this.ensureId(id);
    const current = await this.repository.findById(id);
    if (!current) throw new AppError("Organizing committee record not found", 404, "ORGANIZING_COMMITTEE_NOT_FOUND");
    const update: Partial<OrganizingCommitteeInput> = {};
    if (input.userRef !== undefined && input.userRef !== String(current.userRef)) {
      this.ensureId(input.userRef);
      await this.assertUserExists(input.userRef, true);
      if (await this.repository.findByUserRef(input.userRef, id)) {
        throw new AppError("This user is already an organizing committee member", 409, "USER_ALREADY_ON_COMMITTEE");
      }
      update.userRef = new Types.ObjectId(input.userRef);
    }
    if (input.designation !== undefined) update.designation = input.designation.trim();
    if (input.displayOrder !== undefined) update.displayOrder = input.displayOrder;
    if (input.status !== undefined) update.status = input.status;
    if (input.notes !== undefined) update.notes = input.notes?.trim() || null;
    try {
      const saved = await this.repository.update(id, update);
      if (!saved) throw new AppError("Organizing committee record not found", 404, "ORGANIZING_COMMITTEE_NOT_FOUND");
      return this.toDto(saved);
    } catch (error) {
      this.rethrowDuplicateUser(error);
    }
  }

  async delete(id: string): Promise<void> {
    this.ensureId(id);
    const current = await this.repository.findById(id);
    if (!current) throw new AppError("Organizing committee record not found", 404, "ORGANIZING_COMMITTEE_NOT_FOUND");
    if (current.status !== "inactive") {
      throw new AppError("Deactivate this committee record before deleting it", 409, "DEACTIVATE_BEFORE_DELETE");
    }
    if (await this.repository.isReferenced(id)) {
      throw new AppError("This committee record is already referenced and cannot be deleted. Keep it inactive instead.", 409, "MASTER_RECORD_IN_USE");
    }
    if (!(await this.repository.delete(id))) throw new AppError("Organizing committee record not found", 404, "ORGANIZING_COMMITTEE_NOT_FOUND");
  }

  private async assertUserExists(userRef: string, requireActive = false): Promise<void> {
    const user = await this.repository.findUserById(userRef);
    if (!user) throw new AppError("The selected user does not exist", 404, "USER_NOT_FOUND");
    if (requireActive && user.status !== "active") {
      throw new AppError("Blocked Users cannot be assigned to the organizing committee", 409, "USER_BLOCKED");
    }
  }

  private toDto(item: OrganizingCommitteeEntity): AdminOrganizingCommitteeDTO {
    return {
      _id: String(item._id),
      userRef: String(item.userRef),
      user: {
        _id: String(item.user._id),
        name: item.user.name,
        email: item.user.email,
        mobile: item.user.mobile ?? null,
        profilePic: item.user.profilePic ?? null,
      },
      designation: item.designation,
      displayOrder: item.displayOrder,
      status: item.status,
      notes: item.notes ?? null,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }

  private ensureId(id: string): void {
    if (!Types.ObjectId.isValid(id)) throw new AppError("Invalid organizing committee or user ID", 400, "INVALID_ID");
  }

  private rethrowDuplicateUser(error: unknown): never {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: number }).code === 11000) {
      throw new AppError("This user is already an organizing committee member", 409, "USER_ALREADY_ON_COMMITTEE");
    }
    throw error;
  }
}
