import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calculateFairPlayCardCounts,
  emptyFairPlayCardCounts,
  getFairPlayCardPoints,
  getFairPlayScore,
  normalizeSeasonTieBreakers,
} from "./fairPlayScoring.js";

test("frontend Fair Play scoring follows the yellow, second-yellow and direct-red values", () => {
  const counts = calculateFairPlayCardCounts([
    { seasonTeamRef: "team-a", cardType: "yellow_card" },
    { seasonTeamRef: "team-a", cardType: "second_yellow" },
    { seasonTeamRef: "team-a", cardType: "red_card" },
  ]).get("team-a")!;
  assert.deepEqual(getFairPlayCardPoints(counts), {
    yellowCards: 1, secondYellowCards: 1, directRedCards: 1,
    yellowCardPoints: 1, secondYellowPoints: 2, directRedCardPoints: 3,
    seasonDisciplineScore: 6,
  });
});

test("a second-yellow dismissal is not also counted as a direct red", () => {
  const counts = calculateFairPlayCardCounts([
    { seasonTeamRef: "team-a", cardType: "yellow_card" },
    { seasonTeamRef: "team-a", cardType: "second_yellow" },
  ]).get("team-a")!;
  assert.equal(counts.directRedCards, 0);
  assert.equal(getFairPlayScore(counts), 3);
});

test("teams without card events have a zero Fair Play score", () => {
  assert.equal(getFairPlayScore(emptyFairPlayCardCounts()), 0);
});

test("Team name is always present as the final tiebreaker", () => {
  assert.deepEqual(
    normalizeSeasonTieBreakers(["teamNameAsc", "goalDifference", "points"]),
    ["goalDifference", "points", "teamNameAsc"],
  );
});

test("Fair Play remains optional while Group Stage is enabled", () => {
  assert.deepEqual(
    normalizeSeasonTieBreakers(["goalDifference", "points", "teamNameAsc"]),
    ["goalDifference", "points", "teamNameAsc"],
  );
});

test("Fair Play is removed when Group Stage is disabled without removing the final Team name rule", () => {
  assert.deepEqual(
    normalizeSeasonTieBreakers(["fairPlayScore", "teamNameAsc", "points"], false),
    ["points", "teamNameAsc"],
  );
});

test("default tiebreakers include Fair Play only when Group Stage is enabled", () => {
  assert.deepEqual(
    normalizeSeasonTieBreakers(undefined, true),
    ["points", "goalDifference", "goalsScored", "fairPlayScore", "teamNameAsc"],
  );
  assert.deepEqual(
    normalizeSeasonTieBreakers(undefined, false),
    ["points", "goalDifference", "goalsScored", "teamNameAsc"],
  );
});
