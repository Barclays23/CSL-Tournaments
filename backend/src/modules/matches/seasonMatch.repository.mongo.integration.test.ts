import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import { MongoServerError } from "mongodb";
import test from "node:test";
import { AppError } from "../../shared/errors/appError.js";
import { SeasonMatchRepository } from "./seasonMatch.repository.js";
import { SeasonMatchModel } from "./seasonMatch.model.js";
import type { SeasonMatchEntity, SeasonMatchFields, MatchAuditHistoryEntry } from "./seasonMatch.types.js";
import { SeasonModel } from "../seasons/season.model.js";
import { SeasonTeamModel } from "../seasonTeams/seasonTeam.model.js";
import { VenueModel } from "../venues/venue.model.js";
import { TeamModel } from "../teams/team.model.js";
import type { SeasonTeamStatus } from "../seasonTeams/seasonTeam.types.js";
import { knockoutEliminationReason } from "./seasonMatch.eliminationRules.js";
import { SeasonMatchService } from "./seasonMatch.service.js";

const uri = process.env.TEST_MONGODB_URI;
const skipReason = uri ? false : "TEST_MONGODB_URI is not configured (requires a MongoDB replica set)";
const ids = {
  season: new Types.ObjectId(),
  home: new Types.ObjectId(),
  away: new Types.ObjectId(),
  third: new Types.ObjectId(),
  match: new Types.ObjectId(),
  venue: new Types.ObjectId(),
  actor: new Types.ObjectId(),
};

function mappedTeamId(value: unknown): string | null {
  if (value && typeof value === "object" && "_id" in value) {
    return String((value as { _id: unknown })._id);
  }
  return value == null ? null : String(value);
}

function rawSeason() {
  return {
    _id: ids.season,
    seasonNumber: 8901,
    name: "Repository Transaction Test Season",
    normalizedName: "repository-transaction-test-season",
    year: 2026,
    startDate: null,
    endDate: null,
    timeZone: "Asia/Kolkata",
    groupStageEnabled: false,
    isGroupStageCompleted: false,
    knockoutQualifiersPerGroup: 1,
    knockoutStages: ["quarter_final", "semi_final", "final"],
    thirdPlaceMatchEnabled: true,
    homeAndAwayFixtures: false,
    status: "active",
    historyCompleteness: "not_applicable",
    auctionSettings: null,
    auctionLifecycleStatus: "completed",
    pointsRules: { win: 3, draw: 1, loss: 0 },
    standingsTieBreakers: ["points", "goalDifference", "goalsScored", "teamNameAsc"],
    matchRules: null,
    auctionRevision: 0,
    matchOperationRevision: 0,
  };
}

function rawTeam(teamId: Types.ObjectId, status: SeasonTeamStatus = "active", history: Array<{ fromStatus: string; toStatus: string; reason: string; changedAt: Date }> = []) {
  return {
    _id: teamId,
    seasonRef: ids.season,
    teamRef: new Types.ObjectId(),
    displayName: "Transaction Test Team",
    logoSnapshot: null,
    groupRef: null,
    managerRefs: [],
    status,
    participationHistory: history,
  };
}

function rawMatch(stage: SeasonMatchFields["stage"] = "quarter_final", status: SeasonMatchFields["status"] = "completed", matchId = ids.match, matchNumber = 12) {
  return {
    _id: matchId,
    seasonRef: ids.season,
    matchNumber,
    roundNumber: 3,
    stage,
    groupRef: null,
    kickoffAt: new Date("2026-11-20T12:00:00.000Z"),
    venueRef: ids.venue,
    homeSeasonTeamRef: ids.home,
    awaySeasonTeamRef: ids.away,
    status,
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: stage !== "group" },
    },
    actualStartedAt: new Date("2026-11-20T12:00:00.000Z"),
    phase: status === "completed" ? "full_time" : "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    goals: [],
    cards: [],
    penaltyShootout: null,
    winnerSeasonTeamRef: status === "completed" ? ids.home : null,
    notes: null,
    resolutionHistory: [],
    resolution: null,
    replayHistory: [],
    statusHistory: [],
    correctionHistory: [],
    auditHistory: [],
    eventAuditHistory: [],
    createdAt: new Date("2026-11-20T11:00:00.000Z"),
    updatedAt: new Date("2026-11-20T12:45:00.000Z"),
  };
}

function fixtureFields(
  stage: SeasonMatchFields["stage"],
  homeSeasonTeamRef: Types.ObjectId,
  awaySeasonTeamRef: Types.ObjectId,
  matchNumber: number,
): SeasonMatchFields {
  return {
    seasonRef: ids.season,
    matchNumber,
    roundNumber: 1,
    stage,
    groupRef: null,
    kickoffAt: new Date("2026-11-22T12:00:00.000Z"),
    venueRef: ids.venue,
    homeSeasonTeamRef,
    awaySeasonTeamRef,
    status: "scheduled",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: stage !== "group" },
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
  };
}

function audit(match: SeasonMatchEntity, status: SeasonMatchEntity["status"], winner: Types.ObjectId | null): MatchAuditHistoryEntry {
  const timestamp = new Date();
  return {
    action: "status_change",
    actor: ids.actor,
    timestamp,
    previousValue: { status: match.status, winnerSeasonTeamRef: match.winnerSeasonTeamRef },
    newValue: { status, winnerSeasonTeamRef: winner },
    reason: "Mongo transaction integration test",
  };
}

function correctionHistory(match: SeasonMatchEntity, winner: Types.ObjectId, reason = "Corrected the official match record") {
  const timestamp = new Date();
  return {
    reason,
    correctedBy: ids.actor,
    correctedAt: timestamp,
    originalResult: { homeScore: 1, awayScore: 0, goals: [], cards: [], penaltyShootout: null, winnerSeasonTeamRef: ids.home },
    correctedResult: { homeScore: 0, awayScore: 1, goals: [], cards: [], penaltyShootout: null, winnerSeasonTeamRef: winner },
  };
}

function recordedGoals(homeScore: number, awayScore: number) {
  return [
    ...Array.from({ length: homeScore }, () => ({
      _id: new Types.ObjectId(),
      scoringSeasonTeamRef: ids.home,
      scorerPlayerRef: new Types.ObjectId(),
      playerSeasonTeamRef: ids.home,
      goalType: "normal" as const,
      createdAt: new Date("2026-11-20T12:10:00.000Z"),
    })),
    ...Array.from({ length: awayScore }, () => ({
      _id: new Types.ObjectId(),
      scoringSeasonTeamRef: ids.away,
      scorerPlayerRef: new Types.ObjectId(),
      playerSeasonTeamRef: ids.away,
      goalType: "normal" as const,
      createdAt: new Date("2026-11-20T12:15:00.000Z"),
    })),
  ];
}

async function clearAndSeed() {
  await Promise.all([
    SeasonMatchModel.deleteMany({}).exec(),
    SeasonTeamModel.deleteMany({}).exec(),
    SeasonModel.deleteMany({}).exec(),
    VenueModel.deleteMany({}).exec(),
    TeamModel.deleteMany({}).exec(),
  ]);
  await SeasonModel.collection.insertOne(rawSeason());
  await VenueModel.collection.insertOne({
    _id: ids.venue,
    name: "Integration Test Venue",
    normalizedName: "integration-test-venue",
    location: null,
    notes: null,
    status: "active",
    createdAt: new Date("2026-11-20T10:00:00.000Z"),
    updatedAt: new Date("2026-11-20T10:00:00.000Z"),
  });
  await SeasonTeamModel.collection.insertMany([
    rawTeam(ids.home, "active"),
    rawTeam(ids.away, "eliminated", [{
      fromStatus: "active",
      toStatus: "eliminated",
      reason: knockoutEliminationReason("quarter_final", 12),
      changedAt: new Date("2026-11-20T13:00:00.000Z"),
    }]),
    rawTeam(ids.third, "active"),
  ]);
  await SeasonMatchModel.collection.insertOne(rawMatch());
}

async function team(id: Types.ObjectId) {
  return SeasonTeamModel.findById(id).lean().exec();
}

test("MongoDB repository resolution and correction transactions", { skip: skipReason }, async (t) => {
  await mongoose.connect(uri!);
  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  const repository = new SeasonMatchRepository();
  const service = new SeasonMatchService(repository);

  await t.test("replay archives legacy committee-decision goals while keeping live goal validation strict", async () => {
    await clearAndSeed();
    await SeasonModel.updateOne(
      { _id: ids.season },
      { $set: { groupStageEnabled: false, isGroupStageCompleted: false } },
    ).exec();

    const createdAt = new Date("2026-11-20T12:10:00.000Z");
    const goal = (teamId: Types.ObjectId, goalType: string, minute: number) => ({
      _id: new Types.ObjectId(),
      scoringSeasonTeamRef: teamId,
      scorerPlayerRef: new Types.ObjectId(),
      playerSeasonTeamRef: teamId,
      goalType,
      period: "second_half",
      minute,
      addedMinutes: 0,
      createdAt,
    });
    // Match history created before committee_decision was removed from new goal events.
    // The two legacy entries deliberately occupy archived indexes 2 and 3.
    const legacyGoals = [
      goal(ids.home, "normal", 4),
      goal(ids.away, "normal", 8),
      goal(ids.home, "committee_decision", 12),
      goal(ids.away, "committee_decision", 14),
      goal(ids.home, "normal", 16),
    ];
    await SeasonMatchModel.collection.updateOne(
      { _id: ids.match },
      { $set: {
        status: "abandoned",
        phase: "second_half",
        actualStartedAt: new Date("2026-11-20T12:00:00.000Z"),
        resolution: {
          decision: "pending",
          reason: "Awaiting committee decision",
          decidedAt: null,
          decidedBy: null,
          officialResult: null,
          scheduledAt: null,
        },
        goals: legacyGoals,
      } },
    );

    const response = await service.resolveMatch(String(ids.match), {
      decision: "replay",
      kickoffAt: new Date("2026-11-21T12:00:00.000Z"),
      reason: "Replay after review of the interrupted fixture",
    }, String(ids.actor));

    const archived = response.replayHistory?.[0];
    assert.equal(response.status, "scheduled");
    assert.equal(archived?.homeScore, 3);
    assert.equal(archived?.awayScore, 2);
    assert.deepEqual(
      archived?.goals.map(item => item.goalType),
      ["normal", "normal", "committee_decision", "committee_decision", "normal"],
    );

    const saved = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.equal(saved?.status, "scheduled");
    assert.equal(saved?.goals.length, 0);
    assert.equal(saved?.replayHistory?.[0]?.goals.length, 5);
    assert.equal(saved?.replayHistory?.[0]?.goals[2]?.goalType, "committee_decision");

    const invalidNewGoal = new SeasonMatchModel({
      seasonRef: ids.season,
      matchNumber: 98,
      roundNumber: 1,
      stage: "group",
      groupRef: null,
      kickoffAt: new Date("2026-11-21T12:00:00.000Z"),
      venueRef: ids.venue,
      homeSeasonTeamRef: ids.home,
      awaySeasonTeamRef: ids.away,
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
      goals: [goal(ids.home, "committee_decision", 1) as unknown as SeasonMatchFields["goals"][number]],
    });
    assert.match(invalidNewGoal.validateSync()?.errors["goals.0.goalType"]?.message ?? "", /not a valid enum value/);
  });

  await t.test("real service and repository persist group official-result outcomes from saved events", async () => {
    for (const outcome of [
      { homeScore: 2, awayScore: 0, winner: ids.home },
      { homeScore: 1, awayScore: 1, winner: null },
      { homeScore: 0, awayScore: 3, winner: ids.away },
    ]) {
      await clearAndSeed();
      await SeasonModel.updateOne({ _id: ids.season }, { $set: { groupStageEnabled: true, isGroupStageCompleted: false } }).exec();
      await SeasonMatchModel.updateOne(
        { _id: ids.match },
        { $set: {
          stage: "group",
          groupRef: null,
          status: "abandoned",
          phase: "second_half",
          actualStartedAt: new Date("2026-11-20T12:00:00.000Z"),
          tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
          resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
          goals: recordedGoals(outcome.homeScore, outcome.awayScore),
        } },
      ).exec();
      const response = await service.resolveMatch(String(ids.match), {
        decision: "official_result",
        reason: "Committee confirmed the official group result",
      }, String(ids.actor));
      assert.equal(response.status, "completed");
      assert.deepEqual(response.resolution?.officialResult, { originalHomeScore: outcome.homeScore, originalAwayScore: outcome.awayScore, homeAdjustment: 0, awayAdjustment: 0, homeScore: outcome.homeScore, awayScore: outcome.awayScore });
      assert.equal(mappedTeamId(response.winnerSeasonTeamRef), outcome.winner ? String(outcome.winner) : null);
      assert.equal(response.goals.length, outcome.homeScore + outcome.awayScore);
      const saved = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
      assert.equal(saved?.status, "completed");
      assert.equal(saved?.goals.length, outcome.homeScore + outcome.awayScore);
      assert.equal(saved?.winnerSeasonTeamRef ? String(saved.winnerSeasonTeamRef) : null, outcome.winner ? String(outcome.winner) : null);
    }
  });

  await t.test("real transaction voids and reopens the same group fixture once with its full audit history", async () => {
    await clearAndSeed();
    await SeasonModel.updateOne({ _id: ids.season }, { $set: { groupStageEnabled: true, isGroupStageCompleted: false } }).exec();
    await SeasonTeamModel.updateOne({ _id: ids.away, seasonRef: ids.season }, { $set: { status: "active", participationHistory: [] } }).exec();
    const interruption = { status: "abandoned" as const, reason: "Heavy rain stopped the group match", decidedAt: new Date("2026-11-20T12:30:00.000Z") };
    await SeasonMatchModel.updateOne({ _id: ids.match }, { $set: {
      stage: "group",
      status: "abandoned",
      phase: "second_half",
      actualStartedAt: new Date("2026-11-20T12:00:00.000Z"),
      winnerSeasonTeamRef: null,
      resolutionHistory: [interruption],
      resolution: { decision: "pending", reason: interruption.reason, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    } }).exec();
    const original = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.ok(original);
    const voided = await service.resolveMatch(String(ids.match), { decision: "void", reason: "Committee confirmed this fixture should be voided." }, String(ids.actor));
    assert.equal(voided.status, "abandoned");
    assert.equal(voided.resolution?.decision, "void");
    const voidDecision = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.ok(voidDecision?.resolution?.decidedAt);
    assert.equal(voidDecision?.auditHistory?.at(-1)?.action, "status_change");

    const reopened = await service.reopenVoidedMatch(String(ids.match), { reason: "The original fixture is required after schedule review." }, String(ids.actor));
    assert.equal(reopened._id, String(ids.match));
    assert.equal(reopened.status, "abandoned");
    assert.equal(reopened.phase, "second_half");
    assert.equal(reopened.resolution?.decision, "pending");
    assert.equal(reopened.resolution?.reason, interruption.reason);
    assert.equal(reopened.resolutionHistory.length, 1);
    assert.equal(reopened.voidReopenHistory.length, 1);
    assert.equal(reopened.voidReopenHistory[0]?.previousDecision.reason, voidDecision?.resolution?.reason);
    assert.equal(reopened.voidReopenHistory[0]?.previousDecision.decidedAt, voidDecision?.resolution?.decidedAt?.toISOString());
    assert.equal(reopened.voidReopenHistory[0]?.previousDecision.decidedBy, String(voidDecision?.resolution?.decidedBy));
    assert.equal(reopened.auditHistory?.at(-1)?.action, "void_reopened");
    assert.equal(await SeasonMatchModel.countDocuments({ seasonRef: ids.season, stage: "group", homeSeasonTeamRef: ids.home, awaySeasonTeamRef: ids.away }).exec(), 1);
    assert.equal((await team(ids.home))?.status, "active");
    assert.equal((await team(ids.away))?.status, "active");
    assert.equal(reopened.resolutionEligibility?.actions.find(item => item.decision === "void")?.eligible, false);
    assert.equal(reopened.resolutionEligibility?.actions.find(item => item.decision === "official_result")?.eligible, true);
    assert.deepEqual(reopened.clock, {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    });
    assert.equal(original._id.toString(), reopened._id);
  });

  await t.test("concurrent reopen requests accept one writer only", async () => {
    await clearAndSeed();
    await SeasonModel.updateOne({ _id: ids.season }, { $set: { groupStageEnabled: true, isGroupStageCompleted: false } }).exec();
    await SeasonTeamModel.updateOne({ _id: ids.away, seasonRef: ids.season }, { $set: { status: "active", participationHistory: [] } }).exec();
    const interruption = { status: "abandoned" as const, reason: "Rain interruption", decidedAt: new Date("2026-11-20T12:30:00.000Z") };
    await SeasonMatchModel.updateOne({ _id: ids.match }, { $set: {
      stage: "group", status: "abandoned", phase: "second_half",
      resolutionHistory: [interruption],
      resolution: { decision: "pending", reason: interruption.reason, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    } }).exec();
    await service.resolveMatch(String(ids.match), { decision: "void", reason: "Committee void decision" }, String(ids.actor));
    const results = await Promise.allSettled([
      service.reopenVoidedMatch(String(ids.match), { reason: "First concurrent reopening" }, String(ids.actor)),
      service.reopenVoidedMatch(String(ids.match), { reason: "Second concurrent reopening" }, String(ids.actor)),
    ]);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    const saved = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.equal(saved?.voidReopenHistory?.length, 1);
    assert.equal(saved?.resolution?.decision, "pending");
  });

  await t.test("void reopening refuses eliminated participants instead of restoring their team status", async () => {
    await clearAndSeed();
    await SeasonModel.updateOne({ _id: ids.season }, { $set: { groupStageEnabled: true, isGroupStageCompleted: false } }).exec();
    await SeasonMatchModel.updateOne({ _id: ids.match }, { $set: {
      stage: "group", groupRef: null, status: "abandoned", phase: "second_half",
      winnerSeasonTeamRef: null,
      resolutionHistory: [{ status: "abandoned", reason: "Rain interruption", decidedAt: new Date("2026-11-20T12:30:00.000Z") }],
      resolution: { decision: "pending", reason: "Rain interruption", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    } }).exec();
    await service.resolveMatch(String(ids.match), { decision: "void", reason: "Group fixture voided by committee" }, String(ids.actor));
    const before = await team(ids.away);
    await assert.rejects(
      () => service.reopenVoidedMatch(String(ids.match), { reason: "Try to reopen while participant is eliminated" }, String(ids.actor)),
      (error: unknown) => error instanceof AppError && error.errorCode === "VOID_REOPEN_PARTICIPATION_CONFLICT",
    );
    const after = await team(ids.away);
    assert.equal(after?.status, before?.status);
    assert.deepEqual(after?.participationHistory, before?.participationHistory);
    const saved = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.equal(saved?.resolution?.decision, "void");
    assert.equal(saved?.voidReopenHistory?.length ?? 0, 0);
  });

  await t.test("dependent knockout fixtures block group Void reopening", async () => {
    await clearAndSeed();
    await SeasonModel.updateOne({ _id: ids.season }, { $set: { groupStageEnabled: true, isGroupStageCompleted: false } }).exec();
    await SeasonTeamModel.updateOne({ _id: ids.away, seasonRef: ids.season }, { $set: { status: "active", participationHistory: [] } }).exec();
    await SeasonMatchModel.updateOne({ _id: ids.match }, { $set: {
      stage: "group", groupRef: null, status: "cancelled", phase: null, actualStartedAt: null,
      winnerSeasonTeamRef: null,
      resolutionHistory: [{ status: "cancelled", reason: "Venue unavailable", decidedAt: new Date("2026-11-20T12:30:00.000Z") }],
      resolution: { decision: "pending", reason: "Venue unavailable", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    } }).exec();
    await service.resolveMatch(String(ids.match), { decision: "void", reason: "Group fixture voided by committee" }, String(ids.actor));
    const dependentId = new Types.ObjectId();
    await SeasonMatchModel.collection.insertOne(rawMatch("quarter_final", "scheduled", dependentId, 13));
    await assert.rejects(
      () => service.reopenVoidedMatch(String(ids.match), { reason: "Try to reopen with a dependent knockout fixture" }, String(ids.actor)),
      (error: unknown) => error instanceof AppError && error.errorCode === "VOID_REOPEN_AFFECTS_DOWNSTREAM_FIXTURES",
    );
    const saved = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.equal(saved?.resolution?.decision, "void");
    assert.equal(saved?.voidReopenHistory?.length ?? 0, 0);
  });

  await t.test("real service and repository resolve a knockout result from goal events and eliminate only the losing SeasonTeam", async () => {
    await clearAndSeed();
    await SeasonModel.updateOne({ _id: ids.season }, { $set: { groupStageEnabled: false, isGroupStageCompleted: false } }).exec();
    await SeasonMatchModel.updateOne(
      { _id: ids.match },
      { $set: {
        stage: "quarter_final",
        status: "abandoned",
        phase: "second_half",
        actualStartedAt: new Date("2026-11-20T12:00:00.000Z"),
        resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
        goals: recordedGoals(3, 1),
      } },
    ).exec();
    const response = await service.resolveMatch(String(ids.match), {
      decision: "official_result",
      reason: "Committee confirmed the quarter-final winner",
    }, String(ids.actor));
    assert.equal(response.status, "completed");
    assert.equal(mappedTeamId(response.winnerSeasonTeamRef), String(ids.home));
    assert.deepEqual(response.resolution?.officialResult, { originalHomeScore: 3, originalAwayScore: 1, homeAdjustment: 0, awayAdjustment: 0, homeScore: 3, awayScore: 1 });
    assert.equal(response.goals.length, 4);
    assert.equal((await team(ids.home))?.status, "active");
    const eliminated = await team(ids.away);
    assert.equal(eliminated?.status, "eliminated");
    assert.equal(eliminated?.participationHistory?.at(-1)?.toStatus, "eliminated");
    assert.match(eliminated?.participationHistory?.at(-1)?.reason ?? "", /quarter_final/);

    await assert.rejects(
      () => service.resolveMatch(String(ids.match), {
        decision: "official_result",
        reason: "Repeated committee request",
      }, String(ids.actor)),
      (error: unknown) => error instanceof AppError && error.errorCode === "MATCH_RESOLUTION_NOT_REQUIRED",
    );
    assert.equal((await team(ids.away))?.participationHistory?.length, 1);
  });

  await t.test("real service and repository retain semifinal loser eligibility for third place", async () => {
    await clearAndSeed();
    await SeasonTeamModel.updateMany(
      { seasonRef: ids.season },
      { $set: { status: "active", participationHistory: [] } },
    ).exec();
    await SeasonModel.updateOne({ _id: ids.season }, { $set: { groupStageEnabled: false, isGroupStageCompleted: false } }).exec();
    await SeasonMatchModel.updateOne(
      { _id: ids.match },
      { $set: {
        stage: "semi_final",
        status: "abandoned",
        phase: "second_half",
        actualStartedAt: new Date("2026-11-20T12:00:00.000Z"),
        resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
        goals: recordedGoals(0, 2),
      } },
    ).exec();
    const response = await service.resolveMatch(String(ids.match), {
      decision: "official_result",
      reason: "Committee confirmed the semifinal result",
    }, String(ids.actor));
    assert.deepEqual(response.resolution?.officialResult, { originalHomeScore: 0, originalAwayScore: 2, homeAdjustment: 0, awayAdjustment: 0, homeScore: 0, awayScore: 2 });
    assert.equal(mappedTeamId(response.winnerSeasonTeamRef), String(ids.away));
    assert.equal((await team(ids.home))?.status, "active");
    assert.equal((await team(ids.away))?.status, "active");
    assert.equal((await team(ids.home))?.participationHistory?.length, 0);
    assert.equal((await team(ids.away))?.participationHistory?.length, 0);
  });

  await t.test("correction atomically restores prior loser and eliminates corrected loser", async () => {
    await clearAndSeed();
    const existing = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.ok(existing);
    const saved = await repository.correctCompletedMatch(
      String(ids.match),
      existing.updatedAt,
      [],
      [],
      null,
      ids.away,
      correctionHistory(existing, ids.away),
      {
        action: "completed_match_correction",
        actor: ids.actor,
        timestamp: new Date(),
        previousValue: { winnerSeasonTeamRef: ids.home },
        newValue: { winnerSeasonTeamRef: ids.away },
        reason: "Corrected the winner after referee review",
      },
    );
    assert.equal(String(saved?.winnerSeasonTeamRef), String(ids.away));
    const home = await team(ids.home);
    const away = await team(ids.away);
    assert.equal(home?.status, "eliminated");
    assert.equal(away?.status, "active");
    assert.equal(home?.participationHistory?.at(-1)?.fromStatus, "active");
    assert.equal(home?.participationHistory?.at(-1)?.toStatus, "eliminated");
    assert.equal(away?.participationHistory?.at(-1)?.fromStatus, "eliminated");
    assert.equal(away?.participationHistory?.at(-1)?.toStatus, "active");
    assert.match(away?.participationHistory?.at(-1)?.reason ?? "", /reversed/);
  });

  await t.test("dependent later knockout fixture blocks winner-changing correction", async () => {
    await clearAndSeed();
    const dependentId = new Types.ObjectId();
    await SeasonMatchModel.collection.insertOne({
      ...rawMatch("semi_final", "scheduled", dependentId, 13),
      homeSeasonTeamRef: ids.home,
      awaySeasonTeamRef: ids.third,
      winnerSeasonTeamRef: null,
    });
    const existing = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.ok(existing);
    await assert.rejects(
      () => repository.correctCompletedMatch(
        String(ids.match), existing.updatedAt, [], [], null, ids.away, correctionHistory(existing, ids.away),
      ),
      (error: unknown) => error instanceof AppError && error.errorCode === "MATCH_CORRECTION_AFFECTS_DOWNSTREAM_FIXTURES",
    );
    const unchanged = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.equal(String(unchanged?.winnerSeasonTeamRef), String(ids.home));
    assert.equal((await team(ids.away))?.status, "eliminated");
  });

  await t.test("failure after match write rolls back both match and SeasonTeam changes", async () => {
    await clearAndSeed();
    const existing = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.ok(existing);
    await assert.rejects(
      () => repository.applyOperationalUpdate(
        String(ids.match),
        existing.updatedAt,
        { status: "completed", phase: "full_time", winnerSeasonTeamRef: ids.home },
        audit(existing, "completed", ids.home),
        { seasonTeamStatusChanges: [{ seasonTeamId: String(ids.home), reason: "x".repeat(501) }] },
      ),
    );
    const unchanged = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.equal(unchanged?.status, "completed");
    assert.equal(String(unchanged?.winnerSeasonTeamRef), String(ids.home));
    assert.equal((await team(ids.home))?.status, "active");
  });

  await t.test("transient transaction error retries callback without duplicating history", async () => {
    await clearAndSeed();
    const existing = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.ok(existing);
    const originalUpdateOne = SeasonTeamModel.updateOne;
    let attempts = 0;
    (SeasonTeamModel as any).updateOne = function (...args: any[]) {
      attempts += 1;
      if (attempts === 1) {
        return { exec: async () => {
          const error = new MongoServerError({ message: "Injected transient transaction error", errmsg: "Injected transient transaction error" });
          error.addErrorLabel("TransientTransactionError");
          throw error;
        } };
      }
      return originalUpdateOne.apply(SeasonTeamModel, args as Parameters<typeof SeasonTeamModel.updateOne>);
    };
    try {
      const saved = await repository.applyOperationalUpdate(
        String(ids.match),
        existing.updatedAt,
        { status: "completed", phase: "full_time", winnerSeasonTeamRef: ids.home },
        audit(existing, "completed", ids.home),
        { seasonTeamStatusChanges: [{ seasonTeamId: String(ids.home), reason: knockoutEliminationReason("quarter_final", 12) }] },
      );
      assert.ok(saved);
    } finally {
      (SeasonTeamModel as any).updateOne = originalUpdateOne;
    }
    assert.equal(attempts, 2);
    const updatedMatch = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    const eliminated = await team(ids.home);
    assert.equal(updatedMatch?.status, "completed");
    assert.equal(eliminated?.status, "eliminated");
    assert.equal(eliminated?.participationHistory?.length, 1);
  });

  await t.test("concurrent corrections with the same expected version accept one writer only", async () => {
    await clearAndSeed();
    const existing = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.ok(existing);
    const writes = await Promise.allSettled([
      repository.correctCompletedMatch(String(ids.match), existing.updatedAt, [], [], null, ids.home, correctionHistory(existing, ids.home, "Correction A")),
      repository.correctCompletedMatch(String(ids.match), existing.updatedAt, [], [], null, ids.away, correctionHistory(existing, ids.away, "Correction B")),
    ]);
    assert.equal(writes.filter(result => result.status === "fulfilled").length, 1);
    const rejected = writes.find(result => result.status === "rejected") as PromiseRejectedResult;
    assert.ok(rejected.reason instanceof Error);
    const corrected = await SeasonMatchModel.findById(ids.match).lean<SeasonMatchEntity>().exec();
    assert.equal(corrected?.correctionHistory?.length, 1);
  });

  await t.test("repository blocks duplicate knockout team assignment during fixture creation", async () => {
    await clearAndSeed();
    await assert.rejects(
      () => repository.create(fixtureFields("quarter_final", ids.home, ids.third, 13), false),
      (error: unknown) => error instanceof AppError && error.errorCode === "KNOCKOUT_TEAM_ALREADY_ASSIGNED",
    );
    assert.equal(await SeasonMatchModel.countDocuments({ seasonRef: ids.season, stage: "quarter_final" }).exec(), 1);
  });

  await t.test("repository blocks duplicate knockout team assignment during fixture update", async () => {
    await clearAndSeed();
    const currentId = new Types.ObjectId();
    await SeasonMatchModel.collection.insertOne({
      ...fixtureFields("semi_final", ids.third, ids.home, 13),
      _id: currentId,
      createdAt: new Date("2026-11-22T10:00:00.000Z"),
      updatedAt: new Date("2026-11-22T10:00:00.000Z"),
    });
    await assert.rejects(
      () => repository.update(String(currentId), { stage: "quarter_final" }, false, undefined, { requireEditableWithoutEvents: false }),
      (error: unknown) => error instanceof AppError && error.errorCode === "KNOCKOUT_TEAM_ALREADY_ASSIGNED",
    );
    const unchanged = await SeasonMatchModel.findById(currentId).lean<SeasonMatchEntity>().exec();
    assert.equal(unchanged?.stage, "semi_final");
  });

  await t.test("repository excludes the current fixture from its update duplicate check", async () => {
    await clearAndSeed();
    const saved = await repository.update(String(ids.match), { notes: "Fixture self-exclusion check" }, false, undefined, { requireEditableWithoutEvents: false });
    assert.equal(saved?.notes, "Fixture self-exclusion check");
  });

  await t.test("repository allows semifinal participants to appear in the separate third-place stage", async () => {
    await clearAndSeed();
    await SeasonTeamModel.updateMany({ seasonRef: ids.season }, { $set: { status: "active", participationHistory: [] } }).exec();
    await SeasonMatchModel.updateOne({ _id: ids.match }, { $set: { stage: "semi_final", winnerSeasonTeamRef: ids.home } }).exec();

    const created = await repository.create(fixtureFields("third_place", ids.home, ids.away, 13), false);
    assert.equal(created.stage, "third_place");
    assert.equal(String(created.homeSeasonTeamRef), String(ids.home));
    assert.equal(String(created.awaySeasonTeamRef), String(ids.away));
  });

  await t.test("repository rejects a SeasonTeam reference from another season", async () => {
    await clearAndSeed();
    const foreignSeasonTeamId = new Types.ObjectId();
    await assert.rejects(
      () => repository.create(fixtureFields("semi_final", ids.home, foreignSeasonTeamId, 13), false),
      (error: unknown) => error instanceof AppError && error.errorCode === "INVALID_SEASON_TEAMS",
    );
    assert.equal(await SeasonMatchModel.countDocuments({ seasonRef: ids.season, stage: "semi_final" }).exec(), 0);
  });

});
