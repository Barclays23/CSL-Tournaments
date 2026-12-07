import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const TeamDetailsPage = lazyRouteComponent(() => import("@/pages/teams/TeamDetailsPage"), "TeamDetailsPage");

export const Route = createFileRoute("/teams/$teamId")({
  component: function PublicTeamRoute() {
    const { teamId } = Route.useParams();
    return <TeamDetailsPage teamId={teamId} />;
  },
});
