import assert from "node:assert/strict";
import test from "node:test";
import { AppError } from "../../shared/errors/appError.js";
import { getKnockoutLoserToEliminate, knockoutEliminationReason } from "./seasonMatch.eliminationRules.js";

const home = "507f1f77bcf86cd799439011";
const away = "507f1f77bcf86cd799439012";
const outsider = "507f1f77bcf86cd799439013";

test("Round of 16 and Quarter-Final losers are eliminated after a valid winner", () => {
  for (const stage of ["round_of_16", "quarter_final"] as const) {
    assert.equal(getKnockoutLoserToEliminate(stage, home, away, home), away);
    assert.equal(getKnockoutLoserToEliminate(stage, home, away, away), home);
  }
});

test("Semi-Final losers remain eligible for the Final/third-place lifecycle", () => {
  assert.equal(getKnockoutLoserToEliminate("semi_final", home, away, home), null);
});

test("Third-Place and Final losers are eliminated", () => {
  assert.equal(getKnockoutLoserToEliminate("third_place", home, away, home), away);
  assert.equal(getKnockoutLoserToEliminate("final", home, away, away), home);
});

test("Group fixtures never eliminate a team", () => {
  assert.equal(getKnockoutLoserToEliminate("group", home, away, home), null);
});

test("elimination rejects missing, outsider and invalid winner references", () => {
  for (const winner of ["", outsider, null]) {
    assert.throws(
      () => getKnockoutLoserToEliminate("final", home, away, winner),
      (error: unknown) => error instanceof AppError && error.errorCode === "KNOCKOUT_WINNER_REQUIRED",
    );
  }
  assert.throws(
    () => getKnockoutLoserToEliminate("final", home, home, home),
    (error: unknown) => error instanceof AppError && error.errorCode === "KNOCKOUT_WINNER_REQUIRED",
  );
});

test("elimination history reason identifies the fixture and stage", () => {
  assert.equal(knockoutEliminationReason("third_place", 18), "Knockout result: eliminated after Match 18 (third_place).");
});
