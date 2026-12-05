import { Shield, Sparkles, Swords, Users } from "lucide-react";
import type { DashboardSummary } from "@/types/statistics.types";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";

export function StatsCardSection({ data, loading, error, onRetry }: {
  data?: DashboardSummary;
  loading: boolean;
  error?: string | null;
  onRetry: () => void;
}) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (loading) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>;
  if (!data) return null;

  return <section aria-label="Tournament statistics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <StatCard icon={Swords} label="Matches played" value={data.totalMatchesPlayed} tone="info" />
    <StatCard icon={Sparkles} label="Goals" value={data.totalGoals} hint="Normal goals and own goals" tone="accent" />
    <StatCard icon={Shield} label="Active teams" value={data.activeTeams} tone="gold" />
    <StatCard icon={Users} label="Active players" value={data.activePlayers} tone="success" />
  </section>;
}
