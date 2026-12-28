import type { Asset } from "@/types/api.types";
import type { SeasonBriefDto, SeasonTeamBriefDto, SeasonPlayerPosition, AuctionLotStatus } from "@/types/season.types";
import type { SeasonMatchStage, SeasonMatchStatus } from "@/types/seasonMatch.types";

export interface SeasonStandingRow {
  position: number;
  team: SeasonTeamBriefDto;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsScored: number;
  goalsConceded: number;
  goalDifference: number;
  points: number;
  fairPlayScore: number;
  qualified: boolean;
}

export interface SeasonGroupStanding {
  groupRef: string | null;
  groupName: string;
  rows: SeasonStandingRow[];
}

export interface SeasonDisciplineRankingRow {
  rank: number;
  team: SeasonTeamBriefDto;
  yellowCards: number;
  secondYellowCards: number;
  directRedCards: number;
  yellowCardPoints: number;
  secondYellowPoints: number;
  directRedCardPoints: number;
  seasonDisciplineScore: number;
}
export interface SeasonDisciplineRankingGroup {
  groupRef: string | null;
  groupName: string;
  rows: SeasonDisciplineRankingRow[];
}
export interface SeasonDisciplineRankings {
  summary: { participatingTeams: number; totalRecordedCards: number; lowestDisciplineScore: number | null };
  groups: SeasonDisciplineRankingGroup[];
}
export interface SeasonStandings {
  season: SeasonBriefDto;
  groups: SeasonGroupStanding[];
  disciplineRankings: SeasonDisciplineRankings;
}

export interface SeasonTopScorer {
  rank: number;
  player: { _id: string; name: string; profilePic: Asset | null };
  team: SeasonTeamBriefDto | null;
  position: SeasonPlayerPosition | null;
  jerseyNo: number | null;
  goals: number;
}

export interface SeasonTopScorers {
  season: SeasonBriefDto;
  items: SeasonTopScorer[];
}

export interface SeasonFixture {
  _id: string;
  matchNumber: number;
  stage: SeasonMatchStage;
  kickoffAt: string;
  status: SeasonMatchStatus;
  home: SeasonTeamBriefDto;
  away: SeasonTeamBriefDto;
  homeScore: number;
  awayScore: number;
  winnerSeasonTeamRef: string | null;
  penaltyShootout: { homeTeamScore: number; awayTeamScore: number; status: "pending" | "completed" } | null;
}

export interface SeasonManOfTheMatchHonour {
  _id: string;
  matchNumber: number;
  stage: SeasonMatchStage;
  kickoffAt: string;
  season: import("@/types/season.types").SeasonBriefDto;
  team: import("@/types/season.types").SeasonTeamBriefDto;
  opponent: import("@/types/season.types").SeasonTeamBriefDto | null;
  player: { _id: string; name: string; profilePic: Asset | null };
}

export interface SeasonTeamDashboard {
  participates: boolean;
  season: SeasonBriefDto;
  team: { _id: string; name: string; logo: Asset | null };
  seasonTeam: SeasonTeamBriefDto | null;
  managers: Array<{ _id: string; name: string; role: string | null; profilePic: Asset | null }>;
  squad: Array<{
    auctionLotId: string;
    player: { _id: string; name: string; profilePic: Asset | null };
    position: SeasonPlayerPosition;
    jerseyNo: number | null;
    purchasePrice: number | null;
    isIconPlayer: boolean;
    isGoalkeeper: boolean;
    auctionStatus: "sold" | "withdrawn";
  }>;
  stats: {
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goalsScored: number;
    goalsConceded: number;
    goalDifference: number;
    cleanSheets: number;
    topScorer: { player: { _id: string; name: string; profilePic: Asset | null }; goals: number } | null;
    topScorers: Array<{
      rank: number;
      player: { _id: string; name: string; profilePic: Asset | null };
      goals: number;
    }>;
  };
  recentFixtures: SeasonFixture[];
  upcomingFixtures: SeasonFixture[];
  manOfTheMatchAwards?: SeasonManOfTheMatchHonour[];
}

export interface PlayerHistory {
  player: {
    _id: string;
    name: string;
    profilePic: Asset | null;
    status: "active" | "inactive";
  };
  currentSeason: SeasonBriefDto | null;
  currentSeasonTeam: {
    seasonTeamId: string;
    team: SeasonTeamBriefDto;
    position: SeasonPlayerPosition;
    jerseyNo: number | null;
    purchasePrice: number | null;
    isIconPlayer: boolean;
    isGoalkeeper: boolean;
  } | null;
  auctionHistory: Array<{
    season: SeasonBriefDto;
    status: AuctionLotStatus;
    team: SeasonTeamBriefDto | null;
    position: SeasonPlayerPosition;
    jerseyNo: number | null;
    purchasePrice: number | null;
    isIconPlayer: boolean;
    isGoalkeeper: boolean;
    soldAt: string | null;
  }>;
  teamMovementHistory: Array<{
    season: SeasonBriefDto;
    status: AuctionLotStatus;
    team: SeasonTeamBriefDto | null;
    position: SeasonPlayerPosition;
    jerseyNo: number | null;
    purchasePrice: number | null;
    isIconPlayer: boolean;
    isGoalkeeper: boolean;
    soldAt: string | null;
  }>;
  goalHistory: Array<{ season: SeasonBriefDto; goals: number }>;
  totalNormalGoals: number;
  manOfTheMatchAwards?: SeasonManOfTheMatchHonour[];
}
