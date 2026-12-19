import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const MyPredictionsPage = lazyRouteComponent(
  () => import("@/pages/predictions/MyPredictionsPage"),
  "MyPredictionsPage",
);

export const Route = createFileRoute("/my-predictions")({
  component: MyPredictionsPage,
});
