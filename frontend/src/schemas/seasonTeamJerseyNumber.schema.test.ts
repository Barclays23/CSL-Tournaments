import assert from "node:assert/strict";
import test from "node:test";
import { seasonTeamJerseyNumbersFormSchema } from "./seasonTeamJerseyNumber.schema.js";

const players = [
  { auctionLotId: "lot-a", playerName: "Player A", jerseyNo: "5" },
  { auctionLotId: "lot-b", playerName: "Player B", jerseyNo: "10" },
  { auctionLotId: "lot-c", playerName: "Player C", jerseyNo: "" },
];

test("jersey form accepts unique numbers and blank optional values", () => {
  assert.equal(seasonTeamJerseyNumbersFormSchema.safeParse({ players }).success, true);
});

test("duplicate jersey numbers create a clear field error on every conflicting player", () => {
  const result = seasonTeamJerseyNumbersFormSchema.safeParse({
    players: [
      { ...players[0], jerseyNo: "5" },
      { ...players[1], jerseyNo: "5" },
      players[2],
    ],
  });

  assert.equal(result.success, false);
  if (result.success) return;
  const duplicateErrors = result.error.issues.filter((issue) =>
    issue.path.at(-1) === "jerseyNo",
  );
  assert.equal(duplicateErrors.length, 2);
  assert.ok(duplicateErrors.some((issue) =>
    issue.path[1] === 0 && issue.message === "Jersey number 5 is already assigned to Player B. Choose a different number.",
  ));
  assert.ok(duplicateErrors.some((issue) =>
    issue.path[1] === 1 && issue.message === "Jersey number 5 is already assigned to Player A. Choose a different number.",
  ));
});

test("three players sharing a number are all marked with the conflicting player names", () => {
  const result = seasonTeamJerseyNumbersFormSchema.safeParse({
    players: players.map((player) => ({ ...player, jerseyNo: "12" })),
  });

  assert.equal(result.success, false);
  if (result.success) return;
  const duplicateErrors = result.error.issues.filter((issue) =>
    issue.path.at(-1) === "jerseyNo",
  );
  assert.equal(duplicateErrors.length, 3);
  assert.ok(duplicateErrors.every((issue) => issue.message.includes("Jersey number 12")));
});

test("jersey numbers must be whole numbers in the range 1 to 99 when provided", () => {
  for (const jerseyNo of ["0", "100", "1.5", "-3", "abc"]) {
    const result = seasonTeamJerseyNumbersFormSchema.safeParse({
      players: [{ auctionLotId: "lot-a", playerName: "Player A", jerseyNo }],
    });
    assert.equal(result.success, false, `Expected ${jerseyNo} to fail validation`);
  }
});
