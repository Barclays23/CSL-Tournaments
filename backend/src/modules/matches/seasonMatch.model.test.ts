import assert from "node:assert/strict";
import test from "node:test";
import { Schema } from "mongoose";
import { SeasonMatchModel } from "./seasonMatch.model.js";

test("SeasonMatch schema declares card and on-field penalty subdocuments with their references", () => {
  const cardsPath = SeasonMatchModel.schema.path("cards") as unknown as
    | {
        schema: Schema;
      }
    | undefined;

  assert.ok(cardsPath, "cards must be a declared SeasonMatch schema path");
  assert.equal(
    cardsPath.schema.path("seasonTeamRef").options.ref,
    "SeasonTeam",
  );
  assert.equal(cardsPath.schema.path("playerRef").options.ref, "Player");
  assert.deepEqual(cardsPath.schema.path("cardType").options.enum, [
    "yellow_card",
    "red_card",
    "second_yellow",
  ]);
  const penaltyPath = SeasonMatchModel.schema.path("onFieldPenaltyEvents") as unknown as { schema: Schema };
  assert.ok(penaltyPath, "onFieldPenaltyEvents must be a declared match schema path");
  assert.equal(penaltyPath.schema.path("seasonTeamRef").options.ref, "SeasonTeam");
  assert.equal(penaltyPath.schema.path("playerRef").options.ref, "Player");
  assert.deepEqual(penaltyPath.schema.path("result").options.enum, ["saved", "missed"]);
});

test("Man of the Match is a typed Player and SeasonTeam reference with a null legacy default", () => {
  const path = SeasonMatchModel.schema.path("manOfTheMatch") as unknown as { schema: Schema; options: { default: unknown } };
  assert.ok(path, "manOfTheMatch must be a declared Match schema path");
  assert.equal(path.schema.path("playerRef").options.ref, "Player");
  assert.equal(path.schema.path("seasonTeamRef").options.ref, "SeasonTeam");
  assert.equal(path.schema.path("awardedBy").options.ref, "User");
  assert.equal(path.schema.path("awardedAt").instance, "Date");
  assert.equal(path.schema.path("updatedAt").instance, "Date");
  assert.equal(path.options.default, null);
});

test("new match timing fields have safe idle defaults and event timing paths", () => {
  const match = new SeasonMatchModel({
    seasonRef: "507f1f77bcf86cd799439011",
    matchNumber: 2,
    roundNumber: 1,
    stage: "group",
    groupRef: "507f1f77bcf86cd799439012",
    kickoffAt: new Date(),
    venueRef: "507f1f77bcf86cd799439013",
    homeSeasonTeamRef: "507f1f77bcf86cd799439014",
    awaySeasonTeamRef: "507f1f77bcf86cd799439015",
    matchDurationMinutes: 30,
    tieBreakingRules: {
      extraTime: { isAllowed: false, durationMinutes: 10 },
      penaltyShootout: { isAllowed: false },
    },
  });
  assert.equal(match.actualStartedAt, null);
  assert.equal(match.phase, null);
  assert.equal(match.clock.isRunning, false);
  assert.equal(match.clock.periodElapsedSecondsByPeriod.firstHalf, 0);
  const goalsPath = SeasonMatchModel.schema.path("goals") as unknown as {
    schema: Schema;
  };
  assert.ok(goalsPath.schema.path("period"));
  assert.ok(goalsPath.schema.path("minute"));
  assert.ok(goalsPath.schema.path("addedMinutes"));
  assert.equal(goalsPath.schema.path("isPenalty").options.default, false);
});
test("SeasonMatch cards default to an empty array", () => {
  const match = new SeasonMatchModel({
    seasonRef: "507f1f77bcf86cd799439011",
    matchNumber: 1,
    roundNumber: 1,
    stage: "group",
    groupRef: "507f1f77bcf86cd799439012",
    kickoffAt: new Date("2026-11-22T10:00:00.000Z"),
    venueRef: "507f1f77bcf86cd799439013",
    homeSeasonTeamRef: "507f1f77bcf86cd799439014",
    awaySeasonTeamRef: "507f1f77bcf86cd799439015",
  });

  assert.deepEqual(match.cards, []);
  assert.deepEqual(match.onFieldPenaltyEvents, []);
});

test("Goal, Card, on-field penalty and Shootout kick audit history persists typed operations and before/after values", () => {
  const auditPath = SeasonMatchModel.schema.path(
    "eventAuditHistory",
  ) as unknown as
    | {
        schema: Schema;
      }
    | undefined;
  assert.ok(
    auditPath,
    "eventAuditHistory must be a declared Match schema path",
  );
  assert.equal(auditPath.schema.path("eventId").instance, "ObjectId");
  assert.deepEqual(auditPath.schema.path("eventType").options.enum, [
    "goal",
    "card",
    "shootout_kick",
    "on_field_penalty",
  ]);
  assert.deepEqual(auditPath.schema.path("operation").options.enum, [
    "created",
    "updated",
    "deleted",
  ]);
  assert.equal(auditPath.schema.path("actor").options.ref, "User");
  assert.ok(auditPath.schema.path("previousValue"));
  assert.ok(auditPath.schema.path("newValue"));
  assert.ok(auditPath.schema.path("reason"));
});


test("match replay and operational history reason fields all enforce 200 characters", () => {
  const embeddedSchema = (path: string): Schema => {
    const schemaPath = SeasonMatchModel.schema.path(path) as unknown as { schema?: Schema };
    assert.ok(schemaPath?.schema, path + " must use an embedded schema");
    return schemaPath.schema;
  };
  const assertReasonLimit = (schema: Schema, path = "reason") => {
    const schemaPath = schema.path(path) as unknown as { options?: { maxlength?: number } };
    assert.equal(schemaPath?.options?.maxlength, 200, path + " must allow at most 200 characters");
  };

  for (const path of [
    "statusHistory",
    "resolutionHistory",
    "replayHistory",
    "correctionHistory",
    "auditHistory",
    "eventAuditHistory",
  ]) {
    assertReasonLimit(embeddedSchema(path));
  }
  assertReasonLimit(embeddedSchema("resolution"));
  assertReasonLimit(embeddedSchema("tossDecision"));
  assertReasonLimit(embeddedSchema("officialResultReopenHistory"));
  assertReasonLimit(embeddedSchema("voidReopenHistory"));
  assertReasonLimit(embeddedSchema("auditHistory"), "pauseDetails");
});
