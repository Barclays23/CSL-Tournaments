import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const TeamDetailsPage = lazyRouteComponent(() => import("@/pages/teams/TeamDetailsPage"), "TeamDetailsPage");

export const Route = createFileRoute("/admin/teams/$teamId")({
  component: function AdminTeamRoute() {
    const { teamId } = Route.useParams();
    return <TeamDetailsPage teamId={teamId} adminMode />;
  },
});
