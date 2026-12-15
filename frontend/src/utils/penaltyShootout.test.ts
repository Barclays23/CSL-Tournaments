import assert from "node:assert/strict";
import test from "node:test";
import { getPenaltyShootoutDisplayScore, groupPenaltyShootoutKicks } from "./penaltyShootout.js";
import type { SeasonMatch } from "@/types/seasonMatch.types";

const makeKick = (
  sequence: number,
  seasonTeamRef: string,
  result: "scored" | "missed" | "saved" = "scored",
): NonNullable<SeasonMatch["penaltyShootout"]>["kicks"][number] => ({
  _id: sequence.toString(16).padStart(24, "0"),
  sequence,
  seasonTeamRef,
  playerRef: (sequence + 100).toString(16).padStart(24, "0"),
  result,
  createdAt: "2026-12-15T08:00:00.000Z",
  updatedAt: "2026-12-15T08:00:00.000Z",
});

test("home and away columns group kicks without changing their original chronological sequence", () => {
  const grouped = groupPenaltyShootoutKicks([
    makeKick(4, "home"),
    makeKick(1, "away"),
    makeKick(3, "home", "saved"),
    makeKick(2, "away", "missed"),
  ], "home", "away");

  assert.deepEqual(grouped.home.map((kick) => kick.sequence), [3, 4]);
  assert.deepEqual(grouped.away.map((kick) => kick.sequence), [1, 2]);
});

test("display score uses only the backend penalty shootout totals", () => {
  const shootout: SeasonMatch["penaltyShootout"] = {
    status: "pending",
    homeTeamScore: 2,
    awayTeamScore: 1,
    kicks: [makeKick(1, "home"), makeKick(2, "away"), makeKick(3, "home")],
  };

  assert.deepEqual(getPenaltyShootoutDisplayScore(shootout), { home: 2, away: 1 });
  assert.deepEqual(getPenaltyShootoutDisplayScore(null), { home: 0, away: 0 });
});
