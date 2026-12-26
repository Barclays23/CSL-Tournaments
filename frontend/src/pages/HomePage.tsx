import { useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { AboutSection } from "@/components/home/AboutSection";
// import { HeroSection } from "@/components/home/sections/HeroSection";
import { AdminActionsSection } from "@/components/home/sections/AdminActionsSection";
import { StatsCardSection } from "@/components/home/sections/StatsCardSection";
import { MatchesSection } from "@/components/home/sections/MatchesSection";
import { StandingsSection } from "@/components/home/sections/StandingsSection";
import { TopScorersSection } from "@/components/home/sections/TopScorersSection";
import { NewsSection } from "@/components/home/sections/NewsSection";
import { OrganizersSection } from "@/components/home/sections/OrganizersSection";
import { SponsorsSection } from "@/components/home/sections/SponsorsSection";
import { HistoricalSection } from "@/components/home/sections/HistoricalSection";
import { useAuth } from "@/contexts/AuthContext";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getSponsors } from "@/services/sponsorService";
import { getDashboardSummary } from "@/services/statisticsService";
import { getSeasons } from "@/services/seasonService";
import {
  getSeasonTopScorers,
  getSeasonStandings,
} from "@/services/seasonStatisticsService";
import { getSeasonMatches } from "@/services/seasonMatchService";
import { getSeasonAwards } from "@/services/seasonAwardService";
import { getNews } from "@/services/newsService";
import type { TopScorer, GroupStanding } from "@/types/statistics.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { selectHomeFeaturedMatch } from "@/utils/homeFeaturedMatch.js";
import { FullAdsBannerSection } from "@/components/home/sections/FullAdsBannerSection";
import { HeroSection2 } from "@/components/home/sections/HeroSection2";

function mapStandings(
  groups: NonNullable<
    Awaited<ReturnType<typeof getSeasonStandings>>["data"]["groups"]
  >,
): GroupStanding[] {
  return groups.map((group) => ({
    groupName: group.groupName,
    rows: group.rows.map((row) => ({
      position: row.position,
      team: {
        _id: row.team.teamId,
        name: row.team.displayName,
        logo: row.team.logo,
        groupName: row.team.groupName,
      },
      played: row.played,
      won: row.won,
      drawn: row.drawn,
      lost: row.lost,
      goalsFor: row.goalsScored,
      goalsAgainst: row.goalsConceded,
      goalDifference: row.goalDifference,
      points: row.points,
      fairPlayScore: row.fairPlayScore,
      qualified: row.qualified,
    })),
  }));
}

export function HomePage() {
  const { isAdmin } = useAuth();
  const dashboard = useServiceQuery(() => getDashboardSummary(), []);
  const seasons = useServiceQuery(() => getSeasons(), []);

  const seasonList = seasons.data?.data ?? [];
  const activeSeason =
    seasonList.find((season) => season.status === "active") ?? seasonList[0];
  const seasonId = activeSeason?._id ?? "";

  const matches = useServiceQuery(
    () =>
      seasonId
        ? getSeasonMatches(seasonId, { page: 1, limit: 100 })
        : Promise.resolve({
            success: true,
            message: "No season",
            data: [] as SeasonMatch[],
          }),
    [seasonId],
  );
  const standings = useServiceQuery(
    () =>
      seasonId
        ? getSeasonStandings(seasonId)
        : Promise.resolve({
            success: true,
            message: "No season",
            data: { season: undefined as never, groups: [], disciplineRankings: { summary: { participatingTeams: 0, totalRecordedCards: 0, lowestDisciplineScore: null }, groups: [] } },
          }),
    [seasonId],
  );
  const scorers = useServiceQuery(
    () =>
      seasonId
        ? getSeasonTopScorers(seasonId)
        : Promise.resolve({
            success: true,
            message: "No season",
            data: { season: undefined as never, items: [] },
          }),
    [seasonId],
  );
  const latestNews = useServiceQuery(
    () => getNews({ page: 1, limit: 3, status: "published" }),
    [],
  );
  const sponsors = useServiceQuery(
    () => getSponsors({ page: 1, limit: 8, status: "active" }),
    [],
  );

  const allMatches = matches.data?.data ?? [];
  const upcomingMatches = allMatches
    .filter((match) => match.status === "scheduled")
    .sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt));
  const featuredMatch = selectHomeFeaturedMatch(allMatches);
  const recentResults = allMatches
    .filter((match) => match.status === "completed")
    .sort((a, b) => b.kickoffAt.localeCompare(a.kickoffAt))
    .slice(0, 3);

  const topScorers: TopScorer[] = (scorers.data?.data.items ?? []).map(
    (scorer) => ({
      rank: scorer.rank,
      player: scorer.player,
      team: scorer.team
        ? {
            _id: scorer.team.teamId,
            name: scorer.team.displayName,
            logo: scorer.team.logo,
            groupName: scorer.team.groupName,
          }
        : null,
      goals: scorer.goals,
    }),
  );
  const standingsGroups = mapStandings(standings.data?.data.groups ?? []);
  const historicalSeasons = seasonList
    .filter((season) => ["completed", "archived"].includes(season.status))
    .sort((a, b) => b.seasonNumber - a.seasonNumber);
  const [historicalSeasonId, setHistoricalSeasonId] = useState("");
  const historicalSeason =
    historicalSeasons.find((season) => season._id === historicalSeasonId) ??
    historicalSeasons[0];

  const historicalAwards = useServiceQuery(
    () =>
      historicalSeason
        ? getSeasonAwards(historicalSeason._id)
        : Promise.resolve({
            success: true,
            message: "No completed season",
            data: [],
          } as Awaited<ReturnType<typeof getSeasonAwards>>),
    [historicalSeason?._id],
  );

  return (
    <div className="min-w-0 w-full">
      {/* dont delete this commented codes */}
      {/* <HeroSection
        activeSeason={activeSeason}
        dashboardSummary={dashboard.data?.data}
        featuredMatch={featuredMatch}
        seasonId={seasonId}
        matchesLoading={matches.loading}
      /> */}

      <HeroSection2
        activeSeason={activeSeason}
        dashboardSummary={dashboard.data?.data}
        featuredMatch={featuredMatch}
        seasonId={seasonId}
        matchesLoading={matches.loading}
      />

      <PageContainer>
        {isAdmin ? <AdminActionsSection /> : null}

        <StatsCardSection
          data={dashboard.data?.data}
          loading={dashboard.loading}
          error={dashboard.error}
          onRetry={dashboard.reload}
        />

        <MatchesSection
          upcoming={upcomingMatches.slice(0, 3)}
          recentResults={recentResults}
          loading={matches.loading}
        />

        <StandingsSection
          groups={standingsGroups}
          loading={standings.loading}
          error={standings.error}
          onRetry={standings.reload}
          isGroupStageCompleted={standings.data?.data.season?.isGroupStageCompleted === true}
        />

        <TopScorersSection
          scorers={topScorers}
          loading={scorers.loading}
        />

        <NewsSection
          articles={latestNews.data?.data ?? []}
          loading={latestNews.loading}
          error={latestNews.error}
          onRetry={latestNews.reload}
        />

        <OrganizersSection
          season={activeSeason ?? null}
          loading={seasons.loading}
        />

        <SponsorsSection
          sponsors={sponsors.data?.data ?? []}
          loading={sponsors.loading}
        />

        <FullAdsBannerSection />

        <HistoricalSection
          seasons={historicalSeasons}
          selectedSeasonId={historicalSeason?._id ?? ""}
          onSeasonChange={setHistoricalSeasonId}
          awards={historicalAwards.data?.data ?? []}
          loading={historicalAwards.loading}
          error={historicalAwards.error}
          onRetry={historicalAwards.reload}
        />
      </PageContainer>

      <AboutSection />
    </div>
  );
}
