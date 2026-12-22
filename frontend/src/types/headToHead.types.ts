import type { Asset } from "@/types/api.types";
import type { SeasonMatchStage, SeasonMatchStatus } from "@/types/seasonMatch.types";

export type HeadToHeadOutcome = "W" | "D" | "L";
export type HeadToHeadDecidingMethod = "regular_time" | "extra_time" | "penalty_shootout" | "toss" | "official_result";
export interface HeadToHeadTeam {
  _id: string;
  name: string;
  logo: Asset | null;
}
export interface HeadToHeadRecord {
  matchId: string;
  seasonId: string;
  seasonName: string;
  seasonNumber: number;
  matchNumber: number;
  matchDate: string;
  stage: SeasonMatchStage;
  opponentName: string;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
}
export interface HeadToHeadWdl {
  played: number;
  wins: number;
  draws: number;
  losses: number;
}
export interface HeadToHeadDiscipline {
  yellowCards: number;
  secondYellowCards: number;
  directRedCards: number;
  totalRecordedCards: number;
  disciplinePoints: number;
}
export interface HeadToHeadTeamSummary {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  winPercentage: number;
  goalsScored: number;
  goalsConceded: number;
  goalDifference: number;
  averageGoalsScoredPerMeeting: number;
  cleanSheets: number;
  decidingMethodWins: {
    regularTimeOrExtraTime: number;
    penaltyShootout: number;
    toss: number;
    officialResult: number;
  };
  homeRecord: HeadToHeadWdl;
  awayRecord: HeadToHeadWdl;
  discipline: HeadToHeadDiscipline;
  records: {
    biggestVictory: HeadToHeadRecord | null;
    biggestDefeat: HeadToHeadRecord | null;
    mostRecentVictory: HeadToHeadRecord | null;
    longestUnbeatenRun: { matches: number; fromDate: string | null; toDate: string | null };
  };
}
export interface HeadToHeadMatchHistory {
  matchId: string;
  matchNumber: number;
  seasonId: string;
  seasonName: string;
  seasonNumber: number;
  matchDate: string;
  stage: SeasonMatchStage;
  homeTeam: HeadToHeadTeam;
  awayTeam: HeadToHeadTeam;
  homeScore: number;
  awayScore: number;
  teamAScore: number;
  teamBScore: number;
  status: SeasonMatchStatus;
  winner: { teamId: string; teamName: string } | null;
  decidingMethod: HeadToHeadDecidingMethod;
  penaltyShootout: { homeTeamScore: number; awayTeamScore: number; status: "pending" | "completed" } | null;
  tieRef: string | null;
  legNumber: 1 | 2;
  isTwoLeggedTie: boolean;
}
export interface HeadToHeadRecentMeeting {
  matchId: string;
  seasonId: string;
  seasonName: string;
  matchDate: string;
  teamAScore: number;
  teamBScore: number;
  teamAOutcome: HeadToHeadOutcome;
  teamBOutcome: HeadToHeadOutcome;
  decidingMethod: HeadToHeadDecidingMethod;
}
export interface HeadToHeadOverallRecentFormMatch {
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
export interface HeadToHeadOverallRecentForm {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  items: HeadToHeadOverallRecentFormMatch[];
}
export interface HeadToHeadSeasonBreakdown {
  seasonId: string;
  seasonName: string;
  seasonNumber: number;
  meetings: number;
  teamAWins: number;
  draws: number;
  teamBWins: number;
  teamAGoalsScored: number;
  teamBGoalsScored: number;
  teamACleanSheets: number;
  teamBCleanSheets: number;
}
export interface HeadToHeadCompleteness {
  isComplete: boolean;
  participatingSeasons: number;
  fullyVerifiedSeasons: number;
  incompleteSeasons: Array<{
    seasonId: string;
    seasonName: string;
    seasonNumber: number;
    historyCompleteness: "not_applicable" | "metadata_only" | "partial" | "full";
  }>;
}
export interface HeadToHeadResponse {
  teams: { teamA: HeadToHeadTeam; teamB: HeadToHeadTeam };
  completeness: HeadToHeadCompleteness;
  summary: {
    totalMeetings: number;
    draws: number;
    officialResultMeetings: number;
    teamA: HeadToHeadTeamSummary;
    teamB: HeadToHeadTeamSummary;
    highestScoringMeeting: HeadToHeadMatchHistory | null;
    mostRecentMeeting: HeadToHeadMatchHistory | null;
  };
  recentMeetings: HeadToHeadRecentMeeting[];
  overallRecentForm: { teamA: HeadToHeadOverallRecentForm; teamB: HeadToHeadOverallRecentForm };
  seasonBreakdown: HeadToHeadSeasonBreakdown[];
  history: {
    items: HeadToHeadMatchHistory[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  };
}