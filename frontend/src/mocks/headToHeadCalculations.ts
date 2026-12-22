import type { HeadToHeadMatchHistory, HeadToHeadOutcome, HeadToHeadOverallRecentForm, HeadToHeadRecord, HeadToHeadResponse, HeadToHeadTeamSummary } from "@/types/headToHead.types";
import type { MockSeasonMatch, MockTeam, SeasonMockDatabase } from "@/mocks/seasonSeed";
import { emptyFairPlayCardCounts, getFairPlayCardPoints } from "../utils/fairPlayScoring.js";

interface MockMeeting {
  history: HeadToHeadMatchHistory;
  teamAOutcome: HeadToHeadOutcome;
  teamBOutcome: HeadToHeadOutcome;
  actualHomeScore: number;
  actualAwayScore: number;
  homePermanentTeamId: string;
  awayPermanentTeamId: string;
  status: MockSeasonMatch["status"];
}

function teamDto(team: MockTeam) {
  return { _id: team._id, name: team.name, logo: team.logo };
}

function emptyWdl() {
  return { played: 0, wins: 0, draws: 0, losses: 0 };
}

function addOutcome(record: ReturnType<typeof emptyWdl>, outcome: HeadToHeadOutcome) {
  record.played += 1;
  if (outcome === "W") record.wins += 1;
  else if (outcome === "D") record.draws += 1;
  else record.losses += 1;
}

function actualScore(match: MockSeasonMatch) {
  let home = 0;
  let away = 0;
  for (const goal of match.goals ?? []) {
    if (goal.period && !["first_half", "second_half", "extra_time_first_half", "extra_time_second_half"].includes(goal.period)) continue;
    if (goal.scoringSeasonTeamRef === match.homeSeasonTeamRef) home += 1;
    else if (goal.scoringSeasonTeamRef === match.awaySeasonTeamRef) away += 1;
  }
  return { home, away };
}

function isExtraTime(match: MockSeasonMatch) {
  return (match.goals ?? []).some((goal) => goal.period === "extra_time_first_half" || goal.period === "extra_time_second_half")
    || (match.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf ?? 0) > 0
    || (match.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf ?? 0) > 0
    || ["extra_time_first_half", "extra_time_half_time", "extra_time_second_half", "extra_time_completed"].includes(match.phase ?? "");
}

function decidingOutcome(match: MockSeasonMatch, score: { home: number; away: number }) {
  const homeId = match.homeSeasonTeamRef;
  const awayId = match.awaySeasonTeamRef;
  const validWinner = (winnerId: string | null | undefined) => winnerId === homeId || winnerId === awayId;

  if (match.tossDecision) {
    const winnerId = match.tossDecision.winnerSeasonTeamRef;
    return validWinner(winnerId) ? { winnerId, draw: false, method: "toss" as const } : null;
  }
  if (match.resolution?.decision === "official_result") {
    const official = match.resolution.officialResult;
    if (!official) return null;
    if (official.homeScore !== official.awayScore) {
      return { winnerId: official.homeScore > official.awayScore ? homeId : awayId, draw: false, method: "official_result" as const };
    }
    if (match.stage === "group") return { winnerId: null, draw: true, method: "official_result" as const };
    return validWinner(match.winnerSeasonTeamRef)
      ? { winnerId: match.winnerSeasonTeamRef!, draw: false, method: "official_result" as const }
      : null;
  }
  if (match.penaltyShootout?.status === "completed") {
    if (match.penaltyShootout.homeTeamScore !== match.penaltyShootout.awayTeamScore) {
      return { winnerId: match.penaltyShootout.homeTeamScore > match.penaltyShootout.awayTeamScore ? homeId : awayId, draw: false, method: "penalty_shootout" as const };
    }
    return validWinner(match.winnerSeasonTeamRef)
      ? { winnerId: match.winnerSeasonTeamRef!, draw: false, method: "penalty_shootout" as const }
      : null;
  }
  if (validWinner(match.winnerSeasonTeamRef)) {
    return { winnerId: match.winnerSeasonTeamRef!, draw: false, method: isExtraTime(match) ? "extra_time" as const : "regular_time" as const };
  }
  if (score.home !== score.away) {
    return { winnerId: score.home > score.away ? homeId : awayId, draw: false, method: isExtraTime(match) ? "extra_time" as const : "regular_time" as const };
  }
  return match.stage === "group" ? { winnerId: null, draw: true, method: "regular_time" as const } : null;
}


function buildOverallRecentForm(db: SeasonMockDatabase, permanentTeamId: string): HeadToHeadOverallRecentForm {
  const ownSeasonTeamIds = new Set(
    db.seasonTeams
      .filter((seasonTeam) => seasonTeam.teamRef === permanentTeamId)
      .map((seasonTeam) => seasonTeam._id),
  );
  const teamsById = new Map(db.teams.map((team) => [team._id, team]));
  const seasonsById = new Map(db.seasons.map((season) => [season._id, season]));
  const form: HeadToHeadOverallRecentForm = { played: 0, wins: 0, draws: 0, losses: 0, items: [] };

  const matches = db.matches
    .filter((match) =>
      (match.status === "completed" || match.resolution?.decision === "official_result")
      && match.resolution?.decision !== "void"
      && (ownSeasonTeamIds.has(match.homeSeasonTeamRef) || ownSeasonTeamIds.has(match.awaySeasonTeamRef)),
    )
    .sort((a, b) => b.kickoffAt.localeCompare(a.kickoffAt) || b.matchNumber - a.matchNumber);

  for (const match of matches) {
    const isHome = ownSeasonTeamIds.has(match.homeSeasonTeamRef);
    const isAway = ownSeasonTeamIds.has(match.awaySeasonTeamRef);
    if (isHome === isAway) continue;

    const ownSeasonTeamId = isHome ? match.homeSeasonTeamRef : match.awaySeasonTeamRef;
    const opponentSeasonTeamId = isHome ? match.awaySeasonTeamRef : match.homeSeasonTeamRef;
    const score = actualScore(match);
    const decision = decidingOutcome(match, score);
    if (!decision) continue;

    const outcome: HeadToHeadOutcome = decision.draw
      ? "D"
      : decision.winnerId === ownSeasonTeamId
        ? "W"
        : "L";
    const opponentSeasonTeam = db.seasonTeams.find((seasonTeam) => seasonTeam._id === opponentSeasonTeamId);
    const opponent = opponentSeasonTeam ? teamsById.get(opponentSeasonTeam.teamRef) : null;
    const season = seasonsById.get(match.seasonRef);
    if (!opponent || !season) continue;

    form.items.push({
      matchId: match._id,
      seasonId: match.seasonRef,
      seasonName: season.name,
      matchDate: match.kickoffAt,
      stage: match.stage,
      opponentName: opponent.name,
      opponentLogo: opponent.logo,
      teamScore: isHome ? score.home : score.away,
      opponentScore: isHome ? score.away : score.home,
      outcome,
    });
    form.played += 1;
    if (outcome === "W") form.wins += 1;
    else if (outcome === "D") form.draws += 1;
    else form.losses += 1;
    if (form.items.length >= 5) break;
  }

  return form;
}

function sideRecord(meetings: MockMeeting[], teamId: string, opponentName: string, side: "A" | "B"): HeadToHeadTeamSummary["records"] {
  const ordered = [...meetings].sort((a, b) => a.history.matchDate.localeCompare(b.history.matchDate));
  let current: MockMeeting[] = [];
  let longest: MockMeeting[] = [];
  for (const meeting of ordered) {
    const outcome = side === "A" ? meeting.teamAOutcome : meeting.teamBOutcome;
    if (outcome === "L") current = [];
    else current.push(meeting);
    if (current.length > longest.length) longest = [...current];
  }
  const newestFirst = [...meetings].sort((a, b) => b.history.matchDate.localeCompare(a.history.matchDate));
  const mostRecentWin = newestFirst.find((meeting) => (side === "A" ? meeting.teamAOutcome : meeting.teamBOutcome) === "W") ?? null;
  let biggestVictory: { meeting: MockMeeting; margin: number } | null = null;
  let biggestDefeat: { meeting: MockMeeting; margin: number } | null = null;
  for (const meeting of meetings) {
    const isHome = meeting.homePermanentTeamId === teamId;
    const scored = isHome ? meeting.actualHomeScore : meeting.actualAwayScore;
    const conceded = isHome ? meeting.actualAwayScore : meeting.actualHomeScore;
    const difference = scored - conceded;
    if (difference > 0 && (!biggestVictory || difference > biggestVictory.margin)) biggestVictory = { meeting, margin: difference };
    if (difference < 0 && (!biggestDefeat || -difference > biggestDefeat.margin)) biggestDefeat = { meeting, margin: -difference };
  }
  const makeRecord = (meeting: MockMeeting | null): HeadToHeadRecord | null => {
    if (!meeting) return null;
    const isHome = meeting.homePermanentTeamId === teamId;
    const goalsFor = isHome ? meeting.actualHomeScore : meeting.actualAwayScore;
    const goalsAgainst = isHome ? meeting.actualAwayScore : meeting.actualHomeScore;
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
  };
  return {
    biggestVictory: makeRecord(biggestVictory?.meeting ?? null),
    biggestDefeat: makeRecord(biggestDefeat?.meeting ?? null),
    mostRecentVictory: makeRecord(mostRecentWin),
    longestUnbeatenRun: {
      matches: longest.length,
      fromDate: longest[0]?.history.matchDate ?? null,
      toDate: longest[longest.length - 1]?.history.matchDate ?? null,
    },
  };
}

function summarizeSide(
  meetings: MockMeeting[],
  teamId: string,
  opponentName: string,
  side: "A" | "B",
  cards: HeadToHeadTeamSummary["discipline"],
): HeadToHeadTeamSummary {
  const summary: HeadToHeadTeamSummary = {
    played: meetings.length, wins: 0, draws: 0, losses: 0, winPercentage: 0,
    goalsScored: 0, goalsConceded: 0, goalDifference: 0, averageGoalsScoredPerMeeting: 0, cleanSheets: 0,
    decidingMethodWins: { regularTimeOrExtraTime: 0, penaltyShootout: 0, toss: 0, officialResult: 0 },
    homeRecord: emptyWdl(), awayRecord: emptyWdl(), discipline: cards,
    records: sideRecord(meetings, teamId, opponentName, side),
  };
  for (const meeting of meetings) {
    const isHome = meeting.homePermanentTeamId === teamId;
    const scored = isHome ? meeting.actualHomeScore : meeting.actualAwayScore;
    const conceded = isHome ? meeting.actualAwayScore : meeting.actualHomeScore;
    const outcome = side === "A" ? meeting.teamAOutcome : meeting.teamBOutcome;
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
    addOutcome(isHome ? summary.homeRecord : summary.awayRecord, outcome);
  }
  summary.goalDifference = summary.goalsScored - summary.goalsConceded;
  summary.winPercentage = summary.played ? Math.round(summary.wins / summary.played * 1000) / 10 : 0;
  summary.averageGoalsScoredPerMeeting = summary.played ? Math.round(summary.goalsScored / summary.played * 100) / 100 : 0;
  return summary;
}

export function calculateMockHeadToHead(
  db: SeasonMockDatabase,
  teamA: MockTeam,
  teamB: MockTeam,
): Omit<HeadToHeadResponse, "history"> & { allHistory: HeadToHeadMatchHistory[] } {
  const teamAData = teamDto(teamA);
  const teamBData = teamDto(teamB);
  const seasonTeamById = new Map(db.seasonTeams.map((item) => [item._id, item]));
  const seasonTeamToPermanent = new Map(db.seasonTeams.map((item) => [item._id, item.teamRef]));
  const seasonTeamByPermanentAndSeason = new Map(db.seasonTeams.map((item) => [item.seasonRef + ":" + item.teamRef, item._id]));
  const commonSeasonIds = new Set(db.seasonTeams.filter((item) => item.teamRef === teamA._id && seasonTeamByPermanentAndSeason.has(item.seasonRef + ":" + teamB._id)).map((item) => item.seasonRef));
  const seasonsById = new Map(db.seasons.map((season) => [season._id, season]));
  const incompleteSeasons = [...commonSeasonIds].flatMap((seasonId) => {
    const season = seasonsById.get(seasonId);
    if (!season) return [];
    const historyCompleteness = season.historyCompleteness ?? "not_applicable";
    return historyCompleteness === "full" ? [] : [{
      seasonId: season._id, seasonName: season.name, seasonNumber: season.seasonNumber, historyCompleteness,
    }];
  }).sort((a, b) => a.seasonNumber - b.seasonNumber);
  const candidateMeetings: MockMeeting[] = [];
  for (const match of db.matches) {
    if (!commonSeasonIds.has(match.seasonRef)) continue;
    const homeSeasonTeam = seasonTeamById.get(match.homeSeasonTeamRef);
    const awaySeasonTeam = seasonTeamById.get(match.awaySeasonTeamRef);
    if (!homeSeasonTeam || !awaySeasonTeam) continue;
    const homePermanentTeamId = seasonTeamToPermanent.get(match.homeSeasonTeamRef) ?? "";
    const awayPermanentTeamId = seasonTeamToPermanent.get(match.awaySeasonTeamRef) ?? "";
    const isPair = (homePermanentTeamId === teamA._id && awayPermanentTeamId === teamB._id)
      || (homePermanentTeamId === teamB._id && awayPermanentTeamId === teamA._id);
    if (!isPair || match.resolution?.decision === "void") continue;
    const officialResult = match.resolution?.decision === "official_result";
    if (match.status !== "completed" && !officialResult) continue;
    const score = actualScore(match);
    const decision = decidingOutcome(match, score);
    if (!decision) continue;
    const season = seasonsById.get(match.seasonRef);
    if (!season) continue;
    const teamAScore = homePermanentTeamId === teamA._id ? score.home : score.away;
    const teamBScore = homePermanentTeamId === teamA._id ? score.away : score.home;
    const winnerPermanentTeamId = decision.winnerId ? seasonTeamToPermanent.get(decision.winnerId) ?? null : null;
    if (!decision.draw && !winnerPermanentTeamId) continue;
    const teamAOutcome: HeadToHeadOutcome = decision.draw ? "D" : winnerPermanentTeamId === teamA._id ? "W" : "L";
    const teamBOutcome: HeadToHeadOutcome = decision.draw ? "D" : teamAOutcome === "W" ? "L" : "W";
    candidateMeetings.push({
      history: {
        matchId: match._id,
        matchNumber: match.matchNumber,
        seasonId: season._id,
        seasonName: season.name,
        seasonNumber: season.seasonNumber,
        matchDate: match.kickoffAt,
        stage: match.stage,
        homeTeam: homePermanentTeamId === teamA._id ? teamAData : teamBData,
        awayTeam: awayPermanentTeamId === teamA._id ? teamAData : teamBData,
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
        tieRef: match.tieRef ?? null,
        legNumber: match.legNumber ?? 1,
        isTwoLeggedTie: false,
      },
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
    if (!meeting.history.tieRef) continue;
    const key = meeting.history.seasonId + ":" + meeting.history.tieRef;
    tieCounts.set(key, (tieCounts.get(key) ?? 0) + 1);
  }
  for (const meeting of candidateMeetings) {
    const tieRef = meeting.history.tieRef;
    meeting.history.isTwoLeggedTie = Boolean(tieRef && (tieCounts.get(meeting.history.seasonId + ":" + tieRef) ?? 0) > 1);
  }
  candidateMeetings.sort((a, b) => b.history.matchDate.localeCompare(a.history.matchDate) || b.history.matchNumber - a.history.matchNumber);
  const allHistory = candidateMeetings.map((meeting) => meeting.history);
  const disciplineA = { ...emptyFairPlayCardCounts(), totalRecordedCards: 0, disciplinePoints: 0 };
  const disciplineB = { ...emptyFairPlayCardCounts(), totalRecordedCards: 0, disciplinePoints: 0 };
  const eligibleMatchIds = new Set(candidateMeetings.map((meeting) => meeting.history.matchId));
  for (const match of db.matches) {
    if (!eligibleMatchIds.has(match._id)) continue;
    for (const card of match.cards ?? []) {
      const permanentTeamId = seasonTeamToPermanent.get(card.seasonTeamRef);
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
  const summaryA = summarizeSide(candidateMeetings, teamA._id, teamB.name, "A", disciplineA);
  const summaryB = summarizeSide(candidateMeetings, teamB._id, teamA.name, "B", disciplineB);
  const seasonBreakdown = new Map<string, HeadToHeadResponse["seasonBreakdown"][number]>();
  for (const meeting of candidateMeetings) {
    const history = meeting.history;
    const bucket = seasonBreakdown.get(history.seasonId) ?? {
      seasonId: history.seasonId, seasonName: history.seasonName, seasonNumber: history.seasonNumber,
      meetings: 0, teamAWins: 0, draws: 0, teamBWins: 0, teamAGoalsScored: 0, teamBGoalsScored: 0,
      teamACleanSheets: 0, teamBCleanSheets: 0,
    };
    bucket.meetings += 1;
    if (meeting.teamAOutcome === "W") bucket.teamAWins += 1;
    else if (meeting.teamAOutcome === "D") bucket.draws += 1;
    else bucket.teamBWins += 1;
    bucket.teamAGoalsScored += history.teamAScore;
    bucket.teamBGoalsScored += history.teamBScore;
    if (meeting.status === "completed" && history.teamBScore === 0) bucket.teamACleanSheets += 1;
    if (meeting.status === "completed" && history.teamAScore === 0) bucket.teamBCleanSheets += 1;
    seasonBreakdown.set(history.seasonId, bucket);
  }
  const highestScoringMeeting = [...candidateMeetings].sort((a, b) =>
    (b.actualHomeScore + b.actualAwayScore) - (a.actualHomeScore + a.actualAwayScore)
    || b.history.matchDate.localeCompare(a.history.matchDate),
  )[0]?.history ?? null;
  const mostRecentMeeting = allHistory[0] ?? null;
  return {
    teams: { teamA: teamAData, teamB: teamBData },
    completeness: {
      isComplete: incompleteSeasons.length === 0,
      participatingSeasons: commonSeasonIds.size,
      fullyVerifiedSeasons: commonSeasonIds.size - incompleteSeasons.length,
      incompleteSeasons,
    },
    summary: {
      totalMeetings: candidateMeetings.length,
      draws: candidateMeetings.filter((meeting) => meeting.teamAOutcome === "D").length,
      officialResultMeetings: candidateMeetings.filter((meeting) => meeting.history.decidingMethod === "official_result").length,
      teamA: summaryA,
      teamB: summaryB,
      highestScoringMeeting,
      mostRecentMeeting,
    },
    recentMeetings: candidateMeetings.slice(0, 5).map((meeting) => ({
      matchId: meeting.history.matchId,
      seasonId: meeting.history.seasonId,
      seasonName: meeting.history.seasonName,
      matchDate: meeting.history.matchDate,
      teamAScore: meeting.history.teamAScore,
      teamBScore: meeting.history.teamBScore,
      teamAOutcome: meeting.teamAOutcome,
      teamBOutcome: meeting.teamBOutcome,
      decidingMethod: meeting.history.decidingMethod,
    })),
    seasonBreakdown: [...seasonBreakdown.values()].sort((a, b) => b.seasonNumber - a.seasonNumber),
    overallRecentForm: {
      teamA: buildOverallRecentForm(db, teamA._id),
      teamB: buildOverallRecentForm(db, teamB._id),
    },
    allHistory,
  };
}
