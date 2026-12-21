import type { SeasonPointsRules, SeasonTieBreaker } from "../seasons/season.types.js";
import { calculateFairPlayCardCounts, emptyFairPlayCardCounts, getFairPlayScore, type FairPlayCardType } from "../statistics/fairPlayScoring.js";
import type { SeasonMatchStage } from "./seasonMatch.types.js";
import { calculateKnockoutTieAggregate, getKnockoutTieDecidingWinner, type KnockoutTieLeg } from "./seasonMatch.knockoutTieRules.js";

type QualificationTeam = { _id: unknown; displayName: string; groupRef: unknown; status: string };
type QualificationMatch = KnockoutTieLeg & {
  winnerSeasonTeamRef: unknown;
  cards?: Array<{ seasonTeamRef: unknown; cardType: FairPlayCardType }>;
};
const id = (value: unknown) => String(value);

export function groupStageQualifiers(teams: QualificationTeam[], matches: QualificationMatch[], points: SeasonPointsRules, tieBreakers: readonly SeasonTieBreaker[] = ["points", "goalDifference", "goalsScored", "fairPlayScore", "teamNameAsc"], placesPerGroup = 1): Set<string> {
  const groupFairPlayCounts = calculateFairPlayCardCounts(
    matches
      .filter((match) => match.stage === "group")
      .flatMap((match) => (match.cards ?? []).map((card) => ({
        seasonTeamRef: id(card.seasonTeamRef),
        cardType: card.cardType,
      }))),
  );
  const groups = new Map<string, QualificationTeam[]>();
  for (const team of teams) {
    if (!(team.status === "registered" || team.status === "active") || !team.groupRef) continue;
    const key = id(team.groupRef);
    groups.set(key, [...(groups.get(key) ?? []), team]);
  }
  const qualified = new Set<string>();
  for (const groupTeams of groups.values()) {
    const standings = groupTeams.map((team) => ({
      team,
      points: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      fairPlayScore: getFairPlayScore(groupFairPlayCounts.get(id(team._id)) ?? emptyFairPlayCardCounts()),
    }));
    const rows = new Map(standings.map((row) => [id(row.team._id), row]));
    for (const match of matches) {
      if (match.stage !== "group") continue;
      const official = match.resolution?.decision === "official_result" ? match.resolution : null;
      if (match.resolution?.decision === "void") continue;
      if (match.status !== "completed" && official?.decision !== "official_result") continue;
      const home = rows.get(id(match.homeSeasonTeamRef));
      const away = rows.get(id(match.awaySeasonTeamRef));
      if (!home || !away) continue;
      const homeGoals = official?.decision === "official_result" ? official.officialResult?.homeScore ?? 0 : match.goals.filter((goal) => id(goal.scoringSeasonTeamRef) === id(home.team._id)).length;
      const awayGoals = official?.decision === "official_result" ? official.officialResult?.awayScore ?? 0 : match.goals.filter((goal) => id(goal.scoringSeasonTeamRef) === id(away.team._id)).length;
      home.goalsFor += homeGoals; home.goalsAgainst += awayGoals;
      away.goalsFor += awayGoals; away.goalsAgainst += homeGoals;
      if (homeGoals > awayGoals) { home.points += points.win; away.points += points.loss; }
      else if (homeGoals < awayGoals) { away.points += points.win; home.points += points.loss; }
      else { home.points += points.draw; away.points += points.draw; }
    }
    standings.sort((a, b) => {
      for (const key of tieBreakers) {
        const difference = key === "points" ? b.points - a.points
          : key === "goalDifference" ? (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
          : key === "goalsScored" ? b.goalsFor - a.goalsFor
          : key === "fairPlayScore" ? a.fairPlayScore - b.fairPlayScore
          : a.team.displayName.localeCompare(b.team.displayName);
        if (difference) return difference;
      }
      return a.team.displayName.localeCompare(b.team.displayName);
    });
    for (const row of standings.slice(0, placesPerGroup)) qualified.add(id(row.team._id));
  }
  return qualified;
}

export function qualifiedTeamsForStage(
  stage: SeasonMatchStage,
  knockoutStages: readonly import("../seasons/season.types.js").SeasonKnockoutStage[],
  firstStageParticipants: Set<string>,
  matchesByStage: ReadonlyMap<SeasonMatchStage, QualificationMatch[]>,
): Set<string> {
  const winners = (matches: readonly QualificationMatch[], losers = false) => {
    const result = new Set<string>();
    const tieGroups = new Map<string, QualificationMatch[]>();
    for (const match of matches) {
      if (match.tieRef) tieGroups.set(id(match.tieRef), [...(tieGroups.get(id(match.tieRef)) ?? []), match]);
      else if (match.status === "completed" && match.winnerSeasonTeamRef) {
        const winner = id(match.winnerSeasonTeamRef);
        const home = id(match.homeSeasonTeamRef);
        const away = id(match.awaySeasonTeamRef);
        if (winner === home || winner === away) result.add(losers ? (winner === home ? away : home) : winner);
      }
    }
    for (const legs of tieGroups.values()) {
      const aggregate = calculateKnockoutTieAggregate(legs);
      if (!aggregate) continue;
      const winner = getKnockoutTieDecidingWinner(aggregate, legs.find(leg => leg.legNumber === 2) ?? legs[1]);
      if (!winner) continue;
      result.add(losers ? (winner === aggregate.homeTeamRef ? aggregate.awayTeamRef : aggregate.homeTeamRef) : winner);
    }
    return result;
  };
  if (stage === "third_place") return winners(matchesByStage.get("semi_final") ?? [], true);
  if (stage === "group") return new Set();
  const stageIndex = knockoutStages.indexOf(stage);
  if (stageIndex < 0) return new Set();
  if (stageIndex === 0) return new Set(firstStageParticipants);
  return winners(matchesByStage.get(knockoutStages[stageIndex - 1]) ?? []);
}

export function isGroupFixtureResolved(match: QualificationMatch): boolean {
  return match.status === "completed" || ((match.status === "cancelled" || match.status === "abandoned") && (match.resolution?.decision === "official_result" || match.resolution?.decision === "void"));
}

export function assertStageMatchesResolved(matches: QualificationMatch[], label: string): void {
  if (matches.some((match) => match.status !== "completed")) throw new Error(`All ${label} fixtures must be completed before advancing teams`);
}

export function assertGroupFixturesResolved(matches: QualificationMatch[]): void {
  if (matches.some((match) => !isGroupFixtureResolved(match))) throw new Error("Every group-stage fixture must be completed or have an official result / void committee decision before finalization");
}
