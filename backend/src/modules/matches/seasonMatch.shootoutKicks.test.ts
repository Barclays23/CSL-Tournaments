import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { SeasonMatchService } from "./seasonMatch.service.js";
import type { SeasonMatchRepository } from "./seasonMatch.repository.js";
import type { SeasonMatchEntity } from "./seasonMatch.types.js";

const matchId = "507f1f77bcf86cd799439011";
const seasonId = "507f1f77bcf86cd799439012";
const homeId = "507f1f77bcf86cd799439013";
const awayId = "507f1f77bcf86cd799439014";
const homePlayer = "507f1f77bcf86cd799439015";
const awayPlayer = "507f1f77bcf86cd799439016";
const actorId = "507f1f77bcf86cd799439017";
const outsider = "507f1f77bcf86cd799439018";

function createMatch(overrides: Partial<SeasonMatchEntity> = {}): SeasonMatchEntity {
  return {
    _id: new Types.ObjectId(matchId),
    seasonRef: new Types.ObjectId(seasonId),
    matchNumber: 1,
    roundNumber: 1,
    stage: "final",
    groupRef: null,
    kickoffAt: new Date("2026-12-15T08:00:00.000Z"),
    venueRef: new Types.ObjectId("507f1f77bcf86cd799439019"),
    homeSeasonTeamRef: new Types.ObjectId(homeId),
    awaySeasonTeamRef: new Types.ObjectId(awayId),
    status: "live",
    matchDurationMinutes: 30,
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    actualStartedAt: new Date("2026-12-15T08:00:00.000Z"),
    phase: "penalty_shootout",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    goals: [],
    cards: [],
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    notes: null,
    resolutionHistory: [],
    statusHistory: [],
    correctionHistory: [],
    auditHistory: [],
    eventAuditHistory: [],
    createdAt: new Date("2026-12-15T07:00:00.000Z"),
    updatedAt: new Date("2026-12-15T08:30:00.000Z"),
    ...overrides,
  };
}

function makeHarness(initial = createMatch(), otherTieLegs: SeasonMatchEntity[] = []) {
  let document = initial;
  const assignments: Record<string, string> = { [homePlayer]: homeId, [awayPlayer]: awayId };
  const repository = {
    findById: async () => document,
    findByTieRef: async (_season: string, tieRef: string) => [
      ...otherTieLegs.filter((leg) => String(leg.tieRef) === tieRef),
      ...(String(document.tieRef ?? "") === tieRef ? [document] : []),
    ],
    findSeason: async () => ({ status: "active", matchRules: {}, pointsRules: null }),
    findPlayer: async (id: string) => assignments[id] ? { _id: new Types.ObjectId(id), status: "active", name: "Shootout Player" } : null,
    findSoldLot: async (_season: string, id: string) => assignments[id] ? { seasonTeamRef: new Types.ObjectId(assignments[id]) } : null,
    findPopulatedById: async () => document,
    applyOperationalUpdate: async (
      _id: string,
      expectedUpdatedAt: Date,
      set: Partial<SeasonMatchEntity>,
      auditEntry: NonNullable<SeasonMatchEntity["auditHistory"]>[number],
    ) => {
      if (document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) return null;
      document = {
        ...document,
        ...set,
        auditHistory: [...(document.auditHistory ?? []), auditEntry],
        updatedAt: new Date(document.updatedAt.getTime() + 1),
      };
      return document;
    },
    reopenShootout: async (
      _id: string,
      expectedUpdatedAt: Date,
      shootout: NonNullable<SeasonMatchEntity["penaltyShootout"]>,
      auditEntry: NonNullable<SeasonMatchEntity["auditHistory"]>[number],
    ) => {
      if (document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) return null;
      document = {
        ...document,
        status: "live",
        phase: "penalty_shootout",
        penaltyShootout: shootout,
        winnerSeasonTeamRef: null,
        clock: { ...document.clock, isRunning: false, clockStartedAt: null },
        auditHistory: [...(document.auditHistory ?? []), auditEntry],
        statusHistory: document.status === "completed"
          ? [...(document.statusHistory ?? []), {
              fromStatus: "completed", toStatus: "live", reason: auditEntry.reason,
              changedBy: auditEntry.actor, changedAt: auditEntry.timestamp,
              fromKickoffAt: document.kickoffAt, toKickoffAt: document.kickoffAt,
            }]
          : [...(document.statusHistory ?? [])],
        updatedAt: new Date(document.updatedAt.getTime() + 1),
      };
      return document;
    },
    savePendingShootoutKickMutation: async (
      _id: string,
      expectedUpdatedAt: Date,
      shootout: NonNullable<SeasonMatchEntity["penaltyShootout"]>,
      auditEntries: NonNullable<SeasonMatchEntity["eventAuditHistory"]>,
      kickId?: string,
    ) => {
      if (document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) return null;
      if (kickId && !document.penaltyShootout?.kicks.some((item) => String(item._id) === kickId)) return null;
      document = { ...document, penaltyShootout: shootout, eventAuditHistory: [...(document.eventAuditHistory ?? []), ...auditEntries], updatedAt: new Date(document.updatedAt.getTime() + 1) };
      return document;
    },
  };
  return { service: new SeasonMatchService(repository as unknown as SeasonMatchRepository), document: () => document };
}
const kick = (seasonTeamRef: string, playerRef: string, result: "scored" | "missed" | "saved") => ({ seasonTeamRef, playerRef, result });

test("penalty kicks cannot be added, edited or deleted while the on-field score is unequal", async () => {
  const createdAt = new Date("2026-12-15T08:20:00.000Z");
  const kickOne = {
    _id: new Types.ObjectId(), sequence: 1,
    seasonTeamRef: new Types.ObjectId(homeId), playerRef: new Types.ObjectId(homePlayer),
    result: "scored" as const, createdAt, updatedAt: createdAt,
  };
  const kickTwo = {
    _id: new Types.ObjectId(), sequence: 2,
    seasonTeamRef: new Types.ObjectId(awayId), playerRef: new Types.ObjectId(awayPlayer),
    result: "missed" as const, createdAt, updatedAt: createdAt,
  };
  const unequalGoal = { scoringSeasonTeamRef: new Types.ObjectId(homeId) };

  const addHarness = makeHarness(createMatch({
    goals: [unequalGoal] as never,
    penaltyShootout: { status: "pending", homeTeamScore: 1, awayTeamScore: 0, kicks: [kickOne, kickTwo] },
  }));
  await assert.rejects(
    () => addHarness.service.addShootoutKick(matchId, kick(homeId, homePlayer, "missed"), actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED",
  );
  assert.equal(addHarness.document().penaltyShootout?.kicks.length, 2);

  const updateHarness = makeHarness(createMatch({
    goals: [unequalGoal] as never,
    penaltyShootout: { status: "pending", homeTeamScore: 1, awayTeamScore: 0, kicks: [kickOne, kickTwo] },
  }));
  await assert.rejects(
    () => updateHarness.service.updateShootoutKick(
      matchId,
      String(kickTwo._id),
      { result: "scored", reason: "Correct the saved kick" },
      actorId,
    ),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED",
  );

  const deleteHarness = makeHarness(createMatch({
    goals: [unequalGoal] as never,
    penaltyShootout: { status: "pending", homeTeamScore: 1, awayTeamScore: 0, kicks: [kickOne, kickTwo] },
  }));
  await assert.rejects(
    () => deleteHarness.service.deleteShootoutKick(
      matchId,
      String(kickTwo._id),
      actorId,
      "Remove the kick entered while the on-field score was unequal",
    ),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED",
  );
});

test("penalty kick management uses the current two-leg aggregate, not only the second-leg score", async () => {
  const tieRef = new Types.ObjectId("507f1f77bcf86cd799439020");
  const firstLeg = createMatch({
    _id: new Types.ObjectId("507f1f77bcf86cd799439021"),
    tieRef,
    legNumber: 1,
    status: "completed",
    stage: "semi_final",
    phase: "full_time",
    goals: [{ scoringSeasonTeamRef: new Types.ObjectId(homeId) }] as never,
    homeSeasonTeamRef: new Types.ObjectId(homeId),
    awaySeasonTeamRef: new Types.ObjectId(awayId),
  });
  const secondLeg = createMatch({
    tieRef,
    legNumber: 2,
    stage: "semi_final",
    homeSeasonTeamRef: new Types.ObjectId(awayId),
    awaySeasonTeamRef: new Types.ObjectId(homeId),
    goals: [
      { scoringSeasonTeamRef: new Types.ObjectId(awayId) },
      { scoringSeasonTeamRef: new Types.ObjectId(homeId) },
    ] as never,
  });
  const h = makeHarness(secondLeg, [firstLeg]);

  await assert.rejects(
    () => h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "missed"), actorId),
    (error: unknown) => error instanceof AppError
      && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED"
      && /aggregate score is 2-1/i.test(error.message),
  );

  // The second-leg score itself is 1-0, but the aggregate is 1-1.
  // Penalty Shootout management must therefore remain available.
  const levelAggregateSecondLeg = createMatch({
    tieRef,
    legNumber: 2,
    stage: "semi_final",
    homeSeasonTeamRef: new Types.ObjectId(awayId),
    awaySeasonTeamRef: new Types.ObjectId(homeId),
    goals: [{ scoringSeasonTeamRef: new Types.ObjectId(awayId) }] as never,
  });
  const levelAggregateHarness = makeHarness(levelAggregateSecondLeg, [firstLeg]);
  const allowed = await levelAggregateHarness.service.addShootoutKick(
    matchId,
    kick(awayId, awayPlayer, "missed"),
    actorId,
  );
  assert.equal(allowed.penaltyShootout?.kicks.length, 1);
  assert.equal(allowed.penaltyShootout?.homeTeamScore, 0);
  assert.equal(allowed.penaltyShootout?.awayTeamScore, 0);
});

test("starting or finishing a second-leg shootout requires a tied aggregate, even when the current leg is level", async () => {
  const tieRef = new Types.ObjectId("507f1f77bcf86cd799439030");
  const firstLeg = createMatch({
    _id: new Types.ObjectId("507f1f77bcf86cd799439031"),
    tieRef,
    legNumber: 1,
    stage: "semi_final",
    status: "completed",
    phase: "full_time",
    goals: [{ scoringSeasonTeamRef: new Types.ObjectId(homeId) }] as never,
    homeSeasonTeamRef: new Types.ObjectId(homeId),
    awaySeasonTeamRef: new Types.ObjectId(awayId),
  });
  const secondLegGoals = [
    { scoringSeasonTeamRef: new Types.ObjectId(awayId) },
    { scoringSeasonTeamRef: new Types.ObjectId(homeId) },
  ];
  const startHarness = makeHarness(createMatch({
    tieRef,
    legNumber: 2,
    stage: "semi_final",
    phase: "regular_full_time",
    homeSeasonTeamRef: new Types.ObjectId(awayId),
    awaySeasonTeamRef: new Types.ObjectId(homeId),
    goals: secondLegGoals as never,
  }), [firstLeg]);
  await assert.rejects(
    () => startHarness.service.transitionPhase(matchId, "start_penalty_shootout", actorId),
    (error: unknown) => error instanceof AppError
      && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED"
      && /aggregate score is 2-1/i.test(error.message),
  );

  const createdAt = new Date("2026-12-15T08:20:00.000Z");
  const kicks = Array.from({ length: 6 }, (_, index) => ({
    _id: new Types.ObjectId(),
    sequence: index + 1,
    seasonTeamRef: new Types.ObjectId(index % 2 === 0 ? awayId : homeId),
    playerRef: new Types.ObjectId(index % 2 === 0 ? awayPlayer : homePlayer),
    result: "missed" as const,
    createdAt,
    updatedAt: createdAt,
  }));
  const finishHarness = makeHarness(createMatch({
    tieRef,
    legNumber: 2,
    stage: "semi_final",
    phase: "penalty_shootout",
    homeSeasonTeamRef: new Types.ObjectId(awayId),
    awaySeasonTeamRef: new Types.ObjectId(homeId),
    goals: secondLegGoals as never,
    penaltyShootout: { status: "pending", homeTeamScore: 0, awayTeamScore: 0, kicks },
  }), [firstLeg]);
  await assert.rejects(
    () => finishHarness.service.transitionPhase(matchId, "complete_penalty_shootout", actorId),
    (error: unknown) => error instanceof AppError
      && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED"
      && /aggregate score is 2-1/i.test(error.message),
  );
});

test("starting and finishing a Penalty Shootout require a tied on-field score", async () => {
  const unequalGoal = { scoringSeasonTeamRef: new Types.ObjectId(homeId) };
  const startHarness = makeHarness(createMatch({
    phase: "regular_full_time",
    goals: [unequalGoal] as never,
    penaltyShootout: null,
  }));
  await assert.rejects(
    () => startHarness.service.transitionPhase(matchId, "start_penalty_shootout", actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED",
  );

  const createdAt = new Date("2026-12-15T08:20:00.000Z");
  const finishedKicks = Array.from({ length: 6 }, (_, index) => ({
    _id: new Types.ObjectId(),
    sequence: index + 1,
    seasonTeamRef: new Types.ObjectId(index % 2 === 0 ? homeId : awayId),
    playerRef: new Types.ObjectId(index % 2 === 0 ? homePlayer : awayPlayer),
    result: "missed" as const,
    createdAt,
    updatedAt: createdAt,
  }));
  const finishHarness = makeHarness(createMatch({
    phase: "penalty_shootout",
    goals: [unequalGoal] as never,
    penaltyShootout: { status: "pending", homeTeamScore: 0, awayTeamScore: 0, kicks: finishedKicks },
  }));
  await assert.rejects(
    () => finishHarness.service.transitionPhase(matchId, "complete_penalty_shootout", actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED",
  );
});

test("completing a Match is blocked when shootout is enabled or recorded but the on-field score is not tied", async () => {
  const createdAt = new Date("2026-12-15T08:20:00.000Z");
  const kicks = Array.from({ length: 6 }, (_, index) => ({
    _id: new Types.ObjectId(),
    sequence: index + 1,
    seasonTeamRef: new Types.ObjectId(index % 2 === 0 ? homeId : awayId),
    playerRef: new Types.ObjectId(index % 2 === 0 ? homePlayer : awayPlayer),
    result: "missed" as const,
    createdAt,
    updatedAt: createdAt,
  }));
  const h = makeHarness(createMatch({
    phase: "penalty_shootout_completed",
    goals: [{ scoringSeasonTeamRef: new Types.ObjectId(homeId) }] as never,
    penaltyShootout: { status: "completed", homeTeamScore: 0, awayTeamScore: 0, kicks },
  }));

  await assert.rejects(
    () => h.service.completeMatch(matchId, actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED",
  );

  const configuredOnly = makeHarness(createMatch({
    phase: "regular_full_time",
    goals: [{ scoringSeasonTeamRef: new Types.ObjectId(homeId) }] as never,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    penaltyShootout: null,
  }));
  await assert.rejects(
    () => configuredOnly.service.completeMatch(matchId, actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED",
  );
});

test("Toss after a shootout is blocked when the on-field score becomes unequal", async () => {
  const createdAt = new Date("2026-12-15T08:20:00.000Z");
  const kicks = [
    ...Array.from({ length: 3 }, (_, index) => ({
      _id: new Types.ObjectId(),
      sequence: index + 1,
      seasonTeamRef: new Types.ObjectId(homeId),
      playerRef: new Types.ObjectId(homePlayer),
      result: "missed" as const,
      createdAt,
      updatedAt: createdAt,
    })),
    ...Array.from({ length: 3 }, (_, index) => ({
      _id: new Types.ObjectId(),
      sequence: index + 4,
      seasonTeamRef: new Types.ObjectId(awayId),
      playerRef: new Types.ObjectId(awayPlayer),
      result: "saved" as const,
      createdAt,
      updatedAt: createdAt,
    })),
  ];
  const h = makeHarness(createMatch({
    phase: "penalty_shootout_completed",
    goals: [{ scoringSeasonTeamRef: new Types.ObjectId(homeId) }] as never,
    penaltyShootout: { status: "completed", homeTeamScore: 0, awayTeamScore: 0, kicks },
  }));
  await assert.rejects(
    () => h.service.decideByToss(matchId, {
      winnerSeasonTeamRef: homeId,
      reason: "Toss decision after a completed tied shootout",
    }, actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED",
  );
});

test("Toss after a two-leg shootout reports the actual unequal aggregate score", async () => {
  const tieRef = new Types.ObjectId("507f1f77bcf86cd799439040");
  const firstLeg = createMatch({
    _id: new Types.ObjectId("507f1f77bcf86cd799439041"),
    tieRef,
    legNumber: 1,
    status: "completed",
    stage: "semi_final",
    phase: "full_time",
    goals: [{ scoringSeasonTeamRef: new Types.ObjectId(homeId) }] as never,
    homeSeasonTeamRef: new Types.ObjectId(homeId),
    awaySeasonTeamRef: new Types.ObjectId(awayId),
  });
  const createdAt = new Date("2026-12-15T08:20:00.000Z");
  const kicks = Array.from({ length: 6 }, (_, index) => ({
    _id: new Types.ObjectId(),
    sequence: index + 1,
    seasonTeamRef: new Types.ObjectId(index % 2 === 0 ? awayId : homeId),
    playerRef: new Types.ObjectId(index % 2 === 0 ? awayPlayer : homePlayer),
    result: "missed" as const,
    createdAt,
    updatedAt: createdAt,
  }));
  const secondLeg = createMatch({
    tieRef,
    legNumber: 2,
    stage: "semi_final",
    phase: "penalty_shootout_completed",
    homeSeasonTeamRef: new Types.ObjectId(awayId),
    awaySeasonTeamRef: new Types.ObjectId(homeId),
    goals: [
      { scoringSeasonTeamRef: new Types.ObjectId(awayId) },
      { scoringSeasonTeamRef: new Types.ObjectId(homeId) },
    ] as never,
    penaltyShootout: { status: "completed", homeTeamScore: 0, awayTeamScore: 0, kicks },
  });
  const h = makeHarness(secondLeg, [firstLeg]);

  await assert.rejects(
    () => h.service.decideByToss(matchId, {
      winnerSeasonTeamRef: awayId,
      reason: "Toss decision after a completed tied shootout",
    }, actorId),
    (error: unknown) => error instanceof AppError
      && error.errorCode === "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED"
      && /aggregate score is 2-1/i.test(error.message),
  );
});

test("individual kick creation calculates the score from scored, missed and saved results", async () => {
  const h = makeHarness();
  const first = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  const second = await h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "missed"), actorId);
  const third = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "saved"), actorId);
  const shootout = h.document().penaltyShootout;
  assert.ok(shootout);
  assert.equal(shootout.homeTeamScore, 1);
  assert.equal(shootout.awayTeamScore, 0);
  assert.deepEqual(shootout.kicks.map((item) => item.result), ["scored", "missed", "saved"]);
  assert.deepEqual(shootout.kicks.map((item) => item.sequence), [1, 2, 3]);
  assert.ok(shootout.kicks.every((item) => Types.ObjectId.isValid(String(item._id))));
  assert.equal(first.penaltyShootout?.kicks[0]?._id, second.penaltyShootout?.kicks[0]?._id);
  assert.equal(third.penaltyShootout?.awayTeamScore, 0);
  assert.equal(third.goals.length, 0);
  assert.deepEqual(h.document().eventAuditHistory?.map((entry) => [entry.eventType, entry.operation]), [
    ["shootout_kick", "created"], ["shootout_kick", "created"], ["shootout_kick", "created"],
  ]);
});

test("sudden-death shootouts can record more than 30 kicks", async () => {
  const h = makeHarness();
  for (let index = 0; index < 31; index += 1) {
    const teamId = index % 2 === 0 ? homeId : awayId;
    const playerId = index % 2 === 0 ? homePlayer : awayPlayer;
    await h.service.addShootoutKick(matchId, kick(teamId, playerId, index % 3 === 0 ? "scored" : "missed"), actorId);
  }
  assert.equal(h.document().penaltyShootout?.kicks.length, 31);
});

test("updating a kick preserves identity and sequence, recalculates scores and audits both values", async () => {
  const h = makeHarness();
  await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  const second = await h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "missed"), actorId);
  const id = second.penaltyShootout!.kicks[1]!._id;
  const response = await h.service.updateShootoutKick(matchId, id, { result: "scored", reason: "Referee confirmed the goal" }, actorId);
  assert.equal(response.penaltyShootout?.homeTeamScore, 1);
  assert.equal(response.penaltyShootout?.awayTeamScore, 1);
  assert.equal(response.penaltyShootout?.kicks[1]?._id, id);
  assert.equal(response.penaltyShootout?.kicks[1]?.sequence, 2);
  const audit = h.document().eventAuditHistory?.at(-1);
  assert.equal(audit?.eventType, "shootout_kick");
  assert.equal(audit?.operation, "updated");
  assert.equal(audit?.reason, "Referee confirmed the goal");
  if (audit?.previousValue?.eventType === "shootout_kick" && audit.newValue?.eventType === "shootout_kick") {
    assert.equal(audit.previousValue.result, "missed");
    assert.equal(audit.newValue.result, "scored");
  } else assert.fail("Expected before and after kick audit values");
});

test("adding consecutive kicks for the same team is rejected", async () => {
  const h = makeHarness();
  await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  await assert.rejects(
    () => h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "missed"), actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_TEAM_SEQUENCE_INVALID",
  );
  assert.deepEqual(h.document().penaltyShootout?.kicks.map((item) => item.sequence), [1]);
});

test("reordering a kick shifts the intervening kicks and recalculates its sequence", async () => {
  const createdAt = new Date("2026-12-15T08:00:00.000Z");
  const savedKick = (sequence: number, teamId: string, playerId: string, result: "scored" | "missed" | "saved") => ({
    _id: new Types.ObjectId(),
    sequence,
    seasonTeamRef: new Types.ObjectId(teamId),
    playerRef: new Types.ObjectId(playerId),
    result,
    createdAt,
    updatedAt: createdAt,
  });
  const initialKicks = [
    savedKick(1, homeId, homePlayer, "scored"),
    savedKick(2, awayId, awayPlayer, "missed"),
    savedKick(3, awayId, awayPlayer, "scored"),
    savedKick(4, homeId, homePlayer, "missed"),
    savedKick(5, homeId, homePlayer, "scored"),
  ];
  const h = makeHarness(createMatch({
    penaltyShootout: { status: "pending", homeTeamScore: 2, awayTeamScore: 1, kicks: initialKicks },
  }));
  const ids = initialKicks.map((item) => item._id);

  const response = await h.service.updateShootoutKick(
    matchId,
    String(ids[4]),
    { sequence: 3, reason: "Correct the recorded kick order" },
    actorId,
  );

  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => String(item._id)), [String(ids[0]), String(ids[1]), String(ids[4]), String(ids[2]), String(ids[3])]);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => item.sequence), [1, 2, 3, 4, 5]);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => String(item.seasonTeamRef)), [homeId, awayId, homeId, awayId, homeId]);
  const audit = h.document().eventAuditHistory?.find((entry) => entry.eventId.toString() === String(ids[4]));
  assert.equal(audit?.previousValue?.eventType, "shootout_kick");
  assert.equal(audit?.newValue?.eventType, "shootout_kick");
  if (audit?.previousValue?.eventType === "shootout_kick" && audit.newValue?.eventType === "shootout_kick") {
    assert.equal(audit.previousValue.sequence, 5);
    assert.equal(audit.newValue.sequence, 3);
  }
  const shiftedKickAudit = h.document().eventAuditHistory?.find((entry) =>
    entry.eventId.toString() === String(ids[2]) &&
    entry.previousValue?.eventType === "shootout_kick" &&
    entry.newValue?.eventType === "shootout_kick" &&
    entry.previousValue.sequence === 3 &&
    entry.newValue.sequence === 4,
  );
  assert.ok(shiftedKickAudit, "the shifted kick must also have an audit entry");
});

test("reordering a kick to position one assigns its team to odd positions", async () => {
  const createdAt = new Date("2026-12-15T08:00:00.000Z");
  const savedKick = (sequence: number, teamId: string, playerId: string) => ({
    _id: new Types.ObjectId(), sequence, seasonTeamRef: new Types.ObjectId(teamId),
    playerRef: new Types.ObjectId(playerId), result: sequence % 2 === 0 ? "missed" as const : "scored" as const,
    createdAt, updatedAt: createdAt,
  });
  const initialKicks = [
    savedKick(1, awayId, awayPlayer), savedKick(2, homeId, homePlayer),
    savedKick(3, awayId, awayPlayer), savedKick(4, homeId, homePlayer),
  ];
  const h = makeHarness(createMatch({
    penaltyShootout: { status: "pending", homeTeamScore: 1, awayTeamScore: 1, kicks: initialKicks },
  }));
  const ids = initialKicks.map((item) => item._id);
  const response = await h.service.updateShootoutKick(
    matchId, String(ids[1]), { sequence: 1, reason: "Correct the recorded kick order" }, actorId,
  );

  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => String(item._id)), [
    String(ids[1]), String(ids[0]), String(ids[3]), String(ids[2]),
  ]);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => item.sequence), [1, 2, 3, 4]);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => String(item.seasonTeamRef)), [homeId, awayId, homeId, awayId]);
  assert.equal(response.penaltyShootout?.homeTeamScore, 0);
  assert.equal(response.penaltyShootout?.awayTeamScore, 2);
  assert.equal(h.document().eventAuditHistory?.filter((entry) => entry.operation === "updated").length, 4);
});

test("moving the away team's sixth kick to position two makes away kicks even", async () => {
  const createdAt = new Date("2026-12-15T08:00:00.000Z");
  const initialKicks = Array.from({ length: 6 }, (_, index) => {
    const sequence = index + 1;
    const isHome = sequence % 2 === 1;
    return {
      _id: new Types.ObjectId(), sequence,
      seasonTeamRef: new Types.ObjectId(isHome ? homeId : awayId),
      playerRef: new Types.ObjectId(isHome ? homePlayer : awayPlayer),
      result: "missed" as const, createdAt, updatedAt: createdAt,
    };
  });
  const h = makeHarness(createMatch({
    penaltyShootout: { status: "pending", homeTeamScore: 0, awayTeamScore: 0, kicks: initialKicks },
  }));
  const ids = initialKicks.map((item) => item._id);
  const response = await h.service.updateShootoutKick(
    matchId, String(ids[5]), { sequence: 2, reason: "Correct the recorded kick order" }, actorId,
  );

  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => String(item._id)), [
    String(ids[0]), String(ids[5]), String(ids[2]), String(ids[1]), String(ids[4]), String(ids[3]),
  ]);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => String(item.seasonTeamRef)), [
    homeId, awayId, homeId, awayId, homeId, awayId,
  ]);
});

test("changing a kick to the opposing team normalizes the order even when its overall number stays the same", async () => {
  const createdAt = new Date("2026-12-15T08:00:00.000Z");
  const initialKicks = [
    { _id: new Types.ObjectId(), sequence: 1, seasonTeamRef: new Types.ObjectId(homeId), playerRef: new Types.ObjectId(homePlayer), result: "missed" as const, createdAt, updatedAt: createdAt },
    { _id: new Types.ObjectId(), sequence: 2, seasonTeamRef: new Types.ObjectId(awayId), playerRef: new Types.ObjectId(awayPlayer), result: "missed" as const, createdAt, updatedAt: createdAt },
    { _id: new Types.ObjectId(), sequence: 3, seasonTeamRef: new Types.ObjectId(homeId), playerRef: new Types.ObjectId(homePlayer), result: "missed" as const, createdAt, updatedAt: createdAt },
    { _id: new Types.ObjectId(), sequence: 4, seasonTeamRef: new Types.ObjectId(awayId), playerRef: new Types.ObjectId(awayPlayer), result: "missed" as const, createdAt, updatedAt: createdAt },
    { _id: new Types.ObjectId(), sequence: 5, seasonTeamRef: new Types.ObjectId(homeId), playerRef: new Types.ObjectId(homePlayer), result: "missed" as const, createdAt, updatedAt: createdAt },
  ];
  const h = makeHarness(createMatch({
    penaltyShootout: { status: "pending", homeTeamScore: 0, awayTeamScore: 0, kicks: initialKicks },
  }));
  const ids = initialKicks.map((item) => item._id);

  const response = await h.service.updateShootoutKick(
    matchId,
    String(ids[4]),
    { seasonTeamRef: awayId, playerRef: awayPlayer, reason: "Correct the kicking team" },
    actorId,
  );

  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => String(item._id)), [
    String(ids[1]), String(ids[0]), String(ids[3]), String(ids[2]), String(ids[4]),
  ]);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => item.sequence), [1, 2, 3, 4, 5]);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => String(item.seasonTeamRef)), [
    awayId, homeId, awayId, homeId, awayId,
  ]);
  assert.equal(h.document().eventAuditHistory?.filter((entry) => entry.operation === "updated").length, 5);
});

test("reordering is rejected when team kick counts cannot fill the target parity", async () => {
  const createdAt = new Date("2026-12-15T08:00:00.000Z");
  const initialKicks = [
    { _id: new Types.ObjectId(), sequence: 1, seasonTeamRef: new Types.ObjectId(homeId), playerRef: new Types.ObjectId(homePlayer), result: "scored" as const, createdAt, updatedAt: createdAt },
    { _id: new Types.ObjectId(), sequence: 2, seasonTeamRef: new Types.ObjectId(awayId), playerRef: new Types.ObjectId(awayPlayer), result: "missed" as const, createdAt, updatedAt: createdAt },
    { _id: new Types.ObjectId(), sequence: 3, seasonTeamRef: new Types.ObjectId(homeId), playerRef: new Types.ObjectId(homePlayer), result: "scored" as const, createdAt, updatedAt: createdAt },
  ];
  const h = makeHarness(createMatch({
    penaltyShootout: { status: "pending", homeTeamScore: 2, awayTeamScore: 0, kicks: initialKicks },
  }));

  await assert.rejects(
    () => h.service.updateShootoutKick(matchId, String(initialKicks[1]!._id), {
      sequence: 1, reason: "Correct the recorded kick order",
    }, actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_TEAM_SEQUENCE_INVALID",
  );
  assert.deepEqual(h.document().penaltyShootout?.kicks.map((item) => item.sequence), [1, 2, 3]);
});

test("deleting the last kick recalculates scores and preserves the remaining alternating order", async () => {
  const h = makeHarness();
  await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  await h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "scored"), actorId);
  const third = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "missed"), actorId);
  const response = await h.service.deleteShootoutKick(matchId, third.penaltyShootout!.kicks[2]!._id, actorId, "Wrong player selected");
  assert.equal(response.penaltyShootout?.homeTeamScore, 1);
  assert.equal(response.penaltyShootout?.awayTeamScore, 1);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => item.sequence), [1, 2]);
  const audit = h.document().eventAuditHistory?.at(-1);
  assert.equal(audit?.operation, "deleted");
  assert.equal(audit?.eventType, "shootout_kick");
  assert.equal(audit?.newValue, null);
  assert.equal(audit?.reason, "Wrong player selected");
});

test("deleting an interior kick re-normalizes the remaining sequence and audits every changed number", async () => {
  const h = makeHarness();
  const first = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  const second = await h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "scored"), actorId);
  await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "missed"), actorId);
  const fourth = await h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "scored"), actorId);
  const ids = fourth.penaltyShootout!.kicks.map((item) => String(item._id));

  const response = await h.service.deleteShootoutKick(
    matchId, second.penaltyShootout!.kicks[1]!._id, actorId, "Remove an incorrectly recorded kick",
  );

  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => String(item._id)), [ids[0], ids[3], ids[2]]);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => item.sequence), [1, 2, 3]);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => String(item.seasonTeamRef)), [homeId, awayId, homeId]);
  assert.equal(response.penaltyShootout?.homeTeamScore, 1);
  assert.equal(response.penaltyShootout?.awayTeamScore, 1);

  const shiftedAudit = h.document().eventAuditHistory?.find((entry) =>
    entry.eventId.toString() === ids[3] &&
    entry.operation === "updated" &&
    entry.previousValue?.eventType === "shootout_kick" &&
    entry.newValue?.eventType === "shootout_kick" &&
    entry.previousValue.sequence === 4 &&
    entry.newValue.sequence === 2,
  );
  assert.ok(shiftedAudit, "the kick shifted into the deleted position must be audited");
  const deletedAudit = h.document().eventAuditHistory?.at(-1);
  assert.equal(deletedAudit?.operation, "deleted");
});

test("deleting a kick is rejected with a clear message when the remaining team counts cannot alternate", async () => {
  const h = makeHarness();
  await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  const second = await h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "missed"), actorId);
  await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "missed"), actorId);
  await assert.rejects(
    () => h.service.deleteShootoutKick(matchId, second.penaltyShootout!.kicks[1]!._id, actorId, "Remove incorrect kick"),
    (error: unknown) => error instanceof AppError &&
      error.errorCode === "SHOOTOUT_TEAM_SEQUENCE_INVALID" &&
      /counts must be equal or differ by one/.test(error.message),
  );
  assert.equal(h.document().penaltyShootout?.kicks.length, 3);
});

test("invalid teams, player assignments and kick ids are rejected", async () => {
  const h = makeHarness();
  await assert.rejects(() => h.service.addShootoutKick(matchId, kick(outsider, homePlayer, "scored"), actorId),
    (e: unknown) => e instanceof AppError && e.errorCode === "INVALID_SHOOTOUT_TEAM");
  await assert.rejects(() => h.service.addShootoutKick(matchId, kick(awayId, homePlayer, "scored"), actorId),
    (e: unknown) => e instanceof AppError && e.errorCode === "INVALID_SHOOTOUT_PLAYER");
  await assert.rejects(() => h.service.updateShootoutKick(matchId, outsider, { result: "saved", reason: "Correction" }, actorId),
    (e: unknown) => e instanceof AppError && e.errorCode === "SHOOTOUT_KICK_NOT_FOUND");
  assert.equal(h.document().penaltyShootout, null);
});

test("update and delete operations require correction reasons", async () => {
  const h = makeHarness();
  const added = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  const id = added.penaltyShootout!.kicks[0]!._id;
  await assert.rejects(() => h.service.updateShootoutKick(matchId, id, { result: "missed" }, actorId),
    (e: unknown) => e instanceof AppError && e.errorCode === "MATCH_EVENT_AUDIT_REASON_INVALID");
  await assert.rejects(() => h.service.deleteShootoutKick(matchId, id, actorId),
    (e: unknown) => e instanceof AppError && e.errorCode === "MATCH_EVENT_AUDIT_REASON_INVALID");
});

test("completed shootouts cannot be changed through pending kick operations", async () => {
  const savedKick = {
    _id: new Types.ObjectId(), sequence: 1, seasonTeamRef: new Types.ObjectId(homeId),
    playerRef: new Types.ObjectId(homePlayer), result: "scored" as const, createdAt: new Date(), updatedAt: new Date(),
  };
  const h = makeHarness(createMatch({ penaltyShootout: { status: "completed", homeTeamScore: 1, awayTeamScore: 0, kicks: [savedKick] } }));
  await assert.rejects(() => h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId),
    (e: unknown) => e instanceof AppError && e.errorCode === "SHOOTOUT_ALREADY_COMPLETED");
});

test("stale concurrent updates cannot overwrite an earlier kick write", async () => {
  const h = makeHarness();
  const outcomes = await Promise.allSettled([
    h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId),
    h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "scored"), actorId),
  ]);
  assert.equal(outcomes.filter((item) => item.status === "fulfilled").length, 1);
  const failed = outcomes.find((item) => item.status === "rejected");
  assert.ok(failed && failed.status === "rejected");
  assert.ok(failed.reason instanceof AppError);
  assert.equal(failed.reason.errorCode, "MATCH_EVENT_CONFLICT");
  assert.equal(h.document().penaltyShootout?.kicks.length, 1);
});

test("completed shootout can be reopened with an audited reason and without changing regular match or clock history", async () => {
  const firstKick = {
    _id: new Types.ObjectId(), sequence: 1, seasonTeamRef: new Types.ObjectId(homeId),
    playerRef: new Types.ObjectId(homePlayer), result: "scored" as const,
    createdAt: new Date("2026-12-15T08:20:00.000Z"), updatedAt: new Date("2026-12-15T08:20:00.000Z"),
  };
  const secondKick = {
    _id: new Types.ObjectId(), sequence: 2, seasonTeamRef: new Types.ObjectId(awayId),
    playerRef: new Types.ObjectId(awayPlayer), result: "missed" as const,
    createdAt: new Date("2026-12-15T08:21:00.000Z"), updatedAt: new Date("2026-12-15T08:21:00.000Z"),
  };
  const kickoff = new Date("2026-12-15T08:00:00.000Z");
  const clock = { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } };
  const initial = createMatch({
    status: "completed", phase: "full_time", actualStartedAt: kickoff, kickoffAt: kickoff,
    clock, goals: [
      { _id: new Types.ObjectId(), scoringSeasonTeamRef: new Types.ObjectId(homeId), scorerPlayerRef: new Types.ObjectId(homePlayer), playerSeasonTeamRef: new Types.ObjectId(homeId), goalType: "normal", createdAt: kickoff },
      { _id: new Types.ObjectId(), scoringSeasonTeamRef: new Types.ObjectId(awayId), scorerPlayerRef: new Types.ObjectId(awayPlayer), playerSeasonTeamRef: new Types.ObjectId(awayId), goalType: "normal", createdAt: kickoff },
    ],
    penaltyShootout: { status: "completed", homeTeamScore: 1, awayTeamScore: 0, kicks: [firstKick, secondKick] },
    winnerSeasonTeamRef: new Types.ObjectId(homeId),
  });
  const h = makeHarness(initial);
  const reopened = await h.service.reopenPenaltyShootout(matchId, { reason: "Incorrect penalty kick result recorded" }, actorId);
  assert.equal(reopened.status, "live");
  assert.equal(reopened.phase, "penalty_shootout");
  assert.equal(reopened.penaltyShootout?.status, "pending");
  assert.equal(reopened.penaltyShootout?.homeTeamScore, 1);
  assert.equal(reopened.penaltyShootout?.awayTeamScore, 0);
  assert.equal(reopened.winnerSeasonTeamRef, null);
  assert.equal(h.document().goals.length, 2);
  assert.equal(h.document().kickoffAt.getTime(), kickoff.getTime());
  assert.equal(h.document().actualStartedAt?.getTime(), kickoff.getTime());
  assert.deepEqual(h.document().clock, clock);
  const audit = h.document().auditHistory?.at(-1);
  assert.equal(audit?.action, "shootout_reopened");
  assert.equal(audit?.reason, "Incorrect penalty kick result recorded");
  assert.equal(audit?.previousValue.penaltyShootout?.status, "completed");
  assert.equal(audit?.previousValue.penaltyShootout?.homeTeamScore, 1);
  assert.equal(audit?.newValue.penaltyShootout?.status, "pending");
  assert.equal(h.document().statusHistory?.at(-1)?.fromStatus, "completed");
  assert.equal(h.document().statusHistory?.at(-1)?.toStatus, "live");

  const edited = await h.service.updateShootoutKick(matchId, String(firstKick._id), { result: "missed", reason: "Referee confirmed it missed" }, actorId);
  assert.equal(edited.penaltyShootout?.homeTeamScore, 0);
  const added = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  assert.equal(added.penaltyShootout?.homeTeamScore, 1);
  const deleted = await h.service.deleteShootoutKick(matchId, String(added.penaltyShootout!.kicks[2]!._id), actorId, "Remove incorrect home kick");
  assert.equal(deleted.penaltyShootout?.awayTeamScore, 0);
  const restoredGoal = await h.service.updateShootoutKick(
    matchId,
    String(firstKick._id),
    { result: "scored", reason: "Restore the corrected scoring kick" },
    actorId,
  );
  assert.equal(restoredGoal.penaltyShootout?.homeTeamScore, 1);

  await assert.rejects(
    () => h.service.transitionPhase(matchId, "complete_penalty_shootout", actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "SHOOTOUT_MINIMUM_KICKS_NOT_MET",
  );
  const fifth = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  const sixth = await h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "missed"), actorId);
  const seventh = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "missed"), actorId);
  const eighth = await h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "missed"), actorId);
  assert.deepEqual(
    [fifth, sixth, seventh, eighth].at(-1)?.penaltyShootout?.kicks.reduce(
      (counts, item) => {
        if (String(item.seasonTeamRef) === homeId) counts.home += 1;
        if (String(item.seasonTeamRef) === awayId) counts.away += 1;
        return counts;
      },
      { home: 0, away: 0 },
    ),
    { home: 3, away: 3 },
  );

  const phaseCompleted = await h.service.transitionPhase(matchId, "complete_penalty_shootout", actorId);
  assert.equal(phaseCompleted.phase, "penalty_shootout_completed");
  assert.equal(phaseCompleted.penaltyShootout?.status, "completed");
  assert.equal(phaseCompleted.penaltyShootout?.homeTeamScore, 2);
  assert.equal(phaseCompleted.penaltyShootout?.awayTeamScore, 0);

  const tossEligibility = await h.service.getResolutionEligibility(matchId);
  assert.equal(tossEligibility.toss.eligible, false);
  assert.match(tossEligibility.toss.reason ?? "", /completed Penalty Shootout score is also tied/);

  const matchCompleted = await h.service.completeMatch(matchId, actorId);
  assert.equal(matchCompleted.status, "completed");
  assert.equal(matchCompleted.phase, "full_time");
  assert.equal(matchCompleted.winnerSeasonTeamRef, homeId);
  assert.equal(matchCompleted.penaltyShootout?.status, "completed");
  assert.equal(matchCompleted.penaltyShootout?.homeTeamScore, 2);
  assert.equal(matchCompleted.penaltyShootout?.awayTeamScore, 0);
  assert.equal(matchCompleted.goals.length, 2);
});

test("a Live completed shootout can be reopened from either shootout phase and its saved kicks become editable", async () => {
  const createdAt = new Date("2026-12-15T08:20:00.000Z");
  const savedKick = (sequence: number, teamId: string, playerId: string, result: "scored" | "missed") => ({
    _id: new Types.ObjectId(),
    sequence,
    seasonTeamRef: new Types.ObjectId(teamId),
    playerRef: new Types.ObjectId(playerId),
    result,
    createdAt,
    updatedAt: createdAt,
  });
  for (const phase of ["penalty_shootout_completed", "penalty_shootout"] as const) {
    const kicks = [
      savedKick(1, homeId, homePlayer, "scored"),
      savedKick(2, awayId, awayPlayer, "missed"),
    ];
    const h = makeHarness(createMatch({
      status: "live",
      phase,
      penaltyShootout: { status: "completed", homeTeamScore: 1, awayTeamScore: 0, kicks },
    }));
    const reopened = await h.service.reopenPenaltyShootout(
      matchId,
      { reason: "Correct the completed shootout before completing the Match" },
      actorId,
    );
    assert.equal(reopened.status, "live");
    assert.equal(reopened.phase, "penalty_shootout");
    assert.equal(reopened.penaltyShootout?.status, "pending");
    assert.equal(reopened.penaltyShootout?.homeTeamScore, 1);
    assert.equal(reopened.penaltyShootout?.awayTeamScore, 0);
    assert.deepEqual(reopened.penaltyShootout?.kicks.map((item) => String(item._id)), kicks.map((item) => String(item._id)));
    assert.deepEqual(h.document().statusHistory, []);

    const edited = await h.service.updateShootoutKick(
      matchId,
      String(kicks[0]!._id),
      { result: "missed", reason: "Correct the first recorded kick" },
      actorId,
    );
    assert.equal(edited.penaltyShootout?.homeTeamScore, 0);
    assert.equal(edited.penaltyShootout?.status, "pending");
    const added = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
    assert.equal(added.penaltyShootout?.kicks.length, 3);
    const deleted = await h.service.deleteShootoutKick(
      matchId,
      String(kicks[0]!._id),
      actorId,
      "Remove the incorrectly recorded first kick",
    );
    assert.equal(deleted.penaltyShootout?.kicks.length, 2);
  }
});

test("correcting a Live match back to Penalty Shootout also reopens a completed shootout for kick management", async () => {
  const createdAt = new Date("2026-12-15T08:20:00.000Z");
  const kicks = [
    {
      _id: new Types.ObjectId(), sequence: 1,
      seasonTeamRef: new Types.ObjectId(homeId), playerRef: new Types.ObjectId(homePlayer),
      result: "scored" as const, createdAt, updatedAt: createdAt,
    },
    {
      _id: new Types.ObjectId(), sequence: 2,
      seasonTeamRef: new Types.ObjectId(awayId), playerRef: new Types.ObjectId(awayPlayer),
      result: "missed" as const, createdAt, updatedAt: createdAt,
    },
  ];
  const h = makeHarness(createMatch({
    status: "live",
    phase: "penalty_shootout_completed",
    penaltyShootout: { status: "completed", homeTeamScore: 1, awayTeamScore: 0, kicks },
  }));
  const corrected = await h.service.correctPhase(
    matchId,
    { phase: "penalty_shootout", reason: "Return to the shootout to correct a recorded kick" },
    actorId,
  );
  assert.equal(corrected.status, "live");
  assert.equal(corrected.phase, "penalty_shootout");
  assert.equal(corrected.penaltyShootout?.status, "pending");
  assert.equal(corrected.penaltyShootout?.homeTeamScore, 1);
  assert.equal(corrected.penaltyShootout?.awayTeamScore, 0);
  assert.deepEqual(corrected.penaltyShootout?.kicks.map((item) => String(item._id)), kicks.map((item) => String(item._id)));
  const audit = h.document().auditHistory?.at(-1);
  assert.equal(audit?.action, "phase_correction");
  assert.equal(audit?.previousValue.penaltyShootout?.status, "completed");
  assert.equal(audit?.newValue.penaltyShootout?.status, "pending");

  const edited = await h.service.updateShootoutKick(
    matchId,
    String(kicks[0]!._id),
    { result: "missed", reason: "Correct the previously recorded kick" },
    actorId,
  );
  assert.equal(edited.penaltyShootout?.homeTeamScore, 0);
});

test("a tied shootout can be completed after three kicks per team and unlocks Toss", async () => {
  const createdAt = new Date("2026-12-15T08:00:00.000Z");
  const kicks = Array.from({ length: 6 }, (_, index) => {
    const sequence = index + 1;
    const isHome = sequence % 2 === 1;
    return {
      _id: new Types.ObjectId(),
      sequence,
      seasonTeamRef: new Types.ObjectId(isHome ? homeId : awayId),
      playerRef: new Types.ObjectId(isHome ? homePlayer : awayPlayer),
      result: "missed" as const,
      createdAt,
      updatedAt: createdAt,
    };
  });
  const h = makeHarness(createMatch({
    status: "live",
    phase: "penalty_shootout",
    actualStartedAt: createdAt,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    penaltyShootout: { status: "pending", homeTeamScore: 0, awayTeamScore: 0, kicks },
  }));

  const completed = await h.service.transitionPhase(matchId, "complete_penalty_shootout", actorId);
  assert.equal(completed.phase, "penalty_shootout_completed");
  assert.equal(completed.penaltyShootout?.status, "completed");
  assert.equal(completed.penaltyShootout?.homeTeamScore, 0);
  assert.equal(completed.penaltyShootout?.awayTeamScore, 0);
  assert.equal(completed.tossEligible, true);
  assert.deepEqual(completed.resolutionEligibility.toss, { eligible: true, reason: null });

  const eligibility = await h.service.getResolutionEligibility(matchId);
  assert.deepEqual(eligibility.toss, { eligible: true, reason: null });
  await assert.rejects(
    () => h.service.completeMatch(matchId, actorId),
    (error: unknown) => error instanceof AppError && error.errorCode === "KNOCKOUT_WINNER_REQUIRED",
  );
});

test("shootout reopening requires a valid reason and an authenticated administrator", async () => {
  const savedKick = {
    _id: new Types.ObjectId(), sequence: 1, seasonTeamRef: new Types.ObjectId(homeId),
    playerRef: new Types.ObjectId(homePlayer), result: "scored" as const, createdAt: new Date(), updatedAt: new Date(),
  };
  const completed = createMatch({
    status: "completed", phase: "full_time",
    penaltyShootout: { status: "completed", homeTeamScore: 1, awayTeamScore: 0, kicks: [savedKick] },
    winnerSeasonTeamRef: new Types.ObjectId(homeId),
  });
  const h = makeHarness(completed);
  await assert.rejects(() => h.service.reopenPenaltyShootout(matchId, { reason: " " }, actorId),
    (e: unknown) => e instanceof AppError && e.errorCode === "SHOOTOUT_REOPEN_REASON_REQUIRED");
  await assert.rejects(() => h.service.reopenPenaltyShootout(matchId, { reason: "Valid correction reason" }),
    (e: unknown) => e instanceof AppError && e.errorCode === "UNAUTHENTICATED");
  assert.equal(h.document().status, "completed");
});

test("a completed shootout cannot be reopened for group stage, disabled rules or another resolution", async () => {
  const savedKick = {
    _id: new Types.ObjectId(), sequence: 1, seasonTeamRef: new Types.ObjectId(homeId),
    playerRef: new Types.ObjectId(homePlayer), result: "scored" as const, createdAt: new Date(), updatedAt: new Date(),
  };
  for (const overrides of [
    { stage: "group" as const },
    { tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } } },
    { tossDecision: { decision: "toss" as const, winnerSeasonTeamRef: new Types.ObjectId(homeId), reason: "Recorded toss decision", decidedAt: new Date(), decidedBy: new Types.ObjectId(actorId) } },
  ]) {
    const h = makeHarness(createMatch({
      status: "completed", phase: "full_time",
      penaltyShootout: { status: "completed", homeTeamScore: 1, awayTeamScore: 0, kicks: [savedKick] },
      winnerSeasonTeamRef: new Types.ObjectId(homeId), ...overrides,
    }));
    await assert.rejects(() => h.service.reopenPenaltyShootout(matchId, { reason: "Correct the completed shootout" }, actorId),
      (e: unknown) => e instanceof AppError && e.errorCode === "SHOOTOUT_REOPEN_NOT_ALLOWED");
  }
});
