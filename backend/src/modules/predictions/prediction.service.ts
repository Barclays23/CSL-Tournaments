import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import type { IPredictionRepository, IPredictionService } from "./prediction.interfaces.js";
import type {
  BulkPredictionItemResultDto,
  BulkPredictionResponseDto,
  PredictionFixtureDto,
  PredictionMatchResultsDto,
  PredictionResponseDto,
  PredictionStandingDto,
  PredictionSubmissionDto,
  AdminSeasonPredictionsDto,
} from "./prediction.dto.js";
import type {
  PredictionEntity,
  PredictionFixtureQuery,
  PredictionListQuery,
  PredictionResultsQuery,
  PopulatedUserPrediction,
  PredictionMatchTeamSnapshot,
  PredictionMatchSnapshot,
  AdminPredictionUserSnapshot,
} from "./prediction.types.js";
import type { PopulatedSeasonMatch, SeasonMatchEntity } from "../matches/seasonMatch.types.js";
import {
  calculatePredictionScore,
  selectCurrentPredictionScore,
} from "./prediction.scoring.js";
import {
  arePredictionResultsAvailable,
  getPredictionDeadline,
  isPredictionDeadlineOpen,
} from "./prediction.deadline.js";

function populatedRef<T extends { _id: Types.ObjectId }>(value: unknown): value is T {
  return Boolean(value && typeof value === "object" && "_id" in value && ! (value instanceof Types.ObjectId));
}

function isPredictionMatchSnapshot(value: unknown): value is PredictionMatchSnapshot {
  return populatedRef<PredictionMatchSnapshot>(value);
}

export class PredictionService implements IPredictionService {
  constructor(
    private readonly _predictionRepository: IPredictionRepository,
    private readonly _now: () => Date = () => new Date(),
  ) {}

  async submit(userId: string, input: PredictionSubmissionDto): Promise<PredictionResponseDto> {
    this.assertObjectId(userId, "user");
    this.assertObjectId(input.matchRef, "match");
    await this.requireVerifiedActiveUser(userId);
    const match = await this.requireSubmittableMatch(input.matchRef);
    const existing = await this._predictionRepository.findPredictionByUserAndMatch(userId, input.matchRef);
    if (existing) {
      throw new AppError(
        "You already submitted a prediction for this match. Edit your existing prediction instead.",
        409,
        "PREDICTION_ALREADY_EXISTS",
      );
    }
    try {
      const created = await this._predictionRepository.createPrediction({
        userRef: new Types.ObjectId(userId),
        seasonRef: match.seasonRef,
        matchRef: match._id,
        predictedHomeScore: input.predictedHomeScore,
        predictedAwayScore: input.predictedAwayScore,
      });
      const populated = await this._predictionRepository.findPredictionByIdForUser(String(created._id), userId);
      return this.mapPrediction(populated ?? created);
    } catch (error) {
      if (this.isDuplicateKey(error)) {
        throw new AppError("You already submitted a prediction for this match. Edit your existing prediction instead.", 409, "PREDICTION_ALREADY_EXISTS");
      }
      throw error;
    }
  }

  async update(
    userId: string,
    predictionId: string,
    input: Pick<PredictionSubmissionDto, "predictedHomeScore" | "predictedAwayScore">,
  ): Promise<PredictionResponseDto> {
    this.assertObjectId(userId, "user");
    this.assertObjectId(predictionId, "prediction");
    await this.requireVerifiedActiveUser(userId);
    const prediction = await this._predictionRepository.findPredictionByIdForUser(predictionId, userId);
    if (!prediction) throw new AppError("Prediction not found", 404, "PREDICTION_NOT_FOUND");
    const matchId = isPredictionMatchSnapshot(prediction.matchRef)
      ? String(prediction.matchRef._id)
      : String(prediction.matchRef);
    const match = await this.requireSubmittableMatch(matchId);
    const updated = await this._predictionRepository.updatePrediction(predictionId, userId, input);
    if (!updated) throw new AppError("Prediction changed while it was being updated. Refresh and try again.", 409, "PREDICTION_UPDATE_CONFLICT");
    const populated = await this._predictionRepository.findPredictionByIdForUser(String(updated._id), userId);
    return this.mapPrediction(populated ?? updated);
  }

  async submitBulk(userId: string, items: PredictionSubmissionDto[]): Promise<BulkPredictionResponseDto> {
    this.assertObjectId(userId, "user");
    await this.requireVerifiedActiveUser(userId);
    const counts = new Map<string, number>();
    for (const item of items) counts.set(item.matchRef, (counts.get(item.matchRef) ?? 0) + 1);

    const results: BulkPredictionItemResultDto[] = [];
    let createdCount = 0;
    let updatedCount = 0;
    let rejectedCount = 0;

    for (const item of items) {
      if ((counts.get(item.matchRef) ?? 0) > 1) {
        results.push({
          matchRef: item.matchRef,
          status: "rejected",
          prediction: null,
          errorCode: "DUPLICATE_MATCH_IN_BULK_REQUEST",
          message: "A bulk request may contain only one prediction per match.",
        });
        rejectedCount += 1;
        continue;
      }
      try {
        this.assertObjectId(item.matchRef, "match");
        const match = await this.requireSubmittableMatch(item.matchRef);
        const existing = await this._predictionRepository.findPredictionByUserAndMatch(userId, item.matchRef);
        if (existing) {
          const updated = await this._predictionRepository.updatePrediction(String(existing._id), userId, item);
          if (!updated) throw new AppError("Prediction changed during bulk submission. Retry this match.", 409, "PREDICTION_UPDATE_CONFLICT");
          const populated = await this._predictionRepository.findPredictionByIdForUser(String(updated._id), userId);
          results.push({ matchRef: item.matchRef, status: "updated", prediction: this.mapPrediction(populated ?? updated), errorCode: null, message: null });
          updatedCount += 1;
        } else {
          const prediction = await this._predictionRepository.createPrediction({
            userRef: new Types.ObjectId(userId),
            seasonRef: match.seasonRef,
            matchRef: match._id,
            predictedHomeScore: item.predictedHomeScore,
            predictedAwayScore: item.predictedAwayScore,
          });
          const populated = await this._predictionRepository.findPredictionByIdForUser(String(prediction._id), userId);
          results.push({ matchRef: item.matchRef, status: "created", prediction: this.mapPrediction(populated ?? prediction), errorCode: null, message: null });
          createdCount += 1;
        }
      } catch (error) {
        if (this.isDuplicateKey(error)) {
          const retryExisting = await this._predictionRepository.findPredictionByUserAndMatch(userId, item.matchRef).catch(() => null);
          if (retryExisting) {
            try {
              const match = await this.requireSubmittableMatch(item.matchRef);
              const updated = await this._predictionRepository.updatePrediction(String(retryExisting._id), userId, item);
              if (updated) {
                const populated = await this._predictionRepository.findPredictionByIdForUser(String(updated._id), userId);
                results.push({ matchRef: item.matchRef, status: "updated", prediction: this.mapPrediction(populated ?? updated), errorCode: null, message: null });
                updatedCount += 1;
                continue;
              }
            } catch (retryError) {
              error = retryError;
            }
          }
        }
        results.push({
          matchRef: item.matchRef,
          status: "rejected",
          prediction: null,
          errorCode: error instanceof AppError ? error.errorCode : "PREDICTION_SUBMISSION_FAILED",
          message: error instanceof Error ? error.message : "Prediction could not be submitted.",
        });
        rejectedCount += 1;
      }
    }

    return {
      total: items.length,
      created: createdCount,
      updated: updatedCount,
      rejected: rejectedCount,
      results,
    };
  }

  async listFixtures(seasonId: string, query: PredictionFixtureQuery) {
    this.assertObjectId(seasonId, "season");
    const season = await this._predictionRepository.findSeasonById(seasonId);
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    const result = await this._predictionRepository.listPredictionFixtures(seasonId, query);
    const now = this._now();
    const items = result.items.map((match) => this.mapFixture(match, season.status === "active", now));
    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / query.limit),
      },
    };
  }

  async listMine(userId: string, query: PredictionListQuery) {
    this.assertObjectId(userId, "user");
    await this.requireActiveUser(userId);
    if (query.seasonId) {
      this.assertObjectId(query.seasonId, "season");
      const season = await this._predictionRepository.findSeasonById(query.seasonId);
      if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    }
    const result = await this._predictionRepository.listUserPredictions(userId, query);
    return {
      items: result.items.map((prediction) => this.mapPrediction(prediction)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / query.limit),
      },
    };
  }

  async getMine(userId: string, predictionId: string): Promise<PredictionResponseDto> {
    this.assertObjectId(userId, "user");
    this.assertObjectId(predictionId, "prediction");
    await this.requireActiveUser(userId);
    const prediction = await this._predictionRepository.findPredictionByIdForUser(predictionId, userId);
    if (!prediction) throw new AppError("Prediction not found", 404, "PREDICTION_NOT_FOUND");
    return this.mapPrediction(prediction);
  }

  async getStandings(seasonId: string, page: number, limit: number) {
    this.assertObjectId(seasonId, "season");
    const season = await this._predictionRepository.findSeasonById(seasonId);
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");

    // Repair any settlement that may have been interrupted after a Match update.
    const matchIds = await this._predictionRepository.findPredictedMatchIdsForSeason(seasonId);
    for (const matchId of matchIds) await this.recalculateMatch(matchId);

    const result = await this._predictionRepository.getSeasonStandings(seasonId, page, limit);
    const items: PredictionStandingDto[] = result.items.map((row) => ({
      rank: row.rank,
      user: { _id: String(row.userId), name: row.name, profilePic: row.profilePic ?? null },
      exactScorePoints: row.exactScorePoints,
      oneTeamScorePoints: row.oneTeamScorePoints,
      matchResultPoints: row.matchResultPoints,
      goalDifferencePoints: row.goalDifferencePoints,
      totalPoints: row.totalPoints,
      livePoints: row.livePoints,
      liveMatches: row.liveMatches,
      predictionsSubmitted: row.predictionsSubmitted,
    }));
    return {
      items,
      pagination: { page, limit, total: result.total, totalPages: Math.ceil(result.total / limit) },
    };
  }

  async listSeasonPredictionsAdmin(seasonId: string): Promise<AdminSeasonPredictionsDto> {
    this.assertObjectId(seasonId, "season");
    const season = await this._predictionRepository.findSeasonById(seasonId);
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");

    // Repair provisional live scores as well as completed settlements before returning admin details.
    const predictedMatchIds = await this._predictionRepository.findPredictedMatchIdsForSeason(seasonId);
    for (const matchId of predictedMatchIds) await this.recalculateMatch(matchId);

    const [matches, predictions] = await Promise.all([
      this._predictionRepository.listAdminSeasonMatches(seasonId),
      this._predictionRepository.listAdminSeasonPredictions(seasonId),
    ]);

    const predictionsByMatch = new Map<string, AdminSeasonPredictionsDto["matches"][number]["predictions"]>();
    for (const prediction of predictions) {
      if (!populatedRef<PredictionMatchSnapshot>(prediction.matchRef)
        || !populatedRef<AdminPredictionUserSnapshot>(prediction.userRef)) continue;

      const matchId = String(prediction.matchRef._id);
      const rows = predictionsByMatch.get(matchId) ?? [];
      rows.push({
        _id: String(prediction._id),
        user: {
          _id: String(prediction.userRef._id),
          name: prediction.userRef.name,
          email: prediction.userRef.email,
          profilePic: prediction.userRef.profilePic ?? null,
          emailVerified: prediction.userRef.emailVerified === true && prediction.userRef.emailVerifiedAt instanceof Date,
        },
        predictedHomeScore: prediction.predictedHomeScore,
        predictedAwayScore: prediction.predictedAwayScore,
        points: prediction.points,
        scoreSource: prediction.scoreSource,
        submittedAt: prediction.createdAt.toISOString(),
        updatedAt: prediction.updatedAt.toISOString(),
        settledAt: prediction.settledAt?.toISOString() ?? null,
      });
      predictionsByMatch.set(matchId, rows);
    }

    return {
      season: {
        _id: String(season._id),
        name: season.name,
        seasonNumber: season.seasonNumber,
        year: season.year,
        status: season.status,
      },
      matches: matches.map((match) => ({
        match: {
          _id: String(match._id),
          matchNumber: match.matchNumber,
          stage: match.stage,
          kickoffAt: match.kickoffAt.toISOString(),
          status: match.status,
          homeTeam: this.mapMatchTeam(match.homeSeasonTeamRef),
          awayTeam: this.mapMatchTeam(match.awaySeasonTeamRef),
        },
        predictions: predictionsByMatch.get(String(match._id)) ?? [],
      })),
    };
  }

  async getMatchResults(matchId: string, query: PredictionResultsQuery): Promise<PredictionMatchResultsDto> {
    this.assertObjectId(matchId, "match");
    const match = await this._predictionRepository.findMatchById(matchId);
    if (!match) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    const now = this._now();
    const deadline = getPredictionDeadline(match.kickoffAt);
    if (!arePredictionResultsAvailable(match.kickoffAt, match.actualStartedAt, now)) {
      throw new AppError(
        "Predictions for this match are private until its 15-minute submission deadline has passed.",
        403,
        "PREDICTION_RESULTS_NOT_AVAILABLE",
        { availableAt: deadline.toISOString() },
      );
    }

    await this.recalculateMatch(matchId);
    const [currentMatch, populatedMatch, result] = await Promise.all([
      this._predictionRepository.findMatchById(matchId),
      this._predictionRepository.findPopulatedMatchById(matchId),
      this._predictionRepository.listMatchPredictions(matchId, query),
    ]);
    if (!currentMatch || !populatedMatch) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    const currentNow = this._now();
    const currentDeadline = getPredictionDeadline(currentMatch.kickoffAt);
    if (!arePredictionResultsAvailable(currentMatch.kickoffAt, currentMatch.actualStartedAt, currentNow)) {
      throw new AppError(
        "This fixture was rescheduled. Match predictions remain private until its revised 15-minute deadline has passed.",
        403,
        "PREDICTION_RESULTS_NOT_AVAILABLE",
        { availableAt: currentDeadline.toISOString() },
      );
    }
    const actualScore = selectCurrentPredictionScore(currentMatch);
    const homeTeam = this.mapMatchTeam(populatedMatch.homeSeasonTeamRef);
    const awayTeam = this.mapMatchTeam(populatedMatch.awaySeasonTeamRef);
    return {
      match: {
        _id: String(currentMatch._id),
        seasonRef: String(currentMatch.seasonRef),
        matchNumber: currentMatch.matchNumber,
        stage: currentMatch.stage,
        kickoffAt: currentMatch.kickoffAt.toISOString(),
        predictionDeadlineAt: currentDeadline.toISOString(),
        status: currentMatch.status,
        homeTeam,
        awayTeam,
      },
      actualScore,
      items: result.items
        .filter((prediction) => prediction.userRef && populatedRef<{ _id: Types.ObjectId; name: string; profilePic: import("../../shared/types/common.types.js").Asset | null }>(prediction.userRef))
        .map((prediction) => {
          const user = prediction.userRef as { _id: Types.ObjectId; name: string; profilePic: import("../../shared/types/common.types.js").Asset | null };
          return {
            user: { _id: String(user._id), name: user.name, profilePic: user.profilePic ?? null },
            predictedHomeScore: prediction.predictedHomeScore,
            predictedAwayScore: prediction.predictedAwayScore,
            points: prediction.points,
            scoreBreakdown: prediction.scoreBreakdown,
            submittedAt: prediction.createdAt.toISOString(),
            settledAt: prediction.settledAt?.toISOString() ?? null,
          };
        }),
      pagination: {
        page: query.page,
        limit: query.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / query.limit),
      },
    };
  }

  async recalculateMatch(matchId: string): Promise<void> {
    if (!Types.ObjectId.isValid(matchId)) return;
    const [match, predictions] = await Promise.all([
      this._predictionRepository.findMatchById(matchId),
      this._predictionRepository.findPredictionsByMatch(matchId),
    ]);
    if (!match || predictions.length === 0) return;

    const actual = selectCurrentPredictionScore(match);
    const hasPreviousScore = predictions.some((prediction) =>
      prediction.points !== null || prediction.scoreBreakdown !== null || prediction.scoreSource !== null || prediction.settledAt !== null,
    );
    if (!actual && !hasPreviousScore) return;

    const fingerprintPayload = actual
      ? { status: match.status, phase: match.phase, source: actual.source, homeScore: actual.homeScore, awayScore: actual.awayScore }
      : { status: match.status, phase: match.phase, resolution: match.resolution?.decision ?? null, source: null };
    const resultFingerprint = createHash("sha256").update(JSON.stringify(fingerprintPayload)).digest("hex");
    const settledAt = actual && actual.source !== "live_match" ? this._now() : null;

    for (const prediction of predictions) {
      const breakdown = actual
        ? calculatePredictionScore(
            { predictedHomeScore: prediction.predictedHomeScore, predictedAwayScore: prediction.predictedAwayScore },
            actual,
          )
        : null;
      await this._predictionRepository.updatePredictionScoreIfStale(
        String(prediction._id),
        resultFingerprint,
        {
          points: breakdown?.totalPoints ?? null,
          scoreBreakdown: breakdown,
          scoreSource: actual?.source ?? null,
          resultFingerprint,
          settledAt,
        },
      );
    }
  }

  async hasPredictionsForMatch(matchId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(matchId)) return false;
    return this._predictionRepository.hasPredictionsForMatch(matchId);
  }

  private async requireVerifiedActiveUser(userId: string): Promise<void> {
    if (!await this._predictionRepository.findVerifiedActiveUser(userId)) {
      throw new AppError("Only active users with a verified email address can submit or edit predictions.", 403, "PREDICTION_USER_NOT_VERIFIED");
    }
  }

  private async requireActiveUser(userId: string): Promise<void> {
    if (!await this._predictionRepository.findActiveUser(userId)) {
      throw new AppError("Only active users can view their predictions.", 403, "PREDICTION_USER_INACTIVE");
    }
  }

  private async requireSubmittableMatch(matchId: string): Promise<SeasonMatchEntity> {
    const match = await this._predictionRepository.findMatchById(matchId);
    if (!match) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    const season = await this._predictionRepository.findSeasonById(String(match.seasonRef));
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (season.status !== "active") {
      throw new AppError("Predictions can be submitted only for an Active Season.", 409, "PREDICTION_SEASON_NOT_ACTIVE");
    }
    if ((match.status !== "scheduled" && match.status !== "postponed") || match.actualStartedAt) {
      throw new AppError("Predictions are unavailable after a match has started or reached a terminal state.", 409, "PREDICTION_MATCH_NOT_OPEN");
    }
    if (!isPredictionDeadlineOpen(match.kickoffAt, this._now())) {
      throw new AppError(
        "The prediction deadline has passed. Predictions must be submitted or edited at least 15 minutes before kickoff.",
        409,
        "PREDICTION_DEADLINE_PASSED",
        { deadlineAt: getPredictionDeadline(match.kickoffAt).toISOString() },
      );
    }
    return match;
  }

  private mapFixture(match: PopulatedSeasonMatch, seasonActive: boolean, now: Date): PredictionFixtureDto {
    const deadline = getPredictionDeadline(match.kickoffAt);
    const open = seasonActive
      && (match.status === "scheduled" || match.status === "postponed")
      && !match.actualStartedAt
      && isPredictionDeadlineOpen(match.kickoffAt, now);
    return {
      _id: String(match._id),
      seasonRef: String(match.seasonRef),
      matchNumber: match.matchNumber,
      stage: match.stage,
      kickoffAt: match.kickoffAt.toISOString(),
      actualStartedAt: match.actualStartedAt?.toISOString() ?? null,
      predictionDeadlineAt: deadline.toISOString(),
      predictionOpen: open,
      status: match.status,
      homeTeam: this.mapMatchTeam(match.homeSeasonTeamRef),
      awayTeam: this.mapMatchTeam(match.awaySeasonTeamRef),
    };
  }

  private mapMatchTeam(
    value: Types.ObjectId | PredictionMatchTeamSnapshot | import("../matches/seasonMatch.types.js").MatchTeamSnapshot,
  ): { _id: string; name: string; logo: import("../../shared/types/common.types.js").Asset | null } {
    if (value instanceof Types.ObjectId) return { _id: String(value), name: "Team", logo: null };
    const teamRef = value.teamRef;
    if (populatedRef<{ _id: Types.ObjectId; name: string; logo: import("../../shared/types/common.types.js").Asset | null }>(teamRef)) {
      return { _id: String(value._id), name: teamRef.name, logo: teamRef.logo ?? value.logoSnapshot ?? null };
    }
    return { _id: String(value._id), name: value.displayName, logo: value.logoSnapshot ?? null };
  }

  private mapPrediction(
    prediction: PredictionEntity | PopulatedUserPrediction,
  ): PredictionResponseDto {
    const matchValue = prediction.matchRef;
    const match = isPredictionMatchSnapshot(matchValue)
      ? {
          matchNumber: matchValue.matchNumber,
          stage: matchValue.stage,
          kickoffAt: matchValue.kickoffAt.toISOString(),
          status: matchValue.status,
          homeTeam: this.mapMatchTeam(matchValue.homeSeasonTeamRef),
          awayTeam: this.mapMatchTeam(matchValue.awaySeasonTeamRef),
        }
      : null;
    const matchId = matchValue && typeof matchValue === "object" && "_id" in matchValue
      ? String(matchValue._id)
      : String(matchValue);

    return {
      _id: String(prediction._id),
      userRef: String(prediction.userRef),
      seasonRef: String(prediction.seasonRef),
      matchRef: matchId,
      match,
      predictedHomeScore: prediction.predictedHomeScore,
      predictedAwayScore: prediction.predictedAwayScore,
      points: prediction.points,
      scoreBreakdown: prediction.scoreBreakdown,
      scoreSource: prediction.scoreSource,
      submittedAt: prediction.createdAt.toISOString(),
      updatedAt: prediction.updatedAt.toISOString(),
      settledAt: prediction.settledAt?.toISOString() ?? null,
    };
  }

  private assertObjectId(value: string, label: string): void {
    if (!Types.ObjectId.isValid(value)) throw new AppError("Invalid " + label + " ID", 400, "INVALID_ID");
  }

  private isDuplicateKey(error: unknown): boolean {
    return typeof error === "object" && error !== null && "code" in error && (error as { code?: number }).code === 11000;
  }
}

