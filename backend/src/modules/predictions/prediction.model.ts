import { Schema, model } from "mongoose";
import type { PredictionFields } from "./prediction.types.js";

const scoreBreakdownSchema = new Schema({
  exactScoreCorrect: { type: Boolean, required: true },
  oneTeamScoreCorrect: { type: String, enum: ["home", "away", null], default: null },
  matchResultCorrect: { type: Boolean, required: true },
  goalDifferenceCorrect: { type: Boolean, required: true },
  exactScorePoints: { type: Number, min: 0, max: 5, required: true },
  oneTeamScorePoints: { type: Number, min: 0, max: 2, required: true },
  matchResultPoints: { type: Number, min: 0, max: 3, required: true },
  goalDifferencePoints: { type: Number, min: 0, max: 2, required: true },
  totalPoints: { type: Number, min: 0, max: 10, required: true },
}, { _id: false });

const schema = new Schema<PredictionFields>({
  userRef: { type: Schema.Types.ObjectId, ref: "User", required: true },
  seasonRef: { type: Schema.Types.ObjectId, ref: "Season", required: true },
  matchRef: { type: Schema.Types.ObjectId, ref: "SeasonMatch", required: true },
  predictedHomeScore: {
    type: Number, required: true, min: 0, max: 99,
    validate: { validator: Number.isSafeInteger, message: "Predicted home score must be a whole number" },
  },
  predictedAwayScore: {
    type: Number, required: true, min: 0, max: 99,
    validate: { validator: Number.isSafeInteger, message: "Predicted away score must be a whole number" },
  },
  points: { type: Number, min: 0, max: 10, default: null },
  scoreBreakdown: { type: scoreBreakdownSchema, default: null },
  scoreSource: { type: String, enum: ["live_match", "match", "official_result", null], default: null },
  resultFingerprint: { type: String, default: null },
  settledAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false });

schema.index({ userRef: 1, matchRef: 1 }, { unique: true, name: "one_prediction_per_user_match" });
schema.index({ seasonRef: 1, userRef: 1, createdAt: -1 }, { name: "season_user_submissions" });
schema.index({ seasonRef: 1, matchRef: 1 }, { name: "season_match_predictions" });
schema.index({ matchRef: 1, points: -1, createdAt: 1 }, { name: "match_prediction_results" });

export const PredictionModel = model<PredictionFields>("Prediction", schema);
