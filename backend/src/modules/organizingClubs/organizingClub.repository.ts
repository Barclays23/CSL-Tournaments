import { Types, type QueryFilter } from "mongoose";
import { SeasonModel } from "../seasons/season.model.js";
import { OrganizingClubModel } from "./organizingClub.model.js";
import type { IOrganizingClubRepository, OrganizingClubInput } from "./organizingClub.interfaces.js";
import type { OrganizingClubEntity, OrganizingClubFields, OrganizingClubListFilter } from "./organizingClub.types.js";

export class OrganizingClubRepository implements IOrganizingClubRepository {
  async findMany(filter: OrganizingClubListFilter, page: number, limit: number): Promise<{ items: OrganizingClubEntity[]; total: number }> {
    const mongoFilter = filter as QueryFilter<OrganizingClubFields>;
    const [items, total] = await Promise.all([
      OrganizingClubModel.find(mongoFilter).sort({ displayOrder: 1, name: 1, _id: 1 })
        .skip((page - 1) * limit).limit(limit).lean<OrganizingClubEntity[]>().exec(),
      OrganizingClubModel.countDocuments(mongoFilter).exec(),
    ]);
    return { items, total };
  }

  findById(id: string): Promise<OrganizingClubEntity | null> {
    return OrganizingClubModel.findById(id).lean<OrganizingClubEntity>().exec();
  }

  async create(data: OrganizingClubInput): Promise<OrganizingClubEntity> {
    const created = await OrganizingClubModel.create(data);
    const saved = await this.findById(String(created._id));
    if (!saved) throw new Error("Created organizing club could not be retrieved");
    return saved;
  }

  update(id: string, data: Partial<OrganizingClubInput>): Promise<OrganizingClubEntity | null> {
    return OrganizingClubModel.findByIdAndUpdate(id, { $set: data }, { returnDocument: "after", runValidators: true })
      .lean<OrganizingClubEntity>().exec();
  }

  async isReferenced(id: string): Promise<boolean> {
    const reference = new Types.ObjectId(id);
    const count = await SeasonModel.collection.countDocuments({
      $or: [
        { organizingClubRef: { $in: [reference, id] } },
        { organizingClubRefs: { $in: [reference, id] } },
      ],
    });
    return count > 0;
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await OrganizingClubModel.findByIdAndDelete(id).select("_id").lean().exec();
    return deleted !== null;
  }
}
