import assert from "node:assert/strict";
import test from "node:test";
import { getMatchResultNoticeData } from "./MatchResultNotice.js";
import type { SeasonMatch } from "@/types/seasonMatch.types";

function match(overrides: Record<string, unknown> = {}) {
  return {
    _id: "match-1",
    status: "completed",
    resolution: null,
    resolutionHistory: [],
    goals: [],
    tossDecision: null,
    homeSeasonTeamRef: { _id: "team-a", displayName: "Home Team", logoSnapshot: null, team: null },
    awaySeasonTeamRef: { _id: "team-b", displayName: "Away Team", logoSnapshot: null, team: null },
    ...overrides,
  } as unknown as SeasonMatch;
}

test("cancelled and abandoned unresolved matches display their interruption reason", () => {
  assert.deepEqual(getMatchResultNoticeData(match({
    status: "cancelled",
    resolution: { decision: "pending", reason: "Venue became unavailable" },
  })), { title: "Match Cancelled", reason: "Venue became unavailable", kind: "interruption" });

  assert.deepEqual(getMatchResultNoticeData(match({
    status: "abandoned",
    resolution: null,
    resolutionHistory: [{ status: "abandoned", reason: "Unsafe weather", decidedAt: "2026-12-01T12:00:00.000Z" }],
  })), { title: "Match Abandoned", reason: "Unsafe weather", kind: "interruption" });
});

test("official result reason takes priority over the original interruption reason", () => {
  assert.deepEqual(getMatchResultNoticeData(match({
    status: "completed",
    resolution: { decision: "official_result", reason: "Committee verified the score", officialResult: { homeScore: 2, awayScore: 1 } },
    resolutionHistory: [{ status: "abandoned", reason: "Heavy rain" }],
  })), { title: "Official Result Declared", reason: "Committee verified the score", kind: "official" });
});

test("active Official Result notice is labelled as declared and retains its decision reason", () => {
  assert.deepEqual(getMatchResultNoticeData(match({
    status: "completed",
    resolution: {
      decision: "official_result",
      reason: "Committee confirmed the declared score",
      officialResult: { originalHomeScore: 1, originalAwayScore: 1, homeAdjustment: 1, awayAdjustment: 0, homeScore: 2, awayScore: 1 },
    },
  })), {
    title: "Official Result Declared",
    reason: "Committee confirmed the declared score",
    kind: "official",
  });
});

test("Official Result notice does not duplicate timeline score details", () => {
  const notice = getMatchResultNoticeData(match({
    status: "completed",
    resolution: {
      decision: "official_result",
      reason: "The committee declared a goalless draw",
      officialResult: { originalHomeScore: 0, originalAwayScore: 0, homeAdjustment: 0, awayAdjustment: 0, homeScore: 0, awayScore: 0 },
    },
  }));
  assert.equal(notice?.title, "Official Result Declared");
  assert.equal(notice?.reason, "The committee declared a goalless draw");
});

test("Official Result notice keeps the declared-result reason for an away win", () => {
  const notice = getMatchResultNoticeData(match({
    status: "completed",
    resolution: { decision: "official_result", reason: "Away team declared winner", officialResult: { homeScore: 0, awayScore: 1 } },
  }));
  assert.equal(notice?.reason, "Away team declared winner");
});

test("withdrawing an Official Result removes the active declaration from the result notice", () => {
  const notice = getMatchResultNoticeData(match({
    status: "abandoned",
    resolution: { decision: "pending", reason: "Unsafe weather conditions" },
  }));
  assert.equal(notice?.kind, "interruption");
  assert.equal(notice?.title, "Match Abandoned");
});

test("Toss reason takes priority over any earlier interruption or official result notice", () => {
  assert.deepEqual(getMatchResultNoticeData(match({
    status: "completed",
    resolution: { decision: "official_result", reason: "Old official ruling" },
    tossDecision: { decision: "toss", winnerSeasonTeamRef: "team-a", reason: "Toss decided the winner", decidedAt: "2026-12-01T12:00:00.000Z", decidedBy: "admin-1" },
  })), { title: "Decided by Toss", reason: "Toss decided the winner", kind: "toss", winner: "Home Team" });
});

test("a final Void decision displays its own reason instead of an unresolved interruption", () => {
  assert.deepEqual(getMatchResultNoticeData(match({
    status: "cancelled",
    resolution: { decision: "void", reason: "Committee confirmed the fixture is not required" },
    resolutionHistory: [{ status: "cancelled", reason: "Venue became unavailable", decidedAt: "2026-12-01T12:00:00.000Z" }],
  })), { title: "Match Voided", reason: "Committee confirmed the fixture is not required", kind: "void" });
});

test("approved continuation, replay and normal completed matches do not show stale reasons", () => {
  assert.equal(getMatchResultNoticeData(match({ status: "abandoned", resolution: { decision: "resume", reason: "Old weather interruption" } })), null);
  assert.equal(getMatchResultNoticeData(match({ status: "scheduled", resolution: { decision: "replay", reason: "Old interruption" } })), null);
  assert.equal(getMatchResultNoticeData(match({ status: "completed", resolution: null })), null);
});

test("ordinary live clock pause reasons are not result notices", () => {
  assert.equal(getMatchResultNoticeData(match({ status: "live", clock: { pauseReason: "weather" } })), null);
});
