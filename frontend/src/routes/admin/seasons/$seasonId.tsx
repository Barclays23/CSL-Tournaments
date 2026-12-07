import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const SeasonDetailsPage = lazyRouteComponent(() => import("@/pages/admin/SeasonDetailsPage"), "SeasonDetailsPage");

export const Route = createFileRoute("/admin/seasons/$seasonId")({
  component: function SeasonWorkspaceRoute() {
    const { seasonId } = Route.useParams();
    return <SeasonDetailsPage seasonId={seasonId} />;
  },
});
