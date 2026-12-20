import mongoose, { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import type { ISeasonTeamService } from "./seasonTeam.interfaces.js";
import type { SeasonTeamResponseDto, UpdateSeasonTeamDto, UpdateSeasonTeamJerseyNumbersDto, TransferSeasonTeamManagerDto } from "./seasonTeam.dto.js";
import { SeasonTeamRepository } from "./seasonTeam.repository.js";
import { getSeasonTeamWithdrawalBlockers } from "./seasonTeam.withdrawal.rules.js";
import { canAssignSeasonTeamManagers, canAssignSeasonTeamGroups, MANAGER_ASSIGNMENT_SEASON_STATUSES } from "./seasonTeam.assignment.rules.js";
import { getSeasonTeamJerseyNumberBlockers } from "./seasonTeam.jerseyNumber.rules.js";

export class SeasonTeamService implements ISeasonTeamService {
  constructor(private readonly repository: SeasonTeamRepository) {}

  async list(seasonId: string): Promise<SeasonTeamResponseDto[]> {
    this.id(seasonId);
    if (!await this.repository.findSeasonState(seasonId)) {
      throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    }
    const [records, playerCounts] = await Promise.all([
      this.repository.findPopulatedBySeason(seasonId),
      this.repository.countSoldLotsBySeason(seasonId),
    ]);
    const countsBySeasonTeam = new Map(playerCounts.map((item) => [String(item._id), item.count]));
    return records.map((record) => this.map(record, countsBySeasonTeam.get(String(record._id)) ?? 0));
  }

  async update(seasonId: string, id: string, input: UpdateSeasonTeamDto): Promise<SeasonTeamResponseDto> {
    this.id(seasonId);
    this.id(id);
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const season = await this.repository.findSeasonState(seasonId, session);
        if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
        if (input.managerIds !== undefined && !canAssignSeasonTeamManagers(season.status)) {
          throw new AppError("Manager assignments are allowed until the season is completed", 409, "MANAGER_ASSIGNMENT_CLOSED");
        }
        if (!await this.repository.lockSeason(seasonId, MANAGER_ASSIGNMENT_SEASON_STATUSES, session)) {
          throw new AppError("Season participation is read-only", 409, "SEASON_CLOSED");
        }

        const current = await this.repository.findInSeason(seasonId, id, session);
        if (!current) throw new AppError("Season team not found in this season", 404, "SEASON_TEAM_NOT_FOUND");

        const patch: Record<string, unknown> = {};
        if (input.managerIds !== undefined) {
          if (new Set(input.managerIds).size !== input.managerIds.length) {
            throw new AppError("A manager can only be assigned once", 422, "DUPLICATE_MANAGER_ASSIGNMENT");
          }
          const managerIds = input.managerIds.map((managerId) => {
            if (!Types.ObjectId.isValid(managerId)) throw new AppError("Invalid manager ID", 400, "INVALID_MANAGER_ID");
            return new Types.ObjectId(managerId);
          });
          const previouslyAssignedIds = new Set((current.managerRefs ?? []).map((managerId: Types.ObjectId) => String(managerId)));
          const newlyAssignedIds = managerIds.filter((managerId) => !previouslyAssignedIds.has(String(managerId)));
          const existingManagerCount = await this.repository.countManagers(managerIds, session);
          const activeNewManagerCount = await this.repository.countActiveManagers(newlyAssignedIds, session);
          if (existingManagerCount !== managerIds.length || activeNewManagerCount !== newlyAssignedIds.length) {
            throw new AppError("New assignments must reference active Management Personnel; existing inactive assignments may remain until removed", 422, "INVALID_MANAGER_ASSIGNMENT");
          }
          const conflictingTeams = await this.repository.findConflictingManagerAssignments(seasonId, id, managerIds, session);
          if (conflictingTeams.length) {
            throw new AppError(
              "A manager can only be assigned to one team in a season. Already assigned to: " + conflictingTeams.join(", "),
              409, "MANAGER_ALREADY_ASSIGNED",
              { managerIds: "Remove the manager from the other team before assigning them here" },
            );
          }
          patch.managerRefs = managerIds;
          await this.repository.updateManagerDefaultTeams(newlyAssignedIds, current.teamRef, session);
        }

        if (input.groupId !== undefined) {
          if (input.groupId !== null && !season.groupStageEnabled) {
            throw new AppError("Group assignment is unavailable because group-stage play is disabled for this season", 409, "GROUP_STAGE_DISABLED");
          }
          const fixtureCount = await this.repository.countFixtures(seasonId, session);
          if (!canAssignSeasonTeamGroups(season.status, fixtureCount)) {
            throw new AppError("Group assignment is locked after fixtures exist or the season becomes active. Use an audited correction workflow for a genuine correction.", 409, "GROUP_ASSIGNMENT_LOCKED");
          }
          if (input.groupId === null) {
            patch.groupRef = null;
          } else {
            if (!Types.ObjectId.isValid(input.groupId)) throw new AppError("Invalid group ID", 400, "INVALID_GROUP_ID");
            const group = await this.repository.findGroupInSeason(seasonId, input.groupId, session);
            if (!group) throw new AppError("Group must belong to the same season", 422, "INVALID_GROUP");
            patch.groupRef = group._id;
          }
        }
        if (Object.keys(patch).length) {
          await this.repository.updateInSeason(seasonId, id, patch, session);
        }
      });
    } finally {
      await session.endSession();
    }

    const updated = await this.repository.findPopulatedInSeason(seasonId, id);
    if (!updated) throw new AppError("Season team not found", 404, "SEASON_TEAM_NOT_FOUND");
    return this.map(updated, await this.repository.countSoldLotsForTeam(seasonId, id));
  }

  async updateJerseyNumbers(seasonId: string, id: string, input: UpdateSeasonTeamJerseyNumbersDto): Promise<{ updatedCount: number }> {
    this.id(seasonId);
    this.id(id);
    for (const item of input.items) this.id(item.auctionLotId);

    const session = await mongoose.startSession();
    let updatedCount = 0;
    try {
      await session.withTransaction(async () => {
        const season = await this.repository.findSeasonState(seasonId, session);
        if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
        if (!["upcoming", "active"].includes(season.status)) {
          throw new AppError("Jersey numbers can only be managed before a season is completed or archived", 409, "SEASON_JERSEY_MANAGEMENT_CLOSED");
        }
        if (!await this.repository.lockSeason(seasonId, ["upcoming", "active"], session)) {
          throw new AppError("Season state changed while saving jersey numbers. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
        }
        const current = await this.repository.findInSeason(seasonId, id, session);
        if (!current) throw new AppError("Season team not found in this season", 404, "SEASON_TEAM_NOT_FOUND");

        const soldLots = await this.repository.findSoldLotIdsForJerseyManagement(seasonId, id, session);
        const blockers = getSeasonTeamJerseyNumberBlockers(
          soldLots.map((lot) => String(lot._id)),
          input.items,
        );
        if (blockers.length) {
          const squadChanged = blockers.some((message) => message.includes("squad changed"));
          throw new AppError(
            blockers.join(" "),
            squadChanged ? 409 : 422,
            squadChanged ? "SEASON_TEAM_SQUAD_CHANGED" : "INVALID_SEASON_TEAM_JERSEY_NUMBERS",
          );
        }

        for (const item of input.items) {
          const updated = await this.repository.updateSoldLotJerseyNumber(
            seasonId, id, item.auctionLotId, item.jerseyNo, session,
          );
          if (!updated) {
            throw new AppError("The current squad changed while saving jersey numbers. Refresh and try again.", 409, "SEASON_TEAM_SQUAD_CHANGED");
          }
        }
        updatedCount = input.items.length;
      });
    } finally {
      await session.endSession();
    }
    return { updatedCount };
  }

  async transfer(seasonId: string, destinationId: string, input: TransferSeasonTeamManagerDto): Promise<SeasonTeamResponseDto> {
    this.id(seasonId); this.id(destinationId); this.id(input.managerId); this.id(input.sourceSeasonTeamId);
    if (destinationId === input.sourceSeasonTeamId) throw new AppError("Choose a different destination team", 422, "INVALID_TRANSFER");
    const managerId = new Types.ObjectId(input.managerId);
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const season = await this.repository.findSeasonState(seasonId, session);
        if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
        if (!canAssignSeasonTeamManagers(season.status)) throw new AppError("Personnel transfers are read-only after the season is completed", 409, "MANAGER_ASSIGNMENT_CLOSED");
        if (!await this.repository.lockSeason(seasonId, MANAGER_ASSIGNMENT_SEASON_STATUSES, session)) throw new AppError("Season participation is read-only", 409, "SEASON_CLOSED");
        const source = await this.repository.findInSeason(seasonId, input.sourceSeasonTeamId, session);
        const destination = await this.repository.findInSeason(seasonId, destinationId, session);
        if (!source || !destination) throw new AppError("Source and destination must both belong to this season", 422, "INVALID_TRANSFER");
        const assignedTeams = (await this.repository.findBySeason(seasonId, session))
          .filter((team) => team.managerRefs.some((ref) => String(ref) === input.managerId));
        if (assignedTeams.length !== 1 || String(assignedTeams[0]._id) !== input.sourceSeasonTeamId) {
          throw new AppError("The person must be assigned only to the selected source team before transfer", 409, "TRANSFER_SOURCE_MISMATCH");
        }
        if (destination.managerRefs.some((ref: Types.ObjectId) => String(ref) === input.managerId)) throw new AppError("This person is already assigned to the destination team", 409, "DUPLICATE_MANAGER_ASSIGNMENT");
        if (await this.repository.countActiveManagers([managerId], session) !== 1) throw new AppError("Only active Management Personnel can be transferred to another team", 422, "INVALID_MANAGER_ASSIGNMENT");
        const sourceManagerIds = source.managerRefs.filter((ref: Types.ObjectId) => String(ref) !== input.managerId);
        const destinationManagerIds = [...destination.managerRefs, managerId];
        if (!await this.repository.updateInSeason(seasonId, input.sourceSeasonTeamId, { managerRefs: sourceManagerIds }, session)) throw new AppError("Could not update the source team assignment", 409, "TRANSFER_FAILED");
        if (!await this.repository.updateInSeason(seasonId, destinationId, { managerRefs: destinationManagerIds }, session)) throw new AppError("Could not update the destination team assignment", 409, "TRANSFER_FAILED");
        await this.repository.updateManagerDefaultTeams([managerId], destination.teamRef, session);
      });
    } finally { await session.endSession(); }
    const updated = await this.repository.findPopulatedInSeason(seasonId, destinationId);
    if (!updated) throw new AppError("Destination team not found", 404, "SEASON_TEAM_NOT_FOUND");
    return this.map(updated, await this.repository.countSoldLotsForTeam(seasonId, destinationId));
  }

  async remove(seasonId: string, id: string): Promise<void> {
    this.id(seasonId);
    this.id(id);
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const season = await this.repository.findSeasonState(seasonId, session);
        if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
        if (!["draft", "upcoming"].includes(season.status)) {
          throw new AppError("SeasonTeam registrations can only be removed before activation", 409, "SEASON_REGISTRATION_FROZEN");
        }
        if (!await this.repository.lockSeason(seasonId, ["draft", "upcoming"], session)) {
          throw new AppError("Season state changed while removing this registration. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
        }
        const current = await this.repository.findInSeason(seasonId, id, session);
        if (!current) {
          throw new AppError("Season team not found", 404, "SEASON_TEAM_NOT_FOUND");
        }
        if (current.status === "completed" || current.status === "eliminated") {
          throw new AppError(
            "Completed or eliminated SeasonTeam records contain terminal participation history and cannot be removed.",
            409,
            "SEASON_TEAM_HISTORY_READ_ONLY",
          );
        }
        const [lots, matches] = await Promise.all([
          this.repository.countTeamLots(seasonId, id, session),
          this.repository.countTeamFixtures(seasonId, id, session),
        ]);
        if (lots || matches) {
          throw new AppError("This registration has auction or fixture history and cannot be removed. Use controlled withdrawal instead.", 409, "SEASON_TEAM_REFERENCED");
        }
        await this.repository.deleteInSeason(seasonId, id, session);
      });
    } finally {
      await session.endSession();
    }
  }

  async withdraw(seasonId: string, id: string): Promise<SeasonTeamResponseDto> {
    this.id(seasonId);
    this.id(id);
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const season = await this.repository.findSeasonState(seasonId, session);
        if (!season || season.status !== "active") {
          throw new AppError("Controlled withdrawal is available only during an Active season", 409, "SEASON_WITHDRAWAL_NOT_ALLOWED");
        }
        if (!await this.repository.lockSeason(seasonId, ["active"], session)) {
          throw new AppError("Season state changed while withdrawing this team. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
        }
        const current = await this.repository.findInSeason(seasonId, id, session);
        if (!current) throw new AppError("Season team not found", 404, "SEASON_TEAM_NOT_FOUND");
        const fixtures = await this.repository.findUnresolvedTeamFixtures(seasonId, id, session);
        const blockers = getSeasonTeamWithdrawalBlockers(current.status, fixtures);
        if (blockers.length) {
          throw new AppError("Withdrawal is blocked until every fixture is resolved. Completed fixtures remain as history; cancelled or abandoned fixtures need an audited decision.", 409, "WITHDRAWAL_VALIDATION_FAILED",
            Object.fromEntries(blockers.map((message, index) => ["blocker." + (index + 1), message])));
        }
        await this.repository.updateInSeason(seasonId, id, { status: "withdrawn", participationHistory: [...(current.participationHistory ?? []), { fromStatus: current.status, toStatus: "withdrawn", reason: "Withdrawn by tournament administrator", changedAt: new Date() }] }, session);
      });
    } finally {
      await session.endSession();
    }
    const updated = await this.repository.findPopulatedInSeason(seasonId, id);
    if (!updated) throw new AppError("Season team not found", 404, "SEASON_TEAM_NOT_FOUND");
    return this.map(updated, await this.repository.countSoldLotsForTeam(seasonId, id));
  }

  async recall(seasonId: string, id: string, reason: string): Promise<SeasonTeamResponseDto> {
    this.id(seasonId); this.id(id);
    const normalizedReason = reason.trim();
    if (normalizedReason.length < 3 || normalizedReason.length > 500) throw new AppError("Provide a recall reason between 3 and 500 characters", 422, "INVALID_RECALL_REASON");
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const season = await this.repository.findSeasonState(seasonId, session);
        if (!season || season.status !== "active") throw new AppError("A withdrawn team can only be recalled during an Active season", 409, "SEASON_RECALL_NOT_ALLOWED");
        if (!await this.repository.lockSeason(seasonId, ["active"], session)) throw new AppError("Season state changed while recalling this team", 409, "SEASON_STATE_CONFLICT");
        const current = await this.repository.findInSeason(seasonId, id, session);
        if (!current) throw new AppError("Season team not found", 404, "SEASON_TEAM_NOT_FOUND");
        if (current.status !== "withdrawn") throw new AppError("Only a withdrawn SeasonTeam can be recalled", 409, "SEASON_RECALL_NOT_ALLOWED");
        const fixtures = await this.repository.findUnresolvedTeamFixtures(seasonId, id, session);
        const blockers = getSeasonTeamWithdrawalBlockers("active", fixtures);
        if (blockers.length) throw new AppError("This team cannot return until all its fixtures are resolved", 409, "SEASON_RECALL_FIXTURES_UNRESOLVED", Object.fromEntries(blockers.map((item, index) => ["blocker." + (index + 1), item])));
        if (!await this.repository.recallInSeason(seasonId, id, normalizedReason, session)) throw new AppError("SeasonTeam status changed before recall could be saved", 409, "SEASON_STATE_CONFLICT");
      });
    } finally { await session.endSession(); }
    const updated = await this.repository.findPopulatedInSeason(seasonId, id);
    if (!updated) throw new AppError("Season team not found", 404, "SEASON_TEAM_NOT_FOUND");
    return this.map(updated, await this.repository.countSoldLotsForTeam(seasonId, id));
  }

  private map(record: any, playersCount = 0): SeasonTeamResponseDto {
    return {
      _id: String(record._id),
      seasonRef: String(record.seasonRef),
      teamRef: String(record.teamRef?._id ?? record.teamRef),
      displayName: record.teamRef?.name ?? record.displayName,
      logoSnapshot: record.teamRef?.logo ?? record.logoSnapshot,
      groupRef: record.groupRef ? String(record.groupRef._id ?? record.groupRef) : null,
      managerRefs: (record.managerRefs ?? []).map((manager: any) => String(manager._id ?? manager)),
      playersCount,
      status: record.status,
      participationHistory: (record.participationHistory ?? []).map((entry: any) => ({ fromStatus: entry.fromStatus, toStatus: entry.toStatus, reason: entry.reason, changedAt: entry.changedAt.toISOString() })),
      team: record.teamRef && typeof record.teamRef === "object" && record.teamRef.name
        ? { _id: String(record.teamRef._id), name: record.teamRef.name, shortName: record.teamRef.shortName, logo: record.teamRef.logo }
        : null,
      group: record.groupRef?.groupName
        ? { _id: String(record.groupRef._id), groupName: record.groupRef.groupName, displayOrder: record.groupRef.displayOrder }
        : null,
      managers: (record.managerRefs ?? []).filter((manager: any) => manager.name).map((manager: any) => ({
        _id: String(manager._id), name: manager.name, role: manager.role, profilePic: manager.profilePic,
      })),
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  private id(value: string): void {
    if (!Types.ObjectId.isValid(value)) throw new AppError("Invalid ID", 400, "INVALID_ID");
  }
}
