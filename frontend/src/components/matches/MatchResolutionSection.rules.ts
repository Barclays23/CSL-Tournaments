export type ResolutionErrorScope = "schedule" | "official_result" | "void" | "reason" | "general";

export function isResolutionErrorVisible(scope: ResolutionErrorScope, decision: string): boolean {
  if (scope === "reason" || scope === "general") return true;
  if (scope === "schedule") return decision === "reschedule" || decision === "resume" || decision === "replay";
  if (scope === "void") return decision === "void";
  return decision === "official_result";
}

export function shouldClearResolutionError(scope: ResolutionErrorScope, previousDecision: string, nextDecision: string): boolean {
  if (previousDecision === nextDecision || scope === "reason") return false;
  return !isResolutionErrorVisible(scope, nextDecision);
}
