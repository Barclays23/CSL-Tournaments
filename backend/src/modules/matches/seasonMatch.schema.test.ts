import assert from "node:assert/strict";
import test from "node:test";
import {
  seasonGoalSchema,
  onFieldPenaltyEventSchema,
  resolveSeasonMatchSchema,
  seasonMatchCardSchema,
  seasonMatchCreateSchema,
  seasonMatchUpdateSchema,
  seasonMatchManOfTheMatchSchema,
} from "./seasonMatch.schema.js";

const objectId = "507f1f77bcf86cd799439011";
const otherObjectId = "507f1f77bcf86cd799439012";
const thirdObjectId = "507f1f77bcf86cd799439013";

const validFixture = {
  matchNumber: 1,
  roundNumber: 1,
  stage: "group",
  groupRef: objectId,
  kickoffAt: "2026-12-01T10:30:00.000Z",
  venueRef: objectId,
  homeSeasonTeamRef: otherObjectId,
  awaySeasonTeamRef: thirdObjectId,
};

const validCard = {
  seasonTeamRef: objectId,
  playerRef: otherObjectId,
  cardType: "yellow_card",
};

test("Man of the Match input requires valid Player and SeasonTeam references", () => {
  assert.equal(seasonMatchManOfTheMatchSchema.safeParse({ playerRef: otherObjectId, seasonTeamRef: objectId }).success, true);
  assert.equal(seasonMatchManOfTheMatchSchema.safeParse({ playerRef: "invalid", seasonTeamRef: objectId }).success, false);
  assert.equal(seasonMatchManOfTheMatchSchema.safeParse({ playerRef: otherObjectId, seasonTeamRef: objectId, teamId: thirdObjectId }).success, false);
});

test("regular penalty goals use the existing normal-goal schema with a penalty marker", () => {
  assert.equal(seasonGoalSchema.safeParse({
    scoringSeasonTeamRef: objectId,
    scorerPlayerRef: otherObjectId,
    goalType: "normal",
    isPenalty: true,
    period: "first_half",
    minute: 24,
    addedMinutes: 0,
  }).success, true);
});

test("saved and missed on-field penalty events accept only non-scoring outcomes", () => {
  const event = { seasonTeamRef: objectId, playerRef: otherObjectId, period: "second_half", minute: 57, addedMinutes: 0 };
  for (const result of ["saved", "missed"] as const) {
    assert.equal(onFieldPenaltyEventSchema.safeParse({ ...event, result }).success, true);
  }
  assert.equal(onFieldPenaltyEventSchema.safeParse({ ...event, result: "scored" }).success, false);
  assert.equal(onFieldPenaltyEventSchema.safeParse({ ...event, result: "saved", goalkeeperRef: otherObjectId }).success, false);
  assert.equal(onFieldPenaltyEventSchema.safeParse({ ...event, result: "missed", minute: 0 }).success, false);
});

test("match card schema accepts supported card types", () => {
  for (const cardType of [
    "yellow_card",
    "red_card",
    "second_yellow",
  ] as const) {
    assert.equal(
      seasonMatchCardSchema.safeParse({ ...validCard, cardType }).success,
      true,
    );
  }
});

test("match card schema rejects invalid references and unsupported card types", () => {
  assert.equal(
    seasonMatchCardSchema.safeParse({ ...validCard, playerRef: "invalid" })
      .success,
    false,
  );
  assert.equal(
    seasonMatchCardSchema.safeParse({ ...validCard, cardType: "blue_card" })
      .success,
    false,
  );
  assert.equal(
    seasonMatchCardSchema.safeParse({ ...validCard, extra: true }).success,
    false,
  );
});

test("match duration and tie-breaking rules enforce regular and Extra Time duration constraints", () => {
  for (const duration of [10, 30, 120])
    assert.equal(
      seasonMatchCreateSchema.safeParse({
        ...validFixture,
        matchDurationMinutes: duration,
      }).success,
      true,
    );
  for (const duration of [9, 11, 122, 30.5])
    assert.equal(
      seasonMatchCreateSchema.safeParse({
        ...validFixture,
        matchDurationMinutes: duration,
      }).success,
      false,
    );
  const tieBreakingRules = {
    extraTime: { isAllowed: true, durationMinutes: 2 },
    penaltyShootout: { isAllowed: false },
  };
  assert.equal(
    seasonMatchCreateSchema.safeParse({
      ...validFixture,
      stage: "final",
      groupRef: null,
      tieBreakingRules,
    }).success,
    true,
  );
  for (const duration of [0, 3, -2])
    assert.equal(
      seasonMatchCreateSchema.safeParse({
        ...validFixture,
        stage: "final",
        groupRef: null,
        tieBreakingRules: {
          ...tieBreakingRules,
          extraTime: { isAllowed: true, durationMinutes: duration },
        },
      }).success,
      false,
    );
});
test("goal and card event timing validates period, minute and added minutes", () => {
  const goal = {
    scoringSeasonTeamRef: objectId,
    scorerPlayerRef: otherObjectId,
    goalType: "normal",
  };
  assert.equal(
    seasonGoalSchema.safeParse({
      ...goal,
      period: "first_half",
      minute: 45,
      addedMinutes: 2,
    }).success,
    true,
  );
  assert.equal(
    seasonGoalSchema.safeParse({ ...goal, minute: 0 }).success,
    false,
  );
  assert.equal(
    seasonGoalSchema.safeParse({ ...goal, addedMinutes: -1 }).success,
    false,
  );
  assert.equal(
    seasonGoalSchema.safeParse({ ...goal, period: "break" }).success,
    false,
  );
  assert.equal(
    seasonMatchCardSchema.safeParse({
      ...validCard,
      period: "second_half",
      minute: 90,
      addedMinutes: 4,
    }).success,
    true,
  );
});
test("goal schema accepts a valid correction reason and rejects invalid reasons or unknown fields", () => {
  const goal = {
    scoringSeasonTeamRef: objectId,
    scorerPlayerRef: otherObjectId,
    goalType: "normal",
  };
  const result = seasonGoalSchema.safeParse({
    ...goal,
    reason: " Correct the recorded scorer ",
  });

  assert.equal(result.success, true);
  if (result.success)
    assert.equal(result.data.reason, "Correct the recorded scorer");

  assert.equal(
    seasonGoalSchema.safeParse({ ...goal, reason: "no" }).success,
    false,
  );
  assert.equal(
    seasonGoalSchema.safeParse({ ...goal, unexpected: true }).success,
    false,
  );
});
test("season match create schema accepts a valid group fixture", () => {
  assert.equal(seasonMatchCreateSchema.safeParse(validFixture).success, true);
});

test("season match create schema rejects missing group and duplicate teams", () => {
  const missingGroup = seasonMatchCreateSchema.safeParse({
    ...validFixture,
    groupRef: null,
  });
  assert.equal(missingGroup.success, false);
  if (!missingGroup.success) {
    assert.ok(
      missingGroup.error.issues.some((issue) => issue.path[0] === "groupRef"),
    );
  }

  const sameTeams = seasonMatchCreateSchema.safeParse({
    ...validFixture,
    homeSeasonTeamRef: otherObjectId,
    awaySeasonTeamRef: otherObjectId,
  });
  assert.equal(sameTeams.success, false);
  if (!sameTeams.success) {
    assert.ok(
      sameTeams.error.issues.some(
        (issue) => issue.path[0] === "awaySeasonTeamRef",
      ),
    );
  }
});

test("season match create schema validates identifiers, numbers, dates and strict payloads", () => {
  assert.equal(
    seasonMatchCreateSchema.safeParse({ ...validFixture, venueRef: "invalid" })
      .success,
    false,
  );
  assert.equal(
    seasonMatchCreateSchema.safeParse({ ...validFixture, matchNumber: 0 })
      .success,
    false,
  );
  assert.equal(
    seasonMatchCreateSchema.safeParse({ ...validFixture, roundNumber: 1.5 })
      .success,
    false,
  );
  assert.equal(
    seasonMatchCreateSchema.safeParse({
      ...validFixture,
      kickoffAt: "not-a-date",
    }).success,
    false,
  );
  assert.equal(
    seasonMatchCreateSchema.safeParse({ ...validFixture, unexpected: true })
      .success,
    false,
  );
});

test("season match create schema rejects a group reference for a knockout fixture", () => {
  const result = seasonMatchCreateSchema.safeParse({
    ...validFixture,
    stage: "final",
  });
  assert.equal(result.success, false);
  if (!result.success) {
    assert.ok(
      result.error.issues.some((issue) => issue.path[0] === "groupRef"),
    );
  }
});

test("season match update schema accepts valid partial updates", () => {
  assert.equal(
    seasonMatchUpdateSchema.safeParse({ notes: "Updated fixture notes" })
      .success,
    true,
  );
  assert.equal(
    seasonMatchUpdateSchema.safeParse({ venueRef: objectId }).success,
    true,
  );
});

test("season match update schema rejects empty and inconsistent updates", () => {
  assert.equal(seasonMatchUpdateSchema.safeParse({}).success, false);
  assert.equal(
    seasonMatchUpdateSchema.safeParse({ stage: "group", groupRef: null })
      .success,
    false,
  );
  assert.equal(
    seasonMatchUpdateSchema.safeParse({ stage: "final", groupRef: objectId })
      .success,
    false,
  );
  assert.equal(
    seasonMatchUpdateSchema.safeParse({
      homeSeasonTeamRef: otherObjectId,
      awaySeasonTeamRef: otherObjectId,
    }).success,
    false,
  );
});


test("Official Result accepts only non-negative whole-number adjustments", () => {
  const validDecision = resolveSeasonMatchSchema.safeParse({
    decision: "official_result",
    reason: "Committee verified the final official score",
    homeAdjustment: 0,
    awayAdjustment: 2,
  });
  assert.equal(validDecision.success, true);
  if (validDecision.success && validDecision.data.decision === "official_result") {
    assert.equal(validDecision.data.homeAdjustment, 0);
    assert.equal(validDecision.data.awayAdjustment, 2);
  }

  for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(resolveSeasonMatchSchema.safeParse({
      decision: "official_result",
      reason: "Invalid adjustment",
      homeAdjustment: value,
      awayAdjustment: 0,
    }).success, false);
  }
});


test("all match resolution decisions enforce a 200-character reason maximum", () => {
  const reason200 = "R".repeat(200);
  const reason201 = "R".repeat(201);
  const kickoffAt = "2026-12-15T12:00:00.000Z";
  const decisions = [
    { decision: "reschedule", kickoffAt, reason: reason200 },
    { decision: "resume", kickoffAt, reason: reason200 },
    { decision: "replay", kickoffAt, reason: reason200 },
    { decision: "official_result", reason: reason200 },
    { decision: "void", reason: reason200 },
  ] as const;
  for (const decision of decisions) {
    assert.equal(resolveSeasonMatchSchema.safeParse(decision).success, true);
    assert.equal(resolveSeasonMatchSchema.safeParse({ ...decision, reason: reason201 }).success, false);
  }
});


test("resume and replay accept optional kickoff times while reschedule requires one", () => {
  assert.equal(resolveSeasonMatchSchema.safeParse({ decision: "resume", reason: "Continue immediately" }).success, true);
  assert.equal(resolveSeasonMatchSchema.safeParse({ decision: "replay", reason: "Replay immediately" }).success, true);
  assert.equal(resolveSeasonMatchSchema.safeParse({ decision: "reschedule", reason: "New kickoff required" }).success, false);
  assert.equal(resolveSeasonMatchSchema.safeParse({
    decision: "resume", kickoffAt: "2026-12-20T12:00:00.000Z", reason: "Planned continuation",
  }).success, true);
});
