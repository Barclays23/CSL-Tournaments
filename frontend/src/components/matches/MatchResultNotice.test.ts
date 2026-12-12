import assert from "node:assert/strict";
import test from "node:test";
import { getMatchResultNoticeData } from "./MatchResultNotice.js";
import type { SeasonMatch } from "@/types/seasonMatch.types";

const homeTeam = { _id: "team-a", displayName: "Home Team", logoSnapshot: null, team: null };
const awayTeam = { _id: "team-b", displayName: "Away Team", logoSnapshot: null, team: null };
const start = "2026-12-01T12:00:00.000Z";

function match(overrides: Record<string, unknown> = {}) {
  return {
    _id: "match-1",
    status: "completed",
    stage: "group",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    kickoffAt: start,
    actualStartedAt: start,
    phase: "full_time",
    clock: {
      isRunning: false, clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    auditHistory: [],
    resolution: null,
    resolutionHistory: [],
    goals: [],
    tossDecision: null,
    homeSeasonTeamRef: homeTeam,
    awaySeasonTeamRef: awayTeam,
    ...overrides,
  } as unknown as SeasonMatch;
}

function decision(decisionName: string, reason = "Committee decision", scheduledAt: string | null = null) {
  return { decision: decisionName, reason, scheduledAt, decidedAt: start, decidedBy: "admin-1", officialResult: null };
}

test("official home win, away win and draw notices include named teams and declared scores", () => {
  const homeWin = getMatchResultNoticeData(match({
    resolution: { ...decision("official_result"), officialResult: { homeScore: 2, awayScore: 1 } },
  }));
  assert.equal(homeWin?.message, "Home Team was declared the winner (2–1).");
  assert.equal(homeWin?.reason, "Committee decision");

  const awayWin = getMatchResultNoticeData(match({
    resolution: { ...decision("official_result"), officialResult: { homeScore: 0, awayScore: 3 } },
  }));
  assert.equal(awayWin?.message, "Away Team was declared the winner (0–3).");

  const draw = getMatchResultNoticeData(match({
    resolution: { ...decision("official_result"), officialResult: { homeScore: 1, awayScore: 1 } },
  }));
  assert.equal(draw?.message, "The match was declared a draw (1–1).");
  assert.equal(draw?.winner, undefined);
});

test("toss notice identifies the awarded team and keeps the administrator reason separate", () => {
  const notice = getMatchResultNoticeData(match({
    status: "completed",
    tossDecision: { decision: "toss", winnerSeasonTeamRef: "team-b", reason: "The shootout remained tied", decidedAt: start, decidedBy: "admin-1" },
  }));
  assert.equal(notice?.title, "Decided by Toss");
  assert.equal(notice?.message, "Away Team was awarded the match by Toss.");
  assert.equal(notice?.winner, "Away Team");
  assert.equal(notice?.reason, "The shootout remained tied");
});

test("void notice explains that the fixture does not count towards standings or points", () => {
  const notice = getMatchResultNoticeData(match({
    status: "abandoned",
    resolution: decision("void", "Committee voided the fixture"),
  }));
  assert.equal(notice?.kind, "void");
  assert.match(notice?.message ?? "", /does not count towards standings or points/);
  assert.equal(notice?.reason, "Committee voided the fixture");
});

test("rescheduled fixtures show the saved schedule and tolerate missing optional schedule data", () => {
  const scheduled = getMatchResultNoticeData(match({
    status: "scheduled",
    resolution: decision("reschedule", "Venue unavailable", "2026-12-05T15:30:00.000Z"),
  }));
  assert.equal(scheduled?.title, "Match Rescheduled");
  assert.match(scheduled?.message ?? "", /rescheduled for/);

  const withoutSchedule = getMatchResultNoticeData(match({
    status: "scheduled",
    kickoffAt: "",
    resolution: decision("reschedule", "Venue unavailable", null),
  }));
  assert.match(withoutSchedule?.message ?? "", /new kickoff time has not been recorded/);
});

test("approved abandoned-match continuation supports immediate and scheduled continuation", () => {
  const immediate = getMatchResultNoticeData(match({
    status: "abandoned",
    resolution: decision("resume", "Weather has cleared", null),
  }));
  assert.equal(immediate?.title, "Continuation Approved");
  assert.match(immediate?.message ?? "", /resume immediately/);
  assert.equal(immediate?.reason, "Weather has cleared");

  const planned = getMatchResultNoticeData(match({
    status: "abandoned",
    resolution: decision("resume", "Referee requested a delay", "2026-12-06T12:00:00.000Z"),
  }));
  assert.match(planned?.message ?? "", /on /);
});

test("resumed live match shows current saved score and does not reuse stale abandoned text", () => {
  const notice = getMatchResultNoticeData(match({
    status: "live",
    phase: "second_half",
    resolution: decision("resume", "Continuation started"),
    goals: [
      { scoringSeasonTeamRef: "team-a" },
      { scoringSeasonTeamRef: "team-b" },
    ],
    resolutionHistory: [{ status: "abandoned", reason: "Old weather interruption" }],
  }));
  assert.equal(notice?.title, "Match Resumed");
  assert.match(notice?.message ?? "", /Home Team 1–1 Away Team/);
  assert.equal(notice?.reason, "Continuation started");
});

test("replay notices describe the archived attempt and fresh 0-0 start with or without a date", () => {
  const now = getMatchResultNoticeData(match({
    status: "scheduled",
    resolution: decision("replay", "Replay ordered", null),
  }));
  assert.equal(now?.title, "Replay Ready");
  assert.match(now?.message ?? "", /ready to start at 0–0/);

  const future = getMatchResultNoticeData(match({
    status: "scheduled",
    resolution: decision("replay", "Replay ordered", "2026-12-07T12:00:00.000Z"),
  }));
  assert.match(future?.message ?? "", /replay is scheduled for/);

  const started = getMatchResultNoticeData(match({
    status: "live",
    resolution: decision("replay", "Replay started"),
  }));
  assert.equal(started?.title, "Replay Started");
  assert.match(started?.message ?? "", /fresh 0–0 score/);
});

test("a genuine in-play paused match displays the current match time", () => {
  const notice = getMatchResultNoticeData(match({
    status: "live",
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 420, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    auditHistory: [{
      action: "pause_clock", actor: "admin", timestamp: start,
      previousValue: {}, newValue: {}, reason: "Player injury",
    }],
  }));
  assert.equal(notice?.title, "Match Paused");
  assert.match(notice?.message ?? "", /at 22:00/);
  assert.equal(notice?.reason, "Player injury");
});

test("pause notices are suppressed during half-time, full-time, Extra Time breaks and shootouts", () => {
  for (const phase of ["half_time", "regular_full_time", "extra_time_half_time", "extra_time_completed", "penalty_shootout", "penalty_shootout_completed"] as const) {
    const notice = getMatchResultNoticeData(match({
      status: "live",
      phase,
      auditHistory: [{ action: "pause_clock", actor: "admin", timestamp: start, previousValue: {}, newValue: {}, reason: "Delay" }],
    }));
    assert.equal(notice, null, phase);
  }
});

test("pause notice clears after resume and completed matches never show interruption messages", () => {
  const resumed = getMatchResultNoticeData(match({
    status: "live",
    phase: "second_half",
    auditHistory: [
      { action: "pause_clock", actor: "admin", timestamp: start, previousValue: {}, newValue: {}, reason: "Injury" },
      { action: "resume_clock", actor: "admin", timestamp: "2026-12-01T12:06:00.000Z", previousValue: {}, newValue: {}, reason: null },
    ],
  }));
  assert.equal(resumed, null);
  assert.equal(getMatchResultNoticeData(match({ status: "completed", resolution: null })), null);
});

test("withdrawn Official Result and reopened Void decisions do not leave stale notices", () => {
  const withdrawn = getMatchResultNoticeData(match({
    status: "abandoned",
    resolution: { ...decision("pending", "Original interruption") },
  }));
  assert.equal(withdrawn?.kind, "interruption");
  assert.equal(withdrawn?.title, "Match Abandoned");
  assert.doesNotMatch(withdrawn?.message ?? "", /official result/i);

  const reopened = getMatchResultNoticeData(match({
    status: "cancelled",
    resolution: decision("pending", "Original cancellation"),
  }));
  assert.equal(reopened?.kind, "interruption");
  assert.doesNotMatch(reopened?.message ?? "", /voided/i);
  assert.equal(getMatchResultNoticeData(match({
    status: "abandoned",
    resolution: decision("resume", "Continuation approved"),
  }))?.title, "Continuation Approved");
});


test("paused notices require a fully stopped clock, not merely a non-running flag", () => {
  const notice = getMatchResultNoticeData(match({
    status: "live",
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: "2026-12-01T12:30:00.000Z",
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 420, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    auditHistory: [{
      action: "pause_clock", actor: "admin", timestamp: start,
      previousValue: {}, newValue: {}, reason: "Injury",
    }],
  }));
  assert.equal(notice, null);
});
