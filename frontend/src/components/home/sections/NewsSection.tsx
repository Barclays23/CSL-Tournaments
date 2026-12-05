import { HomeSectionHeader } from "@/components/home/sections/HomeSectionHeader";
import { NewsArticleCard } from "@/components/news/NewsArticleCard";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import type { NewsArticle } from "@/types/news.types";

export function NewsSection({ articles, loading, error, onRetry }: {
  articles: NewsArticle[];
  loading: boolean;
  error?: string | null;
  onRetry: () => void;
}) {
  return <section className="mt-10">
    <HomeSectionHeader title="Latest News" eyebrow="From the tournament" to="/news" linkLabel="All News" />
    {loading ? <div className="grid gap-4 sm:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-72" />)}</div> : error ? <ErrorState message={error} onRetry={onRetry} /> : (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {articles.slice(0, 3).map(article => <NewsArticleCard key={article._id} article={article} />)}
        {!articles.length ? <p className="text-sm text-muted">Tournament news and announcements will appear here.</p> : null}
      </div>
    )}
  </section>;
}
