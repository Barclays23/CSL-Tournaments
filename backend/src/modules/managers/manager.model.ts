import { Schema, model } from "mongoose";
import type { Asset } from "../../shared/types/common.types.js";
import type { ManagerFields } from "./manager.types.js";

const assetSchema = new Schema<Asset>({
  url: { type: String, required: true },
  publicId: { type: String, required: true },
}, { _id: false });

const managerSchema = new Schema<ManagerFields>({
  name: { type: String, required: true, trim: true },
  mobile: { type: String, required: true, trim: true, unique: true },
  email: { type: String, default: null, lowercase: true, trim: true },
  dateOfBirth: { type: Date, default: null },
  role: { type: String, default: null, trim: true },
  profilePic: { type: assetSchema, default: null },
  defaultTeamRef: { type: Schema.Types.ObjectId, ref: "Team", default: null, index: true },
  status: { type: String, enum: ["active", "inactive"], default: "active" },
}, { timestamps: true });

managerSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: "string" } } },
);

export type ManagerRecord = ManagerFields;
export const ManagerModel = model<ManagerFields>("Manager", managerSchema);
