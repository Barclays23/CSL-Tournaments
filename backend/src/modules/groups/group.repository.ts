import mongoose, { Types } from "mongoose";
import { GroupModel } from "./group.model.js";
import type { GroupEntity, GroupFields } from "./group.types.js";
import type { IGroupRepository } from "./group.interfaces.js";
import { SeasonModel } from "../seasons/season.model.js";
import { SeasonTeamModel } from "../seasonTeams/seasonTeam.model.js";
import { SeasonMatchModel } from "../matches/seasonMatch.model.js";
import type { SeasonStatus } from "../seasons/season.types.js";
import { AppError } from "../../shared/errors/appError.js";

export function normalizeGroupName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
}

export class GroupRepository implements IGroupRepository {
  async findBySeason(seasonId: string): Promise<GroupEntity[]> {
    return GroupModel.find({ seasonRef: new Types.ObjectId(seasonId) })
      .sort({ displayOrder: 1, groupName: 1, _id: 1 })
      .lean<GroupEntity[]>()
      .exec();
  }

  async getSeasonState(seasonId: string): Promise<{ status: SeasonStatus; groupStageEnabled: boolean } | null> {
    return SeasonModel.findById(seasonId)
      .select("status groupStageEnabled")
      .lean<{ status: SeasonStatus; groupStageEnabled: boolean }>()
      .exec();
  }

  async countSeasonTeams(seasonId: string): Promise<number> {
    return SeasonTeamModel.countDocuments({ seasonRef: new Types.ObjectId(seasonId) }).exec();
  }

  async countFixtures(seasonId: string): Promise<number> {
    return SeasonMatchModel.countDocuments({ seasonRef: new Types.ObjectId(seasonId) }).exec();
  }

  async findByName(seasonId: string, name: string): Promise<GroupEntity | null> {
    return GroupModel.findOne({
      seasonRef: new Types.ObjectId(seasonId),
      normalizedGroupName: normalizeGroupName(name),
    }).lean<GroupEntity>().exec();
  }

  async findInSeason(seasonId: string, groupId: string): Promise<GroupEntity | null> {
    return GroupModel.findOne({
      _id: new Types.ObjectId(groupId),
      seasonRef: new Types.ObjectId(seasonId),
    }).lean<GroupEntity>().exec();
  }

  async countMatchReferences(seasonId: string, groupId: string): Promise<number> {
    const seasonRef = new Types.ObjectId(seasonId);
    const groupRef = new Types.ObjectId(groupId);
    const assignedSeasonTeamIds = await SeasonTeamModel.find({ seasonRef, groupRef })
      .distinct("_id")
      .exec();

    return SeasonMatchModel.countDocuments({
      seasonRef,
      $or: [
        { groupRef },
        ...(assignedSeasonTeamIds.length
          ? [
              { homeSeasonTeamRef: { $in: assignedSeasonTeamIds } },
              { awaySeasonTeamRef: { $in: assignedSeasonTeamIds } },
            ]
          : []),
      ],
    }).exec();
  }

  async countAssignments(seasonId: string, groupId: string): Promise<number> {
    const groupRef = new Types.ObjectId(groupId);
    return SeasonTeamModel.countDocuments({
      seasonRef: new Types.ObjectId(seasonId),
      groupRef,
    }).exec();
  }

  async create(data: GroupFields): Promise<GroupEntity> {
    const session = await mongoose.startSession();
    try {
      let created: GroupEntity | null = null;
      await session.withTransaction(async () => {
        // Group creation participates in the season revision lock used by
        // completion and empty-season deletion.
        const lock = await SeasonModel.updateOne(
          { _id: data.seasonRef, status: { $in: ["draft", "upcoming"] } },
          { $inc: { auctionRevision: 1 } },
          { session },
        ).exec();
        if (lock.matchedCount !== 1) {
          const exists = await SeasonModel.exists({ _id: data.seasonRef }).session(session);
          if (!exists) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
          throw new AppError("Groups can only be created before season activation", 409, "GROUPS_LOCKED");
        }
        const [record] = await GroupModel.create([{
          ...data,
          groupName: data.groupName.trim(),
          normalizedGroupName: normalizeGroupName(data.groupName),
        }], { session });
        created = record.toObject() as unknown as GroupEntity;
      });
      if (!created) throw new Error("Group creation transaction returned no document");
      return created;
    } finally {
      await session.endSession();
    }
  }

  async updateInSeason(
    seasonId: string,
    groupId: string,
    data: Partial<Pick<GroupFields, "groupName" | "displayOrder">>,
  ): Promise<GroupEntity | null> {
    const patch = {
      ...data,
      ...(data.groupName !== undefined
        ? { groupName: data.groupName.trim(), normalizedGroupName: normalizeGroupName(data.groupName) }
        : {}),
    };
    return GroupModel.findOneAndUpdate(
      { _id: new Types.ObjectId(groupId), seasonRef: new Types.ObjectId(seasonId) },
      { $set: patch },
      { returnDocument: "after", runValidators: true },
    ).lean<GroupEntity>().exec();
  }

  async deleteInSeason(seasonId: string, groupId: string): Promise<boolean> {
    const session = await mongoose.startSession();
    try {
      let deleted = false;
      await session.withTransaction(async () => {
        const seasonRef = new Types.ObjectId(seasonId);
        const groupRef = new Types.ObjectId(groupId);
        const lock = await SeasonModel.updateOne(
          { _id: seasonRef, status: { $in: ["draft", "upcoming"] } },
          { $inc: { auctionRevision: 1 } },
          { session },
        ).exec();
        if (lock.matchedCount !== 1) {
          const exists = await SeasonModel.exists({ _id: seasonRef }).session(session).exec();
          if (!exists) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
          throw new AppError("Groups can only be deleted before season activation.", 409, "GROUPS_LOCKED");
        }

        const group = await GroupModel.findOne({ _id: groupRef, seasonRef })
          .select("_id")
          .session(session)
          .lean<{ _id: Types.ObjectId }>()
          .exec();
        if (!group) return;

        const assignedTeams = await SeasonTeamModel.find({ seasonRef, groupRef })
          .select("_id")
          .session(session)
          .lean<Array<{ _id: Types.ObjectId }>>()
          .exec();
        const assignedIds = assignedTeams.map((team) => team._id);
        const fixtureReferenceCount = await SeasonMatchModel.countDocuments({
          seasonRef,
          $or: [
            { groupRef },
            ...(assignedIds.length
              ? [
                  { homeSeasonTeamRef: { $in: assignedIds } },
                  { awaySeasonTeamRef: { $in: assignedIds } },
                ]
              : []),
          ],
        }).session(session).exec();

        if (fixtureReferenceCount > 0) {
          throw new AppError(
            `This group cannot be deleted because ${fixtureReferenceCount} fixture(s) reference it or one of its assigned teams. Fixture history must be preserved.`,
            409,
            "GROUP_REFERENCED",
          );
        }

        // Keep the SeasonTeam registrations, but remove their reference to this
        // setup-only Group so they can be reassigned or the season can be reset.
        await SeasonTeamModel.updateMany(
          { seasonRef, groupRef },
          { $set: { groupRef: null } },
          { session },
        ).exec();

        const result = await GroupModel.deleteOne({ _id: groupRef, seasonRef }).session(session).exec();
        deleted = result.deletedCount === 1;
      });
      return deleted;
    } finally {
      await session.endSession();
    }
  }
}
