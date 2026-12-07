import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const TeamsPage = lazyRouteComponent(() => import("@/pages/teams/TeamsPage"), "TeamsPage");

export const Route = createFileRoute("/admin/teams/")({
  component: TeamsPage,
});
