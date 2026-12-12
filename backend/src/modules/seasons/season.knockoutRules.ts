import type { SeasonKnockoutStage } from "./season.types.js";

export const KNOCKOUT_STAGE_ORDER = ["round_of_16", "quarter_final", "semi_final", "final"] as const satisfies readonly SeasonKnockoutStage[];
export const DEFAULT_KNOCKOUT_STAGES: SeasonKnockoutStage[] = [...KNOCKOUT_STAGE_ORDER];
export const DEFAULT_THIRD_PLACE_MATCH_ENABLED = true;

export function getKnockoutFormatIssues(stages: readonly string[], thirdPlaceMatchEnabled: boolean): string[] {
  const issues: string[] = [];
  if (!stages.length) issues.push("Select at least one knockout stage.");
  if (new Set(stages).size !== stages.length) issues.push("Knockout stages must not contain duplicates.");
  if (stages.some((stage) => !KNOCKOUT_STAGE_ORDER.includes(stage as SeasonKnockoutStage))) issues.push("Only supported knockout stages may be selected.");
  if (thirdPlaceMatchEnabled && !stages.includes("semi_final")) issues.push("A third-place match can only be enabled when Semi-Final is configured.");
  return issues;
}
