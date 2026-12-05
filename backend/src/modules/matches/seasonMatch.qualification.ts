import type { SeasonPointsRules, SeasonTieBreaker } from "../seasons/season.types.js";
import type { SeasonMatchStage } from "./seasonMatch.types.js";

type QualificationTeam = { _id: unknown; displayName: string; groupRef: unknown; status: string };
type QualificationMatch = { stage: SeasonMatchStage; status: string; homeSeasonTeamRef: unknown; awaySeasonTeamRef: unknown; goals: Array<{ scoringSeasonTeamRef: unknown }>; winnerSeasonTeamRef: unknown };
type Standing = { team: QualificationTeam; points: number; goalsFor: number; goalsAgainst: number; };
const id = (value: unknown) => String(value);

function compareStandings(a: Standing, b: Standing, tieBreakers: readonly SeasonTieBreaker[]): number {
  for (const key of tieBreakers) {
    let difference = 0;
    if (key === "points") difference = b.points - a.points;
    else if (key === "goalDifference") difference = (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst);
    else if (key === "goalsScored") difference = b.goalsFor - a.goalsFor;
    else if (key === "teamNameAsc") difference = a.team.displayName.localeCompare(b.team.displayName);
    if (difference) return difference;
  }
  return a.team.displayName.localeCompare(b.team.displayName);
}

export function groupStageQualifiers(
  teams: QualificationTeam[],
  matches: QualificationMatch[],
  points: SeasonPointsRules,
  tieBreakers: readonly SeasonTieBreaker[] = ["points", "goalDifference", "goalsScored", "teamNameAsc"],
  placesPerGroup = 2,
): Set<string> {
  const groups = new Map<string, QualificationTeam[]>();
  for (const team of teams) {
    if (!(team.status === "registered" || team.status === "active") || !team.groupRef) continue;
    const key = id(team.groupRef);
    groups.set(key, [...(groups.get(key) ?? []), team]);
  }

  const qualified = new Set<string>();
  for (const groupTeams of groups.values()) {
    const standings: Standing[] = groupTeams.map((team) => ({ team, points: 0, goalsFor: 0, goalsAgainst: 0 }));
    const rows = new Map(standings.map((row) => [id(row.team._id), row]));

    for (const match of matches) {
      if (match.stage !== "group" || match.status !== "completed") continue;
      const home = rows.get(id(match.homeSeasonTeamRef));
      const away = rows.get(id(match.awaySeasonTeamRef));
      if (!home || !away) continue;
      const homeGoals = match.goals.filter((goal) => id(goal.scoringSeasonTeamRef) === id(home.team._id)).length;
      const awayGoals = match.goals.filter((goal) => id(goal.scoringSeasonTeamRef) === id(away.team._id)).length;

      home.goalsFor += homeGoals;
      home.goalsAgainst += awayGoals;
      away.goalsFor += awayGoals;
      away.goalsAgainst += homeGoals;

      if (homeGoals > awayGoals) {
        home.points += points.win;
        away.points += points.loss;
      } else if (homeGoals < awayGoals) {
        away.points += points.win;
        home.points += points.loss;
      } else {
        home.points += points.draw;
        away.points += points.draw;
      }
    }

    standings.sort((a, b) => compareStandings(a, b, tieBreakers));
    for (const row of standings.slice(0, placesPerGroup)) qualified.add(id(row.team._id));
  }
  return qualified;
}

export function qualifiedTeamsForStage(
  stage: SeasonMatchStage,
  groupQualifiers: Set<string>,
  eligibleSeasonTeamIds: Set<string>,
  groupStageEnabled: boolean,
  roundOf16: QualificationMatch[],
  quarterFinals: QualificationMatch[],
  semiFinals: QualificationMatch[],
): Set<string> {
  const winners = (matches: QualificationMatch[], losers = false) => {
    const result = new Set<string>();
    for (const match of matches) {
      if (match.status !== "completed" || !match.winnerSeasonTeamRef) continue;
      const winner = id(match.winnerSeasonTeamRef);
      if (losers) {
        const home = id(match.homeSeasonTeamRef);
        const away = id(match.awaySeasonTeamRef);
        result.add(winner === home ? away : home);
      } else {
        result.add(winner);
      }
    }
    return result;
  };

  // When group stage is enabled, an empty qualifier set must stay empty.
  // Falling back to every registered team would bypass qualification.
  const initialEntrants = groupStageEnabled ? groupQualifiers : eligibleSeasonTeamIds;

  if (stage === "round_of_16") return new Set(initialEntrants);
  if (stage === "quarter_final") return roundOf16.length ? winners(roundOf16) : new Set(initialEntrants);
  if (stage === "semi_final") {
    if (quarterFinals.length) return winners(quarterFinals);
    if (roundOf16.length) return winners(roundOf16);
    return new Set(initialEntrants);
  }
  if (stage === "final") return winners(semiFinals);
  if (stage === "third_place") return winners(semiFinals, true);
  return new Set();
}

export function assertStageMatchesResolved(matches: QualificationMatch[], label: string): void {
  if (matches.some((match) => match.status !== "completed")) {
    throw new Error(`All ${label} fixtures must be completed before advancing teams`);
  }
}