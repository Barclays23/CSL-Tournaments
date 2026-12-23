import assert from "node:assert/strict";
import test from "node:test";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { formatMatchEventTime, getDefaultEventTiming, isEventTimeAheadOfClock } from "./matchTiming.js";

const start = Date.parse("2026-12-12T10:00:00.000Z");

function match(overrides: Partial<SeasonMatch> = {}): SeasonMatch {
  return {
    _id: "match-1", seasonRef: "season-1", matchNumber: 1, roundNumber: 1, legNumber: 1, tieRef: null,
    stage: "group", groupRef: null, kickoffAt: new Date(start).toISOString(), venueRef: "venue", venue: null,
    homeSeasonTeamRef: "home", awaySeasonTeamRef: "away", status: "live", matchDurationMinutes: 30,
    tieBreakingRules: { extraTime: { isAllowed: true, durationMinutes: 20 }, penaltyShootout: { isAllowed: true } },
    actualStartedAt: new Date(start).toISOString(), phase: "first_half",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
    resolutionHistory: [], resolution: null, replayHistory: [], correctionHistory: [], statusHistory: [],
    goals: [], cards: [], penaltyShootout: null, winnerSeasonTeamRef: null, notes: null,
    createdAt: new Date(start).toISOString(), updatedAt: new Date(start).toISOString(),
    ...overrides,
  };
}

test("regular-time event minute rounds up and remains valid for goals and cards", () => {
  const cases = [
    { elapsedSeconds: 25, minute: 1 },
    { elapsedSeconds: 7 * 60 + 25, minute: 8 },
    { elapsedSeconds: 11 * 60 + 59, minute: 12 },
  ] as const;

  for (const item of cases) {
    const current = match({
      clock: {
        isRunning: false,
        clockStartedAt: null,
        periodElapsedSecondsByPeriod: {
          firstHalf: item.elapsedSeconds,
          secondHalf: 0,
          extraTimeFirstHalf: 0,
          extraTimeSecondHalf: 0,
        },
      },
    });
    const timing = getDefaultEventTiming(current);

    assert.deepEqual(timing, { period: "first_half", minute: item.minute, addedMinutes: 0 });
    assert.equal(isEventTimeAheadOfClock(current, timing.period, timing.minute, timing.addedMinutes), false);
  }

  const exactlySevenMinutes = match({
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 7 * 60,
        secondHalf: 0,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  assert.equal(isEventTimeAheadOfClock(exactlySevenMinutes, "first_half", 8, 0), true);
  assert.equal(isEventTimeAheadOfClock(match(), "first_half", 1, 0), false);
});

test("stoppage event timing defaults to the added minute in progress", () => {
  const current = match({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 15 * 60,
        secondHalf: 15 * 60 + 4 * 60 + 27,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  const timing = getDefaultEventTiming(current);

  assert.deepEqual(timing, { period: "second_half", minute: 30, addedMinutes: 5 });
  assert.equal(formatMatchEventTime(timing.period, timing.minute, timing.addedMinutes), "30+5'");
  assert.equal(isEventTimeAheadOfClock(current, timing.period, timing.minute, timing.addedMinutes), false);
});

test("stoppage event timing rounds two minutes and forty-three seconds up to the third added minute", () => {
  const current = match({
    phase: "second_half",
    clock: {
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: {
        firstHalf: 15 * 60,
        secondHalf: 15 * 60 + 2 * 60 + 43,
        extraTimeFirstHalf: 0,
        extraTimeSecondHalf: 0,
      },
    },
  });
  assert.deepEqual(getDefaultEventTiming(current), {
    period: "second_half",
    minute: 30,
    addedMinutes: 3,
  });
});
