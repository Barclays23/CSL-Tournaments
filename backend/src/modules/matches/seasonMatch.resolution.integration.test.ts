import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { SeasonMatchService } from "./seasonMatch.service.js";
import type { SeasonMatchRepository } from "./seasonMatch.repository.js";
import type { SeasonMatchEntity } from "./seasonMatch.types.js";

const id = {
  match: "607f1f77bcf86cd799439001",
  season: "607f1f77bcf86cd799439002",
  home: "607f1f77bcf86cd799439003",
  away: "607f1f77bcf86cd799439004",
  admin: "607f1f77bcf86cd799439005",
  venue: "607f1f77bcf86cd799439006",
};

function interruptedMatch(stage: SeasonMatchEntity["stage"] = "group"): SeasonMatchEntity {
  return {
    _id: new Types.ObjectId(id.match),
    seasonRef: new Types.ObjectId(id.season),
    matchNumber: 12,
    roundNumber: 3,
    stage,
    groupRef: stage === "group" ? new Types.ObjectId("607f1f77bcf86cd799439007") : null,
    kickoffAt: new Date("2026-11-20T12:00:00.000Z"),
    venueRef: new Types.ObjectId(id.venue),
    homeSeasonTeamRef: new Types.ObjectId(id.home),
    awaySeasonTeamRef: new Types.ObjectId(id.away),
    status: "abandoned",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: stage !== "group" },
    },
    actualStartedAt: new Date("2026-11-20T12:00:00.000Z"),
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 600, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    goals: [],
    cards: [],
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    notes: null,
    resolutionHistory: [{ status: "abandoned", reason: "Unsafe weather conditions", decidedAt: new Date("2026-11-20T12:30:00.000Z") }],
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    statusHistory: [],
    correctionHistory: [],
    replayHistory: [],
    auditHistory: [],
    eventAuditHistory: [],
    createdAt: new Date("2026-11-20T11:00:00.000Z"),
    updatedAt: new Date("2026-11-20T12:45:00.000Z"),
  };
}

function harness(initial = interruptedMatch(), groupStageEnabled = true) {
  let document = initial;
  const teams = new Map([
    [id.home, { status: "active" as string, history: [] as unknown[] }],
    [id.away, { status: "active" as string, history: [] as unknown[] }],
  ]);
  const writes: Array<{ set: Partial<SeasonMatchEntity>; options: unknown }> = [];
  const repository = {
    findById: async () => ({ ...document }),
    findSeason: async () => ({
      status: "active",
      auctionLifecycleStatus: "completed",
      groupStageEnabled,
      isGroupStageCompleted: false,
      matchRules: { defaultMatchDurationMinutes: 30 },
      pointsRules: { win: 3, draw: 1, loss: 0 },
      standingsTieBreakers: ["points", "goalDifference", "goalsScored", "teamNameAsc"],
      knockoutStages: ["round_of_16", "quarter_final", "semi_final", "final"],
      thirdPlaceMatchEnabled: true,
    }),
    applyOperationalUpdate: async (
      matchId: string,
      expectedUpdatedAt: Date,
      set: Partial<SeasonMatchEntity>,
      _audit: unknown,
      options: { seasonTeamStatusChanges?: Array<{ seasonTeamId: string; reason: string }> } = {},
    ) => {
      if (matchId !== id.match) throw new Error("Unexpected match identity");
      if (document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
        throw new AppError("This Match changed during the operation. Refresh and try again.", 409, "MATCH_OPERATION_CONFLICT");
      }
      const prior = document;
      document = {
        ...document,
        ...set,
        updatedAt: new Date(document.updatedAt.getTime() + 1),
        auditHistory: [...(document.auditHistory ?? [])],
      };
      for (const change of options.seasonTeamStatusChanges ?? []) {
        const team = teams.get(change.seasonTeamId);
        if (!team) throw new AppError("The losing SeasonTeam does not belong to this Season.", 409, "SEASON_TEAM_NOT_FOUND");
        if (team.status === "registered" || team.status === "active") {
          team.status = "eliminated";
          team.history.push({ fromStatus: prior.status, toStatus: "eliminated", reason: change.reason });
        }
      }
      writes.push({ set, options });
      return document;
    },
    findPopulatedById: async () => ({ ...document } as any),
  };
  return {
    service: new SeasonMatchService(repository as unknown as SeasonMatchRepository),
    document: () => document,
    teams,
    writes,
  };
}

async function expectError(action: () => Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(action, (error: unknown) => error instanceof AppError && error.errorCode === code);
}

test("official group results cover home win, draw and away win, preserving official score without fabricated goals", async () => {
  for (const result of [
    { homeScore: 3, awayScore: 1, winner: id.home },
    { homeScore: 2, awayScore: 2, winner: null },
    { homeScore: 0, awayScore: 2, winner: id.away },
  ]) {
    const h = harness();
    const response = await h.service.resolveMatch(id.match, {
      decision: "official_result",
      homeScore: result.homeScore,
      awayScore: result.awayScore,
      reason: "Committee verified the group-stage result",
    }, id.admin);
    assert.equal(response.status, "completed");
    assert.equal(response.resolution?.decision, "official_result");
    assert.deepEqual(response.resolution?.officialResult, { homeScore: result.homeScore, awayScore: result.awayScore });
    assert.equal(response.goals.length, 0);
    assert.equal(response.winnerSeasonTeamRef, result.winner);
    assert.equal(h.writes.length, 1);
    assert.deepEqual(h.writes[0].options, { serializeSeasonStart: false, requireAuctionCompleted: false, seasonTeamStatusChanges: undefined });
  }
});

test("official knockout result assigns a valid winner and requests same-transaction loser elimination", async () => {
  const h = harness(interruptedMatch("quarter_final"), false);
  const response = await h.service.resolveMatch(id.match, {
    decision: "official_result", homeScore: 2, awayScore: 1,
    reason: "Committee verified the quarter-final result",
  }, id.admin);
  assert.equal(response.status, "completed");
  assert.equal(response.winnerSeasonTeamRef, id.home);
  assert.deepEqual(h.writes[0].options, {
    serializeSeasonStart: false,
    requireAuctionCompleted: false,
    seasonTeamStatusChanges: [{ seasonTeamId: id.away, reason: "Knockout result: eliminated after Match 12 (quarter_final)." }],
  });
});

test("official semifinal result records a winner but deliberately leaves the semifinal loser eligible", async () => {
  const h = harness(interruptedMatch("semi_final"), false);
  const response = await h.service.resolveMatch(id.match, {
    decision: "official_result", homeScore: 0, awayScore: 1,
    reason: "Committee verified the semi-final result",
  }, id.admin);
  assert.equal(response.winnerSeasonTeamRef, id.away);
  assert.deepEqual(h.writes[0].options, {
    serializeSeasonStart: false,
    requireAuctionCompleted: false,
    seasonTeamStatusChanges: undefined,
  });
});

test("tied knockout official result is rejected without any persistence", async () => {
  const h = harness(interruptedMatch("final"), false);
  await expectError(() => h.service.resolveMatch(id.match, {
    decision: "official_result", homeScore: 1, awayScore: 1,
    reason: "An unresolved knockout tie",
  }, id.admin), "KNOCKOUT_OFFICIAL_RESULT_REQUIRES_WINNER");
  assert.equal(h.writes.length, 0);
  assert.equal(h.document().status, "abandoned");
  assert.equal(h.document().resolution?.decision, "pending");
});

test("Void is allowed for group fixtures only and keeps the cancelled match terminal", async () => {
  const group = harness(interruptedMatch("group"));
  const response = await group.service.resolveMatch(id.match, {
    decision: "void", reason: "Committee voided this group fixture",
  }, id.admin);
  assert.equal(response.status, "abandoned");
  assert.equal(response.resolution?.decision, "void");
  assert.equal(response.winnerSeasonTeamRef, null);
  assert.equal(group.writes.length, 1);

  const knockout = harness(interruptedMatch("final"), false);
  await expectError(() => knockout.service.resolveMatch(id.match, {
    decision: "void", reason: "Knockout cannot be voided",
  }, id.admin), "MATCH_VOID_NOT_ALLOWED");
  assert.equal(knockout.writes.length, 0);
});

test("repeated official-result request is rejected after the first successful resolution", async () => {
  const h = harness();
  const request = { decision: "official_result" as const, homeScore: 1, awayScore: 0, reason: "Official group result" };
  await h.service.resolveMatch(id.match, request, id.admin);
  await expectError(() => h.service.resolveMatch(id.match, request, id.admin), "MATCH_RESOLUTION_NOT_REQUIRED");
  assert.equal(h.writes.length, 1);
});

test("two concurrent official-result requests serialize through the expectedUpdatedAt conflict", async () => {
  const h = harness();
  const request = { decision: "official_result" as const, homeScore: 1, awayScore: 0, reason: "Official group result" };
  const outcomes = await Promise.allSettled([
    h.service.resolveMatch(id.match, request, id.admin),
    h.service.resolveMatch(id.match, request, id.admin),
  ]);
  assert.equal(outcomes.filter(item => item.status === "fulfilled").length, 1);
  const rejected = outcomes.find(item => item.status === "rejected") as PromiseRejectedResult;
  assert.ok(rejected.reason instanceof AppError);
  assert.ok(["MATCH_RESOLUTION_NOT_REQUIRED", "MATCH_OPERATION_CONFLICT"].includes(rejected.reason.errorCode));
  assert.equal(h.writes.length, 1);
});
