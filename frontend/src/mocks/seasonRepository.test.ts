import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { seasonPreviewRepository } from "./seasonRepository.js";
import type { MockSeasonMatch } from "./seasonSeed.js";
import type { MatchAuditHistoryEntry } from "@/types/seasonMatch.types";
import { readDb, writeSession } from "./store.js";
import { commitSeasonDb, readSeasonDb } from "./seasonStore.js";
import { getMatchPhaseCorrectionCandidates } from "../utils/matchPhaseCorrection.js";
import {
  resetMockSeasonRepositoryState,
  seedMockSeasonMatch,
} from "./matchEngineTestUtils.js";

const correctedKickoff = "2026-11-19T12:15:00.000Z";

function responseRefId(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "_id" in value) return String((value as { _id: unknown })._id);
  return null;
}

function expectCode(action: () => unknown, code: string): Promise<void> {
  return assert.rejects(
    async () => {
      await action();
    },
    (error: unknown) =>
      error instanceof Error &&
      "errorCode" in error &&
      error.errorCode === code,
  );
}

function goal(
  overrides: Partial<MockSeasonMatch["goals"][number]> = {},
): MockSeasonMatch["goals"][number] {
  return {
    _id: "e00000000000000000000001",
    scoringSeasonTeamRef: "",
    scorerPlayerRef: null,
    playerSeasonTeamRef: null,
    goalType: "own_goal",
    period: "first_half",
    minute: 8,
    addedMinutes: 0,
    createdAt: "2026-11-20T12:08:00.000Z",
    ...overrides,
  };
}

function recordedGoals(match: MockSeasonMatch, homeScore: number, awayScore: number): MockSeasonMatch["goals"] {
  let index = 1;
  const forTeam = (teamId: string, count: number) => Array.from({ length: count }, () => {
    const value = goal({
      _id: `e${String(index++).padStart(23, "0")}`,
      scoringSeasonTeamRef: teamId,
      scorerPlayerRef: null,
      playerSeasonTeamRef: null,
      goalType: "own_goal",
      period: "first_half",
      minute: 5 + index,
    });
    return value;
  });
  return [...forTeam(match.homeSeasonTeamRef, homeScore), ...forTeam(match.awaySeasonTeamRef, awayScore)];
}

function card(
  overrides: Partial<NonNullable<MockSeasonMatch["cards"]>[number]> = {},
): NonNullable<MockSeasonMatch["cards"]>[number] {
  return {
    _id: "c00000000000000000000001",
    seasonTeamRef: "",
    playerRef: "0000000000000000000000c1",
    cardType: "yellow_card",
    period: "first_half",
    minute: 9,
    addedMinutes: 0,
    createdAt: "2026-11-20T12:09:00.000Z",
    ...overrides,
  };
}

function completedMatch(overrides: Partial<MockSeasonMatch> = {}): {
  seasonId: string;
  match: MockSeasonMatch;
} {
  return seedMockSeasonMatch({
    status: "completed",
    phase: "full_time",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 1200,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    ...overrides,
  });
}

function addCompletionAuditSnapshot(match: MockSeasonMatch): void {
  const previousValue = {
    status: "live" as const,
    phase: "regular_full_time" as const,
    actualStartedAt: match.actualStartedAt,
    kickoffAt: match.kickoffAt,
    clock: structuredClone(match.clock),
    tieBreakingRules: structuredClone(match.tieBreakingRules),
    winnerSeasonTeamRef: null,
    penaltyShootout: null,
    score: {
      homeScore: match.goals.filter(goal => goal.scoringSeasonTeamRef === match.homeSeasonTeamRef).length,
      awayScore: match.goals.filter(goal => goal.scoringSeasonTeamRef === match.awaySeasonTeamRef).length,
    },
    officialResult: null,
    resolution: null,
    tossDecision: null,
  };
  match.auditHistory = [{
    action: "status_change",
    actor: readDb().user._id,
    timestamp: "2026-11-20T12:45:00.000Z",
    previousValue,
    newValue: {
      ...structuredClone(previousValue),
      status: "completed",
      phase: "full_time",
    },
    reason: "Match completed after all required stages were resolved.",
  }];
}

test("mock Man of the Match can be recorded, changed and removed for a completed fixture", async () => {
  const seeded = seedMockSeasonMatch({ status: "completed", phase: "full_time" });
  const db = readSeasonDb();
  const homeLot = db.auctionLots.find((lot) =>
    lot.seasonRef === seeded.seasonId
    && lot.seasonTeamRef === seeded.match.homeSeasonTeamRef
    && lot.auctionStatus === "sold",
  );
  const awayLot = db.auctionLots.find((lot) =>
    lot.seasonRef === seeded.seasonId
    && lot.seasonTeamRef === seeded.match.awaySeasonTeamRef
    && lot.auctionStatus === "sold",
  );
  assert.ok(homeLot?.seasonTeamRef);
  assert.ok(awayLot?.seasonTeamRef);

  const first = await seasonPreviewRepository.setSeasonMatchManOfTheMatch(seeded.seasonId, seeded.match._id, {
    playerRef: homeLot.playerRef,
    seasonTeamRef: homeLot.seasonTeamRef,
  });
  assert.equal(responseRefId(first.data.manOfTheMatch?.playerRef), homeLot.playerRef);
  assert.equal(responseRefId(first.data.manOfTheMatch?.seasonTeamRef), homeLot.seasonTeamRef);

  await expectCode(
    () => seasonPreviewRepository.setSeasonMatchManOfTheMatch(seeded.seasonId, seeded.match._id, {
      playerRef: homeLot.playerRef,
      seasonTeamRef: seeded.match.awaySeasonTeamRef,
    }),
    "INVALID_MAN_OF_THE_MATCH_PLAYER",
  );

  const replaced = await seasonPreviewRepository.setSeasonMatchManOfTheMatch(seeded.seasonId, seeded.match._id, {
    playerRef: awayLot.playerRef,
    seasonTeamRef: awayLot.seasonTeamRef,
  });
  assert.equal(responseRefId(replaced.data.manOfTheMatch?.playerRef), awayLot.playerRef);

  const cleared = await seasonPreviewRepository.clearSeasonMatchManOfTheMatch(seeded.seasonId, seeded.match._id);
  assert.equal(cleared.data.manOfTheMatch, null);
});

test("mock Man of the Match cannot be recorded before the fixture is completed", async () => {
  const seeded = seedMockSeasonMatch({ status: "live" });
  const db = readSeasonDb();
  const lot = db.auctionLots.find((item) =>
    item.seasonRef === seeded.seasonId
    && item.seasonTeamRef === seeded.match.homeSeasonTeamRef
    && item.auctionStatus === "sold",
  );
  assert.ok(lot?.seasonTeamRef);
  await expectCode(
    () => seasonPreviewRepository.setSeasonMatchManOfTheMatch(seeded.seasonId, seeded.match._id, {
      playerRef: lot.playerRef,
      seasonTeamRef: lot.seasonTeamRef!,
    }),
    "MATCH_NOT_COMPLETED",
  );
});

test("mock regular penalties create, edit and delete saved/missed incidents without changing the score", async () => {
  const { seasonId, match } = seedMockSeasonMatch();
  const db = readSeasonDb();
  const lot = db.auctionLots.find((item) => item.seasonRef === seasonId && item.seasonTeamRef === match.homeSeasonTeamRef && item.auctionStatus === "sold");
  assert.ok(lot, "the active home team should have at least one sold player");
  const player = db.players.find((item) => item._id === lot.playerRef && item.status === "active");
  assert.ok(player, "the selected sold player should be active");
  const scoreBefore = match.goals.length;
  const scored = await seasonPreviewRepository.addSeasonMatchGoal(seasonId, match._id, {
    scoringSeasonTeamRef: match.homeSeasonTeamRef,
    scorerPlayerRef: player._id,
    goalType: "normal",
    isPenalty: true,
    period: "first_half",
    minute: 8,
    addedMinutes: 0,
  });
  assert.equal(scored.data.goals.length, scoreBefore + 1, "a scored penalty adds exactly one regular goal");
  assert.equal(scored.data.goals.filter((goal) => goal.isPenalty).length, 1);
  assert.equal(scored.data.goals.find((goal) => goal.isPenalty)?.goalType, "normal");
  assert.equal(scored.data.onFieldPenaltyEvents?.length ?? 0, 0);
  const scoreAfterScoredPenalty = scored.data.goals.length;
  const created = await seasonPreviewRepository.addSeasonMatchOnFieldPenalty(seasonId, match._id, {
    seasonTeamRef: match.homeSeasonTeamRef, playerRef: player._id, result: "saved", period: "first_half", minute: 8, addedMinutes: 0,
  });
  const createdEvent = created.data.onFieldPenaltyEvents?.[0];
  assert.ok(createdEvent);
  assert.equal(createdEvent.result, "saved");
  assert.equal(responseRefId(createdEvent.seasonTeamRef), match.homeSeasonTeamRef);
  assert.equal(responseRefId(createdEvent.playerRef), player._id);
  assert.equal(created.data.goals.length, scoreAfterScoredPenalty);
  assert.equal(created.data.eventAuditHistory?.at(-1)?.eventType, "on_field_penalty");
  assert.equal(created.data.eventAuditHistory?.at(-1)?.operation, "created");
  const updated = await seasonPreviewRepository.updateSeasonMatchOnFieldPenalty(seasonId, match._id, createdEvent._id, {
    seasonTeamRef: match.homeSeasonTeamRef, playerRef: player._id, result: "missed", period: "first_half", minute: 9, addedMinutes: 0,
    reason: "Corrected the recorded penalty outcome after referee review.",
  });
  assert.equal(updated.data.onFieldPenaltyEvents?.find((event) => event._id === createdEvent._id)?.result, "missed");
  assert.equal(updated.data.goals.length, scoreAfterScoredPenalty);
  assert.equal(updated.data.eventAuditHistory?.at(-1)?.operation, "updated");
  const deleted = await seasonPreviewRepository.deleteSeasonMatchOnFieldPenalty(seasonId, match._id, createdEvent._id, "The referee confirmed the incident was recorded in error.");
  assert.equal(deleted.data.onFieldPenaltyEvents?.length, 0);
  assert.equal(deleted.data.goals.length, scoreAfterScoredPenalty);
  assert.equal(deleted.data.eventAuditHistory?.at(-1)?.operation, "deleted");
});

test("completed mock match reopening restores the audited phase and clock without changing recorded events", async () => {
  const recordedGoal = goal({ scoringSeasonTeamRef: "temporary" });
  const recordedCard = card({ seasonTeamRef: "temporary" });
  const { seasonId, match } = completedMatch({
    stage: "group",
    goals: [recordedGoal],
    cards: [recordedCard],
  });
  match.goals[0]!.scoringSeasonTeamRef = match.homeSeasonTeamRef;
  match.cards![0]!.seasonTeamRef = match.awaySeasonTeamRef;
  match.winnerSeasonTeamRef = null;
  addCompletionAuditSnapshot(match);
  const db = readSeasonDb();
  db.matches = db.matches.filter((item) => item.seasonRef !== seasonId || item.stage === "group");
  commitSeasonDb(db);
  const storedMatch = db.matches.find((item) => item._id === match._id);
  assert.ok(storedMatch);
  const awardedLot = db.auctionLots.find((lot) => lot.seasonRef === seasonId && lot.seasonTeamRef === storedMatch.homeSeasonTeamRef && lot.auctionStatus === "sold");
  assert.ok(awardedLot);
  storedMatch.manOfTheMatch = {
    playerRef: awardedLot.playerRef,
    seasonTeamRef: storedMatch.homeSeasonTeamRef,
    awardedAt: "2026-11-20T12:45:00.000Z",
    awardedBy: readDb().user._id,
    updatedAt: "2026-11-20T12:45:00.000Z",
  };
  commitSeasonDb(db);
  const goalsBefore = structuredClone(match.goals);
  const cardsBefore = structuredClone(match.cards);
  const clockBefore = structuredClone(match.clock);

  const response = await seasonPreviewRepository.reopenCompletedSeasonMatch(seasonId, match._id, {
    reason: "The referee report identified missed event corrections",
  });

  assert.equal(response.data.status, "live");
  assert.equal(response.data.phase, "regular_full_time");
  assert.equal(response.data.clock.isRunning, false);
  assert.deepEqual(response.data.clock, clockBefore);
  assert.deepEqual(
    response.data.goals.map((event) => ({
      ...event,
      scoringSeasonTeamRef: responseRefId(event.scoringSeasonTeamRef),
      scorerPlayerRef: responseRefId(event.scorerPlayerRef),
      playerSeasonTeamRef: responseRefId(event.playerSeasonTeamRef),
    })),
    goalsBefore,
  );
  assert.deepEqual(
    response.data.cards?.map((event) => ({
      ...event,
      seasonTeamRef: responseRefId(event.seasonTeamRef),
      playerRef: responseRefId(event.playerRef),
    })),
    cardsBefore,
  );
  assert.equal(response.data.winnerSeasonTeamRef, null);
  assert.equal(response.data.manOfTheMatch, null);
  assert.equal(response.data.auditHistory?.at(-1)?.action, "completed_match_reopened");
  assert.equal(response.data.auditHistory?.at(-1)?.reason, "The referee report identified missed event corrections");
  assert.equal(response.data.statusHistory?.at(-1)?.fromStatus, "completed");
  assert.equal(response.data.statusHistory?.at(-1)?.toStatus, "live");
});

test("completed mock match cannot be reopened without a reliable completion snapshot", async () => {
  const { seasonId, match } = completedMatch({ stage: "group" });
  await expectCode(
    () => seasonPreviewRepository.reopenCompletedSeasonMatch(seasonId, match._id, {
      reason: "The match events need correction",
    }),
    "COMPLETED_MATCH_REOPEN_SNAPSHOT_MISSING",
  );
});

function correctionGoal(
  match: MockSeasonMatch,
  overrides: Partial<{
    scoringSeasonTeamRef: string;
    scorerPlayerRef: string | null;
    goalType: "normal" | "own_goal";
    period:
      | "first_half"
      | "second_half"
      | "extra_time_first_half"
      | "extra_time_second_half"
      | null;
    minute: number | null;
    addedMinutes: number | null;
  }> = {},
) {
  return {
    scoringSeasonTeamRef: match.homeSeasonTeamRef,
    scorerPlayerRef: null,
    goalType: "own_goal" as const,
    ...overrides,
  };
}


function fixtureTeamPairs(): { seasonId: string; pairs: Array<[string, string]> } {
  const db = readSeasonDb();
  const season = db.seasons.find((item) => item.status === "active");
  if (!season) throw new Error("An active season is required for the venue tests.");
  const teamIds = db.seasonTeams
    .filter((team) => team.seasonRef === season._id && team.status === "active")
    .map((team) => team._id);
  if (teamIds.length < 4) throw new Error("At least four active Season Teams are required for the venue tests.");
  return { seasonId: season._id, pairs: [[teamIds[0], teamIds[1]], [teamIds[2], teamIds[3]]] };
}

function scheduledVenueFixture(
  homeSeasonTeamRef: string,
  awaySeasonTeamRef: string,
  venueRef: string,
) {
  return seedMockSeasonMatch({
    status: "scheduled",
    actualStartedAt: null,
    phase: null,
    homeSeasonTeamRef,
    awaySeasonTeamRef,
    venueRef,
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
  });
}

beforeEach(() => {
  resetMockSeasonRepositoryState();
});

test("mock repository corrects an existing actual kickoff without changing scheduled kickoff or clock", async () => {
  const { seasonId, match } = seedMockSeasonMatch();
  const scheduledKickoff = match.kickoffAt;
  const clockBefore = structuredClone(match.clock);
  const previousActualKickoff = match.actualStartedAt;

  const response =
    await seasonPreviewRepository.correctSeasonMatchActualKickoff(
      seasonId,
      match._id,
      {
        actualStartedAt: correctedKickoff,
        reason: "Corrected from referee record",
      },
    );
  const corrected = response.data;
  assert.equal(corrected.actualStartedAt, correctedKickoff);
  assert.equal(corrected.kickoffAt, scheduledKickoff);
  assert.deepEqual(corrected.clock, clockBefore);
  assert.equal(
    corrected.auditHistory?.at(-1)?.action,
    "actual_kickoff_correction",
  );
  assert.equal(
    corrected.auditHistory?.at(-1)?.previousValue.actualStartedAt,
    previousActualKickoff,
  );
  assert.equal(
    corrected.auditHistory?.at(-1)?.newValue.actualStartedAt,
    correctedKickoff,
  );
});

test("mock repository rejects actual kickoff correction for a non-admin", async () => {
  const { seasonId, match } = seedMockSeasonMatch();
  writeSession({ ...readDb().user, _id: "0000000000000000000000aa" });
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchActualKickoff(
        seasonId,
        match._id,
        { actualStartedAt: correctedKickoff, reason: "Corrected kickoff" },
      ),
    "UNAUTHORIZED",
  );
});

test("mock repository rejects an invalid actual kickoff timestamp", async () => {
  const { seasonId, match } = seedMockSeasonMatch();
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchActualKickoff(
        seasonId,
        match._id,
        { actualStartedAt: "not-a-timestamp", reason: "Corrected kickoff" },
      ),
    "ACTUAL_KICKOFF_CORRECTION_NOT_ALLOWED",
  );
});

test("mock repository requires a reason for actual kickoff correction", async () => {
  const { seasonId, match } = seedMockSeasonMatch();
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchActualKickoff(
        seasonId,
        match._id,
        { actualStartedAt: correctedKickoff, reason: "  " },
      ),
    "MATCH_AUDIT_REASON_REQUIRED",
  );
});

test("mock pause clock records a required reason and freezes elapsed time", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    clock: { isRunning: true, clockStartedAt: "2026-11-20T12:00:00.000Z", periodElapsedSecondsByPeriod: { firstHalf: 300, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  });
  const response = await seasonPreviewRepository.pauseSeasonMatchClock(seasonId, match._id, { reason: "player_injury", details: "Player treatment" });
  assert.equal(response.data.clock.isRunning, false);
  assert.equal(response.data.auditHistory?.at(-1)?.action, "pause_clock");
  assert.equal(response.data.auditHistory?.at(-1)?.reason, "Player Injury — Player treatment");
});

test("mock undo accidental start resets only an untouched initial kickoff and retains its audit", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    status: "live",
    phase: "first_half",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    statusHistory: [{ fromStatus: "scheduled", toStatus: "live", reason: null, changedBy: "admin", changedAt: "2026-11-20T12:00:00.000Z", fromKickoffAt: null, toKickoffAt: null }],
  });
  const response = await seasonPreviewRepository.undoSeasonMatchStart(seasonId, match._id, { reason: "Referee started the wrong fixture" });
  assert.equal(response.data.status, "scheduled");
  assert.equal(response.data.actualStartedAt, null);
  assert.equal(response.data.phase, null);
  assert.equal(response.data.clock.periodElapsedSecondsByPeriod.firstHalf, 0);
  assert.equal(response.data.auditHistory?.at(-1)?.action, "undo_start");
  assert.equal(response.data.auditHistory?.at(-1)?.reason, "Referee started the wrong fixture");
});

test("mock undo accidental start rejects a match after any recorded goal event", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    status: "live",
    phase: "first_half",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 30, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    goals: [goal()],
    statusHistory: [{ fromStatus: "scheduled", toStatus: "live", reason: null, changedBy: "admin", changedAt: "2026-11-20T12:00:00.000Z", fromKickoffAt: null, toKickoffAt: null }],
  });
  await expectCode(() => seasonPreviewRepository.undoSeasonMatchStart(seasonId, match._id, { reason: "Wrong kickoff" }), "MATCH_START_UNDO_NOT_ALLOWED");
});

test("mock repository clock correction requires an existing kickoff and a stopped clock", async () => {
  const noKickoff = seedMockSeasonMatch({ actualStartedAt: null });
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchClock(
        noKickoff.seasonId,
        noKickoff.match._id,
        {
          periodElapsedSecondsByPeriod: { firstHalf: 500 },
          reason: "Correct clock",
        },
      ),
    "MATCH_CLOCK_MUST_BE_STOPPED",
  );

  const running = seedMockSeasonMatch({
    clock: {
      isRunning: true,
      clockStartedAt: "2026-11-20T12:00:00.000Z",
      periodElapsedSecondsByPeriod: {
        firstHalf: 300,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchClock(
        running.seasonId,
        running.match._id,
        {
          periodElapsedSecondsByPeriod: { firstHalf: 500 },
          reason: "Correct clock",
        },
      ),
    "MATCH_CLOCK_MUST_BE_STOPPED",
  );
});

test("mock repository clock correction accepts only non-negative whole seconds", async () => {
  const { seasonId, match } = seedMockSeasonMatch();
  for (const invalid of [-1, 1.25, Number.NaN, Number.POSITIVE_INFINITY]) {
    await expectCode(
      () =>
        seasonPreviewRepository.correctSeasonMatchClock(seasonId, match._id, {
          periodElapsedSecondsByPeriod: { firstHalf: invalid },
          reason: "Correct clock",
        }),
      "INVALID_MATCH_CLOCK_CORRECTION",
    );
  }
});

test("mock repository rejects a clock correction that would place an existing goal after the clock", async () => {
  const existingGoal = goal({ minute: 12 });
  const { seasonId, match } = seedMockSeasonMatch({ goals: [existingGoal] });
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchClock(seasonId, match._id, {
        periodElapsedSecondsByPeriod: { firstHalf: 600 },
        reason: "Correct clock",
      }),
    "MATCH_CLOCK_BEFORE_EXISTING_EVENT",
  );
});

test("mock repository rejects a clock correction that would place an existing card after the clock", async () => {
  const existingCard = card({ minute: 13 });
  const { seasonId, match } = seedMockSeasonMatch({ cards: [existingCard] });
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchClock(seasonId, match._id, {
        periodElapsedSecondsByPeriod: { firstHalf: 600 },
        reason: "Correct clock",
      }),
    "MATCH_CLOCK_BEFORE_EXISTING_EVENT",
  );
});

test("mock repository clock correction preserves event minutes and audits previous/new clock values", async () => {
  const existingGoal = goal({ minute: 12 });
  const existingCard = card({ minute: 13 });
  const { seasonId, match } = seedMockSeasonMatch({
    goals: [existingGoal],
    cards: [existingCard],
  });

  const response = await seasonPreviewRepository.correctSeasonMatchClock(
    seasonId,
    match._id,
    {
      periodElapsedSecondsByPeriod: { firstHalf: 900 },
      reason: "Referee confirmed clock delay",
    },
  );
  assert.equal(response.data.clock.periodElapsedSecondsByPeriod.firstHalf, 900);
  assert.equal(response.data.goals[0].minute, 12);
  assert.equal(response.data.cards?.[0].minute, 13);
  assert.equal(response.data.auditHistory?.at(-1)?.action, "clock_correction");
  assert.equal(
    response.data.auditHistory?.at(-1)?.reason,
    "Referee confirmed clock delay",
  );
  assert.equal(
    response.data.auditHistory?.at(-1)?.previousValue.clock
      ?.periodElapsedSecondsByPeriod.firstHalf,
    600,
  );
  assert.equal(
    response.data.auditHistory?.at(-1)?.newValue.clock
      ?.periodElapsedSecondsByPeriod.firstHalf,
    900,
  );
});

test("mock repository phase correction requires a started Live Match and a stopped clock", async () => {
  const noKickoff = seedMockSeasonMatch({ actualStartedAt: null });
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchPhase(
        noKickoff.seasonId,
        noKickoff.match._id,
        { phase: "second_half", reason: "Correct phase" },
      ),
    "MATCH_PHASE_CORRECTION_NOT_ALLOWED",
  );

  const running = seedMockSeasonMatch({
    clock: {
      isRunning: true,
      clockStartedAt: "2026-11-20T12:00:00.000Z",
      periodElapsedSecondsByPeriod: {
        firstHalf: 300,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchPhase(
        running.seasonId,
        running.match._id,
        { phase: "second_half", reason: "Correct phase" },
      ),
    "MATCH_PHASE_CORRECTION_NOT_ALLOWED",
  );
});

test("mock repository rejects invalid phase values at runtime", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    phase: "regular_full_time",
  });
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchPhase(seasonId, match._id, {
        phase: "regular_full_time_typo" as never,
        reason: "Correct phase",
      }),
    "INVALID_MATCH_PHASE",
  );
});

test("mock repository rejects forward phase corrections in Group Stage", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "group",
    phase: "regular_full_time",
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
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchPhase(seasonId, match._id, {
        phase: "extra_time_first_half",
        reason: "Correct phase",
      }),
    "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED",
  );
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchPhase(seasonId, match._id, {
        phase: "penalty_shootout",
        reason: "Correct phase",
      }),
    "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED",
  );
});

test("mock repository rejects forward corrections to disabled tie-breaking stages", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "final",
    phase: "regular_full_time",
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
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
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchPhase(seasonId, match._id, {
        phase: "extra_time_first_half",
        reason: "Correct phase",
      }),
    "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED",
  );
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchPhase(seasonId, match._id, {
        phase: "penalty_shootout",
        reason: "Correct phase",
      }),
    "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED",
  );
});

test("mock repository allows elapsed-only phase rollback and blocks events in a later period", async () => {
  const elapsed = seedMockSeasonMatch({
    phase: "extra_time_second_half",
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 900,
        extraTimeFirstHalf: 120,
        extraTimeSecondHalf: 60,
      },
    },
  });
  const corrected = await seasonPreviewRepository.correctSeasonMatchPhase(
    elapsed.seasonId,
    elapsed.match._id,
    { phase: "second_half", reason: "Correct phase" },
  );
  assert.equal(corrected.success, true);
  assert.equal(corrected.data.phase, "second_half");
  assert.deepEqual(corrected.data.clock.periodElapsedSecondsByPeriod, {
    firstHalf: 900,
    secondHalf: 900,
    extraTimeFirstHalf: 0,
    extraTimeSecondHalf: 0,
  });

  const laterEvent = seedMockSeasonMatch({
    phase: "extra_time_first_half",
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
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
    goals: [goal({ period: "extra_time_first_half", minute: 32 })],
  });
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchPhase(
        laterEvent.seasonId,
        laterEvent.match._id,
        { phase: "second_half", reason: "Correct phase" },
      ),
    "MATCH_PHASE_BEFORE_EVENT",
  );
});


test("mock repository rejects forward phase correction from Second Half to Regular Full Time", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 300,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  await expectCode(
    () => seasonPreviewRepository.correctSeasonMatchPhase(seasonId, match._id, {
      phase: "regular_full_time",
      reason: "Try to move forward through correction",
    }),
    "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED",
  );
});


test("mock repository rejects forward correction from Second Half to Regular Full Time", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 300,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  await expectCode(
    () => seasonPreviewRepository.correctSeasonMatchPhase(seasonId, match._id, {
      phase: "regular_full_time",
      reason: "Try to advance using phase correction",
    }),
    "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED",
  );
});

test("mock repository phase correction requires a reason and records previous/new phase", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    phase: "regular_full_time",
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
  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchPhase(seasonId, match._id, {
        phase: "second_half",
        reason: "  ",
      }),
    "MATCH_AUDIT_REASON_REQUIRED",
  );

  const response = await seasonPreviewRepository.correctSeasonMatchPhase(
    seasonId,
    match._id,
    { phase: "second_half", reason: "Referee corrected the whistle phase" },
  );
  assert.equal(response.data.phase, "second_half");
  assert.equal(
    response.data.auditHistory?.at(-1)?.previousValue.phase,
    "regular_full_time",
  );
  assert.equal(
    response.data.auditHistory?.at(-1)?.newValue.phase,
    "second_half",
  );
  assert.equal(
    response.data.auditHistory?.at(-1)?.reason,
    "Referee corrected the whistle phase",
  );
});

test("completed mock correction updates period and minute while preserving an existing goal identity", async () => {
  const existing = goal({ period: "first_half", minute: 8 });
  const { seasonId, match } = completedMatch({ goals: [existing] });

  const response = await seasonPreviewRepository.correctCompletedSeasonMatch(
    seasonId,
    match._id,
    {
      reason: "The goal belongs to the second half",
      goals: [
        correctionGoal(match, {
          period: "second_half",
          minute: 20,
          addedMinutes: 0,
        }),
      ],
      penaltyShootout: null,
    },
  );
  const correctedGoal = response.data.goals[0];
  assert.equal(correctedGoal._id, existing._id);
  assert.equal(correctedGoal.period, "second_half");
  assert.equal(correctedGoal.minute, 20);
  assert.equal(correctedGoal.addedMinutes, 0);
});

test("completed mock correction updates added/stoppage time", async () => {
  const existing = goal({ period: "second_half", minute: 30, addedMinutes: 0 });
  const { seasonId, match } = completedMatch({ goals: [existing] });
  const response = await seasonPreviewRepository.correctCompletedSeasonMatch(
    seasonId,
    match._id,
    {
      reason: "Stoppage time was omitted",
      goals: [
        correctionGoal(match, {
          period: "second_half",
          minute: 30,
          addedMinutes: 2,
        }),
      ],
      penaltyShootout: null,
    },
  );
  assert.equal(response.data.goals[0]._id, existing._id);
  assert.equal(response.data.goals[0].addedMinutes, 2);
});

test("completed mock correction adds a new timed goal with a new event identity", async () => {
  const { seasonId, match } = completedMatch();
  const response = await seasonPreviewRepository.correctCompletedSeasonMatch(
    seasonId,
    match._id,
    {
      reason: "A missing goal was verified",
      goals: [
        correctionGoal(match, {
          period: "first_half",
          minute: 12,
          addedMinutes: 0,
        }),
      ],
      penaltyShootout: null,
    },
  );
  assert.equal(response.data.goals.length, 1);
  assert.equal(response.data.goals[0].period, "first_half");
  assert.equal(response.data.goals[0].minute, 12);
  assert.ok(response.data.goals[0]._id);
  assert.equal(response.data.eventAuditHistory?.at(-1)?.operation, "created");
});

test("completed mock correction removes an existing goal and audits its deletion", async () => {
  const existing = goal();
  const { seasonId, match } = completedMatch({ goals: [existing] });
  const response = await seasonPreviewRepository.correctCompletedSeasonMatch(
    seasonId,
    match._id,
    {
      reason: "The original event was incorrectly recorded",
      goals: [],
      penaltyShootout: null,
    },
  );
  assert.equal(response.data.goals.length, 0);
  const deleted = response.data.eventAuditHistory?.find(
    (entry) => entry.eventId === existing._id && entry.operation === "deleted",
  );
  assert.ok(deleted);
  assert.equal(deleted.previousValue?.eventType, "goal");
  assert.equal(deleted.newValue, null);
});

test("completed mock correction preserves omitted timing fields like the real API", async () => {
  const legacy = goal({ period: null, minute: null, addedMinutes: undefined });
  const { seasonId, match } = completedMatch({ goals: [legacy] });
  const response = await seasonPreviewRepository.correctCompletedSeasonMatch(
    seasonId,
    match._id,
    {
      reason: "Confirm a historical untimed goal",
      goals: [correctionGoal(match)],
      penaltyShootout: null,
    },
  );
  assert.equal(response.data.goals[0]._id, legacy._id);
  assert.equal(response.data.goals[0].period, null);
  assert.equal(response.data.goals[0].minute, null);
  assert.equal(response.data.goals[0].addedMinutes, undefined);
});

test("completed mock correction rejects invalid period/minute and added-time values", async () => {
  const { seasonId, match } = completedMatch();
  await expectCode(
    () =>
      seasonPreviewRepository.correctCompletedSeasonMatch(seasonId, match._id, {
        reason: "Reject impossible event time",
        goals: [
          correctionGoal(match, {
            period: "first_half",
            minute: 16,
            addedMinutes: 0,
          }),
        ],
        penaltyShootout: null,
      }),
    "INVALID_MATCH_EVENT_TIME",
  );

  await expectCode(
    () =>
      seasonPreviewRepository.correctCompletedSeasonMatch(seasonId, match._id, {
        reason: "Reject invalid added time",
        goals: [
          correctionGoal(match, {
            period: "first_half",
            minute: 10,
            addedMinutes: 1,
          }),
        ],
        penaltyShootout: null,
      }),
    "INVALID_MATCH_EVENT_ADDED_TIME",
  );
});

test("completed mock correction preserves kickoff, actual kickoff and every clock value", async () => {
  const existing = goal();
  const { seasonId, match } = completedMatch({ goals: [existing] });
  const kickoffAt = match.kickoffAt;
  const actualStartedAt = match.actualStartedAt;
  const clock = structuredClone(match.clock);

  const response = await seasonPreviewRepository.correctCompletedSeasonMatch(
    seasonId,
    match._id,
    {
      reason: "Correct goal timing only",
      goals: [
        correctionGoal(match, {
          period: "first_half",
          minute: 9,
          addedMinutes: 0,
        }),
      ],
      penaltyShootout: null,
    },
  );
  assert.equal(response.data.kickoffAt, kickoffAt);
  assert.equal(response.data.actualStartedAt, actualStartedAt);
  assert.deepEqual(response.data.clock, clock);
});

test("completed mock correction returns matching original/corrected timing snapshots and event audit", async () => {
  const existing = goal({ period: "first_half", minute: 8, addedMinutes: 0 });
  const { seasonId, match } = completedMatch({
    goals: [existing],
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 960,
        secondHalf: 1200,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  const response = await seasonPreviewRepository.correctCompletedSeasonMatch(
    seasonId,
    match._id,
    {
      reason: "Correct the recorded match timeline",
      goals: [
        correctionGoal(match, {
          period: "first_half",
          minute: 15,
          addedMinutes: 1,
        }),
      ],
      penaltyShootout: null,
    },
  );

  const history = response.data.correctionHistory?.at(-1);
  assert.ok(history);
  assert.equal(history.originalResult.goals[0]._id, existing._id);
  assert.equal(history.originalResult.goals[0].period, "first_half");
  assert.equal(history.originalResult.goals[0].minute, 8);
  assert.equal(history.originalResult.goals[0].addedMinutes, 0);
  assert.equal(history.correctedResult.goals[0]._id, existing._id);
  assert.equal(history.correctedResult.goals[0].period, "first_half");
  assert.equal(history.correctedResult.goals[0].minute, 15);
  assert.equal(history.correctedResult.goals[0].addedMinutes, 1);
  assert.equal(history.originalResult.homeScore, 1);
  assert.equal(history.correctedResult.homeScore, 1);

  const audit = response.data.eventAuditHistory?.at(-1);
  assert.equal(audit?.eventId, existing._id);
  assert.equal(audit?.operation, "updated");
  assert.equal(
    audit?.previousValue && "minute" in audit.previousValue
      ? audit.previousValue.minute
      : null,
    8,
  );
  assert.equal(
    audit?.newValue && "minute" in audit.newValue
      ? audit.newValue.minute
      : null,
    15,
  );
});


test("mock venue rule allows separate Live matches at different venues", async () => {
  const { pairs } = fixtureTeamPairs();
  const first = scheduledVenueFixture(...pairs[0], "venue-test-one");
  const second = scheduledVenueFixture(...pairs[1], "venue-test-two");

  await seasonPreviewRepository.startSeasonMatch(first.seasonId, first.match._id);
  const startedSecond = await seasonPreviewRepository.startSeasonMatch(second.seasonId, second.match._id);

  assert.equal(startedSecond.data.status, "live");
  assert.equal(startedSecond.data.clock.isRunning, true);
});

test("mock venue rule rejects a second Live match at the same venue", async () => {
  const { pairs } = fixtureTeamPairs();
  const first = scheduledVenueFixture(...pairs[0], "venue-test-shared");
  const second = scheduledVenueFixture(...pairs[1], "venue-test-shared");

  await seasonPreviewRepository.startSeasonMatch(first.seasonId, first.match._id);
  await expectCode(
    () => seasonPreviewRepository.startSeasonMatch(second.seasonId, second.match._id),
    "VENUE_ALREADY_HAS_LIVE_MATCH",
  );
});

test("a paused Live match continues to occupy its venue", async () => {
  const { pairs } = fixtureTeamPairs();
  const first = scheduledVenueFixture(...pairs[0], "venue-test-paused");
  const second = scheduledVenueFixture(...pairs[1], "venue-test-paused");

  await seasonPreviewRepository.startSeasonMatch(first.seasonId, first.match._id);
  await seasonPreviewRepository.pauseSeasonMatchClock(first.seasonId, first.match._id, { reason: "player_injury", details: "Player treatment" });
  await expectCode(
    () => seasonPreviewRepository.startSeasonMatch(second.seasonId, second.match._id),
    "VENUE_ALREADY_HAS_LIVE_MATCH",
  );
});

test("postponing a Live match frees its venue for another fixture", async () => {
  const { pairs } = fixtureTeamPairs();
  const first = scheduledVenueFixture(...pairs[0], "venue-test-postponed");
  const second = scheduledVenueFixture(...pairs[1], "venue-test-postponed");

  await seasonPreviewRepository.startSeasonMatch(first.seasonId, first.match._id);
  await seasonPreviewRepository.pauseSeasonMatchClock(first.seasonId, first.match._id, { reason: "heavy_rain", details: "Heavy rain" });
  await seasonPreviewRepository.changeSeasonMatchStatus(first.seasonId, first.match._id, { action: "postpone", reason: "Weather forced a postponement" });
  const startedSecond = await seasonPreviewRepository.startSeasonMatch(second.seasonId, second.match._id);

  assert.equal(startedSecond.data.status, "live");
});

test("resuming a started Postponed match rechecks venue availability", async () => {
  const { pairs } = fixtureTeamPairs();
  const first = scheduledVenueFixture(...pairs[0], "venue-test-resume");
  const second = scheduledVenueFixture(...pairs[1], "venue-test-resume");

  await seasonPreviewRepository.startSeasonMatch(first.seasonId, first.match._id);
  await seasonPreviewRepository.pauseSeasonMatchClock(first.seasonId, first.match._id, { reason: "heavy_rain", details: "Heavy rain" });
  await seasonPreviewRepository.changeSeasonMatchStatus(first.seasonId, first.match._id, { action: "postpone", reason: "Weather forced a postponement" });
  await seasonPreviewRepository.startSeasonMatch(second.seasonId, second.match._id);

  await expectCode(
    () => seasonPreviewRepository.changeSeasonMatchStatus(first.seasonId, first.match._id, { action: "resume" }),
    "VENUE_ALREADY_HAS_LIVE_MATCH",
  );
});

test("phase correction UI hides candidates until configured period durations are complete", () => {
  const { match } = seedMockSeasonMatch({
    stage: "final",
    phase: "second_half",
    matchDurationMinutes: 30,
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 899,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });

  const candidates = getMatchPhaseCorrectionCandidates(
    match as unknown as Parameters<typeof getMatchPhaseCorrectionCandidates>[0],
  );
  assert.ok(candidates.includes("first_half"));
  assert.ok(!candidates.includes("half_time"));
  assert.ok(!candidates.includes("second_half"));
});

test("phase correction UI hides Extra Time completion until both Extra Time halves reach duration", () => {
  const { match } = seedMockSeasonMatch({
    stage: "final",
    phase: "penalty_shootout",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 900,
        extraTimeFirstHalf: 300,
        extraTimeSecondHalf: 299,
      },
    },
  });

  const candidates = getMatchPhaseCorrectionCandidates(
    match as unknown as Parameters<typeof getMatchPhaseCorrectionCandidates>[0],
  );
  assert.ok(candidates.includes("extra_time_second_half"));
  assert.ok(!candidates.includes("extra_time_completed"));
});

test("mock repository cannot roll back before recorded penalty shootout kicks", async () => {
  const seeded = seedMockSeasonMatch({
    stage: "final",
    groupRef: null,
    phase: "penalty_shootout",
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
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
  const db = readSeasonDb();
  const match = db.matches.find((item) => item._id === seeded.match._id)!;
  const lot = db.auctionLots.find((item) =>
    item.seasonRef === seeded.seasonId &&
    item.seasonTeamRef === match.homeSeasonTeamRef &&
    item.auctionStatus === "sold"
  );
  assert.ok(lot?.seasonTeamRef);
  match.penaltyShootout = {
    status: "pending",
    homeTeamScore: 1,
    awayTeamScore: 0,
    kicks: [{
      _id: "507f1f77bcf86cd799439099",
      sequence: 1,
      seasonTeamRef: lot.seasonTeamRef,
      playerRef: lot.playerRef,
      result: "scored",
      createdAt: "2026-12-15T08:00:00.000Z",
      updatedAt: "2026-12-15T08:00:00.000Z",
    }],
  };
  commitSeasonDb(db);

  await expectCode(
    () =>
      seasonPreviewRepository.correctSeasonMatchPhase(seeded.seasonId, match._id, {
        phase: "regular_full_time",
        reason: "Correct the saved phase",
      }),
    "MATCH_PHASE_CORRECTION_SHOOTOUT_HISTORY",
  );
});


test("mock Official Result matches backend declared-score outcomes and preserves on-field goal events", async () => {
  const outcomes = [
    { originalHome: 0, originalAway: 0, homeAdjustment: 1, awayAdjustment: 0, finalHome: 1, finalAway: 0, winner: "home" as const },
    { originalHome: 1, originalAway: 2, homeAdjustment: 1, awayAdjustment: 0, finalHome: 2, finalAway: 2, winner: null },
    { originalHome: 1, originalAway: 3, homeAdjustment: 0, awayAdjustment: 1, finalHome: 1, finalAway: 4, winner: "away" as const },
    { originalHome: 1, originalAway: 1, homeAdjustment: 0, awayAdjustment: 0, finalHome: 1, finalAway: 1, winner: null },
    { originalHome: 0, originalAway: 0, homeAdjustment: 0, awayAdjustment: 0, finalHome: 0, finalAway: 0, winner: null },
  ];
  for (const outcome of outcomes) {
    resetMockSeasonRepositoryState();
    const { seasonId, match } = seedMockSeasonMatch({
      stage: "group",
      status: "abandoned",
      resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
      actualStartedAt: "2026-11-20T12:00:00.000Z",
      clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
      goals: [],
    });
    match.goals = recordedGoals(match, outcome.originalHome, outcome.originalAway);
    const originalIds = match.goals.map(event => event._id);
    const response = await seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
      decision: "official_result",
      homeAdjustment: outcome.homeAdjustment,
      awayAdjustment: outcome.awayAdjustment,
      reason: "Committee confirmed the official group result",
    });
    assert.equal(response.data.status, "completed");
    assert.equal(response.data.resolution?.decision, "official_result");
    assert.deepEqual(response.data.resolution?.officialResult, {
      originalHomeScore: outcome.originalHome,
      originalAwayScore: outcome.originalAway,
      homeAdjustment: outcome.homeAdjustment,
      awayAdjustment: outcome.awayAdjustment,
      homeScore: outcome.finalHome,
      awayScore: outcome.finalAway,
    });
    assert.equal(responseRefId(response.data.winnerSeasonTeamRef), outcome.winner === "home" ? match.homeSeasonTeamRef : outcome.winner === "away" ? match.awaySeasonTeamRef : null);
    assert.deepEqual(response.data.goals.map(event => event._id), originalIds, "the official adjustment must not create or mutate a goal event");
  }
});

test("mock Official Result rejects negative, fractional and unsafe score additions without settling the match", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "group",
    status: "abandoned",
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  for (const value of [-1, 1.25, Number.MAX_SAFE_INTEGER + 1]) {
    await expectCode(
      () => seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
        decision: "official_result",
        homeAdjustment: value,
        awayAdjustment: 0,
        reason: "Invalid score adjustment",
      }),
      "OFFICIAL_SCORE_ADJUSTMENT_INVALID",
    );
    assert.equal(match.status, "abandoned");
    assert.equal(match.resolution?.decision, "pending");
    assert.equal(match.goals.length, 0);
  }
});

test("mock knockout official result eliminates the losing SeasonTeam exactly once", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "quarter_final",
    status: "abandoned",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    phase: "second_half",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 600, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    goals: [],
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  match.goals = recordedGoals(match, 3, 1);
  const db = readSeasonDb();
  const loserBefore = db.seasonTeams.find(team => team._id === match.awaySeasonTeamRef)!;
  const originalHistoryCount = loserBefore.participationHistory?.length ?? 0;
  const response = await seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
    decision: "official_result",
    reason: "Committee confirmed the quarter-final winner",
  });
  assert.equal(response.data.status, "completed");
  assert.equal(responseRefId(response.data.winnerSeasonTeamRef), match.homeSeasonTeamRef);
  const updatedLoser = readSeasonDb().seasonTeams.find(team => team._id === match.awaySeasonTeamRef)!;
  assert.equal(updatedLoser.status, "eliminated");
  assert.equal(updatedLoser.participationHistory?.length, originalHistoryCount + 1);
  assert.match(updatedLoser.participationHistory?.at(-1)?.reason ?? "", /Match 990 \(quarter_final\)/);
  await expectCode(
    () => seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
      decision: "official_result", reason: "Repeat committee request",
    }),
    "MATCH_RESOLUTION_NOT_REQUIRED",
  );
  assert.equal(readSeasonDb().seasonTeams.find(team => team._id === match.awaySeasonTeamRef)?.participationHistory?.length, originalHistoryCount + 1);
});

test("mock cancelled semifinal uses an Official Result without creating a goal event", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "semi_final",
    status: "cancelled",
    actualStartedAt: null,
    phase: null,
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  const db = readSeasonDb();
  const home = db.seasonTeams.find(team => team._id === match.homeSeasonTeamRef)!;
  const away = db.seasonTeams.find(team => team._id === match.awaySeasonTeamRef)!;
  const response = await seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
    decision: "official_result",
    homeAdjustment: 1,
    awayAdjustment: 0,
    reason: "Committee confirmed semifinal result",
  });
  assert.deepEqual(response.data.resolution?.officialResult, {
    originalHomeScore: 0,
    originalAwayScore: 0,
    homeAdjustment: 1,
    awayAdjustment: 0,
    homeScore: 1,
    awayScore: 0,
  });
  assert.equal(response.data.goals.length, 0);
  assert.equal(responseRefId(response.data.winnerSeasonTeamRef), home._id);
  const updatedTeams = readSeasonDb().seasonTeams;
  const updatedHome = updatedTeams.find(team => team._id === home._id)!;
  const updatedAway = updatedTeams.find(team => team._id === away._id)!;
  assert.equal(updatedHome.status, "active");
  assert.equal(updatedAway.status, "active");
  assert.equal(Boolean(updatedAway.participationHistory?.some(entry => entry.toStatus === "eliminated")), false);
});

test("mock Void is accepted for group fixtures and rejected for knockout fixtures", async () => {
  const group = seedMockSeasonMatch({
    stage: "group", status: "cancelled", actualStartedAt: null, phase: null,
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  const voided = await seasonPreviewRepository.resolveSeasonMatch(group.seasonId, group.match._id, {
    decision: "void", reason: "Committee voided the unresolved group fixture",
  });
  assert.equal(voided.data.status, "cancelled");
  assert.equal(voided.data.resolution?.decision, "void");
  assert.equal(voided.data.winnerSeasonTeamRef, null);
  await expectCode(
    () => seasonPreviewRepository.resolveSeasonMatch(group.seasonId, group.match._id, {
      decision: "void", reason: "Repeat void request",
    }),
    "MATCH_ALREADY_RESOLVED",
  );

  const knockout = seedMockSeasonMatch({
    stage: "final", status: "abandoned", actualStartedAt: "2026-11-20T12:00:00.000Z",
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  await expectCode(
    () => seasonPreviewRepository.resolveSeasonMatch(knockout.seasonId, knockout.match._id, {
      decision: "void", reason: "The knockout fixture cannot be voided",
    }),
    "MATCH_VOID_NOT_ALLOWED",
  );
});

test("mock knockout official results reject tied scores before changing match or team state", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "final", status: "abandoned", actualStartedAt: "2026-11-20T12:00:00.000Z",
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  const db = readSeasonDb();
  const home = db.seasonTeams.find(team => team._id === match.homeSeasonTeamRef)!;
  const away = db.seasonTeams.find(team => team._id === match.awaySeasonTeamRef)!;
  await expectCode(
    () => seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
      decision: "official_result", homeAdjustment: 1, awayAdjustment: 1, reason: "A tied knockout ruling is invalid",
    }),
    "KNOCKOUT_OFFICIAL_RESULT_REQUIRES_WINNER",
  );
  assert.equal(match.status, "abandoned");
  assert.equal(match.resolution?.decision, "pending");
  assert.equal(home.status, "active");
  assert.equal(away.status, "active");
});


test("mock Official Result cannot be changed through completed goal-event correction", async () => {
  const { seasonId, match } = completedMatch({
    stage: "group",
    resolution: {
      decision: "official_result",
      reason: "Committee confirmed the result",
      decidedAt: "2026-11-20T12:30:00.000Z",
      decidedBy: "admin",
      officialResult: { homeScore: 2, awayScore: 0 },
      scheduledAt: null,
    },
    goals: [],
  });

  await expectCode(
    () => seasonPreviewRepository.correctCompletedSeasonMatch(seasonId, match._id, {
      reason: "Attempt event correction on an official result",
      goals: [],
      penaltyShootout: null,
    }),
    "OFFICIAL_RESULT_CORRECTION_NOT_ALLOWED",
  );

  const unchanged = readSeasonDb().matches.find((item) => item._id === match._id)!;
  assert.deepEqual(unchanged.resolution?.officialResult, { homeScore: 2, awayScore: 0 });
  assert.equal(unchanged.correctionHistory?.length ?? 0, 0);
});

test("mock completed knockout correction reverses elimination safely when no later fixture depends on the result", async () => {
  const { seasonId, match } = completedMatch({
    stage: "quarter_final",
    goals: [goal({
      scoringSeasonTeamRef: "",
      goalType: "own_goal",
      scorerPlayerRef: null,
      playerSeasonTeamRef: null,
    })],
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
  });
  const database = readSeasonDb();
  const storedMatch = database.matches.find((item) => item._id === match._id)!;
  storedMatch.goals[0].scoringSeasonTeamRef = storedMatch.homeSeasonTeamRef;
  storedMatch.winnerSeasonTeamRef = storedMatch.homeSeasonTeamRef;

  // This test is specifically the safe "no dependent fixture" path. The mock
  // seed includes a pre-built bracket, so remove only later fixtures involving
  // these participants before exercising the correction.
  const stageOrder: Record<MockSeasonMatch["stage"], number> = {
    group: 0,
    round_of_16: 1,
    quarter_final: 2,
    semi_final: 3,
    third_place: 4,
    final: 5,
  };
  database.matches = database.matches.filter((fixture) =>
    fixture._id === storedMatch._id
    || stageOrder[fixture.stage] <= stageOrder[storedMatch.stage]
    || ![
      storedMatch.homeSeasonTeamRef,
      storedMatch.awaySeasonTeamRef,
    ].includes(fixture.homeSeasonTeamRef)
      && ![
        storedMatch.homeSeasonTeamRef,
        storedMatch.awaySeasonTeamRef,
      ].includes(fixture.awaySeasonTeamRef),
  );
  const formerLoser = database.seasonTeams.find((team) => team._id === storedMatch.awaySeasonTeamRef)!;
  formerLoser.status = "eliminated";
  formerLoser.participationHistory = [{
    fromStatus: "active",
    toStatus: "eliminated",
    reason: `Knockout result: eliminated after Match ${storedMatch.matchNumber} (quarter_final).`,
    changedAt: "2026-11-20T13:00:00.000Z",
  }];
  commitSeasonDb(database);

  const response = await seasonPreviewRepository.correctCompletedSeasonMatch(seasonId, storedMatch._id, {
    reason: "The quarter-final winner was recorded incorrectly",
    goals: [correctionGoal(match, {
      scoringSeasonTeamRef: match.awaySeasonTeamRef,
      period: "first_half",
      minute: 9,
      addedMinutes: 0,
    })],
    penaltyShootout: null,
  });

  assert.equal(responseRefId(response.data.winnerSeasonTeamRef), storedMatch.awaySeasonTeamRef);
  const teams = readSeasonDb().seasonTeams;
  const restoredFormerLoser = teams.find((team) => team._id === storedMatch.awaySeasonTeamRef)!;
  const newlyEliminated = teams.find((team) => team._id === storedMatch.homeSeasonTeamRef)!;
  assert.equal(restoredFormerLoser.status, "active");
  assert.equal(restoredFormerLoser.participationHistory?.at(-1)?.fromStatus, "eliminated");
  assert.equal(restoredFormerLoser.participationHistory?.at(-1)?.toStatus, "active");
  assert.match(restoredFormerLoser.participationHistory?.at(-1)?.reason ?? "", /reversed/);
  assert.equal(newlyEliminated.status, "eliminated");
  assert.equal(newlyEliminated.participationHistory?.at(-1)?.fromStatus, "active");
  assert.equal(newlyEliminated.participationHistory?.at(-1)?.toStatus, "eliminated");
  assert.equal(response.data.correctionHistory?.length, 1);
});

test("mock completed knockout correction blocks winner changes after a dependent later fixture exists", async () => {
  const { seasonId, match } = completedMatch({
    stage: "quarter_final",
    goals: [goal({
      goalType: "own_goal",
      scorerPlayerRef: null,
      playerSeasonTeamRef: null,
    })],
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
  });
  match.goals[0].scoringSeasonTeamRef = match.homeSeasonTeamRef;
  match.winnerSeasonTeamRef = match.homeSeasonTeamRef;

  const database = readSeasonDb();
  const formerLoser = database.seasonTeams.find((team) => team._id === match.awaySeasonTeamRef)!;
  formerLoser.status = "eliminated";
  formerLoser.participationHistory = [{
    fromStatus: "active",
    toStatus: "eliminated",
    reason: `Knockout result: eliminated after Match ${match.matchNumber} (quarter_final).`,
    changedAt: "2026-11-20T13:00:00.000Z",
  }];
  database.matches.push({
    ...match,
    _id: "f90000000000000000000001",
    matchNumber: 991,
    roundNumber: 4,
    stage: "semi_final",
    status: "scheduled",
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
    cards: [],
    penaltyShootout: null,
    winnerSeasonTeamRef: null,
    resolution: null,
  });
  commitSeasonDb(database);

  await expectCode(
    () => seasonPreviewRepository.correctCompletedSeasonMatch(seasonId, match._id, {
      reason: "Try to reverse a quarter-final winner after semifinals are scheduled",
      goals: [correctionGoal(match, {
        scoringSeasonTeamRef: match.awaySeasonTeamRef,
        period: "first_half",
        minute: 9,
        addedMinutes: 0,
      })],
      penaltyShootout: null,
    }),
    "MATCH_CORRECTION_AFFECTS_DOWNSTREAM_FIXTURES",
  );

  const unchanged = readSeasonDb();
  assert.equal(unchanged.matches.find((item) => item._id === match._id)?.winnerSeasonTeamRef, match.homeSeasonTeamRef);
  assert.equal(unchanged.seasonTeams.find((team) => team._id === match.awaySeasonTeamRef)?.status, "eliminated");
});

test("mock Final winner correction is blocked while Champion or Runner-up awards are assigned", async () => {
  const { seasonId, match } = completedMatch({
    stage: "final",
    goals: [goal({
      goalType: "own_goal",
      scorerPlayerRef: null,
      playerSeasonTeamRef: null,
    })],
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
  });
  match.goals[0].scoringSeasonTeamRef = match.homeSeasonTeamRef;
  match.winnerSeasonTeamRef = match.homeSeasonTeamRef;

  const database = readSeasonDb();
  const createTeamAward = (awardType: "champions" | "runner_up", seasonTeamRef: string) => ({
    _id: `award-${awardType}`,
    seasonRef: seasonId,
    awardType,
    title: awardType,
    description: null,
    recipients: [{
      _id: `recipient-${awardType}`,
      recipientType: "season_team" as const,
      seasonTeamRef,
      playerRef: null,
      displayNameSnapshot: "Finalist",
      profileImageSnapshot: null,
      teamNameSnapshot: "Finalist",
      teamLogoSnapshot: null,
    }],
    createdAt: "2026-11-20T13:00:00.000Z",
    updatedAt: "2026-11-20T13:00:00.000Z",
  });
  database.awards.push(
    createTeamAward("champions", match.homeSeasonTeamRef),
    createTeamAward("runner_up", match.awaySeasonTeamRef),
  );
  commitSeasonDb(database);

  await expectCode(
    () => seasonPreviewRepository.correctCompletedSeasonMatch(seasonId, match._id, {
      reason: "Try to change the champion after awards are assigned",
      goals: [correctionGoal(match, {
        scoringSeasonTeamRef: match.awaySeasonTeamRef,
        period: "first_half",
        minute: 9,
        addedMinutes: 0,
      })],
      penaltyShootout: null,
    }),
    "MATCH_CORRECTION_AWARD_CONFLICT",
  );
});

function seedTossEligibleMockFixture(stage: MockSeasonMatch["stage"] = "quarter_final") {
  const seeded = seedMockSeasonMatch({
    stage,
    status: "live",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    phase: "regular_full_time",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    goals: [],
    winnerSeasonTeamRef: null,
    tossDecision: null,
  });
  const db = readSeasonDb();
  const stored = db.matches.find(item => item._id === seeded.match._id);
  assert.ok(stored);
  stored.goals = [
    goal({ _id: "e00000000000000000000031", scoringSeasonTeamRef: stored.homeSeasonTeamRef, minute: 12 }),
    goal({ _id: "e00000000000000000000032", scoringSeasonTeamRef: stored.awaySeasonTeamRef, minute: 24 }),
  ];
  commitSeasonDb(db);
  return { ...seeded, match: stored };
}

test("mock season completion matches the real lifecycle and does not require a Final", async () => {
  resetMockSeasonRepositoryState();
  const db = readSeasonDb();
  const season = db.seasons.find((item) => item.status === "active")!;
  const teams = db.seasonTeams.filter((team) => team.seasonRef === season._id);
  assert.ok(teams.length >= 4);
  teams[0].status = "active";
  teams[1].status = "active";
  teams[2].status = "eliminated";
  teams[3].status = "withdrawn";
  if (teams[4]) teams[4].status = "registered";
  db.matches = db.matches.filter((match) => match.seasonRef !== season._id);
  db.auctionLots = db.auctionLots.filter((lot) => lot.seasonRef !== season._id || lot.auctionStatus !== "pending");
  const timestamp = "2026-12-01T12:00:00.000Z";
  const makeAward = (awardType: "champions" | "runner_up", team: (typeof teams)[number]) => ({
    _id: awardType === "champions" ? "mock-champions-award" : "mock-runner-award",
    seasonRef: season._id,
    awardType,
    title: awardType === "champions" ? "Champions" : "Runner-up",
    description: null,
    recipients: [{
      _id: awardType + "-recipient",
      recipientType: "season_team" as const,
      seasonTeamRef: team._id,
      playerRef: null,
      displayNameSnapshot: team.displayName,
      profileImageSnapshot: null,
      teamNameSnapshot: team.displayName,
      teamLogoSnapshot: team.logoSnapshot,
    }],
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  db.awards = db.awards.filter((award) => award.seasonRef !== season._id);
  db.awards.push(makeAward("champions", teams[0]), makeAward("runner_up", teams[1]));
  season.auctionLifecycleStatus = "completed";
  commitSeasonDb(db);

  const response = await seasonPreviewRepository.completeSeason(season._id);
  assert.equal(response.data.status, "completed");
  const after = readSeasonDb().seasonTeams.filter((team) => team.seasonRef === season._id);
  assert.equal(after.find((team) => team._id === teams[0]._id)?.status, "completed");
  assert.equal(after.find((team) => team._id === teams[1]._id)?.status, "completed");
  assert.equal(after.find((team) => team._id === teams[2]._id)?.status, "eliminated");
  assert.equal(after.find((team) => team._id === teams[3]._id)?.status, "withdrawn");
  assert.equal(after.find((team) => team._id === teams[0]._id)?.participationHistory?.at(-1)?.toStatus, "completed");
  const historyCount = after.find((team) => team._id === teams[0]._id)?.participationHistory?.length;
  await seasonPreviewRepository.completeSeason(season._id);
  assert.equal(readSeasonDb().seasonTeams.find((team) => team._id === teams[0]._id)?.participationHistory?.length, historyCount);
});

test("mock Toss decision completes an eligible knockout, preserves goals and eliminates the loser", async () => {
  const { seasonId, match } = seedTossEligibleMockFixture();
  const goalsBefore = structuredClone(match.goals);
  const response = await seasonPreviewRepository.decideSeasonMatchByToss(seasonId, match._id, {
    winnerSeasonTeamRef: match.homeSeasonTeamRef,
    reason: "Committee decided the tied knockout by Toss",
  });
  assert.equal(response.data.status, "completed");
  assert.equal(responseRefId(response.data.winnerSeasonTeamRef), match.homeSeasonTeamRef);
  assert.equal(response.data.tossDecision?.decision, "toss");
  assert.equal(responseRefId(response.data.tossDecision?.winnerSeasonTeamRef), match.homeSeasonTeamRef);
  assert.equal(response.data.tossDecision?.reason, "Committee decided the tied knockout by Toss");
  assert.equal(response.data.phase, "full_time");
  assert.equal(response.data.resolution, null, "a final Toss decision must not leave the earlier pending interruption resolution active");
  assert.deepEqual(response.data.goals.map(item => item._id), goalsBefore.map(item => item._id));
  assert.equal(response.data.auditHistory?.at(-1)?.action, "toss_decision");
  const db = readSeasonDb();
  const loser = db.seasonTeams.find(item => item._id === match.awaySeasonTeamRef);
  assert.equal(loser?.status, "eliminated");
  assert.equal(loser?.participationHistory?.at(-1)?.toStatus, "eliminated");
});

test("mock Toss rejects a non-null stopped-clock timestamp", async () => {
  const { seasonId, match } = seedTossEligibleMockFixture();
  match.clock.clockStartedAt = "2026-12-01T12:00:00.000Z";
  await expectCode(() => seasonPreviewRepository.decideSeasonMatchByToss(seasonId, match._id, {
    winnerSeasonTeamRef: match.homeSeasonTeamRef, reason: "Attempt while clock timestamp remains",
  }), "MATCH_TOSS_NOT_ELIGIBLE");
});

test("mock Toss rejects group matches and configured deciding methods that are not complete", async () => {
  const group = seedTossEligibleMockFixture("group");
  await expectCode(() => seasonPreviewRepository.decideSeasonMatchByToss(group.seasonId, group.match._id, {
    winnerSeasonTeamRef: group.match.homeSeasonTeamRef, reason: "Group Toss",
  }), "GROUP_TOSS_NOT_CONFIGURED");

  const extraTime = seedMockSeasonMatch({
    stage: "quarter_final",
    status: "live",
    phase: "regular_full_time",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  });
  await expectCode(() => seasonPreviewRepository.decideSeasonMatchByToss(extraTime.seasonId, extraTime.match._id, {
    winnerSeasonTeamRef: extraTime.match.homeSeasonTeamRef, reason: "Skip ET",
  }), "MATCH_TOSS_NOT_ELIGIBLE");
});

test("mock ordinary completed-match correction is blocked for a Toss-decided match", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "final",
    status: "completed",
    phase: "full_time",
    winnerSeasonTeamRef: "mock-team",
    tossDecision: { decision: "toss", winnerSeasonTeamRef: "mock-team", reason: "Saved Toss", decidedAt: "2026-12-01T12:00:00.000Z", decidedBy: "admin" },
  });
  await expectCode(() => seasonPreviewRepository.correctCompletedSeasonMatch(seasonId, match._id, {
    reason: "Try to change the result",
    goals: [],
    penaltyShootout: null,
  }), "MATCH_TOSS_CORRECTION_NOT_ALLOWED");
  const unchanged = readSeasonDb().matches.find(item => item._id === match._id)!;
  assert.equal(unchanged.tossDecision?.winnerSeasonTeamRef, "mock-team");
  assert.equal(unchanged.winnerSeasonTeamRef, "mock-team");
});

test("mock Toss requires a reason and rejects repeated decisions", async () => {
  const { seasonId, match } = await seedTossEligibleMockFixture();
  await expectCode(() => seasonPreviewRepository.decideSeasonMatchByToss(seasonId, match._id, {
    winnerSeasonTeamRef: match.homeSeasonTeamRef, reason: " ",
  }), "MATCH_AUDIT_REASON_REQUIRED");
  await seasonPreviewRepository.decideSeasonMatchByToss(seasonId, match._id, {
    winnerSeasonTeamRef: match.homeSeasonTeamRef, reason: "Recorded committee Toss",
  });
  await expectCode(() => seasonPreviewRepository.decideSeasonMatchByToss(seasonId, match._id, {
    winnerSeasonTeamRef: match.awaySeasonTeamRef, reason: "Try second decision",
  }), "MATCH_ALREADY_DECIDED_BY_TOSS");
});


test("mock Voided Match reopening restores the same fixture and preserves the Void decision and interruption history", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "group",
    status: "abandoned",
    phase: "second_half",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 600, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    resolutionHistory: [{ status: "abandoned", reason: "Unsafe weather conditions", decidedAt: "2026-11-20T12:30:00.000Z" }],
  });
  const fixtureDb = readSeasonDb();
  const participantIds = [match.homeSeasonTeamRef, match.awaySeasonTeamRef];
  fixtureDb.matches = fixtureDb.matches.filter(item => item.seasonRef !== seasonId || item.stage === "group"
    || ![item.homeSeasonTeamRef, item.awaySeasonTeamRef].some(id => participantIds.includes(id)));
  for (const team of fixtureDb.seasonTeams.filter(item => item.seasonRef === seasonId && participantIds.includes(item._id))) {
    team.status = "active";
    team.participationHistory = [];
  }
  commitSeasonDb(fixtureDb);
  const originalId = match._id;
  const originalClock = structuredClone(match.clock);
  const originalHistory = structuredClone(match.resolutionHistory);
  const beforeTeams = readSeasonDb().seasonTeams.filter(team => team.seasonRef === seasonId && [match.homeSeasonTeamRef, match.awaySeasonTeamRef].includes(team._id)).map(team => ({ _id: team._id, status: team.status }));
  const voided = await seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
    decision: "void", reason: "Committee confirmed the group fixture should be voided",
  });
  const previousDecision = voided.data.resolution!;
  const reopened = await seasonPreviewRepository.reopenVoidedMatch(seasonId, match._id, {
    reason: "The same fixture is required after the revised schedule",
  });
  assert.equal(reopened.data._id, originalId);
  assert.equal(reopened.data.status, "abandoned");
  assert.equal(reopened.data.phase, "second_half");
  assert.deepEqual(reopened.data.clock, originalClock);
  assert.equal(reopened.data.actualStartedAt, "2026-11-20T12:00:00.000Z");
  assert.equal(reopened.data.resolution?.decision, "pending");
  assert.equal(reopened.data.resolution?.reason, "Unsafe weather conditions");
  assert.deepEqual(reopened.data.resolutionHistory, originalHistory);
  const history = reopened.data.voidReopenHistory?.at(-1);
  assert.ok(history);
  assert.equal(history.previousDecision.reason, previousDecision.reason);
  assert.equal(history.previousDecision.decidedAt, previousDecision.decidedAt);
  assert.equal(history.previousDecision.decidedBy, previousDecision.decidedBy);
  assert.equal(history.reason, "The same fixture is required after the revised schedule");
  assert.equal(reopened.data.auditHistory?.at(-1)?.action, "void_reopened");
  assert.equal(readSeasonDb().matches.filter(item => item._id === originalId).length, 1);
  const afterTeams = readSeasonDb().seasonTeams.filter(team => team.seasonRef === seasonId && [match.homeSeasonTeamRef, match.awaySeasonTeamRef].includes(team._id)).map(team => ({ _id: team._id, status: team.status }));
  assert.deepEqual(afterTeams, beforeTeams);
  assert.equal(reopened.data.resolutionEligibility?.actions.find(item => item.decision === "void")?.eligible, false);
});

test("mock Voided Match reopening blocks dependent knockout fixtures and finalized group stage", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "group", status: "cancelled", actualStartedAt: null, phase: null,
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    resolutionHistory: [{ status: "cancelled", reason: "Venue unavailable", decidedAt: "2026-11-20T12:30:00.000Z" }],
  });
  await seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, { decision: "void", reason: "Void before the knockout schedule was finalized" });
  const db = readSeasonDb();
  const seasonMatch = db.matches.find(item => item._id === match._id)!;
  db.matches.push({ ...structuredClone(seasonMatch), _id: "dependent-knockout-fixture", stage: "quarter_final", matchNumber: seasonMatch.matchNumber + 1, homeSeasonTeamRef: seasonMatch.homeSeasonTeamRef, awaySeasonTeamRef: seasonMatch.awaySeasonTeamRef });
  commitSeasonDb(db);
  await expectCode(() => seasonPreviewRepository.reopenVoidedMatch(seasonId, match._id, { reason: "Attempt unsafe rollback" }), "VOID_REOPEN_AFFECTS_DOWNSTREAM_FIXTURES");

  const other = seedMockSeasonMatch({
    stage: "group", status: "cancelled", actualStartedAt: null, phase: null,
    resolution: { decision: "void", reason: "Existing Void", decidedAt: "2026-12-01T12:00:00.000Z", decidedBy: "admin", officialResult: null, scheduledAt: null },
    resolutionHistory: [{ status: "cancelled", reason: "Venue unavailable", decidedAt: "2026-11-20T12:30:00.000Z" }],
  });
  const finalizedDb = readSeasonDb();
  const season = finalizedDb.seasons.find(item => item._id === other.seasonId)!;
  season.isGroupStageCompleted = true;
  commitSeasonDb(finalizedDb);
  await expectCode(() => seasonPreviewRepository.reopenVoidedMatch(other.seasonId, other.match._id, { reason: "Attempt after qualification" }), "GROUP_STAGE_ALREADY_COMPLETED");
});

test("mock withdrawal restores a cancelled fixture to its pre-kickoff state", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "group",
    status: "cancelled",
    phase: null,
    actualStartedAt: null,
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    resolutionHistory: [{ status: "cancelled", reason: "Venue unavailable before kickoff", decidedAt: "2026-11-20T12:30:00.000Z" }],
  });
  const originalClock = structuredClone(match.clock);
  const declared = await seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
    decision: "official_result",
    homeAdjustment: 1,
    awayAdjustment: 0,
    reason: "Officials declared a home win",
  });
  const previousDecision = declared.data.resolution!;
  const withdrawn = await seasonPreviewRepository.reopenOfficialResult(seasonId, match._id, {
    reason: "Withdraw the decision after the fixture schedule changed",
  });

  assert.equal(withdrawn.data.status, "cancelled");
  assert.equal(withdrawn.data.phase, null);
  assert.equal(withdrawn.data.actualStartedAt, null);
  assert.deepEqual(withdrawn.data.clock, originalClock);
  assert.equal(withdrawn.data.resolution?.decision, "pending");
  assert.equal(withdrawn.data.resolution?.officialResult, null);
  assert.equal(withdrawn.data.resolution?.reason, "Venue unavailable before kickoff");
  const history = withdrawn.data.officialResultReopenHistory?.at(-1);
  assert.ok(history);
  assert.deepEqual(history.previousDecision.officialResult, previousDecision.officialResult);
  assert.equal(history.previousDecision.reason, previousDecision.reason);
  assert.equal(history.reason, "Withdraw the decision after the fixture schedule changed");
  assert.equal(withdrawn.data.resolutionEligibility?.actions.find(item => item.decision === "official_result")?.eligible, true);
});

test("mock withdrawal restores the interrupted match and preserves the previous Official Result history", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "group",
    status: "abandoned",
    phase: "second_half",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 600, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
    resolutionHistory: [{ status: "abandoned", reason: "Unsafe weather conditions", decidedAt: "2026-11-20T12:30:00.000Z" }],
  });
  match.goals = recordedGoals(match, 1, 1);
  match.cards = [card({ seasonTeamRef: match.homeSeasonTeamRef })];
  const originalGoalIds = match.goals.map(goal => goal._id);
  const originalCardIds = (match.cards ?? []).map(item => item._id);
  const originalClock = structuredClone(match.clock);
  const originalStartedAt = match.actualStartedAt;
  const settled = await seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
    decision: "official_result",
    homeAdjustment: 1,
    awayAdjustment: 0,
    reason: "Committee confirmed the official result",
  });
  const previous = settled.data.resolution!;
  const officialResult = previous.officialResult!;
  const reopened = await seasonPreviewRepository.reopenOfficialResult(seasonId, match._id, {
    reason: "The officials need to review the recorded match events",
  });
  assert.equal(reopened.data.status, "abandoned");
  assert.equal(reopened.data.phase, "second_half");
  assert.equal(reopened.data.actualStartedAt, originalStartedAt);
  assert.deepEqual(reopened.data.clock, originalClock);
  assert.deepEqual(reopened.data.goals.map(goal => goal._id), originalGoalIds);
  assert.deepEqual((reopened.data.cards ?? []).map(item => item._id), originalCardIds);
  assert.equal(reopened.data.resolution?.decision, "pending");
  const history = reopened.data.officialResultReopenHistory?.at(-1);
  assert.ok(history);
  assert.deepEqual(history.previousDecision.officialResult, officialResult);
  assert.equal(history.previousDecision.reason, previous.reason);
  assert.equal(history.previousDecision.decidedAt, previous.decidedAt);
  assert.equal(history.previousDecision.decidedBy, previous.decidedBy);
  assert.equal(history.reason, "The officials need to review the recorded match events");
  assert.equal(reopened.data.resolutionEligibility?.actions.find(item => item.decision === "official_result")?.eligible, true);
  assert.equal(reopened.data.resolutionEligibility?.actions.some(item => item.eligible), true);
});


test("mock replay archives a 3-2 attempt abandoned at match time 16:42 (1:42 into the second half) and enforces the 200-character reason limit", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "final",
    status: "abandoned",
    phase: "second_half",
    actualStartedAt: "2026-12-10T14:00:00.000Z",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 900,
        secondHalf: 102,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
    resolution: {
      decision: "pending",
      reason: "Awaiting committee decision",
      decidedAt: null,
      decidedBy: null,
      officialResult: null,
      scheduledAt: null,
    },
  });
  match.goals = recordedGoals(match, 3, 2);
  const reason = "R".repeat(200);
  const kickoffAt = match.kickoffAt;

  const replayed = await seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
    decision: "replay",
    kickoffAt,
    reason,
  });

  assert.equal(replayed.data.status, "scheduled");
  assert.equal(replayed.data.replayHistory?.[0]?.homeScore, 3);
  assert.equal(replayed.data.replayHistory?.[0]?.awayScore, 2);
  assert.equal(replayed.data.replayHistory?.[0]?.phase, "second_half");
  assert.equal(replayed.data.replayHistory?.[0]?.clock.periodElapsedSecondsByPeriod.secondHalf, 102);
  assert.equal(replayed.data.replayHistory?.[0]?.reason, reason);
  assert.equal(replayed.data.statusHistory.at(-1)?.reason, reason);
  assert.equal(replayed.data.resolution?.reason, reason);
  assert.equal(replayed.data.goals.length, 0);

  const tooLong = seedMockSeasonMatch({
    stage: "final",
    status: "abandoned",
    phase: "second_half",
    actualStartedAt: "2026-12-10T14:00:00.000Z",
    resolution: {
      decision: "pending",
      reason: "Awaiting committee decision",
      decidedAt: null,
      decidedBy: null,
      officialResult: null,
      scheduledAt: null,
    },
  });
  await expectCode(() => seasonPreviewRepository.resolveSeasonMatch(tooLong.seasonId, tooLong.match._id, {
    decision: "replay",
    kickoffAt,
    reason: "R".repeat(201),
  }), "MATCH_AUDIT_REASON_REQUIRED");
  assert.equal(readSeasonDb().matches.find(item => item._id === tooLong.match._id)?.status, "abandoned");
});


test("mock immediate continuation keeps the existing kickoff, venue, score, events and elapsed match time", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "final",
    groupRef: null,
    status: "abandoned",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 480, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  match.goals = recordedGoals(match, 2, 1);
  const originalKickoff = match.kickoffAt;
  const originalVenue = match.venueRef;
  const originalGoals = structuredClone(match.goals);
  const originalGoalTeamIds = originalGoals.map(goal => responseRefId(goal.scoringSeasonTeamRef));
  const originalElapsed = structuredClone(match.clock.periodElapsedSecondsByPeriod);

  const approved = await seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
    decision: "resume",
    reason: "Continue immediately",
  });
  assert.equal(approved.data.status, "abandoned");
  assert.equal(approved.data.kickoffAt, originalKickoff);
  assert.equal(responseRefId(approved.data.venueRef), originalVenue);
  assert.equal(approved.data.resolution?.scheduledAt, null);
  assert.deepEqual(approved.data.goals.map(goal => responseRefId(goal.scoringSeasonTeamRef)), originalGoalTeamIds);
  assert.deepEqual(approved.data.goals.map(goal => goal.goalType), originalGoals.map(goal => goal.goalType));
  assert.deepEqual(approved.data.clock.periodElapsedSecondsByPeriod, originalElapsed);
  assert.equal(approved.data.phase, "second_half");

  const resumed = await seasonPreviewRepository.resumeResolvedSeasonMatch(seasonId, match._id);
  assert.equal(resumed.data.status, "live");
  assert.equal(resumed.data.kickoffAt, originalKickoff);
  assert.equal(responseRefId(resumed.data.venueRef), originalVenue);
  assert.equal(resumed.data.clock.isRunning, true);
  assert.deepEqual(resumed.data.clock.periodElapsedSecondsByPeriod, originalElapsed);
  assert.deepEqual(resumed.data.goals.map(goal => responseRefId(goal.scoringSeasonTeamRef)), originalGoalTeamIds);
  assert.deepEqual(resumed.data.goals.map(goal => goal.goalType), originalGoals.map(goal => goal.goalType));
});

test("mock immediate replay archives the previous attempt and starts a fresh 0-0 attempt with the current venue", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "final",
    groupRef: null,
    status: "abandoned",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 480, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  match.goals = recordedGoals(match, 2, 1);
  const originalKickoff = match.kickoffAt;
  const originalVenue = match.venueRef;

  const replayed = await seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
    decision: "replay",
    reason: "Replay immediately",
  });
  assert.equal(replayed.data.status, "scheduled");
  assert.equal(replayed.data.kickoffAt, originalKickoff);
  assert.equal(responseRefId(replayed.data.venueRef), originalVenue);
  assert.equal(replayed.data.resolution?.scheduledAt, null);
  assert.equal(replayed.data.actualStartedAt, null);
  assert.equal(replayed.data.phase, null);
  assert.equal(replayed.data.clock.isRunning, false);
  assert.deepEqual(replayed.data.clock.periodElapsedSecondsByPeriod, {
    firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0,
  });
  assert.equal(replayed.data.goals.length, 0);
  assert.equal(replayed.data.replayHistory.length, 1);
  assert.equal(replayed.data.replayHistory[0]?.homeScore, 2);
  assert.equal(replayed.data.replayHistory[0]?.awayScore, 1);
  assert.equal(replayed.data.replayHistory[0]?.goals.length, 3);
});

test("mock reschedule rejects an omitted new kickoff date and time", async () => {
  const { seasonId, match } = seedMockSeasonMatch({
    stage: "group",
    status: "cancelled",
    actualStartedAt: null,
    phase: null,
    resolution: { decision: "pending", reason: "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null },
  });
  await expectCode(
    () => seasonPreviewRepository.resolveSeasonMatch(seasonId, match._id, {
      decision: "reschedule", reason: "New schedule required",
    } as unknown as import("@/types/seasonMatch.types").ResolveSeasonMatchWrite),
    "RESCHEDULE_KICKOFF_REQUIRED",
  );
});

test("mock Postpone and Abandon reject running clocks and non-playing match phases", async () => {
  const running = seedMockSeasonMatch({
    status: "live",
    phase: "second_half",
    clock: { isRunning: true, clockStartedAt: "2026-11-20T12:20:00.000Z", periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 300, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  });
  await expectCode(
    () => seasonPreviewRepository.changeSeasonMatchStatus(running.seasonId, running.match._id, { action: "postpone", reason: "Rain interruption" }),
    "MATCH_CLOCK_MUST_BE_STOPPED",
  );
  await expectCode(
    () => seasonPreviewRepository.changeSeasonMatchStatus(running.seasonId, running.match._id, { action: "abandon", reason: "Rain interruption" }),
    "MATCH_CLOCK_MUST_BE_STOPPED",
  );

  const halfTime = seedMockSeasonMatch({
    status: "live",
    stage: "final",
    phase: "half_time",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    auditHistory: [],
  });
  const abandonedAtHalfTime = await seasonPreviewRepository.changeSeasonMatchStatus(
    halfTime.seasonId, halfTime.match._id, { action: "abandon", reason: "Ground became unsafe" },
  );
  assert.equal(abandonedAtHalfTime.data.status, "abandoned");
  assert.equal(abandonedAtHalfTime.data.phase, "half_time");

  const regularFullTime = seedMockSeasonMatch({
    status: "live",
    stage: "final",
    phase: "regular_full_time",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    auditHistory: [],
  });
  const abandonedAtRegularFullTime = await seasonPreviewRepository.changeSeasonMatchStatus(
    regularFullTime.seasonId, regularFullTime.match._id, { action: "abandon", reason: "Floodlights failed" },
  );
  assert.equal(abandonedAtRegularFullTime.data.status, "abandoned");
  assert.equal(abandonedAtRegularFullTime.data.phase, "regular_full_time");

  const extraTimeHalfTime = seedMockSeasonMatch({
    status: "live",
    stage: "final",
    phase: "extra_time_half_time",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 300, extraTimeSecondHalf: 0 } },
    auditHistory: [],
  });
  const abandonedAtExtraTimeBreak = await seasonPreviewRepository.changeSeasonMatchStatus(
    extraTimeHalfTime.seasonId, extraTimeHalfTime.match._id, { action: "abandon", reason: "Heavy rain" },
  );
  assert.equal(abandonedAtExtraTimeBreak.data.status, "abandoned");
  assert.equal(abandonedAtExtraTimeBreak.data.phase, "extra_time_half_time");
});

test("mock scheduled fixtures and genuinely paused in-play matches retain their allowed interruption workflows", async () => {
  const scheduled = seedMockSeasonMatch({
    status: "scheduled", actualStartedAt: null, phase: null,
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  });
  const postponed = await seasonPreviewRepository.changeSeasonMatchStatus(scheduled.seasonId, scheduled.match._id, {
    action: "postpone", reason: "Venue unavailable",
  });
  assert.equal(postponed.data.status, "postponed");

  const paused = seedMockSeasonMatch({
    status: "live",
    phase: "second_half",
    actualStartedAt: "2026-11-20T12:00:00.000Z",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 480, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    auditHistory: [{
      action: "pause_clock", actor: "admin", timestamp: "2026-11-20T12:30:00.000Z",
      previousValue: {} as never, newValue: {} as never, reason: "Player injury",
    }],
  });
  const abandoned = await seasonPreviewRepository.changeSeasonMatchStatus(paused.seasonId, paused.match._id, {
    action: "abandon", reason: "Medical interruption",
  });
  assert.equal(abandoned.data.status, "abandoned");
  assert.equal(abandoned.data.phase, "second_half");
  assert.equal(abandoned.data.clock.isRunning, false);
});


test("mock Venue images can be created, replaced and removed with a clean missing-image fallback", async () => {
  const firstImage = {
    url: "data:image/png;base64,Zmlyc3Q=",
    publicId: "venue-photo-first",
  };
  const secondImage = {
    url: "data:image/png;base64,c2Vjb25k",
    publicId: "venue-photo-second",
  };

  const created = await seasonPreviewRepository.createVenue({
    name: "Preview Photo Ground",
    image: firstImage,
  });
  assert.deepEqual(created.data.image, firstImage);

  const replaced = await seasonPreviewRepository.updateVenue(created.data._id, {
    image: secondImage,
  });
  assert.deepEqual(replaced.data.image, secondImage);

  const removed = await seasonPreviewRepository.updateVenue(created.data._id, {
    image: null,
  });
  assert.equal(removed.data.image, null);

  const venues = await seasonPreviewRepository.getVenues("all");
  assert.equal(venues.data.find(venue => venue._id === created.data._id)?.image ?? null, null);
});


test("mock individual shootout kick APIs keep backend parity for add, edit, delete, scores and audit", async () => {
  const seeded = seedMockSeasonMatch({
    stage: "final",
    groupRef: null,
    status: "live",
    phase: "penalty_shootout",
    actualStartedAt: "2026-12-15T08:00:00.000Z",
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  const database = readSeasonDb();
  const homeLot = database.auctionLots.find((lot) =>
    lot.seasonRef === seeded.seasonId &&
    lot.seasonTeamRef === seeded.match.homeSeasonTeamRef &&
    lot.auctionStatus === "sold" &&
    database.players.some((player) => player._id === lot.playerRef && player.status === "active")
  );
  const awayLot = database.auctionLots.find((lot) =>
    lot.seasonRef === seeded.seasonId &&
    lot.seasonTeamRef === seeded.match.awaySeasonTeamRef &&
    lot.auctionStatus === "sold" &&
    database.players.some((player) => player._id === lot.playerRef && player.status === "active")
  );
  assert.ok(homeLot?.seasonTeamRef);
  assert.ok(awayLot?.seasonTeamRef);

  const first = await seasonPreviewRepository.addSeasonMatchShootoutKick(seeded.seasonId, seeded.match._id, {
    seasonTeamRef: homeLot.seasonTeamRef,
    playerRef: homeLot.playerRef,
    result: "scored",
  });
  const second = await seasonPreviewRepository.addSeasonMatchShootoutKick(seeded.seasonId, seeded.match._id, {
    seasonTeamRef: awayLot.seasonTeamRef,
    playerRef: awayLot.playerRef,
    result: "missed",
  });
  const third = await seasonPreviewRepository.addSeasonMatchShootoutKick(seeded.seasonId, seeded.match._id, {
    seasonTeamRef: homeLot.seasonTeamRef,
    playerRef: homeLot.playerRef,
    result: "saved",
  });

  assert.deepEqual(third.data.penaltyShootout?.kicks.map((kick) => kick.result), ["scored", "missed", "saved"]);
  assert.deepEqual(third.data.penaltyShootout?.kicks.map((kick) => kick.sequence), [1, 2, 3]);
  assert.equal(new Set(third.data.penaltyShootout?.kicks.map((kick) => kick._id)).size, 3);
  assert.equal(third.data.penaltyShootout?.homeTeamScore, 1);
  assert.equal(third.data.penaltyShootout?.awayTeamScore, 0);
  assert.equal(third.data.goals.length, 0);

  const secondKickId = second.data.penaltyShootout!.kicks[1]!._id;
  const updated = await seasonPreviewRepository.updateSeasonMatchShootoutKick(seeded.seasonId, seeded.match._id, secondKickId, {
    result: "scored",
    reason: "Referee confirmed the kick crossed the line",
  });
  assert.equal(updated.data.penaltyShootout?.homeTeamScore, 1);
  assert.equal(updated.data.penaltyShootout?.awayTeamScore, 1);
  assert.equal(updated.data.penaltyShootout?.kicks[1]?._id, secondKickId);
  assert.equal(updated.data.penaltyShootout?.kicks[1]?.sequence, 2);

  const deleted = await seasonPreviewRepository.deleteSeasonMatchShootoutKick(
    seeded.seasonId,
    seeded.match._id,
    first.data.penaltyShootout!.kicks[0]!._id,
    "Kick was entered for the wrong attempt",
  );
  assert.equal(deleted.data.penaltyShootout?.homeTeamScore, 0);
  assert.equal(deleted.data.penaltyShootout?.awayTeamScore, 1);
  assert.deepEqual(deleted.data.penaltyShootout?.kicks.map((kick) => kick.sequence), [1, 2]);
  assert.equal(deleted.data.goals.length, 0);
  assert.deepEqual(
    deleted.data.eventAuditHistory?.filter((entry) => entry.eventType === "shootout_kick").map((entry) => entry.operation),
    ["created", "created", "created", "updated", "updated", "updated", "deleted"],
  );
  const updateAudit = deleted.data.eventAuditHistory?.find((entry) => entry.operation === "updated" && entry.eventType === "shootout_kick");
  assert.equal(updateAudit?.reason, "Referee confirmed the kick crossed the line");
  if (updateAudit?.previousValue?.eventType === "shootout_kick" && updateAudit.newValue?.eventType === "shootout_kick") {
    assert.equal(updateAudit.previousValue.result, "missed");
    assert.equal(updateAudit.newValue.result, "scored");
  } else {
    assert.fail("Expected previous and new shootout kick audit values");
  }
});

test("mock Penalty Shootout completion requires three attempts per team and allows a tied result", async () => {
  const seeded = seedMockSeasonMatch({
    stage: "final",
    groupRef: null,
    status: "live",
    phase: "penalty_shootout",
    actualStartedAt: "2026-12-15T08:00:00.000Z",
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  const db = readSeasonDb();
  const match = db.matches.find((item) => item._id === seeded.match._id)!;
  const homeLot = db.auctionLots.find((lot) =>
    lot.seasonRef === seeded.seasonId && lot.seasonTeamRef === match.homeSeasonTeamRef
      && lot.auctionStatus === "sold" && db.players.some((player) => player._id === lot.playerRef && player.status === "active")
  );
  const awayLot = db.auctionLots.find((lot) =>
    lot.seasonRef === seeded.seasonId && lot.seasonTeamRef === match.awaySeasonTeamRef
      && lot.auctionStatus === "sold" && db.players.some((player) => player._id === lot.playerRef && player.status === "active")
  );
  assert.ok(homeLot?.seasonTeamRef && awayLot?.seasonTeamRef);
  const createdAt = "2026-12-15T08:00:00.000Z";
  const makeKick = (sequence: number, seasonTeamRef: string, playerRef: string) => ({
    _id: "e" + String(sequence).padStart(23, "0"),
    sequence,
    seasonTeamRef,
    playerRef,
    result: "missed" as const,
    createdAt,
    updatedAt: createdAt,
  });
  match.penaltyShootout = {
    status: "pending",
    homeTeamScore: 0,
    awayTeamScore: 0,
    kicks: [
      makeKick(1, homeLot.seasonTeamRef, homeLot.playerRef),
      makeKick(2, awayLot.seasonTeamRef, awayLot.playerRef),
      makeKick(3, homeLot.seasonTeamRef, homeLot.playerRef),
      makeKick(4, awayLot.seasonTeamRef, awayLot.playerRef),
    ],
  };
  commitSeasonDb(db);

  await expectCode(
    () => seasonPreviewRepository.transitionSeasonMatchPhase(seeded.seasonId, seeded.match._id, "complete_penalty_shootout"),
    "SHOOTOUT_MINIMUM_KICKS_NOT_MET",
  );

  const refreshed = readSeasonDb();
  const refreshedMatch = refreshed.matches.find((item) => item._id === seeded.match._id)!;
  refreshedMatch.penaltyShootout!.kicks.push(
    makeKick(5, homeLot.seasonTeamRef, homeLot.playerRef),
    makeKick(6, awayLot.seasonTeamRef, awayLot.playerRef),
  );
  commitSeasonDb(refreshed);

  const completed = await seasonPreviewRepository.transitionSeasonMatchPhase(
    seeded.seasonId,
    seeded.match._id,
    "complete_penalty_shootout",
  );
  assert.equal(completed.data.phase, "penalty_shootout_completed");
  assert.equal(completed.data.penaltyShootout?.status, "completed");
  assert.equal(completed.data.penaltyShootout?.homeTeamScore, 0);
  assert.equal(completed.data.penaltyShootout?.awayTeamScore, 0);
});

test("mock shootout reordering moves the selected team's kicks to matching odd/even positions", async () => {
  const seeded = seedMockSeasonMatch({
    stage: "final",
    groupRef: null,
    status: "live",
    phase: "penalty_shootout",
    actualStartedAt: "2026-12-15T08:00:00.000Z",
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  const db = readSeasonDb();
  const match = db.matches.find((item) => item._id === seeded.match._id)!;
  const homeLot = db.auctionLots.find((lot) =>
    lot.seasonRef === seeded.seasonId &&
    lot.seasonTeamRef === match.homeSeasonTeamRef &&
    lot.auctionStatus === "sold" &&
    db.players.some((player) => player._id === lot.playerRef && player.status === "active")
  );
  const awayLot = db.auctionLots.find((lot) =>
    lot.seasonRef === seeded.seasonId &&
    lot.seasonTeamRef === match.awaySeasonTeamRef &&
    lot.auctionStatus === "sold" &&
    db.players.some((player) => player._id === lot.playerRef && player.status === "active")
  );
  assert.ok(homeLot?.seasonTeamRef && awayLot?.seasonTeamRef);
  const kickIds = [
    "d00000000000000000000001",
    "d00000000000000000000002",
    "d00000000000000000000003",
    "d00000000000000000000004",
    "d00000000000000000000005",
  ];
  const createdAt = "2026-12-15T08:00:00.000Z";
  match.penaltyShootout = {
    status: "pending",
    homeTeamScore: 2,
    awayTeamScore: 1,
    kicks: [
      { _id: kickIds[0]!, sequence: 1, seasonTeamRef: awayLot.seasonTeamRef, playerRef: awayLot.playerRef, result: "scored", createdAt, updatedAt: createdAt },
      { _id: kickIds[1]!, sequence: 2, seasonTeamRef: homeLot.seasonTeamRef, playerRef: homeLot.playerRef, result: "missed", createdAt, updatedAt: createdAt },
      { _id: kickIds[2]!, sequence: 3, seasonTeamRef: awayLot.seasonTeamRef, playerRef: awayLot.playerRef, result: "scored", createdAt, updatedAt: createdAt },
      { _id: kickIds[3]!, sequence: 4, seasonTeamRef: homeLot.seasonTeamRef, playerRef: homeLot.playerRef, result: "missed", createdAt, updatedAt: createdAt },
      { _id: kickIds[4]!, sequence: 5, seasonTeamRef: homeLot.seasonTeamRef, playerRef: homeLot.playerRef, result: "missed", createdAt, updatedAt: createdAt },
    ],
  };
  commitSeasonDb(db);

  const response = await seasonPreviewRepository.updateSeasonMatchShootoutKick(
    seeded.seasonId,
    seeded.match._id,
    kickIds[1]!,
    { sequence: 1, reason: "Correct the recorded kick order" },
  );
  assert.deepEqual(response.data.penaltyShootout?.kicks.map((kick) => kick._id), [
    kickIds[1], kickIds[0], kickIds[3], kickIds[2], kickIds[4],
  ]);
  assert.deepEqual(response.data.penaltyShootout?.kicks.map((kick) => kick.sequence), [1, 2, 3, 4, 5]);
  assert.deepEqual(response.data.penaltyShootout?.kicks.map((kick) => kick.seasonTeamRef), [
    homeLot.seasonTeamRef, awayLot.seasonTeamRef, homeLot.seasonTeamRef, awayLot.seasonTeamRef, homeLot.seasonTeamRef,
  ]);
  const audit = response.data.eventAuditHistory ?? [];
  assert.equal(audit.filter((entry) =>
    entry.eventType === "shootout_kick" &&
    entry.operation === "updated" &&
    entry.reason === "Correct the recorded kick order"
  ).length, 4);

  const reassigned = await seasonPreviewRepository.updateSeasonMatchShootoutKick(
    seeded.seasonId,
    seeded.match._id,
    kickIds[4]!,
    {
      seasonTeamRef: awayLot.seasonTeamRef,
      playerRef: awayLot.playerRef,
      reason: "Correct the recorded kicking team",
    },
  );
  assert.deepEqual(reassigned.data.penaltyShootout?.kicks.map((kick) => kick._id), [
    kickIds[0], kickIds[1], kickIds[2], kickIds[3], kickIds[4],
  ]);
  assert.deepEqual(reassigned.data.penaltyShootout?.kicks.map((kick) => kick.seasonTeamRef), [
    awayLot.seasonTeamRef, homeLot.seasonTeamRef, awayLot.seasonTeamRef, homeLot.seasonTeamRef, awayLot.seasonTeamRef,
  ]);
  assert.equal(reassigned.data.penaltyShootout?.kicks[4]?.sequence, 5);
  assert.equal(reassigned.data.eventAuditHistory?.filter((entry) =>
    entry.operation === "updated" && entry.reason === "Correct the recorded kicking team"
  ).length, 5);
});

test("mock API reopens completed shootouts with preserved audit snapshots and allows kick correction", async () => {
  const seeded = seedMockSeasonMatch({
    stage: "final", groupRef: null, status: "live", phase: "penalty_shootout",
    actualStartedAt: "2026-12-15T08:00:00.000Z",
    tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: true } },
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  });
  const db = readSeasonDb();
  const match = db.matches.find((item) => item._id === seeded.match._id)!;
  const homeLot = db.auctionLots.find((lot) => lot.seasonRef === seeded.seasonId && lot.seasonTeamRef === match.homeSeasonTeamRef && lot.auctionStatus === "sold");
  const awayLot = db.auctionLots.find((lot) => lot.seasonRef === seeded.seasonId && lot.seasonTeamRef === match.awaySeasonTeamRef && lot.auctionStatus === "sold");
  assert.ok(homeLot?.seasonTeamRef && awayLot?.seasonTeamRef);
  match.status = "completed";
  match.phase = "full_time";
  match.winnerSeasonTeamRef = match.homeSeasonTeamRef;
  const eliminatedTeam = db.seasonTeams.find((team) => team._id === match.awaySeasonTeamRef)!;
  eliminatedTeam.status = "eliminated";
  eliminatedTeam.participationHistory ??= [];
  eliminatedTeam.participationHistory.push({
    fromStatus: "active",
    toStatus: "eliminated",
    reason: `Knockout result: eliminated after Match ${match.matchNumber} (${match.stage}).`,
    changedAt: "2026-12-15T08:30:00.000Z",
  });
  match.penaltyShootout = {
    status: "completed", homeTeamScore: 1, awayTeamScore: 0,
    kicks: [
      { _id: "eeeeeeeeeeeeeeeeeeeeeeee", sequence: 1, seasonTeamRef: homeLot.seasonTeamRef, playerRef: homeLot.playerRef, result: "scored", createdAt: "2026-12-15T08:20:00.000Z", updatedAt: "2026-12-15T08:20:00.000Z" },
      { _id: "ffffffffffffffffffffffff", sequence: 2, seasonTeamRef: awayLot.seasonTeamRef, playerRef: awayLot.playerRef, result: "missed", createdAt: "2026-12-15T08:21:00.000Z", updatedAt: "2026-12-15T08:21:00.000Z" },
    ],
  };
  commitSeasonDb(db);
  await expectCode(() => seasonPreviewRepository.reopenSeasonMatchShootout(seeded.seasonId, match._id, " "), "MATCH_EVENT_AUDIT_REASON_INVALID");
  const reopened = await seasonPreviewRepository.reopenSeasonMatchShootout(seeded.seasonId, match._id, "Incorrect completed penalty result");
  assert.equal(reopened.data.status, "live");
  assert.equal(reopened.data.phase, "penalty_shootout");
  assert.equal(reopened.data.penaltyShootout?.status, "pending");
  assert.equal(reopened.data.penaltyShootout?.homeTeamScore, 1);
  assert.equal(reopened.data.winnerSeasonTeamRef, null);
  const restoredTeam = readSeasonDb().seasonTeams.find((team) => team._id === eliminatedTeam._id);
  assert.equal(restoredTeam?.status, "active");
  assert.equal(restoredTeam?.participationHistory?.at(-1)?.toStatus, "active");
  const audit = reopened.data.auditHistory?.at(-1);
  assert.equal(audit?.action, "shootout_reopened");
  assert.equal(audit?.previousValue.penaltyShootout?.status, "completed");
  assert.equal(audit?.newValue.penaltyShootout?.status, "pending");
  const corrected = await seasonPreviewRepository.updateSeasonMatchShootoutKick(seeded.seasonId, match._id, "eeeeeeeeeeeeeeeeeeeeeeee", {
    result: "missed", reason: "Referee confirmed a miss",
  });
  assert.equal(corrected.data.penaltyShootout?.homeTeamScore, 0);
});


test("mock workflow reopens a completed match before reopening its preserved penalty shootout in Live mode", async () => {
  const seeded = seedMockSeasonMatch({
    stage: "final",
    groupRef: null,
    status: "completed",
    phase: "full_time",
    actualStartedAt: "2026-12-15T08:00:00.000Z",
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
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
  const db = readSeasonDb();
  const match = db.matches.find((item) => item._id === seeded.match._id)!;
  const homeLot = db.auctionLots.find((lot) =>
    lot.seasonRef === seeded.seasonId && lot.seasonTeamRef === match.homeSeasonTeamRef && lot.auctionStatus === "sold"
  );
  const awayLot = db.auctionLots.find((lot) =>
    lot.seasonRef === seeded.seasonId && lot.seasonTeamRef === match.awaySeasonTeamRef && lot.auctionStatus === "sold"
  );
  assert.ok(homeLot?.seasonTeamRef && awayLot?.seasonTeamRef);

  match.winnerSeasonTeamRef = match.homeSeasonTeamRef;
  match.penaltyShootout = {
    status: "completed",
    homeTeamScore: 1,
    awayTeamScore: 0,
    kicks: [
      {
        _id: "eeeeeeeeeeeeeeeeeeeeeeee",
        sequence: 1,
        seasonTeamRef: homeLot.seasonTeamRef,
        playerRef: homeLot.playerRef,
        result: "scored",
        createdAt: "2026-12-15T08:20:00.000Z",
        updatedAt: "2026-12-15T08:20:00.000Z",
      },
      {
        _id: "ffffffffffffffffffffffff",
        sequence: 2,
        seasonTeamRef: awayLot.seasonTeamRef,
        playerRef: awayLot.playerRef,
        result: "missed",
        createdAt: "2026-12-15T08:21:00.000Z",
        updatedAt: "2026-12-15T08:21:00.000Z",
      },
    ],
  };
  const eliminatedTeam = db.seasonTeams.find((team) => team._id === match.awaySeasonTeamRef)!;
  eliminatedTeam.status = "eliminated";
  eliminatedTeam.participationHistory ??= [];
  eliminatedTeam.participationHistory.push({
    fromStatus: "active",
    toStatus: "eliminated",
    reason: `Knockout result: eliminated after Match ${match.matchNumber} (${match.stage}).`,
    changedAt: "2026-12-15T08:30:00.000Z",
  });

  const previousValue = {
    status: "live" as const,
    phase: "penalty_shootout_completed" as const,
    actualStartedAt: match.actualStartedAt,
    kickoffAt: match.kickoffAt,
    clock: structuredClone(match.clock),
    tieBreakingRules: structuredClone(match.tieBreakingRules),
    winnerSeasonTeamRef: null,
    penaltyShootout: structuredClone(match.penaltyShootout),
    score: { homeScore: 0, awayScore: 0 },
    officialResult: null,
    resolution: null,
    tossDecision: null,
  };
  const completionAudit: MatchAuditHistoryEntry = {
    action: "status_change",
    actor: readDb().user._id,
    timestamp: "2026-12-15T08:35:00.000Z",
    previousValue,
    newValue: {
      ...structuredClone(previousValue),
      status: "completed",
      phase: "full_time",
      winnerSeasonTeamRef: match.homeSeasonTeamRef,
    },
    reason: "Completed after the deciding penalty shootout.",
  };
  // Simulate the nested timestamp refresh from the former completion write path.
  // Kick identity, order, team, player and result still match the audit snapshot.
  match.penaltyShootout.kicks[0]!.updatedAt = "2026-12-15T08:40:00.000Z";
  match.auditHistory = [completionAudit];
  commitSeasonDb(db);

  const reopenedMatch = await seasonPreviewRepository.reopenCompletedSeasonMatch(
    seeded.seasonId,
    match._id,
    { reason: "The official record requires correction" },
  );
  assert.equal(reopenedMatch.data.status, "live");
  assert.equal(reopenedMatch.data.phase, "penalty_shootout_completed");
  assert.equal(reopenedMatch.data.penaltyShootout?.status, "completed");
  assert.equal(reopenedMatch.data.penaltyShootout?.kicks.length, 2);
  assert.equal(reopenedMatch.data.winnerSeasonTeamRef, null);
  assert.equal(
    readSeasonDb().seasonTeams.find((team) => team._id === eliminatedTeam._id)?.status,
    "active",
  );

  const reopenedShootout = await seasonPreviewRepository.reopenSeasonMatchShootout(
    seeded.seasonId,
    match._id,
    "The recorded kick outcome needs correction",
  );
  assert.equal(reopenedShootout.data.status, "live");
  assert.equal(reopenedShootout.data.phase, "penalty_shootout");
  assert.equal(reopenedShootout.data.penaltyShootout?.status, "pending");
  assert.deepEqual(
    reopenedShootout.data.penaltyShootout?.kicks.map((kick) => kick._id),
    ["eeeeeeeeeeeeeeeeeeeeeeee", "ffffffffffffffffffffffff"],
  );
  assert.equal(reopenedShootout.data.statusHistory?.length, 1);
  assert.equal(reopenedShootout.data.statusHistory?.[0]?.fromStatus, "completed");
  assert.equal(reopenedShootout.data.statusHistory?.[0]?.toStatus, "live");
  assert.equal(reopenedShootout.data.auditHistory?.at(-1)?.action, "shootout_reopened");
});

test("mock individual shootout kick APIs reject invalid teams, wrong-team players, unknown IDs and completed shootouts", async () => {
  const seeded = seedMockSeasonMatch({
    stage: "final",
    groupRef: null,
    status: "live",
    phase: "penalty_shootout",
    actualStartedAt: "2026-12-15T08:00:00.000Z",
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  const database = readSeasonDb();
  const homeLot = database.auctionLots.find((lot) => lot.seasonRef === seeded.seasonId && lot.seasonTeamRef === seeded.match.homeSeasonTeamRef && lot.auctionStatus === "sold");
  assert.ok(homeLot?.seasonTeamRef);
  await expectCode(
    () => seasonPreviewRepository.addSeasonMatchShootoutKick(seeded.seasonId, seeded.match._id, {
      seasonTeamRef: "ffffffffffffffffffffffff",
      playerRef: homeLot.playerRef,
      result: "scored",
    }),
    "INVALID_SHOOTOUT_TEAM",
  );
  await expectCode(
    () => seasonPreviewRepository.addSeasonMatchShootoutKick(seeded.seasonId, seeded.match._id, {
      seasonTeamRef: seeded.match.awaySeasonTeamRef,
      playerRef: homeLot.playerRef,
      result: "scored",
    }),
    "INVALID_SHOOTOUT_PLAYER",
  );
  await expectCode(
    () => seasonPreviewRepository.updateSeasonMatchShootoutKick(seeded.seasonId, seeded.match._id, "ffffffffffffffffffffffff", {
      result: "saved",
      reason: "Correcting a wrong entry",
    }),
    "SHOOTOUT_KICK_NOT_FOUND",
  );

  const stored = readSeasonDb();
  const match = stored.matches.find((item) => item._id === seeded.match._id)!;
  match.penaltyShootout = {
    status: "completed",
    homeTeamScore: 1,
    awayTeamScore: 0,
    kicks: [{
      _id: "eeeeeeeeeeeeeeeeeeeeeeee",
      sequence: 1,
      seasonTeamRef: homeLot.seasonTeamRef,
      playerRef: homeLot.playerRef,
      result: "scored",
      createdAt: "2026-12-15T08:00:00.000Z",
      updatedAt: "2026-12-15T08:00:00.000Z",
    }],
  };
  commitSeasonDb(stored);
  await expectCode(
    () => seasonPreviewRepository.addSeasonMatchShootoutKick(seeded.seasonId, seeded.match._id, {
      seasonTeamRef: homeLot.seasonTeamRef,
      playerRef: homeLot.playerRef,
      result: "scored",
    }),
    "SHOOTOUT_ALREADY_COMPLETED",
  );
});


test("mock standings keep group Fair Play separate from all-stage discipline rankings", async () => {
  const group = seedMockSeasonMatch({ stage: "group", status: "abandoned", cards: [] });
  const homeId = group.match.homeSeasonTeamRef;
  const awayId = group.match.awaySeasonTeamRef;
  const groupDb = readSeasonDb();
  const persistedGroup = groupDb.matches.find((match) => match._id === group.match._id);
  assert.ok(persistedGroup);
  persistedGroup.cards = [
    card({ _id: "c10000000000000000000001", seasonTeamRef: homeId, cardType: "yellow_card" }),
    card({ _id: "c10000000000000000000002", seasonTeamRef: awayId, cardType: "second_yellow" }),
  ];
  commitSeasonDb(groupDb);

  const knockout = seedMockSeasonMatch({
    stage: "semi_final",
    status: "cancelled",
    cards: [card({ _id: "c10000000000000000000003", seasonTeamRef: homeId, cardType: "red_card" })],
  });
  const db = readSeasonDb();
  db.matches = db.matches.filter((match) =>
    match.seasonRef !== group.seasonId ||
    match._id === group.match._id ||
    match._id === knockout.match._id
  );
  commitSeasonDb(db);

  const response = await seasonPreviewRepository.getSeasonStandings(group.seasonId);
  const groupRows = response.data.groups.flatMap((item) => item.rows);
  const homeStanding = groupRows.find((row) => row.team._id === homeId);
  const awayStanding = groupRows.find((row) => row.team._id === awayId);
  assert.equal(homeStanding?.fairPlayScore, 1);
  assert.equal(awayStanding?.fairPlayScore, 2);

  const disciplineRows = response.data.disciplineRankings.groups.flatMap((item) => item.rows);
  const homeDiscipline = disciplineRows.find((row) => row.team._id === homeId);
  const awayDiscipline = disciplineRows.find((row) => row.team._id === awayId);
  assert.equal(homeDiscipline?.seasonDisciplineScore, 4);
  assert.equal(homeDiscipline?.directRedCards, 1);
  assert.equal(awayDiscipline?.seasonDisciplineScore, 2);
  assert.equal(response.data.disciplineRankings.summary.totalRecordedCards, 3);
  assert.equal(disciplineRows.length, readSeasonDb().seasonTeams.filter((team) =>
    team.seasonRef === group.seasonId && team.status !== "withdrawn"
  ).length);
  assert.equal(response.data.season.groupStageEnabled, true);
});


function prepareDisciplineAwardSeason() {
  const db = readSeasonDb();
  const season = db.seasons.find((item) => item.status === "active");
  assert.ok(season, "an active season is required");
  const teams = db.seasonTeams.filter(
    (team) => team.seasonRef === season._id && team.status !== "withdrawn",
  );
  assert.ok(teams.length > 1, "multiple participating teams are required");
  for (const match of db.matches.filter((item) => item.seasonRef === season._id)) {
    match.status = "cancelled";
    match.cards = [];
    match.resolutionHistory = [{
      status: "cancelled",
      reason: "Closed for discipline award testing",
      decidedAt: "2026-11-27T12:00:00.000Z",
    }];
  }
  for (const lot of db.auctionLots.filter((item) => item.seasonRef === season._id)) {
    if (lot.auctionStatus === "pending") lot.auctionStatus = "unsold";
  }
  commitSeasonDb(db);
  return { seasonId: season._id, teamIds: teams.map((team) => team._id) };
}

test("Best Discipline Team accepts every team tied at zero, including eliminated teams", async () => {
  const { seasonId, teamIds } = prepareDisciplineAwardSeason();
  const db = readSeasonDb();
  const eliminated = db.seasonTeams.find((team) => team._id === teamIds[0]);
  assert.ok(eliminated);
  eliminated.status = "eliminated";
  commitSeasonDb(db);

  const response = await seasonPreviewRepository.createSeasonAward(seasonId, {
    awardType: "best_discipline_team",
    recipients: teamIds.map((seasonTeamId) => ({ seasonTeamId })),
  });

  assert.equal(response.data.awardType, "best_discipline_team");
  assert.equal(response.data.recipients.length, teamIds.length);
  assert.equal(response.data.isOutdated, false);
  assert.ok(response.data.recipients.some((recipient) => recipient.seasonTeamRef === eliminated._id));
});

test("Best Discipline Team rejects an arbitrary team when another team has the lowest score", async () => {
  const { seasonId, teamIds } = prepareDisciplineAwardSeason();
  const db = readSeasonDb();
  const fixture = db.matches.find((match) => match.seasonRef === seasonId);
  assert.ok(fixture);
  fixture.cards = [card({ _id: "c10000000000000000000011", seasonTeamRef: teamIds[0], cardType: "yellow_card" })];
  commitSeasonDb(db);

  await expectCode(
    () => seasonPreviewRepository.createSeasonAward(seasonId, {
      awardType: "best_discipline_team",
      recipients: [{ seasonTeamId: teamIds[0] }],
    }),
    "INVALID_DISCIPLINE_AWARD_WINNERS",
  );
});

test("Best Discipline Team detects card-correction staleness and accepts reassignment", async () => {
  const { seasonId, teamIds } = prepareDisciplineAwardSeason();
  const created = await seasonPreviewRepository.createSeasonAward(seasonId, {
    awardType: "best_discipline_team",
    recipients: teamIds.map((seasonTeamId) => ({ seasonTeamId })),
  });
  const db = readSeasonDb();
  const fixture = db.matches.find((match) => match.seasonRef === seasonId);
  assert.ok(fixture);
  fixture.cards = [card({ _id: "c10000000000000000000012", seasonTeamRef: teamIds[0], cardType: "red_card" })];
  commitSeasonDb(db);

  const listed = await seasonPreviewRepository.getSeasonAwards(seasonId);
  const saved = listed.data.find((award) => award._id === created.data._id);
  assert.equal(saved?.isOutdated, true);
  await expectCode(
    () => seasonPreviewRepository.updateSeasonAward(seasonId, created.data._id, {}),
    "DISCIPLINE_AWARD_OUTDATED",
  );

  const currentLeaders = teamIds.slice(1);
  const updated = await seasonPreviewRepository.updateSeasonAward(seasonId, created.data._id, {
    recipients: currentLeaders.map((seasonTeamId) => ({ seasonTeamId })),
  });
  assert.equal(updated.data.isOutdated, false);
  assert.deepEqual(
    updated.data.recipients.map((recipient) => recipient.seasonTeamRef).sort(),
    [...currentLeaders].sort(),
  );
});

test("mock group finalization uses Fair Play to qualify Vibe Teams ahead of Ooty Boys", async () => {
  const db = readSeasonDb();
  const season = db.seasons.find((item) => item.status === "active");
  assert.ok(season, "an active season is required");
  const group = db.groups.find((item) => item.seasonRef === season._id);
  assert.ok(group, "a group is required");
  const participants = db.seasonTeams
    .filter((item) => item.seasonRef === season._id)
    .slice(0, 6);
  assert.equal(participants.length, 6, "the active mock season must have six participants");

  const names = [
    "Cherukunnu Guys",
    "Al Mattu Boys",
    "Anjooran FC",
    "Vibe Teams",
    "Ooty Boys",
    "Era 90s",
  ];
  participants.forEach((team, index) => {
    team.displayName = names[index]!;
    team.groupRef = group._id;
    team.status = "active";
  });
  for (const extra of db.seasonTeams.filter((item) => item.seasonRef === season._id).slice(6)) {
    extra.status = "withdrawn";
  }
  season.knockoutQualifiersPerGroup = 4;
  season.standingsTieBreakers = ["points", "goalDifference", "goalsScored", "fairPlayScore", "teamNameAsc"];

  const groupFixtures = db.matches
    .filter((item) => item.seasonRef === season._id && item.stage === "group")
    .sort((a, b) => a.matchNumber - b.matchNumber);
  assert.ok(groupFixtures.length >= 4, "four group fixtures are required for this regression");
  const [champion, alMattu, anjooran, vibe, ooty, era] = participants;
  assert.ok(champion && alMattu && anjooran && vibe && ooty && era);

  const configureFixture = (
    fixture: MockSeasonMatch,
    homeSeasonTeamRef: string,
    awaySeasonTeamRef: string,
    status: "completed" | "cancelled",
    goals: MockSeasonMatch["goals"],
    cards: NonNullable<MockSeasonMatch["cards"]>,
    resolution: MockSeasonMatch["resolution"] = null,
  ) => {
    Object.assign(fixture, {
      stage: "group",
      groupRef: group._id,
      homeSeasonTeamRef,
      awaySeasonTeamRef,
      status,
      phase: status === "completed" ? "full_time" : null,
      actualStartedAt: status === "completed" ? fixture.kickoffAt : null,
      goals,
      cards,
      resolution,
      winnerSeasonTeamRef: goals.length ? homeSeasonTeamRef : null,
    });
  };

  const [championFixture, alMattuFixture, vibeFixture, voidFixture] = groupFixtures;
  configureFixture(
    championFixture!,
    champion._id,
    era._id,
    "completed",
    [goal({ _id: "e10000000000000000000001", scoringSeasonTeamRef: champion._id })],
    [],
  );
  configureFixture(alMattuFixture!, alMattu._id, anjooran._id, "completed", [], []);
  configureFixture(vibeFixture!, vibe._id, ooty._id, "completed", [], []);
  configureFixture(
    voidFixture!,
    ooty._id,
    era._id,
    "cancelled",
    [],
    [card({ _id: "c10000000000000000000004", seasonTeamRef: ooty._id, cardType: "yellow_card" })],
    {
      decision: "void",
      reason: "Void fixture retained for the qualification regression",
      decidedAt: "2026-11-27T12:00:00.000Z",
      decidedBy: readDb().user._id,
      officialResult: null,
      scheduledAt: null,
    },
  );

  const retainedGroupFixtureIds = new Set(groupFixtures.slice(0, 4).map((item) => item._id));
  db.matches = db.matches.filter((item) =>
    item.seasonRef !== season._id ||
    item.stage !== "group" ||
    retainedGroupFixtureIds.has(item._id)
  );
  commitSeasonDb(db);

  await seasonPreviewRepository.finalizeGroupStage(season._id);

  const finalized = readSeasonDb().seasonTeams.filter((item) => item.seasonRef === season._id);
  const statusByName = new Map(finalized.map((item) => [item.displayName, item.status]));
  assert.equal(statusByName.get("Cherukunnu Guys"), "active");
  assert.equal(statusByName.get("Al Mattu Boys"), "active");
  assert.equal(statusByName.get("Anjooran FC"), "active");
  assert.equal(statusByName.get("Vibe Teams"), "active");
  assert.equal(statusByName.get("Ooty Boys"), "eliminated");
  assert.equal(statusByName.get("Era 90s"), "eliminated");
});
