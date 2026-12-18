import assert from "node:assert/strict";
import test from "node:test";
import { getSeasonTeamJerseyNumberBlockers } from "./seasonTeam.jerseyNumber.rules.js";

const currentLotIds = ["lot-a", "lot-b", "lot-c"];

test("jersey-number updates accept optional and unique numbers for the complete current squad", () => {
  assert.deepEqual(
    getSeasonTeamJerseyNumberBlockers(currentLotIds, [
      { auctionLotId: "lot-a", jerseyNo: 10 },
      { auctionLotId: "lot-b", jerseyNo: null },
      { auctionLotId: "lot-c", jerseyNo: 7 },
    ]),
    [],
  );
});

test("jersey-number updates reject duplicate numbers within one team", () => {
  const blockers = getSeasonTeamJerseyNumberBlockers(currentLotIds, [
    { auctionLotId: "lot-a", jerseyNo: 10 },
    { auctionLotId: "lot-b", jerseyNo: 10 },
    { auctionLotId: "lot-c", jerseyNo: null },
  ]);
  assert.ok(blockers.some((message) => message.includes("unique jersey number")));
});

test("jersey-number updates reject values outside the supported range", () => {
  const blockers = getSeasonTeamJerseyNumberBlockers(currentLotIds, [
    { auctionLotId: "lot-a", jerseyNo: 0 },
    { auctionLotId: "lot-b", jerseyNo: 100 },
    { auctionLotId: "lot-c", jerseyNo: null },
  ]);
  assert.ok(blockers.some((message) => message.includes("between 1 and 99")));
});

test("jersey-number updates reject duplicate or stale auction-lot references", () => {
  const blockers = getSeasonTeamJerseyNumberBlockers(currentLotIds, [
    { auctionLotId: "lot-a", jerseyNo: 10 },
    { auctionLotId: "lot-a", jerseyNo: 7 },
    { auctionLotId: "lot-from-another-team", jerseyNo: null },
  ]);
  assert.ok(blockers.some((message) => message.includes("more than once")));
  assert.ok(blockers.some((message) => message.includes("squad changed")));
});
