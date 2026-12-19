import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const PredictionCompetitionPage = lazyRouteComponent(
  () => import("@/pages/predictions/PredictionCompetitionPage"),
  "PredictionCompetitionPage",
);

export const Route = createFileRoute("/predictions")({
  validateSearch: (search: Record<string, unknown>): { seasonId?: string } => ({
    seasonId: typeof search.seasonId === "string" ? search.seasonId : undefined,
  }),
  component: PredictionCompetitionPage,
});
