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

const matchesByStage = (roundOf16: ReturnType<typeof match>[] = [], quarterFinals: ReturnType<typeof match>[] = [], semiFinals: ReturnType<typeof match>[] = []) =>
  new Map<"round_of_16" | "quarter_final" | "semi_final", ReturnType<typeof match>[]>([["round_of_16", roundOf16], ["quarter_final", quarterFinals], ["semi_final", semiFinals]]);

test("first configured stage accepts group qualifiers", () => {
  const eligible = qualifiedTeamsForStage("semi_final", ["semi_final", "final"], new Set(["a1", "b1"]), matchesByStage());
  assert.deepEqual([...eligible].sort(), ["a1", "b1"]);
});

test("final-only format accepts the initial participant pool", () => {
  const eligible = qualifiedTeamsForStage("final", ["final"], new Set(["a1", "b1"]), matchesByStage());
  assert.deepEqual([...eligible].sort(), ["a1", "b1"]);
});

test("semi-final entrants come from quarter-final winners when that is the configured predecessor", () => {
  const eligible = qualifiedTeamsForStage("semi_final", ["quarter_final", "semi_final", "final"], new Set(), matchesByStage([], [
    match("quarter_final" as never, "a1", "a2", "a1"),
    match("quarter_final" as never, "b1", "b2", "b2"),
  ]));
  assert.deepEqual([...eligible].sort(), ["a1", "b2"]);
});

test("final entrants come from semi-final winners", () => {
  const eligible = qualifiedTeamsForStage("final", ["semi_final", "final"], new Set(), matchesByStage([], [], [
    match("semi_final", "a1", "b1", "a1"), match("semi_final", "a2", "b2", "b2"),
  ]));
  assert.deepEqual([...eligible].sort(), ["a1", "b2"]);
});

test("third-place entrants are semi-final losers", () => {
  const eligible = qualifiedTeamsForStage("third_place", ["semi_final", "final"], new Set(), matchesByStage([], [], [
    match("semi_final", "a1", "b1", "a1"), match("semi_final", "a2", "b2", "b2"),
  ]));
  assert.deepEqual([...eligible].sort(), ["a2", "b1"]);
  assert.equal(eligible.has("a1"), false);
});

test("one resolved fixture qualifies its winner without waiting for an unrelated fixture", () => {
  const eligible = qualifiedTeamsForStage("final", ["semi_final", "final"], new Set(), matchesByStage([], [], [
    match("semi_final", "a1", "b1", "a1"),
    match("semi_final", "a2", "b2", "a2", "scheduled"),
  ]));
  assert.deepEqual([...eligible], ["a1"]);
  assert.equal(eligible.has("a2"), false);
  assert.equal(eligible.has("b2"), false);
});

test("unresolved fixtures and invalid winner references do not qualify participants", () => {
  const eligible = qualifiedTeamsForStage("final", ["semi_final", "final"], new Set(), matchesByStage([], [], [
    match("semi_final", "a1", "b1", "a1", "live"),
    match("semi_final", "a2", "b2", "outsider"),
  ]));
  assert.deepEqual([...eligible], []);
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

test("a reopened Void is pending again and blocks group-stage finalization", () => {
  const reopened = {
    ...match("group", "a1", "a2", "a1", "abandoned"),
    resolution: { decision: "pending", officialResult: null },
  };
  assert.equal(isGroupFixtureResolved(reopened), false);
  assert.throws(() => assertGroupFixturesResolved([reopened]), /official result \/ void committee decision/);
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

test("group qualification applies lower Fair Play score after earlier criteria and counts only group-stage card events", () => {
  const fairPlayTeams = [
    { _id: "champion", displayName: "Cherukunnu Guys", groupRef: "group-a", status: "active" },
    { _id: "al-mattu", displayName: "Al Mattu Boys", groupRef: "group-a", status: "active" },
    { _id: "anjooran", displayName: "Anjooran FC", groupRef: "group-a", status: "active" },
    { _id: "vibe", displayName: "Vibe Teams", groupRef: "group-a", status: "active" },
    { _id: "ooty", displayName: "Ooty Boys", groupRef: "group-a", status: "active" },
    { _id: "era", displayName: "Era 90s", groupRef: "group-a", status: "active" },
  ];
  type TestCard = { seasonTeamRef: string; cardType: "yellow_card" | "second_yellow" | "red_card" };
  const fixture = (
    stage: "group" | "semi_final",
    status: string,
    home: string,
    away: string,
    scoringTeams: string[],
    cards: TestCard[] = [],
    decision?: string,
  ) => ({
    stage,
    status,
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
    goals: scoringTeams.map((scoringSeasonTeamRef) => ({ scoringSeasonTeamRef })),
    winnerSeasonTeamRef: scoringTeams[0] ?? null,
    cards,
    ...(decision ? { resolution: { decision, officialResult: null } } : {}),
  });

  const matches = [
    fixture("group", "completed", "champion", "era", ["champion"]),
    fixture("group", "completed", "al-mattu", "anjooran", []),
    fixture("group", "completed", "vibe", "ooty", []),
    fixture("group", "cancelled", "ooty", "era", [], [
      { seasonTeamRef: "ooty", cardType: "yellow_card" },
    ], "void"),
    fixture("semi_final", "completed", "vibe", "champion", ["vibe"], [
      { seasonTeamRef: "vibe", cardType: "red_card" },
    ]),
  ];

  const qualified = groupStageQualifiers(
    fairPlayTeams,
    matches,
    { win: 3, draw: 1, loss: 0 },
    ["points", "goalDifference", "goalsScored", "fairPlayScore", "teamNameAsc"],
    4,
  );

  assert.deepEqual([...qualified].sort(), ["al-mattu", "anjooran", "champion", "vibe"]);
  assert.equal(qualified.has("ooty"), false);
  assert.equal(qualified.has("era"), false);
});
