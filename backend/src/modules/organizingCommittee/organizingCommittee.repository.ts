import { Types } from "mongoose";
import { SeasonModel } from "../seasons/season.model.js";
import { UserModel } from "../users/user.model.js";
import { OrganizingCommitteeModel } from "./organizingCommittee.model.js";
import type { IOrganizingCommitteeRepository, OrganizingCommitteeInput } from "./organizingCommittee.interfaces.js";
import type { OrganizingCommitteeEntity, OrganizingCommitteeListFilter, CommitteeUserEntity } from "./organizingCommittee.types.js";

const committeePipeline = (filter: OrganizingCommitteeListFilter) => {
  const stages = [
    { $match: filter.status ? { status: filter.status } : {} },
    { $lookup: { from: "users", localField: "userRef", foreignField: "_id", as: "linkedUser" } },
    { $unwind: "$linkedUser" },
    ...(filter.search ? [{
      $match: {
        $or: [
          { designation: { $regex: filter.search, $options: "i" } },
          { "linkedUser.name": { $regex: filter.search, $options: "i" } },
          { "linkedUser.email": { $regex: filter.search, $options: "i" } },
          { "linkedUser.mobile": { $regex: filter.search, $options: "i" } },
        ],
      },
    }] : []),
  ];
  return stages;
};

const projectUser = {
  _id: 1,
  userRef: 1,
  designation: 1,
  displayOrder: 1,
  status: 1,
  notes: 1,
  createdAt: 1,
  updatedAt: 1,
  user: {
    _id: "$linkedUser._id",
    name: "$linkedUser.name",
    email: "$linkedUser.email",
    mobile: "$linkedUser.mobile",
    profilePic: "$linkedUser.profilePic",
  },
};

export class OrganizingCommitteeRepository implements IOrganizingCommitteeRepository {
  async findMany(filter: OrganizingCommitteeListFilter, page: number, limit: number): Promise<{ items: OrganizingCommitteeEntity[]; total: number }> {
    const base = committeePipeline(filter);
    const [items, countRows] = await Promise.all([
      OrganizingCommitteeModel.aggregate<OrganizingCommitteeEntity>([
        ...base,
        { $sort: { displayOrder: 1, "linkedUser.name": 1, _id: 1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $project: projectUser },
      ]).exec(),
      OrganizingCommitteeModel.aggregate<{ total: number }>([
        ...base,
        { $count: "total" },
      ]).exec(),
    ]);
    return { items, total: countRows[0]?.total ?? 0 };
  }

  async findById(id: string): Promise<OrganizingCommitteeEntity | null> {
    const rows = await OrganizingCommitteeModel.aggregate<OrganizingCommitteeEntity>([
      { $match: { _id: new Types.ObjectId(id) } },
      { $lookup: { from: "users", localField: "userRef", foreignField: "_id", as: "linkedUser" } },
      { $unwind: "$linkedUser" },
      { $project: projectUser },
    ]).exec();
    return rows[0] ?? null;
  }

  async findByUserRef(userRef: string, exceptId?: string): Promise<boolean> {
    const filter: { userRef: Types.ObjectId; _id?: { $ne: Types.ObjectId } } = { userRef: new Types.ObjectId(userRef) };
    if (exceptId) filter._id = { $ne: new Types.ObjectId(exceptId) };
    return Boolean(await OrganizingCommitteeModel.exists(filter));
  }

  findUserById(userRef: string): Promise<CommitteeUserEntity | null> {
    return UserModel.findById(userRef)
      .select("_id name email mobile profilePic")
      .lean<CommitteeUserEntity>().exec();
  }

  async create(data: OrganizingCommitteeInput): Promise<OrganizingCommitteeEntity> {
    const created = await OrganizingCommitteeModel.create(data);
    const saved = await this.findById(String(created._id));
    if (!saved) throw new Error("Created organizing committee record could not be retrieved");
    return saved;
  }

  async update(id: string, data: Partial<OrganizingCommitteeInput>): Promise<OrganizingCommitteeEntity | null> {
    const saved = await OrganizingCommitteeModel.findByIdAndUpdate(
      id,
      { $set: data },
      { returnDocument: "after", runValidators: true },
    ).select("_id").lean().exec();
    return saved ? this.findById(id) : null;
  }

  async isReferenced(id: string): Promise<boolean> {
    const reference = new Types.ObjectId(id);
    const count = await SeasonModel.collection.countDocuments({
      $or: [
        { organizingCommitteeRef: { $in: [reference, id] } },
        { organizingCommitteeRefs: { $in: [reference, id] } },
      ],
    });
    return count > 0;
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await OrganizingCommitteeModel.findByIdAndDelete(id).select("_id").lean().exec();
    return deleted !== null;
  }
}
