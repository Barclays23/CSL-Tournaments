import type { AuctionLifecycleStatus, SeasonAuctionSettings, SeasonMatchRules, SeasonPointsRules, SeasonStatus, SeasonTieBreaker, SeasonKnockoutStage, SeasonFixtureFormats } from "./season.types.js";
import type { Asset } from "../../shared/types/common.types.js";

export interface CreateSeasonDto {
  seasonNumber: number;
  name: string;
  year: number;
  startDate?: Date | null;
  endDate?: Date | null;
  timeZone?: "Asia/Kolkata";
  groupStageEnabled?: boolean;
  knockoutQualifiersPerGroup?: number;
  knockoutStages?: SeasonKnockoutStage[];
  thirdPlaceMatchEnabled?: boolean;
  homeAndAwayFixtures?: boolean;
  fixtureFormats?: SeasonFixtureFormats;
  auctionSettings: SeasonAuctionSettings;
  pointsRules?: SeasonPointsRules;
  standingsTieBreakers?: SeasonTieBreaker[];
  matchRules?: SeasonMatchRules;
}

export interface UpdateSeasonDto {
  seasonNumber?: number;
  name?: string;
  year?: number;
  startDate?: Date | null;
  endDate?: Date | null;
  timeZone?: "Asia/Kolkata";
  groupStageEnabled?: boolean;
  knockoutQualifiersPerGroup?: number;
  knockoutStages?: SeasonKnockoutStage[];
  thirdPlaceMatchEnabled?: boolean;
  homeAndAwayFixtures?: boolean;
  fixtureFormats?: SeasonFixtureFormats;
  auctionSettings?: Partial<SeasonAuctionSettings>;
  pointsRules?: Partial<SeasonPointsRules>;
  standingsTieBreakers?: SeasonTieBreaker[];
  matchRules?: Partial<Omit<SeasonMatchRules, "extraTime" | "penaltyShootout">> & {
    extraTime?: Partial<SeasonMatchRules["extraTime"]>;
    penaltyShootout?: Partial<SeasonMatchRules["penaltyShootout"]>;
  };
}

export interface RegisterSeasonTeamsDto { teamIds: string[]; }
export interface SeasonQueryDto { year?: number; status?: SeasonStatus; }
export interface SeasonLifecycleDto { status: "draft" | "upcoming" | "active"; }

export interface SeasonOrganizingClubResponseDto {
  organizingClubRef: string;
  clubNameSnapshot: string;
  clubLogoSnapshot: import("../../shared/types/common.types.js").Asset | null;
  isSelected: boolean;
  displayOrder: number;
}

export interface SeasonOrganizerUserPublicDto {
  _id: string;
  name: string;
  profilePic: Asset | null;
}

export interface SeasonOrganizerUserAdminDto extends SeasonOrganizerUserPublicDto {
  email: string;
  mobile: string | null;
}

export interface SeasonOrganizingCommitteeMemberResponseDto {
  committeeMemberRef: string;
  userRef: string;
  designation: string;
  isSelected: boolean;
  displayOrder: number;
  user: SeasonOrganizerUserPublicDto | null;
}

export interface SeasonOrganizersUpdateDto {
  reason?: string;
  organizingClubs?: Array<{ organizingClubRef: string; isSelected: boolean }>;
  organizingCommittee?: Array<{
    committeeMemberRef: string;
    isSelected?: boolean;
    designation?: string;
  }>;
  addOrganizingClubRefs?: string[];
  addOrganizingCommitteeRefs?: string[];
}

export interface SeasonOrganizerAuditChangeResponseDto {
  organizerType: "club" | "committee";
  organizerRef: string;
  labelSnapshot: string;
  previousIsSelected: boolean;
  nextIsSelected: boolean;
}

export interface SeasonOrganizerAuditEntryResponseDto {
  actorRef: string;
  actorName: string | null;
  reason: string;
  changedAt: string;
  changes: SeasonOrganizerAuditChangeResponseDto[];
}

export interface SeasonOrganizerManagementResponseDto {
  season: { _id: string; name: string; status: SeasonStatus };
  organizerAuditHistory: SeasonOrganizerAuditEntryResponseDto[];
  organizingClubs: SeasonOrganizingClubResponseDto[];
  organizingCommittee: Array<SeasonOrganizingCommitteeMemberResponseDto & {
    user: SeasonOrganizerUserAdminDto | null;
  }>;
  availableOrganizingClubs: Array<{
    _id: string;
    name: string;
    logo: Asset | null;
    displayOrder: number;
  }>;
  availableOrganizingCommittee: Array<{
    committeeMemberRef: string;
    userRef: string;
    designation: string;
    displayOrder: number;
    user: SeasonOrganizerUserAdminDto | null;
  }>;
}

export interface SeasonResponseDto {
  _id: string;
  seasonNumber: number;
  name: string;
  year: number;
  startDate: string | null;
  endDate: string | null;
  timeZone: "Asia/Kolkata";
  groupStageEnabled: boolean;
  isGroupStageCompleted: boolean;
  knockoutQualifiersPerGroup: number;
  knockoutStages: SeasonKnockoutStage[];
  thirdPlaceMatchEnabled: boolean;
  homeAndAwayFixtures: boolean;
  fixtureFormats: SeasonFixtureFormats;
  status: SeasonStatus;
  historyCompleteness: import("./season.types.js").SeasonHistoryCompleteness;
  organizingClubs: SeasonOrganizingClubResponseDto[];
  organizingCommittee: SeasonOrganizingCommitteeMemberResponseDto[];
  auctionSettings: SeasonAuctionSettings | null;
  auctionLifecycleStatus: AuctionLifecycleStatus;
  pointsRules: SeasonPointsRules | null;
  standingsTieBreakers: SeasonTieBreaker[] | null;
  matchRules: SeasonMatchRules | null;
  createdAt: string;
  updatedAt: string;
}
