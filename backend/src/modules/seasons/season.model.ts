import { Schema, model } from "mongoose";
import type { SeasonFields } from "./season.types.js";

const auctionSettingsSchema = new Schema({
  currency: { type: String, enum: ["INR"], default: "INR", required: true },
  budgetPerTeam: { type: Number, required: true, min: 0 },
  playersCount: { type: Number, required: true, min: 1 },
  seasonTeamCount: { type: Number, required: true, min: 2 },
  teamSquadSize: { type: Number, required: true, min: 1 },
  iconPlayerLimit: { type: Number, required: true, min: 0 },
  goalkeeperLimit: { type: Number, required: true, min: 0 },
}, { _id: false });

const pointsRulesSchema = new Schema({
  win: { type: Number, required: true, min: 0 },
  draw: { type: Number, required: true, min: 0 },
  loss: { type: Number, required: true, min: 0 },
}, { _id: false });

const extraTimeDefaultsSchema = new Schema({
  isAllowedByDefault: { type: Boolean, required: true },
  defaultDurationMinutes: { type: Number, required: true, validate: { validator: (value: number) => Number.isInteger(value) && value > 0 && value % 2 === 0, message: "Extra Time duration must be a positive even number of minutes" } },
}, { _id: false });
const penaltyShootoutDefaultsSchema = new Schema({
  isAllowedByDefault: { type: Boolean, required: true },
}, { _id: false });
const matchRulesSchema = new Schema({
  defaultMatchDurationMinutes: { type: Number, required: true, min: 10, max: 120, validate: { validator: (value: number) => Number.isInteger(value) && value % 2 === 0, message: "Regular match duration must be an even integer from 10 to 120 minutes" } },
  extraTime: { type: extraTimeDefaultsSchema, required: true },
  penaltyShootout: { type: penaltyShootoutDefaultsSchema, required: true },
  shootoutCountsForMatchScore: { type: Boolean, default: false, immutable: true },
  shootoutCountsForPlayerGoals: { type: Boolean, default: false, immutable: true },
}, { _id: false });

const fixtureFormatsSchema = new Schema({
  groupStage: { type: String, enum: ["single_leg", "two_leg"], required: true },
  knockoutStages: {
    round_of_16: { type: String, enum: ["single_leg", "two_leg"] },
    quarter_final: { type: String, enum: ["single_leg", "two_leg"] },
    semi_final: { type: String, enum: ["single_leg", "two_leg"] },
    final: { type: String, enum: ["single_leg", "two_leg"] },
  },
  thirdPlace: { type: String, enum: ["single_leg", "two_leg"], default: "single_leg" },
}, { _id: false });

const seasonOrganizingClubLogoSchema = new Schema({
  url: { type: String, required: true },
  publicId: { type: String, required: true },
}, { _id: false });

const seasonOrganizingClubSchema = new Schema({
  organizingClubRef: { type: Schema.Types.ObjectId, ref: "OrganizingClub", required: true },
  clubNameSnapshot: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  clubLogoSnapshot: { type: seasonOrganizingClubLogoSchema, default: null },
  isSelected: { type: Boolean, default: true, required: true },
  displayOrder: { type: Number, required: true, min: 0 },
}, { _id: false });

const seasonOrganizingCommitteeSchema = new Schema({
  committeeMemberRef: { type: Schema.Types.ObjectId, ref: "OrganizingCommittee", required: true },
  userRef: { type: Schema.Types.ObjectId, ref: "User", required: true },
  designation: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  isSelected: { type: Boolean, default: true, required: true },
  displayOrder: { type: Number, required: true, min: 0 },
}, { _id: false });

const seasonOrganizerAuditChangeSchema = new Schema({
  organizerType: { type: String, enum: ["club", "committee"], required: true },
  organizerRef: { type: Schema.Types.ObjectId, required: true },
  labelSnapshot: { type: String, required: true, trim: true, maxlength: 100 },
  previousIsSelected: { type: Boolean, required: true },
  nextIsSelected: { type: Boolean, required: true },
}, { _id: false });
const seasonOrganizerAuditEntrySchema = new Schema({
  actorRef: { type: Schema.Types.ObjectId, ref: "User", required: true },
  reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 500 },
  changedAt: { type: Date, required: true },
  changes: { type: [seasonOrganizerAuditChangeSchema], required: true, validate: (items: unknown[]) => items.length > 0 },
}, { _id: false });

const seasonSchema = new Schema<SeasonFields>({
  seasonNumber: { type: Number, required: true, min: 1, validate: { validator: Number.isInteger, message: "Season number must be a positive integer" } },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  normalizedName: { type: String, required: true, select: false },
  year: { type: Number, required: true, min: 2000, max: 2200, validate: { validator: Number.isInteger, message: "Season year must be an integer" } },
  startDate: { type: Date, default: null },
  endDate: { type: Date, default: null },
  timeZone: { type: String, enum: ["Asia/Kolkata"], default: "Asia/Kolkata", required: true },
  groupStageEnabled: { type: Boolean, default: true, required: true },
  isGroupStageCompleted: { type: Boolean, default: false, required: true },
  knockoutQualifiersPerGroup: { type: Number, min: 1, max: 64, default: 1, required: true },
  knockoutStages: { type: [{ type: String, enum: ["round_of_16", "quarter_final", "semi_final", "final"] }], default: ["round_of_16", "quarter_final", "semi_final", "final"], required: true },
  thirdPlaceMatchEnabled: { type: Boolean, default: true, required: true },
  homeAndAwayFixtures: { type: Boolean, default: false, required: true },
  fixtureFormats: { type: fixtureFormatsSchema, default: undefined },
  organizingClubs: {
    type: [seasonOrganizingClubSchema],
    default: [],
    validate: {
      validator: (items: Array<{ organizingClubRef: unknown }>) => new Set(items.map((item) => String(item.organizingClubRef))).size === items.length,
      message: "A season cannot contain the same organizing club more than once",
    },
  },
  organizingCommittee: {
    type: [seasonOrganizingCommitteeSchema],
    default: [],
    validate: {
      validator: (items: Array<{ committeeMemberRef: unknown; userRef: unknown }>) =>
        new Set(items.map((item) => String(item.committeeMemberRef))).size === items.length
        && new Set(items.map((item) => String(item.userRef))).size === items.length,
      message: "A season cannot contain duplicate organizing committee members or Users",
    },
  },
  organizerAuditHistory: { type: [seasonOrganizerAuditEntrySchema], default: [] },
  status: { type: String, enum: ["draft", "upcoming", "active", "completed", "archived"], default: "draft", required: true },
  historyCompleteness: { type: String, enum: ["not_applicable", "metadata_only", "partial", "full"], default: "not_applicable", required: true },
  auctionSettings: { type: auctionSettingsSchema, default: null },
  auctionLifecycleStatus: { type: String, enum: ["not_started", "in_progress", "completed"], default: "not_started", required: true },
  pointsRules: { type: pointsRulesSchema, default: null },
  standingsTieBreakers: { type: [{ type: String, enum: ["points", "goalDifference", "goalsScored", "fairPlayScore", "teamNameAsc"] }], default: null },
  matchRules: { type: matchRulesSchema, default: null },
  auctionRevision: { type: Number, default: 0, select: false },
  matchOperationRevision: { type: Number, default: 0, select: false },
}, { timestamps: true, versionKey: false });

seasonSchema.index({ seasonNumber: 1 }, { unique: true });
seasonSchema.index({ normalizedName: 1 }, {
  unique: true,
  partialFilterExpression: { normalizedName: { $type: "string" } },
});
seasonSchema.index({ status: 1 }, {
  unique: true,
  partialFilterExpression: { status: "active" },
});
seasonSchema.index({ year: 1, status: 1 });

export const SeasonModel = model<SeasonFields>("Season", seasonSchema);
