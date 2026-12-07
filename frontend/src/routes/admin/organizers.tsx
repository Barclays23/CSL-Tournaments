import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const OrganizersPage = lazyRouteComponent(() => import("@/pages/admin/OrganizersPage"), "OrganizersPage");
export const Route = createFileRoute("/admin/organizers")({ component: OrganizersPage });
