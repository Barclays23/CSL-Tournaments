import type { Types } from "mongoose";
import type { Asset } from "../../shared/types/common.types.js";

export type SeasonStatus = "draft" | "upcoming" | "active" | "completed" | "archived";
export type SeasonHistoryCompleteness = "not_applicable" | "metadata_only" | "partial" | "full";
export type AuctionLifecycleStatus = "not_started" | "in_progress" | "completed";
export type SeasonPlayerPosition = "goalkeeper" | "defender" | "midfielder" | "forward";
export type SeasonTieBreaker = "points" | "goalDifference" | "goalsScored" | "fairPlayScore" | "teamNameAsc";
export type SeasonKnockoutStage = "round_of_16" | "quarter_final" | "semi_final" | "final";
export type SeasonFixtureLegFormat = "single_leg" | "two_leg";
export interface SeasonFixtureFormats {
  groupStage: SeasonFixtureLegFormat;
  knockoutStages: Partial<Record<SeasonKnockoutStage, SeasonFixtureLegFormat>>;
  thirdPlace: SeasonFixtureLegFormat;
}
export function getSeasonFixtureFormats(formats: Partial<SeasonFixtureFormats> | null | undefined, legacyHomeAndAway = false): SeasonFixtureFormats {
  const configuredGroupStage = formats?.groupStage;
  const configuredThirdPlace = formats?.thirdPlace;
  const knockoutStages: Partial<Record<SeasonKnockoutStage, SeasonFixtureLegFormat>> = {};

  for (const stage of ["round_of_16", "quarter_final", "semi_final", "final"] as const) {
    const format = formats?.knockoutStages?.[stage];
    if (format === "single_leg" || format === "two_leg") knockoutStages[stage] = format;
  }

  return {
    groupStage: configuredGroupStage === "single_leg" || configuredGroupStage === "two_leg"
      ? configuredGroupStage
      : legacyHomeAndAway ? "two_leg" : "single_leg",
    knockoutStages,
    thirdPlace: configuredThirdPlace === "single_leg" || configuredThirdPlace === "two_leg"
      ? configuredThirdPlace
      : "single_leg",
  };
}

export interface SeasonAuctionSettings {
  currency: "INR";
  budgetPerTeam: number;
  playersCount: number;
  seasonTeamCount: number;
  teamSquadSize: number;
  iconPlayerLimit: number;
  goalkeeperLimit: number;
}

export interface SeasonPointsRules { win: number; draw: number; loss: number; }
export interface SeasonExtraTimeDefaults { isAllowedByDefault: boolean; defaultDurationMinutes: number; }
export interface SeasonPenaltyShootoutDefaults { isAllowedByDefault: boolean; }
export interface SeasonMatchRules {
  defaultMatchDurationMinutes: number;
  extraTime: SeasonExtraTimeDefaults;
  penaltyShootout: SeasonPenaltyShootoutDefaults;
  shootoutCountsForMatchScore: false;
  shootoutCountsForPlayerGoals: false;
}

export interface SeasonOrganizingClub {
  organizingClubRef: Types.ObjectId;
  clubNameSnapshot: string;
  clubLogoSnapshot: Asset | null;
  isSelected: boolean;
  displayOrder: number;
}

export interface SeasonCommitteeUserPreview {
  _id: Types.ObjectId;
  name: string;
  profilePic: Asset | null;
}

export interface SeasonOrganizingCommitteeMember {
  committeeMemberRef: Types.ObjectId;
  userRef: Types.ObjectId;
  designation: string;
  isSelected: boolean;
  displayOrder: number;
  /** Populated from Users for public display only; never persisted in the Season document. */
  user?: SeasonCommitteeUserPreview | null;
}

export interface SeasonOrganizerAuditChange {
  organizerType: "club" | "committee";
  organizerRef: Types.ObjectId;
  labelSnapshot: string;
  previousIsSelected: boolean;
  nextIsSelected: boolean;
}

export interface SeasonOrganizerAuditEntry {
  actorRef: Types.ObjectId;
  reason: string;
  changedAt: Date;
  changes: SeasonOrganizerAuditChange[];
}

export interface SeasonFields {
  seasonNumber: number;
  name: string;
  normalizedName: string;
  year: number;
  startDate: Date | null;
  endDate: Date | null;
  timeZone: "Asia/Kolkata";
  groupStageEnabled: boolean;
  isGroupStageCompleted: boolean;
  knockoutQualifiersPerGroup: number;
  knockoutStages?: SeasonKnockoutStage[];
  thirdPlaceMatchEnabled?: boolean;
  homeAndAwayFixtures: boolean;
  fixtureFormats?: SeasonFixtureFormats;
  status: SeasonStatus;
  historyCompleteness: SeasonHistoryCompleteness;
  organizingClubs?: SeasonOrganizingClub[];
  organizingCommittee?: SeasonOrganizingCommitteeMember[];
  organizerAuditHistory?: SeasonOrganizerAuditEntry[];
  auctionSettings: SeasonAuctionSettings | null;
  auctionLifecycleStatus: AuctionLifecycleStatus;
  pointsRules: SeasonPointsRules | null;
  standingsTieBreakers: SeasonTieBreaker[] | null;
  matchRules: SeasonMatchRules | null;
  auctionRevision: number;
  matchOperationRevision?: number;
}

export interface SeasonEntity extends SeasonFields {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface SeasonListFilter {
  year?: number;
  status?: SeasonStatus;
}

export type { ISeasonRepository, ISeasonService, ISeasonController } from "./season.interfaces.js";
export type { CreateSeasonDto, UpdateSeasonDto, SeasonQueryDto, SeasonResponseDto, SeasonLifecycleDto } from "./season.dto.js";
