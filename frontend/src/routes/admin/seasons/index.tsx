import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const SeasonsPage = lazyRouteComponent(() => import("@/pages/admin/SeasonsPage"), "SeasonsPage");

export const Route = createFileRoute("/admin/seasons/")({
  component: SeasonsPage,
});
