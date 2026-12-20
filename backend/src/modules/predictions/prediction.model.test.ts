import assert from "node:assert/strict";
import test from "node:test";
import { PredictionModel } from "./prediction.model.js";

test("prediction model enforces one prediction per user and match", () => {
  const unique = PredictionModel.schema.indexes().find(([keys, options]) =>
    keys.userRef === 1 && keys.matchRef === 1 && options.unique === true,
  );
  assert.ok(unique);
  assert.equal(unique?.[1].name, "one_prediction_per_user_match");
});

test("prediction scores and points fields have non-negative bounded schema validation", () => {
  const homeScore = PredictionModel.schema.path("predictedHomeScore");
  const awayScore = PredictionModel.schema.path("predictedAwayScore");
  const points = PredictionModel.schema.path("points");
  assert.ok(homeScore);
  assert.ok(awayScore);
  assert.ok(points);
  assert.equal(homeScore.options.min, 0);
  assert.equal(homeScore.options.max, 99);
  assert.equal(awayScore.options.min, 0);
  assert.equal(awayScore.options.max, 99);
  assert.equal(points.options.min, 0);
  assert.equal(points.options.max, 10);
});


test("prediction score source supports provisional live match scoring", () => {
  const scoreSource = PredictionModel.schema.path("scoreSource");
  assert.ok(scoreSource);
  assert.deepEqual(scoreSource.options.enum, ["live_match", "match", "official_result", null]);
});
