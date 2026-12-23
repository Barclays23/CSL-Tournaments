import assert from "node:assert/strict";
import test from "node:test";
import { buildEvents } from "./matchDetails.js";

test("match timeline merges scored, saved and missed penalties in event-time order", () => {
  const events = buildEvents([{
    _id: "goal-penalty", scoringSeasonTeamRef: "home",
    scorerPlayerRef: { _id: "player-home", name: "Ayaan", profilePic: null },
    playerSeasonTeamRef: "home", goalType: "normal", isPenalty: true,
    period: "first_half", minute: 18, addedMinutes: 0, createdAt: "2026-12-20T12:18:00.000Z",
  }], [], [], [
    { _id: "saved-event", seasonTeamRef: "away", playerRef: { _id: "player-away", name: "Rahul", profilePic: null }, result: "saved", period: "first_half", minute: 22, addedMinutes: 0, createdAt: "2026-12-20T12:22:00.000Z", updatedAt: "2026-12-20T12:22:00.000Z" },
    { _id: "missed-event", seasonTeamRef: "home", playerRef: { _id: "player-home", name: "Ayaan", profilePic: null }, result: "missed", period: "second_half", minute: 41, addedMinutes: 2, createdAt: "2026-12-20T12:41:00.000Z", updatedAt: "2026-12-20T12:41:00.000Z" },
  ]);
  assert.deepEqual(events.map((event) => event.kind), ["penalty_goal", "penalty_saved", "penalty_missed"]);
  assert.equal(events[0]?.goalId, "goal-penalty");
  assert.equal(events[0]?.teamId, "home");
  assert.equal(events[0]?.playerName, "Ayaan");
  assert.equal(events[1]?.onFieldPenaltyEventId, "saved-event");
  assert.equal(events[1]?.teamId, "away");
  assert.equal(events[1]?.playerName, "Rahul");
  assert.equal(events[2]?.onFieldPenaltyEventId, "missed-event");
  assert.equal(events[2]?.minute, 41);
  assert.equal(events[2]?.addedMinutes, 2);
});
