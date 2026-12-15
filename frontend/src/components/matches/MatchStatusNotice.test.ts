import assert from "node:assert/strict";
import test from "node:test";
import { getMatchStatusNoticeData } from "./MatchStatusNotice.js";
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

test("knockout scoreboard guidance identifies Extra Time and its configured duration", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "live",
    stage: "semi_final",
    phase: "regular_full_time",
    goals: [{ scoringSeasonTeamRef: "team-a" }, { scoringSeasonTeamRef: "team-b" }],
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
  }));
  assert.equal(notice?.title, "Extra Time");
  assert.equal(notice?.message, "The final score remains level at the end of Regular Full Time. The match will proceed to 10 minutes of Added Extra Time.");
});

test("knockout scoreboard guidance identifies a shootout when Extra Time is disabled", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "live",
    stage: "semi_final",
    phase: "regular_full_time",
    goals: [{ scoringSeasonTeamRef: "team-a" }, { scoringSeasonTeamRef: "team-b" }],
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
  }));
  assert.equal(notice?.title, "Penalty Shoot-out");
  assert.equal(notice?.message, "The final score remains level after Regular Full Time. The winner will be decided by a Penalty Shoot-out.");
});

test("after Extra Time, scoreboard guidance advances to the enabled shootout", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "live",
    stage: "semi_final",
    phase: "extra_time_completed",
    goals: [{ scoringSeasonTeamRef: "team-a" }, { scoringSeasonTeamRef: "team-b" }],
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
  }));
  assert.equal(notice?.title, "Penalty Shoot-out");
  assert.equal(notice?.message, "The final score remains level after Extra Time. The winner will be decided by a Penalty Shoot-out.");
});

test("after every enabled phase, scoreboard guidance points spectators to Toss when it is eligible", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "live",
    stage: "final",
    phase: "penalty_shootout_completed",
    goals: [{ scoringSeasonTeamRef: "team-a" }, { scoringSeasonTeamRef: "team-b" }],
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    penaltyShootout: { status: "completed", homeTeamScore: 4, awayTeamScore: 4, kicks: [] },
    resolutionEligibility: { actions: [], toss: { eligible: true, reason: null } },
  }));
  assert.equal(notice?.title, "Toss");
  assert.equal(notice?.message, "The final score remains level after Penalty Shoot-out. The winner will be decided by a toss.");
});

test("first-leg scoreboard guidance points spectators to the second leg", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "completed",
    stage: "semi_final",
    phase: "full_time",
    tieRef: "tie-1",
    legNumber: 1,
    goals: [{ scoringSeasonTeamRef: "team-a" }],
    aggregateScore: { homeScore: 1, awayScore: 0 },
  }));
  assert.equal(notice?.title, "Second Leg");
  assert.equal(notice?.message, "The Semi-Final will be played over two legs. Aggregate score: 1–0. The second leg will follow.");
});

test("two-legged knockout next-step notices use aggregate score and the stage name", () => {
  const extraTime = getMatchStatusNoticeData(match({
    status: "live",
    stage: "semi_final",
    phase: "regular_full_time",
    tieRef: "tie-2",
    legNumber: 2,
    goals: [{ scoringSeasonTeamRef: "team-a" }],
    aggregateScore: { homeScore: 2, awayScore: 2 },
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 20 },
      penaltyShootout: { isAllowed: true },
    },
  }));
  assert.equal(extraTime?.message, "The aggregate score remains level at the end of Regular Full Time. The match will proceed to 20 minutes of Added Extra Time.");

  const toss = getMatchStatusNoticeData(match({
    status: "live",
    stage: "semi_final",
    phase: "extra_time_completed",
    tieRef: "tie-2",
    legNumber: 2,
    aggregateScore: { homeScore: 3, awayScore: 3 },
    tieBreakingRules: {
      extraTime: { isAllowed: true, durationMinutes: 20 },
      penaltyShootout: { isAllowed: false },
    },
    resolutionEligibility: { actions: [], toss: { eligible: true, reason: null } },
  }));
  assert.equal(toss?.message, "The aggregate score remains level after Extra Time. The winner will be decided by a toss.");
});

test("toss after Regular Full Time names the completed phase", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "live",
    stage: "final",
    phase: "regular_full_time",
    goals: [{ scoringSeasonTeamRef: "team-a" }, { scoringSeasonTeamRef: "team-b" }],
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
    resolutionEligibility: { actions: [], toss: { eligible: true, reason: null } },
  }));
  assert.equal(notice?.message, "The final score remains level after Regular Full Time. The winner will be decided by a toss.");
});

test("official home win, away win and draw notices include named teams and declared scores", () => {
  const homeWin = getMatchStatusNoticeData(match({
    resolution: { ...decision("official_result"), officialResult: { homeScore: 2, awayScore: 1 } },
  }));
  assert.equal(homeWin?.message, "Home Team win (2–1).");
  assert.equal(homeWin?.reason, "Committee decision");

  const awayWin = getMatchStatusNoticeData(match({
    resolution: { ...decision("official_result"), officialResult: { homeScore: 0, awayScore: 3 } },
  }));
  assert.equal(awayWin?.message, "Away Team win (0–3).");

  const draw = getMatchStatusNoticeData(match({
    resolution: { ...decision("official_result"), officialResult: { homeScore: 1, awayScore: 1 } },
  }));
  assert.equal(draw?.message, "Draw (1–1).");
  assert.equal(draw?.winner, undefined);
});

test("toss notice identifies the awarded team and keeps the administrator reason separate", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "completed",
    tossDecision: { decision: "toss", winnerSeasonTeamRef: "team-b", reason: "The shootout remained tied", decidedAt: start, decidedBy: "admin-1" },
  }));
  assert.equal(notice?.title, "Decided by Toss");
  assert.equal(notice?.message, "Away Team won the match by toss.");
  assert.equal(notice?.winner, "Away Team");
  assert.equal(notice?.reason, "The shootout remained tied");
});

test("void notice explains that the fixture This fixture has been voided.", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "abandoned",
    resolution: decision("void", "Committee voided the fixture"),
  }));
  assert.equal(notice?.kind, "void");
  assert.match(notice?.message ?? "", /This fixture has been voided./);
  assert.equal(notice?.reason, "Committee voided the fixture");
});

test("rescheduled fixtures show the saved schedule and tolerate missing optional schedule data", () => {
  const scheduled = getMatchStatusNoticeData(match({
    status: "scheduled",
    resolution: decision("reschedule", "Venue unavailable", "2026-12-05T15:30:00.000Z"),
  }));
  assert.equal(scheduled?.title, "Match Rescheduled");
  assert.match(scheduled?.message ?? "", /New kickoff:/);

  const withoutSchedule = getMatchStatusNoticeData(match({
    status: "scheduled",
    kickoffAt: "",
    resolution: decision("reschedule", "Venue unavailable", null),
  }));
  assert.match(withoutSchedule?.message ?? "", /New kickoff time to be confirmed./);
});

test("approved abandoned-match continuation shows the preserved score and proposed minute", () => {
  const savedMatchState = {
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 420, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    goals: [
      { scoringSeasonTeamRef: "team-a" },
      { scoringSeasonTeamRef: "team-a" },
      { scoringSeasonTeamRef: "team-b" },
    ],
  };

  const immediate = getMatchStatusNoticeData(match({
    ...savedMatchState,
    status: "abandoned",
    resolution: decision("resume", "Weather has cleared", null),
  }));
  assert.equal(immediate?.title, "Match Resumption");
  assert.match(immediate?.message ?? "", /resume at 2–1/);
  assert.match(immediate?.message ?? "", /from the 22nd minute of the Second Half/);
  assert.doesNotMatch(immediate?.message ?? "", /immediately/);
  assert.doesNotMatch(immediate?.message ?? "", /recorded events/i);
  assert.equal(immediate?.reason, "Weather has cleared");

  const planned = getMatchStatusNoticeData(match({
    ...savedMatchState,
    status: "abandoned",
    resolution: decision("resume", "Referee requested a delay", "2026-12-06T12:00:00.000Z"),
  }));
  assert.match(planned?.message ?? "", /resume at 2–1/);
  assert.match(planned?.message ?? "", /from the 22nd minute of the Second Half/);
  assert.match(planned?.message ?? "", /on /);
});

test("abandoned-match notice identifies the incident minute and match period", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "abandoned",
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 420, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
    resolution: decision("pending", "Floodlights failed"),
  }));
  assert.equal(
    notice?.message,
    "Abandoned at the 22nd minute of the Second Half. Awaiting an official decision.",
  );
  assert.equal(notice?.reason, "Floodlights failed");
});

test("a live resumed match does not show a redundant resolution notice", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "live",
    phase: "second_half",
    resolution: decision("resume", "Continuation started"),
    goals: [
      { scoringSeasonTeamRef: "team-a" },
      { scoringSeasonTeamRef: "team-b" },
    ],
    resolutionHistory: [{ status: "abandoned", reason: "Old weather interruption" }],
  }));
  assert.equal(notice, null);
});

test("scheduled replay notices describe the archived attempt and fresh 0-0 start", () => {
  const now = getMatchStatusNoticeData(match({
    status: "scheduled",
    resolution: decision("replay", "Replay ordered", null),
  }));
  assert.equal(now?.title, "Replay");
  assert.match(now?.message ?? "", /Replay to start at 0–0./);

  const future = getMatchStatusNoticeData(match({
    status: "scheduled",
    resolution: decision("replay", "Replay ordered", "2026-12-07T12:00:00.000Z"),
  }));
  assert.match(future?.message ?? "", /Replay scheduled:/);

  const started = getMatchStatusNoticeData(match({
    status: "live",
    resolution: decision("replay", "Replay started"),
  }));
  assert.equal(started, null);
});

test("a genuine in-play pause notice displays the current match minute and reason", () => {
  const notice = getMatchStatusNoticeData(match({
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
  assert.equal(notice?.title, "Play Suspended");
  assert.match(notice?.message ?? "", /suspended at the 22nd minute of the Second Half/);
  assert.equal(notice?.reason, "Player injury");
});

test("pause notices are suppressed during half-time, full-time, Extra Time breaks and shootouts", () => {
  for (const phase of ["half_time", "regular_full_time", "extra_time_half_time", "extra_time_completed", "penalty_shootout", "penalty_shootout_completed"] as const) {
    const notice = getMatchStatusNoticeData(match({
      status: "live",
      phase,
      auditHistory: [{ action: "pause_clock", actor: "admin", timestamp: start, previousValue: {}, newValue: {}, reason: "Delay" }],
    }));
    assert.equal(notice, null, phase);
  }
});

test("pause notice clears after resume and completed matches never show interruption messages", () => {
  const resumed = getMatchStatusNoticeData(match({
    status: "live",
    phase: "second_half",
    auditHistory: [
      { action: "pause_clock", actor: "admin", timestamp: start, previousValue: {}, newValue: {}, reason: "Injury" },
      { action: "resume_clock", actor: "admin", timestamp: "2026-12-01T12:06:00.000Z", previousValue: {}, newValue: {}, reason: null },
    ],
  }));
  assert.equal(resumed, null);
  assert.equal(getMatchStatusNoticeData(match({ status: "completed", resolution: null })), null);
});

test("withdrawn Official Result and reopened Void decisions do not leave stale notices", () => {
  const withdrawn = getMatchStatusNoticeData(match({
    status: "abandoned",
    resolution: { ...decision("pending", "Original interruption") },
  }));
  assert.equal(withdrawn?.kind, "interruption");
  assert.equal(withdrawn?.title, "Match Abandoned");
  assert.doesNotMatch(withdrawn?.message ?? "", /official result/i);

  const reopened = getMatchStatusNoticeData(match({
    status: "cancelled",
    resolution: decision("pending", "Original cancellation"),
  }));
  assert.equal(reopened?.kind, "interruption");
  assert.doesNotMatch(reopened?.message ?? "", /voided/i);
  assert.equal(getMatchStatusNoticeData(match({
    status: "abandoned",
    resolution: decision("resume", "Continuation approved"),
  }))?.title, "Match Resumption");
});


test("a completed penalty shootout winner is shown in the consolidated status notice", () => {
  const notice = getMatchStatusNoticeData(match({
    status: "completed",
    phase: "full_time",
    penaltyShootout: { homeTeamScore: 4, awayTeamScore: 3, status: "completed" },
  }));
  assert.equal(notice?.title, "Penalty Shoot-out");
  assert.equal(notice?.message, "Home Team win 4-3 on penalties.");
});

test("a decisive shootout result is shown while the match remains Live after Full Time", () => {
  const kicks = [
    { seasonTeamRef: "team-a", result: "scored" },
    { seasonTeamRef: "team-b", result: "scored" },
    { seasonTeamRef: "team-a", result: "missed" },
    { seasonTeamRef: "team-b", result: "scored" },
    { seasonTeamRef: "team-a", result: "missed" },
    { seasonTeamRef: "team-b", result: "missed" },
  ].map((kick, index) => ({
    _id: `kick-${index + 1}`,
    sequence: index + 1,
    ...kick,
    playerRef: `player-${index + 1}`,
    createdAt: start,
    updatedAt: start,
  }));

  const notice = getMatchStatusNoticeData(match({
    status: "live",
    stage: "final",
    phase: "penalty_shootout_completed",
    goals: [
      { scoringSeasonTeamRef: "team-a" },
      { scoringSeasonTeamRef: "team-b" },
    ],
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: true },
    },
    penaltyShootout: {
      status: "completed",
      homeTeamScore: 1,
      awayTeamScore: 2,
      kicks,
    },
  }));

  assert.equal(notice?.title, "Penalty Shoot-out");
  assert.equal(notice?.message, "Away Team win 2-1 on penalties.");
  assert.equal(notice?.winner, "Away Team");
});

test("paused notices require a fully stopped clock, not merely a non-running flag", () => {
  const notice = getMatchStatusNoticeData(match({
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
