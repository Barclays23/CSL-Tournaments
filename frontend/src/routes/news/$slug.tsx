import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const NewsDetailsPage = lazyRouteComponent(() => import("@/pages/news/NewsDetailsPage"), "NewsDetailsPage");
export const Route = createFileRoute("/news/$slug")({
  component: function NewsArticleRoute() {
    const { slug } = Route.useParams();
    return <NewsDetailsPage slug={slug} />;
  },
});
