import { useState } from "react";
import { ManOfTheMatchSection } from "@/components/matches/ManOfTheMatchSection";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useConfirm } from "@/contexts/ConfirmContext";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { MatchDetailsHeader } from "@/components/matches/MatchDetailsHeader";
import { MatchScoreboard } from "@/components/matches/MatchScoreboard";
import { MatchDetailDrawers } from "@/components/matches/MatchDetailDrawers";
import { MatchFixtureEditDrawer } from "@/components/matches/MatchFixtureEditDrawer";
import { MatchOperationsPanel } from "@/components/matches/MatchOperationsPanel";
import { HeadToHeadSection } from "@/components/matches/HeadToHeadSection";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { useLiveScoreboardRefresh } from "@/hooks/useLiveScoreboardRefresh";
import { isScoreboardPollingEligible } from "@/utils/scoreboardPolling";
import {
  addSeasonMatchGoal,
  addSeasonMatchOnFieldPenalty,
  updateSeasonMatchOnFieldPenalty,
  deleteSeasonMatchOnFieldPenalty,
  addSeasonMatchCard,
  reopenCompletedSeasonMatch,
  deleteSeasonMatchGoal,
  deleteSeasonMatchCard,
  getSeasonMatchById,
  getSeasonGroups,
  updateSeasonMatch,
  updateSeasonMatchGoal,
  addSeasonMatchShootoutKick,
  updateSeasonMatchShootoutKick,
  deleteSeasonMatchShootoutKick,
  reopenSeasonMatchShootout,
  updateSeasonMatchCard,
  setSeasonMatchManOfTheMatch,
  clearSeasonMatchManOfTheMatch,
} from "@/services/seasonMatchService";
import {
  getSeasonById,
  getSeasonTeams,
  getAllAuctionLots,
} from "@/services/seasonService";
import { getVenues } from "@/services/venueService";
import type {
  SeasonMatch,
  SeasonMatchCardType,
  SeasonMatchWrite,
  MatchTimedPeriod,
  SeasonShootoutKickWrite,
  SeasonShootoutKickUpdateWrite,
} from "@/types/seasonMatch.types";
import type { OnFieldPenaltyOutcome } from "@/components/matches/PenaltyManagementDrawer";
import type { SeasonGoalWrite, SeasonOnFieldPenaltyWrite } from "@/services/seasonMatchService";
import { refId } from "@/utils/refs";
import {
  canReopenPenaltyShootout,
  getNextShootoutTeamId,
  getShootoutKickOrderError,
  getShootoutKickDeleteError,
} from "@/utils/penaltyShootout";
import { canEditSeasonMatch } from "@/utils/seasonMatchPermissions";
import {
  buildEvents,
  lotPlayer,
  lotTeamId,
  teamDetails,
} from "@/utils/matchDetails";
import {
  getAvailableEventPeriods,
  getDefaultEventTiming,
  getPeriodBoundaryMinute,
  isEventTimeAheadOfClock,
} from "@/utils/matchTiming";

const getCurrentMatchTimestamp = (): number => Date.now();

export function SeasonMatchDetailsPage(props: {
  seasonId: string;
  matchId: string;
  adminMode?: boolean;
}) {
  const { seasonId, matchId } = props;
  const adminMode = props.adminMode ?? false;
  const { isAdmin } = useAuth();
  const canAccessAdminTools = adminMode && isAdmin;
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [savingMatch, setSavingMatch] = useState(false);
  const [goalTeamId, setGoalTeamId] = useState("");
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalType, setGoalType] = useState<"normal" | "own_goal">("normal");
  const [goalReason, setGoalReason] = useState("");
  const [goalPlayerId, setGoalPlayerId] = useState("");
  const [goalPeriod, setGoalPeriod] = useState<MatchTimedPeriod | null>(null);
  const [goalMinute, setGoalMinute] = useState(1);
  const [goalAddedMinutes, setGoalAddedMinutes] = useState(0);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);
  const [penaltyOpen, setPenaltyOpen] = useState(false);
  const [penaltyTeamId, setPenaltyTeamId] = useState("");
  const [penaltyPlayerId, setPenaltyPlayerId] = useState("");
  const [penaltyOutcome, setPenaltyOutcome] = useState<OnFieldPenaltyOutcome>("scored");
  const [penaltyPeriod, setPenaltyPeriod] = useState<MatchTimedPeriod | null>(null);
  const [penaltyMinute, setPenaltyMinute] = useState(1);
  const [penaltyAddedMinutes, setPenaltyAddedMinutes] = useState(0);
  const [penaltyReason, setPenaltyReason] = useState("");
  const [penaltyError, setPenaltyError] = useState<string | null>(null);
  const [editingPenaltyGoalId, setEditingPenaltyGoalId] = useState<string | null>(null);
  const [editingPenaltyEventId, setEditingPenaltyEventId] = useState<string | null>(null);
  const [savingPenalty, setSavingPenalty] = useState(false);
  const [cardTeamId, setCardTeamId] = useState("");
  const [cardType, setCardType] = useState<SeasonMatchCardType>("yellow_card");
  const [cardReason, setCardReason] = useState("");
  const [cardPlayerId, setCardPlayerId] = useState("");
  const [cardPeriod, setCardPeriod] = useState<MatchTimedPeriod | null>(null);
  const [cardMinute, setCardMinute] = useState(1);
  const [cardAddedMinutes, setCardAddedMinutes] = useState(0);
  const [cardOpen, setCardOpen] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [savingCard, setSavingCard] = useState(false);
  const [shootoutOpen, setShootoutOpen] = useState(false);
  const [editingShootoutKickId, setEditingShootoutKickId] = useState<string | null>(null);
  const [shootoutSequence, setShootoutSequence] = useState(1);
  const [shootoutTeamId, setShootoutTeamId] = useState("");
  const [shootoutPlayerId, setShootoutPlayerId] = useState("");
  const [shootoutResult, setShootoutResult] = useState<"scored" | "missed" | "saved">("scored");
  const [shootoutReason, setShootoutReason] = useState("");
  const [savingShootout, setSavingShootout] = useState(false);
  const [shootoutError, setShootoutError] = useState<string | null>(null);
  const [savingCompletedReopen, setSavingCompletedReopen] = useState(false);

  const matchQuery = useServiceQuery(
    () => getSeasonMatchById(seasonId, matchId),
    [seasonId, matchId],
  );
  const seasonQuery = useServiceQuery(
    () => getSeasonById(seasonId),
    [seasonId],
  );
  const teamsQuery = useServiceQuery(
    () => getSeasonTeams(seasonId),
    [seasonId],
    canAccessAdminTools,
  );
  const groupsQuery = useServiceQuery(
    () => getSeasonGroups(seasonId),
    [seasonId],
    canAccessAdminTools || matchQuery.data?.data?.stage === "group",
  );
  const venuesQuery = useServiceQuery(() => getVenues("all"), [], canAccessAdminTools);
  const lotsQuery = useServiceQuery(
    () => getAllAuctionLots(seasonId),
    [seasonId],
    canAccessAdminTools || Boolean(matchQuery.data?.data?.penaltyShootout?.kicks.length),
  );
  const match = matchQuery.data?.data;
  const scoreboardSnapshot = useLiveScoreboardRefresh(
    seasonId,
    matchId,
    isScoreboardPollingEligible(match),
    match
      ? [
          match.status,
          match.phase,
          match.clock.isRunning,
          match.clock.clockStartedAt ?? "",
          JSON.stringify(match.clock.periodElapsedSecondsByPeriod),
          match.matchDurationMinutes,
          match.tieBreakingRules.extraTime.durationMinutes,
          match.updatedAt,
        ].join(":")
      : "not-loaded",
  );
  const scoreboardMatch: SeasonMatch | undefined = match && scoreboardSnapshot ? {
    ...match,
    status: scoreboardSnapshot.status,
    phase: scoreboardSnapshot.phase,
    actualStartedAt: scoreboardSnapshot.actualStartedAt,
    matchDurationMinutes: scoreboardSnapshot.matchDurationMinutes,
    tieBreakingRules: scoreboardSnapshot.tieBreakingRules,
    clock: scoreboardSnapshot.clock,
    goals: scoreboardSnapshot.goals,
    cards: scoreboardSnapshot.cards,
    onFieldPenaltyEvents: scoreboardSnapshot.onFieldPenaltyEvents,
    // Individual kick mutations update the full match query immediately. Do not
    // let an older clock-only poll snapshot overwrite that newer shootout.
    penaltyShootout: match.penaltyShootout,
    winnerSeasonTeamRef: scoreboardSnapshot.winnerSeasonTeamRef,
    resolution: scoreboardSnapshot.resolution,
    tossDecision: scoreboardSnapshot.tossDecision,
  } : match;
  const selectedSeason = seasonQuery.data?.data;
  const canManageActiveSeason = canAccessAdminTools && selectedSeason?.status === "active";
  const canChangeFixtures =
    canManageActiveSeason &&
    selectedSeason?.auctionLifecycleStatus === "completed";
  const fixtureManagementHint = !canAccessAdminTools || !selectedSeason
    ? null
    : selectedSeason.status === "upcoming"
      ? "This season is Upcoming. Fixture details can only be created, edited or deleted after the season becomes Active. Complete the auction and activate the season from the Seasons page. You can still view this match and its history."
      : selectedSeason.status === "draft"
        ? "This season is still in Draft. Complete the season setup, move it to Upcoming, finish the auction, and activate it before managing fixtures."
        : selectedSeason.status === "completed" ||
            selectedSeason.status === "archived"
          ? "This season is read-only. Fixture creation, editing and deletion are available only while the season is Active."
          : selectedSeason.auctionLifecycleStatus !== "completed"
            ? "The auction must be completed before fixture details can be changed. Existing match results and incident history remain available."
            : null;

  const dateLabel = (value?: string | null) => {
    if (!value) return "Not configured";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Not configured";
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }).format(date);
  };
  const seasonDateRange = `${dateLabel(selectedSeason?.startDate)} – ${dateLabel(selectedSeason?.endDate)}`;

  if (matchQuery.loading)
    return (
      <PageContainer>
        <Skeleton className="h-64" />
      </PageContainer>
    );
  if (matchQuery.error || !match) {
    return (
      <PageContainer>
        <ErrorState
          message={matchQuery.error || "Fixture not found"}
          onRetry={matchQuery.reload}
        />
      </PageContainer>
    );
  }

  const home = teamDetails(match.homeSeasonTeamRef);
  const away = teamDetails(match.awaySeasonTeamRef);
  const shootoutKickOrder = [...(match.penaltyShootout?.kicks ?? [])]
    .sort((a, b) => a.sequence - b.sequence)
    .map((kick) => ({
      id: kick._id,
      sequence: kick.sequence,
      seasonTeamId: refId(kick.seasonTeamRef) ?? "",
    }));
  const homeScore = scoreboardSnapshot?.score.homeScore ?? (
    match.resolution?.decision === "void"
      ? 0
      : match.resolution?.decision === "official_result"
        ? match.resolution.officialResult?.homeScore ?? 0
        : match.goals.filter((goal) => refId(goal.scoringSeasonTeamRef) === home.id).length
  );
  const awayScore = scoreboardSnapshot?.score.awayScore ?? (
    match.resolution?.decision === "void"
      ? 0
      : match.resolution?.decision === "official_result"
        ? match.resolution.officialResult?.awayScore ?? 0
        : match.goals.filter((goal) => refId(goal.scoringSeasonTeamRef) === away.id).length
  );
  const shootoutOnFieldScoreIsLevel = match.tieRef && match.legNumber === 2
    ? Boolean(
        match.aggregateScore
        && match.aggregateScore.homeScore === match.aggregateScore.awayScore,
      )
    : homeScore === awayScore;
  const winnerId = refId(scoreboardMatch?.winnerSeasonTeamRef ?? match.winnerSeasonTeamRef);
  const soldLots = (lotsQuery.data?.data ?? []).filter((lot) => lot.auctionStatus === "sold");
  const scoringTeamId = goalTeamId || home.id;
  const playerTeamId =
    goalType === "normal"
      ? scoringTeamId
      : scoringTeamId === home.id
        ? away.id
        : home.id;
  const eligibleGoalPlayers = soldLots.filter(
    (lot) => lotTeamId(lot) === playerTeamId && lotPlayer(lot),
  );
  const manOfTheMatchCandidates = (lotsQuery.data?.data ?? []).flatMap((lot) => {
    const seasonTeamId = lotTeamId(lot);
    const player = lotPlayer(lot);
    if (!player || ![home.id, away.id].includes(seasonTeamId) || !["sold", "withdrawn"].includes(lot.auctionStatus)) return [];
    const team = seasonTeamId === home.id ? home : away;
    return [{
      playerId: player._id,
      playerName: player.name,
      profilePic: player.profilePic ?? null,
      seasonTeamId,
      teamName: team.name,
      teamLogo: team.logo ?? null,
      jerseyNo: lot.jerseyNo ?? null,
    }];
  });
  const canCorrectInterruptedAttempt = match.status === "abandoned"
    && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume")
    && Boolean(match.actualStartedAt)
    && match.phase !== null
    && !match.clock.isRunning
    && !match.clock.clockStartedAt;
  const canManageGoals = Boolean(canManageActiveSeason && (
    match.status === "live"
    || canCorrectInterruptedAttempt
    || (match.status === "cancelled" && match.resolution?.decision === "pending")
  ));
  const canAddGoals = Boolean(canManageActiveSeason && (match.status === "live" || canCorrectInterruptedAttempt));
  const canManageCards = Boolean(canManageActiveSeason && (match.status === "live" || canCorrectInterruptedAttempt));
  const canManagePenalty = Boolean(
    canManageActiveSeason
    && (match.status === "live" || canCorrectInterruptedAttempt)
    && match.phase !== "penalty_shootout"
    && match.phase !== "penalty_shootout_completed"
  );
  const canReopenShootout = canReopenPenaltyShootout(
    match,
    Boolean(canManageActiveSeason),
    shootoutOnFieldScoreIsLevel,
  );
  const canManageShootout =
    canManageActiveSeason &&
    match.stage !== "group" &&
    match.status === "live" &&
    match.phase === "penalty_shootout" &&
    match.tieBreakingRules.penaltyShootout.isAllowed &&
    match.penaltyShootout?.status !== "completed" &&
    shootoutOnFieldScoreIsLevel;
  const showScore =
    scoreboardMatch?.status === "live" ||
    scoreboardMatch?.status === "completed" ||
    scoreboardMatch?.resolution?.decision === "official_result" ||
    (scoreboardMatch?.status !== "scheduled" && Boolean(scoreboardMatch?.goals.length));
  const hasPreMatchGoals = scoreboardMatch?.status === "scheduled" && Boolean(scoreboardMatch.goals.length);
  const events = buildEvents(
    scoreboardMatch?.goals ?? match.goals,
    scoreboardMatch?.cards ?? [],
    match.eventAuditHistory ?? [],
    scoreboardMatch?.onFieldPenaltyEvents ?? match.onFieldPenaltyEvents ?? [],
  );
  const availableEventPeriods = getAvailableEventPeriods(match);
  const goalStoppageTimeAllowed = Boolean(
    goalPeriod && goalMinute === getPeriodBoundaryMinute(match, goalPeriod),
  );
  const cardStoppageTimeAllowed = Boolean(
    cardPeriod && cardMinute === getPeriodBoundaryMinute(match, cardPeriod),
  );
  const penaltyStoppageTimeAllowed = Boolean(
    penaltyPeriod && penaltyMinute === getPeriodBoundaryMinute(match, penaltyPeriod),
  );
  const eligibleCardPlayers = soldLots.filter(
    (lot) => lotTeamId(lot) === (cardTeamId || home.id) && lotPlayer(lot),
  );
  const eligiblePenaltyPlayers = soldLots.filter(
    (lot) => lotTeamId(lot) === (penaltyTeamId || home.id) && lotPlayer(lot),
  );
  const shootoutPlayers = soldLots.flatMap((lot) => {
    const player = lotPlayer(lot);
    return player
      ? [{
          id: player._id,
          name: player.name,
          seasonTeamId: lotTeamId(lot),
          profilePic: player.profilePic ?? null,
          jerseyNo: lot.jerseyNo ?? null,
        }]
      : [];
  });

  // Group name (only meaningful in the group stage). Adjust the field name if your type differs.
  const rawGroup = (
    match as unknown as {
      groupRef?: string | { _id: string; name?: string } | null;
    }
  ).groupRef;
  const groupId = typeof rawGroup === "string" ? rawGroup : rawGroup?._id;
  const groupName =
    match.stage === "group"
      ? (typeof rawGroup === "object" && rawGroup?.name) ||
        (
          groupsQuery.data?.data as unknown as
            { _id: string; name?: string }[] | undefined
        )?.find((g) => g._id === groupId)?.name ||
        null
      : null;
  const venueName =
    match.venueRef && typeof match.venueRef === "object"
      ? match.venueRef.name
      : match.venue || null;
  const venueImage =
    match.venueRef && typeof match.venueRef === "object"
      ? match.venueRef.image ?? null
      : null;

  const showEdit = canChangeFixtures && canEditSeasonMatch(match);

  const saveGoal = async () => {
    if (!canManageGoals || (!editingGoalId && !canAddGoals)) {
      toast.error("New goals can be added while Live or on an unresolved abandoned attempt. Existing actual goals can be corrected while the match remains eligible for editing.");
      return;
    }
    if (!scoringTeamId || (!goalPlayerId && goalType === "normal")) {
      toast.error("Choose the credited team and goal scorer");
      return;
    }
    setSavingGoal(true);
    try {
      const needsAuditReason = Boolean(editingGoalId) || match.status === "abandoned";
      if (needsAuditReason && goalReason.trim().length < 3) {
        toast.error("Enter a reason of at least 3 characters. It will be saved in the event audit history.");
        return;
      }
      if (
        !goalPeriod
        || goalMinute < 1
        || isEventTimeAheadOfClock(match, goalPeriod, goalMinute, goalAddedMinutes, getCurrentMatchTimestamp())
      ) {
        toast.error("Choose a valid event period and minute that are not ahead of the Match clock.");
        return;
      }
      const payload = {
        scoringSeasonTeamRef: scoringTeamId,
        scorerPlayerRef: goalPlayerId || null,
        goalType,
        period: goalPeriod,
        minute: goalMinute,
        addedMinutes: goalAddedMinutes,
        ...(goalReason.trim() ? { reason: goalReason.trim() } : {}),
      };
      if (editingGoalId)
        await updateSeasonMatchGoal(seasonId, matchId, editingGoalId, payload);
      else await addSeasonMatchGoal(seasonId, matchId, payload);
      toast.success(editingGoalId ? "Goal updated" : "Goal added");
      setEditingGoalId(null);
      setGoalTeamId("");
      setGoalType("normal");
      setGoalPlayerId("");
      setGoalReason("");
      setGoalOpen(false);
      matchQuery.reload();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to save goal",
      );
    } finally {
      setSavingGoal(false);
    }
  };

  const beginGoalEdit = (goalId: string) => {
    const existingGoal = match.goals.find((g) => g._id === goalId);
    if (existingGoal?.isPenalty) {
      beginPenaltyGoalEdit(goalId);
      return;
    }
    if (!canManageGoals) return;
    const goal = existingGoal;
    if (!goal) return;
    const timing = getDefaultEventTiming(match);
    setEditingGoalId(goal._id);
    setGoalTeamId(refId(goal.scoringSeasonTeamRef) ?? home.id);
    setGoalType(goal.goalType === "own_goal" ? "own_goal" : "normal");
    setGoalPlayerId(refId(goal.scorerPlayerRef) ?? "");
    setGoalReason("");
    setGoalPeriod(goal.period ?? timing.period);
    setGoalMinute(goal.minute ?? timing.minute);
    setGoalAddedMinutes(goal.addedMinutes ?? timing.addedMinutes);
    setGoalOpen(true);
  };

  const removeGoal = async (goalId: string) => {
    if (!canManageGoals) {
      toast.error("Goals can be managed while Live or through an unresolved abandoned-match / Official Result workflow.");
      return;
    }
    const reason = await confirm.withInput({
      title: match.goals.find((goal) => goal._id === goalId)?.isPenalty ? "Remove this penalty goal?" : "Remove this goal?",
      description:
        "The score, standings, winner, top-scorer statistics and predictions will be recalculated. Enter a reason for the audit history.",
      confirmLabel: "Remove goal",
      danger: true,
      inputLabel: "Reason for removing this goal",
      inputPlaceholder: "Explain why this goal is being removed",
      minLength: 3,
      maxLength: 1000,
    });
    if (reason === null) return;
    try {
      await deleteSeasonMatchGoal(seasonId, matchId, goalId, reason);
      toast.success("Goal removed");
      if (editingGoalId === goalId) setEditingGoalId(null);
      matchQuery.reload();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to remove goal",
      );
    }
  };

  const savePenalty = async () => {
    if (!canManagePenalty || (!editingPenaltyGoalId && !editingPenaltyEventId && !canAddGoals)) {
      setPenaltyError("Regular penalties can be recorded while the match is Live or on an unresolved abandoned attempt.");
      return;
    }
    if (!penaltyTeamId || !penaltyPlayerId) {
      setPenaltyError("Choose the taking team and penalty taker.");
      return;
    }
    if (!penaltyPeriod || penaltyMinute < 1 || isEventTimeAheadOfClock(match, penaltyPeriod, penaltyMinute, penaltyAddedMinutes, getCurrentMatchTimestamp())) {
      setPenaltyError("Choose a valid match period and event time that is not ahead of the Match clock.");
      return;
    }
    const needsAuditReason = Boolean(editingPenaltyGoalId || editingPenaltyEventId) || match.status === "abandoned";
    if (needsAuditReason && penaltyReason.trim().length < 3) {
      setPenaltyError("Enter a correction reason of at least 3 characters.");
      return;
    }
    const baseReason = penaltyReason.trim();
    const goalPayload: SeasonGoalWrite = {
      scoringSeasonTeamRef: penaltyTeamId,
      scorerPlayerRef: penaltyPlayerId,
      goalType: "normal",
      isPenalty: true,
      period: penaltyPeriod,
      minute: penaltyMinute,
      addedMinutes: penaltyAddedMinutes,
      ...(baseReason ? { reason: baseReason } : {}),
    };
    const incidentPayload: SeasonOnFieldPenaltyWrite = {
      seasonTeamRef: penaltyTeamId,
      playerRef: penaltyPlayerId,
      result: penaltyOutcome === "saved" ? "saved" : "missed",
      period: penaltyPeriod,
      minute: penaltyMinute,
      addedMinutes: penaltyAddedMinutes,
      ...(baseReason ? { reason: baseReason } : {}),
    };
    setSavingPenalty(true);
    setPenaltyError(null);
    try {
      if (penaltyOutcome === "scored") {
        if (editingPenaltyEventId) {
          const oldEvent = (match.onFieldPenaltyEvents ?? []).find((event) => event._id === editingPenaltyEventId);
          if (!oldEvent) throw new Error("Penalty event no longer exists. Refresh the match and try again.");
          await deleteSeasonMatchOnFieldPenalty(seasonId, matchId, editingPenaltyEventId, baseReason);
          try {
            await addSeasonMatchGoal(seasonId, matchId, goalPayload);
          } catch (error) {
            await addSeasonMatchOnFieldPenalty(seasonId, matchId, {
              seasonTeamRef: refId(oldEvent.seasonTeamRef) ?? "",
              playerRef: refId(oldEvent.playerRef) ?? "",
              result: oldEvent.result,
              period: oldEvent.period,
              minute: oldEvent.minute,
              addedMinutes: oldEvent.addedMinutes,
              reason: baseReason || "Restored after an unsuccessful penalty outcome change.",
            });
            throw error;
          }
        } else if (editingPenaltyGoalId) {
          await updateSeasonMatchGoal(seasonId, matchId, editingPenaltyGoalId, goalPayload);
        } else {
          await addSeasonMatchGoal(seasonId, matchId, goalPayload);
        }
      } else if (editingPenaltyGoalId) {
        const oldGoal = match.goals.find((goal) => goal._id === editingPenaltyGoalId);
        if (!oldGoal) throw new Error("Penalty goal no longer exists. Refresh the match and try again.");
        await deleteSeasonMatchGoal(seasonId, matchId, editingPenaltyGoalId, baseReason);
        try {
          await addSeasonMatchOnFieldPenalty(seasonId, matchId, incidentPayload);
        } catch (error) {
          await addSeasonMatchGoal(seasonId, matchId, {
            scoringSeasonTeamRef: refId(oldGoal.scoringSeasonTeamRef) ?? "",
            scorerPlayerRef: refId(oldGoal.scorerPlayerRef) ?? null,
            goalType: "normal",
            isPenalty: true,
            period: oldGoal.period,
            minute: oldGoal.minute,
            addedMinutes: oldGoal.addedMinutes,
            reason: baseReason || "Restored after an unsuccessful penalty outcome change.",
          });
          throw error;
        }
      } else if (editingPenaltyEventId) {
        await updateSeasonMatchOnFieldPenalty(seasonId, matchId, editingPenaltyEventId, incidentPayload);
      } else {
        await addSeasonMatchOnFieldPenalty(seasonId, matchId, incidentPayload);
      }
      toast.success(editingPenaltyGoalId || editingPenaltyEventId ? "Penalty updated" : "Penalty recorded");
      closePenaltyDrawer();
      matchQuery.reload();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to save penalty";
      setPenaltyError(message);
      toast.error(message);
      matchQuery.reload();
    } finally {
      setSavingPenalty(false);
    }
  };

  const closePenaltyDrawer = () => {
    setPenaltyOpen(false);
    setEditingPenaltyGoalId(null);
    setEditingPenaltyEventId(null);
    setPenaltyTeamId("");
    setPenaltyPlayerId("");
    setPenaltyOutcome("scored");
    setPenaltyPeriod(null);
    setPenaltyMinute(1);
    setPenaltyAddedMinutes(0);
    setPenaltyReason("");
    setPenaltyError(null);
  };

  const openPenaltyDrawer = () => {
    if (!canManagePenalty || !canAddGoals) return;
    const timing = getDefaultEventTiming(match, getCurrentMatchTimestamp());
    setEditingPenaltyGoalId(null);
    setEditingPenaltyEventId(null);
    setPenaltyTeamId(home.id);
    setPenaltyPlayerId("");
    setPenaltyOutcome("scored");
    setPenaltyPeriod(timing.period);
    setPenaltyMinute(timing.minute);
    setPenaltyAddedMinutes(timing.addedMinutes);
    setPenaltyReason("");
    setPenaltyError(null);
    setPenaltyOpen(true);
  };

  const beginPenaltyGoalEdit = (goalId: string) => {
    if (!canManagePenalty) return;
    const goal = match.goals.find((item) => item._id === goalId && item.isPenalty);
    if (!goal) return;
    const timing = getDefaultEventTiming(match);
    setEditingPenaltyGoalId(goal._id);
    setEditingPenaltyEventId(null);
    setPenaltyTeamId(refId(goal.scoringSeasonTeamRef) ?? home.id);
    setPenaltyPlayerId(refId(goal.scorerPlayerRef) ?? "");
    setPenaltyOutcome("scored");
    setPenaltyReason("");
    setPenaltyPeriod(goal.period ?? timing.period);
    setPenaltyMinute(goal.minute ?? timing.minute);
    setPenaltyAddedMinutes(goal.addedMinutes ?? timing.addedMinutes);
    setPenaltyError(null);
    setPenaltyOpen(true);
  };

  const beginPenaltyEventEdit = (eventId: string) => {
    if (!canManagePenalty) return;
    const event = (match.onFieldPenaltyEvents ?? []).find((item) => item._id === eventId);
    if (!event) return;
    const timing = getDefaultEventTiming(match);
    setEditingPenaltyGoalId(null);
    setEditingPenaltyEventId(event._id);
    setPenaltyTeamId(refId(event.seasonTeamRef) ?? home.id);
    setPenaltyPlayerId(refId(event.playerRef) ?? "");
    setPenaltyOutcome(event.result);
    setPenaltyReason("");
    setPenaltyPeriod(event.period ?? timing.period);
    setPenaltyMinute(event.minute ?? timing.minute);
    setPenaltyAddedMinutes(event.addedMinutes ?? timing.addedMinutes);
    setPenaltyError(null);
    setPenaltyOpen(true);
  };

  const removePenaltyEvent = async (eventId: string) => {
    if (!canManagePenalty) return;
    const reason = await confirm.withInput({
      title: "Remove this penalty incident?",
      description: "The saved or missed penalty will be removed from the match timeline. The match score and goal statistics are unchanged.",
      confirmLabel: "Remove penalty",
      danger: true,
      inputLabel: "Reason for removing this penalty",
      inputPlaceholder: "Explain why this incident is being removed",
      minLength: 3,
      maxLength: 200,
    });
    if (reason === null) return;
    try {
      await deleteSeasonMatchOnFieldPenalty(seasonId, matchId, eventId, reason);
      toast.success("Penalty incident removed");
      if (editingPenaltyEventId === eventId) closePenaltyDrawer();
      matchQuery.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to remove penalty incident");
    }
  };

  const saveCard = async () => {
    if (!canManageCards) {
      toast.error("Cards can be managed while Live or corrected on an unresolved abandoned attempt.");
      return;
    }
    if (!cardTeamId || !cardPlayerId) {
      toast.error("Choose the team and player receiving the card.");
      return;
    }
    setSavingCard(true);
    try {
      if (match.status === "abandoned" && cardReason.trim().length < 3) {
        toast.error("Enter a reason of at least 3 characters for this post-abandonment card entry.");
        return;
      }
      if (
        !cardPeriod ||
        isEventTimeAheadOfClock(
          match,
          cardPeriod,
          cardMinute,
          cardAddedMinutes,
          getCurrentMatchTimestamp(),
        )
      ) {
        toast.error(
          "Choose an available period and an event time that is not ahead of the Match clock.",
        );
        return;
      }
      const payload = {
        seasonTeamRef: cardTeamId,
        playerRef: cardPlayerId,
        cardType,
        period: cardPeriod,
        minute: cardMinute,
        addedMinutes: cardAddedMinutes,
        ...(cardReason.trim() ? { reason: cardReason.trim() } : {}),
      };
      if (editingCardId)
        await updateSeasonMatchCard(seasonId, matchId, editingCardId, payload);
      else await addSeasonMatchCard(seasonId, matchId, payload);
      toast.success(editingCardId ? "Card updated" : "Card recorded");
      setEditingCardId(null);
      setCardTeamId("");
      setCardPlayerId("");
      setCardType("yellow_card");
      setCardReason("");
      setCardOpen(false);
      matchQuery.reload();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to save card",
      );
    } finally {
      setSavingCard(false);
    }
  };
  
  const beginCardEdit = (cardId: string) => {
    if (!canManageCards) return;
    const card = (match.cards ?? []).find((item) => item._id === cardId);
    if (!card) return;
    const timing = getDefaultEventTiming(match);
    setEditingCardId(card._id);
    setCardTeamId(refId(card.seasonTeamRef) ?? home.id);
    setCardType(card.cardType);
    setCardPlayerId(refId(card.playerRef) ?? "");
    setCardReason("");
    setCardPeriod(card.period ?? timing.period);
    setCardMinute(card.minute ?? timing.minute);
    setCardAddedMinutes(card.addedMinutes ?? timing.addedMinutes);
    setCardOpen(true);
  };
  
  const removeCard = async (cardId: string) => {
    if (!canManageCards) return;
    const reason = await confirm.withInput({
      title: "Remove this card?",
      description:
        "This removes the incident from the match timeline. The normal-time score and goals are unchanged. Enter a reason for the audit history.",
      confirmLabel: "Remove card",
      danger: true,
      inputLabel: "Reason for removing this card",
      inputPlaceholder: "Explain why this card is being removed",
      minLength: 3,
      maxLength: 1000,
    });
    if (reason === null) return;
    try {
      await deleteSeasonMatchCard(seasonId, matchId, cardId, reason);
      toast.success("Card removed");
      matchQuery.reload();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to remove card",
      );
    }
  };

  const closeShootoutDrawer = () => {
    if (savingShootout) return;
    setShootoutOpen(false);
    setEditingShootoutKickId(null);
    setShootoutSequence(1);
    setShootoutTeamId("");
    setShootoutPlayerId("");
    setShootoutResult("scored");
    setShootoutReason("");
    setShootoutError(null);
  };

  const openAddShootoutKick = () => {
    if (!canManageShootout) return;
    setEditingShootoutKickId(null);
    const nextTeamId = getNextShootoutTeamId(shootoutKickOrder, home.id, away.id);
    setShootoutSequence(shootoutKickOrder.length + 1);
    setShootoutTeamId(nextTeamId ?? home.id);
    setShootoutPlayerId("");
    setShootoutResult("scored");
    setShootoutReason("");
    setShootoutError(null);
    setShootoutOpen(true);
  };

  const beginShootoutKickEdit = (kickId: string) => {
    if (!canManageShootout) return;
    const orderedIndex = shootoutKickOrder.findIndex((item) => item.id === kickId);
    const kick = match.penaltyShootout?.kicks.find((item) => item._id === kickId);
    if (!kick || orderedIndex < 0) return;
    setEditingShootoutKickId(kick._id);
    setShootoutSequence(orderedIndex + 1);
    setShootoutTeamId(refId(kick.seasonTeamRef) ?? home.id);
    setShootoutPlayerId(refId(kick.playerRef) ?? "");
    setShootoutResult(kick.result);
    setShootoutReason("");
    setShootoutError(null);
    setShootoutOpen(true);
  };

  const saveShootoutKick = async () => {
    if (!canManageShootout) return;
    const eligiblePlayer = shootoutPlayers.some(
      (player) => player.id === shootoutPlayerId && player.seasonTeamId === shootoutTeamId,
    );
    if (!eligiblePlayer) {
      setShootoutError("Choose an active player belonging to the selected kicking team.");
      return;
    }
    if (editingShootoutKickId && shootoutReason.trim().length < 3) {
      setShootoutError("Enter a correction reason of at least 3 characters.");
      return;
    }
    const orderError = getShootoutKickOrderError({
      kicks: shootoutKickOrder,
      homeTeamId: home.id,
      awayTeamId: away.id,
      teamId: shootoutTeamId,
      editingKickId: editingShootoutKickId,
      sequence: shootoutSequence,
    });
    if (orderError) {
      setShootoutError(orderError);
      return;
    }

    setSavingShootout(true);
    setShootoutError(null);
    try {
      const payload: SeasonShootoutKickWrite | SeasonShootoutKickUpdateWrite = {
        seasonTeamRef: shootoutTeamId,
        playerRef: shootoutPlayerId,
        result: shootoutResult,
        ...(editingShootoutKickId
          ? { sequence: shootoutSequence, reason: shootoutReason.trim() }
          : {}),
      };
      const response = editingShootoutKickId
        ? await updateSeasonMatchShootoutKick(
            seasonId,
            matchId,
            editingShootoutKickId,
            payload as SeasonShootoutKickUpdateWrite,
          )
        : await addSeasonMatchShootoutKick(
            seasonId,
            matchId,
            payload as SeasonShootoutKickWrite,
          );
      updateMatchData(response.data);
      toast.success(editingShootoutKickId ? "Penalty kick updated" : "Penalty kick recorded");
      setShootoutOpen(false);
      setEditingShootoutKickId(null);
      setShootoutSequence(1);
      setShootoutReason("");
      setShootoutError(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to save penalty kick";
      setShootoutError(message);
      toast.error(message);
    } finally {
      setSavingShootout(false);
    }
  };

  const removeShootoutKick = async (kickId: string) => {
    if (!canManageShootout || savingShootout) return;
    const deleteOrderError = getShootoutKickDeleteError({
      kicks: shootoutKickOrder,
      kickId,
      homeTeamId: home.id,
      awayTeamId: away.id,
      homeTeamName: home.name,
      awayTeamName: away.name,
    });
    if (deleteOrderError) {
      toast.error(deleteOrderError);
      return;
    }
    const reason = await confirm.withInput({
      title: "Delete this penalty kick?",
      description: "The remaining kicks will be renumbered into an alternating order while preserving each team's internal kick order. Both shootout scores will be recalculated.",
      confirmLabel: "Delete kick",
      danger: true,
      inputLabel: "Reason for deleting this kick",
      inputPlaceholder: "Explain why this kick is being removed",
      minLength: 3,
      maxLength: 200,
    });
    if (reason === null) return;
    setSavingShootout(true);
    try {
      const response = await deleteSeasonMatchShootoutKick(seasonId, matchId, kickId, reason);
      updateMatchData(response.data);
      toast.success("Penalty kick deleted");
      if (editingShootoutKickId === kickId) {
        setShootoutOpen(false);
        setEditingShootoutKickId(null);
        setShootoutTeamId("");
        setShootoutPlayerId("");
        setShootoutResult("scored");
        setShootoutReason("");
        setShootoutError(null);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to delete penalty kick");
    } finally {
      setSavingShootout(false);
    }
  };

  const reopenShootout = async () => {
    if (!canReopenShootout || savingShootout) return;
    const reason = await confirm.withInput({
      title: "Reopen Penalty Shootout?",
      description: "The completed shootout result will be preserved in match audit history. The match will return to the live Penalty Shootout phase, and individual kicks can then be corrected.",
      confirmLabel: "Reopen shootout",
      danger: true,
      inputLabel: "Reason for reopening",
      inputPlaceholder: "Explain why the completed shootout is incorrect",
      minLength: 3,
      maxLength: 200,
    });
    if (reason === null) return;
    setSavingShootout(true);
    try {
      const response = await reopenSeasonMatchShootout(seasonId, matchId, reason);
      updateMatchData(response.data);
      toast.success("Penalty Shootout Reopened");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to reopen Penalty Shootout");
    } finally {
      setSavingShootout(false);
    }
  };

  const openGoalDrawer = () => {
    if (!canAddGoals) return;
    setEditingGoalId(null);
    setGoalTeamId(home.id);
    const initialGoalType = "normal" as const;
    setGoalType(initialGoalType);
    setGoalPlayerId("");
    const timing = getDefaultEventTiming(match, getCurrentMatchTimestamp());
    setGoalPeriod(timing.period);
    setGoalMinute(timing.minute);
    setGoalAddedMinutes(timing.addedMinutes);
    setGoalOpen(true);
  };

  const openCardDrawer = () => {
    setEditingCardId(null);
    setCardTeamId(home.id);
    setCardPlayerId("");
    setCardType("yellow_card");
    const timing = getDefaultEventTiming(match, getCurrentMatchTimestamp());
    setCardPeriod(timing.period);
    setCardMinute(timing.minute);
    setCardAddedMinutes(timing.addedMinutes);
    setCardOpen(true);
  };

  const requestCompletedMatchReopen = async () => {
    if (!canAccessAdminTools || !canManageActiveSeason) return;
    const reason = await confirm.withInput({
      title: "Reopen Completed Match?",
      description: "The match will return to its last verified Live Match phase with the clock stopped. Correct goals, cards, phases, clock information and penalty kicks through the existing Live Match tools. Existing events and audit history will be preserved.",
      confirmLabel: "Reopen match",
      inputLabel: "Reason for reopening this match",
      inputPlaceholder: "Explain why this completed match needs correction",
      minLength: 3,
      maxLength: 200,
    });
    if (reason === null) return;
    setSavingCompletedReopen(true);
    try {
      const response = await reopenCompletedSeasonMatch(seasonId, matchId, { reason });
      updateMatchData(response.data);
      toast.success("Match reopened. Use the existing Live Match tools to make corrections.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to reopen completed match");
    } finally {
      setSavingCompletedReopen(false);
    }
  };

  const saveFixture = async (values: SeasonMatchWrite) => {
    if (!canAccessAdminTools || !showEdit) return;
    setSavingMatch(true);
    try {
      await updateSeasonMatch(seasonId, matchId, values);
      toast.success("Fixture updated");
      setEditing(false);
      matchQuery.reload();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to update fixture",
      );
      throw error;
    } finally {
      setSavingMatch(false);
    }
  };

  const updateMatchData = (updatedMatch: SeasonMatch) => {
    matchQuery.setData((current) =>
      current
        ? {
            ...current,
            data: {
              ...updatedMatch,
              // Aggregate and eligibility are calculated read-model fields.
              // Preserve them when an operational write returns only the
              // persisted Match projection, notably kick edits/reopen actions.
              aggregateScore: updatedMatch.aggregateScore !== undefined
                ? updatedMatch.aggregateScore
                : current.data.aggregateScore,
              tossEligible: updatedMatch.tossEligible !== undefined
                ? updatedMatch.tossEligible
                : current.data.tossEligible,
              resolutionEligibility: updatedMatch.resolutionEligibility !== undefined
                ? updatedMatch.resolutionEligibility
                : current.data.resolutionEligibility,
            },
          }
        : current,
    );
  };

  const saveManOfTheMatch = async (playerRef: string, seasonTeamRef: string) => {
    try {
      const response = await setSeasonMatchManOfTheMatch(seasonId, matchId, { playerRef, seasonTeamRef });
      updateMatchData(response.data);
      toast.success("Man of the Match recorded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to record Man of the Match");
    }
  };
  const removeManOfTheMatch = async () => {
    try {
      const response = await clearSeasonMatchManOfTheMatch(seasonId, matchId);
      updateMatchData(response.data);
      toast.success("Man of the Match removed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to remove Man of the Match");
    }
  };

  return (
    <PageContainer>
      <MatchDetailsHeader
        match={match}
        groupName={groupName}
        venueName={venueName}
        venueImage={venueImage}
        season={selectedSeason}
        seasonId={seasonId}
        adminMode={adminMode}
        isAdmin={isAdmin}
        fixtureManagementHint={fixtureManagementHint}
        seasonDateRange={seasonDateRange}
        showEdit={Boolean(showEdit)}
        onEditFixture={() => setEditing(true)}
      />

      {canAccessAdminTools ? (
        <MatchOperationsPanel
          seasonId={seasonId}
          season={selectedSeason}
          match={match}
          isAdmin={Boolean(canManageActiveSeason)}
          canReopenShootout={canReopenShootout}
          onReopenShootout={() => void reopenShootout()}
          savingShootout={savingShootout}
          shootoutOnFieldScoreIsLevel={shootoutOnFieldScoreIsLevel}
          onMatchUpdated={updateMatchData}
          onReopenCompletedMatch={() => void requestCompletedMatchReopen()}
          savingCompletedReopen={savingCompletedReopen}
        />
      ) : null}

      <MatchScoreboard
        match={scoreboardMatch ?? match}
        home={home}
        away={away}
        adminMode={adminMode}
        autoRefreshEnabled={isScoreboardPollingEligible(scoreboardMatch ?? match)}
        adminClockAlerts={canAccessAdminTools}
        serverClockElapsedSeconds={scoreboardSnapshot?.elapsedSeconds}
        serverClockNow={scoreboardSnapshot?.serverNow}
        homeScore={homeScore}
        awayScore={awayScore}
        winnerId={winnerId}
        showScore={showScore}
        hasPreMatchGoals={hasPreMatchGoals}
        events={events}
        canManageGoals={canManageGoals}
        canAddGoals={canAddGoals}
        canManageCards={canManageCards}
        canManagePenalty={canManagePenalty}
        canManageShootout={canManageShootout}
        canReopenShootout={canReopenShootout}
        onReopenShootout={() => void reopenShootout()}
        shootoutPlayers={shootoutPlayers}
        savingShootoutKick={savingShootout}
        onAddShootoutKick={openAddShootoutKick}
        onEditShootoutKick={beginShootoutKickEdit}
        onDeleteShootoutKick={(kickId) => void removeShootoutKick(kickId)}
        onEditGoal={beginGoalEdit}
        onDeleteGoal={(goalId) => void removeGoal(goalId)}
        onEditCard={beginCardEdit}
        onDeleteCard={(cardId) => void removeCard(cardId)}
        onEditPenalty={beginPenaltyEventEdit}
        onDeletePenalty={(eventId) => void removePenaltyEvent(eventId)}
        onAddGoal={openGoalDrawer}
        onAddPenalty={openPenaltyDrawer}
        onAddCard={openCardDrawer}
      />

      <ManOfTheMatchSection
        match={match}
        adminMode={adminMode}
        canManage={Boolean(canAccessAdminTools && canManageActiveSeason && match.status === "completed")}
        candidates={manOfTheMatchCandidates}
        candidatesLoading={lotsQuery.loading}
        candidatesError={lotsQuery.error}
        onSave={saveManOfTheMatch}
        onRemove={removeManOfTheMatch}
      />

      <HeadToHeadSection teamAId={home.teamId} teamBId={away.teamId} />

      {/* For Match Events Manipulation (Add/Edit Goal, Card) */}
      {canAccessAdminTools ? (
        <MatchDetailDrawers
          penaltyProps={{
            open: penaltyOpen,
            onClose: closePenaltyDrawer,
            editing: editingPenaltyGoalId !== null || editingPenaltyEventId !== null,
            home: { id: home.id, name: home.name, logo: home.logo },
            away: { id: away.id, name: away.name, logo: away.logo },
            teamId: penaltyTeamId || home.id,
            onTeamChange: (id) => { setPenaltyTeamId(id); setPenaltyPlayerId(""); setPenaltyError(null); },
            playerId: penaltyPlayerId,
            onPlayerChange: (id) => { setPenaltyPlayerId(id); setPenaltyError(null); },
            players: eligiblePenaltyPlayers.map((lot) => {
              const player = lotPlayer(lot);
              return player ? { id: player._id, name: player.name, profilePic: player.profilePic, jerseyNo: lot.jerseyNo } : null;
            }).filter((player): player is NonNullable<typeof player> => player !== null),
            outcome: penaltyOutcome,
            onOutcomeChange: (value) => { setPenaltyOutcome(value); setPenaltyError(null); },
            period: penaltyPeriod,
            periodOptions: availableEventPeriods,
            onPeriodChange: (value) => {
              const timing = getDefaultEventTiming(match, getCurrentMatchTimestamp());
              setPenaltyPeriod(value);
              setPenaltyMinute(value ? (value === timing.period ? timing.minute : getPeriodBoundaryMinute(match, value)) : 1);
              setPenaltyAddedMinutes(value === timing.period ? timing.addedMinutes : 0);
              setPenaltyError(null);
            },
            minute: penaltyMinute,
            onMinuteChange: (value) => { setPenaltyMinute(value); setPenaltyAddedMinutes(0); setPenaltyError(null); },
            addedMinutes: penaltyAddedMinutes,
            onAddedMinutesChange: setPenaltyAddedMinutes,
            reason: penaltyReason,
            onReasonChange: setPenaltyReason,
            match,
            stoppageTimeAllowed: penaltyStoppageTimeAllowed,
            saving: savingPenalty,
            error: penaltyError || lotsQuery.error,
            onSubmit: savePenalty,
          }}
          goalProps={{
            open: goalOpen,
            onClose: () => {
              setGoalReason("");
              setGoalOpen(false);
              setEditingGoalId(null);
              setGoalTeamId("");
              setGoalPlayerId("");
              setGoalType("normal");
              setGoalPeriod(null);
              setGoalAddedMinutes(0);
            },
            editing: editingGoalId !== null,
            home,
            away,
            scoringTeamId,
            onScoringTeamChange: (id) => {
              setGoalTeamId(id);
              setGoalPlayerId("");
            },
            goalType,
            onGoalTypeChange: (type) => {
              setGoalType(type);
              setGoalPlayerId("");
              if (!goalPeriod) {
                const timing = getDefaultEventTiming(match, getCurrentMatchTimestamp());
                setGoalPeriod(timing.period);
                setGoalMinute(timing.minute);
                setGoalAddedMinutes(timing.addedMinutes);
              }
            },
            selectedPlayerId: goalPlayerId,
            onPlayerChange: setGoalPlayerId,
            period: goalPeriod,
            periodOptions: availableEventPeriods,
            onPeriodChange: (value) => {
              const timing = getDefaultEventTiming(match, getCurrentMatchTimestamp());
              setGoalPeriod(value);
              setGoalMinute(value ? (value === timing.period ? timing.minute : getPeriodBoundaryMinute(match, value)) : 1);
              setGoalAddedMinutes(value === timing.period ? timing.addedMinutes : 0);
            },
            minute: goalMinute,
            onMinuteChange: (value) => {
              setGoalMinute(value);
              setGoalAddedMinutes(0);
            },
            addedMinutes: goalAddedMinutes,
            onAddedMinutesChange: setGoalAddedMinutes,
            reason: goalReason,
            onReasonChange: setGoalReason,
            match,
            stoppageTimeAllowed: goalStoppageTimeAllowed,
            players: eligibleGoalPlayers
              .map((lot) => {
                const player = lotPlayer(lot);
                return player
                  ? {
                      id: player._id,
                      name: player.name,
                      profilePic: player.profilePic,
                      jerseyNo: lot.jerseyNo,
                    }
                  : null;
              })
              .filter(
                (player): player is NonNullable<typeof player> => player !== null,
              ),
            saving: savingGoal,
            error: lotsQuery.error,
            onSubmit: saveGoal,
          }}
          cardProps={{
            open: cardOpen,
            onClose: () => {
              setCardReason("");
              setCardOpen(false);
              setEditingCardId(null);
              setCardTeamId("");
              setCardPlayerId("");
              setCardType("yellow_card");
              setCardPeriod(null);
              setCardAddedMinutes(0);
            },
            editing: editingCardId !== null,
            home: { id: home.id, name: home.name },
            away: { id: away.id, name: away.name },
            teamId: cardTeamId || home.id,
            onTeamChange: setCardTeamId,
            cardType,
            onCardTypeChange: setCardType,
            playerId: cardPlayerId,
            onPlayerChange: setCardPlayerId,
            period: cardPeriod,
            periodOptions: availableEventPeriods,
            onPeriodChange: (value) => {
              const timing = getDefaultEventTiming(match, getCurrentMatchTimestamp());
              setCardPeriod(value);
              setCardMinute(
                value === timing.period
                  ? timing.minute
                  : getPeriodBoundaryMinute(match, value),
              );
              setCardAddedMinutes(value === timing.period ? timing.addedMinutes : 0);
            },
            minute: cardMinute,
            onMinuteChange: (value) => {
              setCardMinute(value);
              setCardAddedMinutes(0);
            },
            addedMinutes: cardAddedMinutes,
            onAddedMinutesChange: setCardAddedMinutes,
            reason: cardReason,
            onReasonChange: setCardReason,
            match,
            stoppageTimeAllowed: cardStoppageTimeAllowed,
            players: eligibleCardPlayers
              .map((lot) => {
                const player = lotPlayer(lot);
                return player
                  ? { id: player._id, name: player.name, jerseyNo: lot.jerseyNo }
                  : null;
              })
              .filter(
                (player): player is NonNullable<typeof player> => player !== null,
              ),
            saving: savingCard,
            error: lotsQuery.error,
            onSubmit: saveCard,
          }}
          shootoutProps={{
            open: shootoutOpen,
            onClose: closeShootoutDrawer,
            editing: editingShootoutKickId !== null,
            home,
            away,
            kickOrder: shootoutKickOrder,
            editingKickId: editingShootoutKickId,
            sequence: shootoutSequence,
            onSequenceChange: (value) => {
              setShootoutSequence(value);
              setShootoutError(null);
            },
            teamId: shootoutTeamId || home.id,
            onTeamChange: (id) => {
              setShootoutTeamId(id);
              setShootoutPlayerId("");
              setShootoutError(null);
            },
            playerId: shootoutPlayerId,
            onPlayerChange: setShootoutPlayerId,
            result: shootoutResult,
            onResultChange: setShootoutResult,
            reason: shootoutReason,
            onReasonChange: setShootoutReason,
            players: shootoutPlayers,
            playersLoading: lotsQuery.loading,
            saving: savingShootout,
            error: shootoutError || lotsQuery.error,
            onSubmit: saveShootoutKick,
          }}

        />
      ) : null}

      {/* For Fixture Manipulation (Edit Fixture) */}
      {canAccessAdminTools ? (
        <MatchFixtureEditDrawer
          open={editing}
          saving={savingMatch}
          onClose={() => setEditing(false)}
          formProps={{
            season: selectedSeason,
            seasonTeams: teamsQuery.data?.data ?? [],
            groups: groupsQuery.data?.data ?? [],
            venues: venuesQuery.data?.data ?? [],
            match,
            submitting: savingMatch,
            onSubmit: saveFixture,
          }}
        />
      ) : null}
    </PageContainer>
  );
}
