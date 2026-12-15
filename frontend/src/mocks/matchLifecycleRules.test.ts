import assert from "node:assert/strict";
import test from "node:test";
import {
  MATCH_STATUS_TRANSITIONS,
  assertMockGoalManagementAllowed,
  assertMockShootoutCanBeCompleted,
  assertMockStatusTransition,
  calculateMockCompletedWinner,
} from "./matchLifecycleRules.ts";

const failure = (status: number, message: string, errorCode?: string, details?: Record<string, string>): never => {
  throw Object.assign(new Error(message), { status, errorCode, details });
};
const isMockError = (error: unknown, status: number, errorCode: string): boolean =>
  error instanceof Error && "status" in error && error.status === status
  && "errorCode" in error && error.errorCode === errorCode;
const home = "home-team";
const away = "away-team";
const completedShootout = {
  status: "completed" as const,
  homeTeamScore: 4,
  awayTeamScore: 3,
  kicks: [
    ...Array.from({ length: 4 }, (_, index) => ({
      _id: String(index + 1).padStart(24, "0"),
      sequence: index + 1,
      seasonTeamRef: home,
      playerRef: "home-player",
      result: "scored" as const,
      createdAt: "2026-12-15T08:00:00.000Z",
      updatedAt: "2026-12-15T08:00:00.000Z",
    })),
    ...Array.from({ length: 3 }, (_, index) => ({
      _id: String(index + 5).padStart(24, "0"),
      sequence: index + 5,
      seasonTeamRef: away,
      playerRef: "away-player",
      result: "scored" as const,
      createdAt: "2026-12-15T08:00:00.000Z",
      updatedAt: "2026-12-15T08:00:00.000Z",
    })),
  ],
};
const normalGoal = (scoringSeasonTeamRef: string, scorer = "player", playerSeasonTeamRef = scoringSeasonTeamRef) => ({
  scoringSeasonTeamRef, scorerPlayerRef: scorer, playerSeasonTeamRef, goalType: "normal" as const,
});
const season = (overrides = {}) => ({
  matchRules:{groupStageDrawAllowed:true,defaultMatchDurationMinutes:30,extraTime:{isAllowedByDefault:false,defaultDurationMinutes:10},penaltyShootout:{isAllowedByDefault:true}},
  pointsRules: { win: 3, draw: 1, loss: 0 },
  ...overrides,
});

test("mock lifecycle transition matrix matches production transitions", () => {
  assert.deepEqual(MATCH_STATUS_TRANSITIONS, {
    scheduled: ["live", "postponed", "cancelled"],
    live: ["completed", "scheduled", "postponed", "abandoned"],
    postponed: ["scheduled", "cancelled"],
    completed: [],
    cancelled: [],
    abandoned: [],
  });
  for (const [current, allowed] of Object.entries(MATCH_STATUS_TRANSITIONS)) {
    assertMockStatusTransition(current as keyof typeof MATCH_STATUS_TRANSITIONS, current as keyof typeof MATCH_STATUS_TRANSITIONS, failure);
    for (const next of Object.keys(MATCH_STATUS_TRANSITIONS) as Array<keyof typeof MATCH_STATUS_TRANSITIONS>) {
      if (next === current || allowed.includes(next)) {
        assert.doesNotThrow(() => assertMockStatusTransition(current as keyof typeof MATCH_STATUS_TRANSITIONS, next, failure));
      } else {
        assert.throws(() => assertMockStatusTransition(current as keyof typeof MATCH_STATUS_TRANSITIONS, next, failure), (error: unknown) => isMockError(error, 409, "INVALID_MATCH_STATUS_TRANSITION"));
      }
    }
  }
});

test("goal management is permitted only while Live for all six statuses", () => {
  for (const status of Object.keys(MATCH_STATUS_TRANSITIONS) as Array<keyof typeof MATCH_STATUS_TRANSITIONS>) {
    if (status === "live") assert.doesNotThrow(() => assertMockGoalManagementAllowed(status, failure));
    else assert.throws(() => assertMockGoalManagementAllowed(status, failure), (error: unknown) => isMockError(error, 409, "MATCH_GOAL_MANAGEMENT_NOT_ALLOWED"));
  }
});

test("a tied Group Stage fixture completes as a draw regardless of legacy draw toggles", () => {
  const base={status:"completed" as const,stage:"group",homeSeasonTeamRef:home,awaySeasonTeamRef:away,goals:[],penaltyShootout:null,tieBreakingRules:{extraTime:{isAllowed:false,durationMinutes:10},penaltyShootout:{isAllowed:false}}};
  assert.equal(calculateMockCompletedWinner(base, season(), failure), null);
  assert.equal(calculateMockCompletedWinner(base, season({matchRules:{...season().matchRules,groupStageDrawAllowed:false}}), failure), null);
  assert.throws(() => calculateMockCompletedWinner(base, season({ pointsRules: null }), failure),
    (error: unknown) => isMockError(error, 409, "SEASON_POINTS_RULES_UNAVAILABLE"));
  assert.throws(() => calculateMockCompletedWinner({ ...base, penaltyShootout: { status: "completed", homeTeamScore: 2, awayTeamScore: 1, kicks: [] } }, season(), failure),
    (error: unknown) => isMockError(error, 422, "GROUP_TIE_BREAKING_RULES"));
});

test("completed group result calculates winner from goal events only", () => {
  const match = { status: "completed" as const, stage: "group", homeSeasonTeamRef: home, awaySeasonTeamRef: away, goals: [normalGoal(home)], penaltyShootout: null };
  assert.equal(calculateMockCompletedWinner(match, season(), failure), home);
});

test("mock Official Result validates its adjustment breakdown against unchanged on-field goals", () => {
  const match = {
    status: "completed" as const, stage: "group", homeSeasonTeamRef: home, awaySeasonTeamRef: away,
    goals: [normalGoal(home), normalGoal(away)], penaltyShootout: null,
    resolution: { decision: "official_result", officialResult: { originalHomeScore: 1, originalAwayScore: 1, homeAdjustment: 1, awayAdjustment: 0, homeScore: 2, awayScore: 1 } },
  };
  assert.equal(calculateMockCompletedWinner(match, season(), failure), home);
});

test("mock completed result uses the recorded Toss winner and rejects mismatched winner fields", () => {
  const match = {
    status: "completed" as const, stage: "final", homeSeasonTeamRef: home, awaySeasonTeamRef: away,
    goals: [normalGoal(home), normalGoal(away)], penaltyShootout: null, winnerSeasonTeamRef: home,
    tossDecision: { winnerSeasonTeamRef: home },
  };
  assert.equal(calculateMockCompletedWinner(match, season(), failure), home);
  assert.throws(() => calculateMockCompletedWinner({ ...match, winnerSeasonTeamRef: away }, season(), failure),
    (error: unknown) => isMockError(error, 409, "MATCH_TOSS_WINNER_CONFLICT"));
});

test("knockout tied result requires a valid completed shootout and derives its winner", () => {
  const match={status:"completed" as const,stage:"final",homeSeasonTeamRef:home,awaySeasonTeamRef:away,goals:[],tieBreakingRules:{extraTime:{isAllowed:false,durationMinutes:10},penaltyShootout:{isAllowed:true}},penaltyShootout:completedShootout};
  assert.equal(calculateMockCompletedWinner(match, season(), failure), home);
  assert.throws(() => calculateMockCompletedWinner({ ...match, penaltyShootout: null }, season(), failure),
    (error: unknown) => isMockError(error, 422, "SHOOTOUT_REQUIRED"));
  const tiedKicks = [
    ...completedShootout.kicks.filter((kick) => kick.seasonTeamRef === home).slice(0, 3),
    ...completedShootout.kicks.filter((kick) => kick.seasonTeamRef === away).slice(0, 3),
  ].map((kick, index) => ({ ...kick, sequence: index + 1 }));
  const tiedShootout = { ...match.penaltyShootout, homeTeamScore: 3, awayTeamScore: 3, kicks: tiedKicks };
  assert.equal(calculateMockCompletedWinner({
    ...match,
    penaltyShootout: tiedShootout,
  }, season(), failure), null);
  assert.equal(calculateMockCompletedWinner({
    ...match,
    penaltyShootout: tiedShootout,
    tossDecision: { winnerSeasonTeamRef: home },
    winnerSeasonTeamRef: home,
  }, season(), failure), home);
});

test("mock shootout completion requires at least three kicks by each team and accepts a tied score", () => {
  const insufficient = {
    ...completedShootout,
    homeTeamScore: 0,
    awayTeamScore: 0,
    kicks: [
      ...completedShootout.kicks.filter((kick) => kick.seasonTeamRef === home).slice(0, 2).map((kick) => ({ ...kick, result: "missed" as const })),
      ...completedShootout.kicks.filter((kick) => kick.seasonTeamRef === away).slice(0, 3).map((kick) => ({ ...kick, result: "saved" as const })),
    ].map((kick, index) => ({ ...kick, sequence: index + 1 })),
  };
  assert.throws(() => assertMockShootoutCanBeCompleted({
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
  }, insufficient, failure), (error: unknown) => isMockError(error, 422, "SHOOTOUT_MINIMUM_KICKS_NOT_MET"));

  const tied = {
    ...completedShootout,
    status: "completed" as const,
    homeTeamScore: 0,
    awayTeamScore: 0,
    kicks: [
      ...completedShootout.kicks.filter((kick) => kick.seasonTeamRef === home).slice(0, 3),
      ...completedShootout.kicks.filter((kick) => kick.seasonTeamRef === away).slice(0, 3),
    ].map((kick, index) => ({ ...kick, sequence: index + 1, result: "missed" as const })),
  };
  assert.doesNotThrow(() => assertMockShootoutCanBeCompleted({
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
  }, tied, failure));

  const tiedUnequalAttempts = {
    ...completedShootout,
    status: "completed" as const,
    homeTeamScore: 0,
    awayTeamScore: 0,
    kicks: completedShootout.kicks.map((kick) => ({ ...kick, result: "missed" as const })),
  };
  assert.throws(() => assertMockShootoutCanBeCompleted({
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
  }, tiedUnequalAttempts, failure),
  (error: unknown) => isMockError(error, 422, "SHOOTOUT_TIED_KICK_COUNTS_MISMATCH"));

  assert.doesNotThrow(() => assertMockShootoutCanBeCompleted({
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
  }, completedShootout, failure));
});

test("knockout result rejects an unnecessary shootout when normal-time score has a winner", () => {
  const match = { status: "completed" as const, stage: "final", homeSeasonTeamRef: home, awaySeasonTeamRef: away, goals: [normalGoal(home)], penaltyShootout: completedShootout };
  assert.throws(() => calculateMockCompletedWinner(match, season(), failure),
    (error: unknown) => isMockError(error, 422, "UNNECESSARY_SHOOTOUT"));
});

test("invalid normal and own goal event records fail with backend-compatible errors", () => {
  const base = { status: "completed" as const, stage: "group", homeSeasonTeamRef: home, awaySeasonTeamRef: away, penaltyShootout: null };
  assert.throws(() => calculateMockCompletedWinner({ ...base, goals: [normalGoal(home, null as unknown as string)] }, season(), failure),
    (error: unknown) => isMockError(error, 422, "MATCH_SCORE_INVALID"));
  assert.throws(() => calculateMockCompletedWinner({ ...base, goals: [{ scoringSeasonTeamRef: home, scorerPlayerRef: "player", playerSeasonTeamRef: home, goalType: "own_goal" as const }] }, season(), failure),
    (error: unknown) => isMockError(error, 422, "MATCH_SCORE_INVALID"));
});
