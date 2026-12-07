import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const PlayerDetailsPage = lazyRouteComponent(() => import("@/pages/players/PlayerDetailsPage"), "PlayerDetailsPage");

export const Route = createFileRoute("/admin/players/$playerId")({
  component: function AdminPlayerRoute() {
    const { playerId } = Route.useParams();
    return <PlayerDetailsPage playerId={playerId} adminMode />;
  },
});
