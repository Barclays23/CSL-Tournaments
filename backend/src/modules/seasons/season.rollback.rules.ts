export interface ActiveSeasonRollbackSnapshot {
  auctionLots: number;
  fixtures: number;
  awards: number;
  completedOrEliminatedTeams: number;
  groupStageCompleted: boolean;
}

export function getActiveSeasonRollbackBlockers(snapshot: ActiveSeasonRollbackSnapshot): string[] {
  const blockers: string[] = [];
  // Auction lots are explicitly cleared by the rollback transaction after
  // the fixture, award and terminal-team history checks pass.
  if (snapshot.fixtures > 0) blockers.push(`Remove all ${snapshot.fixtures} fixture(s) and their event history before resetting this season.`);
  if (snapshot.awards > 0) blockers.push(`Remove all ${snapshot.awards} season award record(s) before resetting this season.`);
  // The finalized flag is reset during rollback, but only after the repository
  // confirms that no fixtures or terminal SeasonTeam history remain.
  if (snapshot.completedOrEliminatedTeams > 0) {
    blockers.push(`${snapshot.completedOrEliminatedTeams} completed or eliminated SeasonTeam record(s) contain terminal participation history and cannot be reset.`);
  }
  return blockers;
}
