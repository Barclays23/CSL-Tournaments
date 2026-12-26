import mongoose, { Types } from "mongoose";
import { SeasonModel } from "./season.model.js";
import type { ISeasonRepository, SeasonGroupReadiness, SeasonOrganizerManagementData } from "./season.interfaces.js";
import type { SeasonEntity, SeasonFields, SeasonListFilter, SeasonStatus } from "./season.types.js";
import { SeasonTeamModel } from "../seasonTeams/seasonTeam.model.js";
import { ManagerModel } from "../managers/manager.model.js";
import { GroupModel } from "../groups/group.model.js";
import { AuctionLotModel } from "../auctionLots/auctionLot.model.js";
import { SeasonMatchModel } from "../matches/seasonMatch.model.js";
import { TeamModel } from "../teams/team.model.js";
import { SeasonAwardModel } from "../seasonAwards/seasonAward.model.js";
import { getSeasonCompletionBlockers, getSeasonTeamCompletionIds } from "./season.completion.js";
import { getAuctionCompletionBlockers, getAuctionStartBlockers } from "./auction.completion.js";
import type { CreateSeasonDto, SeasonOrganizersUpdateDto } from "./season.dto.js";
import type { SeasonTeamEntity, SeasonTeamFields } from "../seasonTeams/seasonTeam.types.js";
import type { SeasonMatchEntity } from "../matches/seasonMatch.types.js";
import { AppError } from "../../shared/errors/appError.js";
import { groupStageQualifiers, isGroupFixtureResolved } from "../matches/seasonMatch.qualification.js";
import { getActiveSeasonRollbackBlockers } from "./season.rollback.rules.js";
import { OrganizingClubModel } from "../organizingClubs/organizingClub.model.js";
import type { OrganizingClubEntity } from "../organizingClubs/organizingClub.types.js";
import { OrganizingCommitteeModel } from "../organizingCommittee/organizingCommittee.model.js";
import type { OrganizingCommitteeFields } from "../organizingCommittee/organizingCommittee.types.js";
import { buildSeasonOrganizerSnapshots } from "./season.organizers.js";
import { UserModel } from "../users/user.model.js";
import type { SeasonCommitteeUserPreview } from "./season.types.js";

async function attachPublicCommitteeUsers(seasons: SeasonEntity[]): Promise<SeasonEntity[]> {
  const userIds = [...new Set(seasons.flatMap((season) =>
    (season.organizingCommittee ?? []).map((member) => String(member.userRef)),
  ))];
  if (!userIds.length) return seasons;

  const users = await UserModel.find({ _id: { $in: userIds.map((id) => new Types.ObjectId(id)) } })
    .select("_id name profilePic")
    .lean<SeasonCommitteeUserPreview[]>()
    .exec();
  const byId = new Map(users.map((user) => [String(user._id), user]));

  return seasons.map((season) => ({
    ...season,
    organizingCommittee: (season.organizingCommittee ?? []).map((member) => ({
      ...member,
      user: byId.get(String(member.userRef)) ?? null,
    })),
  }));
}

export class SeasonRepository implements ISeasonRepository {
  async findSeasons(filter: SeasonListFilter): Promise<SeasonEntity[]> {
    const seasons = await SeasonModel.find(filter).sort({ year: -1, seasonNumber: -1 }).lean<SeasonEntity[]>().exec();
    return attachPublicCommitteeUsers(seasons);
  }

  async findById(id: string): Promise<SeasonEntity | null> {
    const season = await SeasonModel.findById(id).lean<SeasonEntity>().exec();
    if (!season) return null;
    return (await attachPublicCommitteeUsers([season]))[0] ?? null;
  }

  async findByNumber(number: number, excludeId?: string): Promise<SeasonEntity | null> {
    return SeasonModel.findOne({ seasonNumber: number, ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}) }).lean<SeasonEntity>().exec();
  }

  async findByNormalizedName(name: string, excludeId?: string): Promise<SeasonEntity | null> {
    return SeasonModel.findOne({ normalizedName: name, ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}) }).lean<SeasonEntity>().exec();
  }

  async findActive(excludeId?: string): Promise<SeasonEntity | null> {
    return SeasonModel.findOne({ status: "active", ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}) }).lean<SeasonEntity>().exec();
  }

  async getOrganizerManagement(id: string): Promise<SeasonOrganizerManagementData | null> {
    const season = await SeasonModel.findById(id).lean<SeasonEntity>().exec();
    if (!season) return null;

    const activeClubs = await OrganizingClubModel.find({ status: "active" })
      .sort({ displayOrder: 1, name: 1, _id: 1 })
      .lean<OrganizingClubEntity[]>()
      .exec();
    const activeCommittee = await OrganizingCommitteeModel.find({ status: "active" })
      .sort({ displayOrder: 1, designation: 1, _id: 1 })
      .lean<Array<OrganizingCommitteeFields & { _id: Types.ObjectId }>>()
      .exec();

    const assignedClubRefs = new Set((season.organizingClubs ?? []).map((item) => String(item.organizingClubRef)));
    const assignedCommitteeRefs = new Set((season.organizingCommittee ?? []).map((item) => String(item.committeeMemberRef)));
    const assignedUserRefs = new Set((season.organizingCommittee ?? []).map((item) => String(item.userRef)));
    const availableClubs = activeClubs.filter((club) => !assignedClubRefs.has(String(club._id)));

    const userIds = [...new Set([
      ...(season.organizingCommittee ?? []).map((member) => String(member.userRef)),
      ...activeCommittee.map((member) => String(member.userRef)),
      ...(season.organizerAuditHistory ?? []).map((entry) => String(entry.actorRef)),
    ])];
    const users = userIds.length
      ? await UserModel.find({ _id: { $in: userIds.map((userId) => new Types.ObjectId(userId)) } })
        .select("_id name email mobile profilePic status")
        .lean<SeasonOrganizerManagementData["users"]>()
        .exec()
      : [];

    const activeUserRefs = new Set(users
      .filter((user) => user.status === "active")
      .map((user) => String(user._id)));
    const availableCommittee = activeCommittee.filter((member) =>
      !assignedCommitteeRefs.has(String(member._id))
      && !assignedUserRefs.has(String(member.userRef))
      && activeUserRefs.has(String(member.userRef)),
    );

    return { season, users, availableClubs, availableCommittee };
  }

  async updateOrganizers(id: string, input: SeasonOrganizersUpdateDto, actorId?: string): Promise<SeasonEntity | null> {
    const session = await mongoose.startSession();
    try {
      const result: { season: SeasonEntity | null } = { season: null };
      await session.withTransaction(async () => {
        const seasonId = new Types.ObjectId(id);
        const season = await SeasonModel.findOne({
          _id: seasonId,
          status: { $in: ["draft", "upcoming", "active"] },
        }).session(session).lean<SeasonEntity>().exec();

        if (!season) {
          const exists = await SeasonModel.exists({ _id: seasonId }).session(session).exec();
          if (!exists) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
          throw new AppError("Completed and archived seasons are permanently read-only", 409, "SEASON_READ_ONLY");
        }

        const isActiveSeason = season.status === "active";
        if (isActiveSeason && (input.organizingCommittee ?? []).some((change) => change.designation !== undefined)) {
          throw new AppError(
            "Active-season committee designation edits are locked. Use the existing master designation for this season.",
            409,
            "ACTIVE_SEASON_ORGANIZERS_RESTRICTED",
          );
        }

        const clubs = (season.organizingClubs ?? []).map((item) => ({
          ...item,
          clubLogoSnapshot: item.clubLogoSnapshot ? { ...item.clubLogoSnapshot } : null,
        }));
        const committee = (season.organizingCommittee ?? []).map((item) => ({ ...item }));
        const auditChanges: NonNullable<SeasonFields["organizerAuditHistory"]>[number]["changes"] = [];

        for (const change of input.organizingClubs ?? []) {
          const target = clubs.find((item) => String(item.organizingClubRef) === change.organizingClubRef);
          if (!target) throw new AppError("The organizing club is not assigned to this season", 404, "SEASON_ORGANIZER_NOT_ASSIGNED");
          const previousIsSelected = target.isSelected !== false;
          if (isActiveSeason && previousIsSelected !== change.isSelected) {
            auditChanges.push({
              organizerType: "club",
              organizerRef: target.organizingClubRef,
              labelSnapshot: target.clubNameSnapshot,
              previousIsSelected,
              nextIsSelected: change.isSelected,
            });
          }
          target.isSelected = change.isSelected;
        }

        for (const change of input.organizingCommittee ?? []) {
          const target = committee.find((item) => String(item.committeeMemberRef) === change.committeeMemberRef);
          if (!target) throw new AppError("The committee member is not assigned to this season", 404, "SEASON_ORGANIZER_NOT_ASSIGNED");
          if (change.isSelected !== undefined) {
            const previousIsSelected = target.isSelected !== false;
            if (isActiveSeason && previousIsSelected !== change.isSelected) {
              auditChanges.push({
                organizerType: "committee",
                organizerRef: target.committeeMemberRef,
                labelSnapshot: target.designation,
                previousIsSelected,
                nextIsSelected: change.isSelected,
              });
            }
            target.isSelected = change.isSelected;
          }
          if (change.designation !== undefined) target.designation = change.designation.trim();
        }

        const assignedClubRefs = new Set(clubs.map((item) => String(item.organizingClubRef)));
        const newClubRefs = (input.addOrganizingClubRefs ?? []).filter((ref) => !assignedClubRefs.has(ref));
        if (newClubRefs.length) {
          const addedClubs = await OrganizingClubModel.find({
            _id: { $in: newClubRefs.map((ref) => new Types.ObjectId(ref)) },
            status: "active",
          }).sort({ displayOrder: 1, name: 1, _id: 1 }).session(session)
            .lean<OrganizingClubEntity[]>().exec();
          if (addedClubs.length !== newClubRefs.length) {
            throw new AppError("Only active organizing clubs can be added to a season", 409, "SEASON_ORGANIZER_MASTER_INACTIVE");
          }
          for (const club of addedClubs) {
            clubs.push({
              organizingClubRef: club._id,
              clubNameSnapshot: club.name,
              clubLogoSnapshot: club.logo ? { url: club.logo.url, publicId: club.logo.publicId } : null,
              isSelected: true,
              displayOrder: club.displayOrder,
            });
            if (isActiveSeason) {
              auditChanges.push({
                organizerType: "club",
                organizerRef: club._id,
                labelSnapshot: club.name,
                previousIsSelected: false,
                nextIsSelected: true,
              });
            }
          }
        }

        const assignedCommitteeRefs = new Set(committee.map((item) => String(item.committeeMemberRef)));
        const assignedUserRefs = new Set(committee.map((item) => String(item.userRef)));
        const newCommitteeRefs = (input.addOrganizingCommitteeRefs ?? []).filter((ref) => !assignedCommitteeRefs.has(ref));
        if (newCommitteeRefs.length) {
          const addedCommittee = await OrganizingCommitteeModel.find({
            _id: { $in: newCommitteeRefs.map((ref) => new Types.ObjectId(ref)) },
            status: "active",
          }).sort({ displayOrder: 1, designation: 1, _id: 1 }).session(session)
            .lean<Array<OrganizingCommitteeFields & { _id: Types.ObjectId }>>().exec();
          if (addedCommittee.length !== newCommitteeRefs.length) {
            throw new AppError("Only active committee members can be added to a season", 409, "SEASON_ORGANIZER_MASTER_INACTIVE");
          }

          const activeUsers = await UserModel.find({
            _id: { $in: addedCommittee.map((member) => member.userRef) },
            status: "active",
          }).select("_id").session(session).lean<Array<{ _id: Types.ObjectId }>>().exec();
          if (activeUsers.length !== addedCommittee.length) {
            throw new AppError(
              "Only committee records linked to active Users can be added to a season",
              409,
              "SEASON_ORGANIZER_USER_BLOCKED",
            );
          }

          for (const member of addedCommittee) {
            if (assignedUserRefs.has(String(member.userRef))) {
              throw new AppError("This User is already represented in the season committee", 409, "DUPLICATE_SEASON_ORGANIZER_USER");
            }
            committee.push({
              committeeMemberRef: member._id,
              userRef: member.userRef,
              designation: member.designation,
              isSelected: true,
              displayOrder: member.displayOrder,
            });
            if (isActiveSeason) {
              auditChanges.push({
                organizerType: "committee",
                organizerRef: member._id,
                labelSnapshot: member.designation,
                previousIsSelected: false,
                nextIsSelected: true,
              });
            }
            assignedUserRefs.add(String(member.userRef));
          }
        }

        clubs.sort((a, b) => a.displayOrder - b.displayOrder || a.clubNameSnapshot.localeCompare(b.clubNameSnapshot));
        committee.sort((a, b) => a.displayOrder - b.displayOrder || a.designation.localeCompare(b.designation));

        const update: import("mongoose").UpdateQuery<SeasonFields> = {
          $set: { organizingClubs: clubs, organizingCommittee: committee },
        };
        if (isActiveSeason && auditChanges.length) {
          const reason = input.reason?.trim();
          if (!reason || reason.length < 3 || reason.length > 500) {
            throw new AppError("A reason of 3 to 500 characters is required for active-season organizer changes", 422, "ACTIVE_SEASON_AUDIT_REQUIRED");
          }
          if (!actorId || !Types.ObjectId.isValid(actorId)) {
            throw new AppError("A valid administrator identity is required to audit this change", 401, "ACTIVE_SEASON_AUDIT_ACTOR_REQUIRED");
          }
          update.$push = {
            organizerAuditHistory: {
              actorRef: new Types.ObjectId(actorId),
              reason,
              changedAt: new Date(),
              changes: auditChanges,
            },
          };
        }

        result.season = await SeasonModel.findOneAndUpdate(
          { _id: seasonId, status: { $in: ["draft", "upcoming", "active"] } },
          update,
          { session, returnDocument: "after", runValidators: true },
        ).lean<SeasonEntity>().exec();

        if (!result.season) throw new AppError("Season state changed while updating organizers. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
      });
      return result.season;
    } finally {
      await session.endSession();
    }
  }

  async createSeason(data: CreateSeasonDto, normalizedName: string): Promise<SeasonEntity> {
    const session = await mongoose.startSession();
    try {
      const transactionResult: { season: SeasonEntity | null } = { season: null };
      await session.withTransaction(async () => {
        // Keep master reads sequential within the MongoDB transaction session.
        const activeClubs = await OrganizingClubModel.find({ status: "active" })
          .sort({ displayOrder: 1, name: 1, _id: 1 })
          .session(session)
          .lean<OrganizingClubEntity[]>()
          .exec();
        const activeCommittee = await OrganizingCommitteeModel.find({ status: "active" })
          .sort({ displayOrder: 1, designation: 1, _id: 1 })
          .session(session)
          .lean<Array<OrganizingCommitteeFields & { _id: Types.ObjectId }>>()
          .exec();

        const committeeUserRefs = [...new Set(activeCommittee.map((member) => String(member.userRef)))];
        const activeCommitteeUsers = committeeUserRefs.length
          ? await UserModel.find({
            _id: { $in: committeeUserRefs.map((userRef) => new Types.ObjectId(userRef)) },
            status: "active",
          }).select("_id").session(session).lean<Array<{ _id: Types.ObjectId }>>().exec()
          : [];
        const activeUserRefs = new Set(activeCommitteeUsers.map((user) => String(user._id)));
        const eligibleCommittee = activeCommittee.filter((member) => activeUserRefs.has(String(member.userRef)));
        const organizerSnapshots = buildSeasonOrganizerSnapshots(activeClubs, eligibleCommittee);
        const [created] = await SeasonModel.create([{
          seasonNumber: data.seasonNumber,
          name: data.name.trim(),
          normalizedName,
          year: data.year,
          startDate: data.startDate ?? null,
          endDate: data.endDate ?? null,
          timeZone: data.timeZone ?? "Asia/Kolkata",
          groupStageEnabled: data.groupStageEnabled ?? true,
          isGroupStageCompleted: false,
          knockoutQualifiersPerGroup: data.knockoutQualifiersPerGroup ?? 1,
          knockoutStages: data.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"],
          thirdPlaceMatchEnabled: data.thirdPlaceMatchEnabled ?? true,
          homeAndAwayFixtures: data.homeAndAwayFixtures ?? false,
          status: "draft",
          historyCompleteness: "not_applicable",
          auctionSettings: data.auctionSettings,
          pointsRules: data.pointsRules ?? { win: 3, draw: 1, loss: 0 },
          standingsTieBreakers: data.standingsTieBreakers ?? ["points", "goalDifference", "goalsScored", "teamNameAsc"],
          matchRules: data.matchRules ?? {
            defaultMatchDurationMinutes: 30,
            extraTime: { isAllowedByDefault: false, defaultDurationMinutes: 10 },
            penaltyShootout: { isAllowedByDefault: true },
            shootoutCountsForMatchScore: false,
            shootoutCountsForPlayerGoals: false,
          },
          organizingClubs: organizerSnapshots.organizingClubs,
          organizingCommittee: organizerSnapshots.organizingCommittee,
        }], { session });
        transactionResult.season = created.toObject() as unknown as SeasonEntity;
      });

      const createdSeason = transactionResult.season;
      if (!createdSeason) throw new Error("Season creation transaction completed without creating a season");
      return createdSeason;
    } finally {
      await session.endSession();
    }
  }

  async update(
    id: string,
    data: Partial<SeasonFields>,
    options: { requireNoFixturesForMatchRules?: boolean; requireNoKnockoutFixtures?: boolean } = {},
  ): Promise<SeasonEntity | null> {
    const { matchRules, ...fields } = data;
    const set: Record<string, unknown> = { ...fields };
    if (matchRules) {
      set["matchRules.defaultMatchDurationMinutes"] = matchRules.defaultMatchDurationMinutes;
      set["matchRules.extraTime"] = matchRules.extraTime;
      set["matchRules.penaltyShootout"] = matchRules.penaltyShootout;
      set["matchRules.shootoutCountsForMatchScore"] = matchRules.shootoutCountsForMatchScore;
      set["matchRules.shootoutCountsForPlayerGoals"] = matchRules.shootoutCountsForPlayerGoals;
    }

    if (!options.requireNoFixturesForMatchRules && !options.requireNoKnockoutFixtures) {
      return SeasonModel.findByIdAndUpdate(id, { $set: set }, {
        returnDocument: "after",
        runValidators: true,
      }).lean<SeasonEntity>().exec();
    }

    // Fixture creation takes the same Season document write lock by incrementing
    // auctionRevision. Serialize this settings update against fixture creation and
    // lifecycle transitions, then re-check the fixture count inside the transaction.
    const session = await mongoose.startSession();
    try {
      let updated: SeasonEntity | null = null;
      await session.withTransaction(async () => {
        const seasonLock = await SeasonModel.updateOne(
          { _id: new Types.ObjectId(id), status: { $in: ["draft", "upcoming"] } },
          { $inc: { auctionRevision: 1 } },
          { session },
        ).exec();

        if (seasonLock.matchedCount !== 1) {
          const exists = await SeasonModel.exists({ _id: new Types.ObjectId(id) }).session(session).exec();
          if (!exists) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
          throw new AppError(
            "Match rules and fixture configuration can only be changed before the Season is activated.",
            409,
            "SEASON_MATCH_RULES_LOCKED",
          );
        }

        const matchCount = await SeasonMatchModel.countDocuments({
          seasonRef: new Types.ObjectId(id),
          ...(!options.requireNoFixturesForMatchRules && options.requireNoKnockoutFixtures ? { stage: { $ne: "group" } } : {}),
        }).session(session).exec();
        if (matchCount > 0) {
          throw new AppError(
            options.requireNoFixturesForMatchRules
              ? "Points, tiebreaker, match and group-stage rules are locked after the first fixture is created."
              : "Knockout format cannot be changed while knockout fixtures exist. Existing fixture participants and results must be preserved.",
            409,
            options.requireNoFixturesForMatchRules ? "SEASON_MATCH_RULES_LOCKED" : "KNOCKOUT_FORMAT_LOCKED",
          );
        }

        updated = await SeasonModel.findOneAndUpdate(
          { _id: new Types.ObjectId(id), status: { $in: ["draft", "upcoming"] } },
          { $set: set },
          { session, returnDocument: "after", runValidators: true },
        ).lean<SeasonEntity>().exec();

        if (!updated) {
          throw new AppError("Season configuration changed concurrently. Refresh and try again.", 409, "SEASON_MATCH_RULES_CONFLICT");
        }
      });
      return updated;
    } finally {
      await session.endSession();
    }
  }

  async updateStatus(id: string, current: SeasonStatus, next: SeasonStatus): Promise<SeasonEntity | null> {
    return SeasonModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), status: current },
      { $set: { status: next, ...(next === "draft" ? { auctionLifecycleStatus: "not_started" } : next === "upcoming" ? { auctionLifecycleStatus: "not_started" } : {}) } },
      { returnDocument: "after", runValidators: true },
    ).lean<SeasonEntity>().exec();
  }

  async completeIfReady(seasonId: string): Promise<{ season: SeasonEntity | null; blockers: string[] }> {
    const session = await mongoose.startSession();
    try {
      let result: { season: SeasonEntity | null; blockers: string[] } = { season: null, blockers: [] };
      await session.withTransaction(async () => {
        const season = await SeasonModel.findOne({ _id: new Types.ObjectId(seasonId), status: "active", auctionLifecycleStatus: "completed" }).session(session).lean<SeasonEntity>().exec();
        if (!season) { result = { season: null, blockers: [] }; return; }
        await SeasonModel.updateOne({ _id: season._id, status: "active", auctionLifecycleStatus: "completed" }, { $inc: { auctionRevision: 1 } }, { session }).exec();
        const [matches, seasonTeams, awards, pendingAuctionLots] = await Promise.all([
          SeasonMatchModel.find({ seasonRef: season._id }).session(session).lean().exec(),
          SeasonTeamModel.find({ seasonRef: season._id }).select("_id status displayName").session(session).lean().exec(),
          SeasonAwardModel.find({ seasonRef: season._id }).session(session).lean().exec(),
          AuctionLotModel.countDocuments({ seasonRef: season._id, auctionStatus: "pending" }).session(session).exec(),
        ]);
        const blockers = getSeasonCompletionBlockers({ matches, seasonTeams, awards, pendingAuctionLots });
        if (blockers.length) { result = { season: null, blockers }; return; }
        const completedAt = new Date();
        const teamsToComplete = getSeasonTeamCompletionIds({ matches, seasonTeams, awards, pendingAuctionLots });
        if (teamsToComplete.length) {
          await SeasonTeamModel.updateMany(
            { _id: { $in: teamsToComplete.map((teamId) => new Types.ObjectId(teamId)) }, seasonRef: season._id, status: "active" },
            { $set: { status: "completed" }, $push: { participationHistory: { fromStatus: "active", toStatus: "completed", reason: "Season completed.", changedAt: completedAt } } },
            { session, runValidators: true },
          ).exec();
        }
        const completed = await SeasonModel.findOneAndUpdate({ _id: season._id, status: "active", auctionLifecycleStatus: "completed" }, { $set: { status: "completed" } }, { session, returnDocument: "after" }).lean<SeasonEntity>().exec();
        result = { season: completed, blockers: [] };
      });
      return result;
    } finally { await session.endSession(); }
  }

  async startAuctionIfReady(seasonId: string): Promise<{ season: SeasonEntity | null; blockers: string[] }> {
    const session = await mongoose.startSession();
    try {
      let result: { season: SeasonEntity | null; blockers: string[] } = { season: null, blockers: [] };
      await session.withTransaction(async () => {
        const season = await SeasonModel.findOne({ _id: new Types.ObjectId(seasonId), status: { $in: ["upcoming", "active"] }, auctionLifecycleStatus: "not_started" }).session(session).lean<SeasonEntity>().exec();
        if (!season) return;
        const lock = await SeasonModel.updateOne({ _id: season._id, status: { $in: ["upcoming", "active"] }, auctionLifecycleStatus: "not_started" }, { $inc: { auctionRevision: 1 } }, { session }).exec();
        if (lock.matchedCount !== 1) return;
        const [teams, currentLotCount] = await Promise.all([
          SeasonTeamModel.find({ seasonRef: season._id, status: { $in: ["registered", "active"] } }).select("_id status").session(session).lean().exec(),
          AuctionLotModel.countDocuments({ seasonRef: season._id, auctionStatus: { $ne: "withdrawn" } }).session(session).exec(),
        ]);
        const blockers = season.auctionSettings
          ? getAuctionStartBlockers(season.auctionSettings, teams, currentLotCount)
          : ["Auction settings are missing from this season"];
        if (blockers.length) { result = { season: null, blockers }; return; }
        const started = await SeasonModel.findOneAndUpdate({ _id: season._id, status: { $in: ["upcoming", "active"] }, auctionLifecycleStatus: "not_started" }, { $set: { auctionLifecycleStatus: "in_progress" }, $inc: { auctionRevision: 1 } }, { session, returnDocument: "after" }).lean<SeasonEntity>().exec();
        result = { season: started, blockers: [] };
      });
      return result;
    } finally { await session.endSession(); }
  }

  async completeAuctionIfReady(seasonId: string): Promise<{ season: SeasonEntity | null; blockers: string[] }> {
    const session = await mongoose.startSession();
    try {
      let result: { season: SeasonEntity | null; blockers: string[] } = { season: null, blockers: [] };
      await session.withTransaction(async () => {
        const season = await SeasonModel.findOne({
          _id: new Types.ObjectId(seasonId), status: { $in: ["upcoming", "active"] }, auctionLifecycleStatus: "in_progress",
        }).session(session).lean<SeasonEntity>().exec();
        if (!season) return;

        // Serialize completion against nominations, lot edits/deletions and fixture writes.
        const lock = await SeasonModel.updateOne(
          { _id: season._id, status: { $in: ["upcoming", "active"] }, auctionLifecycleStatus: "in_progress" },
          { $inc: { auctionRevision: 1 } },
          { session },
        ).exec();
        if (lock.matchedCount !== 1) return;

        const [teams, lots, groups] = await Promise.all([
          SeasonTeamModel.find({ seasonRef: season._id }).select("_id status displayName groupRef").session(session).lean().exec(),
          AuctionLotModel.find({ seasonRef: season._id }).select("auctionStatus seasonTeamRef purchasePrice isIconPlayer isGoalkeeper jerseyNo soldAt").session(session).lean().exec(),
          season.groupStageEnabled === false
            ? Promise.resolve([])
            : GroupModel.find({ seasonRef: season._id }).select("_id").session(session).lean().exec(),
        ]);
        if (!season.auctionSettings) {
          result = { season: null, blockers: ["Auction settings are missing from this season"] };
          return;
        }
        const blockers = getAuctionCompletionBlockers(season.auctionSettings, teams, lots, {
          groupStageEnabled: season.groupStageEnabled !== false,
          groupIds: groups.map((group) => group._id),
        });
        if (blockers.length) {
          result = { season: null, blockers };
          return;
        }

        const completed = await SeasonModel.findOneAndUpdate(
          { _id: season._id, status: { $in: ["upcoming", "active"] }, auctionLifecycleStatus: "in_progress" },
          { $set: { auctionLifecycleStatus: "completed" }, $inc: { auctionRevision: 1 } },
          { session, returnDocument: "after" },
        ).lean<SeasonEntity>().exec();
        result = { season: completed, blockers: [] };
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  async reopenAuction(seasonId: string): Promise<{ season: SeasonEntity | null; fixtureCount: number }> {
    const session = await mongoose.startSession();
    try {
      let result: { season: SeasonEntity | null; fixtureCount: number } = { season: null, fixtureCount: 0 };
      await session.withTransaction(async () => {
        const season = await SeasonModel.findOne({
          _id: new Types.ObjectId(seasonId), status: { $in: ["upcoming", "active"] }, auctionLifecycleStatus: "completed",
        }).session(session).lean<SeasonEntity>().exec();
        if (!season) return;
        const lock = await SeasonModel.updateOne(
          { _id: season._id, status: { $in: ["upcoming", "active"] }, auctionLifecycleStatus: "completed" },
          { $inc: { auctionRevision: 1 } },
          { session },
        ).exec();
        if (lock.matchedCount !== 1) return;
        const reopened = await SeasonModel.findOneAndUpdate(
          { _id: season._id, status: { $in: ["upcoming", "active"] }, auctionLifecycleStatus: "completed" },
          { $set: { auctionLifecycleStatus: "in_progress" }, $inc: { auctionRevision: 1 } },
          { session, returnDocument: "after" },
        ).lean<SeasonEntity>().exec();
        result = { season: reopened, fixtureCount: 0 };
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  async finalizeGroupStage(seasonId: string): Promise<{ season: SeasonEntity | null; blockers: string[] }> {
    const session = await mongoose.startSession();
    try {
      let result: { season: SeasonEntity | null; blockers: string[] } = { season: null, blockers: [] };
      await session.withTransaction(async () => {
        const id = new Types.ObjectId(seasonId);
        const season = await SeasonModel.findOne({ _id: id, status: "active", groupStageEnabled: true, isGroupStageCompleted: { $ne: true } }).session(session).lean<SeasonEntity>().exec();
        if (!season) return;
        const lock = await SeasonModel.updateOne({ _id: id, status: "active", groupStageEnabled: true, isGroupStageCompleted: { $ne: true } }, { $inc: { auctionRevision: 1 } }, { session }).exec();
        if (lock.matchedCount !== 1) return;
        const [matches, teams] = await Promise.all([
          SeasonMatchModel.find({ seasonRef: id, stage: "group" }).session(session).lean().exec(),
          SeasonTeamModel.find({ seasonRef: id }).session(session).lean().exec(),
        ]);
        const blockers: string[] = [];
        if (!matches.length) blockers.push("Create the group-stage fixtures before finalizing the group stage.");
        const unresolved = matches.filter((match) => !isGroupFixtureResolved(match));
        if (unresolved.length) {
          blockers.push(
            unresolved.map((match) => {
              const decision = match.resolution?.decision;
              const suffix = decision && decision !== "pending" ? ` (decision: ${decision})` : " (resolution pending)";
              return `Match ${match.matchNumber} is ${match.status}${suffix}`;
            }).join(", ") +
            ". Complete every fixture or record an Official Result / Void committee decision before finalizing the group stage.",
          );
        }
        if (teams.some((team) => ["registered", "active"].includes(team.status) && !team.groupRef)) blockers.push("Assign every participating team to a group before finalizing the group stage.");
        if (!season.pointsRules) blockers.push("Season points rules are missing.");
        if (!season.standingsTieBreakers?.length) blockers.push("Season standings tie-breaker rules are missing.");
        if (blockers.length) { result = { season: null, blockers }; return; }
        const qualified = groupStageQualifiers(teams, matches, season.pointsRules!, season.standingsTieBreakers!, season.knockoutQualifiersPerGroup ?? 1);
        const changedAt = new Date();
        for (const team of teams) {
          if (team.status !== "registered" && team.status !== "active") continue;
          const isQualified = qualified.has(String(team._id));
          const nextStatus = isQualified ? "active" : "eliminated";
          if (team.status === nextStatus) continue;
          const reason = isQualified
            ? "Group-stage finalization: qualified for knockout stage"
            : "Group-stage finalization: did not qualify for knockout stage";
          await SeasonTeamModel.updateOne(
            { _id: team._id, seasonRef: id, status: team.status },
            { $set: { status: nextStatus }, $push: { participationHistory: { fromStatus: team.status, toStatus: nextStatus, reason, changedAt } } },
            { session, runValidators: true },
          ).exec();
        }
        const updated = await SeasonModel.findOneAndUpdate(
          { _id: id, status: "active", isGroupStageCompleted: { $ne: true } },
          { $set: { isGroupStageCompleted: true }, $inc: { auctionRevision: 1 } },
          { session, returnDocument: "after", runValidators: true },
        ).lean<SeasonEntity>().exec();
        result = { season: updated, blockers: [] };
      });
      return result;
    } finally { await session.endSession(); }
  }

  async reopenGroupStage(seasonId: string): Promise<{ season: SeasonEntity | null; blockers: string[] }> {
    const session = await mongoose.startSession();
    try {
      let result: { season: SeasonEntity | null; blockers: string[] } = { season: null, blockers: [] };
      await session.withTransaction(async () => {
        const id = new Types.ObjectId(seasonId);
        const season = await SeasonModel.findOne({ _id: id, status: "active", groupStageEnabled: true, isGroupStageCompleted: true }).session(session).lean<SeasonEntity>().exec();
        if (!season) return;
        const lock = await SeasonModel.updateOne({ _id: id, status: "active", groupStageEnabled: true, isGroupStageCompleted: true }, { $inc: { auctionRevision: 1 } }, { session }).exec();
        if (lock.matchedCount !== 1) return;
        const knockoutMatches = await SeasonMatchModel.find({ seasonRef: id, stage: { $ne: "group" } }).select("matchNumber status actualStartedAt goals cards").session(session).lean<Array<{ matchNumber: number; status: string; actualStartedAt?: Date | null; goals?: unknown[]; cards?: unknown[] }>>().exec();
        const progressed = knockoutMatches;
        if (progressed.length) {
          result = { season: null, blockers: ["Knockout fixtures already exist (" + progressed.map((match) => "Match " + match.matchNumber).join(", ") + "). Delete all knockout fixtures before reopening the group stage so they can be recreated from the corrected qualification results."] };
          return;
        }
        const teams = await SeasonTeamModel.find({ seasonRef: id, status: "eliminated" }).session(session).lean<Array<{ _id: Types.ObjectId; status: string; participationHistory?: Array<{ fromStatus: string; toStatus: string; reason: string; changedAt: Date }> }>>().exec();
        const changedAt = new Date();
        for (const team of teams) {
          const last = team.participationHistory?.[team.participationHistory.length - 1];
          if (!last || last.toStatus !== "eliminated" || !last.reason.startsWith("Group-stage finalization:")) continue;
          await SeasonTeamModel.updateOne(
            { _id: team._id, seasonRef: id, status: "eliminated" },
            { $set: { status: "active" }, $push: { participationHistory: { fromStatus: "eliminated", toStatus: "active", reason: "Group-stage finalization reverted by administrator", changedAt } } },
            { session, runValidators: true },
          ).exec();
        }
        const updated = await SeasonModel.findOneAndUpdate(
          { _id: id, status: "active", isGroupStageCompleted: true },
          { $set: { isGroupStageCompleted: false }, $inc: { auctionRevision: 1 } },
          { session, returnDocument: "after", runValidators: true },
        ).lean<SeasonEntity>().exec();
        result = { season: updated, blockers: [] };
      });
      return result;
    } finally { await session.endSession(); }
  }

  async countLots(seasonId: string): Promise<number> {
    return AuctionLotModel.countDocuments({ seasonRef: new Types.ObjectId(seasonId) }).exec();
  }

  async countMatches(seasonId: string): Promise<number> {
    return SeasonMatchModel.countDocuments({ seasonRef: new Types.ObjectId(seasonId) }).exec();
  }

  async countGroups(seasonId: string): Promise<number> {
    return GroupModel.countDocuments({ seasonRef: new Types.ObjectId(seasonId) }).exec();
  }

  async countSeasonTeams(seasonId: string): Promise<number> {
    return SeasonTeamModel.countDocuments({ seasonRef: new Types.ObjectId(seasonId) }).exec();
  }

  async countEligibleSeasonTeams(seasonId: string): Promise<number> {
    return SeasonTeamModel.countDocuments({
      seasonRef: new Types.ObjectId(seasonId),
      status: { $in: ["registered", "active"] },
    }).exec();
  }

  async countPendingLots(seasonId: string): Promise<number> {
    return AuctionLotModel.countDocuments({ seasonRef: new Types.ObjectId(seasonId), auctionStatus: "pending" }).exec();
  }

  async getGroupReadiness(seasonId: string): Promise<SeasonGroupReadiness> {
    const seasonRef = new Types.ObjectId(seasonId);
    const [groups, teams] = await Promise.all([
      GroupModel.find({ seasonRef }).select("_id groupName").lean<Array<{ _id: Types.ObjectId; groupName: string }>>().exec(),
      SeasonTeamModel.find({ seasonRef, status: { $nin: ["withdrawn", "eliminated", "completed"] } }).select("_id groupRef").lean<Array<{ _id: Types.ObjectId; groupRef: Types.ObjectId | null }>>().exec(),
    ]);
    const groupIds = new Set(groups.map((group) => String(group._id)));
    const counts = new Map<string, number>();
    let unassignedTeamCount = 0;
    for (const team of teams) {
      const groupId = team.groupRef ? String(team.groupRef) : "";
      if (!groupId || !groupIds.has(groupId)) {
        unassignedTeamCount += 1;
      } else {
        counts.set(groupId, (counts.get(groupId) ?? 0) + 1);
      }
    }
    const undersizedGroups = groups
      .filter((group) => { const count = counts.get(String(group._id)) ?? 0; return count > 0 && count < 2; })
      .map((group) => group.groupName);
    const emptyGroups = groups
      .filter((group) => (counts.get(String(group._id)) ?? 0) === 0)
      .map((group) => group.groupName);
    return { groupCount: groups.length, unassignedTeamCount, undersizedGroups, emptyGroups };
  }

  async getMatches(seasonId: string): Promise<SeasonMatchEntity[]> {
    return SeasonMatchModel.find({ seasonRef: new Types.ObjectId(seasonId) }).sort({ matchNumber: 1 }).lean<SeasonMatchEntity[]>().exec();
  }

  async getMaxSoldSquadSize(seasonId: string): Promise<number> {
    const rows = await AuctionLotModel.aggregate<{ count: number }>([
      { $match: { seasonRef: new Types.ObjectId(seasonId), auctionStatus: "sold", seasonTeamRef: { $ne: null } } },
      { $group: { _id: "$seasonTeamRef", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 1 },
    ]).exec();
    return rows[0]?.count ?? 0;
  }

  async registerTeamsAtomically(seasonId: string, records: SeasonTeamFields[], limit: number): Promise<SeasonTeamEntity[]> {
    if (!records.length) return [];
    const session = await mongoose.startSession();
    try {
      let created: SeasonTeamEntity[] = [];
      await session.withTransaction(async () => {
        const lock = await SeasonModel.updateOne(
          { _id: new Types.ObjectId(seasonId), status: { $in: ["draft", "upcoming"] } },
          { $inc: { auctionRevision: 1 } },
          { session },
        ).exec();
        if (lock.matchedCount !== 1) throw new Error("SEASON_REGISTRATION_FROZEN");
        const activeCount = await TeamModel.countDocuments({
          _id: { $in: records.map((record) => record.teamRef) },
          status: "active",
        }).session(session).exec();
        if (activeCount !== records.length) throw new Error("SEASON_TEAM_INACTIVE");
        const currentCount = await SeasonTeamModel.countDocuments({ seasonRef: new Types.ObjectId(seasonId) }).session(session).exec();
        if (currentCount + records.length > limit) throw new Error("SEASON_TEAM_LIMIT");
        const existingAssignments = await SeasonTeamModel.find({ seasonRef: new Types.ObjectId(seasonId) })
          .select("managerRefs").session(session).lean<Array<{ managerRefs: Types.ObjectId[] }>>().exec();
        const alreadyAssigned = new Set(existingAssignments.flatMap((item) => item.managerRefs.map(String)));
        const defaultManagers = await ManagerModel.find({
          defaultTeamRef: { $in: records.map((record) => record.teamRef) }, status: "active",
        }).select("_id defaultTeamRef").session(session)
          .lean<Array<{ _id: Types.ObjectId; defaultTeamRef: Types.ObjectId | null }>>().exec();
        const managersByTeam = new Map<string, Types.ObjectId[]>();
        for (const manager of defaultManagers) {
          if (!manager.defaultTeamRef || alreadyAssigned.has(String(manager._id))) continue;
          const key = String(manager.defaultTeamRef);
          managersByTeam.set(key, [...(managersByTeam.get(key) ?? []), manager._id]);
        }
        const registrations = records.map((record) => ({
          ...record, managerRefs: managersByTeam.get(String(record.teamRef)) ?? [],
        }));
        const docs = await SeasonTeamModel.insertMany(registrations, { session, ordered: true });
        created = docs.map((doc) => doc.toObject() as unknown as SeasonTeamEntity);
      });
      return created;
    } finally {
      await session.endSession();
    }
  }

  async reopenActiveSeason(
    seasonId: string,
    next: "draft" | "upcoming",
  ): Promise<{ season: SeasonEntity | null; blockers: string[] }> {
    const session = await mongoose.startSession();
    try {
      let result: { season: SeasonEntity | null; blockers: string[] } = { season: null, blockers: [] };
      await session.withTransaction(async () => {
        const id = new Types.ObjectId(seasonId);
        // Serialize rollback against auction, fixture and participation writes.
        const lock = await SeasonModel.updateOne(
          { _id: id, status: "active" },
          { $inc: { auctionRevision: 1 } },
          { session },
        ).exec();

        if (lock.matchedCount !== 1) return;

        const current = await SeasonModel.findOne({ _id: id, status: "active" })
          .select("_id isGroupStageCompleted")
          .session(session)
          .lean<{ _id: Types.ObjectId; isGroupStageCompleted?: boolean }>()
          .exec();
        if (!current) return;

        const [fixtures, awards, terminalTeams] = await Promise.all([
          SeasonMatchModel.countDocuments({ seasonRef: id }).session(session).exec(),
          SeasonAwardModel.countDocuments({ seasonRef: id }).session(session).exec(),
          SeasonTeamModel.countDocuments({
            seasonRef: id,
            status: { $in: ["completed", "eliminated"] },
          }).session(session).exec(),
        ]);

        const blockers = getActiveSeasonRollbackBlockers({
          fixtures,
          awards,
          completedOrEliminatedTeams: terminalTeams,
          groupStageCompleted: current.isGroupStageCompleted === true,
        });
        if (blockers.length) {
          result = { season: null, blockers };
          return;
        }

        // Keep auction lots and their lifecycle status unchanged. Administrators
        // can explicitly remove all lots or reset them from the Auctions page
        // after the season has safely returned to setup.
        const reopened = await SeasonModel.findOneAndUpdate(
          { _id: id, status: "active" },
          { $set: { status: next, isGroupStageCompleted: false } },
          { session, returnDocument: "after", runValidators: true },
        ).lean<SeasonEntity>().exec();
        result = { season: reopened, blockers: [] };
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  async deleteIfEmptyDraft(seasonId: string): Promise<boolean> {
    const session = await mongoose.startSession();
    try {
      let deleted = false;
      await session.withTransaction(async () => {
        const id = new Types.ObjectId(seasonId);
        const existing = await SeasonModel.findById(id).session(session).select("_id status").lean<{ _id: Types.ObjectId; status: SeasonStatus }>().exec();
        if (!existing) throw new Error("SEASON_NOT_FOUND");
        if (existing.status !== "draft") throw new Error("SEASON_NOT_EMPTY_DRAFT");
        const [teams, groups, lots, matches, awards] = await Promise.all([
          SeasonTeamModel.countDocuments({ seasonRef: id }).session(session).exec(),
          GroupModel.countDocuments({ seasonRef: id }).session(session).exec(),
          AuctionLotModel.countDocuments({ seasonRef: id }).session(session).exec(),
          SeasonMatchModel.countDocuments({ seasonRef: id }).session(session).exec(),
          SeasonAwardModel.countDocuments({ seasonRef: id }).session(session).exec(),
        ]);
        if (teams + groups + lots + matches + awards > 0) throw new Error("SEASON_HAS_DEPENDENCIES");
        const result = await SeasonModel.deleteOne({ _id: id, status: "draft" }).session(session).exec();
        deleted = result.deletedCount === 1;
        if (!deleted) throw new Error("SEASON_DELETE_CONFLICT");
      });
      return deleted;
    } finally {
      await session.endSession();
    }
  }
}
