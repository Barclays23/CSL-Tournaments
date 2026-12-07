import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const PlayerDetailsPage = lazyRouteComponent(() => import("@/pages/players/PlayerDetailsPage"), "PlayerDetailsPage");

export const Route = createFileRoute("/players/$playerId")({
  component: function PublicPlayerRoute() {
    const { playerId } = Route.useParams();
    return <PlayerDetailsPage playerId={playerId} />;
  },
});
