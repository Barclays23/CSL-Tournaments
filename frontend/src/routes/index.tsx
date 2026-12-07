import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const HomePage = lazyRouteComponent(() => import("@/pages/HomePage"), "HomePage");

export const Route = createFileRoute("/")({
  component: HomePage,
});
