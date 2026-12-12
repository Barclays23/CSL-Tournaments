import assert from "node:assert/strict";
import test from "node:test";
import { getKnockoutStageTeamAssignmentConflict, getLiveMatchConflictingTeamIds, getPairFixtureError, resolveFixtureTieBreakingRulesForStage, isActiveFixtureVenue, isPositiveRoundNumber } from "./seasonMatch.fixtureRules.js";
const fixture = (roundNumber:number, homeSeasonTeamRef:string, awaySeasonTeamRef:string, _id:string) => ({roundNumber,homeSeasonTeamRef,awaySeasonTeamRef,_id});
test("blocks same pair in same round even when home and away are reversed", () => {
  assert.equal(getPairFixtureError([fixture(1,"A","B","1")],1,"B","A",true),"DUPLICATE_PAIR_IN_ROUND");
});
test("blocks second meeting when home and away is disabled", () => {
  assert.equal(getPairFixtureError([fixture(1,"A","B","1")],2,"B","A",false),"DUPLICATE_TEAM_PAIR");
});
test("allows only reversed home and away return fixture in another round", () => {
  assert.equal(getPairFixtureError([{...fixture(1,"A","B","1"),legNumber:1}],2,"B","A",true,undefined,2),null);
  assert.equal(getPairFixtureError([{...fixture(1,"A","B","1"),legNumber:1}],2,"A","B",true,undefined,2),"LEG_ORIENTATION_INVALID");
});
test("blocks a third meeting in a home and away season", () => {
  assert.equal(getPairFixtureError([{...fixture(1,"A","B","1"),legNumber:1},{...fixture(2,"B","A","2"),legNumber:2}],3,"A","B",true,undefined,1),"PAIR_FIXTURE_LIMIT");
});
test("a voided fixture continues to reserve its original team pair and round", () => {
  const existingVoidedFixture = fixture(1, "A", "B", "voided-match-id");
  assert.equal(getPairFixtureError([existingVoidedFixture], 1, "A", "B", false), "DUPLICATE_PAIR_IN_ROUND");
  assert.equal(getPairFixtureError([existingVoidedFixture], 2, "B", "A", false), "DUPLICATE_TEAM_PAIR");
});
test("editing ignores the current fixture when validating its pair", () => {
  assert.equal(getPairFixtureError([fixture(1,"A","B","1")],1,"A","B",false,"1"),null);
});

const liveFixture = (homeSeasonTeamRef:string, awaySeasonTeamRef:string, _id:string) => ({homeSeasonTeamRef,awaySeasonTeamRef,_id});

test("live match conflict detection blocks either team from joining another ongoing match", () => {
  const ongoing = [liveFixture("A", "B", "live-1")];

  assert.deepEqual(getLiveMatchConflictingTeamIds(ongoing, "A", "C"), ["A"]);
  assert.deepEqual(getLiveMatchConflictingTeamIds(ongoing, "C", "B"), ["B"]);
  assert.deepEqual(getLiveMatchConflictingTeamIds(ongoing, "C", "D"), []);
});

test("live match conflict detection ignores the fixture being updated", () => {
  const ongoing = [liveFixture("A", "B", "current"), liveFixture("C", "D", "another")];

  assert.deepEqual(getLiveMatchConflictingTeamIds(ongoing, "A", "C", "current"), ["C"]);
  assert.deepEqual(getLiveMatchConflictingTeamIds(ongoing, "A", "B", "current"), []);
});


test("knockout to Group Stage disables all tie-breaking flags and preserves the configured Extra Time duration", () => {
  const combinations = [
    { extraTime: true, penaltyShootout: true },
    { extraTime: true, penaltyShootout: false },
    { extraTime: false, penaltyShootout: true },
    { extraTime: false, penaltyShootout: false },
  ];
  for (const combination of combinations) {
    assert.deepEqual(resolveFixtureTieBreakingRulesForStage("final", "group", {
      extraTime: { isAllowed: combination.extraTime, durationMinutes: 18 },
      penaltyShootout: { isAllowed: combination.penaltyShootout },
    }, {
      extraTime: { isAllowedByDefault: true, defaultDurationMinutes: 12 },
      penaltyShootout: { isAllowedByDefault: true },
    }), {
      extraTime: { isAllowed: false, durationMinutes: 18 },
      penaltyShootout: { isAllowed: false },
    });
  }
});

test("Group Stage to knockout re-inherits Season defaults", () => {
  assert.deepEqual(resolveFixtureTieBreakingRulesForStage("group", "quarter_final", {
    extraTime: { isAllowed: false, durationMinutes: 18 },
    penaltyShootout: { isAllowed: false },
  }, {
    extraTime: { isAllowedByDefault: true, defaultDurationMinutes: 14 },
    penaltyShootout: { isAllowedByDefault: false },
  }), {
    extraTime: { isAllowed: true, durationMinutes: 14 },
    penaltyShootout: { isAllowed: false },
  });
});


test("fixture venue selection requires an active Venue for creation and editing", () => {
  assert.equal(isActiveFixtureVenue({ status: "active" }), true);
  assert.equal(isActiveFixtureVenue({ status: "inactive" }), false);
  assert.equal(isActiveFixtureVenue(null), false);
  assert.equal(isActiveFixtureVenue(undefined), false);
});


const stageFixture = (stage: "group" | "round_of_16" | "quarter_final" | "semi_final" | "third_place" | "final", homeSeasonTeamRef: string, awaySeasonTeamRef: string, _id: string) => ({
  stage, homeSeasonTeamRef, awaySeasonTeamRef, _id,
});

test("knockout fixture creation blocks a team already assigned in the same stage", () => {
  const fixtures = [stageFixture("semi_final", "A", "B", "semi-1")];
  assert.equal(getKnockoutStageTeamAssignmentConflict(fixtures, "semi_final", "A", "C"), "A");
  assert.equal(getKnockoutStageTeamAssignmentConflict(fixtures, "semi_final", "C", "B"), "B");
});

test("knockout fixture update excludes its own fixture from duplicate assignment checks", () => {
  const fixtures = [stageFixture("quarter_final", "A", "B", "current")];
  assert.equal(getKnockoutStageTeamAssignmentConflict(fixtures, "quarter_final", "A", "B", "current"), null);
});

test("knockout assignment checks do not block the same participant in another stage", () => {
  const fixtures = [stageFixture("semi_final", "A", "B", "semi-1")];
  assert.equal(getKnockoutStageTeamAssignmentConflict(fixtures, "final", "A", "C"), null);
  assert.equal(getKnockoutStageTeamAssignmentConflict(fixtures, "third_place", "B", "D"), null);
});

test("group-stage fixtures are outside the knockout stage assignment rule", () => {
  const fixtures = [stageFixture("group", "A", "B", "group-1")];
  assert.equal(getKnockoutStageTeamAssignmentConflict(fixtures, "group", "A", "C"), null);
});

test("two-legged group and knockout pairs require a reversed second leg after the first", () => {
  const first = { ...fixture(1, "A", "B", "one"), legNumber: 1 as const };
  assert.equal(getPairFixtureError([first], 2, "A", "B", true, undefined, 2), "LEG_ORIENTATION_INVALID");
  assert.equal(getPairFixtureError([first], 2, "B", "A", true, undefined, 2), null);
  assert.equal(getPairFixtureError([first], 2, "B", "A", true, undefined, 1), "DUPLICATE_LEG");
  assert.equal(getPairFixtureError([], 1, "A", "B", true, undefined, 2), "LEG_ORDER_INVALID");
});

test("round numbers are positive safe integers without an arbitrary upper limit", () => {
  assert.equal(isPositiveRoundNumber(1), true);
  assert.equal(isPositiveRoundNumber(5000), true);
  assert.equal(isPositiveRoundNumber(0), false);
  assert.equal(isPositiveRoundNumber(-1), false);
  assert.equal(isPositiveRoundNumber(1.5), false);
});
