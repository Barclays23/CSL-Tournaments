import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { AdminPageBanner } from "@/components/admin/AdminPageBanner";
import { GlassCard } from "@/components/ui/GlassCard";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/ErrorState";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getSeasonAwards } from "@/services/seasonAwardService";
import { getSeasonStandings } from "@/services/seasonStatisticsService";
import { getAllAuctionLots, getSeasonById, getSeasonTeams } from "@/services/seasonService";
import { getSeasonGroups, getSeasonMatches } from "@/services/seasonMatchService";
import { SeasonDetailsIconTile } from "@/components/seasons/SeasonDetailsPrimitives";
import { SeasonOverviewSection } from "@/components/seasons/SeasonOverviewSection";
import { SeasonConfigurationSection } from "@/components/seasons/SeasonConfigurationSection";
import { SeasonStatsSection } from "@/components/seasons/SeasonStatsSection";
import { SeasonTeamsSection } from "@/components/seasons/SeasonTeamsSection";
import { SeasonManagerAssignmentsSection } from "@/components/seasons/SeasonManagerAssignmentsSection";
import { SeasonGroupManagementSection } from "@/components/seasons/SeasonGroupManagementSection";
import { SeasonAwardsSection } from "@/components/seasons/SeasonAwardsSection";
import { SeasonOrganizerManagementSection } from "@/components/seasons/SeasonOrganizerManagementSection";


export function SeasonDetailsPage({ seasonId }: { seasonId: string }) {
  return <SeasonDetailsBody seasonId={seasonId} />;
}

function SeasonDetailsBody({ seasonId }: { seasonId: string }) {
  const selectedSeasonQuery = useServiceQuery(() => getSeasonById(seasonId), [seasonId]);
  const selectedSeasonId = seasonId;
  const [completionBlockers, setCompletionBlockers] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const selected = selectedSeasonQuery.data?.data ?? null;

  const seasonTeams = useServiceQuery(
    () =>
      selectedSeasonId
        ? getSeasonTeams(selectedSeasonId)
        : Promise.resolve({ success: true, message: "", data: [] } as Awaited<ReturnType<typeof getSeasonTeams>>),
    [selectedSeasonId],
  );
  const groups = useServiceQuery(
    () =>
      selectedSeasonId
        ? getSeasonGroups(selectedSeasonId)
        : Promise.resolve({ success: true, message: "", data: [] } as Awaited<ReturnType<typeof getSeasonGroups>>),
    [selectedSeasonId],
  );
  const fixtures = useServiceQuery(
    () =>
      selectedSeasonId
        ? getSeasonMatches(selectedSeasonId, { page: 1, limit: 100 })
        : Promise.resolve({
            success: true,
            message: "No season selected",
            data: [],
            pagination: { page: 1, limit: 100, total: 0, totalPages: 0 },
          } as Awaited<ReturnType<typeof getSeasonMatches>>),
    [selectedSeasonId],
  );
  const awardsQuery = useServiceQuery(
    () =>
      selectedSeasonId
        ? getSeasonAwards(selectedSeasonId)
        : Promise.resolve({ success: true, message: "", data: [] } as Awaited<ReturnType<typeof getSeasonAwards>>),
    [selectedSeasonId],
  );
  const disciplineStats = useServiceQuery(
    () =>
      selectedSeasonId
        ? getSeasonStandings(selectedSeasonId)
        : Promise.resolve({
            success: true,
            message: "No season selected",
            data: {
              season: null as never,
              groups: [],
              disciplineRankings: {
                summary: { participatingTeams: 0, totalRecordedCards: 0, lowestDisciplineScore: null },
                groups: [],
              },
            },
          } as Awaited<ReturnType<typeof getSeasonStandings>>),
    [selectedSeasonId],
  );
  const lots = useServiceQuery(
    () =>
      selectedSeasonId
        ? getAllAuctionLots(selectedSeasonId)
        : Promise.resolve({
            success: true,
            message: "",
            data: [],
            pagination: { page: 1, limit: 100, total: 0, totalPages: 0 },
          } as Awaited<ReturnType<typeof getAllAuctionLots>>),
    [selectedSeasonId],
  );

  const registeredTeams = (seasonTeams.data?.data ?? []).filter((team) => team.seasonRef === selectedSeasonId);
  const seasonGroups = useMemo(() => {
    const currentSeasonGroups = (groups.data?.data ?? []).filter((group) => group.seasonRef === selectedSeasonId);
    return Array.from(new Map(currentSeasonGroups.map((group) => [group._id, group])).values()).sort(
      (a, b) =>
        a.displayOrder - b.displayOrder ||
        a.groupName.localeCompare(b.groupName) ||
        a._id.localeCompare(b._id),
    );
  }, [groups.data, selectedSeasonId]);
  const seasonFixtures = fixtures.data?.data ?? [];
  const seasonLots = lots.data?.data ?? [];
  const seasonAwards = Array.isArray(awardsQuery.data?.data)
    ? awardsQuery.data.data.filter((award) => award && Array.isArray(award.recipients))
    : [];
  const awardReadinessBlockers = useMemo(() => {
    const blockers: string[] = [];
    if (seasonFixtures.length === 0) blockers.push("Create fixtures before assigning honours");
    for (const match of seasonFixtures) {
      if (["live", "scheduled", "postponed", "abandoned"].includes(match.status))
        blockers.push("Match " + match.matchNumber + " is " + match.status);
      if (
        match.status === "cancelled" &&
        !match.resolutionHistory?.some(
          (entry) => entry.status === "cancelled" && entry.reason.trim().length >= 3 && Boolean(entry.decidedAt),
        )
      )
        blockers.push("Match " + match.matchNumber + " needs an audited cancellation reason");
      if (match.status === "completed" && match.stage !== "group") {
        const home = typeof match.homeSeasonTeamRef === "object" ? match.homeSeasonTeamRef._id : match.homeSeasonTeamRef;
        const away = typeof match.awaySeasonTeamRef === "object" ? match.awaySeasonTeamRef._id : match.awaySeasonTeamRef;
        const winner =
          typeof match.winnerSeasonTeamRef === "object" ? match.winnerSeasonTeamRef?._id : match.winnerSeasonTeamRef;
        if (!winner || (winner !== home && winner !== away))
          blockers.push("Knockout match " + match.matchNumber + " has no valid winner");
      }
    }
    const pendingLots = seasonLots.filter((lot) => lot.auctionStatus === "pending").length;
    if (pendingLots) blockers.push(pendingLots + " pending auction lot(s) remain");
    return blockers;
  }, [seasonFixtures, seasonLots]);
  const awardsEditable = selected?.status === "active" && awardReadinessBlockers.length === 0;

  const eligibleSeasonTeams = registeredTeams.filter((team) => team.status === "registered" || team.status === "active");
  const expectedSeasonTeams = selected?.auctionSettings?.seasonTeamCount ?? 0;
  const groupTeamCounts = seasonGroups.map((group) => ({
    groupName: group.groupName,
    count: eligibleSeasonTeams.filter((team) => team.groupRef === group._id).length,
  }));
  const groupReadinessBlockers =
    selected?.groupStageEnabled === false
      ? []
      : [
          ...(seasonGroups.length === 0 ? ["Create at least one group."] : []),
          ...(eligibleSeasonTeams.filter((team) => !team.groupRef).length > 0
            ? [`${eligibleSeasonTeams.filter((team) => !team.groupRef).length} participating team(s) still need a group assignment.`]
            : []),
          ...groupTeamCounts
            .filter((group) => group.count > 0 && group.count < 2)
            .map((group) => `${group.groupName} needs at least two participating teams.`),
        ];
  const upcomingReadinessBlockers = [
    ...(!selected?.auctionSettings || !selected.pointsRules || !selected.standingsTieBreakers?.length || !selected.matchRules
      ? ["Complete all season rules and auction settings."]
      : []),
    ...(eligibleSeasonTeams.length < 2 ? ["Register at least two eligible teams."] : []),
    ...(expectedSeasonTeams > 0 && eligibleSeasonTeams.length > expectedSeasonTeams
      ? [`Reduce registrations to the configured limit of ${expectedSeasonTeams} teams.`]
      : []),
    ...groupReadinessBlockers,
  ];
  const activationReadinessBlockers = [
    ...(selected?.auctionLifecycleStatus !== "completed" ? ["Complete the auction and validate every team roster."] : []),
    ...(expectedSeasonTeams > 0 && eligibleSeasonTeams.length !== expectedSeasonTeams
      ? [`Register exactly ${expectedSeasonTeams} eligible teams (currently ${eligibleSeasonTeams.length}).`]
      : []),
    ...groupReadinessBlockers,
    ...(selected?.auctionLifecycleStatus === "completed" && selected.groupStageEnabled !== false
      ? groupTeamCounts
          .filter((group) => group.count === 0)
          .map((group) => `${group.groupName} is empty. Remove the unused group or assign a team before activation.`)
      : []),
  ];
  const fixtureCount = fixtures.data?.pagination?.total ?? seasonFixtures.length;
  const dependenciesExist = Boolean(
    registeredTeams.length + seasonGroups.length + seasonLots.length + fixtureCount + seasonAwards.length > 0 ||
    seasonTeams.loading || groups.loading || fixtures.loading || lots.loading || awardsQuery.loading ||
    seasonTeams.error || groups.error || fixtures.error || lots.error || awardsQuery.error
  );
  const hasAuctionHistory = seasonLots.length > 0;
  const hasFixtures = fixtureCount > 0;
  const preActivation = selected ? ["draft", "upcoming"].includes(selected.status) : false;
  const editable = preActivation && selected?.status !== "completed" && selected?.status !== "archived";
  const identityLocked = !selected || selected.status !== "draft" || dependenciesExist;
  const matchRulesLocked = hasFixtures || !editable;
  const auctionRulesLocked = hasAuctionHistory || !editable;
  const refreshSelected = () => {
    selectedSeasonQuery.reload();
    seasonTeams.reload();
    groups.reload();
    fixtures.reload();
    lots.reload();
    awardsQuery.reload();
    disciplineStats.reload();
  };
  const hasChampion = seasonAwards.some((award) => award.awardType === "champions");
  const hasRunnerUp = seasonAwards.some((award) => award.awardType === "runner_up");
  const completionReadinessBlockers = [
    ...(selected?.auctionLifecycleStatus !== "completed" ? ["Complete the season auction before completing the season."] : []),
    ...awardReadinessBlockers,
    ...(!hasChampion ? ["Assign the Season Champions award."] : []),
    ...(!hasRunnerUp ? ["Assign the Runner-up award."] : []),
  ];
  const canReturnToPreActivation = Boolean(
    selected?.status === "active" &&
    !seasonTeams.loading &&
    !fixtures.loading &&
    !lots.loading &&
    !awardsQuery.loading &&
    !seasonTeams.error &&
    !fixtures.error &&
    !lots.error &&
    !awardsQuery.error &&
    !hasFixtures &&
    seasonAwards.length === 0 &&
    !registeredTeams.some((team) => ["completed", "eliminated"].includes(team.status)),
  );

  /* ΓöÇΓöÇ render ΓöÇΓöÇ */

  return (
    <PageContainer>
      {/* ambient multi-tone glass backdrop (theme tokens only) */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-24 top-20 h-96 w-96 rounded-full bg-primary/25 blur-3xl" />
        <div className="absolute -right-20 top-1/3 h-80 w-80 rounded-full bg-accent/15 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-info/15 blur-3xl" />
        <div className="absolute -right-10 bottom-10 h-64 w-64 rounded-full bg-gold/15 blur-3xl" />
        <div className="absolute left-10 top-2/3 h-60 w-60 rounded-full bg-success/10 blur-3xl" />
      </div>

      <AdminPageBanner
        breadcrumb="Seasons / Workspace"
        title={selected?.name ?? "Season Details"}
        description="Manage this season's configuration, registered teams, groups, auction and competition lifecycle."
      />
      {selectedSeasonQuery.loading ? <Skeleton className="h-32" /> : null}
      {selectedSeasonQuery.error ? (
        <ErrorState message={selectedSeasonQuery.error} onRetry={selectedSeasonQuery.reload} />
      ) : null}

      <div className="space-y-5">
        {selected ? (
          <>
            {/* Hero (primary) ΓÇô lifecycle + edit modal */}
            <SeasonOverviewSection
              key={selected._id}
              selected={selected}
              editable={editable}
              saving={saving}
              setSaving={setSaving}
              identityLocked={identityLocked}
              auctionRulesLocked={auctionRulesLocked}
              matchRulesLocked={matchRulesLocked}
              hasAuctionHistory={hasAuctionHistory}
              hasFixtures={hasFixtures}
              dependenciesExist={dependenciesExist}
              canReturnToPreActivation={canReturnToPreActivation}
              activationReadinessBlockers={activationReadinessBlockers}
              upcomingReadinessBlockers={upcomingReadinessBlockers}
              completionReadinessBlockers={completionReadinessBlockers}
              onCompletionBlockersChange={setCompletionBlockers}
              fixtureCount={fixtureCount}
              onRefresh={refreshSelected}
            />

            {/* Configuration (accent) */}
            <SeasonConfigurationSection selected={selected} seasonFixtures={seasonFixtures} />

            {/* Season-scoped organizers */}
            <SeasonOrganizerManagementSection key={selected._id + "-organizers"} selected={selected} />

            {/* Stats (primary / info / gold / accent tiles) */}
            <SeasonStatsSection
              registeredTeamCount={registeredTeams.length}
              seasonGroupCount={seasonGroups.length}
              auctionLotCount={seasonLots.length}
              fixtureCount={fixtureCount}
            />

            {/* Teams */}
            <SeasonTeamsSection
              key={selected._id}
              selected={selected}
              preActivation={preActivation}
              saving={saving}
              setSaving={setSaving}
              registeredTeams={registeredTeams}
              seasonLots={seasonLots}
              seasonFixtures={seasonFixtures}
              seasonTeamsQuery={{
                loading: seasonTeams.loading,
                error: seasonTeams.error,
                reload: seasonTeams.reload,
              }}
              onRefresh={refreshSelected}
            />

            {/* Management personnel (info) */}
            <SeasonManagerAssignmentsSection
              key={selected._id + "-personnel"}
              selected={selected}
              registeredTeams={registeredTeams}
              saving={saving}
              setSaving={setSaving}
              onRefresh={refreshSelected}
            />

            {/* Groups */}
            <SeasonGroupManagementSection
              key={selected._id}
              selected={selected}
              hasFixtures={hasFixtures}
              preActivation={preActivation}
              saving={saving}
              setSaving={setSaving}
              seasonGroups={seasonGroups}
              registeredTeams={registeredTeams}
              seasonFixtures={seasonFixtures}
              groups={{
                loading: groups.loading,
                error: groups.error,
                hasData: Boolean(groups.data),
                reload: groups.reload,
              }}
              auctionLotCount={seasonLots.length}
              fixtureCount={fixtureCount}
              onRefresh={refreshSelected}
            />

            {/* Awards (gold) */}
            <SeasonAwardsSection
              key={selected._id}
              selected={selected}
              saving={saving}
              setSaving={setSaving}
              awardsQuery={{
                loading: awardsQuery.loading,
                error: awardsQuery.error,
                data: Boolean(awardsQuery.data),
                reload: awardsQuery.reload,
              }}
              seasonAwards={seasonAwards}
              disciplineRankings={disciplineStats.data?.data?.disciplineRankings ?? null}
              disciplineRankingsLoading={disciplineStats.loading}
              awardsEditable={awardsEditable}
              registeredTeams={registeredTeams}
              seasonLots={seasonLots}
              awardReadinessBlockers={awardReadinessBlockers}
              completionBlockers={completionBlockers}
              onClearCompletionBlockers={() => setCompletionBlockers([])}
            />
          </>
        ) : (
          <GlassCard className="p-8 text-center">
            <div className="mx-auto mb-3 flex w-fit">
              <SeasonDetailsIconTile icon={Trophy} tone="primary" />
            </div>
            <h2 className="font-display text-2xl text-fg">Season not found</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              This season could not be loaded. Return to the Season Library and choose an available season.
            </p>
            <Link to="/admin/seasons" className="mt-4 inline-flex">
              <Button variant="surface">Back to Season Library</Button>
            </Link>
          </GlassCard>
        )}
      </div>
    </PageContainer>
  );
}