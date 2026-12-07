import type { SeasonKnockoutStage } from "./season.types.js";

export const KNOCKOUT_STAGE_ORDER = ["round_of_16", "quarter_final", "semi_final", "final"] as const satisfies readonly SeasonKnockoutStage[];
export const DEFAULT_KNOCKOUT_STAGES: SeasonKnockoutStage[] = [...KNOCKOUT_STAGE_ORDER];
export const DEFAULT_THIRD_PLACE_MATCH_ENABLED = true;

export function getKnockoutFormatIssues(stages: readonly string[], thirdPlaceMatchEnabled: boolean): string[] {
  const issues: string[] = [];
  if (!stages.length) issues.push("Select at least one knockout stage.");
  if (new Set(stages).size !== stages.length) issues.push("Knockout stages must not contain duplicates.");
  const positions = stages.map((stage) => KNOCKOUT_STAGE_ORDER.indexOf(stage as SeasonKnockoutStage));
  if (positions.some((position) => position < 0)) issues.push("Only supported knockout stages may be selected.");
  else if (positions.some((position, index) => index > 0 && position <= positions[index - 1])) issues.push("Knockout stages must follow the order Round of 16, Quarter-Final, Semi-Final, Final.");
  if (stages.at(-1) !== "final") issues.push("Final must be the last configured knockout stage.");
  if (thirdPlaceMatchEnabled && !stages.includes("semi_final")) issues.push("A third-place match can only be enabled when Semi-Final is configured.");
  return issues;
}
