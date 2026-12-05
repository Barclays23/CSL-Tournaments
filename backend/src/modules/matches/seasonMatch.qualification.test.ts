import assert from "node:assert/strict";
import test from "node:test";
import { assertGroupFixturesResolved, assertStageMatchesResolved, groupStageQualifiers, isGroupFixtureResolved, qualifiedTeamsForStage } from "./seasonMatch.qualification.js";

const teams = [
  { _id: "a1", displayName: "Alpha", groupRef: "A", status: "registered" },
  { _id: "a2", displayName: "Bravo", groupRef: "A", status: "registered" },
  { _id: "a3", displayName: "Charlie", groupRef: "A", status: "registered" },
  { _id: "b1", displayName: "Delta", groupRef: "B", status: "registered" },
  { _id: "b2", displayName: "Echo", groupRef: "B", status: "registered" },
  { _id: "b3", displayName: "Foxtrot", groupRef: "B", status: "withdrawn" },
];
const match = (stage: "group" | "round_of_16" | "quarter_final" | "semi_final", home: string, away: string, winner: string, status = "completed") => ({
  stage, status, homeSeasonTeamRef: home, awaySeasonTeamRef: away,
  goals: [{ scoringSeasonTeamRef: winner }, { scoringSeasonTeamRef: winner }],
  winnerSeasonTeamRef: winner,
});

test("group qualification ranks registered teams by points, goal difference and goals scored", () => {
  const matches = [
    match("group", "a1", "a2", "a1"),
    match("group", "a1", "a3", "a1"),
    match("group", "a2", "a3", "a2"),
    match("group", "b1", "b2", "b1"),
  ];
  const qualified = groupStageQualifiers(teams, matches, { win: 3, draw: 1, loss: 0 }, ["points", "goalDifference", "goalsScored", "teamNameAsc"], 2);
  assert.deepEqual([...qualified].sort(), ["a1", "a2", "b1", "b2"]);
  assert.equal(qualified.has("b3"), false);
});

test("registered SeasonTeams are included in qualification and qualifier count is configurable", () => {
  const qualified = groupStageQualifiers(teams, [], { win: 3, draw: 1, loss: 0 }, ["points", "goalDifference", "goalsScored", "teamNameAsc"], 3);
  assert.deepEqual([...qualified].sort(), ["a1", "a2", "a3", "b1", "b2"]);
});

test("previously eliminated teams are not reintroduced into group qualification", () => {
  const afterFinalization = teams.map((team) => ({ ...team, status: team._id === "a1" ? "active" : "eliminated" }));
  const qualified = groupStageQualifiers(afterFinalization, [], { win: 3, draw: 1, loss: 0 }, ["points", "goalDifference", "goalsScored", "teamNameAsc"], 1);
  assert.deepEqual([...qualified], ["a1"]);
});

test("round-of-16 entrants come from group qualifiers", () => {
  const eligible = qualifiedTeamsForStage("round_of_16", new Set(["a1", "a2", "b1", "b2"]), [], [], []);
  assert.deepEqual([...eligible].sort(), ["a1", "a2", "b1", "b2"]);
});

test("quarter-final entrants come from completed round-of-16 winners", () => {
  const eligible = qualifiedTeamsForStage("quarter_final", new Set(), [
    match("round_of_16", "a1", "a2", "a1"),
    match("round_of_16", "b1", "b2", "b2"),
  ], [], []);
  assert.deepEqual([...eligible].sort(), ["a1", "b2"]);
});

test("third-place playoff entrants are the semi-final losers", () => {
  const eligible = qualifiedTeamsForStage("third_place", new Set(), [], [], [
    match("semi_final", "a1", "b1", "a1"),
    match("semi_final", "a2", "b2", "b2"),
  ]);
  assert.deepEqual([...eligible].sort(), ["a2", "b1"]);
});

test("a stage cannot advance while a previous fixture remains unresolved", () => {
  assert.throws(() => assertStageMatchesResolved([
    match("round_of_16", "a1", "a2", "a1", "scheduled"),
  ], "Round of 16"), /must be completed/);
});

test("group-stage finalization accepts normal completion, official results and void decisions", () => {
  const completed = { ...match("group", "a1", "a2", "a1"), status: "completed" };
  const official = {
    ...match("group", "a1", "a3", "a1", "abandoned"),
    resolution: { decision: "official_result", officialResult: { homeScore: 1, awayScore: 0 } },
  };
  const voided = {
    ...match("group", "a2", "a3", "a2", "cancelled"),
    resolution: { decision: "void", officialResult: null },
  };

  assert.equal(isGroupFixtureResolved(completed), true);
  assert.equal(isGroupFixtureResolved(official), true);
  assert.equal(isGroupFixtureResolved(voided), true);
  assert.doesNotThrow(() => assertGroupFixturesResolved([completed, official, voided]));
});

test("group-stage finalization blocks pending and scheduled interrupted fixtures", () => {
  const pending = {
    ...match("group", "a1", "a2", "a1", "abandoned"),
    resolution: { decision: "pending", officialResult: null },
  };
  assert.equal(isGroupFixtureResolved(pending), false);
  assert.throws(() => assertGroupFixturesResolved([pending]), /official result \/ void committee decision/);
});

test("official result affects group qualification without manufacturing goal events", () => {
  const official = {
    ...match("group", "a1", "a2", "a1", "cancelled"),
    goals: [],
    resolution: { decision: "official_result", officialResult: { homeScore: 1, awayScore: 0 } },
  };
  const qualified = groupStageQualifiers(
    teams,
    [official],
    { win: 3, draw: 1, loss: 0 },
    ["points", "goalDifference", "goalsScored", "teamNameAsc"],
    1,
  );
  assert.equal(qualified.has("a1"), true);
  assert.equal(official.goals.length, 0);
});

test("void group fixtures do not add standings points or goals", () => {
  const voided = {
    ...match("group", "a1", "a2", "a1", "abandoned"),
    resolution: { decision: "void", officialResult: null },
  };
  const qualified = groupStageQualifiers(
    teams,
    [voided],
    { win: 3, draw: 1, loss: 0 },
    ["points", "goalDifference", "goalsScored", "teamNameAsc"],
    1,
  );
  assert.equal(qualified.has("a1"), true);
  assert.equal(qualified.has("a2"), false);
});
