import assert from "node:assert/strict";
import test from "node:test";
import { resolveFixtureTieBreakingRulesForStage } from "../../../backend/src/modules/matches/seasonMatch.fixtureRules.js";
import { resolveMockFixtureTieBreakingRulesForStage } from "./seasonFixtureRules.js";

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
