import assert from "node:assert/strict";
import test from "node:test";
import {
  getNextShootoutTeamId,
  getPenaltyShootoutDisplayScore,
  getShootoutKickOrderError,
  getShootoutKickDeleteError,
  getPenaltyShootoutKickProgress,
  groupPenaltyShootoutKicks,
} from "./penaltyShootout.js";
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

test("kick form validation only permits players on the selected team and requires a correction reason", async () => {
  const { getShootoutKickFormError } = await import("./penaltyShootout.js");
  const players = [
    { id: "home-player", seasonTeamId: "home" },
    { id: "away-player", seasonTeamId: "away" },
  ];
  assert.equal(
    getShootoutKickFormError({ teamId: "away", playerId: "home-player", editing: false, reason: "" }, players),
    "Choose an active player belonging to the selected kicking team.",
  );
  assert.equal(
    getShootoutKickFormError({ teamId: "home", playerId: "home-player", editing: true, reason: " " }, players),
    "Enter a correction reason of at least 3 characters.",
  );
  assert.equal(
    getShootoutKickFormError({ teamId: "away", playerId: "away-player", editing: true, reason: "Corrected decision" }, players),
    null,
  );
});

test("the next kick must be taken by the other team", () => {
  const kicks = [
    { id: "k1", sequence: 1, seasonTeamId: "home" },
    { id: "k2", sequence: 2, seasonTeamId: "away" },
  ];
  assert.equal(getNextShootoutTeamId([], "home", "away"), null);
  assert.equal(getNextShootoutTeamId(kicks.slice(0, 1), "home", "away"), "away");
  assert.equal(getNextShootoutTeamId(kicks, "home", "away"), "home");
});

test("kick reordering shifts other kicks and accepts an alternating final order", () => {
  const kicks = [
    { id: "k1", sequence: 1, seasonTeamId: "home" },
    { id: "k2", sequence: 2, seasonTeamId: "away" },
    { id: "k3", sequence: 3, seasonTeamId: "away" },
    { id: "k4", sequence: 4, seasonTeamId: "home" },
    { id: "k5", sequence: 5, seasonTeamId: "home" },
  ];
  assert.equal(getShootoutKickOrderError({
    kicks,
    homeTeamId: "home",
    awayTeamId: "away",
    teamId: "home",
    editingKickId: "k5",
    sequence: 3,
  }), null);
});

test("moving a home kick to position one assigns home kicks to odd positions", () => {
  const kicks = [
    { id: "k1", sequence: 1, seasonTeamId: "away" },
    { id: "k2", sequence: 2, seasonTeamId: "home" },
    { id: "k3", sequence: 3, seasonTeamId: "away" },
    { id: "k4", sequence: 4, seasonTeamId: "home" },
  ];
  assert.equal(getShootoutKickOrderError({
    kicks,
    homeTeamId: "home",
    awayTeamId: "away",
    teamId: "home",
    editingKickId: "k2",
    sequence: 1,
  }), null);
});

test("moving an away kick to position two assigns away kicks to even positions", () => {
  const kicks = [
    { id: "k1", sequence: 1, seasonTeamId: "home" },
    { id: "k2", sequence: 2, seasonTeamId: "away" },
    { id: "k3", sequence: 3, seasonTeamId: "home" },
    { id: "k4", sequence: 4, seasonTeamId: "away" },
  ];
  assert.equal(getShootoutKickOrderError({
    kicks,
    homeTeamId: "home",
    awayTeamId: "away",
    teamId: "away",
    editingKickId: "k4",
    sequence: 2,
  }), null);
});

test("changing the selected team while keeping the overall kick number normalizes to that team's parity", () => {
  const kicks = [
    { id: "k1", sequence: 1, seasonTeamId: "home" },
    { id: "k2", sequence: 2, seasonTeamId: "away" },
    { id: "k3", sequence: 3, seasonTeamId: "home" },
    { id: "k4", sequence: 4, seasonTeamId: "away" },
    { id: "k5", sequence: 5, seasonTeamId: "home" },
  ];
  assert.equal(getShootoutKickOrderError({
    kicks,
    homeTeamId: "home",
    awayTeamId: "away",
    teamId: "away",
    editingKickId: "k5",
    sequence: 5,
  }), null);
});

test("reordering reports when the team counts cannot fill the target parity", () => {
  const kicks = [
    { id: "k1", sequence: 1, seasonTeamId: "home" },
    { id: "k2", sequence: 2, seasonTeamId: "away" },
    { id: "k3", sequence: 3, seasonTeamId: "home" },
  ];
  assert.match(getShootoutKickOrderError({
    kicks,
    homeTeamId: "home",
    awayTeamId: "away",
    teamId: "away",
    editingKickId: "k2",
    sequence: 1,
  }) ?? "", /recorded kick counts/);
});

test("deleting a middle kick is allowed when the remaining counts can alternate", () => {
  const kicks = [
    { id: "k1", sequence: 1, seasonTeamId: "home" },
    { id: "k2", sequence: 2, seasonTeamId: "away" },
    { id: "k3", sequence: 3, seasonTeamId: "home" },
    { id: "k4", sequence: 4, seasonTeamId: "away" },
  ];
  assert.equal(getShootoutKickDeleteError({
    kicks, kickId: "k2", homeTeamId: "home", awayTeamId: "away",
  }), null);
});

test("deleting a kick reports why an alternating remainder is impossible", () => {
  const kicks = [
    { id: "k1", sequence: 1, seasonTeamId: "home" },
    { id: "k2", sequence: 2, seasonTeamId: "away" },
    { id: "k3", sequence: 3, seasonTeamId: "home" },
  ];
  assert.match(getShootoutKickDeleteError({
    kicks, kickId: "k2", homeTeamId: "home", awayTeamId: "away",
  }) ?? "", /home team would have 2 kicks and the away team would have 0 kicks/);
});

test("shootout completion requires at least three recorded kicks from each team", () => {
  const twoEach = ["home", "away", "home", "away"];
  assert.deepEqual(getPenaltyShootoutKickProgress(twoEach, "home", "away"), {
    homeKickCount: 2,
    awayKickCount: 2,
    canComplete: false,
  });
  const threeEach = ["home", "away", "home", "away", "home", "away"];
  assert.deepEqual(getPenaltyShootoutKickProgress(threeEach, "home", "away"), {
    homeKickCount: 3,
    awayKickCount: 3,
    canComplete: true,
  });
  assert.equal(
    getPenaltyShootoutKickProgress(["home", "home", "home", "away", "away"], "home", "away").canComplete,
    false,
  );
});

test("kick creation is checked against the last recorded team", () => {
  const kicks = [{ id: "k1", sequence: 1, seasonTeamId: "home" }];
  assert.match(getShootoutKickOrderError({
    kicks,
    homeTeamId: "home",
    awayTeamId: "away",
    teamId: "home",
    editingKickId: null,
    sequence: 2,
  }) ?? "", /must alternate/);
  assert.equal(getShootoutKickOrderError({
    kicks,
    homeTeamId: "home",
    awayTeamId: "away",
    teamId: "away",
    editingKickId: null,
    sequence: 2,
  }), null);
});
