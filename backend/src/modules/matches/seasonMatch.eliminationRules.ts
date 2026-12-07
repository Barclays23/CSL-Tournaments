import { AppError } from "../../shared/errors/appError.js";
import type { SeasonMatchStage } from "./seasonMatch.types.js";

const ELIMINATING_KNOCKOUT_STAGES = new Set<SeasonMatchStage>([
  "round_of_16",
  "quarter_final",
  "third_place",
  "final",
]);

export function getKnockoutLoserToEliminate(
  stage: SeasonMatchStage,
  homeSeasonTeamRef: unknown,
  awaySeasonTeamRef: unknown,
  winnerSeasonTeamRef: unknown,
): string | null {
  if (stage === "group" || stage === "semi_final") return null;
  if (!ELIMINATING_KNOCKOUT_STAGES.has(stage)) return null;
  const homeId = String(homeSeasonTeamRef ?? "");
  const awayId = String(awaySeasonTeamRef ?? "");
  const winnerId = String(winnerSeasonTeamRef ?? "");
  if (!homeId || !awayId || homeId === awayId || (winnerId !== homeId && winnerId !== awayId)) {
    throw new AppError("A valid participating winner is required before the losing team can be eliminated.", 422, "KNOCKOUT_WINNER_REQUIRED");
  }
  return winnerId === homeId ? awayId : homeId;
}

export function knockoutEliminationReason(stage: SeasonMatchStage, matchNumber: number): string {
  return `Knockout result: eliminated after Match ${matchNumber} (${stage}).`;
}
