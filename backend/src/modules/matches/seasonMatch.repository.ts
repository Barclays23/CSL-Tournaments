import mongoose, { Types } from "mongoose";
import type { ClientSession } from "mongoose";
import type { SeasonMatchFields, SeasonMatchEntity, SeasonMatchListFilter, PopulatedSeasonMatch, MatchAuditHistoryEntry, MatchEventAuditHistoryEntry, SeasonMatchStatusHistoryEntry, SeasonGoalFields, SeasonMatchCardFields, SeasonOnFieldPenaltyFields, SeasonPenaltyShootout, MatchAuditSnapshot } from "./seasonMatch.types.js";
import { SeasonMatchModel } from "./seasonMatch.model.js";
import { getSeasonMatchSort, type SeasonMatchSortBy } from "./seasonMatch.listing.js";
import { getKnockoutLoserToEliminate, knockoutEliminationReason } from "./seasonMatch.eliminationRules.js";
import { SeasonAwardModel } from "../seasonAwards/seasonAward.model.js";
import { SeasonModel } from "../seasons/season.model.js";
import { SeasonTeamModel } from "../seasonTeams/seasonTeam.model.js";
import { GroupModel } from "../groups/group.model.js";
import { PlayerModel } from "../players/player.model.js";
import { AuctionLotModel } from "../auctionLots/auctionLot.model.js";
import type { SeasonEntity, SeasonStatus } from "../seasons/season.types.js";
import type { SeasonTeamEntity } from "../seasonTeams/seasonTeam.types.js";
import type { PlayerEntity } from "../players/player.types.js";
import type { AuctionLotEntity } from "../auctionLots/auctionLot.types.js";
import { AppError } from "../../shared/errors/appError.js";
import { getKnockoutStageTeamAssignmentConflict, getLiveMatchConflictingTeamIds, getPairFixtureError } from "./seasonMatch.fixtureRules.js";
import { hasRecordedMatchIncidents } from "./seasonMatch.deletion.js";

async function getConfiguredKnockoutStageSequence(seasonRef: Types.ObjectId, session: ClientSession): Promise<SeasonMatchEntity["stage"][]> {
  const season = await SeasonModel.findById(seasonRef)
    .select("knockoutStages thirdPlaceMatchEnabled")
    .session(session)
    .lean<{ knockoutStages?: SeasonMatchEntity["stage"][]; thirdPlaceMatchEnabled?: boolean } | null>()
    .exec();
  if (!season) throw new AppError("Season not found.", 404, "SEASON_NOT_FOUND");
  const stages = [...(season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"])];
  if (season.thirdPlaceMatchEnabled && stages.includes("semi_final") && !stages.includes("third_place")) {
    stages.splice(stages.indexOf("semi_final") + 1, 0, "third_place");
  }
  return stages;
}

const population = [
  { path: "homeSeasonTeamRef", select: "displayName logoSnapshot teamRef", populate: { path: "teamRef", select: "name logo" } },
  { path: "awaySeasonTeamRef", select: "displayName logoSnapshot teamRef", populate: { path: "teamRef", select: "name logo" } },
  { path: "winnerSeasonTeamRef", select: "displayName logoSnapshot teamRef", populate: { path: "teamRef", select: "name logo" } },
  { path: "goals.scoringSeasonTeamRef", select: "displayName logoSnapshot teamRef", populate: { path: "teamRef", select: "name logo" } },
  { path: "goals.playerSeasonTeamRef", select: "displayName logoSnapshot teamRef", populate: { path: "teamRef", select: "name logo" } },
  { path: "goals.scorerPlayerRef", select: "name profilePic" },
  { path: "cards.seasonTeamRef", select: "displayName logoSnapshot teamRef", populate: { path: "teamRef", select: "name logo" } },
  { path: "cards.playerRef", select: "name profilePic" },
  { path: "onFieldPenaltyEvents.seasonTeamRef", select: "displayName logoSnapshot teamRef", populate: { path: "teamRef", select: "name logo" } },
  { path: "onFieldPenaltyEvents.playerRef", select: "name profilePic" },
  { path: "manOfTheMatch.playerRef", select: "name profilePic" },
  { path: "manOfTheMatch.seasonTeamRef", select: "displayName logoSnapshot teamRef", populate: { path: "teamRef", select: "name logo" } },
  { path: "venueRef", select: "name location image" },
];


interface ScoreboardPlayerRecord { _id: Types.ObjectId; name: string; }
export type ScoreboardMatchRecord = Pick<SeasonMatchEntity,
  "_id" | "homeSeasonTeamRef" | "awaySeasonTeamRef" | "status" | "phase"
  | "actualStartedAt" | "matchDurationMinutes" | "tieBreakingRules" | "clock"
  | "penaltyShootout" | "onFieldPenaltyEvents" | "winnerSeasonTeamRef" | "resolution" | "tossDecision" | "createdAt"
> & {
  goals: Array<Omit<SeasonGoalFields, "scorerPlayerRef"> & {
    _id: Types.ObjectId;
    scorerPlayerRef: Types.ObjectId | ScoreboardPlayerRecord | null;
  }>;
  cards: Array<Omit<SeasonMatchCardFields, "playerRef"> & {
    _id: Types.ObjectId;
    playerRef: Types.ObjectId | ScoreboardPlayerRecord;
  }>;
  onFieldPenaltyEvents: Array<Omit<SeasonOnFieldPenaltyFields, "playerRef"> & {
    _id: Types.ObjectId;
    playerRef: Types.ObjectId | ScoreboardPlayerRecord;
  }>;
};

export class SeasonMatchRepository {
  async find(filter: SeasonMatchListFilter, page: number, limit: number, sortBy: SeasonMatchSortBy = "matchNumber"): Promise<{ items: PopulatedSeasonMatch[]; total: number }> {
    const [items, total] = await Promise.all([
      SeasonMatchModel.find(filter).sort(getSeasonMatchSort(sortBy)).skip((page - 1) * limit).limit(limit).populate(population).lean<PopulatedSeasonMatch[]>().exec(),
      SeasonMatchModel.countDocuments(filter).exec(),
    ]);
    return { items, total };
  }
  async findMatchNumbersForSeason(seasonId: string): Promise<number[]> {
    const rows = await SeasonMatchModel.find({ seasonRef: new Types.ObjectId(seasonId) })
      .select("matchNumber")
      .sort({ matchNumber: 1 })
      .lean<Array<{ matchNumber: number }>>()
      .exec();
    return rows.map(row => row.matchNumber);
  }

  async findSeasonTeamIdsByName(seasonId: string, search: string): Promise<Types.ObjectId[]> {
    const escaped = search.split("").map((character) => "\\^$.*+?()[]{}|".includes(character) ? `\\${character}` : character).join("");
    const rows = await SeasonTeamModel.find({ seasonRef: new Types.ObjectId(seasonId), displayName: { $regex: escaped, $options: "i" } }).select("_id").lean<Array<{ _id: Types.ObjectId }>>().exec();
    return rows.map((row) => row._id);
  }
  async findById(id: string): Promise<SeasonMatchEntity | null> { return SeasonMatchModel.findById(id).lean<SeasonMatchEntity>().exec(); }
  async findScoreboardById(id: string): Promise<ScoreboardMatchRecord | null> {
    return SeasonMatchModel.findById(id)
      .select("_id homeSeasonTeamRef awaySeasonTeamRef status phase actualStartedAt matchDurationMinutes tieBreakingRules clock goals cards onFieldPenaltyEvents penaltyShootout winnerSeasonTeamRef resolution tossDecision createdAt")
      .populate([
        { path: "goals.scorerPlayerRef", select: "name" },
        { path: "cards.playerRef", select: "name" },
        { path: "onFieldPenaltyEvents.playerRef", select: "name" },
      ])
      .lean<ScoreboardMatchRecord | null>()
      .exec();
  }

  async findByTieRef(seasonId: string, tieRef: string): Promise<SeasonMatchEntity[]> {
    return SeasonMatchModel.find({ seasonRef: new Types.ObjectId(seasonId), tieRef: new Types.ObjectId(tieRef) }).sort({ legNumber: 1 }).lean<SeasonMatchEntity[]>().exec();
  }
  async findByStage(seasonId: string, stage: SeasonMatchEntity["stage"]): Promise<SeasonMatchEntity[]> {
    return SeasonMatchModel.find({ seasonRef: new Types.ObjectId(seasonId), stage }).sort({ kickoffAt: 1, matchNumber: 1 }).lean<SeasonMatchEntity[]>().exec();
  }
  async findSeasonTeams(seasonId: string): Promise<SeasonTeamEntity[]> {
    return SeasonTeamModel.find({ seasonRef: new Types.ObjectId(seasonId) }).lean<SeasonTeamEntity[]>().exec();
  }

  async getGroupReadiness(seasonId: string): Promise<{
    groupCount: number;
    unassignedTeamCount: number;
    undersizedGroups: string[];
    emptyGroups: string[];
  }> {
    const seasonRef = new Types.ObjectId(seasonId);
    const [groups, teams] = await Promise.all([
      GroupModel.find({ seasonRef }).select("_id groupName").lean<Array<{ _id: Types.ObjectId; groupName: string }>>().exec(),
      SeasonTeamModel.find({ seasonRef, status: { $nin: ["withdrawn", "eliminated", "completed"] } })
        .select("_id groupRef")
        .lean<Array<{ _id: Types.ObjectId; groupRef: Types.ObjectId | null }>>()
        .exec(),
    ]);
    const groupIds = new Set(groups.map((group) => String(group._id)));
    const counts = new Map<string, number>();
    let unassignedTeamCount = 0;
    for (const team of teams) {
      const groupId = team.groupRef ? String(team.groupRef) : "";
      if (!groupId || !groupIds.has(groupId)) unassignedTeamCount += 1;
      else counts.set(groupId, (counts.get(groupId) ?? 0) + 1);
    }
    return {
      groupCount: groups.length,
      unassignedTeamCount,
      undersizedGroups: groups.filter((group) => {
        const count = counts.get(String(group._id)) ?? 0;
        return count > 0 && count < 2;
      }).map((group) => group.groupName),
      emptyGroups: groups.filter((group) => (counts.get(String(group._id)) ?? 0) === 0).map((group) => group.groupName),
    };
  }

  async findPopulatedById(id: string): Promise<PopulatedSeasonMatch | null> { return SeasonMatchModel.findById(id).populate(population).lean<PopulatedSeasonMatch>().exec(); }
  async findByNumber(seasonId: string, number: number): Promise<SeasonMatchEntity | null> { return SeasonMatchModel.findOne({ seasonRef: new Types.ObjectId(seasonId), matchNumber: number }).lean<SeasonMatchEntity>().exec(); }
  async findSeason(id: string): Promise<SeasonEntity | null> { return SeasonModel.findById(id).lean<SeasonEntity>().exec(); }
  async findPairFixtures(seasonId: string, stage: SeasonMatchEntity["stage"], groupId: string | null, homeId: string, awayId: string): Promise<SeasonMatchEntity[]> {
    return SeasonMatchModel.find({
      seasonRef: new Types.ObjectId(seasonId), stage,
      groupRef: groupId ? new Types.ObjectId(groupId) : null,
      $or: [
        { homeSeasonTeamRef: new Types.ObjectId(homeId), awaySeasonTeamRef: new Types.ObjectId(awayId) },
        { homeSeasonTeamRef: new Types.ObjectId(awayId), awaySeasonTeamRef: new Types.ObjectId(homeId) },
      ],
    }).lean<SeasonMatchEntity[]>().exec();
  }
  async findVenue(id: string) {
    const { VenueModel } = await import("../venues/venue.model.js");
    return VenueModel.findById(id).lean<{ _id: Types.ObjectId; name: string; location: string | null; status: "active" | "inactive" }>().exec();
  }
  async findSeasonTeam(seasonId: string, id: string): Promise<SeasonTeamEntity | null> { return SeasonTeamModel.findOne({ _id: new Types.ObjectId(id), seasonRef: new Types.ObjectId(seasonId) }).lean<SeasonTeamEntity>().exec(); }
  async findGroup(seasonId: string, id: string) { return GroupModel.findOne({ _id: new Types.ObjectId(id), seasonRef: new Types.ObjectId(seasonId) }).lean().exec(); }
  async findPlayer(id: string): Promise<PlayerEntity | null> { return PlayerModel.findById(id).lean<PlayerEntity>().exec(); }
  async findSoldLot(seasonId: string, playerId: string): Promise<AuctionLotEntity | null> { return AuctionLotModel.findOne({ seasonRef: new Types.ObjectId(seasonId), playerRef: new Types.ObjectId(playerId), auctionStatus: "sold" }).lean<AuctionLotEntity>().exec(); }
  async findMatchAwardLot(seasonId: string, seasonTeamId: string, playerId: string): Promise<AuctionLotEntity | null> {
    return AuctionLotModel.findOne({
      seasonRef: new Types.ObjectId(seasonId),
      seasonTeamRef: new Types.ObjectId(seasonTeamId),
      playerRef: new Types.ObjectId(playerId),
      auctionStatus: { $in: ["sold", "withdrawn"] },
    }).lean<AuctionLotEntity>().exec();
  }
  async saveManOfTheMatch(id: string, manOfTheMatch: import("./seasonMatch.types.js").SeasonMatchManOfTheMatchFields | null, expectedUpdatedAt: Date): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      const activeSeasonLock = await SeasonModel.updateOne(
        { _id: existing.seasonRef, status: "active" },
        { $inc: { matchOperationRevision: 1 } },
        { session },
      ).exec();
      if (activeSeasonLock.matchedCount !== 1) {
        throw new AppError("Man of the Match can only be changed while the Season is Active.", 409, "SEASON_NOT_ACTIVE");
      }
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, status: "completed", updatedAt: expectedUpdatedAt },
        { $set: { manOfTheMatch } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }
  /**
   * Fixture record/schedule mutations increment the season revision in the same
   * transaction as auction completion, preventing stale fixture snapshots.
   * Match progress operations use the same transaction boundary but deliberately
   * do not take the auction revision lock or require a completed auction.
   */
  private async withSeasonWriteLock<T>(seasonId: string, work: (session: ClientSession) => Promise<T>, allowCompleted = false, requireAuctionCompleted = true): Promise<T> {
    const session = await mongoose.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => {
        const allowedStatuses: SeasonStatus[] = allowCompleted ? ["upcoming", "active", "completed"] : ["upcoming", "active"];
        if (requireAuctionCompleted) {
          const lock = await SeasonModel.updateOne(
            { _id: new Types.ObjectId(seasonId), status: { $in: allowedStatuses }, auctionLifecycleStatus: "completed" },
            { $inc: { auctionRevision: 1 } },
            { session },
          ).exec();
          if (lock.matchedCount !== 1) {
            const existingSeason = await SeasonModel.findById(seasonId).select("status auctionLifecycleStatus").session(session).lean<{ status: string; auctionLifecycleStatus: string } | null>().exec();
            if (!existingSeason) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
            if (existingSeason.auctionLifecycleStatus !== "completed") {
              throw new AppError("Complete the auction and validate every team's roster before creating or changing fixtures.", 409, "AUCTION_NOT_COMPLETED");
            }
            throw new AppError("Fixtures cannot be changed after the season is completed or archived", 409, "SEASON_WRITE_LOCKED");
          }
        } else {
          const writableSeason = await SeasonModel.findById(seasonId).select("status")
            .session(session).lean<{ status: SeasonStatus } | null>().exec();
          if (!writableSeason) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
          if (!allowedStatuses.includes(writableSeason.status)) {
            throw new AppError("Completed or archived seasons are read-only", 409, "SEASON_WRITE_LOCKED");
          }
        }
        result = await work(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  private async assertSeasonTeamMembership(
    data: Pick<SeasonMatchFields, "seasonRef" | "homeSeasonTeamRef" | "awaySeasonTeamRef">,
    session: ClientSession,
  ): Promise<void> {
    if (String(data.homeSeasonTeamRef) === String(data.awaySeasonTeamRef)) {
      throw new AppError("A team cannot play itself.", 422, "SAME_TEAMS");
    }
    const teams = await SeasonTeamModel.find({
      _id: { $in: [data.homeSeasonTeamRef, data.awaySeasonTeamRef] },
      seasonRef: data.seasonRef,
    }).select("_id").session(session).lean<Array<{ _id: Types.ObjectId }>>().exec();
    if (teams.length !== 2) {
      throw new AppError(
        "Both selected SeasonTeams must belong to this season.",
        422,
        "INVALID_SEASON_TEAMS",
        { homeSeasonTeamRef: "Choose teams registered in the selected season", awaySeasonTeamRef: "Choose teams registered in the selected season" },
      );
    }
  }

  private async assertKnockoutStageTeamAssignments(
    data: Pick<SeasonMatchFields, "seasonRef" | "stage" | "homeSeasonTeamRef" | "awaySeasonTeamRef" | "tieRef">,
    excludeId: string | undefined,
    session: ClientSession,
  ): Promise<void> {
    if (data.stage === "group") return;
    const fixtures = await SeasonMatchModel.find({
      seasonRef: data.seasonRef,
      stage: data.stage,
      ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}),
    }).select("_id stage tieRef homeSeasonTeamRef awaySeasonTeamRef")
      .session(session)
      .lean<SeasonMatchEntity[]>()
      .exec();
    const conflictingTeamId = getKnockoutStageTeamAssignmentConflict(
      fixtures, data.stage, String(data.homeSeasonTeamRef), String(data.awaySeasonTeamRef), excludeId, data.tieRef ? String(data.tieRef) : null,
    );
    if (conflictingTeamId) {
      const field = conflictingTeamId === String(data.homeSeasonTeamRef) ? "homeSeasonTeamRef" : "awaySeasonTeamRef";
      throw new AppError(
        "A team can participate in only one fixture in the same knockout stage. A semifinal loser may still play the separate third-place fixture.",
        409,
        "KNOCKOUT_TEAM_ALREADY_ASSIGNED",
        { [field]: "This team already has a fixture in this knockout stage" },
      );
    }
  }

  private async assertPairRules(data: Pick<SeasonMatchFields, "seasonRef" | "stage" | "groupRef" | "roundNumber" | "legNumber" | "homeSeasonTeamRef" | "awaySeasonTeamRef">, twoLegs: boolean, excludeId: string | undefined, session: ClientSession): Promise<void> {
    const homeId = String(data.homeSeasonTeamRef), awayId = String(data.awaySeasonTeamRef);
    const matches = await SeasonMatchModel.find({
      seasonRef: data.seasonRef, stage: data.stage, groupRef: data.stage === "group" ? data.groupRef : null,
      $or: [
        { homeSeasonTeamRef: data.homeSeasonTeamRef, awaySeasonTeamRef: data.awaySeasonTeamRef },
        { homeSeasonTeamRef: data.awaySeasonTeamRef, awaySeasonTeamRef: data.homeSeasonTeamRef },
      ],
      ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}),
    }).session(session).lean<SeasonMatchEntity[]>().exec();
    const issue = getPairFixtureError(matches, data.roundNumber, homeId, awayId, twoLegs, excludeId, data.legNumber ?? 1);
    if (issue === "DUPLICATE_PAIR_IN_ROUND") throw new AppError("These two teams already have a fixture in this round. Reversing home and away does not create a separate fixture.", 409, issue, { roundNumber: "This team pairing already exists in the selected round" });
    if (issue === "DUPLICATE_TEAM_PAIR") throw new AppError("This team pairing already has a fixture. Enable Home and Away Fixtures in season settings to schedule a return fixture.", 409, issue, { homeSeasonTeamRef: "This team pair already has a fixture" });
    if (issue === "PAIR_FIXTURE_LIMIT") throw new AppError("A team pair can have at most two fixtures in a home-and-away season", 409, issue);
    if (issue === "DUPLICATE_HOME_AWAY_ORIENTATION" || issue === "LEG_ORIENTATION_INVALID") throw new AppError("The return fixture must reverse the home and away teams.", 409, issue, { homeSeasonTeamRef: "Reverse the home and away teams for the return fixture" });
    if (issue === "DUPLICATE_LEG" || issue === "LEG_ORDER_INVALID") throw new AppError("Create the first leg before its second leg, and do not duplicate a leg.", 409, issue);
    if (issue === "PAIR_FIXTURE_LIMIT") throw new AppError("A two-legged tie can contain only one first leg and one second leg.", 409, issue);
  }

  private async assertNoOtherLiveMatch(
    data: Pick<SeasonMatchFields, "seasonRef" | "homeSeasonTeamRef" | "awaySeasonTeamRef" | "venueRef">,
    excludeId: string | undefined,
    session: ClientSession,
  ): Promise<void> {
    const requestedTeamIds = [String(data.homeSeasonTeamRef), String(data.awaySeasonTeamRef)];
    const liveFixtures = await SeasonMatchModel.find({
      seasonRef: data.seasonRef,
      status: "live",
      $or: [
        { homeSeasonTeamRef: { $in: [data.homeSeasonTeamRef, data.awaySeasonTeamRef] } },
        { awaySeasonTeamRef: { $in: [data.homeSeasonTeamRef, data.awaySeasonTeamRef] } },
      ],
      ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}),
    })
      .select("_id homeSeasonTeamRef awaySeasonTeamRef")
      .session(session)
      .lean<Array<Pick<SeasonMatchEntity, "_id" | "homeSeasonTeamRef" | "awaySeasonTeamRef">>>()
      .exec();

    const conflictingIds = getLiveMatchConflictingTeamIds(
      liveFixtures,
      requestedTeamIds[0],
      requestedTeamIds[1],
      excludeId,
    );
    if (conflictingIds.length) {

    const conflictingTeams = await SeasonTeamModel.find({
      _id: { $in: conflictingIds.map((id) => new Types.ObjectId(id)) },
    })
      .select("displayName")
      .session(session)
      .lean<Array<{ _id: Types.ObjectId; displayName: string }>>()
      .exec();
    const displayNameById = new Map(conflictingTeams.map((team) => [String(team._id), team.displayName]));
    const names = conflictingIds.map((id) => displayNameById.get(id) ?? "This team");

    throw new AppError(
      `${names.join(" and ")} already has another match ongoing. A team can only have one ongoing match at a time in a season.`,
      409,
      "TEAM_ALREADY_HAS_LIVE_MATCH",
      { teams: `${names.join(", ")} already has another ongoing match` },
    );
    }
    const venueConflict = await SeasonMatchModel.findOne({
      seasonRef: data.seasonRef, venueRef: data.venueRef, status: "live",
      ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}),
    }).select("_id").session(session).lean<{ _id: Types.ObjectId } | null>().exec();
    if (venueConflict) {
      const { VenueModel } = await import("../venues/venue.model.js");
      const venue = await VenueModel.findById(data.venueRef).select("name").session(session).lean<{ name: string } | null>().exec();
      const venueName = venue?.name ?? "This venue";
      throw new AppError(`${venueName} already has another Live Match in this season. A paused clock still occupies the venue; complete, postpone or abandon the other match before starting this fixture.`, 409, "VENUE_ALREADY_HAS_LIVE_MATCH", { venueRef: `${venueName} is already in use by a Live Match` });
    }
  }

  async create(data: SeasonMatchFields, twoLegs: boolean): Promise<SeasonMatchEntity> {
    return this.withSeasonWriteLock(String(data.seasonRef), async (session) => {
      const season = await SeasonModel.findById(data.seasonRef).select("isGroupStageCompleted groupStageEnabled").session(session).lean<{ isGroupStageCompleted?: boolean; groupStageEnabled?: boolean } | null>().exec();
      if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
      if (data.stage === "group" && season.isGroupStageCompleted === true) throw new AppError("The group stage is finalized. Reopen the group stage before creating or editing group-stage fixtures.", 409, "GROUP_STAGE_ALREADY_COMPLETED");
      if (data.stage !== "group" && season.groupStageEnabled !== false && season.isGroupStageCompleted !== true) throw new AppError("The group stage has not been finalized. Finalize it before creating or editing knockout fixtures.", 409, "GROUP_STAGE_NOT_COMPLETED");
      await this.assertSeasonTeamMembership(data, session);
      await this.assertKnockoutStageTeamAssignments(data, undefined, session);
      await this.assertPairRules(data, twoLegs, undefined, session);
      if (data.status === "live") await this.assertNoOtherLiveMatch(data, undefined, session);
      const [doc] = await SeasonMatchModel.create([data], { session });
      return doc.toObject() as unknown as SeasonMatchEntity;
    });
  }

  async update(
    id: string,
    data: Partial<SeasonMatchFields>,
    twoLegs: boolean,
    statusAudit?: { expectedStatus: SeasonMatchFields["status"]; entry: import("./seasonMatch.types.js").SeasonMatchStatusHistoryEntry; requireNoGoals?: boolean },
    options?: { requireEditableWithoutEvents?: boolean; requireAuctionCompleted?: boolean },
  ): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      const current = await SeasonMatchModel.findOne({ _id: new Types.ObjectId(id), seasonRef: existing.seasonRef }).session(session).lean<SeasonMatchEntity>().exec();
      if (!current) return null;

      if (options?.requireEditableWithoutEvents) {
        const currentWithCards = current as SeasonMatchEntity & { cards?: unknown[] };
        if (current.status !== "scheduled" && current.status !== "live") {
          throw new AppError("Only Scheduled or Live matches can be edited.", 409, "MATCH_DETAILS_EDIT_NOT_ALLOWED");
        }
        if ((current.goals ?? []).length > 0 || (currentWithCards.cards ?? []).length > 0) {
          throw new AppError("Match details cannot be edited after goals or cards have been recorded.", 409, "MATCH_HAS_EVENTS");
        }
      }

      if (statusAudit?.requireNoGoals && current.goals.length > 0) {
        throw new AppError(
          "Remove all recorded goal events before reverting this Live match to Scheduled.",
          409,
          "MATCH_HAS_GOALS",
          { goals: "Delete every recorded goal event first" },
        );
      }

      if (statusAudit) {
        if (current.status !== statusAudit.expectedStatus || statusAudit.entry.fromStatus !== current.status) {
          throw new AppError("This match status was changed by another update. Refresh the fixture and try again.", 409, "MATCH_STATUS_CONFLICT");
        }
        const history = current.statusHistory ?? [];
        const lastEntry = history[history.length - 1];
        if (lastEntry && lastEntry.toStatus !== current.status) {
          throw new AppError("The match status history is inconsistent with its current status. Further status changes are blocked.", 409, "MATCH_STATUS_HISTORY_CONFLICT");
        }
        if (statusAudit.entry.fromStatus === statusAudit.entry.toStatus) {
          throw new AppError("A status history entry must represent an actual status change.", 409, "DUPLICATE_MATCH_STATUS_HISTORY");
        }
        const expectedKickoff = statusAudit.entry.fromKickoffAt;
        if (expectedKickoff && current.kickoffAt.getTime() !== expectedKickoff.getTime()) {
          throw new AppError("This match kickoff was changed by another update. Refresh the fixture and try again.", 409, "MATCH_KICKOFF_CONFLICT");
        }
        const destinationKickoff = statusAudit.entry.toKickoffAt;
        if (destinationKickoff) {
          const requestedKickoff = data.kickoffAt ?? current.kickoffAt;
          if (requestedKickoff.getTime() !== destinationKickoff.getTime()) {
            throw new AppError("The recorded rescheduling time does not match the fixture update.", 409, "MATCH_KICKOFF_HISTORY_CONFLICT");
          }
        }
      }

      const fixtureCoreFields = ["kickoffAt", "homeSeasonTeamRef", "awaySeasonTeamRef", "stage", "groupRef", "roundNumber", "matchNumber", "venueRef", "matchDurationMinutes"] as const;
      if (current.actualStartedAt && fixtureCoreFields.some(field => data[field] !== undefined)) {
        throw new AppError("Core fixture fields are immutable after actual kickoff, including after postponement.", 409, "FIXTURE_LOCKED_AFTER_KICKOFF");
      }
      const next = { ...current, ...data };
      const season = await SeasonModel.findById(existing.seasonRef).select("isGroupStageCompleted groupStageEnabled").session(session).lean<{ isGroupStageCompleted?: boolean; groupStageEnabled?: boolean } | null>().exec();
      if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
      if (next.stage === "group" && season.isGroupStageCompleted === true) throw new AppError("The group stage is finalized. Reopen the group stage before creating or editing group-stage fixtures.", 409, "GROUP_STAGE_ALREADY_COMPLETED");
      if (next.stage !== "group" && season.groupStageEnabled !== false && season.isGroupStageCompleted !== true) throw new AppError("The group stage has not been finalized. Finalize it before creating or editing knockout fixtures.", 409, "GROUP_STAGE_NOT_COMPLETED");
      await this.assertSeasonTeamMembership(next, session);
      await this.assertKnockoutStageTeamAssignments(next, id, session);
      if (next.status === "live") await this.assertNoOtherLiveMatch(next, id, session);
      const pairChanged = String(next.homeSeasonTeamRef) !== String(current.homeSeasonTeamRef)
        || String(next.awaySeasonTeamRef) !== String(current.awaySeasonTeamRef)
        || next.stage !== current.stage
        || String(next.groupRef ?? "") !== String(current.groupRef ?? "")
        || next.roundNumber !== current.roundNumber;
      if (pairChanged) await this.assertPairRules(next, twoLegs, id, session);

      const filter: any = {
        _id: new Types.ObjectId(id),
        seasonRef: existing.seasonRef,
        ...(options?.requireEditableWithoutEvents
          ? { status: statusAudit ? statusAudit.expectedStatus : { $in: ["scheduled", "live"] as SeasonMatchFields["status"][] } }
          : statusAudit ? { status: statusAudit.expectedStatus } : {}),
        ...(statusAudit?.requireNoGoals || options?.requireEditableWithoutEvents ? { goals: { $size: 0 } } : {}),
        ...(statusAudit?.requireNoGoals ? { $and: [{ $or: [{ cards: { $exists: false } }, { cards: { $size: 0 } }] }] } : {}),
        ...(options?.requireEditableWithoutEvents
          ? { $or: [{ cards: { $exists: false } }, { cards: { $size: 0 } }] }
          : {}),
      };
      const update: {
        $set: Partial<SeasonMatchFields>;
        $push?: { statusHistory: import("./seasonMatch.types.js").SeasonMatchStatusHistoryEntry };
      } = { $set: data };
      if (statusAudit) update.$push = { statusHistory: statusAudit.entry };

      const saved = await SeasonMatchModel.findOneAndUpdate(
        filter,
        update,
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();

      if (statusAudit && !saved) {
        throw new AppError("This match status was changed by another update. Refresh the fixture and try again.", 409, "MATCH_STATUS_CONFLICT");
      }
      return saved;
    }, false, options?.requireAuctionCompleted ?? true);
  }

  /**
   * Applies one operational transition with compare-and-set semantics. The session
   * and updatedAt predicate prevent two admins from overwriting clock/phase changes.
   * The optional season write lock serializes simultaneous kickoff attempts.
   */
  private async assertGroupStageOpen(session: ClientSession, seasonId: Types.ObjectId, matchId: string): Promise<void> {
    const [season, match] = await Promise.all([
      SeasonModel.findById(seasonId).select("isGroupStageCompleted").session(session).lean<{ isGroupStageCompleted?: boolean } | null>().exec(),
      SeasonMatchModel.findById(matchId).select("stage").session(session).lean<{ stage: string } | null>().exec(),
    ]);
    if (match?.stage === "group") {
      const lock = await SeasonModel.updateOne(
        { _id: seasonId, isGroupStageCompleted: { $ne: true } },
        { $inc: { matchOperationRevision: 1 } },
        { session },
      ).exec();
      if (lock.matchedCount !== 1) {
        throw new AppError("The group stage is finalized. Reopen the group stage before changing group-match results, events, status or clock.", 409, "GROUP_STAGE_ALREADY_COMPLETED");
      }
    }
  }

  async applyOperationalUpdate(
    id: string,
    expectedUpdatedAt: Date,
    set: Partial<SeasonMatchFields>,
    auditEntry: MatchAuditHistoryEntry,
    options: { serializeSeasonStart?: boolean; requireAuctionCompleted?: boolean; seasonTeamStatusChanges?: Array<{ seasonTeamId: string; reason: string }> } = {},
  ): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;

    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      if (options.serializeSeasonStart || set.status === "live") {
        const seasonLock = await SeasonModel.updateOne(
          { _id: existing.seasonRef, status: { $in: ["upcoming", "active"] } },
          { $inc: { matchOperationRevision: 1 } },
          { session },
        ).exec();
        if (seasonLock.matchedCount !== 1) {
          const season = await SeasonModel.findById(existing.seasonRef).select("status").session(session)
            .lean<{ status: SeasonStatus } | null>().exec();
          if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
          throw new AppError("Completed or archived seasons are read-only", 409, "SEASON_WRITE_LOCKED");
        }
      }

      const current = await SeasonMatchModel.findOne({
        _id: new Types.ObjectId(id),
        seasonRef: existing.seasonRef,
        updatedAt: expectedUpdatedAt,
      }).session(session).lean<SeasonMatchEntity>().exec();
      if (!current) {
        const latest = await SeasonMatchModel.findById(id).session(session).select("_id").lean().exec();
        if (!latest) return null;
        throw new AppError("This Match changed during the operation. Refresh and try again.", 409, "MATCH_OPERATION_CONFLICT");
      }

      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      if (set.status === "live") {
        const next = { ...current, ...set };
        await this.assertNoOtherLiveMatch(next, id, session);
      }

      // A reopened shootout must not be completed against a knockout bracket
      // that has since started using either participant. Re-check in the same
      // transaction as the result and elimination writes.
      if (set.status === "completed" && current.status === "live" && current.phase === "penalty_shootout_completed") {
        const participantIds = [current.homeSeasonTeamRef, current.awaySeasonTeamRef];
        const stageSequence = await getConfiguredKnockoutStageSequence(existing.seasonRef, session);
        const stageIndex = stageSequence.indexOf(current.stage);
        const downstreamStages = stageIndex >= 0 ? stageSequence.slice(stageIndex + 1) : [];
        if (downstreamStages.length) {
          const dependent = await SeasonMatchModel.findOne({
            seasonRef: existing.seasonRef,
            _id: { $ne: current._id },
            stage: { $in: downstreamStages },
            $or: [
              { homeSeasonTeamRef: { $in: participantIds } },
              { awaySeasonTeamRef: { $in: participantIds } },
            ],
          }).select("_id matchNumber stage").session(session)
            .lean<{ _id: Types.ObjectId; matchNumber: number; stage: string } | null>().exec();
          if (dependent) {
            throw new AppError("This shootout cannot be completed because a later configured knockout fixture already references one of its teams. Resolve the dependent fixture first.", 409, "SHOOTOUT_COMPLETION_AFFECTS_DOWNSTREAM_FIXTURES");
          }
        }
        const teams = await SeasonTeamModel.find({ _id: { $in: participantIds }, seasonRef: existing.seasonRef })
          .select("_id status").session(session)
          .lean<Array<{ _id: Types.ObjectId; status: string }>>().exec();
        if (teams.length !== 2 || teams.some((team) => team.status !== "registered" && team.status !== "active")) {
          throw new AppError("Both teams must remain eligible participants before the reopened shootout can be completed.", 409, "SHOOTOUT_COMPLETION_PARTICIPATION_CONFLICT");
        }
        if (current.stage === "final") {
          const awards = await SeasonAwardModel.countDocuments({
            seasonRef: existing.seasonRef,
            awardType: { $in: ["champions", "runner_up"] },
            "recipients.seasonTeamRef": { $in: participantIds },
          }).session(session).exec();
          if (awards > 0) throw new AppError("The Final cannot be re-completed while Champion or Runner-up awards are assigned to either finalist. Reassign those awards first.", 409, "SHOOTOUT_COMPLETION_AWARD_CONFLICT");
        }
      }

      const push: { auditHistory: MatchAuditHistoryEntry; statusHistory?: SeasonMatchStatusHistoryEntry } = { auditHistory: auditEntry };
      if (set.status !== undefined && set.status !== current.status) {
        push.statusHistory = {
          fromStatus: current.status,
          toStatus: set.status,
          reason: auditEntry.reason,
          changedBy: auditEntry.actor,
          changedAt: auditEntry.timestamp,
          fromKickoffAt: current.kickoffAt,
          toKickoffAt: set.kickoffAt ?? current.kickoffAt,
        };
      }
      const saved = await SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, updatedAt: expectedUpdatedAt },
        { $set: set, $push: push },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
      if (!saved) throw new AppError("This Match changed during the operation. Refresh and try again.", 409, "MATCH_OPERATION_CONFLICT");
      for (const change of options.seasonTeamStatusChanges ?? []) {
        if (!Types.ObjectId.isValid(change.seasonTeamId)) throw new AppError("The knockout loser reference is invalid.", 422, "INVALID_SEASON_TEAM");
        const teamId = new Types.ObjectId(change.seasonTeamId);
        const team = await SeasonTeamModel.findOne({ _id: teamId, seasonRef: existing.seasonRef }).session(session).select("status").lean<{ status: string } | null>().exec();
        if (!team) throw new AppError("The losing SeasonTeam does not belong to this Season.", 409, "SEASON_TEAM_NOT_FOUND");
        if (team.status === "eliminated" || team.status === "withdrawn" || team.status === "completed") continue;
        if (team.status !== "registered" && team.status !== "active") throw new AppError("The losing SeasonTeam is not in an eligible participation state.", 409, "SEASON_TEAM_NOT_ELIGIBLE");
        const changed = await SeasonTeamModel.updateOne({ _id: teamId, seasonRef: existing.seasonRef, status: team.status }, { $set: { status: "eliminated" }, $push: { participationHistory: { fromStatus: team.status, toStatus: "eliminated", reason: change.reason, changedAt: auditEntry.timestamp } } }, { session, runValidators: true }).exec();
        if (changed.matchedCount !== 1) throw new AppError("SeasonTeam status changed during Match resolution. Refresh and retry.", 409, "SEASON_TEAM_STATUS_CONFLICT");
      }
      return saved;
    }, false, options.requireAuctionCompleted ?? false);
  }


  /**
   * Reopens a normally completed match using the exact pre-completion snapshot.
   * All bracket, participation and award checks are repeated inside the same
   * transaction as the match/team writes.
   */
  async reopenCompletedMatch(
    id: string,
    expectedUpdatedAt: Date,
    auditEntry: MatchAuditHistoryEntry,
  ): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      const seasonLock = await SeasonModel.updateOne(
        { _id: existing.seasonRef, status: "active" },
        { $inc: { matchOperationRevision: 1 } },
        { session },
      ).exec();
      if (seasonLock.matchedCount !== 1) {
        throw new AppError("Completed matches can only be reopened while the Season is Active.", 409, "SEASON_NOT_ACTIVE");
      }
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      const current = await SeasonMatchModel.findOne({
        _id: new Types.ObjectId(id),
        seasonRef: existing.seasonRef,
        status: "completed",
        phase: "full_time",
        updatedAt: expectedUpdatedAt,
      }).session(session).lean<SeasonMatchEntity>().exec();
      if (!current) {
        const latest = await SeasonMatchModel.findById(id).session(session).select("_id").lean().exec();
        if (!latest) return null;
        throw new AppError("This completed match changed while reopening was being prepared. Refresh and try again.", 409, "COMPLETED_MATCH_REOPEN_CONFLICT");
      }
      if (current.tossDecision) {
        throw new AppError("This match was decided by Toss. Use Withdraw Toss Decision in Status & Clock before reopening the completed match.", 409, "COMPLETED_MATCH_TOSS_PROTECTED");
      }
      if (current.resolution) {
        throw new AppError(
          current.resolution.decision === "official_result"
            ? "This match has an Official Match Decision. Use its dedicated Official Result withdrawal workflow before making ordinary match corrections."
            : "This match has a committee resolution. Use its dedicated resolution workflow; generic completed-match reopening cannot bypass it.",
          409,
          current.resolution.decision === "official_result" ? "COMPLETED_MATCH_OFFICIAL_RESULT_PROTECTED" : "COMPLETED_MATCH_RESOLUTION_PROTECTED",
        );
      }
      const completionAudit = (current.auditHistory ?? []).filter(entry =>
        entry.action === "status_change"
        && entry.previousValue.status === "live"
        && entry.newValue.status === "completed"
        && entry.newValue.phase === "full_time",
      ).at(-1);
      const previous = completionAudit?.previousValue;
      const completed = completionAudit?.newValue;
      const sameClock = (
        left: MatchAuditSnapshot["clock"] | undefined,
        right: MatchAuditSnapshot["clock"] | undefined,
      ): boolean => Boolean(
        left && right
        && left.isRunning === right.isRunning
        && (left.clockStartedAt?.getTime() ?? null) === (right.clockStartedAt?.getTime() ?? null)
        && left.periodElapsedSecondsByPeriod.firstHalf === right.periodElapsedSecondsByPeriod.firstHalf
        && left.periodElapsedSecondsByPeriod.secondHalf === right.periodElapsedSecondsByPeriod.secondHalf
        && left.periodElapsedSecondsByPeriod.extraTimeFirstHalf === right.periodElapsedSecondsByPeriod.extraTimeFirstHalf
        && left.periodElapsedSecondsByPeriod.extraTimeSecondHalf === right.periodElapsedSecondsByPeriod.extraTimeSecondHalf,
      );
      const sameRules = Boolean(previous?.tieBreakingRules && completed?.tieBreakingRules
        && previous.tieBreakingRules.extraTime.isAllowed === completed.tieBreakingRules.extraTime.isAllowed
        && previous.tieBreakingRules.extraTime.durationMinutes === completed.tieBreakingRules.extraTime.durationMinutes
        && previous.tieBreakingRules.penaltyShootout.isAllowed === completed.tieBreakingRules.penaltyShootout.isAllowed);
      const sameShootout = (left: SeasonPenaltyShootout | null | undefined, right: SeasonPenaltyShootout | null | undefined): boolean => {
        if (!left || !right) return !left && !right;
        if (left.status !== right.status || left.homeTeamScore !== right.homeTeamScore || left.awayTeamScore !== right.awayTeamScore || left.kicks.length !== right.kicks.length) return false;
        const leftKicks = [...left.kicks].sort((a, b) => a.sequence - b.sequence);
        const rightKicks = [...right.kicks].sort((a, b) => a.sequence - b.sequence);
        return leftKicks.every((kick, index) => {
          const other = rightKicks[index];
          return Boolean(other
            && kick.sequence === other.sequence
            && String(kick.seasonTeamRef) === String(other.seasonTeamRef)
            && String(kick.playerRef) === String(other.playerRef)
            && kick.result === other.result);
          // Kick subdocument IDs and timestamps are persistence metadata. Mongoose
          // may regenerate or refresh them while embedding the shootout in an audit
          // snapshot. The sequence, team, player and result define the actual kick.
          // Real kick edits after completion remain blocked by eventAuditHistory.
        });
      };
      const latestAudit = current.auditHistory?.at(-1);
      const completionScore = completed?.score;
      const actualHomeScore = current.goals.filter(goal => String(goal.scoringSeasonTeamRef) === String(current.homeSeasonTeamRef)).length;
      const actualAwayScore = current.goals.filter(goal => String(goal.scoringSeasonTeamRef) === String(current.awaySeasonTeamRef)).length;
      if (
        !completionAudit
        || !previous
        || !completed
        || latestAudit !== completionAudit
        || (current.eventAuditHistory ?? []).some(entry => entry.timestamp.getTime() > completionAudit.timestamp.getTime())
        || (current.correctionHistory ?? []).some(entry => entry.correctedAt.getTime() > completionAudit.timestamp.getTime())
        || (completionScore && (completionScore.homeScore !== actualHomeScore || completionScore.awayScore !== actualAwayScore))
        || String(current.winnerSeasonTeamRef ?? "") !== String(completed.winnerSeasonTeamRef ?? "")
        || !sameShootout(current.penaltyShootout, completed.penaltyShootout)
        || !previous.kickoffAt
        || previous.kickoffAt.getTime() !== current.kickoffAt.getTime()
        || (previous.actualStartedAt?.getTime() ?? null) !== (completed.actualStartedAt?.getTime() ?? null)
        || !sameClock(previous.clock, completed.clock)
        || previous.status !== "live"
        || !previous.phase
        || !["regular_full_time", "extra_time_completed", "penalty_shootout_completed"].includes(previous.phase ?? "")
        || previous.actualStartedAt == null
        || !previous.clock
        || previous.clock.isRunning
        || previous.clock.clockStartedAt
        || !completed.clock
        || !sameClock(current.clock, completed.clock)
        || (current.actualStartedAt?.getTime() ?? null) !== (completed.actualStartedAt?.getTime() ?? null)
        || (completed.kickoffAt?.getTime() ?? null) !== current.kickoffAt.getTime()
        || !sameRules
        || previous.tieBreakingRules?.extraTime.isAllowed !== current.tieBreakingRules.extraTime.isAllowed
        || previous.tieBreakingRules?.extraTime.durationMinutes !== current.tieBreakingRules.extraTime.durationMinutes
        || previous.tieBreakingRules?.penaltyShootout.isAllowed !== current.tieBreakingRules.penaltyShootout.isAllowed
      ) {
        throw new AppError("The original Live phase and stopped clock cannot be reliably restored from the completion audit snapshot. Reopening was blocked to protect this match.", 409, "COMPLETED_MATCH_REOPEN_SNAPSHOT_MISSING");
      }
      if (current.stage === "group" && previous.phase !== "regular_full_time") {
        throw new AppError("A group-stage match can only be restored to Regular Full Time. Its completion snapshot is inconsistent.", 409, "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
      }
      if (current.stage !== "group" && current.tieRef && current.legNumber === 1 && previous.phase !== "regular_full_time") {
        throw new AppError("The first leg of a two-legged tie must be restored to Regular Full Time.", 409, "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
      }
      if (previous.phase === "extra_time_completed" && !current.tieBreakingRules.extraTime.isAllowed) {
        throw new AppError("The completion snapshot references Extra Time, but Extra Time is no longer configured for this match.", 409, "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
      }
      if (previous.phase === "penalty_shootout_completed"
        && (!current.tieBreakingRules.penaltyShootout.isAllowed || current.penaltyShootout?.status !== "completed")) {
        throw new AppError("The completion snapshot references a completed Penalty Shootout, but its required shootout record is missing or disabled.", 409, "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
      }
      if (current.tieRef && current.legNumber === 2) {
        const firstLeg = await SeasonMatchModel.findOne({
          seasonRef: existing.seasonRef, tieRef: current.tieRef, legNumber: 1, status: "completed",
        }).session(session).lean<SeasonMatchEntity | null>().exec();
        if (!firstLeg) throw new AppError("The first leg of this two-legged tie is no longer completed. Reopening the deciding leg is blocked.", 409, "COMPLETED_MATCH_REOPEN_TIE_DEPENDENCY");
      }

      const participantIds = [current.homeSeasonTeamRef, current.awaySeasonTeamRef];
      // Use the same live-match guard as normal match start so a venue already
      // occupied by another Live fixture is protected as well as team conflicts.
      await this.assertNoOtherLiveMatch(current, id, session);

      const stageSequence = await getConfiguredKnockoutStageSequence(existing.seasonRef, session);
      if (current.stage !== "group" && !stageSequence.includes(current.stage)) {
        throw new AppError("This knockout stage is no longer configured for the Season. Reopen the fixture only after the configured stage progression has been safely restored.", 409, "COMPLETED_MATCH_REOPEN_STAGE_NOT_CONFIGURED");
      }
      if (current.stage === "group") {
        if (stageSequence.length) {
          const downstream = await SeasonMatchModel.findOne({
            seasonRef: existing.seasonRef,
            stage: { $in: stageSequence },
          }).select("_id stage matchNumber").session(session).lean<{ _id: Types.ObjectId; stage: string; matchNumber: number } | null>().exec();
          if (downstream) {
            throw new AppError("This group-stage result may affect qualification, but knockout fixtures already exist. Remove or safely roll back the dependent knockout fixtures before reopening the group match.", 409, "COMPLETED_MATCH_REOPEN_AFFECTS_KNOCKOUT_PROGRESSION");
          }
        }
      } else {
        const stageIndex = stageSequence.indexOf(current.stage);
        const downstreamStages = stageIndex >= 0 ? stageSequence.slice(stageIndex + 1) : [];
        if (downstreamStages.length) {
          const dependent = await SeasonMatchModel.findOne({
            seasonRef: existing.seasonRef,
            _id: { $ne: current._id },
            stage: { $in: downstreamStages },
            $or: [
              { homeSeasonTeamRef: { $in: participantIds } },
              { awaySeasonTeamRef: { $in: participantIds } },
            ],
          }).select("_id matchNumber stage").session(session)
            .lean<{ _id: Types.ObjectId; matchNumber: number; stage: string } | null>().exec();
          if (dependent) {
            throw new AppError("A later configured knockout fixture already depends on one of this match's teams. Resolve the dependent fixture first before reopening this match.", 409, "COMPLETED_MATCH_REOPEN_AFFECTS_KNOCKOUT_PROGRESSION");
          }
        }
      }
      if (current.tieRef && current.legNumber === 1) {
        const decidingLeg = await SeasonMatchModel.findOne({
          seasonRef: existing.seasonRef,
          tieRef: current.tieRef,
          legNumber: 2,
        }).session(session).lean<SeasonMatchEntity | null>().exec();
        if (decidingLeg && (
          decidingLeg.status !== "scheduled"
          || decidingLeg.actualStartedAt
          || decidingLeg.goals.length > 0
          || (decidingLeg.cards?.length ?? 0) > 0
          || decidingLeg.penaltyShootout
        )) {
          throw new AppError("The deciding leg of this two-legged tie has already started or progressed. Reopen the deciding leg through its permitted workflow before changing the earlier leg.", 409, "COMPLETED_MATCH_REOPEN_TIE_DEPENDENCY");
        }
      }
      if (current.stage === "final") {
        const awards = await SeasonAwardModel.countDocuments({
          seasonRef: existing.seasonRef,
          awardType: { $in: ["champions", "runner_up"] },
          "recipients.seasonTeamRef": { $in: participantIds },
        }).session(session).exec();
        if (awards > 0) {
          throw new AppError("Champion or Runner-up awards are assigned to one of the finalists. Reassign those awards through the award-management workflow before reopening the Final.", 409, "COMPLETED_MATCH_REOPEN_AWARD_CONFLICT");
        }
      }

      let restoreTeam: { _id: Types.ObjectId; status: "registered" | "active"; eliminationReason: string; changedAt: Date; participationHistory: NonNullable<SeasonTeamEntity["participationHistory"]> } | null = null;
      if (current.stage !== "group" && current.winnerSeasonTeamRef) {
        const loserId = getKnockoutLoserToEliminate(current.stage, current.homeSeasonTeamRef, current.awaySeasonTeamRef, current.winnerSeasonTeamRef);
        if (loserId) {
          const loser = await SeasonTeamModel.findOne({ _id: new Types.ObjectId(loserId), seasonRef: existing.seasonRef })
            .session(session).lean<SeasonTeamEntity | null>().exec();
          const lastParticipation = loser?.participationHistory?.at(-1);
          const expectedReason = knockoutEliminationReason(current.stage, current.matchNumber);
          if (!loser || loser.status !== "eliminated" || lastParticipation?.toStatus !== "eliminated"
            || lastParticipation.reason !== expectedReason
            || (lastParticipation.fromStatus !== "registered" && lastParticipation.fromStatus !== "active")) {
            throw new AppError("The eliminated team's latest participation history no longer matches the elimination caused by this match. Its status cannot be safely restored.", 409, "COMPLETED_MATCH_REOPEN_PARTICIPATION_CONFLICT");
          }
          restoreTeam = { _id: loser._id, status: lastParticipation.fromStatus, eliminationReason: expectedReason, changedAt: lastParticipation.changedAt, participationHistory: [...(loser.participationHistory ?? [])] };
        }
      } else if (current.stage !== "group" && !(current.tieRef && current.legNumber === 1)) {
        throw new AppError("The completed knockout match has no recorded winner to validate its participation history.", 409, "COMPLETED_MATCH_REOPEN_WINNER_MISSING");
      }
      const teams = await SeasonTeamModel.find({ _id: { $in: participantIds }, seasonRef: existing.seasonRef })
        .select("_id status").session(session).lean<Array<{ _id: Types.ObjectId; status: string }>>().exec();
      if (teams.length !== 2) throw new AppError("Both participating SeasonTeams must still belong to this Season.", 409, "COMPLETED_MATCH_REOPEN_PARTICIPATION_CONFLICT");
      for (const team of teams) {
        if (restoreTeam && String(team._id) === String(restoreTeam._id)) continue;
        if (team.status !== "registered" && team.status !== "active") {
          throw new AppError("A participating SeasonTeam has since been eliminated, withdrawn or completed. Reopening will not overwrite its participation state.", 409, "COMPLETED_MATCH_REOPEN_PARTICIPATION_CONFLICT");
        }
      }
      const saved = await SeasonMatchModel.findOneAndUpdate(
        {
          _id: current._id,
          seasonRef: existing.seasonRef,
          status: "completed",
          updatedAt: expectedUpdatedAt,
          phase: "full_time",
          tossDecision: null,
          resolution: null,
        },
        {
          $set: {
            status: "live",
            phase: previous.phase,
            actualStartedAt: previous.actualStartedAt,
            clock: previous.clock,
            winnerSeasonTeamRef: null,
            manOfTheMatch: null,
          },
          $push: {
            auditHistory: auditEntry,
            statusHistory: {
              fromStatus: "completed",
              toStatus: "live",
              reason: auditEntry.reason,
              changedBy: auditEntry.actor,
              changedAt: auditEntry.timestamp,
              fromKickoffAt: current.kickoffAt,
              toKickoffAt: current.kickoffAt,
            },
          },
        },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
      if (!saved) throw new AppError("This completed match changed while reopening was being saved. Refresh and try again.", 409, "COMPLETED_MATCH_REOPEN_CONFLICT");

      if (restoreTeam) {
        const restored = await SeasonTeamModel.updateOne(
          {
            _id: restoreTeam._id,
            seasonRef: existing.seasonRef,
            status: "eliminated",
            participationHistory: restoreTeam.participationHistory,
          },
          {
            $set: { status: restoreTeam.status },
            $push: { participationHistory: {
              fromStatus: "eliminated",
              toStatus: restoreTeam.status,
              reason: "Completed Match Reopened: " + (auditEntry.reason ?? "correction"),
              changedAt: auditEntry.timestamp,
            } },
          },
          { session, runValidators: true },
        ).exec();
        if (restored.matchedCount !== 1) {
          throw new AppError("The eliminated SeasonTeam changed while reopening was being saved. Refresh and retry.", 409, "COMPLETED_MATCH_REOPEN_PARTICIPATION_CONFLICT");
        }
      }
      return saved;
    }, false, false);
  }

  async withdrawTossDecision(
    id: string,
    expectedUpdatedAt: Date,
    reason: string,
    actor: Types.ObjectId,
    withdrawnAt: Date,
    auditEntry: MatchAuditHistoryEntry,
  ): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      const current = await SeasonMatchModel.findOne({
        _id: new Types.ObjectId(id),
        seasonRef: existing.seasonRef,
        status: "completed",
        updatedAt: expectedUpdatedAt,
        "tossDecision.decision": "toss",
      }).session(session).lean<SeasonMatchEntity>().exec();
      if (!current) {
        const latest = await SeasonMatchModel.findById(id).session(session).select("status tossDecision updatedAt").lean().exec();
        if (!latest) return null;
        throw new AppError("This Toss decision changed while withdrawal was being prepared. Refresh and try again.", 409, "TOSS_WITHDRAW_CONFLICT");
      }

      const decision = current.tossDecision;
      const lastAudit = current.auditHistory?.at(-1);
      const previousSnapshot = lastAudit?.previousValue;
      const decidedSnapshot = lastAudit?.newValue;
      const sameClock = (
        left: MatchAuditHistoryEntry["previousValue"]["clock"],
        right: MatchAuditHistoryEntry["newValue"]["clock"],
      ): boolean => Boolean(
        left && right
        && left.isRunning === right.isRunning
        && (left.clockStartedAt?.getTime() ?? null) === (right.clockStartedAt?.getTime() ?? null)
        && left.periodElapsedSecondsByPeriod.firstHalf === right.periodElapsedSecondsByPeriod.firstHalf
        && left.periodElapsedSecondsByPeriod.secondHalf === right.periodElapsedSecondsByPeriod.secondHalf
        && left.periodElapsedSecondsByPeriod.extraTimeFirstHalf === right.periodElapsedSecondsByPeriod.extraTimeFirstHalf
        && left.periodElapsedSecondsByPeriod.extraTimeSecondHalf === right.periodElapsedSecondsByPeriod.extraTimeSecondHalf,
      );
      if (
        !decision
        || current.stage === "group"
        || lastAudit?.action !== "toss_decision"
        || lastAudit.reason !== decision.reason
        || previousSnapshot?.status === undefined
        || !["live", "cancelled", "abandoned"].includes(previousSnapshot.status)
        || previousSnapshot.phase === undefined
        || previousSnapshot.actualStartedAt === undefined
        || !previousSnapshot.clock
        || decidedSnapshot?.status !== "completed"
        || decidedSnapshot.phase !== "full_time"
        || String(decidedSnapshot.winnerSeasonTeamRef ?? "") !== String(decision.winnerSeasonTeamRef)
        || String(current.winnerSeasonTeamRef ?? "") !== String(decision.winnerSeasonTeamRef)
        || current.phase !== "full_time"
        || current.resolution !== null
        || !sameClock(current.clock, decidedSnapshot.clock)
        || (current.actualStartedAt?.getTime() ?? null) !== (decidedSnapshot.actualStartedAt?.getTime() ?? null)
        || (decidedSnapshot.tossDecision && (
          String(decidedSnapshot.tossDecision.winnerSeasonTeamRef) !== String(decision.winnerSeasonTeamRef)
          || decidedSnapshot.tossDecision.reason !== decision.reason
        ))
      ) {
        throw new AppError("The saved Toss decision or its original match state cannot be verified from the latest audit entry. Withdrawal was blocked.", 409, "TOSS_WITHDRAW_HISTORY_MISSING");
      }
      const laterEvent = current.eventAuditHistory?.some(entry => entry.timestamp.getTime() > lastAudit.timestamp.getTime());
      const laterCorrection = current.correctionHistory?.some(entry => entry.correctedAt.getTime() > lastAudit.timestamp.getTime());
      const laterStatusChange = current.statusHistory?.some(entry => entry.changedAt.getTime() > lastAudit.timestamp.getTime());
      if (laterEvent || laterCorrection || laterStatusChange) {
        throw new AppError("Match events, corrections or status changes were recorded after the Toss decision. Review the audit history before withdrawing it.", 409, "TOSS_WITHDRAW_MATCH_CHANGED_AFTER_DECISION");
      }

      const participantIds = [current.homeSeasonTeamRef, current.awaySeasonTeamRef];
      const seasonFormat = await SeasonModel.findById(existing.seasonRef)
        .select("knockoutStages thirdPlaceMatchEnabled")
        .session(session)
        .lean<{ knockoutStages?: SeasonMatchEntity["stage"][]; thirdPlaceMatchEnabled?: boolean } | null>()
        .exec();
      if (!seasonFormat) throw new AppError("Season not found.", 404, "SEASON_NOT_FOUND");
      const stageSequence: SeasonMatchEntity["stage"][] = [...(seasonFormat.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"])];
      if (seasonFormat.thirdPlaceMatchEnabled && stageSequence.includes("semi_final") && !stageSequence.includes("third_place")) {
        stageSequence.splice(stageSequence.indexOf("semi_final") + 1, 0, "third_place");
      }
      const currentStageIndex = stageSequence.indexOf(current.stage);
      const downstreamStages = currentStageIndex >= 0 ? stageSequence.slice(currentStageIndex + 1) : [];
      if (downstreamStages.length) {
        const dependent = await SeasonMatchModel.findOne({
          seasonRef: existing.seasonRef,
          _id: { $ne: current._id },
          stage: { $in: downstreamStages },
          $or: [
            { homeSeasonTeamRef: { $in: participantIds } },
            { awaySeasonTeamRef: { $in: participantIds } },
          ],
        }).select("_id matchNumber stage").session(session)
          .lean<{ _id: Types.ObjectId; matchNumber: number; stage: string } | null>().exec();
        if (dependent) {
          throw new AppError("A later knockout fixture already depends on one of this match's teams. Resolve the dependent fixture first before withdrawing the Toss decision.", 409, "TOSS_WITHDRAW_AFFECTS_DOWNSTREAM_FIXTURES");
        }
      }
      if (current.stage === "final") {
        const awards = await SeasonAwardModel.countDocuments({
          seasonRef: existing.seasonRef,
          awardType: { $in: ["champions", "runner_up"] },
          "recipients.seasonTeamRef": { $in: participantIds },
        }).session(session).exec();
        if (awards > 0) {
          throw new AppError("Reassign Champion or Runner-up awards before withdrawing the Final Toss decision.", 409, "TOSS_WITHDRAW_AWARD_CONFLICT");
        }
      }

      const loserId = getKnockoutLoserToEliminate(current.stage, current.homeSeasonTeamRef, current.awaySeasonTeamRef, decision.winnerSeasonTeamRef);
      let restoreLoser: { _id: Types.ObjectId; status: "registered" | "active"; eliminationReason: string } | null = null;
      if (loserId) {
        const eliminationReason = knockoutEliminationReason(current.stage, current.matchNumber) + " Decision: Toss.";
        const loser = await SeasonTeamModel.findOne({ _id: new Types.ObjectId(loserId), seasonRef: existing.seasonRef })
          .session(session).lean<SeasonTeamEntity | null>().exec();
        const lastParticipation = loser?.participationHistory?.at(-1);
        if (
          !loser
          || loser.status !== "eliminated"
          || lastParticipation?.toStatus !== "eliminated"
          || lastParticipation.reason !== eliminationReason
          || (lastParticipation.fromStatus !== "registered" && lastParticipation.fromStatus !== "active")
        ) {
          throw new AppError("The losing SeasonTeam's elimination history has changed. The Toss cannot be safely withdrawn.", 409, "TOSS_WITHDRAW_ELIMINATION_CONFLICT");
        }
        restoreLoser = { _id: loser._id, status: lastParticipation.fromStatus, eliminationReason };
      }

      const seasonLock = await SeasonModel.updateOne(
        { _id: existing.seasonRef, status: "active" },
        { $inc: { matchOperationRevision: 1 } },
        { session },
      ).exec();
      if (seasonLock.matchedCount !== 1) {
        throw new AppError("The Season is no longer Active. Toss decisions can only be withdrawn while the Season is Active.", 409, "SEASON_WRITE_LOCKED");
      }

      let restoredResolution = previousSnapshot.resolution;
      if (restoredResolution === undefined) {
        if (previousSnapshot.status === "cancelled" || previousSnapshot.status === "abandoned") {
          const interruption = current.resolutionHistory?.at(-1);
          if (!interruption || interruption.status !== previousSnapshot.status) {
            throw new AppError("The original committee resolution cannot be reconstructed from the match history. Withdrawal was blocked.", 409, "TOSS_WITHDRAW_HISTORY_MISSING");
          }
          restoredResolution = {
            decision: "pending",
            reason: interruption.reason,
            decidedAt: null,
            decidedBy: null,
            officialResult: null,
            scheduledAt: null,
          };
        } else {
          restoredResolution = null;
        }
      }

      const push: {
        auditHistory: MatchAuditHistoryEntry;
        tossDecisionReopenHistory: { previousDecision: NonNullable<SeasonMatchEntity["tossDecision"]>; reason: string; withdrawnAt: Date; withdrawnBy: Types.ObjectId };
        statusHistory?: SeasonMatchStatusHistoryEntry;
      } = {
        auditHistory: auditEntry,
        tossDecisionReopenHistory: { previousDecision: decision, reason, withdrawnAt, withdrawnBy: actor },
      };
      if (previousSnapshot.status !== current.status) {
        push.statusHistory = {
          fromStatus: current.status,
          toStatus: previousSnapshot.status,
          reason,
          changedBy: actor,
          changedAt: withdrawnAt,
          fromKickoffAt: current.kickoffAt,
          toKickoffAt: current.kickoffAt,
        };
      }
      const saved = await SeasonMatchModel.findOneAndUpdate(
        { _id: current._id, seasonRef: existing.seasonRef, status: "completed", updatedAt: expectedUpdatedAt, "tossDecision.winnerSeasonTeamRef": decision.winnerSeasonTeamRef },
        {
          $set: {
            status: previousSnapshot.status,
            phase: previousSnapshot.phase,
            actualStartedAt: previousSnapshot.actualStartedAt,
            clock: previousSnapshot.clock,
            resolution: restoredResolution,
            winnerSeasonTeamRef: null,
            tossDecision: null,
          },
          $push: push,
        },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
      if (!saved) throw new AppError("This Toss decision changed while the withdrawal was being saved. Refresh and try again.", 409, "TOSS_WITHDRAW_CONFLICT");

      if (restoreLoser) {
        const restored = await SeasonTeamModel.updateOne(
          { _id: restoreLoser._id, seasonRef: existing.seasonRef, status: "eliminated", "participationHistory.reason": restoreLoser.eliminationReason, "participationHistory.toStatus": "eliminated" },
          { $set: { status: restoreLoser.status }, $push: { participationHistory: {
            fromStatus: "eliminated",
            toStatus: restoreLoser.status,
            reason: "Toss decision withdrawn: reversed " + restoreLoser.eliminationReason,
            changedAt: withdrawnAt,
          } } },
          { session, runValidators: true },
        ).exec();
        if (restored.matchedCount !== 1) throw new AppError("The losing SeasonTeam changed while the Toss decision was being withdrawn.", 409, "TOSS_WITHDRAW_ELIMINATION_CONFLICT");
      }
      return saved;
    }, false, false);
  }

  async reopenOfficialResult(
    id: string,
    expectedUpdatedAt: Date,
    reason: string,
    actor: Types.ObjectId,
    reopenedAt: Date,
    auditEntry: MatchAuditHistoryEntry,
  ): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      const current = await SeasonMatchModel.findOne({
        _id: new Types.ObjectId(id),
        seasonRef: existing.seasonRef,
        status: "completed",
        updatedAt: expectedUpdatedAt,
        "resolution.decision": "official_result",
      }).session(session).lean<SeasonMatchEntity>().exec();
      if (!current) {
        const latest = await SeasonMatchModel.findById(id).session(session).select("status resolution.decision").lean().exec();
        if (!latest) return null;
        throw new AppError("This Official Result changed while reopening was being prepared. Refresh and try again.", 409, "OFFICIAL_RESULT_REOPEN_CONFLICT");
      }
      if (current.tossDecision) throw new AppError("A Toss-decided match cannot be reopened through the Official Result workflow.", 409, "MATCH_TOSS_CORRECTION_NOT_ALLOWED");
      const decision = current.resolution;
      if (!decision?.officialResult || !decision.decidedAt || !decision.decidedBy) {
        throw new AppError("The saved Official Result is incomplete and cannot be safely reopened.", 409, "OFFICIAL_RESULT_REOPEN_HISTORY_MISSING");
      }
      const interruption = current.resolutionHistory?.at(-1);
      const lastAudit = current.auditHistory?.at(-1);
      const previousSnapshot = lastAudit?.previousValue;
      if (
        !interruption
        || (interruption.status !== "cancelled" && interruption.status !== "abandoned")
        || !previousSnapshot
        || previousSnapshot.status !== interruption.status
        || !lastAudit
        || lastAudit.action !== "status_change"
        || lastAudit.newValue.status !== "completed"
      ) {
        throw new AppError("The original interrupted match state cannot be verified from its history. Reopening was blocked to protect the match record.", 409, "OFFICIAL_RESULT_REOPEN_HISTORY_MISSING");
      }
      if (!previousSnapshot.clock || previousSnapshot.actualStartedAt === undefined) {
        throw new AppError("The original match clock state is missing from the audit history. Reopening was blocked.", 409, "OFFICIAL_RESULT_REOPEN_HISTORY_MISSING");
      }

      const decidingLeg = current.tieRef && current.legNumber === 1
        ? await SeasonMatchModel.findOne({ seasonRef: existing.seasonRef, tieRef: current.tieRef, legNumber: 2, status: "completed" }).session(session).lean<SeasonMatchEntity | null>().exec()
        : null;
      if (current.tieRef && current.legNumber === 1 && decidingLeg) {
        throw new AppError("This first-leg Official Result cannot be withdrawn after the second leg is completed because that would leave the two-legged tie unresolved.", 409, "OFFICIAL_RESULT_REOPEN_TIE_DEPENDENCY");
      }
      const effectiveWinner = decidingLeg?.winnerSeasonTeamRef ?? current.winnerSeasonTeamRef ?? null;
      let restoreLoser: { _id: Types.ObjectId; status: "registered" | "active"; reason: string } | null = null;
      if (current.stage !== "group" && effectiveWinner) {
        const seasonFormat = await SeasonModel.findById(existing.seasonRef).select("knockoutStages thirdPlaceMatchEnabled").session(session)
          .lean<{ knockoutStages?: SeasonMatchEntity["stage"][]; thirdPlaceMatchEnabled?: boolean } | null>().exec();
        const stageSequence: SeasonMatchEntity["stage"][] = [...(seasonFormat?.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"])];
        if (seasonFormat?.thirdPlaceMatchEnabled && stageSequence.includes("semi_final") && !stageSequence.includes("third_place")) {
          stageSequence.splice(stageSequence.indexOf("semi_final") + 1, 0, "third_place");
        }
        const currentStageIndex = stageSequence.indexOf(current.stage);
        const downstreamStages = currentStageIndex >= 0 ? stageSequence.slice(currentStageIndex + 1) : [];
        if (downstreamStages.length) {
          const participantIds = [current.homeSeasonTeamRef, current.awaySeasonTeamRef];
          const dependent = await SeasonMatchModel.findOne({
            seasonRef: existing.seasonRef,
            _id: { $ne: current._id },
            stage: { $in: downstreamStages },
            $or: [
              { homeSeasonTeamRef: { $in: participantIds } },
              { awaySeasonTeamRef: { $in: participantIds } },
            ],
          }).select("_id matchNumber stage").session(session).lean<{ _id: Types.ObjectId; matchNumber: number; stage: string } | null>().exec();
          if (dependent) {
            throw new AppError(
              "This Official Result cannot be reopened because a later knockout fixture already depends on one of its teams. Resolve or remove the dependent fixture through its own audited workflow first.",
              409,
              "OFFICIAL_RESULT_REOPEN_AFFECTS_DOWNSTREAM_FIXTURES",
            );
          }
        }
        if (current.stage === "final") {
          const awards = await SeasonAwardModel.countDocuments({
            seasonRef: existing.seasonRef,
            awardType: { $in: ["champions", "runner_up"] },
            "recipients.seasonTeamRef": { $in: [current.homeSeasonTeamRef, current.awaySeasonTeamRef] },
          }).session(session).exec();
          if (awards > 0) {
            throw new AppError("The Final Official Result cannot be reopened while Champion or Runner-up awards are assigned. Reassign those awards first.", 409, "OFFICIAL_RESULT_REOPEN_AWARD_CONFLICT");
          }
        }
        const loserId = getKnockoutLoserToEliminate(current.stage, current.homeSeasonTeamRef, current.awaySeasonTeamRef, effectiveWinner);
        if (loserId) {
          const eliminationReason = knockoutEliminationReason(current.stage, decidingLeg?.matchNumber ?? current.matchNumber);
          const loser = await SeasonTeamModel.findOne({
            _id: new Types.ObjectId(loserId),
            seasonRef: existing.seasonRef,
          }).session(session).lean<SeasonTeamEntity | null>().exec();
          if (!loser) throw new AppError("The eliminated SeasonTeam no longer belongs to this Season.", 409, "SEASON_TEAM_NOT_FOUND");
          const lastParticipation = loser.participationHistory?.at(-1);
          if (
            loser.status !== "eliminated"
            || lastParticipation?.toStatus !== "eliminated"
            || lastParticipation.reason !== eliminationReason
            || (lastParticipation.fromStatus !== "registered" && lastParticipation.fromStatus !== "active")
          ) {
            throw new AppError("The previous knockout elimination history has changed. This Official Result cannot be safely reopened.", 409, "OFFICIAL_RESULT_REOPEN_ELIMINATION_CONFLICT");
          }
          restoreLoser = { _id: loser._id, status: lastParticipation.fromStatus, reason: eliminationReason };
        }
      }

      const seasonLock = await SeasonModel.updateOne(
        { _id: existing.seasonRef, status: "active" },
        { $inc: { matchOperationRevision: 1 } },
        { session },
      ).exec();
      if (seasonLock.matchedCount !== 1) throw new AppError("Completed or archived seasons are read-only. Reopen the result only while the Season is Active.", 409, "SEASON_WRITE_LOCKED");

      const saved = await SeasonMatchModel.findOneAndUpdate(
        { _id: current._id, seasonRef: existing.seasonRef, status: "completed", updatedAt: expectedUpdatedAt, "resolution.decision": "official_result" },
        {
          $set: {
            status: interruption.status,
            phase: previousSnapshot.phase ?? null,
            actualStartedAt: previousSnapshot.actualStartedAt,
            clock: previousSnapshot.clock,
            winnerSeasonTeamRef: null,
            resolution: {
              decision: "pending",
              reason: interruption.reason,
              decidedAt: null,
              decidedBy: null,
              officialResult: null,
              scheduledAt: null,
            },
          },
          $push: {
            auditHistory: auditEntry,
            officialResultReopenHistory: {
              previousDecision: {
                reason: decision.reason,
                decidedAt: decision.decidedAt,
                decidedBy: decision.decidedBy,
                officialResult: decision.officialResult,
              },
              reason,
              reopenedAt,
              reopenedBy: actor,
            },
            statusHistory: {
              fromStatus: "completed",
              toStatus: interruption.status,
              reason,
              changedBy: actor,
              changedAt: reopenedAt,
              fromKickoffAt: current.kickoffAt,
              toKickoffAt: current.kickoffAt,
            },
          },
        },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
      if (!saved) throw new AppError("This Official Result changed while reopening was being saved. Refresh and try again.", 409, "OFFICIAL_RESULT_REOPEN_CONFLICT");

      if (decidingLeg && effectiveWinner) {
        const tieAudit: MatchAuditHistoryEntry = {
          ...auditEntry,
          previousValue: { ...auditEntry.previousValue, status: "completed", winnerSeasonTeamRef: effectiveWinner },
          newValue: { ...auditEntry.newValue, status: "completed", winnerSeasonTeamRef: null },
        };
        const tieSaved = await SeasonMatchModel.findOneAndUpdate(
          { _id: decidingLeg._id, seasonRef: existing.seasonRef, tieRef: current.tieRef, legNumber: 2, status: "completed", winnerSeasonTeamRef: effectiveWinner },
          { $set: { winnerSeasonTeamRef: null }, $push: { auditHistory: tieAudit } },
          { session, runValidators: true },
        ).exec();
        if (!tieSaved) throw new AppError("The deciding leg changed while the earlier Official Result was being withdrawn.", 409, "OFFICIAL_RESULT_REOPEN_CONFLICT");
      }

      if (restoreLoser) {
        const restored = await SeasonTeamModel.updateOne(
          { _id: restoreLoser._id, seasonRef: existing.seasonRef, status: "eliminated" },
          {
            $set: { status: restoreLoser.status },
            $push: { participationHistory: {
              fromStatus: "eliminated",
              toStatus: restoreLoser.status,
              reason: "Official Result reopened: reversed " + restoreLoser.reason,
              changedAt: reopenedAt,
            } },
          },
          { session, runValidators: true },
        ).exec();
        if (restored.matchedCount !== 1) throw new AppError("The eliminated SeasonTeam changed while reopening the Official Result.", 409, "SEASON_TEAM_STATUS_CONFLICT");
      }
      return saved;
    }, true, false);
  }

  async reopenVoidedMatch(
    id: string,
    expectedUpdatedAt: Date,
    reason: string,
    actor: Types.ObjectId,
    reopenedAt: Date,
    auditEntry: MatchAuditHistoryEntry,
  ): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      const current = await SeasonMatchModel.findOne({
        _id: new Types.ObjectId(id),
        seasonRef: existing.seasonRef,
        stage: "group",
        status: { $in: ["cancelled", "abandoned"] },
        updatedAt: expectedUpdatedAt,
        "resolution.decision": "void",
      }).session(session).lean<SeasonMatchEntity>().exec();
      if (!current) {
        const latest = await SeasonMatchModel.findById(id).session(session).select("status resolution.decision updatedAt").lean().exec();
        if (!latest) return null;
        throw new AppError("This Voided Match changed while reopening was being prepared. Refresh and try again.", 409, "VOID_REOPEN_CONFLICT");
      }
      const decision = current.resolution;
      if (!decision?.decidedAt || !decision.decidedBy || decision.officialResult || current.winnerSeasonTeamRef || current.tossDecision) {
        throw new AppError("The saved Void decision is incomplete or conflicts with a match winner. Reopening was blocked.", 409, "VOID_REOPEN_HISTORY_MISSING");
      }
      const interruption = current.resolutionHistory?.at(-1);
      const lastAudit = current.auditHistory?.at(-1);
      const previousSnapshot = lastAudit?.previousValue;
      const nextSnapshot = lastAudit?.newValue;
      const sameClock = (left: MatchAuditHistoryEntry["previousValue"]["clock"], right: MatchAuditHistoryEntry["newValue"]["clock"]) => Boolean(
        left && right
        && left.isRunning === right.isRunning
        && (left.clockStartedAt?.getTime() ?? null) === (right.clockStartedAt?.getTime() ?? null)
        && left.periodElapsedSecondsByPeriod.firstHalf === right.periodElapsedSecondsByPeriod.firstHalf
        && left.periodElapsedSecondsByPeriod.secondHalf === right.periodElapsedSecondsByPeriod.secondHalf
        && left.periodElapsedSecondsByPeriod.extraTimeFirstHalf === right.periodElapsedSecondsByPeriod.extraTimeFirstHalf
        && left.periodElapsedSecondsByPeriod.extraTimeSecondHalf === right.periodElapsedSecondsByPeriod.extraTimeSecondHalf,
      );
      if (
        !interruption
        || interruption.status !== current.status
        || lastAudit?.action !== "status_change"
        || lastAudit.reason !== decision.reason
        || previousSnapshot?.status !== current.status
        || nextSnapshot?.status !== current.status
        || previousSnapshot.phase !== nextSnapshot.phase
        || (previousSnapshot.actualStartedAt?.getTime() ?? null) !== (nextSnapshot.actualStartedAt?.getTime() ?? null)
        || !sameClock(previousSnapshot.clock, nextSnapshot.clock)
        || !previousSnapshot.clock
        || previousSnapshot.actualStartedAt === undefined
        || current.phase !== nextSnapshot.phase
        || (current.actualStartedAt?.getTime() ?? null) !== (nextSnapshot.actualStartedAt?.getTime() ?? null)
        || !sameClock(current.clock, nextSnapshot.clock)
      ) {
        throw new AppError("The original interrupted match state cannot be verified from its Void audit history. Reopening was blocked to protect the fixture.", 409, "VOID_REOPEN_HISTORY_MISSING");
      }
      const laterEvent = current.eventAuditHistory?.some((entry) => entry.timestamp.getTime() > lastAudit.timestamp.getTime());
      const laterCorrection = current.correctionHistory?.some((entry) => entry.correctedAt.getTime() > lastAudit.timestamp.getTime());
      if (laterEvent || laterCorrection) {
        throw new AppError("Match events or corrections changed after the Void decision. Review the event audit trail before reopening this fixture.", 409, "VOID_REOPEN_MATCH_CHANGED_AFTER_DECISION");
      }

      const participantIds = [current.homeSeasonTeamRef, current.awaySeasonTeamRef];
      const [teams, dependentFixture, awards] = await Promise.all([
        SeasonTeamModel.find({ _id: { $in: participantIds }, seasonRef: existing.seasonRef }).select("_id status").session(session).lean<Array<{ _id: Types.ObjectId; status: string }>>().exec(),
        SeasonMatchModel.findOne({
          seasonRef: existing.seasonRef,
          _id: { $ne: current._id },
          stage: { $ne: "group" },
          $or: [
            { homeSeasonTeamRef: { $in: participantIds } },
            { awaySeasonTeamRef: { $in: participantIds } },
          ],
        }).select("_id matchNumber stage").session(session).lean<{ _id: Types.ObjectId; matchNumber: number; stage: string } | null>().exec(),
        SeasonAwardModel.countDocuments({
          seasonRef: existing.seasonRef,
          awardType: { $in: ["champions", "runner_up"] },
          "recipients.seasonTeamRef": { $in: participantIds },
        }).session(session).exec(),
      ]);
      if (teams.length !== 2 || teams.some((team) => team.status !== "active" && team.status !== "registered")) {
        throw new AppError("A participating SeasonTeam has been eliminated, withdrawn or otherwise changed. Reopening will not restore or overwrite team participation state.", 409, "VOID_REOPEN_PARTICIPATION_CONFLICT");
      }
      if (dependentFixture) {
        throw new AppError("This group fixture cannot be reopened because a knockout fixture already uses one of its teams. Use the existing group-stage rollback workflow and remove dependent knockout fixtures before reopening it.", 409, "VOID_REOPEN_AFFECTS_DOWNSTREAM_FIXTURES");
      }
      if (awards > 0) {
        throw new AppError("This fixture cannot be reopened while Champion or Runner-up awards are assigned to its participating teams. Reassign those awards first.", 409, "VOID_REOPEN_AWARD_CONFLICT");
      }

      const seasonLock = await SeasonModel.updateOne(
        { _id: existing.seasonRef, status: "active", isGroupStageCompleted: { $ne: true } },
        { $inc: { matchOperationRevision: 1 } },
        { session },
      ).exec();
      if (seasonLock.matchedCount !== 1) {
        throw new AppError("The group stage is finalized or the Season is no longer Active. Reopen the group stage through its safe rollback workflow before reopening this Voided Match.", 409, "GROUP_STAGE_ALREADY_COMPLETED");
      }

      const saved = await SeasonMatchModel.findOneAndUpdate(
        { _id: current._id, seasonRef: existing.seasonRef, stage: "group", status: current.status, updatedAt: expectedUpdatedAt, "resolution.decision": "void" },
        {
          $set: {
            status: interruption.status,
            phase: previousSnapshot.phase ?? null,
            actualStartedAt: previousSnapshot.actualStartedAt,
            clock: previousSnapshot.clock,
            penaltyShootout: previousSnapshot.penaltyShootout ?? null,
            winnerSeasonTeamRef: null,
            resolution: { decision: "pending", reason: interruption.reason, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
          },
          $push: {
            auditHistory: auditEntry,
            voidReopenHistory: { previousDecision: { reason: decision.reason, decidedAt: decision.decidedAt, decidedBy: decision.decidedBy }, reason, reopenedAt, reopenedBy: actor },
          },
        },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
      if (!saved) throw new AppError("This Voided Match changed while reopening was being saved. Refresh and try again.", 409, "VOID_REOPEN_CONFLICT");
      return saved;
    }, true, false);
  }

  async correctCompletedMatch(id: string, expectedUpdatedAt: Date, goals: SeasonMatchFields["goals"], cards: NonNullable<SeasonMatchFields["cards"]>, penaltyShootout: SeasonMatchFields["penaltyShootout"], winnerSeasonTeamRef: Types.ObjectId | null, historyEntry: import("./seasonMatch.types.js").SeasonMatchCorrectionHistoryEntry, auditEntry?: MatchAuditHistoryEntry, eventAuditEntries: MatchEventAuditHistoryEntry[] = [], tieWinnerUpdate?: { tieRef: Types.ObjectId; decidingLegId: Types.ObjectId; previousWinnerSeasonTeamRef: Types.ObjectId | null; winnerSeasonTeamRef: Types.ObjectId | null; eliminationReason: string }, onFieldPenaltyEvents?: NonNullable<SeasonMatchFields["onFieldPenaltyEvents"]>): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      const filter = { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, status: "completed" as const, updatedAt: expectedUpdatedAt };
      const current = await SeasonMatchModel.findOne(filter).session(session).lean<SeasonMatchEntity>().exec();
      if (!current) {
        const latest = await SeasonMatchModel.findById(id).session(session).select("status").lean<{ status: string }>().exec();
        if (!latest) return null;
        throw new AppError("This completed match changed while the correction was being prepared. Refresh and try again.", 409, "MATCH_CORRECTION_CONFLICT");
      }
      if (current.tossDecision) throw new AppError("This match was decided by Toss. Ordinary score and goal-event correction is disabled; a separate audited Toss-correction workflow is required.", 409, "MATCH_TOSS_CORRECTION_NOT_ALLOWED");

      const previousEffectiveWinner = tieWinnerUpdate?.previousWinnerSeasonTeamRef ?? current.winnerSeasonTeamRef ?? null;
      const nextEffectiveWinner = tieWinnerUpdate ? tieWinnerUpdate.winnerSeasonTeamRef : winnerSeasonTeamRef;
      const correctionChangesWinner = current.stage !== "group"
        && String(previousEffectiveWinner ?? "") !== String(nextEffectiveWinner ?? "");
      let restoreTeam: { _id: Types.ObjectId; status: "registered" | "active"; reason: string } | null = null;
      let eliminateTeam: { _id: Types.ObjectId; fromStatus: "registered" | "active"; reason: string } | null = null;
      if (correctionChangesWinner) {
        const seasonFormat = await SeasonModel.findById(existing.seasonRef).select("knockoutStages thirdPlaceMatchEnabled").session(session)
          .lean<{ knockoutStages?: SeasonMatchEntity["stage"][]; thirdPlaceMatchEnabled?: boolean } | null>().exec();
        const stageSequence: SeasonMatchEntity["stage"][] = [...(seasonFormat?.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"])];
        if (seasonFormat?.thirdPlaceMatchEnabled && stageSequence.includes("semi_final") && !stageSequence.includes("third_place")) {
          stageSequence.splice(stageSequence.indexOf("semi_final") + 1, 0, "third_place");
        }
        const currentStageIndex = stageSequence.indexOf(current.stage);
        const downstreamStages = currentStageIndex >= 0 ? stageSequence.slice(currentStageIndex + 1) : [];
        if (downstreamStages.length) {
          const participantIds = [current.homeSeasonTeamRef, current.awaySeasonTeamRef];
          const dependent = await SeasonMatchModel.findOne({
            seasonRef: existing.seasonRef,
            _id: { $ne: current._id },
            stage: { $in: downstreamStages },
            $or: [
              { homeSeasonTeamRef: { $in: participantIds } },
              { awaySeasonTeamRef: { $in: participantIds } },
            ],
          }).select("_id matchNumber stage").session(session).lean<{ _id: Types.ObjectId; matchNumber: number; stage: string } | null>().exec();
          if (dependent) {
            throw new AppError(
              "This result cannot be changed because a later knockout fixture already depends on one of its participants. Correct or remove the dependent fixture first.",
              409,
              "MATCH_CORRECTION_AFFECTS_DOWNSTREAM_FIXTURES",
            );
          }
        }

        if (current.stage === "final") {
          const awards = await SeasonAwardModel.countDocuments({
            seasonRef: existing.seasonRef,
            awardType: { $in: ["champions", "runner_up"] },
            "recipients.seasonTeamRef": { $in: [current.homeSeasonTeamRef, current.awaySeasonTeamRef] },
          }).session(session).exec();
          if (awards > 0) {
            throw new AppError(
              "The Final winner cannot be changed while Champion or Runner-up awards are assigned. Reassign those awards before correcting the result.",
              409,
              "MATCH_CORRECTION_AWARD_CONFLICT",
            );
          }
        }

        const reason = tieWinnerUpdate?.eliminationReason ?? knockoutEliminationReason(current.stage, current.matchNumber);
        const oldLoserId = previousEffectiveWinner
          ? getKnockoutLoserToEliminate(current.stage, current.homeSeasonTeamRef, current.awaySeasonTeamRef, previousEffectiveWinner)
          : null;
        const newLoserId = nextEffectiveWinner
          ? getKnockoutLoserToEliminate(current.stage, current.homeSeasonTeamRef, current.awaySeasonTeamRef, nextEffectiveWinner)
          : null;

        if (oldLoserId && oldLoserId !== newLoserId) {
          const oldLoser = await SeasonTeamModel.findOne({ _id: new Types.ObjectId(oldLoserId), seasonRef: existing.seasonRef })
            .session(session).lean<SeasonTeamEntity | null>().exec();
          if (!oldLoser) throw new AppError("The previously eliminated SeasonTeam no longer belongs to this Season.", 409, "SEASON_TEAM_NOT_FOUND");
          const lastHistory = oldLoser.participationHistory?.at(-1);
          if (oldLoser.status === "eliminated" && lastHistory?.toStatus === "eliminated" && lastHistory.reason === reason) {
            if (lastHistory.fromStatus !== "registered" && lastHistory.fromStatus !== "active") {
              throw new AppError("The previous elimination history cannot be safely reversed.", 409, "MATCH_CORRECTION_ELIMINATION_HISTORY_CONFLICT");
            }
            restoreTeam = { _id: oldLoser._id, status: lastHistory.fromStatus, reason };
          } else if (oldLoser.status === "eliminated") {
            throw new AppError("The previous losing team's elimination history has since changed. This result cannot be safely corrected.", 409, "MATCH_CORRECTION_ELIMINATION_HISTORY_CONFLICT");
          }
        }

        if (newLoserId && newLoserId !== oldLoserId) {
          const newLoser = await SeasonTeamModel.findOne({ _id: new Types.ObjectId(newLoserId), seasonRef: existing.seasonRef })
            .session(session).lean<SeasonTeamEntity | null>().exec();
          if (!newLoser) throw new AppError("The corrected losing SeasonTeam does not belong to this Season.", 409, "SEASON_TEAM_NOT_FOUND");
          if (newLoser.status === "registered" || newLoser.status === "active") {
            eliminateTeam = { _id: newLoser._id, fromStatus: newLoser.status, reason };
          } else {
            throw new AppError("The newly determined losing SeasonTeam is not eligible to be eliminated.", 409, "SEASON_TEAM_NOT_ELIGIBLE");
          }
        }
      }

      // Serialize result corrections in the same Season transaction as the
      // Match and SeasonTeam writes below.
      const seasonLock = await SeasonModel.updateOne(
        { _id: existing.seasonRef, status: "active" },
        { $inc: { matchOperationRevision: 1 } },
        { session },
      ).exec();
      if (seasonLock.matchedCount !== 1) throw new AppError("Completed or archived seasons are read-only.", 409, "SEASON_WRITE_LOCKED");

      const saved = await SeasonMatchModel.findOneAndUpdate(filter, { $set: { goals, cards, onFieldPenaltyEvents: onFieldPenaltyEvents ?? current.onFieldPenaltyEvents ?? [], penaltyShootout, winnerSeasonTeamRef }, $push: {
        correctionHistory: historyEntry,
        ...(auditEntry ? { auditHistory: auditEntry } : {}),
        ...(eventAuditEntries.length ? { eventAuditHistory: { $each: eventAuditEntries } } : {}),
      } }, { session, returnDocument: "after", runValidators: true }).lean<SeasonMatchEntity>().exec();
      if (!saved) throw new AppError("This completed match changed while the correction was being saved. Refresh and try again.", 409, "MATCH_CORRECTION_CONFLICT");

      if (tieWinnerUpdate && String(tieWinnerUpdate.previousWinnerSeasonTeamRef ?? "") !== String(tieWinnerUpdate.winnerSeasonTeamRef ?? "")) {
        if (!auditEntry) throw new AppError("An audited correction is required to update the knockout tie winner.", 409, "MATCH_CORRECTION_AUDIT_REQUIRED");
        const tieAudit: MatchAuditHistoryEntry = {
          ...auditEntry,
          previousValue: { ...auditEntry.previousValue, winnerSeasonTeamRef: tieWinnerUpdate.previousWinnerSeasonTeamRef },
          newValue: { ...auditEntry.newValue, winnerSeasonTeamRef: tieWinnerUpdate.winnerSeasonTeamRef },
        };
        const tieSaved = await SeasonMatchModel.findOneAndUpdate(
          { _id: tieWinnerUpdate.decidingLegId, seasonRef: existing.seasonRef, tieRef: tieWinnerUpdate.tieRef, legNumber: 2, status: "completed", winnerSeasonTeamRef: tieWinnerUpdate.previousWinnerSeasonTeamRef },
          { $set: { winnerSeasonTeamRef: tieWinnerUpdate.winnerSeasonTeamRef }, $push: { auditHistory: tieAudit } },
          { session, returnDocument: "after", runValidators: true },
        ).lean<SeasonMatchEntity | null>().exec();
        if (!tieSaved) throw new AppError("The deciding leg changed while the earlier-leg correction was being saved. Refresh and try again.", 409, "MATCH_CORRECTION_CONFLICT");
      }

      if (restoreTeam) {
        const result = await SeasonTeamModel.updateOne(
          { _id: restoreTeam._id, seasonRef: existing.seasonRef, status: "eliminated" },
          {
            $set: { status: restoreTeam.status },
            $push: { participationHistory: {
              fromStatus: "eliminated",
              toStatus: restoreTeam.status,
              reason: "Knockout result correction: reversed " + restoreTeam.reason,
              changedAt: historyEntry.correctedAt,
            } },
          },
          { session, runValidators: true },
        ).exec();
        if (result.matchedCount !== 1) throw new AppError("The previous losing SeasonTeam changed while the result correction was being saved.", 409, "SEASON_TEAM_STATUS_CONFLICT");
      }
      if (eliminateTeam) {
        const result = await SeasonTeamModel.updateOne(
          { _id: eliminateTeam._id, seasonRef: existing.seasonRef, status: eliminateTeam.fromStatus },
          {
            $set: { status: "eliminated" },
            $push: { participationHistory: {
              fromStatus: eliminateTeam.fromStatus,
              toStatus: "eliminated",
              reason: eliminateTeam.reason,
              changedAt: historyEntry.correctedAt,
            } },
          },
          { session, runValidators: true },
        ).exec();
        if (result.matchedCount !== 1) throw new AppError("The corrected losing SeasonTeam changed while the result correction was being saved.", 409, "SEASON_TEAM_STATUS_CONFLICT");
      }
      return saved;
    }, true, false);
  }

  async delete(id: string): Promise<boolean> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return false;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      const current = await SeasonMatchModel.findOne({
        _id: new Types.ObjectId(id),
        seasonRef: existing.seasonRef,
      }).session(session).lean<SeasonMatchEntity>().exec();
      if (!current) return false;
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      if (hasRecordedMatchIncidents(current)) {
        throw new AppError(
          "This match cannot be deleted because it contains recorded goals, cards or penalty-shootout events. Remove or preserve the incident history before deleting the fixture.",
          409,
          "MATCH_HAS_EVENTS",
        );
      }
      const result = await SeasonMatchModel.deleteOne({
        _id: new Types.ObjectId(id),
        seasonRef: existing.seasonRef,
        goals: { $size: 0 },
        $and: [
          { $or: [{ cards: { $exists: false } }, { cards: { $size: 0 } }] },
          { $or: [{ penaltyShootout: null }, { penaltyShootout: { $exists: false } }, { "penaltyShootout.kicks": { $size: 0 } }] },
          { $or: [{ correctionHistory: { $exists: false } }, { correctionHistory: { $size: 0 } }] },
        ],
      }).session(session).exec();
      if (result.deletedCount !== 1) {
        throw new AppError("This match changed while deletion was being processed. Refresh and check its incident history.", 409, "MATCH_DELETE_CONFLICT");
      }
      return true;
    });
  }


  async appendGoalWithWinner(id: string, goal: SeasonMatchFields["goals"][number], winnerSeasonTeamRef: Types.ObjectId | null, expectedUpdatedAt: Date, auditEntry: MatchEventAuditHistoryEntry): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, $or: [{ status: "live" }, { status: "abandoned", "resolution.decision": { $in: ["pending", "resume"] } }, { status: "cancelled", "resolution.decision": "pending" }], updatedAt: expectedUpdatedAt },
        { $push: { goals: goal, eventAuditHistory: auditEntry }, $set: { winnerSeasonTeamRef } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

  async updateGoalWithWinner(id: string, goalId: string, goal: SeasonMatchFields["goals"][number], winnerSeasonTeamRef: Types.ObjectId | null, expectedUpdatedAt: Date, auditEntry: MatchEventAuditHistoryEntry): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, $or: [{ status: "live" }, { status: "abandoned", "resolution.decision": { $in: ["pending", "resume"] } }, { status: "cancelled", "resolution.decision": "pending" }], updatedAt: expectedUpdatedAt, "goals._id": new Types.ObjectId(goalId) },
        { $set: { "goals.$": goal, winnerSeasonTeamRef }, $push: { eventAuditHistory: auditEntry } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

  async removeGoalWithWinner(id: string, goalId: string, winnerSeasonTeamRef: Types.ObjectId | null, expectedUpdatedAt: Date, auditEntry: MatchEventAuditHistoryEntry): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, $or: [{ status: "live" }, { status: "abandoned", "resolution.decision": { $in: ["pending", "resume"] } }, { status: "cancelled", "resolution.decision": "pending" }], updatedAt: expectedUpdatedAt, "goals._id": new Types.ObjectId(goalId) },
        { $pull: { goals: { _id: new Types.ObjectId(goalId) } }, $set: { winnerSeasonTeamRef }, $push: { eventAuditHistory: auditEntry } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }
  async appendGoal(id: string, goal: SeasonMatchFields["goals"][number]): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef },
        { $push: { goals: goal } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

  async updateGoal(id: string, goalId: string, goal: SeasonMatchFields["goals"][number]): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, "goals._id": new Types.ObjectId(goalId) },
        { $set: { "goals.$": goal } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

  async removeGoal(id: string, goalId: string): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef },
        { $pull: { goals: { _id: new Types.ObjectId(goalId) } } },
        { session, returnDocument: "after" },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }
  async reopenShootout(
    id: string,
    expectedUpdatedAt: Date,
    shootout: SeasonPenaltyShootout,
    auditEntry: MatchAuditHistoryEntry,
    restoreSeasonTeamId: string | null,
    eliminationReason: string | null,
  ): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      const current = await SeasonMatchModel.findOne({
        _id: new Types.ObjectId(id),
        seasonRef: existing.seasonRef,
        status: "live",
        phase: { $in: ["penalty_shootout", "penalty_shootout_completed"] },
        "penaltyShootout.status": "completed",
        "tieBreakingRules.penaltyShootout.isAllowed": true,
        updatedAt: expectedUpdatedAt,
        resolution: null,
        tossDecision: null,
      }).session(session).lean<SeasonMatchEntity>().exec();
      if (!current) {
        const latest = await SeasonMatchModel.findById(id).session(session).select("_id").lean().exec();
        if (!latest) return null;
        throw new AppError("This completed shootout changed before it could be reopened. Refresh and try again.", 409, "SHOOTOUT_REOPEN_CONFLICT");
      }
      await this.assertNoOtherLiveMatch(current, id, session);
      const participantIds = [current.homeSeasonTeamRef, current.awaySeasonTeamRef];
      const stageSequence = await getConfiguredKnockoutStageSequence(existing.seasonRef, session);
      const currentStageIndex = stageSequence.indexOf(current.stage);
      const downstreamStages = currentStageIndex >= 0 ? stageSequence.slice(currentStageIndex + 1) : [];
      if (downstreamStages.length) {
        const dependent = await SeasonMatchModel.findOne({
          seasonRef: existing.seasonRef,
          _id: { $ne: current._id },
          stage: { $in: downstreamStages },
          $or: [
            { homeSeasonTeamRef: { $in: participantIds } },
            { awaySeasonTeamRef: { $in: participantIds } },
          ],
        }).select("_id matchNumber stage").session(session)
          .lean<{ _id: Types.ObjectId; matchNumber: number; stage: string } | null>().exec();
        if (dependent) {
          throw new AppError("A later configured knockout fixture already references one of this match's teams. Resolve the dependent fixture before reopening the shootout.", 409, "SHOOTOUT_REOPEN_PROGRESSION_CONFLICT");
        }
      }
      const teams = await SeasonTeamModel.find({ _id: { $in: participantIds }, seasonRef: existing.seasonRef })
        .select("_id status participationHistory").session(session)
        .lean<Array<{ _id: Types.ObjectId; status: string; participationHistory?: Array<{ fromStatus: string; toStatus: string; reason: string }> }>>().exec();
      if (teams.length !== 2) throw new AppError("Both participating SeasonTeams must still belong to this Season.", 409, "SHOOTOUT_REOPEN_PROGRESSION_CONFLICT");
      for (const team of teams) {
        const teamId = String(team._id);
        if (teamId === restoreSeasonTeamId && eliminationReason) {
          const last = team.participationHistory?.at(-1);
          if (team.status === "eliminated" && last?.toStatus === "eliminated" && last.reason === eliminationReason
            && (last.fromStatus === "registered" || last.fromStatus === "active")) {
            const changed = await SeasonTeamModel.updateOne(
              { _id: team._id, seasonRef: existing.seasonRef, status: "eliminated" },
              { $set: { status: last.fromStatus }, $push: { participationHistory: {
                fromStatus: "eliminated", toStatus: last.fromStatus,
                reason: "Penalty Shootout Reopened: " + (auditEntry.reason ?? "correction"),
                changedAt: auditEntry.timestamp,
              } } },
              { session, runValidators: true },
            ).exec();
            if (changed.matchedCount !== 1) throw new AppError("The eliminated SeasonTeam changed during shootout reopening. Refresh and retry.", 409, "SEASON_TEAM_STATUS_CONFLICT");
          } else if (team.status !== "registered" && team.status !== "active") {
            throw new AppError("The previously eliminated team has since changed participation state. The shootout cannot be safely reopened.", 409, "SHOOTOUT_REOPEN_PROGRESSION_CONFLICT");
          }
        } else if (team.status !== "registered" && team.status !== "active") {
          throw new AppError("The other participating team has since changed participation state. The shootout cannot be safely reopened.", 409, "SHOOTOUT_REOPEN_PROGRESSION_CONFLICT");
        }
      }
      const update = {
        $set: {
          status: "live",
          phase: "penalty_shootout",
          penaltyShootout: shootout,
          winnerSeasonTeamRef: null,
          "clock.isRunning": false,
          "clock.clockStartedAt": null,
        },
        $push: {
          auditHistory: auditEntry,
        },
      };
      const saved = await SeasonMatchModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          seasonRef: existing.seasonRef,
          updatedAt: expectedUpdatedAt,
          status: current.status,
          phase: current.phase,
        },
        update,
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
      if (!saved) throw new AppError("This Match changed during shootout reopening. Refresh and retry.", 409, "SHOOTOUT_REOPEN_CONFLICT");
      return saved;
    }, false, false);
  }

  async savePendingShootoutKickMutation(id: string, expectedUpdatedAt: Date, shootout: SeasonPenaltyShootout, auditEntries: MatchEventAuditHistoryEntry[], kickId?: string): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      const filter: Record<string, unknown> = {
        _id: new Types.ObjectId(id), seasonRef: existing.seasonRef,
        status: "live", phase: "penalty_shootout",
        "tieBreakingRules.penaltyShootout.isAllowed": true, updatedAt: expectedUpdatedAt,
        $or: [{ "penaltyShootout.status": "pending" }, { penaltyShootout: null }, { penaltyShootout: { $exists: false } }],
      };
      if (kickId) filter["penaltyShootout.kicks._id"] = new Types.ObjectId(kickId);
      return SeasonMatchModel.findOneAndUpdate(
        filter, { $set: { penaltyShootout: shootout }, $push: { eventAuditHistory: { $each: auditEntries } } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

  async appendCard(id: string, card: import("./seasonMatch.types.js").SeasonMatchCardFields, expectedUpdatedAt: Date, auditEntry: MatchEventAuditHistoryEntry): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, $or: [{ status: "live" }, { status: "abandoned", "resolution.decision": { $in: ["pending", "resume"] } }, { status: "cancelled", "resolution.decision": "pending" }], updatedAt: expectedUpdatedAt },
        { $push: { cards: card, eventAuditHistory: auditEntry } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

  async updateCard(id: string, cardId: string, card: import("./seasonMatch.types.js").SeasonMatchCardFields, expectedUpdatedAt: Date, auditEntry: MatchEventAuditHistoryEntry): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, $or: [{ status: "live" }, { status: "abandoned", "resolution.decision": { $in: ["pending", "resume"] } }, { status: "cancelled", "resolution.decision": "pending" }], updatedAt: expectedUpdatedAt, "cards._id": new Types.ObjectId(cardId) },
        { $set: { "cards.$": card }, $push: { eventAuditHistory: auditEntry } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

  async removeCard(id: string, cardId: string, expectedUpdatedAt: Date, auditEntry: MatchEventAuditHistoryEntry): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, $or: [{ status: "live" }, { status: "abandoned", "resolution.decision": { $in: ["pending", "resume"] } }, { status: "cancelled", "resolution.decision": "pending" }], updatedAt: expectedUpdatedAt, "cards._id": new Types.ObjectId(cardId) },
        { $pull: { cards: { _id: new Types.ObjectId(cardId) } }, $push: { eventAuditHistory: auditEntry } },
        { session, returnDocument: "after" },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

  async appendOnFieldPenaltyEvent(id: string, event: SeasonOnFieldPenaltyFields, expectedUpdatedAt: Date, auditEntry: MatchEventAuditHistoryEntry): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, $or: [{ status: "live" }, { status: "abandoned", "resolution.decision": { $in: ["pending", "resume"] } }], updatedAt: expectedUpdatedAt },
        { $push: { onFieldPenaltyEvents: event, eventAuditHistory: auditEntry } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

  async updateOnFieldPenaltyEvent(id: string, eventId: string, event: SeasonOnFieldPenaltyFields, expectedUpdatedAt: Date, auditEntry: MatchEventAuditHistoryEntry): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    const updatedAt = event.updatedAt ?? new Date();
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, $or: [{ status: "live" }, { status: "abandoned", "resolution.decision": { $in: ["pending", "resume"] } }], updatedAt: expectedUpdatedAt, "onFieldPenaltyEvents._id": new Types.ObjectId(eventId) },
        {
          $set: {
            "onFieldPenaltyEvents.$.seasonTeamRef": event.seasonTeamRef,
            "onFieldPenaltyEvents.$.playerRef": event.playerRef,
            "onFieldPenaltyEvents.$.result": event.result,
            "onFieldPenaltyEvents.$.period": event.period ?? null,
            "onFieldPenaltyEvents.$.minute": event.minute ?? null,
            "onFieldPenaltyEvents.$.addedMinutes": event.addedMinutes ?? 0,
            "onFieldPenaltyEvents.$.updatedAt": updatedAt,
            updatedAt,
          },
          $push: { eventAuditHistory: auditEntry },
        },
        // The embedded schema has timestamps enabled. We set both timestamps explicitly
        // so Mongoose does not add a conflicting parent/subdocument timestamp update.
        { session, returnDocument: "after", runValidators: true, timestamps: false },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

  async removeOnFieldPenaltyEvent(id: string, eventId: string, expectedUpdatedAt: Date, auditEntry: MatchEventAuditHistoryEntry): Promise<SeasonMatchEntity | null> {
    const existing = await SeasonMatchModel.findById(id).select("seasonRef").lean<{ seasonRef: Types.ObjectId }>().exec();
    if (!existing) return null;
    return this.withSeasonWriteLock(String(existing.seasonRef), async (session) => {
      await this.assertGroupStageOpen(session, existing.seasonRef, id);
      return SeasonMatchModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), seasonRef: existing.seasonRef, $or: [{ status: "live" }, { status: "abandoned", "resolution.decision": { $in: ["pending", "resume"] } }], updatedAt: expectedUpdatedAt, "onFieldPenaltyEvents._id": new Types.ObjectId(eventId) },
        { $pull: { onFieldPenaltyEvents: { _id: new Types.ObjectId(eventId) } }, $push: { eventAuditHistory: auditEntry } },
        { session, returnDocument: "after", runValidators: true },
      ).lean<SeasonMatchEntity>().exec();
    }, false, false);
  }

}
