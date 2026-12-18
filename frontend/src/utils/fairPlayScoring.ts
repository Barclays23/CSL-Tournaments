import type { SeasonTieBreaker } from "@/types/season.types";

export type FairPlayCardType = "yellow_card" | "second_yellow" | "red_card";
export interface FairPlayCardEvent { seasonTeamRef: string; cardType: FairPlayCardType; }
export interface FairPlayCardCounts { yellowCards: number; secondYellowCards: number; directRedCards: number; }
export interface FairPlayCardPoints extends FairPlayCardCounts { yellowCardPoints: number; secondYellowPoints: number; directRedCardPoints: number; seasonDisciplineScore: number; }

export function emptyFairPlayCardCounts(): FairPlayCardCounts {
  return { yellowCards: 0, secondYellowCards: 0, directRedCards: 0 };
}
export function calculateFairPlayCardCounts(events: Iterable<FairPlayCardEvent>): Map<string, FairPlayCardCounts> {
  const result = new Map<string, FairPlayCardCounts>();
  for (const event of events) {
    const counts = result.get(event.seasonTeamRef) ?? emptyFairPlayCardCounts();
    if (event.cardType === "yellow_card") counts.yellowCards += 1;
    else if (event.cardType === "second_yellow") counts.secondYellowCards += 1;
    else if (event.cardType === "red_card") counts.directRedCards += 1;
    result.set(event.seasonTeamRef, counts);
  }
  return result;
}
export function getFairPlayCardPoints(counts: FairPlayCardCounts): FairPlayCardPoints {
  const yellowCardPoints = counts.yellowCards;
  const secondYellowPoints = counts.secondYellowCards * 2;
  const directRedCardPoints = counts.directRedCards * 3;
  return { ...counts, yellowCardPoints, secondYellowPoints, directRedCardPoints,
    seasonDisciplineScore: yellowCardPoints + secondYellowPoints + directRedCardPoints };
}
export function getFairPlayScore(counts: FairPlayCardCounts): number {
  return getFairPlayCardPoints(counts).seasonDisciplineScore;
}
export function normalizeSeasonTieBreakers(
  tieBreakers: readonly SeasonTieBreaker[] | null | undefined,
  groupStageEnabled = true,
): SeasonTieBreaker[] {
  const defaults: SeasonTieBreaker[] = groupStageEnabled
    ? ["points", "goalDifference", "goalsScored", "fairPlayScore"]
    : ["points", "goalDifference", "goalsScored"];
  const source = tieBreakers ?? defaults;
  const selected = new Set<SeasonTieBreaker>();

  for (const tieBreaker of source) {
    if (tieBreaker === "teamNameAsc" || (!groupStageEnabled && tieBreaker === "fairPlayScore")) continue;
    selected.add(tieBreaker);
  }

  return [...selected, "teamNameAsc"];
}
