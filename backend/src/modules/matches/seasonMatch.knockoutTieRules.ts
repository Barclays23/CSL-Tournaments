import type { SeasonMatchStage } from "./seasonMatch.types.js";
import type { SeasonFixtureFormats, SeasonFixtureLegFormat, SeasonKnockoutStage } from "../seasons/season.types.js";

export function getFixtureLegFormat(
  stage: SeasonMatchStage,
  formats: Partial<SeasonFixtureFormats> | null | undefined,
): SeasonFixtureLegFormat {
  if (stage === "group") return formats?.groupStage === "two_leg" ? "two_leg" : "single_leg";
  if (stage === "third_place") return formats?.thirdPlace === "two_leg" ? "two_leg" : "single_leg";
  return formats?.knockoutStages?.[stage as SeasonKnockoutStage] === "two_leg" ? "two_leg" : "single_leg";
}

export interface KnockoutTieLeg {
  _id?: unknown;
  tieRef?: unknown;
  legNumber?: 1 | 2;
  stage: SeasonMatchStage;
  status: string;
  homeSeasonTeamRef: unknown;
  awaySeasonTeamRef: unknown;
  goals: Array<{ scoringSeasonTeamRef: unknown }>;
  resolution?: { decision?: string; officialResult?: { homeScore: number; awayScore: number } | null } | null;
  penaltyShootout?: { status: string; homeTeamScore: number; awayTeamScore: number } | null;
  tossDecision?: { winnerSeasonTeamRef: unknown } | null;
  winnerSeasonTeamRef?: unknown;
}
export interface KnockoutTieAggregate {
  homeTeamRef: string;
  awayTeamRef: string;
  homeScore: number;
  awayScore: number;
  completedLegs: number;
  isComplete: boolean;
  winnerSeasonTeamRef: string | null;
}
const refId = (value: unknown) => String(value);

function getLegScore(leg: KnockoutTieLeg): { home: number; away: number } {
  if (leg.resolution?.decision === "official_result" && leg.resolution.officialResult) {
    return { home: leg.resolution.officialResult.homeScore, away: leg.resolution.officialResult.awayScore };
  }
  const home = refId(leg.homeSeasonTeamRef);
  const away = refId(leg.awaySeasonTeamRef);
  return {
    home: leg.goals.filter(goal => refId(goal.scoringSeasonTeamRef) === home).length,
    away: leg.goals.filter(goal => refId(goal.scoringSeasonTeamRef) === away).length,
  };
}

export function calculateKnockoutTieAggregate(legs: readonly KnockoutTieLeg[]): KnockoutTieAggregate | null {
  if (legs.length !== 2) return null;
  const ordered = [...legs].sort((a, b) => (a.legNumber ?? 1) - (b.legNumber ?? 1));
  const first = ordered[0];
  const second = ordered[1];
  if ((first.legNumber ?? 1) !== 1 || second.legNumber !== 2) return null;
  const homeTeamRef = refId(first.homeSeasonTeamRef);
  const awayTeamRef = refId(first.awaySeasonTeamRef);
  if (refId(second.homeSeasonTeamRef) !== awayTeamRef || refId(second.awaySeasonTeamRef) !== homeTeamRef) return null;
  let homeScore = 0;
  let awayScore = 0;
  let completedLegs = 0;
  for (const leg of ordered) {
    if (leg.status !== "completed") continue;
    const score = getLegScore(leg);
    if (leg.legNumber === 1) {
      homeScore += score.home;
      awayScore += score.away;
    } else {
      homeScore += score.away;
      awayScore += score.home;
    }
    completedLegs += 1;
  }
  const isComplete = completedLegs === 2;
  const winnerSeasonTeamRef = !isComplete || homeScore === awayScore
    ? null
    : homeScore > awayScore ? homeTeamRef : awayTeamRef;
  return { homeTeamRef, awayTeamRef, homeScore, awayScore, completedLegs, isComplete, winnerSeasonTeamRef };
}

export function getKnockoutTieDecidingWinner(
  aggregate: KnockoutTieAggregate,
  decidingLeg: KnockoutTieLeg,
): string | null {
  if (!aggregate.isComplete) return null;
  if (aggregate.winnerSeasonTeamRef) return aggregate.winnerSeasonTeamRef;
  const shootout = decidingLeg.penaltyShootout;
  if (shootout?.status === "completed" && shootout.homeTeamScore !== shootout.awayTeamScore) {
    return shootout.homeTeamScore > shootout.awayTeamScore
      ? refId(decidingLeg.homeSeasonTeamRef)
      : refId(decidingLeg.awaySeasonTeamRef);
  }
  const tossWinner = decidingLeg.tossDecision?.winnerSeasonTeamRef;
  return tossWinner ? refId(tossWinner) : null;
}
