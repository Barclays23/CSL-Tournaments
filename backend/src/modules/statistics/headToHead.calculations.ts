import { Types } from "mongoose";
import type { TeamEntity } from "../teams/team.types.js";
import type { SeasonHistoryCompleteness } from "../seasons/season.types.js";
import type { HeadToHeadCompletenessDto, HeadToHeadDecidingMethod, HeadToHeadDisciplineDto, HeadToHeadMatchHistoryDto, HeadToHeadOutcome, HeadToHeadRecentMeetingDto, HeadToHeadRecordDto, HeadToHeadSeasonBreakdownDto, HeadToHeadTeamDto, HeadToHeadTeamSummaryDto, HeadToHeadWdlDto } from "./headToHead.dto.js";
import type { HeadToHeadMatchRecord, HeadToHeadSeasonRecord, HeadToHeadSeasonTeamRecord } from "./headToHead.repository.js";
import { emptyFairPlayCardCounts, getFairPlayCardPoints } from "./fairPlayScoring.js";

export interface HeadToHeadCalculationResult {
  teams: { teamA: HeadToHeadTeamDto; teamB: HeadToHeadTeamDto };
  completeness: HeadToHeadCompletenessDto;
  summary: {
    totalMeetings: number;
    draws: number;
    officialResultMeetings: number;
    teamA: HeadToHeadTeamSummaryDto;
    teamB: HeadToHeadTeamSummaryDto;
    highestScoringMeeting: HeadToHeadMatchHistoryDto | null;
    mostRecentMeeting: HeadToHeadMatchHistoryDto | null;
  };
  recentMeetings: HeadToHeadRecentMeetingDto[];
  seasonBreakdown: HeadToHeadSeasonBreakdownDto[];
  allHistory: HeadToHeadMatchHistoryDto[];
}

interface CalculatedMeeting {
  history: HeadToHeadMatchHistoryDto;
  teamAOutcome: HeadToHeadOutcome;
  teamBOutcome: HeadToHeadOutcome;
  actualHomeScore: number;
  actualAwayScore: number;
  homePermanentTeamId: string;
  awayPermanentTeamId: string;
  status: HeadToHeadMatchRecord["status"];
}

function id(value: unknown): string {
  if (value instanceof Types.ObjectId) return value.toHexString();
  if (value && typeof value === "object" && "_id" in value) {
    const nestedId = value._id;
    if (nestedId !== value) return id(nestedId);
  }
  return value === null || value === undefined ? "" : String(value);
}

function teamIdentity(team: TeamEntity): HeadToHeadTeamDto {
  return { _id: String(team._id), name: team.name, logo: team.logo };
}

function isExtraTime(match: HeadToHeadMatchRecord): boolean {
  const elapsed = match.clock?.periodElapsedSecondsByPeriod;
  return match.goals.some((goal) => goal.period === "extra_time_first_half" || goal.period === "extra_time_second_half")
    || (elapsed?.extraTimeFirstHalf ?? 0) > 0
    || (elapsed?.extraTimeSecondHalf ?? 0) > 0
    || ["extra_time_first_half", "extra_time_half_time", "extra_time_second_half", "extra_time_completed"].includes(match.phase ?? "");
}

export function actualScore(match: HeadToHeadMatchRecord): { home: number; away: number } {
  const homeId = id(match.homeSeasonTeamRef);
  const awayId = id(match.awaySeasonTeamRef);
  let home = 0;
  let away = 0;
  for (const goal of match.goals ?? []) {
    if (goal.period && !["first_half", "second_half", "extra_time_first_half", "extra_time_second_half"].includes(goal.period)) continue;
    const scorerTeamId = id(goal.scoringSeasonTeamRef);
    if (scorerTeamId === homeId) home += 1;
    else if (scorerTeamId === awayId) away += 1;
  }
  return { home, away };
}

function validWinner(winnerId: string, homeId: string, awayId: string): boolean {
  return winnerId === homeId || winnerId === awayId;
}

export function outcomeAndMethod(match: HeadToHeadMatchRecord, score: { home: number; away: number }): {
  winnerSeasonTeamId: string | null;
  draw: boolean;
  method: HeadToHeadDecidingMethod;
} | null {
  const homeId = id(match.homeSeasonTeamRef);
  const awayId = id(match.awaySeasonTeamRef);
  const savedWinnerId = id(match.winnerSeasonTeamRef);
  const official = match.resolution?.decision === "official_result" ? match.resolution.officialResult : null;

  if (match.tossDecision) {
    const winnerId = id(match.tossDecision.winnerSeasonTeamRef);
    if (validWinner(winnerId, homeId, awayId)) return { winnerSeasonTeamId: winnerId, draw: false, method: "toss" };
    return null;
  }

  if (match.resolution?.decision === "official_result") {
    if (!official) return null;
    if (official.homeScore !== official.awayScore) {
      return {
        winnerSeasonTeamId: official.homeScore > official.awayScore ? homeId : awayId,
        draw: false,
        method: "official_result",
      };
    }
    if (match.stage === "group") return { winnerSeasonTeamId: null, draw: true, method: "official_result" };
    if (validWinner(savedWinnerId, homeId, awayId)) {
      return { winnerSeasonTeamId: savedWinnerId, draw: false, method: "official_result" };
    }
    return null;
  }

  if (match.penaltyShootout?.status === "completed") {
    if (match.penaltyShootout.homeTeamScore !== match.penaltyShootout.awayTeamScore) {
      return {
        winnerSeasonTeamId: match.penaltyShootout.homeTeamScore > match.penaltyShootout.awayTeamScore ? homeId : awayId,
        draw: false,
        method: "penalty_shootout",
      };
    }
    if (validWinner(savedWinnerId, homeId, awayId)) {
      return { winnerSeasonTeamId: savedWinnerId, draw: false, method: "penalty_shootout" };
    }
    return null;
  }

  if (validWinner(savedWinnerId, homeId, awayId)) {
    return { winnerSeasonTeamId: savedWinnerId, draw: false, method: isExtraTime(match) ? "extra_time" : "regular_time" };
  }

  if (score.home !== score.away) {
    return {
      winnerSeasonTeamId: score.home > score.away ? homeId : awayId,
      draw: false,
      method: isExtraTime(match) ? "extra_time" : "regular_time",
    };
  }

  return match.stage === "group"
    ? { winnerSeasonTeamId: null, draw: true, method: "regular_time" }
    : null;
}

function emptyWdl(): HeadToHeadWdlDto {
  return { played: 0, wins: 0, draws: 0, losses: 0 };
}

function addOutcome(record: HeadToHeadWdlDto, outcome: HeadToHeadOutcome): void {
  record.played += 1;
  if (outcome === "W") record.wins += 1;
  else if (outcome === "D") record.draws += 1;
  else record.losses += 1;
}

function recordForSide(meeting: CalculatedMeeting, teamId: string, opponentName: string): HeadToHeadRecordDto {
  const goalsFor = teamId === meeting.homePermanentTeamId ? meeting.actualHomeScore : meeting.actualAwayScore;
  const goalsAgainst = teamId === meeting.homePermanentTeamId ? meeting.actualAwayScore : meeting.actualHomeScore;
  return {
    matchId: meeting.history.matchId,
    seasonId: meeting.history.seasonId,
    seasonName: meeting.history.seasonName,
    seasonNumber: meeting.history.seasonNumber,
    matchNumber: meeting.history.matchNumber,
    matchDate: meeting.history.matchDate,
    stage: meeting.history.stage,
    opponentName,
    goalsFor,
    goalsAgainst,
    goalDifference: goalsFor - goalsAgainst,
  };
}

function longestUnbeaten(meetings: CalculatedMeeting[], side: "A" | "B"): { matches: number; fromDate: string | null; toDate: string | null } {
  const chronological = [...meetings].sort((a, b) => a.history.matchDate.localeCompare(b.history.matchDate));
  let current: CalculatedMeeting[] = [];
  let best: CalculatedMeeting[] = [];
  for (const meeting of chronological) {
    const outcome = side === "A" ? meeting.teamAOutcome : meeting.teamBOutcome;
    if (outcome === "L") current = [];
    else current.push(meeting);
    if (current.length > best.length) best = [...current];
  }
  return {
    matches: best.length,
    fromDate: best[0]?.history.matchDate ?? null,
    toDate: best[best.length - 1]?.history.matchDate ?? null,
  };
}

function summarizeSide(
  meetings: CalculatedMeeting[],
  teamId: string,
  opponentName: string,
  teamA: boolean,
  cards: HeadToHeadDisciplineDto,
): HeadToHeadTeamSummaryDto {
  const summary: HeadToHeadTeamSummaryDto = {
    played: meetings.length,
    wins: 0,
    draws: 0,
    losses: 0,
    winPercentage: 0,
    goalsScored: 0,
    goalsConceded: 0,
    goalDifference: 0,
    averageGoalsScoredPerMeeting: 0,
    cleanSheets: 0,
    decidingMethodWins: { regularTimeOrExtraTime: 0, penaltyShootout: 0, toss: 0, officialResult: 0 },
    homeRecord: emptyWdl(),
    awayRecord: emptyWdl(),
    discipline: cards,
    records: { biggestVictory: null, biggestDefeat: null, mostRecentVictory: null, longestUnbeatenRun: longestUnbeaten(meetings, teamA ? "A" : "B") },
  };
  let biggestVictory: { meeting: CalculatedMeeting; difference: number } | null = null;
  let biggestDefeat: { meeting: CalculatedMeeting; difference: number } | null = null;
  const newestFirst = [...meetings].sort((a, b) => b.history.matchDate.localeCompare(a.history.matchDate));
  for (const meeting of meetings) {
    const sideIsHome = meeting.homePermanentTeamId === teamId;
    const scored = sideIsHome ? meeting.actualHomeScore : meeting.actualAwayScore;
    const conceded = sideIsHome ? meeting.actualAwayScore : meeting.actualHomeScore;
    const outcome = teamA ? meeting.teamAOutcome : meeting.teamBOutcome;
    summary.goalsScored += scored;
    summary.goalsConceded += conceded;
    if (meeting.status === "completed" && conceded === 0) summary.cleanSheets += 1;
    if (outcome === "W") {
      summary.wins += 1;
      if (meeting.history.decidingMethod === "penalty_shootout") summary.decidingMethodWins.penaltyShootout += 1;
      else if (meeting.history.decidingMethod === "toss") summary.decidingMethodWins.toss += 1;
      else if (meeting.history.decidingMethod === "official_result") summary.decidingMethodWins.officialResult += 1;
      else summary.decidingMethodWins.regularTimeOrExtraTime += 1;
    } else if (outcome === "D") summary.draws += 1;
    else summary.losses += 1;
    const actualGoalDifference = scored - conceded;
    if (actualGoalDifference > 0 && (!biggestVictory || actualGoalDifference > biggestVictory.difference)) {
      biggestVictory = { meeting, difference: actualGoalDifference };
    }
    if (actualGoalDifference < 0 && (!biggestDefeat || -actualGoalDifference > biggestDefeat.difference)) {
      biggestDefeat = { meeting, difference: -actualGoalDifference };
    }
    const homeAwayRecord = sideIsHome ? summary.homeRecord : summary.awayRecord;
    addOutcome(homeAwayRecord, outcome);
  }
  summary.goalDifference = summary.goalsScored - summary.goalsConceded;
  summary.winPercentage = summary.played ? Math.round((summary.wins / summary.played) * 1000) / 10 : 0;
  summary.averageGoalsScoredPerMeeting = summary.played ? Math.round((summary.goalsScored / summary.played) * 100) / 100 : 0;
  const latestVictory = newestFirst.find((meeting) => (teamA ? meeting.teamAOutcome : meeting.teamBOutcome) === "W") ?? null;
  summary.records.biggestVictory = biggestVictory ? recordForSide(biggestVictory.meeting, teamId, opponentName) : null;
  summary.records.biggestDefeat = biggestDefeat ? recordForSide(biggestDefeat.meeting, teamId, opponentName) : null;
  summary.records.mostRecentVictory = latestVictory ? recordForSide(latestVictory, teamId, opponentName) : null;
  return summary;
}

function emptyDiscipline(): HeadToHeadDisciplineDto {
  return { ...emptyFairPlayCardCounts(), totalRecordedCards: 0, disciplinePoints: 0 };
}

export function calculateHeadToHead(input: {
  teamA: TeamEntity;
  teamB: TeamEntity;
  seasonTeams: HeadToHeadSeasonTeamRecord[];
  seasons: HeadToHeadSeasonRecord[];
  matches: HeadToHeadMatchRecord[];
}): HeadToHeadCalculationResult {
  const teamA = teamIdentity(input.teamA);
  const teamB = teamIdentity(input.teamB);
  const seasonTeamToPermanent = new Map<string, string>();
  const seasonTeamByPermanentAndSeason = new Map<string, string>();
  for (const seasonTeam of input.seasonTeams) {
    const permanentTeamId = id(seasonTeam.teamRef && typeof seasonTeam.teamRef === "object" && "_id" in seasonTeam.teamRef ? seasonTeam.teamRef._id : seasonTeam.teamRef as Types.ObjectId);
    const seasonId = id(seasonTeam.seasonRef);
    seasonTeamToPermanent.set(id(seasonTeam._id), permanentTeamId);
    seasonTeamByPermanentAndSeason.set(seasonId + ":" + permanentTeamId, id(seasonTeam._id));
  }
  const commonSeasonIds = new Set<string>();
  for (const seasonTeam of input.seasonTeams) {
    const seasonId = id(seasonTeam.seasonRef);
    if (seasonTeamByPermanentAndSeason.has(seasonId + ":" + teamA._id) && seasonTeamByPermanentAndSeason.has(seasonId + ":" + teamB._id)) {
      commonSeasonIds.add(seasonId);
    }
  }
  const seasonsById = new Map(input.seasons.map((season) => [id(season._id), season]));
  const incompleteSeasons = [...commonSeasonIds]
    .map((seasonId) => seasonsById.get(seasonId))
    .filter((season): season is HeadToHeadSeasonRecord => Boolean(season && season.historyCompleteness !== "full"))
    .map((season) => ({
      seasonId: id(season._id),
      seasonName: season.name,
      seasonNumber: season.seasonNumber,
      historyCompleteness: season.historyCompleteness as SeasonHistoryCompleteness,
    }))
    .sort((a, b) => a.seasonNumber - b.seasonNumber);
  const completeness: HeadToHeadCompletenessDto = {
    isComplete: incompleteSeasons.length === 0,
    participatingSeasons: commonSeasonIds.size,
    fullyVerifiedSeasons: commonSeasonIds.size - incompleteSeasons.length,
    incompleteSeasons,
  };

  const candidateMeetings: CalculatedMeeting[] = [];
  for (const match of input.matches) {
    const homeSeasonTeamId = id(match.homeSeasonTeamRef);
    const awaySeasonTeamId = id(match.awaySeasonTeamRef);
    const homePermanentTeamId = seasonTeamToPermanent.get(homeSeasonTeamId);
    const awayPermanentTeamId = seasonTeamToPermanent.get(awaySeasonTeamId);
    if (!homePermanentTeamId || !awayPermanentTeamId) continue;
    const isPair = (homePermanentTeamId === teamA._id && awayPermanentTeamId === teamB._id)
      || (homePermanentTeamId === teamB._id && awayPermanentTeamId === teamA._id);
    if (!isPair || match.resolution?.decision === "void") continue;
    const officialResult = match.resolution?.decision === "official_result";
    if (match.status !== "completed" && !officialResult) continue;
    const score = actualScore(match);
    const decision = outcomeAndMethod(match, score);
    if (!decision) continue;
    const seasonId = id(match.seasonRef);
    const season = seasonsById.get(seasonId);
    if (!season) continue;
    const teamAScore = homePermanentTeamId === teamA._id ? score.home : score.away;
    const teamBScore = homePermanentTeamId === teamA._id ? score.away : score.home;
    const winnerPermanentTeamId = decision.winnerSeasonTeamId ? seasonTeamToPermanent.get(decision.winnerSeasonTeamId) ?? null : null;
    if (!decision.draw && !winnerPermanentTeamId) continue;
    const teamAOutcome: HeadToHeadOutcome = decision.draw ? "D" : winnerPermanentTeamId === teamA._id ? "W" : "L";
    const teamBOutcome: HeadToHeadOutcome = decision.draw ? "D" : teamAOutcome === "W" ? "L" : "W";
    const history: HeadToHeadMatchHistoryDto = {
      matchId: id(match._id),
      matchNumber: match.matchNumber,
      seasonId,
      seasonName: season.name,
      seasonNumber: season.seasonNumber,
      matchDate: match.kickoffAt.toISOString(),
      stage: match.stage,
      homeTeam: homePermanentTeamId === teamA._id ? teamA : teamB,
      awayTeam: awayPermanentTeamId === teamA._id ? teamA : teamB,
      homeScore: score.home,
      awayScore: score.away,
      teamAScore,
      teamBScore,
      status: match.status,
      winner: winnerPermanentTeamId ? { teamId: winnerPermanentTeamId, teamName: winnerPermanentTeamId === teamA._id ? teamA.name : teamB.name } : null,
      decidingMethod: decision.method,
      penaltyShootout: match.penaltyShootout ? {
        homeTeamScore: match.penaltyShootout.homeTeamScore,
        awayTeamScore: match.penaltyShootout.awayTeamScore,
        status: match.penaltyShootout.status,
      } : null,
      tieRef: match.tieRef ? id(match.tieRef) : null,
      legNumber: match.legNumber,
      isTwoLeggedTie: false,
    };
    candidateMeetings.push({
      history,
      teamAOutcome,
      teamBOutcome,
      actualHomeScore: score.home,
      actualAwayScore: score.away,
      homePermanentTeamId,
      awayPermanentTeamId,
      status: match.status,
    });
  }

  const tieCounts = new Map<string, number>();
  for (const meeting of candidateMeetings) {
    const tieId = meeting.history.tieRef;
    if (tieId) {
      const key = meeting.history.seasonId + ":" + tieId;
      tieCounts.set(key, (tieCounts.get(key) ?? 0) + 1);
    }
  }
  for (const meeting of candidateMeetings) {
    const tieId = meeting.history.tieRef;
    meeting.history.isTwoLeggedTie = Boolean(tieId && (tieCounts.get(meeting.history.seasonId + ":" + tieId) ?? 0) > 1);
  }

  candidateMeetings.sort((a, b) =>
    b.history.matchDate.localeCompare(a.history.matchDate) || b.history.matchNumber - a.history.matchNumber,
  );
  const allHistory = candidateMeetings.map((meeting) => meeting.history);
  const disciplineA = emptyDiscipline();
  const disciplineB = emptyDiscipline();
  const eligibleMatchIds = new Set(candidateMeetings.map((meeting) => meeting.history.matchId));
  for (const match of input.matches) {
    if (!eligibleMatchIds.has(id(match._id))) continue;
    for (const card of match.cards ?? []) {
      const cardSeasonTeamId = id(card.seasonTeamRef);
      const permanentTeamId = seasonTeamToPermanent.get(cardSeasonTeamId);
      const target = permanentTeamId === teamA._id ? disciplineA : permanentTeamId === teamB._id ? disciplineB : null;
      if (!target) continue;
      if (card.cardType === "yellow_card") target.yellowCards += 1;
      else if (card.cardType === "second_yellow") target.secondYellowCards += 1;
      else if (card.cardType === "red_card") target.directRedCards += 1;
    }
  }
  for (const counts of [disciplineA, disciplineB]) {
    counts.totalRecordedCards = counts.yellowCards + counts.secondYellowCards + counts.directRedCards;
    counts.disciplinePoints = getFairPlayCardPoints(counts).seasonDisciplineScore;
  }

  const summaryA = summarizeSide(candidateMeetings, teamA._id, teamB.name, true, disciplineA);
  const summaryB = summarizeSide(candidateMeetings, teamB._id, teamA.name, false, disciplineB);
  const draws = candidateMeetings.filter((meeting) => meeting.teamAOutcome === "D").length;
  const officialResultMeetings = candidateMeetings.filter((meeting) => meeting.history.decidingMethod === "official_result").length;
  const highestScoringMeeting = [...candidateMeetings].sort((a, b) => {
    const goalDifference = (b.actualHomeScore + b.actualAwayScore) - (a.actualHomeScore + a.actualAwayScore);
    return goalDifference || b.history.matchDate.localeCompare(a.history.matchDate);
  })[0]?.history ?? null;
  const mostRecentMeeting = allHistory[0] ?? null;
  const recentMeetings = candidateMeetings.slice(0, 5).map((meeting): HeadToHeadRecentMeetingDto => ({
    matchId: meeting.history.matchId,
    seasonId: meeting.history.seasonId,
    seasonName: meeting.history.seasonName,
    matchDate: meeting.history.matchDate,
    teamAScore: meeting.history.teamAScore,
    teamBScore: meeting.history.teamBScore,
    teamAOutcome: meeting.teamAOutcome,
    teamBOutcome: meeting.teamBOutcome,
    decidingMethod: meeting.history.decidingMethod,
  }));

  const seasonBuckets = new Map<string, HeadToHeadSeasonBreakdownDto>();
  for (const meeting of candidateMeetings) {
    const key = meeting.history.seasonId;
    const bucket = seasonBuckets.get(key) ?? {
      seasonId: key,
      seasonName: meeting.history.seasonName,
      seasonNumber: meeting.history.seasonNumber,
      meetings: 0,
      teamAWins: 0,
      draws: 0,
      teamBWins: 0,
      teamAGoalsScored: 0,
      teamBGoalsScored: 0,
      teamACleanSheets: 0,
      teamBCleanSheets: 0,
    };
    bucket.meetings += 1;
    if (meeting.teamAOutcome === "W") bucket.teamAWins += 1;
    else if (meeting.teamAOutcome === "D") bucket.draws += 1;
    else bucket.teamBWins += 1;
    bucket.teamAGoalsScored += meeting.history.teamAScore;
    bucket.teamBGoalsScored += meeting.history.teamBScore;
    if (meeting.status === "completed" && meeting.history.teamBScore === 0) bucket.teamACleanSheets += 1;
    if (meeting.status === "completed" && meeting.history.teamAScore === 0) bucket.teamBCleanSheets += 1;
    seasonBuckets.set(key, bucket);
  }

  return {
    teams: { teamA, teamB },
    completeness,
    summary: {
      totalMeetings: candidateMeetings.length,
      draws,
      officialResultMeetings,
      teamA: summaryA,
      teamB: summaryB,
      highestScoringMeeting,
      mostRecentMeeting,
    },
    recentMeetings,
    seasonBreakdown: [...seasonBuckets.values()].sort((a, b) => b.seasonNumber - a.seasonNumber),
    allHistory,
  };
}

