import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const PredictionCompetitionPage = lazyRouteComponent(
  () => import("@/pages/predictions/PredictionCompetitionPage"),
  "PredictionCompetitionPage",
);

export const Route = createFileRoute("/predictions")({
  component: PredictionCompetitionPage,
});
