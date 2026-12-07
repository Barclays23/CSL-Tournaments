import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const NewsManagementPage = lazyRouteComponent(() => import("@/pages/admin/NewsManagementPage"), "NewsManagementPage");
export const Route = createFileRoute("/admin/news")({ component: NewsManagementPage });
