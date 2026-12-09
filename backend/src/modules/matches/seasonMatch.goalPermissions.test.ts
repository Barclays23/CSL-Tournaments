import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { SeasonMatchService } from "./seasonMatch.service.js";
import type { SeasonMatchRepository } from "./seasonMatch.repository.js";
import type {
  SeasonMatchEntity,
  SeasonMatchStatus,
} from "./seasonMatch.types.js";

const matchId = "507f1f77bcf86cd799439011";
const goalId = "507f1f77bcf86cd799439018";
const statuses: SeasonMatchStatus[] = [
  "scheduled",
  "live",
  "postponed",
  "completed",
  "cancelled",
  "abandoned",
];

function makeMatch(
  status: SeasonMatchStatus,
  goals: unknown[] = [],
  cards: unknown[] = [],
): SeasonMatchEntity {
  return {
    _id: new Types.ObjectId(matchId),
    seasonRef: new Types.ObjectId("507f1f77bcf86cd799439012"),
    matchNumber: 1,
    roundNumber: 1,
    stage: "group",
    groupRef: new Types.ObjectId("507f1f77bcf86cd799439015"),
    kickoffAt: new Date("2027-01-01T12:00:00.000Z"),
    venueRef: new Types.ObjectId("507f1f77bcf86cd799439016"),
    homeSeasonTeamRef: new Types.ObjectId("507f1f77bcf86cd799439013"),
    awaySeasonTeamRef: new Types.ObjectId("507f1f77bcf86cd799439014"),
    status,
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    actualStartedAt:
      status === "live" ? new Date("2027-01-01T12:00:00.000Z") : null,
    phase:
      status === "live"
        ? "first_half"
        : status === "completed"
          ? "full_time"
          : null,
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 600,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    goals: goals as SeasonMatchEntity["goals"],
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    notes: null,
    resolutionHistory: [],
    statusHistory: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...({ cards } as object),
  } as SeasonMatchEntity;
}

function makeService(match: SeasonMatchEntity): SeasonMatchService {
  const repository = {
    findById: async () => match,
    findSeason: async () => ({
      status: "active",
      auctionLifecycleStatus: "completed",
    }),
  };
  return new SeasonMatchService(repository as unknown as SeasonMatchRepository);
}

const goalInput = {
  scoringSeasonTeamRef: "507f1f77bcf86cd799439013",
  scorerPlayerRef: "507f1f77bcf86cd799439019",
  goalType: "normal" as const,
};

async function persistUpdatedGoal(match: SeasonMatchEntity) {
  let persistedGoal: SeasonMatchEntity["goals"][number] | undefined;
  const repository = {
    findById: async () => match,
    findSeason: async () => ({
      status: "active",
      matchRules: {
        groupStageDrawAllowed: true,
        knockoutDrawRequiresShootout: true,
      },
      pointsRules: { win: 3, draw: 1, loss: 0 },
    }),
    findPlayer: async () => ({ status: "active" }),
    findSoldLot: async () => ({
      seasonTeamRef: match.homeSeasonTeamRef,
    }),
    updateGoalWithWinner: async (
      _matchId: string,
      _goalId: string,
      goal: SeasonMatchEntity["goals"][number],
    ) => {
      persistedGoal = goal;
      return match;
    },
    findPopulatedById: async () => ({
      ...match,
      goals: persistedGoal ? [persistedGoal] : [],
    }),
  };
  const service = new SeasonMatchService(
    repository as unknown as SeasonMatchRepository,
  );

  await service.updateGoal(
    matchId,
    goalId,
    { ...goalInput, reason: "Corrected referee record" },
    "507f1f77bcf86cd799439020",
  );
  assert.ok(persistedGoal, "the updated goal should be sent to persistence");
  return persistedGoal;
}

test("editing a goal preserves its original event identity and timestamp", async () => {
  const matchCreatedAt = new Date("2026-11-27T03:00:00.000Z");
  const goalCreatedAt = new Date("2026-11-27T03:26:00.000Z");
  const match = makeMatch("live", [
    {
      _id: new Types.ObjectId(goalId),
      scoringSeasonTeamRef: new Types.ObjectId("507f1f77bcf86cd799439013"),
      scorerPlayerRef: new Types.ObjectId("507f1f77bcf86cd799439019"),
      playerSeasonTeamRef: new Types.ObjectId("507f1f77bcf86cd799439013"),
      goalType: "normal",
      createdAt: goalCreatedAt,
    },
  ]);
  match.createdAt = matchCreatedAt;
  match.updatedAt = matchCreatedAt;

  const persistedGoal = await persistUpdatedGoal(match);

  assert.equal(String(persistedGoal._id), goalId);
  assert.equal(
    persistedGoal.createdAt?.toISOString(),
    goalCreatedAt.toISOString(),
  );
});

test("editing a legacy goal without an embedded timestamp preserves its mapped fallback time", async () => {
  const matchCreatedAt = new Date("2026-11-20T10:00:00.000Z");
  const match = makeMatch("live", [
    {
      _id: new Types.ObjectId(goalId),
      scoringSeasonTeamRef: new Types.ObjectId("507f1f77bcf86cd799439013"),
      scorerPlayerRef: new Types.ObjectId("507f1f77bcf86cd799439019"),
      playerSeasonTeamRef: new Types.ObjectId("507f1f77bcf86cd799439013"),
      goalType: "normal",
    },
  ]);
  match.createdAt = matchCreatedAt;
  match.updatedAt = matchCreatedAt;

  const persistedGoal = await persistUpdatedGoal(match);

  assert.equal(String(persistedGoal._id), goalId);
  assert.equal(
    persistedGoal.createdAt?.toISOString(),
    matchCreatedAt.toISOString(),
  );
});

test("goal creation, editing and deletion are rejected for every non-Live status except an unresolved abandoned attempt", async () => {
  for (const status of statuses.filter(
    (value) => value !== "live" && value !== "abandoned",
  )) {
    const match = makeMatch(status, [{ _id: new Types.ObjectId(goalId) }]);
    const service = makeService(match);
    for (const [operation, run] of [
      ["create", () => service.addGoal(matchId, goalInput)],
      ["edit", () => service.updateGoal(matchId, goalId, goalInput)],
      ["delete", () => service.deleteGoal(matchId, goalId)],
    ] as const) {
      await assert.rejects(
        run,
        (error: unknown) =>
          error instanceof AppError &&
          error.statusCode === 409 &&
          error.errorCode ===
            (["completed", "cancelled", "abandoned"].includes(status)
              ? "MATCH_TERMINAL"
              : "MATCH_GOAL_MANAGEMENT_NOT_ALLOWED"),
        `${operation} must be blocked for ${status}`,
      );
    }
  }
});

test("unresolved abandoned attempts allow audited goal correction but settled attempts remain read-only", async () => {
  const service = makeService(makeMatch("live"));
  const internal = service as unknown as {
    assertGoalManagementAllowed: (match: SeasonMatchEntity) => void;
  };
  assert.doesNotThrow(() =>
    internal.assertGoalManagementAllowed(makeMatch("live")),
  );
  const pending = makeMatch("abandoned");
  pending.actualStartedAt = new Date("2027-01-01T12:00:00.000Z");
  pending.phase = "first_half";
  pending.resolution = {
    decision: "pending",
    reason: "Weather stopped play",
    decidedAt: null,
    decidedBy: null,
    officialResult: null,
    scheduledAt: null,
  };
  assert.doesNotThrow(() => internal.assertGoalManagementAllowed(pending));
  const settled = {
    ...pending,
    resolution: { ...pending.resolution!, decision: "void" as const },
  };
  assert.throws(
    () => internal.assertGoalManagementAllowed(settled),
    (error: unknown) =>
      error instanceof AppError && error.errorCode === "MATCH_TERMINAL",
  );
});

test("a Committee Decision goal is untimed and retains no player attribution", async () => {
  const cancelled = makeMatch("cancelled");
  cancelled.resolution = {
    decision: "pending",
    reason: "Awaiting committee decision",
    decidedAt: null,
    decidedBy: null,
    officialResult: null,
    scheduledAt: null,
  };
  const service = makeService(cancelled);
  const internal = service as unknown as {
    buildGoal: (
      match: SeasonMatchEntity,
      input: {
        scoringSeasonTeamRef: string;
        scorerPlayerRef?: string | null;
        goalType: "normal" | "own_goal" | "committee_decision";
        period?: "first_half" | "second_half" | "extra_time_first_half" | "extra_time_second_half" | null;
        minute?: number | null;
        addedMinutes?: number | null;
      },
    ) => Promise<SeasonMatchEntity["goals"][number]>;
  };
  const goal = await internal.buildGoal(cancelled, {
    scoringSeasonTeamRef: "507f1f77bcf86cd799439013",
    goalType: "committee_decision",
    period: "first_half",
    minute: 8,
    addedMinutes: 1,
  });
  assert.equal(goal.goalType, "committee_decision");
  assert.equal(goal.scorerPlayerRef, null);
  assert.equal(goal.playerSeasonTeamRef, null);
  assert.equal(goal.period, undefined);
  assert.equal(goal.minute, undefined);
});

test("a referee-confirmed on-field goal can be added to an unresolved abandoned attempt with its original time", async () => {
  const abandoned = makeMatch("abandoned");
  abandoned.actualStartedAt = new Date("2027-01-01T12:00:00.000Z");
  abandoned.phase = "half_time";
  abandoned.resolution = {
    decision: "pending",
    reason: "Goal controversy",
    decidedAt: null,
    decidedBy: null,
    officialResult: null,
    scheduledAt: null,
  };
  const repository = {
    findPlayer: async () => ({ status: "active" }),
    findSoldLot: async () => ({ seasonTeamRef: abandoned.homeSeasonTeamRef }),
  };
  const service = new SeasonMatchService(repository as unknown as SeasonMatchRepository);
  const internal = service as unknown as {
    buildGoal: (
      match: SeasonMatchEntity,
      input: {
        scoringSeasonTeamRef: string;
        scorerPlayerRef?: string | null;
        goalType: "normal" | "own_goal" | "committee_decision";
        period?: "first_half" | "second_half" | "extra_time_first_half" | "extra_time_second_half" | null;
        minute?: number | null;
        addedMinutes?: number | null;
      },
      allowCompletedCorrection?: boolean,
      existingTiming?: undefined,
      allowInterruptedCorrection?: boolean,
    ) => Promise<SeasonMatchEntity["goals"][number]>;
  };
  const goal = await internal.buildGoal(abandoned, {
    scoringSeasonTeamRef: "507f1f77bcf86cd799439013",
    scorerPlayerRef: "507f1f77bcf86cd799439019",
    goalType: "normal",
    period: "first_half",
    minute: 8,
  }, false, undefined, true);
  assert.equal(goal.goalType, "normal");
  assert.equal(String(goal.scorerPlayerRef), "507f1f77bcf86cd799439019");
  assert.equal(goal.period, "first_half");
  assert.equal(goal.minute, 8);
});

test("fixture scheduling fields cannot be changed once a Match has actually started", async () => {
  const service = makeService(makeMatch("live"));
  await assert.rejects(
    () =>
      service.update(matchId, {
        kickoffAt: new Date("2027-01-02T12:00:00.000Z"),
      }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 409 &&
      error.errorCode === "FIXTURE_LOCKED_AFTER_KICKOFF",
  );
});

test("Postponed fixtures require a dedicated operation and terminal matches remain locked", async () => {
  const postponedService = makeService(makeMatch("postponed"));
  await assert.rejects(
    () => postponedService.update(matchId, { notes: "Attempted edit" }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 409 &&
      error.errorCode === "MATCH_DETAILS_EDIT_NOT_ALLOWED",
  );

  for (const status of ["completed", "cancelled", "abandoned"] as const) {
    const service = makeService(makeMatch(status));
    await assert.rejects(
      () => service.update(matchId, { notes: "Attempted edit" }),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === 409 &&
        error.errorCode === "MATCH_TERMINAL",
      `Match details must not be editable for ${status}`,
    );
  }
});
