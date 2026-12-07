import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const NewsPage = lazyRouteComponent(() => import("@/pages/news/NewsPage"), "NewsPage");
export const Route = createFileRoute("/news/")({ component: NewsPage });
