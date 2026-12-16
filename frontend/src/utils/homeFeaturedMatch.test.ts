import assert from "node:assert/strict";
import test from "node:test";
import type { SeasonMatch } from "../types/seasonMatch.types.js";
import { selectHomeFeaturedMatch } from "./homeFeaturedMatch.js";

const now = new Date("2026-12-16T10:00:00+05:30").getTime();

function match(id: string, status: SeasonMatch["status"], kickoffAt: string, actualStartedAt: string | null = null): SeasonMatch {
  return { _id: id, status, kickoffAt, actualStartedAt } as SeasonMatch;
}

test("a live match always takes priority over completed and upcoming matches", () => {
  const completed = match("completed", "completed", "2026-12-16T07:00:00+05:30", "2026-12-16T07:05:00+05:30");
  const upcoming = match("upcoming", "scheduled", "2026-12-16T17:00:00+05:30");
  const live = match("live", "live", "2026-12-16T09:00:00+05:30", "2026-12-16T09:03:00+05:30");
  assert.equal(selectHomeFeaturedMatch([completed, upcoming, live], now)?._id, "live");
});

test("selects completed when actual kickoff is closer than next scheduled kickoff", () => {
  const completed = match("completed", "completed", "2026-12-16T06:30:00+05:30", "2026-12-16T07:00:00+05:30");
  const upcoming = match("upcoming", "scheduled", "2026-12-16T17:00:00+05:30");
  assert.equal(selectHomeFeaturedMatch([upcoming, completed], now)?._id, "completed");
});

test("selects upcoming when scheduled kickoff is closer than last actual kickoff", () => {
  const completed = match("completed", "completed", "2026-12-16T06:30:00+05:30", "2026-12-16T07:00:00+05:30");
  const upcoming = match("upcoming", "scheduled", "2026-12-16T17:00:00+05:30");
  const afterLunch = new Date("2026-12-16T14:00:00+05:30").getTime();
  assert.equal(selectHomeFeaturedMatch([completed, upcoming], afterLunch)?._id, "upcoming");
});

test("uses actual kickoff rather than the completed fixture's scheduled kickoff", () => {
  const completed = match("completed", "completed", "2026-12-16T08:00:00+05:30", "2026-12-16T07:00:00+05:30");
  const upcoming = match("upcoming", "scheduled", "2026-12-16T13:00:00+05:30");
  assert.equal(selectHomeFeaturedMatch([completed, upcoming], now)?._id, "completed");
});

test("falls back to scheduled kickoff for legacy completed matches without actual kickoff data", () => {
  const completed = match("legacy-completed", "completed", "2026-12-16T07:00:00+05:30");
  const upcoming = match("upcoming", "scheduled", "2026-12-16T17:00:00+05:30");
  assert.equal(selectHomeFeaturedMatch([completed, upcoming], now)?._id, "legacy-completed");
});

test("ignores postponed, cancelled and abandoned matches when choosing a non-live fixture", () => {
  const unavailable = [
    match("postponed", "postponed", "2026-12-16T10:01:00+05:30"),
    match("cancelled", "cancelled", "2026-12-16T10:02:00+05:30"),
    match("abandoned", "abandoned", "2026-12-16T10:03:00+05:30"),
  ];
  const upcoming = match("upcoming", "scheduled", "2026-12-16T17:00:00+05:30");
  assert.equal(selectHomeFeaturedMatch([...unavailable, upcoming], now)?._id, "upcoming");
});

test("returns undefined when no live, completed or scheduled matches exist", () => {
  assert.equal(selectHomeFeaturedMatch([match("cancelled", "cancelled", "2026-12-16T10:00:00+05:30")], now), undefined);
});
