import test from "node:test";
import assert from "node:assert/strict";
import { canDeletePendingAuctionLot, canUpdateAuctionLot } from "./auctionLot.lifecycle.js";
import { getAuctionLotCleanupBlockers } from "./auctionLot.cleanup.js";

test("Pending lot details can be edited before the auction starts", () => {
  assert.equal(canUpdateAuctionLot("upcoming", "not_started", "pending", "pending"), true);
});

test("Pending lots cannot be sold or moved to another status before the auction starts", () => {
  assert.equal(canUpdateAuctionLot("upcoming", "not_started", "pending", "sold"), false);
  assert.equal(canUpdateAuctionLot("upcoming", "not_started", "pending", "unsold"), false);
});

test("historical or already assigned lots cannot be edited before the auction starts", () => {
  assert.equal(canUpdateAuctionLot("upcoming", "not_started", "sold", "sold"), false);
  assert.equal(canUpdateAuctionLot("upcoming", "not_started", "withdrawn", "pending"), false);
});

test("lot updates remain available while an eligible season auction is in progress", () => {
  assert.equal(canUpdateAuctionLot("upcoming", "in_progress", "pending", "sold"), true);
  assert.equal(canUpdateAuctionLot("active", "in_progress", "sold", "withdrawn"), true);
});

test("Pending lots can be deleted before auction start and while auction is in progress", () => {
  assert.equal(canDeletePendingAuctionLot("upcoming", "not_started", "pending"), true);
  assert.equal(canDeletePendingAuctionLot("active", "in_progress", "pending"), true);
});

test("non-Pending lots and completed seasons cannot be deleted", () => {
  assert.equal(canDeletePendingAuctionLot("upcoming", "not_started", "sold"), false);
  assert.equal(canDeletePendingAuctionLot("upcoming", "not_started", "unsold"), false);
  assert.equal(canDeletePendingAuctionLot("upcoming", "not_started", "withdrawn"), false);
  assert.equal(canDeletePendingAuctionLot("upcoming", "completed", "pending"), false);
  assert.equal(canDeletePendingAuctionLot("completed", "completed", "pending"), false);
});

test("auction lot cleanup is allowed for Draft and Upcoming seasons with no linked history", () => {
  for (const seasonStatus of ["draft", "upcoming"] as const) {
    assert.deepEqual(getAuctionLotCleanupBlockers({
      seasonStatus,
      fixtures: 0,
      awards: 0,
      completedOrEliminatedTeams: 0,
    }), []);
  }
});

test("auction lot cleanup requires an Active season to be returned to Draft first", () => {
  assert.deepEqual(getAuctionLotCleanupBlockers({
    seasonStatus: "active",
    fixtures: 0,
    awards: 0,
    completedOrEliminatedTeams: 0,
  }), [
    "Auction lots can only be removed or reset while the season is Draft or Upcoming. Return an Active season to Draft first.",
  ]);
});

test("auction lot cleanup preserves fixture and award history and terminal team records", () => {
  assert.deepEqual(getAuctionLotCleanupBlockers({
    seasonStatus: "draft",
    fixtures: 2,
    awards: 1,
    completedOrEliminatedTeams: 1,
  }), [
    "Remove all 2 fixture(s) and their event history before clearing or resetting auction lots.",
    "Remove all 1 season award record(s) before clearing or resetting auction lots.",
    "1 completed or eliminated SeasonTeam record(s) contain participation history and cannot be cleared or reset.",
  ]);
});
