export interface SeasonTeamJerseyNumberChange {
  auctionLotId: string;
  jerseyNo: number | null;
}

/** Validate a complete jersey-number snapshot for the current Sold squad. */
export function getSeasonTeamJerseyNumberBlockers(
  currentSoldLotIds: string[],
  updates: SeasonTeamJerseyNumberChange[],
): string[] {
  const blockers: string[] = [];
  const submittedIds = updates.map((item) => item.auctionLotId);
  const uniqueSubmittedIds = new Set(submittedIds);
  const currentIds = new Set(currentSoldLotIds);

  if (uniqueSubmittedIds.size !== submittedIds.length) {
    blockers.push("A player appears more than once in the jersey-number update.");
  }
  if (
    updates.length !== currentIds.size ||
    submittedIds.some((lotId) => !currentIds.has(lotId))
  ) {
    blockers.push("The current squad changed. Refresh the team details page and try again.");
  }

  if (updates.some((item) => item.jerseyNo !== null &&
    (!Number.isInteger(item.jerseyNo) || item.jerseyNo < 1 || item.jerseyNo > 99))) {
    blockers.push("Jersey numbers must be whole numbers between 1 and 99.");
  }

  const jerseyNumbers = updates
    .map((item) => item.jerseyNo)
    .filter((number): number is number => number !== null);
  if (new Set(jerseyNumbers).size !== jerseyNumbers.length) {
    blockers.push("Each player in a team must have a unique jersey number.");
  }

  return [...new Set(blockers)];
}
