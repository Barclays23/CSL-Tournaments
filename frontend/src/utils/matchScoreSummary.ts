import type { SeasonMatch } from "@/types/seasonMatch.types";

export interface MatchSupplementaryScoreRow {
  kind: "aggregate" | "penalty";
  label: "Agg" | "Pen";
  homeScore: number;
  awayScore: number;
}

/**
 * Returns the compact score rows shown beneath the on-field score.
 * Knockout aggregate values are stored in first-leg team order, so the
 * second-leg display reverses them to match the current Home / Away layout.
 */
export function getMatchSupplementaryScoreRows(
  match: Pick<
    SeasonMatch,
    "tieRef" | "legNumber" | "aggregateScore" | "phase" | "penaltyShootout"
  >,
  homeScore: number,
  awayScore: number,
): MatchSupplementaryScoreRow[] {
  const rows: MatchSupplementaryScoreRow[] = [];

  if (match.tieRef) {
    const aggregate = match.aggregateScore ?? (
      match.legNumber === 1 ? { homeScore, awayScore } : null
    );
    if (aggregate) {
      rows.push({
        kind: "aggregate",
        label: "Agg",
        homeScore: match.legNumber === 2 ? aggregate.awayScore : aggregate.homeScore,
        awayScore: match.legNumber === 2 ? aggregate.homeScore : aggregate.awayScore,
      });
    }
  }

  const shootoutStarted = Boolean(
    match.penaltyShootout
    || match.phase === "penalty_shootout"
    || match.phase === "penalty_shootout_completed",
  );
  if (shootoutStarted) {
    rows.push({
      kind: "penalty",
      label: "Pen",
      homeScore: match.penaltyShootout?.homeTeamScore ?? 0,
      awayScore: match.penaltyShootout?.awayTeamScore ?? 0,
    });
  }

  return rows;
}
