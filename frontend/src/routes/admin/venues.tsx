import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const VenuesPage = lazyRouteComponent(() => import("@/pages/admin/VenuesPage"), "VenuesPage");
export const Route = createFileRoute("/admin/venues")({ component: VenuesPage });
