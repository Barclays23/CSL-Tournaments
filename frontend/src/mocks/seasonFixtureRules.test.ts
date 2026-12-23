import assert from "node:assert/strict";
import test from "node:test";
import { getMockFixtureGroupReadinessBlockers, getMockKickoffSeasonDateError, getMockKnockoutStageTeamAssignmentConflict, hasMockMatchIncidents, resolveMockFixtureTieBreakingRulesForStage, isMockActiveFixtureVenue } from "./seasonFixtureRules.js";

test("fixture readiness rejects a participating team without a valid group", () => {
  const blockers = getMockFixtureGroupReadinessBlockers({
    groups: [{ _id: "group-a", groupName: "Group A" }],
    participatingTeams: [
      { groupRef: "group-a" }, { groupRef: "group-a" }, { groupRef: "group-a" },
      { groupRef: "group-a" }, { groupRef: "group-a" }, { groupRef: null },
    ],
  });
  assert.ok(blockers.some((message) => message.includes("1 participating team")));
});

test("fixture readiness accepts all six teams assigned to one group", () => {
  assert.deepEqual(getMockFixtureGroupReadinessBlockers({
    groups: [{ _id: "group-a", groupName: "Group A" }],
    participatingTeams: Array.from({ length: 6 }, () => ({ groupRef: "group-a" })),
  }), []);
});

test("fixture readiness rejects empty or single-team groups", () => {
  const blockers = getMockFixtureGroupReadinessBlockers({
    groups: [{ _id: "group-a", groupName: "Group A" }, { _id: "group-b", groupName: "Group B" }],
    participatingTeams: [{ groupRef: "group-a" }, { groupRef: "group-a" }],
  });
  assert.ok(blockers.some((message) => message.includes("Group B")));
});

test("group assignments are not required when group stage is disabled", () => {
  assert.deepEqual(getMockFixtureGroupReadinessBlockers({
    groupStageEnabled: false,
    groups: [],
    participatingTeams: [{ groupRef: null }, { groupRef: null }],
  }), []);
});

test("recorded goals, cards, shootout kicks and corrections prevent match deletion", () => {
  assert.equal(hasMockMatchIncidents({ goals: [{ _id: "goal" }] }), true);
  assert.equal(hasMockMatchIncidents({ cards: [{ _id: "card" }] }), true);
  assert.equal(hasMockMatchIncidents({ onFieldPenaltyEvents: [{ result: "saved" }] }), true);
  assert.equal(hasMockMatchIncidents({ onFieldPenaltyEvents: [{ result: "missed" }] }), true);
  assert.equal(hasMockMatchIncidents({ penaltyShootout: { kicks: [{ result: "scored" }] } }), true);
  assert.equal(hasMockMatchIncidents({ correctionHistory: [{ reason: "corrected" }] }), true);
  assert.equal(hasMockMatchIncidents({ goals: [], cards: [], penaltyShootout: null, correctionHistory: [] }), false);
});


test("mock knockout to Group Stage disables both tie-breaking options for all combinations", () => {
  for (const flags of [
    { extraTime: true, penaltyShootout: true },
    { extraTime: true, penaltyShootout: false },
    { extraTime: false, penaltyShootout: true },
    { extraTime: false, penaltyShootout: false },
  ]) {
    assert.deepEqual(resolveMockFixtureTieBreakingRulesForStage("final", "group", {
      extraTime: { isAllowed: flags.extraTime, durationMinutes: 16 },
      penaltyShootout: { isAllowed: flags.penaltyShootout },
    }, {
      extraTime: { isAllowedByDefault: true, defaultDurationMinutes: 14 },
      penaltyShootout: { isAllowedByDefault: true },
    }), {
      extraTime: { isAllowed: false, durationMinutes: 16 },
      penaltyShootout: { isAllowed: false },
    });
  }
});

test("mock Group Stage to knockout restores Season defaults", () => {
  assert.deepEqual(resolveMockFixtureTieBreakingRulesForStage("group", "semi_final", {
    extraTime: { isAllowed: false, durationMinutes: 16 },
    penaltyShootout: { isAllowed: false },
  }, {
    extraTime: { isAllowedByDefault: true, defaultDurationMinutes: 12 },
    penaltyShootout: { isAllowedByDefault: false },
  }), {
    extraTime: { isAllowed: true, durationMinutes: 12 },
    penaltyShootout: { isAllowed: false },
  });
});


test("mock fixture create and edit venue validation only accepts active Venues", () => {
  assert.equal(isMockActiveFixtureVenue("active"), true);
  assert.equal(isMockActiveFixtureVenue("inactive"), false);
  assert.equal(isMockActiveFixtureVenue(undefined), false);
  assert.equal(isMockActiveFixtureVenue(null), false);
});


test("mock season scheduling accepts inclusive start/end dates and past in-season kickoffs", () => {
  const window = { startDate: "2026-12-01", endDate: "2026-12-15", timeZone: "Asia/Kolkata" };
  assert.equal(getMockKickoffSeasonDateError(new Date("2026-11-30T18:30:00.000Z"), window), null);
  assert.equal(getMockKickoffSeasonDateError(new Date("2026-12-15T18:29:59.999Z"), window), null);
  assert.equal(getMockKickoffSeasonDateError(new Date("2026-11-30T18:29:59.999Z"), window), "before_season");
  assert.equal(getMockKickoffSeasonDateError(new Date("2026-12-15T18:30:00.000Z"), window), "after_season");
  assert.equal(getMockKickoffSeasonDateError(new Date("2026-12-02T12:00:00.000Z"), window), null);
  assert.equal(getMockKickoffSeasonDateError(new Date("invalid"), window), "invalid");
});

test("mock knockout assignment blocks same-stage duplicates, excludes current updates and allows another stage", () => {
  const fixtures = [{ _id: "semi-1", stage: "semi_final" as const, homeSeasonTeamRef: "A", awaySeasonTeamRef: "B" }];
  assert.equal(getMockKnockoutStageTeamAssignmentConflict(fixtures, "semi_final", "A", "C"), "A");
  assert.equal(getMockKnockoutStageTeamAssignmentConflict(fixtures, "semi_final", "A", "B", "semi-1"), null);
  assert.equal(getMockKnockoutStageTeamAssignmentConflict(fixtures, "third_place", "B", "C"), null);
});
