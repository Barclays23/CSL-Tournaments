import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { SeasonMatchService } from "./seasonMatch.service.js";
import { seasonMatchRescheduleSchema } from "./seasonMatch.schema.js";
import type { SeasonMatchRepository } from "./seasonMatch.repository.js";
import type {
  SeasonMatchEntity,
  SeasonMatchFields,
  SeasonMatchStatusHistoryEntry,
} from "./seasonMatch.types.js";
import type { RescheduleSeasonMatchDto } from "./seasonMatch.dto.js";

const matchId = "507f1f77bcf86cd799439011";
const seasonId = "507f1f77bcf86cd799439012";
const homeId = "507f1f77bcf86cd799439013";
const awayId = "507f1f77bcf86cd799439014";
const groupId = "507f1f77bcf86cd799439015";
const venueId = "507f1f77bcf86cd799439016";
const actorId = "507f1f77bcf86cd799439017";
const originalKickoffAt = new Date("2026-12-10T14:00:00.000Z");
const newKickoffAt = new Date("2027-02-14T15:30:00.000Z");

function createMatch(
  overrides: Partial<SeasonMatchEntity> = {},
): SeasonMatchEntity {
  return {
    _id: new Types.ObjectId(matchId),
    seasonRef: new Types.ObjectId(seasonId),
    matchNumber: 1,
    roundNumber: 1,
    stage: "group",
    groupRef: new Types.ObjectId(groupId),
    kickoffAt: originalKickoffAt,
    venueRef: new Types.ObjectId(venueId),
    homeSeasonTeamRef: new Types.ObjectId(homeId),
    awaySeasonTeamRef: new Types.ObjectId(awayId),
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
      periodElapsedSecondsByPeriod: {
        firstHalf: 0,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    goals: [],
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    notes: null,
    resolutionHistory: [],
    statusHistory: [],
    createdAt: new Date("2026-11-01T10:00:00.000Z"),
    updatedAt: new Date("2026-11-01T10:00:00.000Z"),
    ...overrides,
  };
}

interface Harness {
  service: SeasonMatchService;
  writes: Array<{
    data: Partial<SeasonMatchFields>;
    statusAudit?: {
      expectedStatus: SeasonMatchFields["status"];
      entry: SeasonMatchStatusHistoryEntry;
    };
  }>;
  document: () => SeasonMatchEntity;
}

function makeHarness(
  initial: SeasonMatchEntity = createMatch(),
  seasonOverrides: Record<string, unknown> = {},
): Harness {
  let document = initial;
  const writes: Harness["writes"] = [];
  const season = {
    status: "active",
    auctionLifecycleStatus: "completed",
    startDate: null,
    endDate: null,
    timeZone: "Asia/Kolkata",
    groupStageEnabled: true,
    homeAndAwayFixtures: false,
    pointsRules: { win: 3, draw: 1, loss: 0 },
    matchRules: {
      groupStageDrawAllowed: true,
      knockoutDrawRequiresShootout: true,
      shootoutCountsForMatchScore: false,
      shootoutCountsForPlayerGoals: false,
    },
    ...seasonOverrides,
  };
  const homeTeam = {
    _id: new Types.ObjectId(homeId),
    groupRef: new Types.ObjectId(groupId),
    status: "active",
  };
  const awayTeam = {
    _id: new Types.ObjectId(awayId),
    groupRef: new Types.ObjectId(groupId),
    status: "active",
  };

  const repository = {
    findById: async () => document,
    findSeason: async () => season,
    findSeasonTeam: async (_season: string, id: string) =>
      id === homeId ? homeTeam : awayTeam,
    findGroup: async () => ({ _id: new Types.ObjectId(groupId) }),
    findVenue: async () => ({
      _id: new Types.ObjectId(venueId),
      status: "active",
    }),
    findByNumber: async () => document,
    update: async (
      _id: string,
      data: Partial<SeasonMatchFields>,
      _homeAndAway: boolean,
      statusAudit?: {
        expectedStatus: SeasonMatchFields["status"];
        entry: SeasonMatchStatusHistoryEntry;
      },
    ) => {
      writes.push({ data, statusAudit });
      document = {
        ...document,
        ...data,
        statusHistory: statusAudit
          ? [...(document.statusHistory ?? []), statusAudit.entry]
          : document.statusHistory,
        updatedAt: new Date(),
      };
      return document;
    },
    applyOperationalUpdate: async (
      _id: string,
      _expectedUpdatedAt: Date,
      data: Partial<SeasonMatchFields>,
      auditEntry: import("./seasonMatch.types.js").MatchAuditHistoryEntry,
    ) => {
      writes.push({ data });
      const changedStatus =
        data.status !== undefined && data.status !== document.status;
      document = {
        ...document,
        ...data,
        auditHistory: [...(document.auditHistory ?? []), auditEntry],
        statusHistory: changedStatus
          ? [
              ...(document.statusHistory ?? []),
              {
                fromStatus: document.status,
                toStatus: data.status!,
                reason: auditEntry.reason,
                changedBy: auditEntry.actor,
                changedAt: auditEntry.timestamp,
                fromKickoffAt: document.kickoffAt,
                toKickoffAt: data.kickoffAt ?? document.kickoffAt,
              },
            ]
          : document.statusHistory,
        updatedAt: new Date(),
      };
      return document;
    },
    findPopulatedById: async () => document,
  };

  return {
    service: new SeasonMatchService(
      repository as unknown as SeasonMatchRepository,
    ),
    writes,
    document: () => document,
  };
}

test("approved continuation preserves the abandoned score, events, phase and elapsed clock until resume", async () => {
  const goalId = new Types.ObjectId();
  const startedAt = new Date("2026-12-10T14:00:00.000Z");
  const abandoned = createMatch({
    stage: "final",
    groupRef: null,
    status: "abandoned",
    actualStartedAt: startedAt,
    phase: "first_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 17 * 60,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    goals: [
      {
        _id: goalId,
        scoringSeasonTeamRef: new Types.ObjectId(homeId),
        scorerPlayerRef: new Types.ObjectId(actorId),
        playerSeasonTeamRef: new Types.ObjectId(homeId),
        goalType: "normal",
        period: "first_half",
        minute: 12,
        addedMinutes: 0,
        createdAt: new Date("2026-12-10T14:12:00.000Z"),
      },
    ],
    resolution: {
      decision: "pending",
      reason: "Heavy rain",
      decidedAt: null,
      decidedBy: null,
      officialResult: null,
      scheduledAt: null,
    },
  });
  const harness = makeHarness(abandoned, { isGroupStageCompleted: true });
  const continuationAt = new Date(Date.now() + 60_000);

  const approved = await harness.service.resolveMatch(
    matchId,
    {
      decision: "resume",
      kickoffAt: continuationAt,
      reason: "Committee approved continuation",
    },
    actorId,
  );

  assert.equal(harness.document().status, "abandoned");
  assert.equal(harness.document().phase, "first_half");
  assert.equal(
    harness.document().actualStartedAt?.getTime(),
    startedAt.getTime(),
  );
  assert.equal(
    harness.document().clock.periodElapsedSecondsByPeriod.firstHalf,
    17 * 60,
  );
  assert.equal(harness.document().goals.length, 1);
  assert.equal(approved.resolution?.decision, "resume");

  harness.document().resolution!.scheduledAt = new Date(Date.now() - 1_000);
  const resumed = await harness.service.resumeResolvedMatch(matchId, actorId);
  assert.equal(harness.document().status, "live");
  assert.equal(harness.document().phase, "first_half");
  assert.equal(
    harness.document().actualStartedAt?.getTime(),
    startedAt.getTime(),
  );
  assert.equal(
    harness.document().clock.periodElapsedSecondsByPeriod.firstHalf,
    17 * 60,
  );
  assert.equal(harness.document().clock.isRunning, true);
  assert.equal(harness.document().goals.length, 1);
  assert.equal(resumed.goals.length, 1);
});

test("replay archives the complete abandoned attempt and resets only the active attempt", async () => {
  const startedAt = new Date("2026-12-10T14:00:00.000Z");
  const abandoned = createMatch({
    stage: "final",
    groupRef: null,
    status: "abandoned",
    actualStartedAt: startedAt,
    phase: "first_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 17 * 60,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    goals: [
      {
        _id: new Types.ObjectId(),
        scoringSeasonTeamRef: new Types.ObjectId(homeId),
        scorerPlayerRef: new Types.ObjectId(actorId),
        playerSeasonTeamRef: new Types.ObjectId(homeId),
        goalType: "normal",
        period: "first_half",
        minute: 12,
        addedMinutes: 0,
        createdAt: new Date("2026-12-10T14:12:00.000Z"),
      },
    ],
    resolution: {
      decision: "pending",
      reason: "Heavy rain",
      decidedAt: null,
      decidedBy: null,
      officialResult: null,
      scheduledAt: null,
    },
  });
  const harness = makeHarness(abandoned, { isGroupStageCompleted: true });
  const replayKickoff = new Date(Date.now() + 60_000);

  const response = await harness.service.resolveMatch(
    matchId,
    {
      decision: "replay",
      kickoffAt: replayKickoff,
      reason: "Committee ordered a full replay",
    },
    actorId,
  );

  const current = harness.document();
  assert.equal(current.status, "scheduled");
  assert.equal(current.actualStartedAt, null);
  assert.equal(current.phase, null);
  assert.equal(current.clock.periodElapsedSecondsByPeriod.firstHalf, 0);
  assert.equal(current.goals.length, 0);
  assert.equal(current.replayHistory?.length, 1);
  assert.equal(
    current.replayHistory?.[0]?.actualStartedAt?.getTime(),
    startedAt.getTime(),
  );
  assert.equal(current.replayHistory?.[0]?.phase, "first_half");
  assert.equal(
    current.replayHistory?.[0]?.clock.periodElapsedSecondsByPeriod.firstHalf,
    17 * 60,
  );
  assert.equal(current.replayHistory?.[0]?.goals.length, 1);
  assert.equal(current.replayHistory?.[0]?.homeScore, 1);
  assert.equal(response.replayHistory[0]?.goals.length, 1);
  assert.equal(
    response.replayHistory[0]?.clock.periodElapsedSecondsByPeriod.firstHalf,
    17 * 60,
  );
});

test("Scheduled matches can be postponed with a reason and preserve the original kickoff", async () => {
  const harness = makeHarness(createMatch({ status: "scheduled" }));

  const response = await harness.service.changeStatus(
    matchId,
    { action: "postpone", reason: "Heavy rain at the venue" },
    actorId,
  );

  assert.equal(harness.document().status, "postponed");
  assert.equal(
    harness.document().kickoffAt.getTime(),
    originalKickoffAt.getTime(),
  );
  assert.equal(response.statusHistory.length, 1);
  assert.equal(response.statusHistory[0].fromStatus, "scheduled");
  assert.equal(response.statusHistory[0].toStatus, "postponed");
  assert.equal(response.statusHistory[0].reason, "Heavy rain at the venue");
  assert.equal(
    response.statusHistory[0].fromKickoffAt,
    originalKickoffAt.toISOString(),
  );
  assert.equal(
    response.statusHistory[0].toKickoffAt,
    originalKickoffAt.toISOString(),
  );
});

test("genuinely paused Live matches can be postponed with a reason and preserve the scheduled kickoff", async () => {
  const harness = makeHarness(
    createMatch({
      status: "live",
      actualStartedAt: new Date("2026-12-10T14:00:00.000Z"),
      phase: "first_half",
      clock: {
        isRunning: false,
        clockStartedAt: null,
        periodElapsedSecondsByPeriod: { firstHalf: 300, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
      },
      auditHistory: [{
        action: "pause_clock",
        actor: new Types.ObjectId(actorId),
        timestamp: new Date("2026-12-10T14:05:00.000Z"),
        previousValue: {},
        newValue: {},
        reason: "Unsafe weather conditions",
      }],
    }),
  );

  const response = await harness.service.changeStatus(
    matchId,
    { action: "postpone", reason: "Unsafe weather conditions" },
    actorId,
  );

  assert.equal(harness.document().status, "postponed");
  assert.equal(
    harness.document().kickoffAt.getTime(),
    originalKickoffAt.getTime(),
  );
  assert.equal(response.statusHistory[0].fromStatus, "live");
  assert.equal(response.statusHistory[0].toStatus, "postponed");
  assert.equal(
    response.statusHistory[0].fromKickoffAt,
    originalKickoffAt.toISOString(),
  );
  assert.equal(
    response.statusHistory[0].toKickoffAt,
    originalKickoffAt.toISOString(),
  );
});

test("postponement without a reason is rejected without writing status history", async () => {
  const harness = makeHarness(createMatch({ status: "scheduled" }));

  await assert.rejects(
    () =>
      harness.service.changeStatus(
        matchId,
        { action: "postpone", reason: "" },
        actorId,
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_STATUS_REASON_REQUIRED",
  );

  assert.equal(harness.writes.length, 0);
  assert.equal(harness.document().status, "scheduled");
  assert.equal(harness.document().statusHistory?.length, 0);
});

test("rescheduling a postponed match updates kickoff and records both old and new times", async () => {
  const previousPostponement: SeasonMatchStatusHistoryEntry = {
    fromStatus: "scheduled",
    toStatus: "postponed",
    reason: "Rain",
    changedBy: new Types.ObjectId(actorId),
    changedAt: new Date("2026-11-20T10:00:00.000Z"),
    fromKickoffAt: originalKickoffAt,
    toKickoffAt: originalKickoffAt,
  };
  const harness = makeHarness(
    createMatch({
      status: "postponed",
      statusHistory: [previousPostponement],
    }),
  );

  const response = await harness.service.reschedule(
    matchId,
    { kickoffAt: newKickoffAt, reason: "Venue now available" },
    actorId,
  );

  assert.equal(harness.document().status, "scheduled");
  assert.equal(harness.document().kickoffAt.getTime(), newKickoffAt.getTime());
  assert.equal(harness.document().statusHistory?.length, 2);
  const entry = response.statusHistory[1];
  assert.equal(entry.fromStatus, "postponed");
  assert.equal(entry.toStatus, "scheduled");
  assert.equal(entry.reason, "Venue now available");
  assert.equal(entry.changedBy, actorId);
  assert.equal(entry.fromKickoffAt, originalKickoffAt.toISOString());
  assert.equal(entry.toKickoffAt, newKickoffAt.toISOString());
});

test("postponement cannot change the original kickoff in the same generic update", async () => {
  const harness = makeHarness(createMatch({ status: "scheduled" }));

  await assert.rejects(
    () =>
      harness.service.update(
        matchId,
        {
          status: "postponed",
          kickoffAt: newKickoffAt,
        } as unknown as import("./seasonMatch.dto.js").UpdateSeasonMatchDto,
        actorId,
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_OPERATION_REQUIRES_DEDICATED_ENDPOINT",
  );

  assert.equal(harness.writes.length, 0);
  assert.equal(harness.document().status, "scheduled");
  assert.equal(
    harness.document().kickoffAt.getTime(),
    originalKickoffAt.getTime(),
  );
});

test("rescheduling rejects a missing or invalid new kickoff date", async () => {
  const harness = makeHarness(createMatch({ status: "postponed" }));

  await assert.rejects(
    () =>
      harness.service.reschedule(
        matchId,
        {} as RescheduleSeasonMatchDto,
        actorId,
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "RESCHEDULE_KICKOFF_REQUIRED",
  );

  assert.equal(harness.writes.length, 0);
  assert.equal(harness.document().status, "postponed");
  assert.equal(
    harness.document().kickoffAt.getTime(),
    originalKickoffAt.getTime(),
  );
});

test("reschedule request schema requires kickoffAt and accepts a valid date/time", () => {
  assert.equal(seasonMatchRescheduleSchema.safeParse({}).success, false);
  assert.equal(
    seasonMatchRescheduleSchema.safeParse({ reason: "No date" }).success,
    false,
  );
  assert.equal(
    seasonMatchRescheduleSchema.safeParse({ kickoffAt: "not-a-date" }).success,
    false,
  );
  assert.equal(
    seasonMatchRescheduleSchema.safeParse({
      kickoffAt: "2027-02-14T15:30:00.000Z",
    }).success,
    true,
  );
});

test("rescheduling rejects dates outside the season date window", async () => {
  const harness = makeHarness(createMatch({ status: "postponed" }), {
    startDate: new Date("2027-01-01T00:00:00.000Z"),
    endDate: new Date("2027-12-31T00:00:00.000Z"),
  });

  await assert.rejects(
    () =>
      harness.service.reschedule(
        matchId,
        { kickoffAt: new Date("2028-02-14T15:30:00.000Z") },
        actorId,
      ),
    (error: unknown) =>
      error instanceof AppError && error.errorCode === "FIXTURE_AFTER_SEASON",
  );

  assert.equal(harness.writes.length, 0);
});

test("rescheduling accepts a past kickoff inside the season window but still rejects an unchanged kickoff", async () => {
  const harness = makeHarness(createMatch({ status: "postponed" }), {
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: new Date("2026-12-15T00:00:00.000Z"),
  });
  const pastInSeasonKickoff = new Date("2026-12-02T12:00:00.000Z");

  const response = await harness.service.reschedule(matchId, { kickoffAt: pastInSeasonKickoff }, actorId);
  assert.equal(response.status, "scheduled");
  assert.equal(harness.document().kickoffAt.getTime(), pastInSeasonKickoff.getTime());

  const unchangedHarness = makeHarness(createMatch({
    status: "postponed",
    kickoffAt: pastInSeasonKickoff,
  }), {
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: new Date("2026-12-15T00:00:00.000Z"),
  });
  await assert.rejects(
    () => unchangedHarness.service.reschedule(matchId, { kickoffAt: pastInSeasonKickoff }, actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "RESCHEDULE_KICKOFF_UNCHANGED",
  );
});

test("generic update cannot reopen a postponed match or alter its kickoff", async () => {
  const harness = makeHarness(createMatch({ status: "postponed" }));

  await assert.rejects(
    () =>
      harness.service.update(
        matchId,
        {
          status: "scheduled",
          kickoffAt: newKickoffAt,
        } as unknown as import("./seasonMatch.dto.js").UpdateSeasonMatchDto,
        actorId,
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_OPERATION_REQUIRES_DEDICATED_ENDPOINT",
  );

  await assert.rejects(
    () => harness.service.update(matchId, { kickoffAt: newKickoffAt }, actorId),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_DETAILS_EDIT_NOT_ALLOWED",
  );

  assert.equal(harness.writes.length, 0);
  assert.equal(harness.document().status, "postponed");
});

test("invalid transitions from Postponed remain blocked", async () => {
  const harness = makeHarness(createMatch({ status: "postponed" }));

  await assert.rejects(
    () => harness.service.changeStatus(matchId, { action: "resume" }, actorId),
    (error: unknown) =>
      error instanceof AppError &&
      error.errorCode === "MATCH_RESUME_NOT_ALLOWED",
  );

  assert.equal(harness.writes.length, 0);
  assert.equal(harness.document().statusHistory?.length, 0);
});

test("rescheduling is allowed only for postponed fixtures", async () => {
  const harness = makeHarness(createMatch({ status: "scheduled" }));

  await assert.rejects(
    () =>
      harness.service.reschedule(matchId, { kickoffAt: newKickoffAt }, actorId),
    (error: unknown) =>
      error instanceof AppError && error.errorCode === "MATCH_NOT_POSTPONED",
  );

  assert.equal(harness.writes.length, 0);
});


test("cancelled-match resolution accepts a past kickoff inside the season period", async () => {
  const kickoffAt = new Date("2026-12-02T12:00:00.000Z");
  const harness = makeHarness(createMatch({
    status: "cancelled",
    resolution: { decision: "pending", reason: "Weather", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  }), {
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: new Date("2026-12-15T00:00:00.000Z"),
  });

  await harness.service.resolveMatch(matchId, {
    decision: "reschedule", kickoffAt, reason: "Committee reschedule",
  }, actorId);

  assert.equal(harness.document().status, "scheduled");
  assert.equal(harness.document().kickoffAt.getTime(), kickoffAt.getTime());
});

test("abandoned-match continuation accepts a past kickoff inside the season period", async () => {
  const kickoffAt = new Date("2026-12-02T12:00:00.000Z");
  const harness = makeHarness(createMatch({
    stage: "final", groupRef: null, status: "abandoned",
    actualStartedAt: new Date("2026-12-01T10:00:00.000Z"), phase: "first_half",
    resolution: { decision: "pending", reason: "Rain", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  }), {
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: new Date("2026-12-15T00:00:00.000Z"),
    isGroupStageCompleted: true,
  });

  await harness.service.resolveMatch(matchId, {
    decision: "resume", kickoffAt, reason: "Continue remaining match",
  }, actorId);

  assert.equal(harness.document().status, "abandoned");
  assert.equal(harness.document().resolution?.scheduledAt?.getTime(), kickoffAt.getTime());
});

test("abandoned-match replay accepts a past kickoff inside the season period", async () => {
  const kickoffAt = new Date("2026-12-02T12:00:00.000Z");
  const harness = makeHarness(createMatch({
    stage: "final", groupRef: null, status: "abandoned",
    actualStartedAt: new Date("2026-12-01T10:00:00.000Z"), phase: "first_half",
    resolution: { decision: "pending", reason: "Rain", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  }), {
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: new Date("2026-12-15T00:00:00.000Z"),
    isGroupStageCompleted: true,
  });

  await harness.service.resolveMatch(matchId, {
    decision: "replay", kickoffAt, reason: "Committee ordered replay",
  }, actorId);

  assert.equal(harness.document().status, "scheduled");
  assert.equal(harness.document().kickoffAt.getTime(), kickoffAt.getTime());
});


test("immediate continuation preserves the current kickoff, venue and saved match state", async () => {
  const startedAt = new Date("2026-12-10T14:00:00.000Z");
  const goal = {
    _id: new Types.ObjectId(),
    scoringSeasonTeamRef: new Types.ObjectId(homeId),
    scorerPlayerRef: new Types.ObjectId(actorId),
    playerSeasonTeamRef: new Types.ObjectId(homeId),
    goalType: "normal" as const,
    period: "first_half" as const,
    minute: 12,
    addedMinutes: 0,
    createdAt: new Date("2026-12-10T14:12:00.000Z"),
  };
  const abandoned = createMatch({
    stage: "final", groupRef: null, status: "abandoned",
    actualStartedAt: startedAt, phase: "first_half", goals: [goal],
    clock: {
      isRunning: false, clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 17 * 60, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    resolution: { decision: "pending", reason: "Weather", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  const harness = makeHarness(abandoned, { isGroupStageCompleted: true });
  await harness.service.resolveMatch(matchId, {
    decision: "resume", reason: "Continue immediately",
  }, actorId);

  assert.equal(harness.document().status, "abandoned");
  assert.equal(harness.document().kickoffAt.getTime(), originalKickoffAt.getTime());
  assert.equal(String(harness.document().venueRef), venueId);
  assert.equal(harness.document().resolution?.scheduledAt, null);
  assert.equal(harness.document().actualStartedAt?.getTime(), startedAt.getTime());
  assert.equal(harness.document().phase, "first_half");
  assert.equal(harness.document().clock.periodElapsedSecondsByPeriod.firstHalf, 17 * 60);
  assert.equal(harness.document().goals.length, 1);
  assert.equal(harness.document().goals[0]?._id, goal._id);

  const resumed = await harness.service.resumeResolvedMatch(matchId, actorId);
  assert.equal(harness.document().status, "live");
  assert.equal(harness.document().phase, "first_half");
  assert.equal(harness.document().clock.periodElapsedSecondsByPeriod.firstHalf, 17 * 60);
  assert.equal(harness.document().clock.isRunning, true);
  assert.equal(resumed.goals.length, 1);
});

test("immediate replay archives the prior attempt and reuses the existing kickoff and venue", async () => {
  const startedAt = new Date("2026-12-10T14:00:00.000Z");
  const firstGoal = {
    _id: new Types.ObjectId(),
    scoringSeasonTeamRef: new Types.ObjectId(homeId),
    scorerPlayerRef: new Types.ObjectId(actorId),
    playerSeasonTeamRef: new Types.ObjectId(homeId),
    goalType: "normal" as const,
    period: "first_half" as const,
    minute: 12,
    addedMinutes: 0,
    createdAt: new Date("2026-12-10T14:12:00.000Z"),
  };
  const abandoned = createMatch({
    stage: "final", groupRef: null, status: "abandoned",
    actualStartedAt: startedAt, phase: "first_half", goals: [firstGoal],
    clock: {
      isRunning: false, clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 17 * 60, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    resolution: { decision: "pending", reason: "Weather", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  const harness = makeHarness(abandoned, { isGroupStageCompleted: true });
  const response = await harness.service.resolveMatch(matchId, {
    decision: "replay", reason: "Replay immediately",
  }, actorId);

  assert.equal(harness.document().status, "scheduled");
  assert.equal(harness.document().kickoffAt.getTime(), originalKickoffAt.getTime());
  assert.equal(String(harness.document().venueRef), venueId);
  assert.equal(harness.document().resolution?.scheduledAt, null);
  assert.equal(harness.document().actualStartedAt, null);
  assert.equal(harness.document().phase, null);
  assert.deepEqual(harness.document().clock.periodElapsedSecondsByPeriod, {
    firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0,
  });
  assert.equal(harness.document().goals.length, 0);
  assert.equal(harness.document().replayHistory?.length, 1);
  assert.equal(harness.document().replayHistory?.[0]?.homeScore, 1);
  assert.equal(harness.document().replayHistory?.[0]?.goals.length, 1);
  assert.equal(response.replayHistory.length, 1);
});

test("reschedule continues to require an explicit new kickoff", async () => {
  const { resolveSeasonMatchSchema } = await import("./seasonMatch.schema.js");
  assert.equal(resolveSeasonMatchSchema.safeParse({ decision: "reschedule", reason: "New schedule" }).success, false);
  assert.equal(resolveSeasonMatchSchema.safeParse({ decision: "resume", reason: "Continue now" }).success, true);
  assert.equal(resolveSeasonMatchSchema.safeParse({ decision: "replay", reason: "Replay now" }).success, true);
});
