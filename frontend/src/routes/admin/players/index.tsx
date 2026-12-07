import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const PlayersPage = lazyRouteComponent(() => import("@/pages/players/PlayersPage"), "PlayersPage");

export const Route = createFileRoute("/admin/players/")({
  component: PlayersPage,
});
