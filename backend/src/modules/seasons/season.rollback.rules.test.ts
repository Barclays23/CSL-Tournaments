import assert from "node:assert/strict";
import test from "node:test";
import { getActiveSeasonRollbackBlockers } from "./season.rollback.rules.js";

test("allows an Active season to roll back when all history-bearing records are cleared", () => {
  assert.deepEqual(getActiveSeasonRollbackBlockers({
    auctionLots: 0,
    fixtures: 0,
    awards: 0,
    completedOrEliminatedTeams: 0,
    groupStageCompleted: false,
  }), []);
});

test("blocks Active season rollback while auction lots, fixtures, awards or terminal teams remain", () => {
  assert.deepEqual(getActiveSeasonRollbackBlockers({
    auctionLots: 2,
    fixtures: 3,
    awards: 1,
    completedOrEliminatedTeams: 1,
    groupStageCompleted: false,
  }), [
    "Remove all 2 auction lot(s) before resetting this season.",
    "Remove all 3 fixture(s) and their event history before resetting this season.",
    "Remove all 1 season award record(s) before resetting this season.",
    "1 completed or eliminated SeasonTeam record(s) contain terminal participation history and cannot be reset.",
  ]);
});

test("blocks rollback after group-stage qualification has been finalized", () => {
  const blockers = getActiveSeasonRollbackBlockers({
    auctionLots: 0,
    fixtures: 0,
    awards: 0,
    completedOrEliminatedTeams: 0,
    groupStageCompleted: true,
  });
  assert.equal(blockers.length, 1);
  assert.match(blockers[0], /group stage has been finalized/);
});
