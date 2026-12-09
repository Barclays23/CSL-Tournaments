import assert from "node:assert/strict";
import test from "node:test";
import { resolveFixtureTieBreakingRulesForStage } from "../../../backend/src/modules/matches/seasonMatch.fixtureRules.js";
import { isKickoffWithinSeasonDateWindow } from "../../../backend/src/modules/seasons/season.rules.js";
import { getMockKickoffSeasonDateError, resolveMockFixtureTieBreakingRulesForStage } from "./seasonFixtureRules.js";

const defaults = {
  extraTime: { isAllowedByDefault: true, defaultDurationMinutes: 14 },
  penaltyShootout: { isAllowedByDefault: false },
};

test("real and mock fixture conversion rules stay in parity for every tie-breaking-rule combination", () => {
  for (const extraTime of [true, false]) {
    for (const penaltyShootout of [true, false]) {
      const current = {
        extraTime: { isAllowed: extraTime, durationMinutes: 18 },
        penaltyShootout: { isAllowed: penaltyShootout },
      };
      assert.deepEqual(
        resolveMockFixtureTieBreakingRulesForStage("final", "group", current, defaults),
        resolveFixtureTieBreakingRulesForStage("final", "group", current, defaults),
      );
      assert.deepEqual(
        resolveMockFixtureTieBreakingRulesForStage("group", "quarter_final", current, defaults),
        resolveFixtureTieBreakingRulesForStage("group", "quarter_final", current, defaults),
      );
    }
  }
});

test("real and mock fixture conversions preserve knockout rules when moving between knockout stages", () => {
  const current = {
    extraTime: { isAllowed: false, durationMinutes: 20 },
    penaltyShootout: { isAllowed: true },
  };
  assert.deepEqual(
    resolveMockFixtureTieBreakingRulesForStage("semi_final", "final", current, defaults),
    resolveFixtureTieBreakingRulesForStage("semi_final", "final", current, defaults),
  );
});


test("backend and mock season date validation stay in parity at timezone boundaries", () => {
  const window = {
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: new Date("2026-12-15T00:00:00.000Z"),
    timeZone: "Asia/Kolkata",
  };
  const mockWindow = { startDate: "2026-12-01", endDate: "2026-12-15", timeZone: "Asia/Kolkata" };
  for (const kickoff of [
    "2026-11-30T18:29:59.999Z",
    "2026-11-30T18:30:00.000Z",
    "2026-12-02T12:00:00.000Z",
    "2026-12-15T18:29:59.999Z",
    "2026-12-15T18:30:00.000Z",
  ]) {
    const date = new Date(kickoff);
    assert.equal(getMockKickoffSeasonDateError(date, mockWindow) === null, isKickoffWithinSeasonDateWindow(date, window), kickoff);
    if (kickoff === "2026-12-02T12:00:00.000Z") assert.equal(isKickoffWithinSeasonDateWindow(date, window), true, "past dates inside the inclusive season window must remain valid");
  }
});
