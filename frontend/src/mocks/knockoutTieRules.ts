import type { MockSeasonMatch } from "./seasonSeed.js";

export interface MockKnockoutTieAggregate {
  homeTeamRef: string;
  awayTeamRef: string;
  homeScore: number;
  awayScore: number;
  completedLegs: number;
  isComplete: boolean;
  winnerSeasonTeamRef: string | null;
}
function score(leg: MockSeasonMatch) {
  const official = leg.resolution?.decision === "official_result" ? leg.resolution.officialResult : null;
  if (official) return { home: official.homeScore, away: official.awayScore };
  return {
    home: leg.goals.filter(goal => goal.scoringSeasonTeamRef === leg.homeSeasonTeamRef).length,
    away: leg.goals.filter(goal => goal.scoringSeasonTeamRef === leg.awaySeasonTeamRef).length,
  };
}
export function calculateMockKnockoutTieAggregate(legs: readonly MockSeasonMatch[]): MockKnockoutTieAggregate | null {
  if (legs.length !== 2) return null;
  const ordered = [...legs].sort((a,b) => (a.legNumber ?? 1) - (b.legNumber ?? 1));
  const first = ordered[0], second = ordered[1];
  if ((first.legNumber ?? 1) !== 1 || second.legNumber !== 2
    || first.homeSeasonTeamRef !== second.awaySeasonTeamRef
    || first.awaySeasonTeamRef !== second.homeSeasonTeamRef) return null;
  let homeScore = 0, awayScore = 0, completedLegs = 0;
  for (const leg of ordered) {
    if (leg.status !== "completed") continue;
    const result = score(leg);
    if (leg.legNumber === 1) { homeScore += result.home; awayScore += result.away; }
    else { homeScore += result.away; awayScore += result.home; }
    completedLegs += 1;
  }
  const isComplete = completedLegs === 2;
  return {
    homeTeamRef: first.homeSeasonTeamRef,
    awayTeamRef: first.awaySeasonTeamRef,
    homeScore,
    awayScore,
    completedLegs,
    isComplete,
    winnerSeasonTeamRef: !isComplete || homeScore === awayScore ? null : homeScore > awayScore ? first.homeSeasonTeamRef : first.awaySeasonTeamRef,
  };
}
export function getMockKnockoutTieWinner(aggregate: MockKnockoutTieAggregate, decidingLeg: MockSeasonMatch): string | null {
  if (!aggregate.isComplete) return null;
  if (aggregate.winnerSeasonTeamRef) return aggregate.winnerSeasonTeamRef;
  const shootout = decidingLeg.penaltyShootout;
  if (shootout?.status === "completed" && shootout.homeTeamScore !== shootout.awayTeamScore) {
    return shootout.homeTeamScore > shootout.awayTeamScore ? decidingLeg.homeSeasonTeamRef : decidingLeg.awaySeasonTeamRef;
  }
  return decidingLeg.tossDecision?.winnerSeasonTeamRef ?? null;
}
