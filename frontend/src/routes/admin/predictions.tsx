import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const PredictionsPage = lazyRouteComponent(() => import("@/pages/admin/PredictionsPage"), "PredictionsPage");

export const Route = createFileRoute("/admin/predictions")({
  component: PredictionsPage,
});
