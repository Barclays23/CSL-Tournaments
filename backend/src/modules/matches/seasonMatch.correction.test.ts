import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { requireAdmin } from "../../middlewares/authorizeAdmin.middleware.js";
import type { Request, Response } from "express";
import { SeasonMatchService } from "./seasonMatch.service.js";
import type { SeasonMatchRepository } from "./seasonMatch.repository.js";
import type { SeasonMatchEntity } from "./seasonMatch.types.js";

const ids = {
  match: "507f1f77bcf86cd799439011",
  season: "507f1f77bcf86cd799439012",
  home: "507f1f77bcf86cd799439013",
  away: "507f1f77bcf86cd799439014",
  player: "507f1f77bcf86cd799439015",
  admin: "507f1f77bcf86cd799439016",
};

function completedMatch(
  overrides: Partial<SeasonMatchEntity> = {},
): SeasonMatchEntity {
  const home = new Types.ObjectId(ids.home);
  const away = new Types.ObjectId(ids.away);
  const player = new Types.ObjectId(ids.player);
  return {
    _id: new Types.ObjectId(ids.match),
    seasonRef: new Types.ObjectId(ids.season),
    matchNumber: 1,
    roundNumber: 1,
    stage: "group",
    groupRef: new Types.ObjectId("507f1f77bcf86cd799439017"),
    kickoffAt: new Date("2026-10-01T12:00:00.000Z"),
    venueRef: new Types.ObjectId("507f1f77bcf86cd799439018"),
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
    status: "completed",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: (overrides.stage ?? "group") !== "group" },
    },
    actualStartedAt: null,
    phase: "full_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 0,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    goals: [
      {
        _id: new Types.ObjectId("507f1f77bcf86cd799439019"),
        scoringSeasonTeamRef: home,
        scorerPlayerRef: player,
        playerSeasonTeamRef: home,
        goalType: "normal",
        createdAt: new Date("2026-10-01T12:30:00.000Z"),
      },
    ],
    penaltyShootout: null,
    winnerSeasonTeamRef: home,
    notes: null,
    resolutionHistory: [],
    statusHistory: [],
    correctionHistory: [],
    createdAt: new Date("2026-10-01T10:00:00.000Z"),
    updatedAt: new Date("2026-10-01T13:00:00.000Z"),
    ...overrides,
  };
}

function serviceFor(match = completedMatch(), playerStatus = "active") {
  let persistedHistory: unknown;
  let persistedGoals: unknown;
  let persistedCards: unknown;
  let persistedOnFieldPenaltyEvents: unknown;
  let persistedEventAudit: unknown;
  const repository = {
    findById: async () => match,
    findSeason: async () => ({
      status: "active",
      isGroupStageCompleted: match.stage !== "group",
      groupStageEnabled: true,
      matchRules: {
        groupStageDrawAllowed: true,
        knockoutDrawRequiresShootout: true,
      },
      pointsRules: { win: 3, draw: 1, loss: 0 },
    }),
    findPlayer: async () => ({ status: playerStatus }),
    findSoldLot: async () => ({ seasonTeamRef: new Types.ObjectId(ids.home) }),
    correctCompletedMatch: async (
      _id: string,
      _updatedAt: Date,
      goals: unknown,
      cards: unknown,
      onFieldPenaltyEvents: unknown,
      _shootout: unknown,
      _winner: unknown,
      history: unknown,
      _audit: unknown,
      eventAudit: unknown,
    ) => {
      persistedGoals = goals;
      persistedCards = cards;
      persistedOnFieldPenaltyEvents = onFieldPenaltyEvents;
      persistedHistory = history;
      persistedEventAudit = eventAudit;
      return match;
    },
    findPopulatedById: async () => ({
      ...match,
      goals: [],
      homeSeasonTeamRef: match.homeSeasonTeamRef,
      awaySeasonTeamRef: match.awaySeasonTeamRef,
      venueRef: match.venueRef,
      winnerSeasonTeamRef: null,
    }),
  };
  return {
    service: new SeasonMatchService(
      repository as unknown as SeasonMatchRepository,
    ),
    getHistory: () => persistedHistory as any,
    getGoals: () => persistedGoals as any,
    getCards: () => persistedCards as any,
    getOnFieldPenaltyEvents: () => persistedOnFieldPenaltyEvents as any,
    getEventAudit: () => persistedEventAudit as any,
  };
}

test("correction route authorization rejects non-admin users and permits admins", () => {
  let rejected: unknown;
  let continued = false;
  requireAdmin(
    { user: { id: ids.admin, role: "user" } } as Request,
    {} as Response,
    (error) => {
      rejected = error;
    },
  );
  assert.ok(rejected instanceof AppError);
  assert.equal((rejected as AppError).statusCode, 403);
  assert.equal((rejected as AppError).errorCode, "FORBIDDEN");

  requireAdmin(
    { user: { id: ids.admin, role: "admin", emailVerified: true } } as Request,
    {} as Response,
    (error) => {
      assert.equal(error, undefined);
      continued = true;
    },
  );
  assert.equal(continued, true);
});

test("completed match correction requires an authenticated admin identity and reason", async () => {
  const { service } = serviceFor();
  await assert.rejects(
    () =>
      service.correctCompletedMatch(ids.match, {
        reason: "Fix score",
        goals: [],
        penaltyShootout: null,
      }),
    (error: unknown) =>
      error instanceof AppError && error.errorCode === "FORBIDDEN",
  );
  await assert.rejects(
    () =>
      service.correctCompletedMatch(
        ids.match,
        { reason: "  ", goals: [], penaltyShootout: null },
        ids.admin,
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_CORRECTION_REASON_REQUIRED",
  );
});

test("only completed matches can be corrected", async () => {
  const { service } = serviceFor(completedMatch({ status: "live" }));
  await assert.rejects(
    () =>
      service.correctCompletedMatch(
        ids.match,
        { reason: "Correct result", goals: [], penaltyShootout: null },
        ids.admin,
      ),
    (error: unknown) =>
      error instanceof AppError && error.errorCode === "MATCH_NOT_COMPLETED",
  );
});

test("correction revalidates the result and records original and corrected snapshots", async () => {
  const original = completedMatch();
  const { service, getHistory, getGoals } = serviceFor(original);
  await service.correctCompletedMatch(
    ids.match,
    {
      reason: "The original goal was incorrectly awarded.",
      goals: [],
      penaltyShootout: null,
    },
    ids.admin,
  );

  const history = getHistory();
  assert.equal(history.reason, "The original goal was incorrectly awarded.");
  assert.equal(String(history.correctedBy), ids.admin);
  assert.ok(history.correctedAt instanceof Date);
  assert.equal(history.originalResult.homeScore, 1);
  assert.equal(history.originalResult.awayScore, 0);
  assert.equal(history.correctedResult.homeScore, 0);
  assert.equal(history.correctedResult.awayScore, 0);
  assert.equal(history.originalResult.goals.length, 1);
  assert.equal(history.correctedResult.goals.length, 0);
  assert.equal(getGoals().length, 0);
});

test("unchanged historical goal events are preserved without revalidating current player status", async () => {
  const original = completedMatch();
  const originalGoalId = String(original.goals[0]._id);
  const { service, getGoals } = serviceFor(original, "inactive");
  await service.correctCompletedMatch(
    ids.match,
    {
      reason: "Confirm the existing goal event while correcting the result.",
      goals: [
        {
          scoringSeasonTeamRef: ids.home,
          scorerPlayerRef: ids.player,
          goalType: "normal",
        },
      ],
      penaltyShootout: null,
    },
    ids.admin,
  );
  assert.equal(String(getGoals()[0]._id), originalGoalId);
});

test("knockout correction must satisfy the configured penalty shootout rules", async () => {
  const knockout = completedMatch({ stage: "final", groupRef: null });
  const { service } = serviceFor(knockout);
  await assert.rejects(
    () =>
      service.correctCompletedMatch(
        ids.match,
        {
          reason: "Correct the recorded final score",
          goals: [],
          penaltyShootout: null,
        },
        ids.admin,
      ),
    (error: unknown) =>
      error instanceof AppError && error.errorCode === "SHOOTOUT_REQUIRED",
  );
});

test("completed-match correction preserves saved and missed on-field penalty events when omitted", async () => {
  const existingEvent = {
    _id: new Types.ObjectId("507f1f77bcf86cd799439020"),
    seasonTeamRef: new Types.ObjectId(ids.home),
    playerRef: new Types.ObjectId(ids.player),
    result: "saved" as const,
    period: "first_half" as const,
    minute: 17,
    addedMinutes: 0,
    createdAt: new Date("2026-10-01T12:17:00.000Z"),
    updatedAt: new Date("2026-10-01T12:17:00.000Z"),
  };
  const existingGoal = {
    _id: new Types.ObjectId("507f1f77bcf86cd799439019"),
    scoringSeasonTeamRef: new Types.ObjectId(ids.home),
    scorerPlayerRef: new Types.ObjectId(ids.player),
    playerSeasonTeamRef: new Types.ObjectId(ids.home),
    goalType: "normal" as const,
    createdAt: new Date("2026-10-01T12:30:00.000Z"),
  };
  const original = completedMatch({
    actualStartedAt: new Date("2026-10-01T12:00:00.000Z"),
    goals: [existingGoal],
    onFieldPenaltyEvents: [existingEvent],
  });
  const { service, getOnFieldPenaltyEvents, getHistory, getEventAudit } = serviceFor(original);
  await service.correctCompletedMatch(ids.match, {
    reason: "Correction confirmed the original saved penalty incident.",
    goals: [{ _id: String(existingGoal._id), scoringSeasonTeamRef: ids.home, scorerPlayerRef: ids.player, goalType: "normal" }],
    penaltyShootout: null,
  }, ids.admin);
  const persisted = getOnFieldPenaltyEvents();
  assert.equal(persisted.length, 1);
  assert.equal(String(persisted[0]._id), String(existingEvent._id));
  assert.equal(persisted[0].result, "saved");
  assert.equal(String(persisted[0].seasonTeamRef), ids.home);
  assert.equal(persisted[0].minute, 17);
  assert.equal(getHistory().originalResult.onFieldPenaltyEvents.length, 1);
  assert.equal(getHistory().correctedResult.onFieldPenaltyEvents.length, 1);
  assert.equal(getEventAudit().some((entry: any) => String(entry.eventId) === String(existingEvent._id)), false);
});

test("ordinary goal CRUD and generic updates remain unavailable for completed matches", async () => {
  const { service } = serviceFor();
  const goalId = "507f1f77bcf86cd799439019";
  const goal = {
    scoringSeasonTeamRef: ids.home,
    scorerPlayerRef: ids.player,
    goalType: "normal" as const,
  };
  await assert.rejects(
    () => service.addGoal(ids.match, goal),
    (e: unknown) => e instanceof AppError && e.errorCode === "MATCH_TERMINAL",
  );
  await assert.rejects(
    () => service.updateGoal(ids.match, goalId, goal),
    (e: unknown) => e instanceof AppError && e.errorCode === "MATCH_TERMINAL",
  );
  await assert.rejects(
    () => service.deleteGoal(ids.match, goalId),
    (e: unknown) => e instanceof AppError && e.errorCode === "MATCH_TERMINAL",
  );
  await assert.rejects(
    () => service.update(ids.match, { notes: "Bypass attempt" }),
    (e: unknown) => e instanceof AppError && e.errorCode === "MATCH_TERMINAL",
  );
});

test("ordinary completed-match correction is rejected for a Toss-decided match without clearing its decision", async () => {
  const tossMatch = completedMatch({
    stage: "final",
    groupRef: null,
    winnerSeasonTeamRef: new Types.ObjectId(ids.home),
    tossDecision: {
      decision: "toss",
      winnerSeasonTeamRef: new Types.ObjectId(ids.home),
      reason: "Recorded Toss winner",
      decidedAt: new Date("2026-10-01T13:00:00.000Z"),
      decidedBy: new Types.ObjectId(ids.admin),
    },
  });
  const { service } = serviceFor(tossMatch);
  await assert.rejects(
    () => service.correctCompletedMatch(ids.match, { reason: "Change the result", goals: [], penaltyShootout: null }, ids.admin),
    (error: unknown) => error instanceof AppError && error.errorCode === "MATCH_TOSS_CORRECTION_NOT_ALLOWED",
  );
  assert.equal(String(tossMatch.tossDecision?.winnerSeasonTeamRef), ids.home);
  assert.equal(String(tossMatch.winnerSeasonTeamRef), ids.home);
});

function completedCard(
  overrides: Partial<NonNullable<SeasonMatchEntity["cards"]>[number]> = {},
) {
  return {
    _id: new Types.ObjectId("507f1f77bcf86cd799439020"),
    seasonTeamRef: new Types.ObjectId(ids.home),
    playerRef: new Types.ObjectId(ids.player),
    cardType: "yellow_card" as const,
    period: "first_half" as const,
    minute: 9,
    addedMinutes: 0,
    createdAt: new Date("2026-10-01T12:09:00.000Z"),
    ...overrides,
  };
}

const preserveGoal = {
  scoringSeasonTeamRef: ids.home,
  scorerPlayerRef: ids.player,
  goalType: "normal" as const,
};

test("completed match correction updates a card and records previous and new values", async () => {
  const existingCard = completedCard();
  const original = completedMatch({
    actualStartedAt: new Date("2026-10-01T12:00:00.000Z"),
    cards: [existingCard],
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 900,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  const { service, getCards, getEventAudit } = serviceFor(original);
  await service.correctCompletedMatch(
    ids.match,
    {
      reason: "Referee report confirms a red card.",
      goals: [preserveGoal],
      cards: [
        {
          _id: String(existingCard._id),
          seasonTeamRef: ids.home,
          playerRef: ids.player,
          cardType: "red_card",
          period: "first_half",
          minute: 9,
          addedMinutes: 0,
        },
      ],
      penaltyShootout: null,
    },
    ids.admin,
  );

  assert.equal(getCards().length, 1);
  assert.equal(getCards()[0].cardType, "red_card");
  assert.equal(String(getCards()[0]._id), String(existingCard._id));
  const audit = getEventAudit().find(
    (entry: any) => String(entry.eventId) === String(existingCard._id),
  );
  assert.equal(audit.operation, "updated");
  assert.equal(audit.previousValue.cardType, "yellow_card");
  assert.equal(audit.newValue.cardType, "red_card");
});

test("completed match correction can add and delete cards with event audit history", async () => {
  const existingCard = completedCard();
  const original = completedMatch({
    actualStartedAt: new Date("2026-10-01T12:00:00.000Z"),
    cards: [existingCard],
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 900,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  const { service, getCards, getEventAudit } = serviceFor(original);
  await service.correctCompletedMatch(
    ids.match,
    {
      reason: "Correct missing and incorrectly recorded cards.",
      goals: [preserveGoal],
      cards: [
        {
          seasonTeamRef: ids.home,
          playerRef: ids.player,
          cardType: "yellow_card",
          period: "first_half",
          minute: 12,
          addedMinutes: 0,
        },
      ],
      penaltyShootout: null,
    },
    ids.admin,
  );

  assert.equal(getCards().length, 1);
  assert.notEqual(String(getCards()[0]._id), String(existingCard._id));
  assert.equal(getCards()[0].minute, 12);
  const deleted = getEventAudit().find(
    (entry: any) => String(entry.eventId) === String(existingCard._id),
  );
  const created = getEventAudit().find(
    (entry: any) => String(entry.eventId) === String(getCards()[0]._id),
  );
  assert.equal(deleted.operation, "deleted");
  assert.equal(deleted.previousValue.cardType, "yellow_card");
  assert.equal(created.operation, "created");
  assert.equal(created.newValue.minute, 12);
});
