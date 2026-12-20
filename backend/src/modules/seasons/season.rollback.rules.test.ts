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

test("blocks Active season rollback while fixtures, awards or terminal teams remain", () => {
  assert.deepEqual(getActiveSeasonRollbackBlockers({
    auctionLots: 2,
    fixtures: 3,
    awards: 1,
    completedOrEliminatedTeams: 1,
    groupStageCompleted: false,
  }), [
    "Remove all 3 fixture(s) and their event history before resetting this season.",
    "Remove all 1 season award record(s) before resetting this season.",
    "1 completed or eliminated SeasonTeam record(s) contain terminal participation history and cannot be reset.",
  ]);
});

test("allows auction lots to be cleared as part of the confirmed season reset", () => {
  assert.deepEqual(getActiveSeasonRollbackBlockers({
    auctionLots: 12,
    fixtures: 0,
    awards: 0,
    completedOrEliminatedTeams: 0,
    groupStageCompleted: false,
  }), []);
});

test("allows a finalized group-stage flag to reset when fixtures and terminal team history are gone", () => {
  assert.deepEqual(getActiveSeasonRollbackBlockers({
    auctionLots: 0,
    fixtures: 0,
    awards: 0,
    completedOrEliminatedTeams: 0,
    groupStageCompleted: true,
  }), []);
});
