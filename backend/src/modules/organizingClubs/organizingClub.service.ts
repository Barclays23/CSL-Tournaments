import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import type { IOrganizingClubRepository, IOrganizingClubService, OrganizingClubInput } from "./organizingClub.interfaces.js";
import type {
  CreateOrganizingClubDto,
  UpdateOrganizingClubDto,
  OrganizingClubQueryDto,
  AdminOrganizingClubDTO,
  OrganizingClubListFilter,
} from "./organizingClub.dto.js";
import type { OrganizingClubEntity } from "./organizingClub.types.js";

export class OrganizingClubService implements IOrganizingClubService {
  constructor(private readonly repository: IOrganizingClubRepository) {}

  async list(query: OrganizingClubQueryDto) {
    const filter: OrganizingClubListFilter = {};
    if (query.status) filter.status = query.status;
    if (query.search) {
      const regexMetaCharacters = ".*+?^${}()|[]" + String.fromCharCode(92);
      const escaped = query.search.split("").map((character) => regexMetaCharacters.includes(character) ? String.fromCharCode(92) + character : character).join("");
      filter.$or = [
        { name: { $regex: escaped, $options: "i" } },
        { description: { $regex: escaped, $options: "i" } },
        { address: { $regex: escaped, $options: "i" } },
      ];
    }
    const result = await this.repository.findMany(filter, query.page, query.limit);
    return {
      items: result.items.map((item) => this.toDto(item)),
      pagination: { page: query.page, limit: query.limit, total: result.total, totalPages: Math.ceil(result.total / query.limit) },
    };
  }

  async get(id: string): Promise<AdminOrganizingClubDTO> {
    this.ensureId(id);
    const item = await this.repository.findById(id);
    if (!item) throw new AppError("Organizing club not found", 404, "ORGANIZING_CLUB_NOT_FOUND");
    return this.toDto(item);
  }

  async create(input: CreateOrganizingClubDto): Promise<AdminOrganizingClubDTO> {
    const data: OrganizingClubInput = {
      name: input.name.trim(),
      logo: input.logo ?? null,
      description: input.description?.trim() || null,
      website: input.website?.trim() || null,
      email: input.email?.trim().toLowerCase() || null,
      mobile: input.mobile?.trim() || null,
      address: input.address?.trim() || null,
      displayOrder: input.displayOrder ?? 0,
      status: input.status ?? "active",
      notes: input.notes?.trim() || null,
    };
    return this.toDto(await this.repository.create(data));
  }

  async update(id: string, input: UpdateOrganizingClubDto): Promise<AdminOrganizingClubDTO> {
    this.ensureId(id);
    const current = await this.repository.findById(id);
    if (!current) throw new AppError("Organizing club not found", 404, "ORGANIZING_CLUB_NOT_FOUND");
    const update: Partial<OrganizingClubInput> = {};
    if (input.name !== undefined) update.name = input.name.trim();
    if (input.logo !== undefined) update.logo = input.logo;
    if (input.description !== undefined) update.description = input.description?.trim() || null;
    if (input.website !== undefined) update.website = input.website?.trim() || null;
    if (input.email !== undefined) update.email = input.email?.trim().toLowerCase() || null;
    if (input.mobile !== undefined) update.mobile = input.mobile?.trim() || null;
    if (input.address !== undefined) update.address = input.address?.trim() || null;
    if (input.displayOrder !== undefined) update.displayOrder = input.displayOrder;
    if (input.status !== undefined) update.status = input.status;
    if (input.notes !== undefined) update.notes = input.notes?.trim() || null;
    const saved = await this.repository.update(id, update);
    if (!saved) throw new AppError("Organizing club not found", 404, "ORGANIZING_CLUB_NOT_FOUND");
    return this.toDto(saved);
  }

  async delete(id: string): Promise<void> {
    this.ensureId(id);
    const current = await this.repository.findById(id);
    if (!current) throw new AppError("Organizing club not found", 404, "ORGANIZING_CLUB_NOT_FOUND");
    if (current.status !== "inactive") {
      throw new AppError("Deactivate this organizing club before deleting it", 409, "DEACTIVATE_BEFORE_DELETE");
    }
    if (await this.repository.isReferenced(id)) {
      throw new AppError("This organizing club is already referenced and cannot be deleted. Keep it inactive instead.", 409, "MASTER_RECORD_IN_USE");
    }
    if (!(await this.repository.delete(id))) throw new AppError("Organizing club not found", 404, "ORGANIZING_CLUB_NOT_FOUND");
  }

  private toDto(item: OrganizingClubEntity): AdminOrganizingClubDTO {
    return {
      _id: String(item._id), name: item.name, logo: item.logo ?? null,
      description: item.description ?? null, website: item.website ?? null,
      email: item.email ?? null, mobile: item.mobile ?? null, address: item.address ?? null,
      displayOrder: item.displayOrder, status: item.status, notes: item.notes ?? null,
      createdAt: item.createdAt.toISOString(), updatedAt: item.updatedAt.toISOString(),
    };
  }

  private ensureId(id: string): void {
    if (!Types.ObjectId.isValid(id)) throw new AppError("Invalid organizing club ID", 400, "INVALID_ID");
  }
}
