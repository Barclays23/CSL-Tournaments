import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import type { PredictionEntity } from "./prediction.types.js";
import type { PredictionScoreUpdate } from "./prediction.interfaces.js";
import type { SeasonMatchEntity, SeasonGoalFields } from "../matches/seasonMatch.types.js";
import type { SeasonEntity } from "../seasons/season.types.js";
import { PredictionService } from "./prediction.service.js";

const userId = new Types.ObjectId("507f1f77bcf86cd799439001");
const seasonId = new Types.ObjectId("507f1f77bcf86cd799439002");
const homeId = new Types.ObjectId("507f1f77bcf86cd799439003");
const awayId = new Types.ObjectId("507f1f77bcf86cd799439004");
const scorerId = new Types.ObjectId("507f1f77bcf86cd799439005");

function goal(team: Types.ObjectId, minute: number): SeasonGoalFields {
  return {
    scoringSeasonTeamRef: team,
    scorerPlayerRef: scorerId,
    playerSeasonTeamRef: team,
    goalType: "normal",
    period: "first_half",
    minute,
  };
}

function fixture(
  kickoffAt: Date,
  overrides: Partial<SeasonMatchEntity> = {},
): SeasonMatchEntity {
  const now = new Date("2026-12-01T10:00:00.000Z");
  return {
    _id: new Types.ObjectId(),
    seasonRef: seasonId,
    matchNumber: 1,
    roundNumber: 1,
    legNumber: 1,
    tieRef: null,
    stage: "group",
    groupRef: null,
    kickoffAt,
    venueRef: new Types.ObjectId(),
    homeSeasonTeamRef: homeId,
    awaySeasonTeamRef: awayId,
    status: "scheduled",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    actualStartedAt: null,
    phase: null,
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    goals: [],
    cards: [],
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    notes: null,
    resolutionHistory: [],
    resolution: null,
    officialResultReopenHistory: [],
    voidReopenHistory: [],
    tossDecision: null,
    tossDecisionReopenHistory: [],
    replayHistory: [],
    statusHistory: [],
    correctionHistory: [],
    auditHistory: [],
    eventAuditHistory: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as SeasonMatchEntity;
}

function season(): SeasonEntity {
  return { _id: seasonId, status: "active" } as SeasonEntity;
}

class FakePredictionRepository {
  matches = new Map<string, SeasonMatchEntity>();
  predictions: PredictionEntity[] = [];
  scoreWrites = 0;
  userVerified = true;
  userActive = true;

  async findMatchById(matchId: string) { return this.matches.get(matchId) ?? null; }
  async findPopulatedMatchById(_matchId: string) { return null; }
  async findSeasonById(_seasonId: string) { return season(); }
  async findVerifiedActiveUser(_userId: string) { return this.userVerified; }
  async findActiveUser(_userId: string) { return this.userActive; }
  async findPredictionByIdForUser(predictionId: string, requestedUserId: string) {
    return this.predictions.find((p) => String(p._id) === predictionId && String(p.userRef) === requestedUserId) ?? null;
  }
  async findPredictionByUserAndMatch(requestedUserId: string, matchId: string) {
    return this.predictions.find((p) => String(p.userRef) === requestedUserId && String(p.matchRef) === matchId) ?? null;
  }
  async createPrediction(data: Pick<PredictionEntity, "userRef" | "seasonRef" | "matchRef" | "predictedHomeScore" | "predictedAwayScore">) {
    const created: PredictionEntity = {
      ...data,
      _id: new Types.ObjectId(),
      points: null,
      scoreBreakdown: null,
      scoreSource: null,
      resultFingerprint: null,
      settledAt: null,
      createdAt: new Date("2026-12-01T10:00:00.000Z"),
      updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    };
    this.predictions.push(created);
    return created;
  }
  async updatePrediction(predictionId: string, requestedUserId: string, data: { predictedHomeScore: number; predictedAwayScore: number }) {
    const prediction = this.predictions.find((p) => String(p._id) === predictionId && String(p.userRef) === requestedUserId);
    if (!prediction) return null;
    Object.assign(prediction, data, { updatedAt: new Date() });
    return prediction;
  }
  async listPredictionFixtures() { return { items: [], total: 0 }; }
  async listUserPredictions() { return { items: [], total: 0 }; }
  async listMatchPredictions() { return { items: [], total: 0 }; }
  async getSeasonStandings() { return { items: [], total: 0 }; }
  async findPredictedMatchIdsForSeason(requestedSeasonId: string) {
    return [...new Set(this.predictions
      .filter((prediction) => String(prediction.seasonRef) === requestedSeasonId)
      .map((prediction) => String(prediction.matchRef)))];
  }
  async listAdminSeasonMatches() { return [...this.matches.values()] as never; }
  async listAdminSeasonPredictions() { return []; }
  async findPredictionsByMatch(matchId: string) {
    return this.predictions.filter((prediction) => String(prediction.matchRef) === matchId);
  }
  async updatePredictionScoreIfStale(predictionId: string, fingerprint: string, update: PredictionScoreUpdate) {
    const prediction = this.predictions.find((p) => String(p._id) === predictionId);
    if (prediction && prediction.resultFingerprint !== fingerprint) {
      Object.assign(prediction, update, { resultFingerprint: fingerprint });
      this.scoreWrites += 1;
    }
  }
  async hasPredictionsForMatch(matchId: string) {
    return this.predictions.some((p) => String(p.matchRef) === matchId);
  }
}

function getErrorCode(error: unknown, code: string): boolean {
  return error instanceof AppError && error.errorCode === code;
}

test("one prediction is allowed per user and match; a duplicate single submission is rejected", async () => {
  const now = new Date("2026-12-21T10:00:00.000Z");
  const repo = new FakePredictionRepository();
  const match = fixture(new Date("2026-12-21T11:00:00.000Z"));
  repo.matches.set(String(match._id), match);
  const service = new PredictionService(repo as never, () => now);

  const first = await service.submit(String(userId), {
    matchRef: String(match._id), predictedHomeScore: 2, predictedAwayScore: 1,
  });
  assert.equal(first.predictedHomeScore, 2);
  await assert.rejects(
    () => service.submit(String(userId), { matchRef: String(match._id), predictedHomeScore: 1, predictedAwayScore: 0 }),
    (error: unknown) => getErrorCode(error, "PREDICTION_ALREADY_EXISTS"),
  );
  assert.equal(repo.predictions.length, 1);
});

test("existing prediction can be edited before the current fixture deadline", async () => {
  const now = new Date("2026-12-21T10:00:00.000Z");
  const repo = new FakePredictionRepository();
  const match = fixture(new Date("2026-12-21T11:00:00.000Z"));
  repo.matches.set(String(match._id), match);
  const service = new PredictionService(repo as never, () => now);
  const created = await service.submit(String(userId), { matchRef: String(match._id), predictedHomeScore: 0, predictedAwayScore: 0 });
  const updated = await service.update(String(userId), created._id, { predictedHomeScore: 3, predictedAwayScore: 1 });
  assert.equal(updated.predictedHomeScore, 3);
  assert.equal(updated.predictedAwayScore, 1);
  assert.equal(repo.predictions.length, 1);
});

test("active users with an unverified email cannot edit an existing prediction", async () => {
  const repo = new FakePredictionRepository();
  const match = fixture(new Date("2026-12-21T11:00:00.000Z"));
  repo.matches.set(String(match._id), match);
  const service = new PredictionService(repo as never, () => new Date("2026-12-21T10:00:00.000Z"));
  const created = await service.submit(String(userId), {
    matchRef: String(match._id), predictedHomeScore: 1, predictedAwayScore: 0,
  });

  repo.userVerified = false;
  await assert.rejects(
    () => service.update(String(userId), created._id, { predictedHomeScore: 2, predictedAwayScore: 0 }),
    (error: unknown) => getErrorCode(error, "PREDICTION_USER_NOT_VERIFIED"),
  );
  assert.equal(repo.predictions[0]?.predictedHomeScore, 1);
});

test("submission and editing are rejected at or after the fixture's 15-minute deadline", async () => {
  const repo = new FakePredictionRepository();
  const match = fixture(new Date("2026-12-21T10:15:00.000Z"));
  repo.matches.set(String(match._id), match);
  const service = new PredictionService(repo as never, () => new Date("2026-12-21T10:00:00.000Z"));
  await assert.rejects(
    () => service.submit(String(userId), { matchRef: String(match._id), predictedHomeScore: 1, predictedAwayScore: 0 }),
    (error: unknown) => getErrorCode(error, "PREDICTION_DEADLINE_PASSED"),
  );
});

test("bulk submission processes valid fixtures and rejects only the fixture whose deadline passed", async () => {
  const now = new Date("2026-12-21T10:00:00.000Z");
  const repo = new FakePredictionRepository();
  const openMatch = fixture(new Date("2026-12-21T11:00:00.000Z"), { matchNumber: 1 });
  const closedMatch = fixture(new Date("2026-12-21T10:10:00.000Z"), { matchNumber: 2 });
  repo.matches.set(String(openMatch._id), openMatch);
  repo.matches.set(String(closedMatch._id), closedMatch);
  const service = new PredictionService(repo as never, () => now);

  const result = await service.submitBulk(String(userId), [
    { matchRef: String(openMatch._id), predictedHomeScore: 2, predictedAwayScore: 1 },
    { matchRef: String(closedMatch._id), predictedHomeScore: 1, predictedAwayScore: 1 },
  ]);
  assert.equal(result.total, 2);
  assert.equal(result.created, 1);
  assert.equal(result.updated, 0);
  assert.equal(result.rejected, 1);
  assert.equal(result.results[0]?.status, "created");
  assert.equal(result.results[1]?.status, "rejected");
  assert.equal(result.results[1]?.errorCode, "PREDICTION_DEADLINE_PASSED");
  assert.equal(repo.predictions.length, 1);
});

test("bulk submission rejects repeated fixture IDs instead of creating ambiguous duplicate entries", async () => {
  const repo = new FakePredictionRepository();
  const match = fixture(new Date("2026-12-21T11:00:00.000Z"));
  repo.matches.set(String(match._id), match);
  const service = new PredictionService(repo as never, () => new Date("2026-12-21T10:00:00.000Z"));
  const item = { matchRef: String(match._id), predictedHomeScore: 1, predictedAwayScore: 0 };
  const result = await service.submitBulk(String(userId), [item, { ...item, predictedHomeScore: 2 }]);
  assert.equal(result.rejected, 2);
  assert.equal(result.created, 0);
  assert.equal(repo.predictions.length, 0);
});

test("settlement recalculation is idempotent and recalculates when an official score changes", async () => {
  const repo = new FakePredictionRepository();
  const completed = fixture(new Date("2026-12-21T09:00:00.000Z"), {
    status: "completed",
    phase: "full_time",
    goals: [goal(homeId, 10), goal(homeId, 20), goal(awayId, 30)],
  });
  repo.matches.set(String(completed._id), completed);
  const prediction: PredictionEntity = {
    _id: new Types.ObjectId(),
    userRef: userId,
    seasonRef: seasonId,
    matchRef: completed._id,
    predictedHomeScore: 2,
    predictedAwayScore: 1,
    points: null,
    scoreBreakdown: null,
    scoreSource: null,
    resultFingerprint: null,
    settledAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  repo.predictions.push(prediction);
  const service = new PredictionService(repo as never);

  await service.recalculateMatch(String(completed._id));
  assert.equal(prediction.points, 10);
  assert.equal(repo.scoreWrites, 1);
  await service.recalculateMatch(String(completed._id));
  assert.equal(repo.scoreWrites, 1);

  completed.goals = [goal(homeId, 10), goal(homeId, 20)];
  await service.recalculateMatch(String(completed._id));
  assert.equal(prediction.points, 5);
  assert.equal(repo.scoreWrites, 2);

  completed.status = "abandoned";
  completed.phase = "second_half";
  await service.recalculateMatch(String(completed._id));
  assert.equal(prediction.points, null);
  assert.equal(prediction.scoreBreakdown, null);
  assert.equal(repo.scoreWrites, 3);
});

test("live match points update provisionally as the on-field score changes and become final at Full Time", async () => {
  const repo = new FakePredictionRepository();
  const live = fixture(new Date("2026-12-21T09:00:00.000Z"), {
    status: "live",
    phase: "first_half",
    actualStartedAt: new Date("2026-12-21T09:00:00.000Z"),
    goals: [],
  });
  repo.matches.set(String(live._id), live);
  const userB = new Types.ObjectId("507f1f77bcf86cd799439006");
  const predictionA: PredictionEntity = {
    _id: new Types.ObjectId(), userRef: userId, seasonRef: seasonId, matchRef: live._id,
    predictedHomeScore: 3, predictedAwayScore: 2, points: null, scoreBreakdown: null,
    scoreSource: null, resultFingerprint: null, settledAt: null, createdAt: new Date(), updatedAt: new Date(),
  };
  const predictionB: PredictionEntity = {
    ...predictionA, _id: new Types.ObjectId(), userRef: userB,
    predictedHomeScore: 1, predictedAwayScore: 0,
  };
  repo.predictions.push(predictionA, predictionB);
  const service = new PredictionService(repo as never);

  await service.recalculateMatch(String(live._id));
  assert.equal(predictionA.points, 0);
  assert.equal(predictionB.points, 2);
  assert.equal(predictionA.scoreSource, "live_match");
  assert.equal(predictionB.scoreSource, "live_match");
  assert.equal(Boolean(predictionB.settledAt), false);

  live.goals = [goal(homeId, 7)];
  await service.recalculateMatch(String(live._id));
  assert.equal(predictionA.points, 5);
  assert.equal(predictionB.points, 10);
  assert.equal(predictionB.scoreBreakdown?.exactScorePoints, 5);
  assert.equal(predictionB.settledAt, null);

  live.status = "completed";
  live.phase = "full_time";
  await service.recalculateMatch(String(live._id));
  assert.equal(predictionA.points, 5);
  assert.equal(predictionB.points, 10);
  assert.equal(predictionB.scoreSource, "match");
  assert.ok((predictionB.settledAt as Date | null) instanceof Date);
});

test("active unverified users can still read their existing predictions", async () => {
  const repo = new FakePredictionRepository();
  repo.userVerified = false;
  const service = new PredictionService(repo as never, () => new Date("2026-12-21T10:00:00.000Z"));

  const result = await service.listMine(String(userId), { page: 1, limit: 20 });
  assert.equal(result.items.length, 0);
});

test("unverified or blocked users cannot submit predictions", async () => {
  const repo = new FakePredictionRepository();
  repo.userVerified = false;
  const match = fixture(new Date("2026-12-21T11:00:00.000Z"));
  repo.matches.set(String(match._id), match);
  const service = new PredictionService(repo as never, () => new Date("2026-12-21T10:00:00.000Z"));

  await assert.rejects(
    () => service.submit(String(userId), { matchRef: String(match._id), predictedHomeScore: 1, predictedAwayScore: 0 }),
    (error: unknown) => getErrorCode(error, "PREDICTION_USER_NOT_VERIFIED"),
  );
  assert.equal(repo.predictions.length, 0);
});

test("editing an existing prediction is rejected once the fixture deadline has passed", async () => {
  const repo = new FakePredictionRepository();
  const match = fixture(new Date("2026-12-21T11:00:00.000Z"));
  repo.matches.set(String(match._id), match);
  const earlyService = new PredictionService(repo as never, () => new Date("2026-12-21T10:00:00.000Z"));
  const created = await earlyService.submit(String(userId), {
    matchRef: String(match._id), predictedHomeScore: 1, predictedAwayScore: 1,
  });
  const lateService = new PredictionService(repo as never, () => new Date("2026-12-21T10:45:00.000Z"));
  await assert.rejects(
    () => lateService.update(String(userId), created._id, { predictedHomeScore: 2, predictedAwayScore: 0 }),
    (error: unknown) => getErrorCode(error, "PREDICTION_DEADLINE_PASSED"),
  );
  assert.equal(repo.predictions[0]?.predictedHomeScore, 1);
});

test("bulk prediction writes are rejected for an unverified user before any fixture is changed", async () => {
  const repo = new FakePredictionRepository();
  repo.userVerified = false;
  const match = fixture(new Date("2026-12-21T11:00:00.000Z"));
  repo.matches.set(String(match._id), match);
  const service = new PredictionService(repo as never, () => new Date("2026-12-21T10:00:00.000Z"));

  await assert.rejects(
    () => service.submitBulk(String(userId), [
      { matchRef: String(match._id), predictedHomeScore: 2, predictedAwayScore: 1 },
    ]),
    (error: unknown) => getErrorCode(error, "PREDICTION_USER_NOT_VERIFIED"),
  );
  assert.equal(repo.predictions.length, 0);
});

test("admin season predictions repair only completed settlements and include matches without predictions", async () => {
  const repo = new FakePredictionRepository();
  const completed = fixture(new Date("2026-12-21T09:00:00.000Z"), {
    matchNumber: 1,
    status: "completed",
    phase: "full_time",
    goals: [goal(homeId, 10), goal(homeId, 20), goal(awayId, 30)],
  });
  const upcoming = fixture(new Date("2026-12-21T11:00:00.000Z"), { matchNumber: 2 });
  repo.matches.set(String(completed._id), completed);
  repo.matches.set(String(upcoming._id), upcoming);

  const completedPrediction: PredictionEntity = {
    _id: new Types.ObjectId(),
    userRef: userId,
    seasonRef: seasonId,
    matchRef: completed._id,
    predictedHomeScore: 2,
    predictedAwayScore: 1,
    points: null,
    scoreBreakdown: null,
    scoreSource: null,
    resultFingerprint: null,
    settledAt: null,
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    updatedAt: new Date("2026-12-01T10:00:00.000Z"),
  };
  const upcomingPrediction: PredictionEntity = {
    ...completedPrediction,
    _id: new Types.ObjectId(),
    matchRef: upcoming._id,
  };
  repo.predictions.push(completedPrediction, upcomingPrediction);
  const service = new PredictionService(repo as never);

  const firstResult = await service.listSeasonPredictionsAdmin(String(seasonId));

  assert.equal(firstResult.matches.length, 2);
  assert.equal(completedPrediction.points, 10);
  assert.equal(repo.scoreWrites, 1);
  assert.equal(upcomingPrediction.points, null);
  assert.equal(upcomingPrediction.resultFingerprint, null);

  await service.listSeasonPredictionsAdmin(String(seasonId));
  assert.equal(repo.scoreWrites, 1);
});



test("admin prediction refresh recalculates live match points as provisional values", async () => {
  const repo = new FakePredictionRepository();
  const live = fixture(new Date("2026-12-21T09:00:00.000Z"), {
    matchNumber: 1,
    status: "live",
    phase: "first_half",
    actualStartedAt: new Date("2026-12-21T09:00:00.000Z"),
    goals: [],
  });
  repo.matches.set(String(live._id), live);
  const prediction: PredictionEntity = {
    _id: new Types.ObjectId(),
    userRef: userId,
    seasonRef: seasonId,
    matchRef: live._id,
    predictedHomeScore: 1,
    predictedAwayScore: 0,
    points: null,
    scoreBreakdown: null,
    scoreSource: null,
    resultFingerprint: null,
    settledAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  repo.predictions.push(prediction);
  const service = new PredictionService(repo as never);

  await service.listSeasonPredictionsAdmin(String(seasonId));
  assert.equal(prediction.points, 2);
  assert.equal(prediction.scoreSource, "live_match");
  assert.equal(prediction.settledAt, null);
  assert.equal(repo.scoreWrites, 1);

  await service.listSeasonPredictionsAdmin(String(seasonId));
  assert.equal(repo.scoreWrites, 1);
});
