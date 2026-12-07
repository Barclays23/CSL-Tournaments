import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const SponsorsPage = lazyRouteComponent(() => import("@/pages/sponsors/SponsorsPage"), "SponsorsPage");

export const Route = createFileRoute("/admin/sponsors")({
  component: SponsorsPage,
});
