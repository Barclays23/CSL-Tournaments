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

function makeHarness(initial = createMatch()) {
  let document = initial;
  const assignments: Record<string, string> = { [homePlayer]: homeId, [awayPlayer]: awayId };
  const repository = {
    findById: async () => document,
    findSeason: async () => ({ status: "active", matchRules: {}, pointsRules: null }),
    findPlayer: async (id: string) => assignments[id] ? { _id: new Types.ObjectId(id), status: "active", name: "Shootout Player" } : null,
    findSoldLot: async (_season: string, id: string) => assignments[id] ? { seasonTeamRef: new Types.ObjectId(assignments[id]) } : null,
    findPopulatedById: async () => document,
    savePendingShootoutKickMutation: async (
      _id: string,
      expectedUpdatedAt: Date,
      shootout: NonNullable<SeasonMatchEntity["penaltyShootout"]>,
      auditEntry: NonNullable<SeasonMatchEntity["eventAuditHistory"]>[number],
      kickId?: string,
    ) => {
      if (document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) return null;
      if (kickId && !document.penaltyShootout?.kicks.some((item) => String(item._id) === kickId)) return null;
      document = { ...document, penaltyShootout: shootout, eventAuditHistory: [...(document.eventAuditHistory ?? []), auditEntry], updatedAt: new Date(document.updatedAt.getTime() + 1) };
      return document;
    },
  };
  return { service: new SeasonMatchService(repository as unknown as SeasonMatchRepository), document: () => document };
}
const kick = (seasonTeamRef: string, playerRef: string, result: "scored" | "missed" | "saved") => ({ seasonTeamRef, playerRef, result });

test("individual kick creation calculates the score from scored, missed and saved results", async () => {
  const h = makeHarness();
  const first = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  const second = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "missed"), actorId);
  const third = await h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "saved"), actorId);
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

test("updating a kick preserves identity and sequence, recalculates scores and audits both values", async () => {
  const h = makeHarness();
  await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  const second = await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "missed"), actorId);
  const id = second.penaltyShootout!.kicks[1]!._id;
  const response = await h.service.updateShootoutKick(matchId, id, { result: "scored", reason: "Referee confirmed the goal" }, actorId);
  assert.equal(response.penaltyShootout?.homeTeamScore, 2);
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

test("deleting a kick recalculates scores without rewriting remaining chronological sequence values", async () => {
  const h = makeHarness();
  await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "scored"), actorId);
  const second = await h.service.addShootoutKick(matchId, kick(awayId, awayPlayer, "scored"), actorId);
  await h.service.addShootoutKick(matchId, kick(homeId, homePlayer, "missed"), actorId);
  const response = await h.service.deleteShootoutKick(matchId, second.penaltyShootout!.kicks[1]!._id, actorId, "Wrong player selected");
  assert.equal(response.penaltyShootout?.homeTeamScore, 1);
  assert.equal(response.penaltyShootout?.awayTeamScore, 0);
  assert.deepEqual(response.penaltyShootout?.kicks.map((item) => item.sequence), [1, 3]);
  const audit = h.document().eventAuditHistory?.at(-1);
  assert.equal(audit?.operation, "deleted");
  assert.equal(audit?.eventType, "shootout_kick");
  assert.equal(audit?.newValue, null);
  assert.equal(audit?.reason, "Wrong player selected");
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
