import { Schema, model } from "mongoose";
import type { OrganizingCommitteeFields } from "./organizingCommittee.types.js";

const organizingCommitteeSchema = new Schema<OrganizingCommitteeFields>({
  userRef: { type: Schema.Types.ObjectId, ref: "User", required: true },
  designation: { type: String, required: true, trim: true, minlength: 2, maxlength: 80, default: "Committee Member" },
  displayOrder: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ["active", "inactive"], default: "active", required: true },
  notes: { type: String, default: null, trim: true, maxlength: 1000 },
}, { timestamps: true, versionKey: false });

organizingCommitteeSchema.index({ userRef: 1 }, { unique: true });
organizingCommitteeSchema.index({ status: 1, displayOrder: 1, designation: 1 });

export const OrganizingCommitteeModel = model<OrganizingCommitteeFields>(
  "OrganizingCommittee",
  organizingCommitteeSchema,
  "OrganizingCommittee",
);
