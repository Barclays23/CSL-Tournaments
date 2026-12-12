import { Schema, model } from "mongoose";
import type { VenueFields } from "./venue.types.js";

const venueImageSchema = new Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
  },
  { _id: false },
);

const venueSchema = new Schema<VenueFields>({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  normalizedName: { type: String, required: true, select: false },
  location: { type: String, default: null, trim: true, maxlength: 160 },
  notes: { type: String, default: null, trim: true, maxlength: 500 },
  image: { type: venueImageSchema, default: null },
  status: { type: String, enum: ["active", "inactive"], default: "active", required: true },
}, { timestamps: true, versionKey: false, collection: "venues" });

venueSchema.index({ normalizedName: 1 }, { unique: true });
venueSchema.index({ status: 1, name: 1 });
venueSchema.index({ "image.publicId": 1 }, { sparse: true });

export const VenueModel = model<VenueFields>("Venue", venueSchema);
