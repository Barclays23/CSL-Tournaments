import assert from "node:assert/strict";
import test from "node:test";
import { getAdminMatchClockThresholdAlert, getMatchClockThresholdAlert, MatchClockThresholdTracker } from "./matchClockAlerts.js";
import type { SeasonMatch } from "@/types/seasonMatch.types";

const start = Date.parse("2026-12-12T10:00:00.000Z");
function match(overrides: Partial<SeasonMatch> = {}): SeasonMatch {
  return {
    _id: "match-1", seasonRef: "season-1", matchNumber: 1, roundNumber: 1, legNumber: 1, tieRef: null,
    stage: "group", groupRef: null, kickoffAt: new Date(start).toISOString(), venueRef: "venue", venue: null,
    homeSeasonTeamRef: "home", awaySeasonTeamRef: "away", status: "live", matchDurationMinutes: 30,
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 20 }, penaltyShootout: { isAllowed: true } },
    actualStartedAt: new Date(start).toISOString(), phase: "first_half",
    clock: { isRunning: true, clockStartedAt: new Date(start).toISOString(), periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    resolutionHistory: [], resolution: null, replayHistory: [], correctionHistory: [], statusHistory: [],
    goals: [], cards: [], penaltyShootout: null, winnerSeasonTeamRef: null, notes: null,
    createdAt: new Date(start).toISOString(), updatedAt: new Date(start).toISOString(),
    ...overrides,
  };
}

test("regular-time thresholds are derived from the configured match duration", () => {
  const firstHalf = match({ matchDurationMinutes: 40 });
  const alert = getMatchClockThresholdAlert(firstHalf, start + 20 * 60_000);
  assert.equal(alert?.title, "Half Time");
  assert.equal(alert?.thresholdSeconds, 1_200);
  assert.equal(alert?.elapsedSeconds, 1_200);

  const secondHalf = match({
    phase: "second_half",
    clock: { isRunning: true, clockStartedAt: new Date(start).toISOString(), periodElapsedSecondsByPeriod: { firstHalf: 1_200, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  });
  assert.equal(getMatchClockThresholdAlert(secondHalf, start + 20 * 60_000)?.title, "Full Time");
  assert.equal(getMatchClockThresholdAlert(secondHalf, start + 20 * 60_000)?.elapsedSeconds, 1_200);
});

test("Extra Time thresholds use its configured duration", () => {
  const first = match({ phase: "extra_time_first_half" });
  const firstAlert = getMatchClockThresholdAlert(first, start + 10 * 60_000);
  assert.equal(firstAlert?.title, "Extra Time Half Time");
  assert.equal(firstAlert?.thresholdSeconds, 600);

  const second = match({ phase: "extra_time_second_half" });
  assert.equal(getMatchClockThresholdAlert(second, start + 10 * 60_000)?.title, "Extra Time Full Time");
});

test("paused clocks, breaks, shootout and completed matches never alert", () => {
  assert.equal(getMatchClockThresholdAlert(match({ clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } } }), start + 30 * 60_000), null);
  for (const phase of ["half_time", "regular_full_time", "extra_time_half_time", "extra_time_completed", "penalty_shootout", "full_time"] as const) {
    assert.equal(getMatchClockThresholdAlert(match({ phase }), start + 60 * 60_000), null);
  }
  assert.equal(getMatchClockThresholdAlert(match({ status: "completed" }), start + 60 * 60_000), null);
});

test("threshold tracker triggers once, advances on phase change and resets after a clock correction", () => {
  const tracker = new MatchClockThresholdTracker();
  const atThreshold = match({ clock: { isRunning: true, clockStartedAt: new Date(start).toISOString(), periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } } });
  assert.equal(tracker.evaluate(atThreshold, start + 15 * 60_000)?.title, "Half Time");
  assert.equal(tracker.evaluate(atThreshold, start + 15 * 60_000), null);
  const nextPhase = match({ phase: "second_half", clock: { isRunning: true, clockStartedAt: new Date(start).toISOString(), periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } } });
  assert.equal(tracker.evaluate(nextPhase, start + 15 * 60_000)?.title, "Full Time");
  const corrected = match({ clock: { isRunning: true, clockStartedAt: new Date(start).toISOString(), periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } } });
  tracker.evaluate(corrected, start);
  assert.equal(tracker.evaluate(corrected, start + 15 * 60_000)?.title, "Half Time");
});

test("dynamic rule changes reset the threshold tracker", () => {
  const tracker = new MatchClockThresholdTracker();
  const base = match({ clock: { isRunning: true, clockStartedAt: new Date(start).toISOString(), periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } } });
  assert.ok(tracker.evaluate(base, start + 15 * 60_000));
  const longer = match({ matchDurationMinutes: 40, clock: { isRunning: true, clockStartedAt: new Date(start).toISOString(), periodElapsedSecondsByPeriod: { firstHalf: 1_200, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } } });
  assert.equal(tracker.evaluate(longer, start + 20 * 60_000)?.thresholdSeconds, 1_200);
});

test("clock threshold notifications are available only to administrators", () => {
  const running = match();
  assert.equal(getAdminMatchClockThresholdAlert(false, running, start + 15 * 60_000), null);
  assert.equal(getAdminMatchClockThresholdAlert(true, running, start + 15 * 60_000)?.title, "Half Time");
});

test("threshold elapsed time can be anchored to the server calculation", () => {
  const running = match();
  const anchor = { elapsedSeconds: 895, serverNow: new Date(start).toISOString() };
  assert.equal(getMatchClockThresholdAlert(running, start + 5_000, anchor)?.elapsedSeconds, 900);
  assert.equal(getMatchClockThresholdAlert(running, start + 5_000, anchor)?.title, "Half Time");
});


test("threshold tracker resets when a clock correction changes its running anchor without changing stored elapsed time", () => {
  const tracker = new MatchClockThresholdTracker();
  const running = match({
    clock: {
      isRunning: true,
      clockStartedAt: new Date(start).toISOString(),
      periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });

  assert.equal(tracker.evaluate(running, start + 15 * 60_000)?.title, "Half Time");

  // A referee corrects the start anchor, but the persisted elapsed value stays the same.
  const corrected = match({
    clock: {
      isRunning: true,
      clockStartedAt: new Date(start + 14 * 60_000).toISOString(),
      periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  assert.equal(tracker.evaluate(corrected, start + 15 * 60_000), null);

  const correctedAgain = match({
    clock: {
      isRunning: true,
      clockStartedAt: new Date(start).toISOString(),
      periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  assert.equal(tracker.evaluate(correctedAgain, start + 15 * 60_000)?.title, "Half Time");
});


test("pausing and resuming after an alarm does not repeat the same threshold notification", () => {
  const tracker = new MatchClockThresholdTracker();
  const atThreshold = match({
    clock: {
      isRunning: true,
      clockStartedAt: new Date(start).toISOString(),
      periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  assert.equal(tracker.evaluate(atThreshold, start + 15 * 60_000)?.title, "Half Time");

  const paused = match({
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  assert.equal(tracker.evaluate(paused, start + 16 * 60_000), null);

  const resumed = match({
    clock: {
      isRunning: true,
      clockStartedAt: new Date(start + 16 * 60_000).toISOString(),
      periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 },
    },
  });
  assert.equal(tracker.evaluate(resumed, start + 16 * 60_000), null);
});
