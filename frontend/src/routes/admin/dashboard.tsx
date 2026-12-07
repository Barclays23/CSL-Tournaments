import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const AdminDashboardPage = lazyRouteComponent(() => import("@/pages/admin/AdminDashboardPage"), "AdminDashboardPage");

export const Route = createFileRoute("/admin/dashboard")({
  component: AdminDashboardPage,
});
