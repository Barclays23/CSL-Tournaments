import type { Asset } from "../../shared/types/common.types.js";
import type { SeasonMatchStage, SeasonMatchStatus } from "../matches/seasonMatch.types.js";
import type { FairPlayCardCounts } from "./fairPlayScoring.js";

export type HeadToHeadOutcome = "W" | "D" | "L";
export type HeadToHeadDecidingMethod = "regular_time" | "extra_time" | "penalty_shootout" | "toss" | "official_result";

export interface HeadToHeadTeamDto { _id: string; name: string; logo: Asset | null; }
export interface HeadToHeadRecordDto {
  matchId: string; seasonId: string; seasonName: string; seasonNumber: number; matchNumber: number;
  matchDate: string; stage: SeasonMatchStage; opponentName: string; goalsFor: number; goalsAgainst: number; goalDifference: number;
}
export interface HeadToHeadWdlDto { played: number; wins: number; draws: number; losses: number; }
export interface HeadToHeadDisciplineDto extends FairPlayCardCounts { totalRecordedCards: number; disciplinePoints: number; }
export interface HeadToHeadTeamSummaryDto {
  played: number; wins: number; draws: number; losses: number; winPercentage: number;
  goalsScored: number; goalsConceded: number; goalDifference: number; averageGoalsScoredPerMeeting: number; cleanSheets: number;
  decidingMethodWins: { regularTimeOrExtraTime: number; penaltyShootout: number; toss: number; officialResult: number; };
  homeRecord: HeadToHeadWdlDto; awayRecord: HeadToHeadWdlDto; discipline: HeadToHeadDisciplineDto;
  records: { biggestVictory: HeadToHeadRecordDto | null; biggestDefeat: HeadToHeadRecordDto | null; mostRecentVictory: HeadToHeadRecordDto | null; longestUnbeatenRun: { matches: number; fromDate: string | null; toDate: string | null; }; };
}
export interface HeadToHeadMatchHistoryDto {
  matchId: string; matchNumber: number; seasonId: string; seasonName: string; seasonNumber: number;
  matchDate: string; stage: SeasonMatchStage; homeTeam: HeadToHeadTeamDto; awayTeam: HeadToHeadTeamDto;
  homeScore: number; awayScore: number; teamAScore: number; teamBScore: number; status: SeasonMatchStatus;
  winner: { teamId: string; teamName: string } | null; decidingMethod: HeadToHeadDecidingMethod;
  penaltyShootout: { homeTeamScore: number; awayTeamScore: number; status: "pending" | "completed"; } | null;
  tieRef: string | null; legNumber: 1 | 2; isTwoLeggedTie: boolean;
}
export interface HeadToHeadRecentMeetingDto {
  matchId: string; seasonId: string; seasonName: string; matchDate: string; teamAScore: number; teamBScore: number;
  teamAOutcome: HeadToHeadOutcome; teamBOutcome: HeadToHeadOutcome; decidingMethod: HeadToHeadDecidingMethod;
}
export interface HeadToHeadOverallRecentFormMatchDto {
  matchId: string;
  seasonId: string;
  seasonName: string;
  matchDate: string;
  stage: SeasonMatchStage;
  opponentName: string;
  opponentLogo: Asset | null;
  teamScore: number;
  opponentScore: number;
  outcome: HeadToHeadOutcome;
}
export interface HeadToHeadOverallRecentFormDto {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  items: HeadToHeadOverallRecentFormMatchDto[];
}
export interface HeadToHeadSeasonBreakdownDto {
  seasonId: string; seasonName: string; seasonNumber: number; meetings: number; teamAWins: number; draws: number;
  teamBWins: number; teamAGoalsScored: number; teamBGoalsScored: number; teamACleanSheets: number; teamBCleanSheets: number;
}
export interface HeadToHeadCompletenessDto {
  isComplete: boolean; participatingSeasons: number; fullyVerifiedSeasons: number;
  incompleteSeasons: Array<{ seasonId: string; seasonName: string; seasonNumber: number; historyCompleteness: "not_applicable" | "metadata_only" | "partial" | "full"; }>;
}
export interface HeadToHeadQueryDto { teamAId: string; teamBId: string; page: number; limit: number; }
export interface HeadToHeadResponseDto {
  teams: { teamA: HeadToHeadTeamDto; teamB: HeadToHeadTeamDto; }; completeness: HeadToHeadCompletenessDto;
  summary: { totalMeetings: number; draws: number; officialResultMeetings: number; teamA: HeadToHeadTeamSummaryDto; teamB: HeadToHeadTeamSummaryDto; highestScoringMeeting: HeadToHeadMatchHistoryDto | null; mostRecentMeeting: HeadToHeadMatchHistoryDto | null; };
  recentMeetings: HeadToHeadRecentMeetingDto[]; overallRecentForm: { teamA: HeadToHeadOverallRecentFormDto; teamB: HeadToHeadOverallRecentFormDto }; seasonBreakdown: HeadToHeadSeasonBreakdownDto[];
  history: { items: HeadToHeadMatchHistoryDto[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; };
}