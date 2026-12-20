import { Types } from "mongoose";
import { PredictionModel } from "./prediction.model.js";
import type { PredictionEntity, PredictionFixtureQuery, PredictionListQuery, PredictionResultsQuery, PredictionStandingAggregate, PopulatedMatchPrediction, PopulatedUserPrediction, PopulatedAdminSeasonPrediction } from "./prediction.types.js";
import type { IPredictionRepository, PredictionScoreUpdate, PredictionStandingRecord } from "./prediction.interfaces.js";
import { SeasonMatchModel } from "../matches/seasonMatch.model.js";
import type { SeasonMatchEntity, PopulatedSeasonMatch } from "../matches/seasonMatch.types.js";
import { SeasonModel } from "../seasons/season.model.js";
import type { SeasonEntity } from "../seasons/season.types.js";
import { UserModel } from "../users/user.model.js";

const matchTeamPopulation = [
  { path: "homeSeasonTeamRef", select: "displayName logoSnapshot teamRef", populate: { path: "teamRef", select: "name shortName logo" } },
  { path: "awaySeasonTeamRef", select: "displayName logoSnapshot teamRef", populate: { path: "teamRef", select: "name shortName logo" } },
];
const predictionMatchPopulation = {
  path: "matchRef",
  select: "seasonRef matchNumber stage kickoffAt status actualStartedAt homeSeasonTeamRef awaySeasonTeamRef",
  populate: matchTeamPopulation,
};

export class PredictionRepository implements IPredictionRepository {
  async findMatchById(matchId: string): Promise<SeasonMatchEntity | null> {
    return SeasonMatchModel.findById(matchId).lean<SeasonMatchEntity>().exec();
  }
  async findPopulatedMatchById(matchId: string): Promise<PopulatedSeasonMatch | null> {
    return SeasonMatchModel.findById(matchId).populate(matchTeamPopulation).lean<PopulatedSeasonMatch | null>().exec();
  }
  async findSeasonById(seasonId: string): Promise<SeasonEntity | null> {
    return SeasonModel.findById(seasonId).lean<SeasonEntity>().exec();
  }
  async findVerifiedActiveUser(userId: string): Promise<boolean> {
    return Boolean(await UserModel.exists({
      _id: new Types.ObjectId(userId),
      status: "active",
      emailVerified: true,
      emailVerifiedAt: { $type: "date" },
    }).exec());
  }
  async findActiveUser(userId: string): Promise<boolean> {
    return Boolean(await UserModel.exists({ _id: new Types.ObjectId(userId), status: "active" }).exec());
  }
  async findPredictionByIdForUser(predictionId: string, userId: string): Promise<PopulatedUserPrediction | null> {
    return PredictionModel.findOne({ _id: new Types.ObjectId(predictionId), userRef: new Types.ObjectId(userId) })
      .populate(predictionMatchPopulation).lean<PopulatedUserPrediction | null>().exec();
  }
  async findPredictionByUserAndMatch(userId: string, matchId: string): Promise<PredictionEntity | null> {
    return PredictionModel.findOne({ userRef: new Types.ObjectId(userId), matchRef: new Types.ObjectId(matchId) })
      .lean<PredictionEntity | null>().exec();
  }
  async createPrediction(data: Pick<PredictionEntity, "userRef" | "seasonRef" | "matchRef" | "predictedHomeScore" | "predictedAwayScore">): Promise<PredictionEntity> {
    const created = await PredictionModel.create(data);
    return created.toObject() as unknown as PredictionEntity;
  }
  async updatePrediction(predictionId: string, userId: string, data: Pick<PredictionEntity, "predictedHomeScore" | "predictedAwayScore">): Promise<PredictionEntity | null> {
    return PredictionModel.findOneAndUpdate(
      { _id: new Types.ObjectId(predictionId), userRef: new Types.ObjectId(userId) },
      { $set: data },
      { returnDocument: "after", runValidators: true },
    ).lean<PredictionEntity | null>().exec();
  }
  async listPredictionFixtures(seasonId: string, query: PredictionFixtureQuery): Promise<{ items: PopulatedSeasonMatch[]; total: number }> {
    // Return the season's fixtures for the competition view. The response marks
    // live/completed/terminal fixtures as closed for submissions; no status here
    // can override the service's 15-minute deadline check.
    const filter = { seasonRef: new Types.ObjectId(seasonId) };
    const [items, total] = await Promise.all([
      SeasonMatchModel.find(filter).sort({ kickoffAt: 1, matchNumber: 1 }).skip((query.page - 1) * query.limit).limit(query.limit)
        .populate(matchTeamPopulation).lean<PopulatedSeasonMatch[]>().exec(),
      SeasonMatchModel.countDocuments(filter).exec(),
    ]);
    return { items, total };
  }
  async listUserPredictions(userId: string, query: PredictionListQuery): Promise<{ items: PopulatedUserPrediction[]; total: number }> {
    const filter = { userRef: new Types.ObjectId(userId), ...(query.seasonId ? { seasonRef: new Types.ObjectId(query.seasonId) } : {}) };
    const [items, total] = await Promise.all([
      PredictionModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit)
        .populate(predictionMatchPopulation).lean<PopulatedUserPrediction[]>().exec(),
      PredictionModel.countDocuments(filter).exec(),
    ]);
    return { items, total };
  }
  async listAdminSeasonMatches(seasonId: string): Promise<PopulatedSeasonMatch[]> {
    return SeasonMatchModel.find({ seasonRef: new Types.ObjectId(seasonId) })
      .sort({ kickoffAt: 1, matchNumber: 1 })
      .populate(matchTeamPopulation)
      .lean<PopulatedSeasonMatch[]>()
      .exec();
  }

  async listAdminSeasonPredictions(seasonId: string): Promise<PopulatedAdminSeasonPrediction[]> {
    return PredictionModel.find({ seasonRef: new Types.ObjectId(seasonId) })
      .sort({ createdAt: 1, _id: 1 })
      .populate(predictionMatchPopulation)
      .populate({ path: "userRef", select: "name email profilePic emailVerified emailVerifiedAt" })
      .lean<PopulatedAdminSeasonPrediction[]>()
      .exec();
  }

  async listMatchPredictions(matchId: string, query: PredictionResultsQuery): Promise<{ items: PopulatedMatchPrediction[]; total: number }> {
    const filter = { matchRef: new Types.ObjectId(matchId) };
    const [items, total] = await Promise.all([
      PredictionModel.find(filter).sort({ points: -1, createdAt: 1, _id: 1 }).skip((query.page - 1) * query.limit).limit(query.limit)
        .populate({ path: "userRef", select: "name profilePic status emailVerified" }).lean<PopulatedMatchPrediction[]>().exec(),
      PredictionModel.countDocuments(filter).exec(),
    ]);
    return { items, total };
  }
  async getSeasonStandings(seasonId: string, page: number, limit: number): Promise<{ items: PredictionStandingRecord[]; total: number }> {
    // There is no season-specific registration collection for the prediction game.
    // Every active, email-verified account is therefore an eligible participant,
    // including users who have not submitted a prediction yet.
    const rows = await UserModel.aggregate<{
      metadata: Array<{ total: number }>;
      items: PredictionStandingRecord[];
    }>([
      { $match: { status: "active", emailVerified: true, emailVerifiedAt: { $type: "date" } } },
      {
        $lookup: {
          from: PredictionModel.collection.name,
          let: { participantId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$userRef", "$$participantId"] },
                    { $eq: ["$seasonRef", new Types.ObjectId(seasonId)] },
                  ],
                },
              },
            },
            {
              $group: {
                _id: null,
                exactScorePoints: { $sum: { $ifNull: ["$scoreBreakdown.exactScorePoints", 0] } },
                oneTeamScorePoints: { $sum: { $ifNull: ["$scoreBreakdown.oneTeamScorePoints", 0] } },
                matchResultPoints: { $sum: { $ifNull: ["$scoreBreakdown.matchResultPoints", 0] } },
                goalDifferencePoints: { $sum: { $ifNull: ["$scoreBreakdown.goalDifferencePoints", 0] } },
                totalPoints: { $sum: { $ifNull: ["$points", 0] } },
                livePoints: { $sum: { $cond: [{ $eq: ["$scoreSource", "live_match"] }, { $ifNull: ["$points", 0] }, 0] } },
                liveMatches: { $sum: { $cond: [{ $eq: ["$scoreSource", "live_match"] }, 1, 0] } },
                predictionsSubmitted: { $sum: 1 },
              },
            },
          ],
          as: "seasonPredictionTotals",
        },
      },
      {
        $project: {
          _id: 0,
          userId: "$_id",
          name: 1,
          profilePic: 1,
          exactScorePoints: { $ifNull: [{ $arrayElemAt: ["$seasonPredictionTotals.exactScorePoints", 0] }, 0] },
          oneTeamScorePoints: { $ifNull: [{ $arrayElemAt: ["$seasonPredictionTotals.oneTeamScorePoints", 0] }, 0] },
          matchResultPoints: { $ifNull: [{ $arrayElemAt: ["$seasonPredictionTotals.matchResultPoints", 0] }, 0] },
          goalDifferencePoints: { $ifNull: [{ $arrayElemAt: ["$seasonPredictionTotals.goalDifferencePoints", 0] }, 0] },
          totalPoints: { $ifNull: [{ $arrayElemAt: ["$seasonPredictionTotals.totalPoints", 0] }, 0] },
          livePoints: { $ifNull: [{ $arrayElemAt: ["$seasonPredictionTotals.livePoints", 0] }, 0] },
          liveMatches: { $ifNull: [{ $arrayElemAt: ["$seasonPredictionTotals.liveMatches", 0] }, 0] },
          predictionsSubmitted: { $ifNull: [{ $arrayElemAt: ["$seasonPredictionTotals.predictionsSubmitted", 0] }, 0] },
        },
      },
      // Competition rank is shared by users with equal overall points; secondary
      // score categories only create a stable display order within a tied rank.
      { $setWindowFields: { sortBy: { totalPoints: -1 }, output: { rank: { $rank: {} } } } },
      { $sort: { rank: 1, exactScorePoints: -1, oneTeamScorePoints: -1, matchResultPoints: -1, goalDifferencePoints: -1, name: 1, userId: 1 } },
      {
        $facet: {
          metadata: [{ $count: "total" }],
          items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        },
      },
    ]).exec();
    return { items: rows[0]?.items ?? [], total: rows[0]?.metadata?.[0]?.total ?? 0 };
  }

  async findPredictedMatchIdsForSeason(seasonId: string): Promise<string[]> {
    const ids = await PredictionModel.distinct("matchRef", { seasonRef: new Types.ObjectId(seasonId) }).exec();
    return ids.map(String);
  }
  async findPredictionsByMatch(matchId: string): Promise<PredictionEntity[]> {
    return PredictionModel.find({ matchRef: new Types.ObjectId(matchId) }).lean<PredictionEntity[]>().exec();
  }
  async updatePredictionScoreIfStale(predictionId: string, resultFingerprint: string, update: PredictionScoreUpdate): Promise<void> {
    await PredictionModel.updateOne(
      { _id: new Types.ObjectId(predictionId), resultFingerprint: { $ne: resultFingerprint } },
      { $set: { ...update, resultFingerprint } },
      { runValidators: true },
    ).exec();
  }
  async hasPredictionsForMatch(matchId: string): Promise<boolean> {
    return PredictionModel.exists({ matchRef: new Types.ObjectId(matchId) }).then(Boolean);
  }
}
