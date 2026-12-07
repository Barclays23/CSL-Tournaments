import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const ManagersPage = lazyRouteComponent(() => import("@/pages/managers/ManagersPage"), "ManagersPage");

export const Route = createFileRoute("/admin/managers")({
  component: ManagersPage,
});
