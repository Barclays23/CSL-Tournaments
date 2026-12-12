export type SeasonMatchSortBy = "matchNumber" | "kickoffAt";

/** Mongo sort order for season fixture listings. Match number is the default; kickoff is an explicit alternative. */
export function getSeasonMatchSort(sortBy: SeasonMatchSortBy = "matchNumber"): Record<string, 1> {
  return sortBy === "kickoffAt"
    ? { kickoffAt: 1, matchNumber: 1 }
    : { matchNumber: 1, kickoffAt: 1 };
}

/** Return internal gaps in a season's assigned match-number sequence without renumbering fixtures. */
export function getMissingMatchNumbers(matchNumbers: readonly number[]): number[] {
  const sorted = [...new Set(matchNumbers.filter(value => Number.isSafeInteger(value) && value > 0))]
    .sort((left, right) => left - right);
  const maximum = sorted.at(-1) ?? 0;
  const existing = new Set(sorted);
  const missing: number[] = [];
  for (let value = 1; value < maximum; value += 1) {
    if (!existing.has(value)) missing.push(value);
  }
  return missing;
}
