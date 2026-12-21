import type { Asset } from "@/types/api.types";

export type SeasonKnockoutStage = "round_of_16" | "quarter_final" | "semi_final" | "final";
export type SeasonFixtureLegFormat = "single_leg" | "two_leg";
export interface SeasonFixtureFormats {
  groupStage: SeasonFixtureLegFormat;
  knockoutStages: Partial<Record<SeasonKnockoutStage, SeasonFixtureLegFormat>>;
  thirdPlace: SeasonFixtureLegFormat;
}
export type SeasonStatus = "draft" | "upcoming" | "active" | "completed" | "archived";
export type SeasonTieBreaker = "points" | "goalDifference" | "goalsScored" | "fairPlayScore" | "teamNameAsc";
export type AuctionLifecycleStatus = "not_started" | "in_progress" | "completed";
export type SeasonPlayerPosition = "goalkeeper" | "defender" | "midfielder" | "forward";
export type AuctionLotStatus = "pending" | "sold" | "unsold" | "withdrawn";
export type SeasonTeamStatus = "registered" | "active" | "withdrawn" | "eliminated" | "completed";

export interface SeasonAuctionSettings {
  currency: "INR";
  budgetPerTeam: number;
  playersCount: number;
  seasonTeamCount: number;
  teamSquadSize: number;
  iconPlayerLimit: number;
  goalkeeperLimit: number;
}

export interface SeasonMatchDefaults {defaultMatchDurationMinutes:number;extraTime:{isAllowedByDefault:boolean;defaultDurationMinutes:number};penaltyShootout:{isAllowedByDefault:boolean};shootoutCountsForMatchScore:false;shootoutCountsForPlayerGoals:false;}

export interface SeasonOrganizingClub {
  organizingClubRef: string;
  clubNameSnapshot: string;
  clubLogoSnapshot: Asset | null;
  isSelected: boolean;
  displayOrder: number;
}

export interface SeasonOrganizerPublicUser {
  _id: string;
  name: string;
  profilePic: Asset | null;
}
export interface SeasonOrganizerAdminUser extends SeasonOrganizerPublicUser {
  email: string;
  mobile: string | null;
}
export interface SeasonOrganizingCommitteeMember {
  committeeMemberRef: string;
  userRef: string;
  designation: string;
  isSelected: boolean;
  displayOrder: number;
  user?: SeasonOrganizerPublicUser | null;
}
export interface SeasonOrganizersUpdateInput {
  reason?: string;
  organizingClubs?: Array<{ organizingClubRef: string; isSelected: boolean }>;
  organizingCommittee?: Array<{ committeeMemberRef: string; isSelected?: boolean; designation?: string }>;
  addOrganizingClubRefs?: string[];
  addOrganizingCommitteeRefs?: string[];
}
export interface SeasonOrganizerAuditChange {
  organizerType: "club" | "committee";
  organizerRef: string;
  labelSnapshot: string;
  previousIsSelected: boolean;
  nextIsSelected: boolean;
}
export interface SeasonOrganizerAuditEntry {
  actorRef: string;
  actorName: string | null;
  reason: string;
  changedAt: string;
  changes: SeasonOrganizerAuditChange[];
}
export interface SeasonOrganizerManagement {
  organizerAuditHistory: SeasonOrganizerAuditEntry[];
  season: { _id: string; name: string; status: SeasonStatus };
  organizingClubs: SeasonOrganizingClub[];
  organizingCommittee: Array<SeasonOrganizingCommitteeMember & { user: SeasonOrganizerAdminUser | null }>;
  availableOrganizingClubs: Array<{ _id: string; name: string; logo: Asset | null; displayOrder: number }>;
  availableOrganizingCommittee: Array<{
    committeeMemberRef: string;
    userRef: string;
    designation: string;
    displayOrder: number;
    user: SeasonOrganizerAdminUser | null;
  }>;
}

export interface Season {
  _id: string;
  seasonNumber: number;
  name: string;
  year: number;
  startDate: string | null;
  endDate: string | null;
  timeZone: "Asia/Kolkata";
  status: SeasonStatus;
  groupStageEnabled?: boolean;
  isGroupStageCompleted?: boolean;
  knockoutQualifiersPerGroup?: number;
  knockoutStages?: SeasonKnockoutStage[];
  thirdPlaceMatchEnabled?: boolean;
  homeAndAwayFixtures?: boolean;
  fixtureFormats?: SeasonFixtureFormats;
  historyCompleteness?: "not_applicable" | "metadata_only" | "partial" | "full";
  pointsRules?: { win: number; draw: number; loss: number } | null;
  standingsTieBreakers?: SeasonTieBreaker[] | null;
  matchRules?:SeasonMatchDefaults|null;
  organizingClubs?: SeasonOrganizingClub[];
  organizingCommittee?: SeasonOrganizingCommitteeMember[];
  auctionSettings: SeasonAuctionSettings | null;
  auctionLifecycleStatus: AuctionLifecycleStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SeasonWrite {
  seasonNumber: number;
  name: string;
  year: number;
  startDate?: string | null;
  endDate?: string | null;
  timeZone?: "Asia/Kolkata";
  groupStageEnabled?: boolean;
  knockoutQualifiersPerGroup?: number;
  knockoutStages?: SeasonKnockoutStage[];
  thirdPlaceMatchEnabled?: boolean;
  homeAndAwayFixtures?: boolean;
  fixtureFormats?: SeasonFixtureFormats;
  auctionSettings: SeasonAuctionSettings;
  pointsRules?: { win: number; draw: number; loss: number };
  standingsTieBreakers?: SeasonTieBreaker[];
  matchRules?:SeasonMatchDefaults;
}

export type SeasonPatch=Omit<Partial<SeasonWrite>,"matchRules">&{auctionSettings?:Partial<SeasonAuctionSettings>;pointsRules?:Partial<{win:number;draw:number;loss:number}>;matchRules?:Partial<Omit<SeasonMatchDefaults,"extraTime"|"penaltyShootout">>&{extraTime?:Partial<SeasonMatchDefaults["extraTime"]>;penaltyShootout?:Partial<SeasonMatchDefaults["penaltyShootout"]>};};

export interface AuctionTeamRef {
  _id: string;
  displayName: string;
  team: { _id: string; name: string; shortName: string | null; logo: Asset | null } | null;
}

export interface AuctionPlayerRef {
  _id: string;
  name: string;
  profilePic: Asset | null;
}

export interface AuctionLot {
  _id: string;
  seasonRef: string;
  seasonTeamRef: string | AuctionTeamRef | null;
  playerRef: string | AuctionPlayerRef;
  lotNumber: number | null;
  auctionStatus: AuctionLotStatus;
  purchasePrice: number | null;
  playerPosition: SeasonPlayerPosition;
  isIconPlayer: boolean;
  isGoalkeeper: boolean;
  jerseyNo: number | null;
  nominatedAt: string | null;
  soldAt: string | null;
}

export interface AuctionLotsQuery {
  seasonId: string;
  page?: number;
  limit?: number;
  seasonTeamId?: string;
  playerName?: string;
  playerPosition?: SeasonPlayerPosition;
  auctionStatus?: AuctionLotStatus;
  isIconPlayer?: boolean;
  isGoalkeeper?: boolean;
}

export interface UpdateAuctionLotInput {
  auctionStatus: AuctionLotStatus;
  seasonTeamId?: string | null;
  purchasePrice?: number | null;
  playerPosition?: SeasonPlayerPosition;
  isIconPlayer?: boolean;
  isGoalkeeper?: boolean;
}

export interface NominatePlayerInput {
  seasonId: string;
  playerId: string;
  playerPosition: SeasonPlayerPosition;
  isIconPlayer: boolean;
  isGoalkeeper?: boolean;
}

export interface AuctionTeamSummary {
  seasonTeamId: string;
  teamId: string;
  displayName: string;
  logoSnapshot: Asset | null;
  status: SeasonTeamStatus;
  budget: number;
  playersSigned: number;
  remainingSlots: number;
  totalSpent: number;
  balance: number;
  averagePrice: number;
  iconCount: number;
  goalkeeperCount: number;
  lots: AuctionLot[];
}

export interface AuctionSummary {
  season: {
    _id: string;
    name: string;
    year: number;
    status: SeasonStatus;
    auctionSettings: SeasonAuctionSettings;
    auctionLifecycleStatus: AuctionLifecycleStatus;
  };
  totals: {
    participatingTeams: number;
    lots: number;
    sold: number;
    pending: number;
    unsold: number;
    withdrawn: number;
    totalSoldValue: number;
    nominatedIconPlayers: number;
    nominatedGoalkeepers: number;
  };
  nominatedPlayerIds: string[];
  teams: AuctionTeamSummary[];
}

export interface SeasonTeamJerseyNumberChange {
  auctionLotId: string;
  jerseyNo: number | null;
}

export interface SeasonTeam {
  _id: string;
  seasonRef: string;
  teamRef: string;
  displayName: string;
  logoSnapshot: Asset | null;
  groupRef: string | null;
  managerRefs: string[];
  playersCount: number;
  status: SeasonTeamStatus;
  participationHistory?: Array<{fromStatus:string;toStatus:string;reason:string;changedAt:string}>;
  team: { _id: string; name: string; shortName: string | null; logo: Asset | null } | null;
  group: { _id: string; groupName: string; displayOrder: number } | null;
  managers: Array<{ _id: string; name: string; role: string | null; profilePic: Asset | null }>;
}

export interface SeasonBriefDto {
  _id: string;
  name: string;
  seasonNumber: number;
  year: number;
  status: SeasonStatus;
  groupStageEnabled?: boolean;
  isGroupStageCompleted?: boolean;
  knockoutQualifiersPerGroup?: number;
}

export interface SeasonTeamBriefDto {
  _id: string;
  teamId: string;
  displayName: string;
  shortName: string | null;
  logo: Asset | null;
  groupRef: string | null;
  groupName: string | null;
}
