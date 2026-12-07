import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const StandingsPage = lazyRouteComponent(() => import("@/pages/standings/StandingsPage"), "StandingsPage");

export const Route = createFileRoute("/standings/")({
  component: StandingsPage,
});
