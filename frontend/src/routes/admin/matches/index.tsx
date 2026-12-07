import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const MatchesPage = lazyRouteComponent(() => import("@/pages/matches/MatchesPage"), "MatchesPage");

export const Route = createFileRoute("/admin/matches/")({
  validateSearch: (search: Record<string, unknown>): { seasonId?: string } => ({
    seasonId: typeof search.seasonId === "string" ? search.seasonId : undefined,
  }),
  component: function AdminMatchesRoute() {
    const { seasonId } = Route.useSearch();
    return <MatchesPage initialSeasonId={seasonId} managementMode />;
  },
});
