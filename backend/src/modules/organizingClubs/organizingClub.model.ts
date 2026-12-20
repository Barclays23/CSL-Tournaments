import { Schema, model } from "mongoose";
import type { Asset } from "../../shared/types/common.types.js";
import type { OrganizingClubFields } from "./organizingClub.types.js";

const assetSchema = new Schema<Asset>({
  url: { type: String, required: true },
  publicId: { type: String, required: true },
}, { _id: false });

const organizingClubSchema = new Schema<OrganizingClubFields>({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  logo: { type: assetSchema, default: null },
  description: { type: String, default: null, trim: true, maxlength: 1000 },
  website: { type: String, default: null, trim: true },
  email: { type: String, default: null, lowercase: true, trim: true },
  mobile: { type: String, default: null, trim: true },
  address: { type: String, default: null, trim: true, maxlength: 500 },
  displayOrder: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ["active", "inactive"], default: "active", required: true },
  notes: { type: String, default: null, trim: true, maxlength: 1000 },
}, { timestamps: true, versionKey: false });

organizingClubSchema.index({ status: 1, displayOrder: 1, name: 1 });
organizingClubSchema.index({ name: 1 });

export const OrganizingClubModel = model<OrganizingClubFields>(
  "OrganizingClub",
  organizingClubSchema,
  "OrganizingClubs",
);
