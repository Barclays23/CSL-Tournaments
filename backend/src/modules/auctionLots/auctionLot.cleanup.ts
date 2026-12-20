import type { SeasonStatus } from "../seasons/season.types.js";

export interface AuctionLotCleanupSnapshot {
  seasonStatus: SeasonStatus;
  fixtures: number;
  awards: number;
  completedOrEliminatedTeams: number;
}

export function getAuctionLotCleanupBlockers(snapshot: AuctionLotCleanupSnapshot): string[] {
  const blockers: string[] = [];

  if (snapshot.seasonStatus !== "draft" && snapshot.seasonStatus !== "upcoming") {
    blockers.push("Auction lots can only be removed or reset while the season is Draft or Upcoming. Return an Active season to Draft first.");
  }
  if (snapshot.fixtures > 0) {
    blockers.push(`Remove all ${snapshot.fixtures} fixture(s) and their event history before clearing or resetting auction lots.`);
  }
  if (snapshot.awards > 0) {
    blockers.push(`Remove all ${snapshot.awards} season award record(s) before clearing or resetting auction lots.`);
  }
  if (snapshot.completedOrEliminatedTeams > 0) {
    blockers.push(`${snapshot.completedOrEliminatedTeams} completed or eliminated SeasonTeam record(s) contain participation history and cannot be cleared or reset.`);
  }

  return blockers;
}
