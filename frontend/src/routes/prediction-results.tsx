import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const PredictionResultsPage = lazyRouteComponent(
  () => import("@/pages/predictions/PredictionResultsPage"),
  "PredictionResultsPage",
);

export const Route = createFileRoute("/prediction-results")({
  validateSearch: (search: Record<string, unknown>): { seasonId?: string; matchId?: string } => ({
    seasonId: typeof search.seasonId === "string" ? search.seasonId : undefined,
    matchId: typeof search.matchId === "string" ? search.matchId : undefined,
  }),
  component: PredictionResultsPage,
});
