export interface ActiveSeasonRollbackSnapshot {
  auctionLots: number;
  fixtures: number;
  awards: number;
  completedOrEliminatedTeams: number;
  groupStageCompleted: boolean;
}

export function getActiveSeasonRollbackBlockers(snapshot: ActiveSeasonRollbackSnapshot): string[] {
  const blockers: string[] = [];
  if (snapshot.auctionLots > 0) blockers.push(`Remove all ${snapshot.auctionLots} auction lot(s) before resetting this season.`);
  if (snapshot.fixtures > 0) blockers.push(`Remove all ${snapshot.fixtures} fixture(s) and their event history before resetting this season.`);
  if (snapshot.awards > 0) blockers.push(`Remove all ${snapshot.awards} season award record(s) before resetting this season.`);
  if (snapshot.groupStageCompleted) blockers.push("The group stage has been finalized. Its qualification history cannot be reset as setup data.");
  if (snapshot.completedOrEliminatedTeams > 0) {
    blockers.push(`${snapshot.completedOrEliminatedTeams} completed or eliminated SeasonTeam record(s) contain terminal participation history and cannot be reset.`);
  }
  return blockers;
}
