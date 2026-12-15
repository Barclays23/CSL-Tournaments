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

function goalsForScore(home: number, away: number): SeasonMatchEntity["goals"] {
  return Array.from({ length: home + away }, (_, index) => {
    const scoringHome = index < home;
    const team = new Types.ObjectId(scoringHome ? id.home : id.away);
    return {
      _id: new Types.ObjectId(),
      scoringSeasonTeamRef: team,
      scorerPlayerRef: new Types.ObjectId("607f1f77bcf86cd799439008"),
      playerSeasonTeamRef: team,
      goalType: "normal" as const,
      createdAt: new Date("2026-11-20T12:10:00.000Z"),
    };
  });
}

function harness(initial = interruptedMatch(), groupStageEnabled = true, groupStageCompleted = false) {
  let document = initial;
  const teams = new Map([
    [id.home, { status: "active" as string, history: [] as unknown[] }],
    [id.away, { status: "active" as string, history: [] as unknown[] }],
  ]);
  const writes: Array<{ set: Partial<SeasonMatchEntity>; options: unknown; audit: unknown }> = [];
  const repository = {
    findById: async () => ({ ...document }),
    findSeason: async () => ({
      status: "active",
      auctionLifecycleStatus: "completed",
      groupStageEnabled,
      isGroupStageCompleted: groupStageCompleted,
      matchRules: { defaultMatchDurationMinutes: 30 },
      pointsRules: { win: 3, draw: 1, loss: 0 },
      standingsTieBreakers: ["points", "goalDifference", "goalsScored", "teamNameAsc"],
      knockoutStages: ["round_of_16", "quarter_final", "semi_final", "final"],
      thirdPlaceMatchEnabled: true,
    }),
    findVenue: async (venueId: string) => ({
      _id: new Types.ObjectId(venueId),
      status: "active",
    }),
    reopenVoidedMatch: async (
      matchId: string,
      expectedUpdatedAt: Date,
      reason: string,
      actor: Types.ObjectId,
      reopenedAt: Date,
      audit: unknown,
    ) => {
      if (matchId !== id.match || document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
        throw new AppError("Voided Match changed.", 409, "VOID_REOPEN_CONFLICT");
      }
      const interruption = document.resolutionHistory.at(-1)!;
      const previousSnapshot = document.auditHistory!.at(-1)!.previousValue;
      const previousDecision = document.resolution!;
      document = {
        ...document,
        status: interruption.status,
        phase: previousSnapshot.phase ?? null,
        actualStartedAt: previousSnapshot.actualStartedAt ?? null,
        clock: previousSnapshot.clock!,
        penaltyShootout: previousSnapshot.penaltyShootout ?? null,
        winnerSeasonTeamRef: null,
        resolution: { decision: "pending", reason: interruption.reason, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
        voidReopenHistory: [...(document.voidReopenHistory ?? []), {
          previousDecision: { reason: previousDecision.reason, decidedAt: previousDecision.decidedAt!, decidedBy: previousDecision.decidedBy! },
          reason,
          reopenedAt,
          reopenedBy: actor,
        }],
        auditHistory: [...(document.auditHistory ?? []), audit as never],
        updatedAt: new Date(document.updatedAt.getTime() + 1),
      };
      return document;
    },
    reopenOfficialResult: async (
      matchId: string,
      expectedUpdatedAt: Date,
      reason: string,
      actor: Types.ObjectId,
      reopenedAt: Date,
      audit: unknown,
    ) => {
      if (matchId !== id.match || document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
        throw new AppError("Official Result changed.", 409, "OFFICIAL_RESULT_REOPEN_CONFLICT");
      }
      const interruption = document.resolutionHistory.at(-1)!;
      const previousSnapshot = document.auditHistory!.at(-1)!.previousValue;
      const previousDecision = document.resolution!;
      document = {
        ...document,
        status: interruption.status,
        phase: previousSnapshot.phase ?? null,
        actualStartedAt: previousSnapshot.actualStartedAt ?? null,
        clock: previousSnapshot.clock!,
        winnerSeasonTeamRef: null,
        resolution: { decision: "pending", reason: interruption.reason, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
        officialResultReopenHistory: [...(document.officialResultReopenHistory ?? []), {
          previousDecision: {
            reason: previousDecision.reason,
            decidedAt: previousDecision.decidedAt!,
            decidedBy: previousDecision.decidedBy!,
            officialResult: previousDecision.officialResult!,
          },
          reason,
          reopenedAt,
          reopenedBy: actor,
        }],
        auditHistory: [...(document.auditHistory ?? []), audit as never],
        updatedAt: new Date(document.updatedAt.getTime() + 1),
      };
      return document;
    },
    withdrawTossDecision: async (
      matchId: string,
      expectedUpdatedAt: Date,
      reason: string,
      actor: Types.ObjectId,
      withdrawnAt: Date,
      audit: unknown,
    ) => {
      if (matchId !== id.match || document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
        throw new AppError("Toss decision changed.", 409, "TOSS_WITHDRAW_CONFLICT");
      }
      const decision = document.tossDecision!;
      const previousSnapshot = document.auditHistory!.at(-1)!.previousValue;
      const fromStatus = document.status;
      const auditEntry = audit as import("./seasonMatch.types.js").MatchAuditHistoryEntry;
      document = {
        ...document,
        status: previousSnapshot.status!,
        phase: previousSnapshot.phase ?? null,
        actualStartedAt: previousSnapshot.actualStartedAt ?? null,
        clock: previousSnapshot.clock!,
        resolution: previousSnapshot.resolution ?? null,
        winnerSeasonTeamRef: null,
        tossDecision: null,
        tossDecisionReopenHistory: [...(document.tossDecisionReopenHistory ?? []), {
          previousDecision: decision,
          reason,
          withdrawnAt,
          withdrawnBy: actor,
        }],
        statusHistory: [
          ...(document.statusHistory ?? []),
          {
            fromStatus,
            toStatus: previousSnapshot.status!,
            reason,
            changedBy: actor,
            changedAt: withdrawnAt,
            fromKickoffAt: document.kickoffAt,
            toKickoffAt: document.kickoffAt,
          },
        ],
        auditHistory: [...(document.auditHistory ?? []), auditEntry],
        updatedAt: new Date(document.updatedAt.getTime() + 1),
      };
      const loserId = String(decision.winnerSeasonTeamRef) === id.home ? id.away : id.home;
      const loser = teams.get(loserId);
      if (loser?.status === "eliminated") {
        const last = loser.history.at(-1) as { fromStatus?: string } | undefined;
        loser.status = last?.fromStatus ?? "active";
        loser.history.push({ fromStatus: "eliminated", toStatus: loser.status, reason: "Toss decision withdrawn", changedAt: withdrawnAt });
      }
      return document;
    },
    applyOperationalUpdate: async (
      matchId: string,
      expectedUpdatedAt: Date,
      set: Partial<SeasonMatchEntity>,
      audit: unknown,
      options: { seasonTeamStatusChanges?: Array<{ seasonTeamId: string; reason: string }> } = {},
    ) => {
      if (matchId !== id.match) throw new Error("Unexpected match identity");
      if (document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
        throw new AppError("This Match changed during the operation. Refresh and try again.", 409, "MATCH_OPERATION_CONFLICT");
      }
      const prior = document;
      const auditEntry = audit as import("./seasonMatch.types.js").MatchAuditHistoryEntry;
      const statusHistory = set.status !== undefined && set.status !== prior.status
        ? [
            ...(prior.statusHistory ?? []),
            {
              fromStatus: prior.status,
              toStatus: set.status,
              reason: auditEntry.reason,
              changedBy: auditEntry.actor,
              changedAt: auditEntry.timestamp,
              fromKickoffAt: prior.kickoffAt,
              toKickoffAt: set.kickoffAt ?? prior.kickoffAt,
            },
          ]
        : prior.statusHistory;
      document = {
        ...document,
        ...set,
        statusHistory,
        updatedAt: new Date(document.updatedAt.getTime() + 1),
        auditHistory: [...(document.auditHistory ?? []), auditEntry],
      };
      for (const change of options.seasonTeamStatusChanges ?? []) {
        const team = teams.get(change.seasonTeamId);
        if (!team) throw new AppError("The losing SeasonTeam does not belong to this Season.", 409, "SEASON_TEAM_NOT_FOUND");
        if (team.status === "registered" || team.status === "active") {
          const fromStatus = team.status;
          team.status = "eliminated";
          team.history.push({ fromStatus, toStatus: "eliminated", reason: change.reason });
        }
      }
      writes.push({ set, options, audit });
      return document;
    },
    appendGoalWithWinner: async (_matchId: string, goal: SeasonMatchEntity["goals"][number], winnerSeasonTeamRef: Types.ObjectId | null, expectedUpdatedAt: Date, auditEntry: unknown) => {
      if (document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) throw new AppError("Match changed.", 409, "MATCH_EVENT_CONFLICT");
      document = { ...document, goals: [...document.goals, goal], winnerSeasonTeamRef, eventAuditHistory: [...(document.eventAuditHistory ?? []), auditEntry as never], updatedAt: new Date(document.updatedAt.getTime() + 1) };
      return document;
    },
    removeGoalWithWinner: async (_matchId: string, goalId: string, winnerSeasonTeamRef: Types.ObjectId | null, expectedUpdatedAt: Date, auditEntry: unknown) => {
      if (document.updatedAt.getTime() !== expectedUpdatedAt.getTime()) throw new AppError("Match changed.", 409, "MATCH_EVENT_CONFLICT");
      document = { ...document, goals: document.goals.filter(goal => String(goal._id) !== goalId), winnerSeasonTeamRef, eventAuditHistory: [...(document.eventAuditHistory ?? []), auditEntry as never], updatedAt: new Date(document.updatedAt.getTime() + 1) };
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
    const initial = { ...interruptedMatch(), goals: goalsForScore(result.homeScore, result.awayScore), cards: [{ _id: new Types.ObjectId(), seasonTeamRef: new Types.ObjectId(id.home), playerRef: new Types.ObjectId("607f1f77bcf86cd799439009"), cardType: "yellow_card" as const }] };
    const h = harness(initial);
    const originalGoalIds = initial.goals.map(goal => String(goal._id));
    const response = await h.service.resolveMatch(id.match, {
      decision: "official_result",
      reason: "Committee verified the group-stage result",
    }, id.admin);
    assert.equal(response.status, "completed");
    assert.equal(response.resolution?.decision, "official_result");
    assert.deepEqual(response.resolution?.officialResult, { originalHomeScore: result.homeScore, originalAwayScore: result.awayScore, homeAdjustment: 0, awayAdjustment: 0, homeScore: result.homeScore, awayScore: result.awayScore });
    assert.deepEqual(response.goals.map(goal => goal._id), originalGoalIds);
    assert.equal(response.cards.length, 1);
    assert.equal(response.winnerSeasonTeamRef, result.winner);
    assert.equal(h.writes.length, 1);
    assert.deepEqual(h.writes[0].options, { serializeSeasonStart: false, requireAuctionCompleted: false, seasonTeamStatusChanges: [] });
  }
});


test("Official Result changes 2–1 to 2–2 without creating a goal event or changing player statistics", async () => {
  const initial = { ...interruptedMatch(), goals: goalsForScore(2, 1), cards: [{ _id: new Types.ObjectId(), seasonTeamRef: new Types.ObjectId(id.away), playerRef: new Types.ObjectId("607f1f77bcf86cd799439009"), cardType: "red_card" as const }] };
  const h = harness(initial);
  const beforeIds = initial.goals.map(goal => String(goal._id));
  const saved = await h.service.resolveMatch(id.match, {
    decision: "official_result",
    homeAdjustment: 0,
    awayAdjustment: 1,
    reason: "Committee awards the equalising goal",
  }, id.admin);
  assert.deepEqual(saved.resolution?.officialResult, {
    originalHomeScore: 2,
    originalAwayScore: 1,
    homeAdjustment: 0,
    awayAdjustment: 1,
    homeScore: 2,
    awayScore: 2,
  });
  assert.deepEqual(saved.goals.map(goal => String(goal._id)), beforeIds);
  assert.equal(saved.goals.length, 3);
  assert.equal(saved.cards.length, 1);
});

test("removing existing goals produces a 0–0 Official Result and leaves cards intact", async () => {
  const initial = { ...interruptedMatch(), goals: goalsForScore(2, 1), cards: [{ _id: new Types.ObjectId(), seasonTeamRef: new Types.ObjectId(id.home), playerRef: new Types.ObjectId("607f1f77bcf86cd799439009"), cardType: "yellow_card" as const }] };
  const h = harness(initial);
  for (const goal of [...initial.goals]) await h.service.deleteGoal(id.match, String(goal._id), id.admin, "Committee removed this goal after review");
  assert.equal(h.document().goals.length, 0);
  assert.equal(h.document().cards?.length, 1);
  const saved = await h.service.resolveMatch(id.match, { decision: "official_result", reason: "Committee confirms a goalless official result" }, id.admin);
  assert.deepEqual(saved.resolution?.officialResult, { originalHomeScore: 0, originalAwayScore: 0, homeAdjustment: 0, awayAdjustment: 0, homeScore: 0, awayScore: 0 });
  assert.equal(saved.goals.length, 0);
  assert.equal(saved.cards.length, 1);
});

test("a cancelled fixture receives its Official Result directly without creating a goal event", async () => {
  const initial = {
    ...interruptedMatch(),
    status: "cancelled" as const,
    actualStartedAt: null,
    phase: null,
    goals: [],
    cards: [],
  };
  const h = harness(initial);
  const saved = await h.service.resolveMatch(id.match, {
    decision: "official_result",
    homeAdjustment: 1,
    awayAdjustment: 0,
    reason: "Committee awards a home win for the cancelled fixture",
  }, id.admin);
  assert.deepEqual(saved.resolution?.officialResult, {
    originalHomeScore: 0,
    originalAwayScore: 0,
    homeAdjustment: 1,
    awayAdjustment: 0,
    homeScore: 1,
    awayScore: 0,
  });
  assert.equal(saved.goals.length, 0);
  assert.equal(saved.winnerSeasonTeamRef, id.home);
});
test("official knockout result assigns a valid winner and requests same-transaction loser elimination", async () => {
  const h = harness({ ...interruptedMatch("quarter_final"), goals: goalsForScore(2, 1) }, false);
  const response = await h.service.resolveMatch(id.match, {
    decision: "official_result",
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
  const h = harness({ ...interruptedMatch("semi_final"), goals: goalsForScore(0, 1) }, false);
  const response = await h.service.resolveMatch(id.match, {
    decision: "official_result",
    reason: "Committee verified the semi-final result",
  }, id.admin);
  assert.equal(response.winnerSeasonTeamRef, id.away);
  assert.deepEqual(h.writes[0].options, {
    serializeSeasonStart: false,
    requireAuctionCompleted: false,
    seasonTeamStatusChanges: [],
  });
});

test("tied knockout official result is rejected without any persistence", async () => {
  const h = harness({ ...interruptedMatch("final"), goals: goalsForScore(1, 1) }, false);
  await expectError(() => h.service.resolveMatch(id.match, {
    decision: "official_result",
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
  const h = harness({ ...interruptedMatch(), goals: goalsForScore(1, 0) });
  const request = { decision: "official_result" as const, reason: "Official group result" };
  await h.service.resolveMatch(id.match, request, id.admin);
  await expectError(() => h.service.resolveMatch(id.match, request, id.admin), "MATCH_RESOLUTION_NOT_REQUIRED");
  assert.equal(h.writes.length, 1);
});

test("two concurrent official-result requests serialize through the expectedUpdatedAt conflict", async () => {
  const h = harness({ ...interruptedMatch(), goals: goalsForScore(1, 0) });
  const request = { decision: "official_result" as const, reason: "Official group result" };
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

test("Toss completes a tied knockout match, preserves its score/events and eliminates only the losing team", async () => {
  const initial = {
    ...interruptedMatch("quarter_final"),
    status: "live" as const,
    phase: "regular_full_time" as const,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    goals: [
      { _id: new Types.ObjectId("607f1f77bcf86cd799439011"), scoringSeasonTeamRef: new Types.ObjectId(id.home), minute: 12 } as never,
      { _id: new Types.ObjectId("607f1f77bcf86cd799439012"), scoringSeasonTeamRef: new Types.ObjectId(id.away), minute: 22 } as never,
    ],
    cards: [{ _id: new Types.ObjectId("607f1f77bcf86cd799439013") } as never],
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  };
  const h = harness(initial);
  const response = await h.service.decideByToss(id.match, {
    winnerSeasonTeamRef: id.home,
    reason: "The competition committee resolved the tied knockout match by Toss.",
  }, id.admin);
  assert.equal(response.status, "completed");
  assert.equal(response.winnerSeasonTeamRef, id.home);
  assert.equal(response.tossDecision?.decision, "toss");
  assert.equal(response.tossDecision?.winnerSeasonTeamRef, id.home);
  assert.equal(response.tossDecision?.reason, "The competition committee resolved the tied knockout match by Toss.");
  assert.equal(response.goals.length, 2);
  assert.equal(response.cards.length, 1);
  assert.deepEqual(response.clock, { ...initial.clock, isRunning: false, clockStartedAt: null });
  assert.equal(response.phase, "full_time");
  assert.equal(response.resolution, null, "the final Toss decision must clear the pending resolution state");
  assert.deepEqual(response.resolutionHistory.map(entry => ({ status: entry.status, reason: entry.reason })), initial.resolutionHistory.map(entry => ({ status: entry.status, reason: entry.reason })));
  assert.equal((h.writes[0].audit as { action: string }).action, "toss_decision");
  assert.equal((h.writes[0].audit as { reason: string }).reason, "The competition committee resolved the tied knockout match by Toss.");
  assert.deepEqual((h.writes[0].options as { seasonTeamStatusChanges?: unknown[] }).seasonTeamStatusChanges, [{
    seasonTeamId: id.away,
    reason: "Knockout result: eliminated after Match 12 (quarter_final). Decision: Toss.",
  }]);
});

test("withdrawing a Toss decision restores the pre-Toss match state and reverses the losing team's elimination", async () => {
  const initial = {
    ...interruptedMatch("quarter_final"),
    status: "live" as const,
    phase: "regular_full_time" as const,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    goals: goalsForScore(1, 1),
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  };
  const originalClock = { ...initial.clock, periodElapsedSecondsByPeriod: { ...initial.clock.periodElapsedSecondsByPeriod } };
  const originalStartedAt = initial.actualStartedAt;
  assert.ok(originalStartedAt);
  const h = harness(initial);
  const decided = await h.service.decideByToss(id.match, {
    winnerSeasonTeamRef: id.home,
    reason: "The competition committee resolved the tied knockout match by Toss.",
  }, id.admin);
  assert.equal(decided.status, "completed");
  assert.equal(h.teams.get(id.away)?.status, "eliminated");

  const withdrawn = await h.service.withdrawTossDecision(id.match, {
    reason: "The Toss winner was entered incorrectly and must be withdrawn.",
  }, id.admin);

  assert.equal(withdrawn.status, "live");
  assert.equal(withdrawn.phase, "regular_full_time");
  assert.equal(withdrawn.actualStartedAt, originalStartedAt.toISOString());
  assert.deepEqual(withdrawn.clock, originalClock);
  assert.equal(withdrawn.winnerSeasonTeamRef, null);
  assert.equal(withdrawn.tossDecision, null);
  assert.equal(withdrawn.tossEligible, true, "a restored tied knockout match must be immediately eligible for another Toss");
  assert.deepEqual(withdrawn.resolutionEligibility?.toss, { eligible: true, reason: null });
  assert.equal(withdrawn.resolution?.decision, "pending", "the pre-Toss pending committee state must be restored");
  assert.equal(withdrawn.goals.length, 2, "recorded goals must be retained");
  assert.equal(h.teams.get(id.away)?.status, "active", "the Toss-eliminated team must be restored");
  assert.equal(withdrawn.tossDecisionReopenHistory?.length, 1);
  assert.equal(withdrawn.tossDecisionReopenHistory?.[0]?.previousDecision.winnerSeasonTeamRef, id.home);
  assert.equal(withdrawn.tossDecisionReopenHistory?.[0]?.reason, "The Toss winner was entered incorrectly and must be withdrawn.");
  assert.equal(withdrawn.auditHistory.at(-1)?.action, "toss_decision_withdrawn");
});

test("withdrawing a committee Toss restores a cancelled pre-kickoff fixture", async () => {
  const initial = {
    ...interruptedMatch("final"),
    status: "cancelled" as const,
    phase: null,
    actualStartedAt: null,
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  };
  const h = harness(initial);
  await h.service.decideByToss(id.match, {
    winnerSeasonTeamRef: id.home,
    reason: "The committee selected a Toss to resolve the cancelled knockout fixture.",
  }, id.admin);

  const withdrawn = await h.service.withdrawTossDecision(id.match, {
    reason: "The committee recorded the wrong Toss winner.",
  }, id.admin);

  assert.equal(withdrawn.status, "cancelled");
  assert.equal(withdrawn.phase, null);
  assert.equal(withdrawn.actualStartedAt, null);
  assert.deepEqual(withdrawn.clock, initial.clock);
  assert.equal(withdrawn.winnerSeasonTeamRef, null);
  assert.equal(withdrawn.tossDecision, null);
  assert.equal(withdrawn.resolution?.decision, "pending");
  assert.equal(h.teams.get(id.away)?.status, "active");
});

test("Toss withdrawal requires a mandatory reason", async () => {
  const initial = {
    ...interruptedMatch("quarter_final"),
    status: "live" as const,
    phase: "regular_full_time" as const,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
  };
  const h = harness(initial);
  await h.service.decideByToss(id.match, { winnerSeasonTeamRef: id.home, reason: "Initial Toss decision" }, id.admin);
  await expectError(() => h.service.withdrawTossDecision(id.match, { reason: " " }, id.admin), "TOSS_WITHDRAW_REASON_REQUIRED");
});

test("live Toss is blocked until every configured deciding phase is complete", async () => {
  const extraTime = harness({
    ...interruptedMatch("quarter_final"),
    status: "live",
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  });
  await expectError(() => extraTime.service.decideByToss(id.match, { winnerSeasonTeamRef: id.home, reason: "Try to skip extra time" }, id.admin), "MATCH_TOSS_NOT_ELIGIBLE");
  assert.equal(extraTime.writes.length, 0);

  const shootout = harness({
    ...interruptedMatch("quarter_final"),
    status: "live",
    phase: "regular_full_time",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
  });
  await expectError(() => shootout.service.decideByToss(id.match, { winnerSeasonTeamRef: id.home, reason: "Try to skip shootout" }, id.admin), "MATCH_TOSS_NOT_ELIGIBLE");
  assert.equal(shootout.writes.length, 0);
});

test("Toss rejects an existing winner and a non-tied live knockout score", async () => {
  const existingWinner = harness({ ...interruptedMatch("final"), phase: "regular_full_time", winnerSeasonTeamRef: new Types.ObjectId(id.home) });
  await expectError(() => existingWinner.service.decideByToss(id.match, { winnerSeasonTeamRef: id.home, reason: "Already decided" }, id.admin), "MATCH_WINNER_ALREADY_EXISTS");

  const notTied = harness({
    ...interruptedMatch("final"),
    status: "live",
    phase: "regular_full_time",
    goals: [{ scoringSeasonTeamRef: new Types.ObjectId(id.home) } as never],
  });
  await expectError(() => notTied.service.decideByToss(id.match, { winnerSeasonTeamRef: id.home, reason: "Not tied" }, id.admin), "MATCH_TOSS_NOT_ELIGIBLE");
});

test("committee Toss can resolve a pending cancelled knockout fixture before kickoff", async () => {
  const cancelled = harness({
    ...interruptedMatch("final"),
    actualStartedAt: null,
    phase: null,
    status: "cancelled",
  });
  const saved = await cancelled.service.decideByToss(id.match, {
    winnerSeasonTeamRef: id.home,
    reason: "The committee chose Toss to resolve the cancelled knockout fixture.",
  }, id.admin);
  assert.equal(saved.status, "completed");
  assert.equal(saved.winnerSeasonTeamRef, id.home);
  assert.equal(saved.tossDecision?.decision, "toss");
  assert.equal(saved.resolution, null);
});

test("live Toss rejects incomplete deciding phases and committee Toss still validates the selected winner", async () => {
  const incomplete = harness({
    ...interruptedMatch("final"),
    status: "live",
    phase: "second_half",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  });
  await expectError(() => incomplete.service.decideByToss(id.match, { winnerSeasonTeamRef: id.home, reason: "Incomplete match" }, id.admin), "MATCH_TOSS_NOT_ELIGIBLE");

  const invalidWinner = harness({ ...interruptedMatch("final"), phase: "regular_full_time", tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } } });
  await expectError(() => invalidWinner.service.decideByToss(id.match, { winnerSeasonTeamRef: id.season, reason: "Invalid team" }, id.admin), "INVALID_TOSS_WINNER");
});

test("committee Toss can resolve an abandoned knockout fixture before the normal deciding phases finish and preserves its events", async () => {
  const initial = {
    ...interruptedMatch("final"),
    phase: "second_half" as const,
    goals: goalsForScore(2, 1),
    cards: [{ _id: new Types.ObjectId(), cardType: "yellow_card" } as never],
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
  };
  const h = harness(initial);
  const saved = await h.service.decideByToss(id.match, {
    winnerSeasonTeamRef: id.away,
    reason: "The committee selected Toss to resolve the abandoned knockout fixture.",
  }, id.admin);
  assert.equal(saved.status, "completed");
  assert.equal(saved.winnerSeasonTeamRef, id.away);
  assert.equal(saved.tossDecision?.decision, "toss");
  assert.equal(saved.goals.length, 3);
  assert.equal(saved.cards.length, 1);
  assert.equal(saved.resolution, null);
});

test("Toss is disabled for group fixtures and duplicate Toss decisions are rejected", async () => {
  const group = harness({ ...interruptedMatch("group"), phase: "regular_full_time", tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } } });
  await expectError(() => group.service.decideByToss(id.match, { winnerSeasonTeamRef: id.home, reason: "Group Toss" }, id.admin), "GROUP_TOSS_NOT_CONFIGURED");

  const completed = harness({
    ...interruptedMatch("final"),
    status: "completed",
    phase: "regular_full_time",
    winnerSeasonTeamRef: new Types.ObjectId(id.home),
    tossDecision: { winnerSeasonTeamRef: new Types.ObjectId(id.home), reason: "Already decided", decidedAt: new Date(), decidedBy: new Types.ObjectId(id.admin) },
  } as SeasonMatchEntity);
  await expectError(() => completed.service.decideByToss(id.match, { winnerSeasonTeamRef: id.home, reason: "Repeat Toss" }, id.admin), "MATCH_ALREADY_DECIDED_BY_TOSS");
});

test("Toss can be the final decision after a completed configured knockout shootout", async () => {
  const initial = {
    ...interruptedMatch("final"),
    status: "live" as const,
    phase: "penalty_shootout_completed" as const,
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    penaltyShootout: {
      status: "completed" as const,
      homeTeamScore: 4,
      awayTeamScore: 4,
      kicks: Array.from({ length: 8 }, (_, index) => ({
        _id: new Types.ObjectId(),
        sequence: index + 1,
        seasonTeamRef: new Types.ObjectId(index % 2 === 0 ? id.home : id.away),
        playerRef: new Types.ObjectId(id.admin),
        result: "scored" as const,
        createdAt: new Date("2026-12-15T12:00:00.000Z"),
        updatedAt: new Date("2026-12-15T12:00:00.000Z"),
      })),
    },
    goals: goalsForScore(1, 1),
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 300, extraTimeSecondHalf: 300 } },
  };
  const h = harness(initial, false);
  const saved = await h.service.decideByToss(id.match, {
    winnerSeasonTeamRef: id.home,
    reason: "The completed shootout remained tied; the committee recorded the final Toss decision.",
  }, id.admin);
  assert.equal(saved.status, "completed");
  assert.equal(saved.phase, "full_time");
  assert.equal(saved.winnerSeasonTeamRef, id.home);
  assert.equal(saved.penaltyShootout?.status, "completed");
  assert.equal(saved.goals.length, 2);
});

test("Toss in a semifinal keeps the loser eligible for the third-place match", async () => {
  const initial = {
    ...interruptedMatch("semi_final"),
    status: "live" as const,
    phase: "regular_full_time" as const,
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  };
  const h = harness(initial);
  const response = await h.service.decideByToss(id.match, { winnerSeasonTeamRef: id.home, reason: "Semifinal Toss decision" }, id.admin);
  assert.equal(response.winnerSeasonTeamRef, id.home);
  assert.deepEqual((h.writes[0].options as { seasonTeamStatusChanges?: unknown[] }).seasonTeamStatusChanges, []);
});

test("withdrawing Official Result restores the interrupted match, preserves events and retains the previous decision", async () => {
  const initial = interruptedMatch();
  const originalClock = { ...initial.clock, periodElapsedSecondsByPeriod: { ...initial.clock.periodElapsedSecondsByPeriod } };
  initial.goals = goalsForScore(1, 1);
  initial.cards = [{
    _id: new Types.ObjectId(),
    seasonTeamRef: new Types.ObjectId(id.home),
    playerRef: new Types.ObjectId("607f1f77bcf86cd799439008"),
    cardType: "yellow_card",
    period: "second_half",
    minute: 20,
    addedMinutes: 0,
    createdAt: new Date("2026-11-20T12:20:00.000Z"),
  }];
  const originalGoalIds = initial.goals.map(goal => String(goal._id));
  const originalCardIds = initial.cards.map(card => String(card._id));
  const decisionAt = new Date("2026-11-20T13:00:00.000Z");
  initial.status = "completed";
  initial.phase = "full_time";
  initial.winnerSeasonTeamRef = new Types.ObjectId(id.home);
  initial.resolution = {
    decision: "official_result",
    reason: "Committee confirmed the recorded score",
    decidedAt: decisionAt,
    decidedBy: new Types.ObjectId(id.admin),
    officialResult: { originalHomeScore: 1, originalAwayScore: 1, homeAdjustment: 1, awayAdjustment: 0, homeScore: 2, awayScore: 1 },
    scheduledAt: null,
  };
  initial.auditHistory = [{
    action: "status_change",
    actor: new Types.ObjectId(id.admin),
    timestamp: decisionAt,
    previousValue: {
      status: "abandoned",
      phase: "second_half",
      actualStartedAt: initial.actualStartedAt,
      clock: originalClock,
      winnerSeasonTeamRef: null,
      score: { homeScore: 1, awayScore: 1 },
    },
    newValue: { status: "completed", phase: "full_time", score: { homeScore: 2, awayScore: 1 } },
    reason: "Committee confirmed the recorded score",
  }];
  const h = harness(initial);
  const reopened = await h.service.reopenOfficialResult(
    id.match,
    { reason: "The officials need to review the recorded match events." },
    id.admin,
  );
  assert.equal(reopened.status, "abandoned");
  assert.equal(reopened.phase, "second_half");
  assert.equal(reopened.actualStartedAt, initial.actualStartedAt?.toISOString());
  assert.deepEqual(reopened.clock, originalClock);
  assert.deepEqual(reopened.goals.map(goal => goal._id), originalGoalIds);
  assert.deepEqual((reopened.cards ?? []).map(card => card._id), originalCardIds);
  assert.equal(reopened.resolution?.decision, "pending");
  assert.equal(reopened.resolution?.officialResult, null);
  assert.equal(reopened.resolution?.reason, "Unsafe weather conditions");
  assert.equal(reopened.winnerSeasonTeamRef, null);
  assert.equal(reopened.officialResultReopenHistory.length, 1);
  assert.deepEqual(reopened.officialResultReopenHistory[0]?.previousDecision.officialResult, { originalHomeScore: 1, originalAwayScore: 1, homeAdjustment: 1, awayAdjustment: 0, homeScore: 2, awayScore: 1 });
  assert.equal(reopened.officialResultReopenHistory[0]?.previousDecision.reason, "Committee confirmed the recorded score");
  assert.equal(reopened.officialResultReopenHistory[0]?.previousDecision.decidedAt, decisionAt.toISOString());
  assert.equal(reopened.officialResultReopenHistory[0]?.previousDecision.decidedBy, id.admin);
  assert.equal(reopened.officialResultReopenHistory[0]?.reason, "The officials need to review the recorded match events.");
  assert.equal(reopened.auditHistory.at(-1)?.action, "official_result_reopened");
  const eligibility = await h.service.getResolutionEligibility(id.match);
  assert.equal(eligibility.actions.find(item => item.decision === "official_result")?.eligible, true);
  assert.equal(eligibility.actions.some(item => item.eligible), true);
});

test("withdrawing Official Result restores a cancelled fixture to its pre-kickoff state", async () => {
  const initial = interruptedMatch();
  initial.status = "completed";
  initial.actualStartedAt = null;
  initial.phase = null;
  initial.clock = {
    isRunning: false,
    clockStartedAt: null,
    periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
  };
  const originalClock = structuredClone(initial.clock);
  const decidedAt = new Date("2026-11-20T13:00:00.000Z");
  initial.resolutionHistory = [{
    status: "cancelled",
    reason: "Venue unavailable before kickoff",
    decidedAt: new Date("2026-11-20T12:30:00.000Z"),
  }];
  initial.winnerSeasonTeamRef = new Types.ObjectId(id.home);
  initial.resolution = {
    decision: "official_result",
    reason: "Officials declared a home win",
    decidedAt,
    decidedBy: new Types.ObjectId(id.admin),
    officialResult: { originalHomeScore: 0, originalAwayScore: 0, homeAdjustment: 1, awayAdjustment: 0, homeScore: 1, awayScore: 0 },
    scheduledAt: null,
  };
  initial.auditHistory = [{
    action: "status_change",
    actor: new Types.ObjectId(id.admin),
    timestamp: decidedAt,
    previousValue: {
      status: "cancelled",
      phase: null,
      actualStartedAt: null,
      clock: originalClock,
      winnerSeasonTeamRef: null,
      score: { homeScore: 0, awayScore: 0 },
    },
    newValue: { status: "completed", phase: "full_time", score: { homeScore: 1, awayScore: 0 } },
    reason: "Officials declared a home win",
  }];
  const h = harness(initial);
  const withdrawn = await h.service.reopenOfficialResult(
    id.match,
    { reason: "Withdraw the decision after the fixture schedule changed." },
    id.admin,
  );

  assert.equal(withdrawn.status, "cancelled");
  assert.equal(withdrawn.phase, null);
  assert.equal(withdrawn.actualStartedAt, null);
  assert.deepEqual(withdrawn.clock, originalClock);
  assert.equal(withdrawn.resolution?.decision, "pending");
  assert.equal(withdrawn.resolution?.officialResult, null);
  assert.equal(withdrawn.resolution?.reason, "Venue unavailable before kickoff");
  assert.equal(withdrawn.winnerSeasonTeamRef, null);
  assert.deepEqual(withdrawn.officialResultReopenHistory.at(-1)?.previousDecision.officialResult, {
    originalHomeScore: 0,
    originalAwayScore: 0,
    homeAdjustment: 1,
    awayAdjustment: 0,
    homeScore: 1,
    awayScore: 0,
  });
  assert.equal(withdrawn.officialResultReopenHistory.at(-1)?.reason, "Withdraw the decision after the fixture schedule changed.");
  assert.equal(withdrawn.auditHistory.at(-1)?.action, "official_result_reopened");
  const eligibility = await h.service.getResolutionEligibility(id.match);
  assert.equal(eligibility.actions.find(item => item.decision === "official_result")?.eligible, true);
});

test("Official Result withdrawal requires an authenticated admin and a meaningful reason", async () => {
  const initial = interruptedMatch();
  initial.status = "completed";
  initial.resolution = {
    decision: "official_result",
    reason: "Committee decision",
    decidedAt: new Date(),
    decidedBy: new Types.ObjectId(id.admin),
    officialResult: { homeScore: 1, awayScore: 0 },
    scheduledAt: null,
  };
  const h = harness(initial);
  await expectError(
    () => h.service.reopenOfficialResult(id.match, { reason: "Reopen result" }),
    "UNAUTHENTICATED",
  );
  await expectError(
    () => h.service.reopenOfficialResult(id.match, { reason: "  " }, id.admin),
    "OFFICIAL_RESULT_REOPEN_REASON_REQUIRED",
  );
});



test("Void reopening restores the same interrupted fixture and preserves both decisions in audit history", async () => {
  const h = harness(interruptedMatch("group"));
  const original = h.document();
  const voidReason = "The committee confirmed this group fixture should be voided.";
  const voided = await h.service.resolveMatch(id.match, { decision: "void", reason: voidReason }, id.admin);
  assert.equal(voided._id, String(original._id));
  assert.equal(voided.status, "abandoned");
  assert.equal(voided.resolution?.decision, "void");
  const priorDecisionAt = voided.resolution?.decidedAt;
  const priorDecisionBy = voided.resolution?.decidedBy;
  const originalHistory = h.document().resolutionHistory.map(entry => ({ ...entry }));
  const originalClock = { ...h.document().clock, periodElapsedSecondsByPeriod: { ...h.document().clock.periodElapsedSecondsByPeriod } };

  const reopened = await h.service.reopenVoidedMatch(id.match, { reason: "The same fixture is required after schedule review." }, id.admin);
  assert.equal(reopened._id, String(original._id));
  assert.equal(reopened.status, "abandoned");
  assert.equal(reopened.phase, original.phase);
  assert.deepEqual(reopened.clock, originalClock);
  assert.equal(reopened.actualStartedAt, original.actualStartedAt?.toISOString());
  assert.equal(reopened.resolution?.decision, "pending");
  assert.equal(reopened.resolution?.reason, "Unsafe weather conditions");
  assert.equal(reopened.winnerSeasonTeamRef, null);
  assert.deepEqual(h.document().resolutionHistory, originalHistory);
  assert.equal(reopened.voidReopenHistory?.length, 1);
  assert.equal(reopened.voidReopenHistory?.[0]?.previousDecision.reason, voidReason);
  assert.equal(reopened.voidReopenHistory?.[0]?.previousDecision.decidedAt, priorDecisionAt);
  assert.equal(reopened.voidReopenHistory?.[0]?.previousDecision.decidedBy, priorDecisionBy);
  assert.equal(reopened.voidReopenHistory?.[0]?.reason, "The same fixture is required after schedule review.");
  assert.equal(reopened.auditHistory?.at(-1)?.action, "void_reopened");
  assert.equal(h.teams.get(id.home)?.status, "active");
  assert.equal(h.teams.get(id.away)?.status, "active");
  assert.equal(reopened.resolutionEligibility?.actions.find(item => item.decision === "void")?.eligible, false);
  assert.equal(reopened.resolutionEligibility?.actions.find(item => item.decision === "official_result")?.eligible, true);
});

test("Void reopening rejects invalid state, missing reason, missing audit history and finalized group stage", async () => {
  const pending = harness(interruptedMatch("group"));
  await expectError(() => pending.service.reopenVoidedMatch(id.match, { reason: "A valid reason" }, id.admin), "VOID_REOPEN_NOT_ALLOWED");

  const voidedWithoutHistory = interruptedMatch("group");
  voidedWithoutHistory.resolution = { decision: "void", reason: "A valid Void decision", decidedAt: new Date(), decidedBy: new Types.ObjectId(id.admin), officialResult: null, scheduledAt: null };
  const missingReason = harness(voidedWithoutHistory);
  await expectError(() => missingReason.service.reopenVoidedMatch(id.match, { reason: "  " }, id.admin), "VOID_REOPEN_REASON_REQUIRED");
  await expectError(() => missingReason.service.reopenVoidedMatch(id.match, { reason: "A proper reason" }), "UNAUTHENTICATED");
  await expectError(() => missingReason.service.reopenVoidedMatch(id.match, { reason: "A proper reason" }, id.admin), "VOID_REOPEN_HISTORY_MISSING");

  const validVoid = interruptedMatch("group");
  validVoid.resolution = { decision: "void", reason: "Committee decision to void", decidedAt: new Date(), decidedBy: new Types.ObjectId(id.admin), officialResult: null, scheduledAt: null };
  const finalized = harness(validVoid, true, true);
  await expectError(() => finalized.service.reopenVoidedMatch(id.match, { reason: "Reopen after review" }, id.admin), "GROUP_STAGE_ALREADY_COMPLETED");
});

test("resolution eligibility endpoint returns all actions and their current availability", async () => {
  const h = harness(interruptedMatch("group"));
  const eligibility = await h.service.getResolutionEligibility(id.match);
  assert.deepEqual(eligibility.actions.map(item => item.decision), ["reschedule", "resume", "replay", "official_result", "void"]);
  assert.equal(eligibility.actions.find(item => item.decision === "official_result")?.eligible, true);
  assert.equal(eligibility.actions.find(item => item.decision === "void")?.eligible, true);
  assert.equal(eligibility.toss.eligible, false);
});


test("Replay archives a 3-2 attempt abandoned at match time 16:42 (1:42 into the second half) with a 200-character reason", async () => {
  const initial = interruptedMatch("final");
  const startedAt = new Date("2026-12-10T14:00:00.000Z");
  initial.actualStartedAt = startedAt;
  initial.phase = "second_half";
  initial.clock = {
    isRunning: false,
    clockStartedAt: null,
    periodElapsedSecondsByPeriod: {
      firstHalf: 900,
      secondHalf: 102,
      extraTimeFirstHalf: 0,
      extraTimeSecondHalf: 0,
    },
  };
  initial.goals = goalsForScore(3, 2);
  const h = harness(initial, false, true);
  const reason = "R".repeat(200);
  const kickoffAt = new Date(Date.now() + 60_000);

  const response = await h.service.resolveMatch(id.match, {
    decision: "replay",
    kickoffAt,
    reason,
  }, id.admin);

  const current = h.document();
  const archived = current.replayHistory?.[0];
  assert.equal(current.status, "scheduled");
  assert.equal(current.kickoffAt.getTime(), kickoffAt.getTime());
  assert.equal(current.actualStartedAt, null);
  assert.equal(current.phase, null);
  assert.deepEqual(current.clock.periodElapsedSecondsByPeriod, {
    firstHalf: 0,
    secondHalf: 0,
    extraTimeFirstHalf: 0,
    extraTimeSecondHalf: 0,
  });
  assert.equal(current.goals.length, 0);
  assert.equal(archived?.homeScore, 3);
  assert.equal(archived?.awayScore, 2);
  assert.equal(archived?.phase, "second_half");
  assert.equal(archived?.clock.periodElapsedSecondsByPeriod.secondHalf, 102);
  assert.equal(archived?.goals.length, 5);
  assert.equal(archived?.reason, reason);
  assert.equal(current.resolution?.reason, reason);
  assert.equal(response.statusHistory.at(-1)?.reason, reason);
  assert.equal(response.statusHistory.at(-1)?.fromStatus, "abandoned");
  assert.equal(response.statusHistory.at(-1)?.toStatus, "scheduled");
});

test("Match resolution rejects a reason longer than 200 characters before attempting persistence", async () => {
  const h = harness(interruptedMatch("final"), false, true);
  await expectError(() => h.service.resolveMatch(id.match, {
    decision: "replay",
    kickoffAt: new Date(Date.now() + 60_000),
    reason: "R".repeat(201),
  }, id.admin), "MATCH_AUDIT_REASON_REQUIRED");
  assert.equal(h.writes.length, 0);
  assert.equal(h.document().status, "abandoned");
  assert.equal(h.document().replayHistory?.length, 0);
});


test("match interruption endpoints reject running clocks and allow Abandon only while further match stages remain", async () => {
  const running = interruptedMatch("final");
  running.status = "live";
  running.phase = "second_half";
  running.clock = { ...running.clock, isRunning: true, clockStartedAt: new Date() };
  const runningHarness = harness(running, false);
  await expectError(
    () => runningHarness.service.changeStatus(id.match, { action: "abandon", reason: "Unsafe conditions" }, id.admin),
    "MATCH_CLOCK_MUST_BE_STOPPED",
  );
  assert.equal(runningHarness.writes.length, 0);

  for (const phase of ["half_time", "extra_time_half_time", "extra_time_completed", "penalty_shootout", "penalty_shootout_completed"] as const) {
    const paused = interruptedMatch("final");
    paused.status = "live";
    paused.phase = phase;
    paused.tieBreakingRules = { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } };
    paused.auditHistory = [{
      action: "pause_clock", actor: new Types.ObjectId(id.admin), timestamp: new Date(),
      previousValue: {} as never, newValue: {} as never, reason: "Stop during break",
    }];
    const h = harness(paused, false);
    await expectError(
      () => h.service.changeStatus(id.match, { action: "postpone", reason: "Delay fixture" }, id.admin),
      "MATCH_PHASE_NOT_PLAYING",
    );
    assert.equal(h.writes.length, 0);
  }

  const halfTime = interruptedMatch("final");
  halfTime.status = "live";
  halfTime.phase = "half_time";
  halfTime.clock.periodElapsedSecondsByPeriod.secondHalf = 0;
  const halfTimeHarness = harness(halfTime, false);
  const abandonedAtHalfTime = await halfTimeHarness.service.changeStatus(
    id.match, { action: "abandon", reason: "Ground became unsafe" }, id.admin,
  );
  assert.equal(abandonedAtHalfTime.status, "abandoned");
  assert.equal(abandonedAtHalfTime.phase, "half_time");
  assert.equal(abandonedAtHalfTime.resolution?.decision, "pending");
  assert.equal(halfTimeHarness.writes.length, 1);

  const deciding = interruptedMatch("final");
  deciding.status = "live";
  deciding.phase = "regular_full_time";
  deciding.tieBreakingRules = { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } };
  const decidingHarness = harness(deciding, false);
  const abandonedAtRegularFullTime = await decidingHarness.service.changeStatus(
    id.match, { action: "abandon", reason: "Floodlights failed" }, id.admin,
  );
  assert.equal(abandonedAtRegularFullTime.status, "abandoned");
  assert.equal(abandonedAtRegularFullTime.phase, "regular_full_time");
  assert.equal(abandonedAtRegularFullTime.resolution?.decision, "pending");
  assert.equal(decidingHarness.writes.length, 1);

  const extraTimeHalfTime = interruptedMatch("final");
  extraTimeHalfTime.status = "live";
  extraTimeHalfTime.phase = "extra_time_half_time";
  extraTimeHalfTime.tieBreakingRules = { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } };
  extraTimeHalfTime.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf = 300;
  extraTimeHalfTime.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf = 0;
  const extraTimeHalfTimeHarness = harness(extraTimeHalfTime, false);
  const abandonedAtExtraTimeHalfTime = await extraTimeHalfTimeHarness.service.changeStatus(
    id.match, { action: "abandon", reason: "Heavy rain" }, id.admin,
  );
  assert.equal(abandonedAtExtraTimeHalfTime.status, "abandoned");
  assert.equal(abandonedAtExtraTimeHalfTime.phase, "extra_time_half_time");
  assert.equal(extraTimeHalfTimeHarness.writes.length, 1);

  const decidedAtRegularFullTime = interruptedMatch("final");
  decidedAtRegularFullTime.status = "live";
  decidedAtRegularFullTime.phase = "regular_full_time";
  decidedAtRegularFullTime.tieBreakingRules = { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } };
  decidedAtRegularFullTime.goals = goalsForScore(1, 0);
  const decidedHarness = harness(decidedAtRegularFullTime, false);
  await expectError(
    () => decidedHarness.service.changeStatus(id.match, { action: "abandon", reason: "No further play remains" }, id.admin),
    "MATCH_PHASE_NOT_PLAYING",
  );
  assert.equal(decidedHarness.writes.length, 0);
});

test("backend accepts interruption actions during a genuine audited in-play pause", async () => {
  const paused = interruptedMatch("final");
  paused.status = "live";
  paused.phase = "second_half";
  paused.auditHistory = [{
    action: "pause_clock", actor: new Types.ObjectId(id.admin), timestamp: new Date(),
    previousValue: {} as never, newValue: {} as never, reason: "Player injury",
  }];
  const h = harness(paused, false);
  const saved = await h.service.changeStatus(id.match, {
    action: "abandon", reason: "Medical interruption",
  }, id.admin);
  assert.equal(saved.status, "abandoned");
  assert.equal(saved.resolution?.decision, "pending");
  assert.equal(saved.clock.isRunning, false);
  assert.equal(h.writes.length, 1);
});

test("scheduled not-started matches can still be postponed through the backend", async () => {
  const scheduled = interruptedMatch("group");
  scheduled.status = "scheduled";
  scheduled.actualStartedAt = null;
  scheduled.phase = null;
  const h = harness(scheduled, true);
  const saved = await h.service.changeStatus(id.match, {
    action: "postpone", reason: "Venue unavailable",
  }, id.admin);
  assert.equal(saved.status, "postponed");
});
