import type { ApiResponse } from "@/types/api.types";
import type { Venue, VenueWrite } from "@/types/venue.types";
import type {
  AuctionLot,
  AuctionLotsQuery,
  AuctionSummary,
  Season,
  SeasonTeam,
  SeasonWrite,
  SeasonPatch,
  UpdateAuctionLotInput,
  SeasonTeamJerseyNumberChange,
  SeasonOrganizerManagement,
  SeasonOrganizersUpdateInput,
  SeasonOrganizerAdminUser,
  SeasonOrganizerPublicUser,
} from "@/types/season.types";
import type {
  PlayerHistory,
  SeasonTeamDashboard,
} from "@/types/seasonStatistics.types";
import type { HeadToHeadResponse } from "@/types/headToHead.types";
import { calculateMockHeadToHead } from "./headToHeadCalculations.js";
import type {
  SeasonGroup,
  SeasonMatch,
  SeasonMatchQuery,
  SeasonMatchWrite,
  SeasonMatchCreateWrite,
  SeasonMatchCorrectionWrite,
} from "@/types/seasonMatch.types";
import { readSeasonDb, commitSeasonDb } from "./seasonStore.js";
import {
  readDb as readPrimaryDb,
  commit as commitPrimaryDb,
  readSession,
  requireAdmin,
} from "./store.js";
import type {
  MockAuctionLot,
  MockSeason,
  MockSeasonAward,
  MockSeasonMatch,
  MockSeasonTeam,
  MockVenue,
  SeasonMockDatabase,
} from "@/mocks/seasonSeed";

type MockPenaltyEventTiming = Partial<Pick<NonNullable<MockSeasonMatch["onFieldPenaltyEvents"]>[number], "period" | "minute" | "addedMinutes">>;
import type { SeasonAward, SeasonAwardInput } from "@/types/seasonAward.types";
import { calculateFairPlayCardCounts, emptyFairPlayCardCounts, getFairPlayCardPoints, getFairPlayScore, normalizeSeasonTieBreakers } from "../utils/fairPlayScoring.js";
import { ApiError } from "../utils/errorHandler.js";
import { getMockAuctionSetupBlockers } from "./auctionCompletionRules.js";
import { getMockMatchResolutionEligibility } from "./matchResolutionEligibility.js";
import { getMatchInterruptionActions } from "../utils/matchInterruptionRules.js";
import { calculateMockKnockoutTieAggregate, getMockKnockoutTieWinner } from "./knockoutTieRules.js";
import { createMockObjectId } from "./objectId.js";
import { buildMockSeasonOrganizerSnapshots } from "./seasonOrganizerSnapshots.js";
import {
  assertMockPhaseCorrectionAllowed,
  assertMockPhaseTransitionAllowed,
  assertMockTimedPeriodMayEnd,
  getMockExtraTimeOutcome,
  getMockRegularFullTimeOutcome,
  mockTimedPeriodForPhase,
  resolveMockEventTiming,
  resolveMockClockCorrection,
  resetMockElapsedPeriodsAfterPhaseCorrection,
  startMockMatchClock,
  stopMockMatchClock,
} from "./matchOperations.js";
import type {
  MatchAuditAction,
  MatchAuditSnapshot,
  MatchTieBreakingRules,
  MatchEventAuditHistoryEntry,
  MatchEventAuditValue,
  SeasonShootoutKickWrite,
  SeasonShootoutKickUpdateWrite,
  MatchPhaseAction,
  MatchStatusAction,
  MatchTimedPeriod,
} from "@/types/seasonMatch.types";
import {
  getMockFixtureGroupReadinessBlockers,
  getMockFixtureLegFormat,
  getMockKickoffSeasonDateError,
  getMockKnockoutStageTeamAssignmentConflict,
  hasMockMatchIncidents,
  isMockActiveFixtureVenue,
  resolveMockFixtureTieBreakingRulesForStage,
} from "./seasonFixtureRules.js";
import {
  assertMockGoalManagementAllowed,
  assertMockShootoutScore,
  assertMockShootoutCanBeCompleted,
  assertMockStatusTransition,
  calculateMockCompletedWinner,
} from "./matchLifecycleRules.js";

const newId = () => createMockObjectId();
const now = () => new Date().toISOString();

function assertMockMatchInterruptionAllowed(
  match: MockSeasonMatch,
  action: "postpone" | "abandon",
): void {
  const actions = getMatchInterruptionActions(match as unknown as SeasonMatch);
  if (action === "postpone" ? actions.canPostpone : actions.canAbandon) return;

  if (action === "postpone" && match.status !== "live" && !(match.status === "scheduled" && !match.actualStartedAt)) {
    fail(409, "Only a not-started Scheduled match or a genuinely paused Live match can be postponed.", "MATCH_POSTPONE_NOT_ALLOWED");
  }
  if (action === "abandon" && ((match.status !== "live" && match.status !== "postponed") || !match.actualStartedAt)) {
    fail(409, "A started Match may be abandoned only while Live or Postponed.", "MATCH_ABANDON_NOT_ALLOWED");
  }
  if (!["first_half", "second_half", "extra_time_first_half", "extra_time_second_half"].includes(match.phase ?? "")) {
    fail(
      409,
      action === "postpone"
        ? "Postpone is available only during a genuine pause in a timed playing period."
        : "Abandon is available during a break only while another configured match phase or final Toss decision remains. Otherwise complete the fixture.",
      "MATCH_PHASE_NOT_PLAYING",
    );
  }
  if (match.clock.isRunning || match.clock.clockStartedAt) {
    fail(409, "Pause the running match clock before taking an interruption action.", "MATCH_CLOCK_MUST_BE_STOPPED");
  }
  fail(409, "The stopped clock is not a recorded in-play pause. Only a genuine in-play interruption can be postponed or abandoned.", "MATCH_IN_PLAY_PAUSE_REQUIRED");
}


const ok = <T>(message: string, data: T): ApiResponse<T> => ({
  success: true,
  message,
  data,
});
function fail(
  status: number,
  message: string,
  errorCode?: string,
  fieldErrors?: Record<string, string>,
): never {
  throw new ApiError(status, message, {
    errorCode: errorCode ?? (status === 409 ? "CONFLICT" : "RULE"),
    fieldErrors,
  });
}

function seasonById(db: SeasonMockDatabase, id: string): MockSeason {
  const season = db.seasons.find((item) => item._id === id);
  if (!season) return fail(404, "Season not found");
  return season;
}
function assertActiveSeasonForMatchOperations(
  season: MockSeason,
  action: string,
): void {
  if (season.status !== "active") {
    fail(
      409,
      `${action} is available only while the season is Active.`,
      "SEASON_NOT_ACTIVE",
    );
  }
}
function mockDisciplineCounts(db: SeasonMockDatabase, seasonId: string, groupStageOnly = false) {
  const participatingIds = new Set(
    db.seasonTeams
      .filter((team) => team.seasonRef === seasonId && team.status !== "withdrawn")
      .map((team) => team._id),
  );
  const events = db.matches
    .filter((match) => match.seasonRef === seasonId && (!groupStageOnly || match.stage === "group"))
    .flatMap((match) => (match.cards ?? [])
      .filter((card) => participatingIds.has(card.seasonTeamRef))
      .map((card) => ({ seasonTeamRef: card.seasonTeamRef, cardType: card.cardType })));
  return calculateFairPlayCardCounts(events);
}

function getMockDisciplineLeaderIds(db: SeasonMockDatabase, seasonId: string): string[] {
  const teams = db.seasonTeams.filter(
    (team) => team.seasonRef === seasonId && team.status !== "withdrawn",
  );
  if (!teams.length) return [];
  const counts = mockDisciplineCounts(db, seasonId);
  const scores = teams.map((team) => ({
    id: team._id,
    score: getFairPlayScore(counts.get(team._id) ?? emptyFairPlayCardCounts()),
  }));
  const lowest = Math.min(...scores.map((item) => item.score));
  return scores.filter((item) => item.score === lowest).map((item) => item.id).sort();
}

function buildMockDisciplineRankings(db: SeasonMockDatabase, season: MockSeason) {
  const participating = db.seasonTeams.filter(
    (team) => team.seasonRef === season._id && team.status !== "withdrawn",
  );
  const counts = mockDisciplineCounts(db, season._id);
  const rows = participating.map((seasonTeam) => ({
    seasonTeam,
    team: teamBrief(db, seasonTeam),
    ...getFairPlayCardPoints(counts.get(seasonTeam._id) ?? emptyFairPlayCardCounts()),
  })).sort((a, b) =>
    a.seasonDisciplineScore - b.seasonDisciplineScore ||
    a.team.displayName.localeCompare(b.team.displayName),
  );

  const groups = new Map<string, typeof rows>();
  if (season.groupStageEnabled === false) {
    groups.set("overall", rows);
  } else {
    for (const row of rows) {
      const key = row.seasonTeam.groupRef ?? "ungrouped";
      const current = groups.get(key) ?? [];
      current.push(row);
      groups.set(key, current);
    }
  }

  const rankingGroups = [...groups.entries()].map(([key, groupRows]) => ({
    groupRef: key === "overall" || key === "ungrouped" ? null : key,
    groupName: key === "overall"
      ? "Overall"
      : key === "ungrouped"
        ? "Ungrouped"
        : groupById(db, key)?.groupName ?? "Ungrouped",
    rows: groupRows.map((row, index) => ({
      rank: index + 1,
      team: row.team,
      yellowCards: row.yellowCards,
      secondYellowCards: row.secondYellowCards,
      directRedCards: row.directRedCards,
      yellowCardPoints: row.yellowCardPoints,
      secondYellowPoints: row.secondYellowPoints,
      directRedCardPoints: row.directRedCardPoints,
      seasonDisciplineScore: row.seasonDisciplineScore,
    })),
  })).sort((a, b) => a.groupName.localeCompare(b.groupName));

  const totalRecordedCards = rows.reduce(
    (sum, row) => sum + row.yellowCards + row.secondYellowCards + row.directRedCards,
    0,
  );
  return {
    summary: {
      participatingTeams: participating.length,
      totalRecordedCards,
      lowestDisciplineScore: rows[0]?.seasonDisciplineScore ?? null,
    },
    groups: rankingGroups,
  };
}

function presentAward(
  db: SeasonMockDatabase,
  award: MockSeasonAward,
): SeasonAward {
  const leaders = award.awardType === "best_discipline_team"
    ? new Set(getMockDisciplineLeaderIds(db, award.seasonRef))
    : null;
  const savedRecipients = new Set(award.recipients.map((recipient) => recipient.seasonTeamRef));
  return {
    ...award,
    isOutdated: leaders
      ? savedRecipients.size !== leaders.size || [...savedRecipients].some((id) => !leaders.has(id))
      : false,
    recipients: (Array.isArray(award?.recipients) ? award.recipients : [])
      .filter(Boolean)
      .map((recipient) => {
        const seasonTeam = db.seasonTeams.find(
          (item) => item._id === recipient.seasonTeamRef,
        );
        const team = seasonTeam ? teamById(db, seasonTeam.teamRef) : null;
        return {
          ...recipient,
          teamNameSnapshot: team?.name ?? recipient.teamNameSnapshot,
          profileImageSnapshot: recipient.playerRef
            ? (db.players.find((player) => player._id === recipient.playerRef)
                ?.profilePic ?? recipient.profileImageSnapshot)
            : recipient.profileImageSnapshot,
          teamLogoSnapshot: team?.logo ?? recipient.teamLogoSnapshot,
        };
      }),
  };
}
function seasonBrief(season: MockSeason) {
  return {
    _id: season._id,
    name: season.name,
    seasonNumber: season.seasonNumber,
    year: season.year,
    status: season.status,
    groupStageEnabled: season.groupStageEnabled ?? true,
    isGroupStageCompleted: season.isGroupStageCompleted ?? false,
    knockoutQualifiersPerGroup: season.knockoutQualifiersPerGroup ?? 1,
  };
}
function teamById(db: SeasonMockDatabase, id: string) {
  const seasonCopy = db.teams.find((item) => item._id === id);
  // The compatibility mock and season mock can contain separate Team copies.
  // Older preview versions created permanent Teams only in the compatibility store,
  // so fall back to that master record instead of reporting a false "Team not found".
  const master = readPrimaryDb().teams.find((item) => item._id === id);
  if (!seasonCopy && !master) return fail(404, "Team not found");

  const team = seasonCopy ?? { ...master!, __v: 0 };
  if (!master) return team;
  return {
    ...team,
    name: master.name,
    description: master.description,
    logo: master.logo,
    poster: master.poster,
    status: master.status,
    updatedAt: master.updatedAt,
  };
}
function playerById(db: SeasonMockDatabase, id: string) {
  const player = db.players.find((item) => item._id === id);
  if (!player) return fail(404, "Player not found");
  return player;
}
function groupById(db: SeasonMockDatabase, id: string | null) {
  return id ? (db.groups.find((item) => item._id === id) ?? null) : null;
}
function teamBrief(db: SeasonMockDatabase, st: MockSeasonTeam) {
  const team = teamById(db, st.teamRef);
  const group = groupById(db, st.groupRef);
  return {
    _id: st._id,
    teamId: team._id,
    displayName: team.name,
    logo: team.logo,
    groupRef: st.groupRef,
    groupName: group?.groupName ?? null,
  };
}
function populatedSeasonTeam(
  db: SeasonMockDatabase,
  st: MockSeasonTeam,
): SeasonTeam {
  const team = teamById(db, st.teamRef);
  const group = groupById(db, st.groupRef);
  return {
    _id: st._id,
    seasonRef: st.seasonRef,
    teamRef: st.teamRef,
    displayName: team.name,
    logoSnapshot: team.logo,
    groupRef: st.groupRef,
    managerRefs: [...st.managerRefs],
    playersCount: db.auctionLots.filter(
      (lot) =>
        lot.seasonRef === st.seasonRef &&
        lot.seasonTeamRef === st._id &&
        lot.auctionStatus === "sold",
    ).length,
    status: st.status,
    team: {
      _id: team._id,
      name: team.name,
      logo: team.logo,
    },
    group: group
      ? {
          _id: group._id,
          groupName: group.groupName,
          displayOrder: group.displayOrder,
        }
      : null,
    managers: st.managerRefs
      .map((id) => db.managers.find((m) => m._id === id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => ({
        _id: m._id,
        name: m.name,
        role: m.role,
        profilePic: m.profilePic,
      })),
  };
}
function populatedLot(db: SeasonMockDatabase, lot: MockAuctionLot): AuctionLot {
  const player = playerById(db, lot.playerRef);
  const st = lot.seasonTeamRef
    ? (db.seasonTeams.find((item) => item._id === lot.seasonTeamRef) ?? null)
    : null;
  const seasonTeamRef = st
    ? {
        _id: st._id,
        displayName: teamById(db, st.teamRef).name,
        team: (() => {
          const team = teamById(db, st.teamRef);
          return {
            _id: team._id,
            name: team.name,
                 logo: team.logo,
          };
        })(),
      }
    : null;
  return {
    _id: lot._id,
    seasonRef: lot.seasonRef,
    seasonTeamRef,
    playerRef: {
      _id: player._id,
      name: player.name,
      profilePic: player.profilePic,
    },
    lotNumber: lot.lotNumber,
    auctionStatus: lot.auctionStatus,
    purchasePrice: lot.purchasePrice,
    playerPosition: lot.playerPosition,
    isIconPlayer: lot.isIconPlayer,
    isGoalkeeper: lot.isGoalkeeper,
    jerseyNo: lot.jerseyNo,
    nominatedAt: lot.nominatedAt,
    soldAt: lot.soldAt,
  };
}
function soldLots(
  db: SeasonMockDatabase,
  seasonId: string,
  seasonTeamId?: string,
) {
  return db.auctionLots.filter(
    (lot) =>
      lot.seasonRef === seasonId &&
      lot.auctionStatus === "sold" &&
      (!seasonTeamId || lot.seasonTeamRef === seasonTeamId),
  );
}
function summaryFor(
  db: SeasonMockDatabase,
  season: MockSeason,
): AuctionSummary {
  const lots = db.auctionLots.filter((lot) => lot.seasonRef === season._id);
  const nominatedLots = lots.filter((lot) => lot.auctionStatus !== "withdrawn");
  const teams = db.seasonTeams
    .filter((st) => st.seasonRef === season._id)
    .map((st) => {
      const historicalTeamLots = db.auctionLots.filter(
        (lot) =>
          lot.seasonRef === season._id &&
          lot.seasonTeamRef === st._id &&
          ["sold", "withdrawn"].includes(lot.auctionStatus),
      );
      const teamLots = historicalTeamLots.filter(
        (lot) => lot.auctionStatus === "sold",
      );
      const totalSpent = teamLots.reduce(
        (sum, lot) => sum + (lot.purchasePrice ?? 0),
        0,
      );
      const settings = season.auctionSettings;
      return {
        seasonTeamId: st._id,
        teamId: st.teamRef,
        displayName: teamById(db, st.teamRef).name,
        logoSnapshot: teamById(db, st.teamRef).logo,
        status: st.status,
        budget: settings.budgetPerTeam,
        playersSigned: teamLots.length,
        remainingSlots: Math.max(0, settings.teamSquadSize - teamLots.length),
        totalSpent,
        balance: settings.budgetPerTeam - totalSpent,
        averagePrice: teamLots.length
          ? Math.round(totalSpent / teamLots.length)
          : 0,
        iconCount: teamLots.filter((lot) => lot.isIconPlayer).length,
        goalkeeperCount: teamLots.filter((lot) => lot.isGoalkeeper).length,
        lots: historicalTeamLots.map((lot) => populatedLot(db, lot)),
      };
    });
  return {
    season: {
      _id: season._id,
      name: season.name,
      year: season.year,
      status: season.status,
      auctionSettings: season.auctionSettings,
      auctionLifecycleStatus: season.auctionLifecycleStatus,
    },
    totals: {
      participatingTeams: teams.length,
      lots: lots.length,
      sold: lots.filter((lot) => lot.auctionStatus === "sold").length,
      pending: lots.filter((lot) => lot.auctionStatus === "pending").length,
      unsold: lots.filter((lot) => lot.auctionStatus === "unsold").length,
      withdrawn: lots.filter((lot) => lot.auctionStatus === "withdrawn").length,
      totalSoldValue: soldLots(db, season._id).reduce(
        (sum, lot) => sum + (lot.purchasePrice ?? 0),
        0,
      ),
      nominatedIconPlayers: nominatedLots.filter((lot) => lot.isIconPlayer)
        .length,
      nominatedGoalkeepers: nominatedLots.filter((lot) => lot.isGoalkeeper)
        .length,
    },
    nominatedPlayerIds: lots.map((lot) => lot.playerRef),
    teams,
  };
}
function matchScore(
  match: SeasonMockDatabase["matches"][number],
  seasonTeamId: string,
) {
  if (match.resolution?.decision === "void") return 0;
  if (match.resolution?.decision === "official_result") {
    return seasonTeamId === match.homeSeasonTeamRef
      ? match.resolution.officialResult?.homeScore ?? 0
      : seasonTeamId === match.awaySeasonTeamRef
        ? match.resolution.officialResult?.awayScore ?? 0
        : 0;
  }
  return match.goals.filter(
    (goal) => goal.scoringSeasonTeamRef === seasonTeamId,
  ).length;
}

function assertLiveMatch(match: MockSeasonMatch): void {
  if (match.status === "abandoned" && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume")) return;
  assertMockGoalManagementAllowed(match.status, fail);
}

function mockMatchAuditSnapshot(match: MockSeasonMatch): MatchAuditSnapshot {
  return {
    status: match.status,
    phase: match.phase,
    actualStartedAt: match.actualStartedAt,
    kickoffAt: match.kickoffAt,
    clock: {
      ...match.clock,
      periodElapsedSecondsByPeriod: {
        ...match.clock.periodElapsedSecondsByPeriod,
      },
    },
    tieBreakingRules: {
      extraTime: { ...match.tieBreakingRules.extraTime },
      penaltyShootout: { ...match.tieBreakingRules.penaltyShootout },
    },
    winnerSeasonTeamRef: match.winnerSeasonTeamRef,
    penaltyShootout: match.penaltyShootout
      ? {
          ...match.penaltyShootout,
          kicks: match.penaltyShootout.kicks.map((kick) => ({ ...kick })),
        }
      : null,
    score: { homeScore: mockNormalScore(match).home, awayScore: mockNormalScore(match).away },
    officialResult: match.resolution?.decision === "official_result" ? { ...match.resolution.officialResult! } : null,
    resolution: match.resolution ? { ...match.resolution } : null,
    tossDecision: match.tossDecision ? { ...match.tossDecision } : null,
  };
}

function appendMockMatchAudit(
  match: MockSeasonMatch,
  action: MatchAuditAction,
  previousValue: MatchAuditSnapshot,
  reason: string | null = null,
  timestamp = now(),
): void {
  const actor = readSession()?._id;
  if (!actor)
    fail(
      401,
      "An authenticated administrator is required for this Match operation.",
      "UNAUTHENTICATED",
    );
  match.auditHistory ??= [];
  match.auditHistory.push({
    action,
    actor,
    timestamp,
    previousValue,
    newValue: mockMatchAuditSnapshot(match),
    reason,
  });
}

function appendMockStatusHistory(
  match: MockSeasonMatch,
  fromStatus: MockSeasonMatch["status"],
  toStatus: MockSeasonMatch["status"],
  reason: string | null,
  changedAt: string,
  toKickoffAt = match.kickoffAt,
): void {
  const actor = readSession()?._id;
  if (!actor)
    fail(
      401,
      "An authenticated administrator is required to change Match status.",
      "UNAUTHENTICATED",
    );
  match.statusHistory ??= [];
  match.statusHistory.push({
    fromStatus,
    toStatus,
    reason,
    changedBy: actor,
    changedAt,
    fromKickoffAt: match.kickoffAt,
    toKickoffAt,
  });
}

function mockNormalScore(match: MockSeasonMatch) {
  return {
    home: matchScore(match, match.homeSeasonTeamRef),
    away: matchScore(match, match.awaySeasonTeamRef),
  };
}

function mockKnockoutLoser(match: MockSeasonMatch, winnerId: string | null): string | null {
  if (match.stage === "group" || match.stage === "semi_final") return null;
  if (!winnerId || (winnerId !== match.homeSeasonTeamRef && winnerId !== match.awaySeasonTeamRef)) {
    fail(422, "A valid participating winner is required before the losing team can be eliminated.", "KNOCKOUT_WINNER_REQUIRED");
  }
  return winnerId === match.homeSeasonTeamRef ? match.awaySeasonTeamRef : match.homeSeasonTeamRef;
}

function mockKnockoutEliminationReason(match: MockSeasonMatch): string {
  return `Knockout result: eliminated after Match ${match.matchNumber} (${match.stage}).`;
}

function mockGroupFixtureResolved(match: MockSeasonMatch): boolean {
  if (match.status === "completed") return true;
  return (match.status === "cancelled" || match.status === "abandoned")
    && (match.resolution?.decision === "official_result" || match.resolution?.decision === "void");
}

function assertMockKickoffWithinSeason(season: MockSeason, kickoffAt: Date): void {
  const issue = getMockKickoffSeasonDateError(kickoffAt, {
    startDate: season.startDate,
    endDate: season.endDate,
    timeZone: season.timeZone,
  });
  if (issue === "invalid") fail(422, "Enter a valid kickoff date and time.", "INVALID_KICKOFF_DATE");
  if (issue === "before_season") fail(422, "The kickoff is before the season start date.", "FIXTURE_BEFORE_SEASON");
  if (issue === "after_season") fail(422, "The kickoff is after the season end date.", "FIXTURE_AFTER_SEASON");
}

function mockValidateResolutionKickoff(season: MockSeason, kickoffAt: Date): void {
  assertMockKickoffWithinSeason(season, kickoffAt);
}

function mockResolutionVenue(db: SeasonMockDatabase, match: MockSeasonMatch, venueRef?: string) {
  const venue = db.venues.find(item => item._id === (venueRef || match.venueRef) && item.status === "active");
  if (!venue) fail(422, "Choose an active venue for this fixture.", "INVALID_VENUE");
  return venue;
}

function mockEventActor(): string {
  const actor = readSession()?._id;
  if (!actor)
    fail(
      401,
      "An authenticated administrator is required for Match event operations.",
      "UNAUTHENTICATED",
    );
  return actor;
}

function mockAuditReason(value?: string, required = false): string | null {
  const reason = value?.trim() ?? "";
  if ((required && reason.length < 3) || (reason && (reason.length < 3 || reason.length > 200))) {
    fail(
      422,
      "Event correction reason must be between 3 and 200 characters.",
      "MATCH_EVENT_AUDIT_REASON_INVALID",
    );
  }
  return reason || null;
}

function mockGoalAuditValue(
  goal: MockSeasonMatch["goals"][number],
): MatchEventAuditValue {
  return {
    eventType: "goal",
    eventId: goal._id,
    scoringSeasonTeamRef: goal.scoringSeasonTeamRef,
    scorerPlayerRef: goal.scorerPlayerRef,
    playerSeasonTeamRef: goal.playerSeasonTeamRef,
    goalType: goal.goalType,
    isPenalty: goal.isPenalty ?? false,
    period: goal.period ?? null,
    minute: goal.minute ?? null,
    addedMinutes: goal.addedMinutes ?? 0,
    createdAt: goal.createdAt ?? null,
  };
}

function mockOnFieldPenaltyAuditValue(
  event: NonNullable<MockSeasonMatch["onFieldPenaltyEvents"]>[number],
): MatchEventAuditValue {
  return {
    eventType: "on_field_penalty", eventId: event._id, seasonTeamRef: event.seasonTeamRef,
    playerRef: event.playerRef, result: event.result, period: event.period ?? null,
    minute: event.minute ?? null, addedMinutes: event.addedMinutes ?? 0,
    createdAt: event.createdAt ?? null, updatedAt: event.updatedAt ?? event.createdAt ?? null,
  };
}

function mockCardAuditValue(
  card: NonNullable<MockSeasonMatch["cards"]>[number],
): MatchEventAuditValue {
  return {
    eventType: "card",
    eventId: card._id,
    seasonTeamRef: card.seasonTeamRef,
    playerRef: card.playerRef,
    cardType: card.cardType,
    period: card.period ?? null,
    minute: card.minute ?? null,
    addedMinutes: card.addedMinutes ?? 0,
    createdAt: card.createdAt ?? null,
  };
}

function mockShootoutKickAuditValue(
  kick: NonNullable<MockSeasonMatch["penaltyShootout"]>["kicks"][number],
): MatchEventAuditValue {
  return {
    eventType: "shootout_kick",
    eventId: kick._id,
    sequence: kick.sequence,
    seasonTeamRef: kick.seasonTeamRef,
    playerRef: kick.playerRef,
    result: kick.result,
    createdAt: kick.createdAt,
    updatedAt: kick.updatedAt,
  };
}

function assertMockShootoutKickManagementAllowed(match: MockSeasonMatch): void {
  if (
    match.status !== "live" ||
    match.phase !== "penalty_shootout" ||
    match.stage === "group" ||
    !match.tieBreakingRules.penaltyShootout.isAllowed
  ) {
    fail(
      409,
      "Penalty kicks can only be managed during an enabled knockout Penalty Shootout that is Live.",
      "SHOOTOUT_MANAGEMENT_NOT_ALLOWED",
    );
  }
  if (match.penaltyShootout?.status === "completed") {
    fail(
      409,
      "A completed Penalty Shootout cannot be changed through pending kick operations.",
      "SHOOTOUT_ALREADY_COMPLETED",
    );
  }
}

function assertMockShootoutKickId(kickId: string): void {
  if (!/^[a-f0-9]{24}$/i.test(kickId)) {
    fail(400, "Invalid penalty kick ID.", "INVALID_SHOOTOUT_KICK_ID");
  }
}

function orderedMockShootoutKicks(match: MockSeasonMatch) {
  const kicks = [...(match.penaltyShootout?.kicks ?? [])].sort((a, b) => a.sequence - b.sequence);
  if (kicks.some((kick, index) =>
    !kick._id ||
    !Number.isSafeInteger(kick.sequence) ||
    kick.sequence < 1 ||
    (index > 0 && kick.sequence <= kicks[index - 1]!.sequence)
  )) {
    fail(409, "The recorded Penalty Shootout kick sequence is invalid.", "SHOOTOUT_SEQUENCE_INVALID");
  }
  return kicks;
}

function assertMockAlternatingShootoutKickTeams(
  kicks: NonNullable<MockSeasonMatch["penaltyShootout"]>["kicks"],
): void {
  const ordered = [...kicks].sort((a, b) => a.sequence - b.sequence);
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1]!;
    const current = ordered[index]!;
    if (current.seasonTeamRef === previous.seasonTeamRef) {
      fail(
        422,
        "Penalty kicks must alternate between the home and away teams. Consecutive kicks by the same team are not allowed.",
        "SHOOTOUT_TEAM_SEQUENCE_INVALID",
      );
    }
  }
}

function reorderMockShootoutKicks(
  match: MockSeasonMatch,
  kicks: NonNullable<MockSeasonMatch["penaltyShootout"]>["kicks"],
  editedKickId: string,
  targetPosition: number,
): NonNullable<MockSeasonMatch["penaltyShootout"]>["kicks"] {
  const editedKick = kicks.find((item) => item._id === editedKickId);
  if (!editedKick) fail(404, "Penalty kick not found in this Match.", "SHOOTOUT_KICK_NOT_FOUND");

  const selectedTeamId = editedKick.seasonTeamRef;
  const otherTeamId = selectedTeamId === match.homeSeasonTeamRef
    ? match.awaySeasonTeamRef
    : match.homeSeasonTeamRef;
  const remaining = kicks
    .filter((item) => item._id !== editedKickId)
    .sort((a, b) => a.sequence - b.sequence);
  const selectedTeamKicks = remaining.filter((item) => item.seasonTeamRef === selectedTeamId);
  const otherTeamKicks = remaining.filter((item) => item.seasonTeamRef === otherTeamId);
  const totalKicks = kicks.length;
  const expectedSelectedCount = targetPosition % 2 === 1
    ? Math.ceil(totalKicks / 2)
    : Math.floor(totalKicks / 2);

  if (
    selectedTeamKicks.length + 1 !== expectedSelectedCount ||
    otherTeamKicks.length !== totalKicks - expectedSelectedCount ||
    selectedTeamKicks.length + otherTeamKicks.length + 1 !== totalKicks
  ) {
    fail(
      422,
      "This kick cannot be moved to that position while keeping every recorded kick in alternating team order. Choose a position that matches the teams' recorded kick counts.",
      "SHOOTOUT_TEAM_SEQUENCE_INVALID",
    );
  }

  selectedTeamKicks.splice(Math.ceil(targetPosition / 2) - 1, 0, editedKick);
  const updatedAt = now();
  return Array.from({ length: totalKicks }, (_, index) => {
    const sequence = index + 1;
    const belongsToSelectedTeam = sequence % 2 === targetPosition % 2;
    const teamKicks = belongsToSelectedTeam ? selectedTeamKicks : otherTeamKicks;
    const kick = teamKicks[Math.floor(index / 2)];
    if (!kick) fail(422, "The recorded Penalty Shootout team order cannot be normalized.", "SHOOTOUT_TEAM_SEQUENCE_INVALID");
    return kick.sequence === sequence ? kick : { ...kick, sequence, updatedAt };
  });
}

function normalizeMockShootoutKicksAfterDeletion(
  match: MockSeasonMatch,
  kicks: NonNullable<MockSeasonMatch["penaltyShootout"]>["kicks"],
): NonNullable<MockSeasonMatch["penaltyShootout"]>["kicks"] {
  const ordered = [...kicks].sort((a, b) => a.sequence - b.sequence);
  const homeKicks = ordered.filter((kick) => kick.seasonTeamRef === match.homeSeasonTeamRef);
  const awayKicks = ordered.filter((kick) => kick.seasonTeamRef === match.awaySeasonTeamRef);

  if (homeKicks.length + awayKicks.length !== ordered.length || Math.abs(homeKicks.length - awayKicks.length) > 1) {
    fail(
      422,
      "Deleting this kick would leave " + homeKicks.length + " home-team kicks and " + awayKicks.length +
        " away-team kicks. To keep the remaining sequence alternating, the two counts must be equal or differ by one. " +
        "Correct the team/number of a kick first, or delete a kick from the team with the extra recorded attempt.",
      "SHOOTOUT_TEAM_SEQUENCE_INVALID",
    );
  }
  if (!ordered.length) return [];

  const firstTeamId = homeKicks.length > awayKicks.length
    ? match.homeSeasonTeamRef
    : awayKicks.length > homeKicks.length
      ? match.awaySeasonTeamRef
      : ordered[0]!.seasonTeamRef;
  const firstTeamKicks = firstTeamId === match.homeSeasonTeamRef ? homeKicks : awayKicks;
  const secondTeamKicks = firstTeamId === match.homeSeasonTeamRef ? awayKicks : homeKicks;
  const updatedAt = now();

  return Array.from({ length: ordered.length }, (_, index) => {
    const sequence = index + 1;
    const teamKicks = index % 2 === 0 ? firstTeamKicks : secondTeamKicks;
    const kick = teamKicks[Math.floor(index / 2)];
    if (!kick) {
      fail(
        422,
        "The remaining Penalty Shootout kicks cannot be arranged into a valid alternating order.",
        "SHOOTOUT_TEAM_SEQUENCE_INVALID",
      );
    }
    return kick.sequence === sequence ? kick : { ...kick, sequence, updatedAt };
  });
}

function createMockPendingShootout(
  match: MockSeasonMatch,
  kicks: NonNullable<MockSeasonMatch["penaltyShootout"]>["kicks"],
): NonNullable<MockSeasonMatch["penaltyShootout"]> {
  const homeTeamScore = kicks.filter((kick) => kick.seasonTeamRef === match.homeSeasonTeamRef && kick.result === "scored").length;
  const awayTeamScore = kicks.filter((kick) => kick.seasonTeamRef === match.awaySeasonTeamRef && kick.result === "scored").length;
  return { status: "pending", homeTeamScore, awayTeamScore, kicks };
}

function buildMockShootoutKick(
  db: SeasonMockDatabase,
  match: MockSeasonMatch,
  input: SeasonShootoutKickWrite,
  sequence: number,
) {
  if (input.seasonTeamRef !== match.homeSeasonTeamRef && input.seasonTeamRef !== match.awaySeasonTeamRef) {
    fail(422, "The kicking team must be one of the teams participating in this Match.", "INVALID_SHOOTOUT_TEAM");
  }
  if (!input.playerRef || !["scored", "missed", "saved"].includes(input.result)) {
    fail(422, "Choose a valid kicking player and kick result.", "INVALID_SHOOTOUT_KICK");
  }
  const player = db.players.find((item) => item._id === input.playerRef && item.status === "active");
  const lot = db.auctionLots.find((item) =>
    item.seasonRef === match.seasonRef &&
    item.playerRef === input.playerRef &&
    item.auctionStatus === "sold"
  );
  if (!player || !lot || lot.seasonTeamRef !== input.seasonTeamRef) {
    fail(422, "The selected player must be an active player assigned to the kicking team in this Season.", "INVALID_SHOOTOUT_PLAYER");
  }
  const timestamp = now();
  return {
    _id: newId(),
    sequence,
    seasonTeamRef: input.seasonTeamRef,
    playerRef: input.playerRef,
    result: input.result,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function appendMockEventAudit(
  match: MockSeasonMatch,
  eventType: "goal" | "card" | "shootout_kick" | "on_field_penalty",
  operation: "created" | "updated" | "deleted",
  eventId: string,
  previousValue: MatchEventAuditValue | null,
  newValue: MatchEventAuditValue | null,
  reason: string | null,
  actor = mockEventActor(),
  timestamp = now(),
): void {
  const entry: MatchEventAuditHistoryEntry = {
    eventId,
    eventType,
    operation,
    actor,
    timestamp,
    previousValue,
    newValue,
    reason,
  };
  match.eventAuditHistory ??= [];
  match.eventAuditHistory.push(entry);
}

function validExtraTimeDuration(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0 && value % 2 === 0;
}

function assertNoOtherLiveVenue(db: SeasonMockDatabase, seasonId: string, venueRef: string, excludeMatchId?: string): void {
  const conflict = db.matches.find((fixture) => fixture.seasonRef === seasonId && fixture.venueRef === venueRef && fixture.status === "live" && fixture._id !== excludeMatchId);
  if (conflict) fail(409, "This venue already has another Live Match in this season. A paused clock still occupies the venue.", "VENUE_ALREADY_HAS_LIVE_MATCH");
}

function assertNoOtherLiveMatch(
  db: SeasonMockDatabase,
  seasonId: string,
  homeId: string,
  awayId: string,
  excludeMatchId?: string,
) {
  const requestedTeamIds = new Set([homeId, awayId]);
  const conflictingTeamIds = new Set<string>();

  for (const fixture of db.matches) {
    if (
      fixture.seasonRef !== seasonId ||
      fixture.status !== "live" ||
      fixture._id === excludeMatchId
    )
      continue;
    for (const teamId of [
      fixture.homeSeasonTeamRef,
      fixture.awaySeasonTeamRef,
    ]) {
      if (requestedTeamIds.has(teamId)) conflictingTeamIds.add(teamId);
    }
  }

  if (!conflictingTeamIds.size) return;
  const names = [...conflictingTeamIds].map(
    (teamId) =>
      db.seasonTeams.find(
        (team) => team._id === teamId && team.seasonRef === seasonId,
      )?.displayName ?? "This team",
  );
  fail(
    409,
    `${names.join(" and ")} already has another match ongoing. A team can only have one ongoing match at a time in a season.`,
    "TEAM_ALREADY_HAS_LIVE_MATCH",
  );
}

function validateMockPair(
  db: SeasonMockDatabase,
  season: MockSeason,
  stage: MockSeasonMatch["stage"],
  groupRef: string | null,
  roundNumber: number,
  homeId: string,
  awayId: string,
  twoLegs: boolean,
  legNumber: 1 | 2,
  tieRef: string | null,
  excludeId?: string,
) {
  if (!Number.isSafeInteger(roundNumber) || roundNumber < 1) fail(422, "Round Number must be a positive whole number.", "INVALID_ROUND_NUMBER");
  const stageConflict = getMockKnockoutStageTeamAssignmentConflict(
    db.matches.filter((item) => item.seasonRef === season._id),
    stage, homeId, awayId, excludeId, tieRef,
  );
  if (stageConflict) fail(409, "A team can participate in only one fixture in the same knockout tie/stage.", "KNOCKOUT_TEAM_ALREADY_ASSIGNED");
  const fixtures = db.matches.filter(item =>
    item.seasonRef === season._id && item.stage === stage
    && (stage === "group" ? item.groupRef === groupRef : true)
    && ((item.homeSeasonTeamRef === homeId && item.awaySeasonTeamRef === awayId)
      || (item.homeSeasonTeamRef === awayId && item.awaySeasonTeamRef === homeId))
    && item._id !== excludeId,
  );
  if (fixtures.some(item => item.roundNumber === roundNumber)) fail(409, "These two teams already have a fixture in this round.", "DUPLICATE_PAIR_IN_ROUND");
  if (!twoLegs && fixtures.length) fail(409, "This team pair already has a fixture in this stage.", "DUPLICATE_TEAM_PAIR");
  if (twoLegs) {
    if (fixtures.length >= 2) fail(409, "A two-legged tie can contain only a first leg and a second leg.", "PAIR_FIXTURE_LIMIT");
    if (fixtures.some(item => (item.legNumber ?? 1) === legNumber)) fail(409, "This leg already exists for the selected team pair.", "DUPLICATE_LEG");
    if (legNumber === 1 && fixtures.length) fail(409, "Create the first leg before the second leg.", "LEG_ORDER_INVALID");
    if (legNumber === 2) {
      const first = fixtures.find(item => (item.legNumber ?? 1) === 1);
      if (!first) fail(409, "The first leg must exist before the second leg.", "LEG_ORDER_INVALID");
      if (first.homeSeasonTeamRef !== awayId || first.awaySeasonTeamRef !== homeId) fail(409, "The second leg must reverse the first-leg home and away teams.", "LEG_ORIENTATION_INVALID");
    }
  }
}
function assertMockGroupStageOpen(db: SeasonMockDatabase, match: MockSeasonMatch) {
  const season = db.seasons.find((item) => item._id === match.seasonRef);
  if (match.stage === "group" && season?.isGroupStageCompleted === true) {
    fail(409, "The group stage is finalized. Reopen it before changing group-match results, events, status or clock.", "GROUP_STAGE_ALREADY_COMPLETED");
  }
}

function mockGroupQualifiers(db: SeasonMockDatabase, season: MockSeason) {
  const qualified = new Set<string>();
  const groupCardCounts = mockDisciplineCounts(db, season._id, true);

  for (const group of db.groups.filter((item) => item.seasonRef === season._id)) {
    const teams = db.seasonTeams.filter(
      (team) =>
        team.seasonRef === season._id &&
        team.groupRef === group._id &&
        (team.status === "registered" || team.status === "active"),
    );
    const rows = teams.map((team) => ({
      team,
      points: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      fairPlayScore: getFairPlayScore(groupCardCounts.get(team._id) ?? emptyFairPlayCardCounts()),
    }));
    const byId = new Map(rows.map((row) => [row.team._id, row]));

    for (const match of db.matches.filter(
      (item) =>
        item.seasonRef === season._id &&
        item.stage === "group" &&
        (item.status === "completed" || item.status === "live" || ((item.status === "cancelled" || item.status === "abandoned") && item.resolution?.decision === "official_result")),
    )) {
      const home = byId.get(match.homeSeasonTeamRef);
      const away = byId.get(match.awaySeasonTeamRef);
      if (!home || !away) continue;
      const homeGoals = matchScore(match, home.team._id);
      const awayGoals = matchScore(match, away.team._id);
      home.goalsFor += homeGoals;
      home.goalsAgainst += awayGoals;
      away.goalsFor += awayGoals;
      away.goalsAgainst += homeGoals;
      if (homeGoals > awayGoals) {
        home.points += season.pointsRules.win;
        away.points += season.pointsRules.loss;
      } else if (homeGoals < awayGoals) {
        away.points += season.pointsRules.win;
        home.points += season.pointsRules.loss;
      } else {
        home.points += season.pointsRules.draw;
        away.points += season.pointsRules.draw;
      }
    }

    const tieBreakers = normalizeSeasonTieBreakers(
      season.standingsTieBreakers,
      season.groupStageEnabled !== false,
    );
    rows.sort((a, b) => {
      for (const key of tieBreakers) {
        const difference = key === "points" ? b.points - a.points
          : key === "goalDifference" ? (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
          : key === "goalsScored" ? b.goalsFor - a.goalsFor
          : key === "fairPlayScore" ? a.fairPlayScore - b.fairPlayScore
          : a.team.displayName.localeCompare(b.team.displayName);
        if (difference) return difference;
      }
      return a.team.displayName.localeCompare(b.team.displayName);
    });
    rows.slice(0, season.knockoutQualifiersPerGroup ?? 1).forEach((row) => qualified.add(row.team._id));
  }
  return qualified;
}
function mockKnockoutEligibleTeams(
  db: SeasonMockDatabase,
  season: MockSeason,
  stage: MockSeasonMatch["stage"],
) {
  const knockoutStages = season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"];
  const thirdPlaceEnabled = season.thirdPlaceMatchEnabled ?? true;
  if (stage === "third_place") {
    if (!thirdPlaceEnabled || !knockoutStages.includes("semi_final")) fail(409, "The third-place playoff is not enabled for this season.", "THIRD_PLACE_MATCH_DISABLED");
  } else if (stage === "group" || !knockoutStages.includes(stage)) {
    fail(409, "This knockout stage is not configured for the season.", "KNOCKOUT_STAGE_NOT_CONFIGURED");
  }

  let initialParticipants: Set<string>;
  if (season.groupStageEnabled !== false) {
    if (season.isGroupStageCompleted !== true) fail(409, "The group stage has not been finalized. Complete all group-stage fixtures and finalize the group stage before creating or editing knockout fixtures.", "GROUP_STAGE_NOT_COMPLETED");
    const groupMatches = db.matches.filter((match) => match.seasonRef === season._id && match.stage === "group");
    if (!groupMatches.length || groupMatches.some((match) => !mockGroupFixtureResolved(match))) fail(409, "All group-stage fixtures must be resolved before creating knockout fixtures", "GROUP_STAGE_NOT_COMPLETE");
    initialParticipants = mockGroupQualifiers(db, season);
  } else {
    initialParticipants = new Set(db.seasonTeams
      .filter((team) => team.seasonRef === season._id && ["registered", "active"].includes(team.status))
      .map((team) => team._id));
  }

  const matchesByStage = new Map<MockSeasonMatch["stage"], MockSeasonMatch[]>();
  for (const name of knockoutStages) {
    matchesByStage.set(name, db.matches.filter((match) => match.seasonRef === season._id && match.stage === name));
  }
  const winners = (matches: MockSeasonMatch[], losers = false) => {
    const result = new Set<string>();
    const ties = new Map<string, MockSeasonMatch[]>();
    for (const match of matches) {
      if (match.tieRef) ties.set(match.tieRef, [...(ties.get(match.tieRef) ?? []), match]);
      else if (match.status === "completed" && match.winnerSeasonTeamRef) {
        const winner = match.winnerSeasonTeamRef;
        if (winner === match.homeSeasonTeamRef || winner === match.awaySeasonTeamRef) result.add(losers ? (winner === match.homeSeasonTeamRef ? match.awaySeasonTeamRef : match.homeSeasonTeamRef) : winner);
      }
    }
    for (const legs of ties.values()) {
      const aggregate = calculateMockKnockoutTieAggregate(legs);
      const decidingLeg = legs.find(leg => leg.legNumber === 2);
      const winner = aggregate && decidingLeg ? getMockKnockoutTieWinner(aggregate, decidingLeg) : null;
      if (winner && aggregate) result.add(losers ? (winner === aggregate.homeTeamRef ? aggregate.awayTeamRef : aggregate.homeTeamRef) : winner);
    }
    return result;
  };
  if (stage === "third_place") return winners(matchesByStage.get("semi_final") ?? [], true);
  const stageIndex = knockoutStages.indexOf(stage as (typeof knockoutStages)[number]);
  if (stageIndex < 0) return new Set<string>();
  if (stageIndex === 0) return initialParticipants;
  return winners(matchesByStage.get(knockoutStages[stageIndex - 1]) ?? []);
}

function fixture(
  db: SeasonMockDatabase,
  match: SeasonMockDatabase["matches"][number],
) {
  const home = db.seasonTeams.find((st) => st._id === match.homeSeasonTeamRef)!;
  const away = db.seasonTeams.find((st) => st._id === match.awaySeasonTeamRef)!;
  return {
    _id: match._id,
    matchNumber: match.matchNumber,
    stage: match.stage,
    kickoffAt: match.kickoffAt,
    status: match.status,
    home: teamBrief(db, home),
    away: teamBrief(db, away),
    homeScore: match.resolution?.decision === "void" ? 0 : matchScore(match, home._id),
    awayScore: match.resolution?.decision === "void" ? 0 : matchScore(match, away._id),
    winnerSeasonTeamRef: match.winnerSeasonTeamRef,
    penaltyShootout: match.penaltyShootout
      ? {
          homeTeamScore: match.penaltyShootout.homeTeamScore,
          awayTeamScore: match.penaltyShootout.awayTeamScore,
          status: match.penaltyShootout.status,
        }
      : null,
  };
}
function populatedMatchTeam(db: SeasonMockDatabase, seasonTeamId: string) {
  const seasonTeam = db.seasonTeams.find((item) => item._id === seasonTeamId);
  if (!seasonTeam) return null;
  const team = teamById(db, seasonTeam.teamRef);
  return {
    _id: seasonTeam._id,
    displayName: teamById(db, seasonTeam.teamRef).name,
    logoSnapshot: teamById(db, seasonTeam.teamRef).logo,
    team: {
      _id: team._id,
      name: team.name,
      logo: team.logo,
    },
  };
}
function populatedSeasonMatch(
  db: SeasonMockDatabase,
  match: MockSeasonMatch,
): SeasonMatch {
  const homeScore = matchScore(match, match.homeSeasonTeamRef);
  const awayScore = matchScore(match, match.awaySeasonTeamRef);
  const resolutionEligibility = getMockMatchResolutionEligibility(match, { homeScore, awayScore });
  return {
    ...match,
    legNumber: match.legNumber ?? 1,
    tieRef: match.tieRef ?? null,
    resolution: match.resolution ?? null,
    tossDecision: match.tossDecision ?? null,
    tossEligible: resolutionEligibility.toss.eligible,
    resolutionEligibility,
    replayHistory: match.replayHistory ?? [],
    resolutionHistory: match.resolutionHistory ?? [],
    voidReopenHistory: match.voidReopenHistory ?? [],
    statusHistory: match.statusHistory ?? [],
    venueRef: (() => {
      const venue = db.venues.find((item) => item._id === match.venueRef);
      return venue
        ? { _id: venue._id, name: venue.name, location: venue.location, image: venue.image ?? null }
        : match.venueRef;
    })(),
    homeSeasonTeamRef:
      populatedMatchTeam(db, match.homeSeasonTeamRef) ??
      match.homeSeasonTeamRef,
    awaySeasonTeamRef:
      populatedMatchTeam(db, match.awaySeasonTeamRef) ??
      match.awaySeasonTeamRef,
    winnerSeasonTeamRef: match.winnerSeasonTeamRef
      ? (populatedMatchTeam(db, match.winnerSeasonTeamRef) ??
        match.winnerSeasonTeamRef)
      : null,
    manOfTheMatch: match.manOfTheMatch ? (() => {
      const player = db.players.find((item) => item._id === match.manOfTheMatch!.playerRef);
      const seasonTeam = populatedMatchTeam(db, match.manOfTheMatch!.seasonTeamRef);
      return player && seasonTeam ? {
        ...match.manOfTheMatch,
        playerRef: { _id: player._id, name: player.name, profilePic: player.profilePic },
        seasonTeamRef: seasonTeam,
      } : null;
    })() : null,
    onFieldPenaltyEvents: (match.onFieldPenaltyEvents ?? []).map((event) => {
      const player = db.players.find((item) => item._id === event.playerRef);
      return { ...event, seasonTeamRef: populatedMatchTeam(db, event.seasonTeamRef) ?? event.seasonTeamRef,
        playerRef: player ? { _id: player._id, name: player.name, profilePic: player.profilePic } : event.playerRef };
    }),
    cards: (match.cards ?? []).map((card) => {
      const player = db.players.find((item) => item._id === card.playerRef);
      return {
        ...card,
        seasonTeamRef:
          populatedMatchTeam(db, card.seasonTeamRef) ?? card.seasonTeamRef,
        playerRef: player
          ? {
              _id: player._id,
              name: player.name,
              profilePic: player.profilePic,
            }
          : card.playerRef,
      };
    }),
    goals: match.goals.map((goal) => {
      const scorer = goal.scorerPlayerRef
        ? playerById(db, goal.scorerPlayerRef)
        : null;
      return {
        ...goal,
        scoringSeasonTeamRef:
          populatedMatchTeam(db, goal.scoringSeasonTeamRef) ??
          goal.scoringSeasonTeamRef,
        scorerPlayerRef: scorer
          ? {
              _id: scorer._id,
              name: scorer.name,
              profilePic: scorer.profilePic,
            }
          : null,
        playerSeasonTeamRef: goal.playerSeasonTeamRef
          ? (populatedMatchTeam(db, goal.playerSeasonTeamRef) ??
            goal.playerSeasonTeamRef)
          : null,
      };
    }),
    penaltyShootout: match.penaltyShootout
      ? {
          ...match.penaltyShootout,
          kicks: match.penaltyShootout.kicks.map((kick) => ({ ...kick })),
        }
      : null,
  } as SeasonMatch;
}
function teamRecord(
  db: SeasonMockDatabase,
  seasonId: string,
  seasonTeamId: string,
  groupOnly = false,
) {
  const relevant = db.matches.filter(
    (m) =>
      m.seasonRef === seasonId &&
      (m.status === "completed" || (groupOnly && m.status === "live") || ((m.status === "cancelled" || m.status === "abandoned") && m.resolution?.decision === "official_result")) &&
      (!groupOnly || m.stage === "group") &&
      (m.homeSeasonTeamRef === seasonTeamId ||
        m.awaySeasonTeamRef === seasonTeamId),
  );
  const rules = seasonById(db, seasonId).pointsRules;
  let played = 0,
    won = 0,
    drawn = 0,
    lost = 0,
    goalsScored = 0,
    goalsConceded = 0,
    cleanSheets = 0,
    points = 0;
  for (const match of relevant) {
    const isHome = match.homeSeasonTeamRef === seasonTeamId;
    const opponentId = isHome
      ? match.awaySeasonTeamRef
      : match.homeSeasonTeamRef;
    const gf = matchScore(match, seasonTeamId),
      ga = matchScore(match, opponentId);
    played++;
    goalsScored += gf;
    goalsConceded += ga;
    if (ga === 0) cleanSheets++;
    if (gf > ga) {
      won++;
      if (match.stage === "group") points += rules.win;
    } else if (gf === ga) {
      drawn++;
      if (match.stage === "group") points += rules.draw;
    } else {
      lost++;
      if (match.stage === "group") points += rules.loss;
    }
  }
  const scorerCounts = new Map<string, number>();
  for (const match of relevant)
    if (match.resolution?.decision !== "void")
    for (const goal of match.goals) {
      if (
        goal.goalType === "normal" &&
        goal.playerSeasonTeamRef === seasonTeamId &&
        goal.scorerPlayerRef
      )
        scorerCounts.set(
          goal.scorerPlayerRef,
          (scorerCounts.get(goal.scorerPlayerRef) ?? 0) + 1,
        );
    }
  const topScorers = [...scorerCounts.entries()]
    .flatMap(([playerId, goals]) => {
      const player = db.players.find((candidate) => candidate._id === playerId);
      return player && goals > 0
        ? [{
            rank: 0,
            player: {
              _id: player._id,
              name: player.name,
              profilePic: player.profilePic,
            },
            goals,
          }]
        : [];
    })
    .sort((a, b) => b.goals - a.goals || a.player.name.localeCompare(b.player.name));
  let previousGoals = -1;
  let rank = 0;
  topScorers.forEach((scorer, index) => {
    if (scorer.goals !== previousGoals) {
      rank = index + 1;
      previousGoals = scorer.goals;
    }
    scorer.rank = rank;
  });
  const topScorer = topScorers[0]
    ? { player: topScorers[0].player, goals: topScorers[0].goals }
    : null;
  return {
    played,
    won,
    drawn,
    lost,
    goalsScored,
    goalsConceded,
    goalDifference: goalsScored - goalsConceded,
    cleanSheets,
    points,
    topScorer,
    topScorers,
  };
}
function groupStandings(db: SeasonMockDatabase, season: MockSeason) {
  const groups = db.groups.filter((group) => group.seasonRef === season._id);
  const groupById = new Map(groups.map((group) => [group._id, group]));
  const participatingTeams = db.seasonTeams.filter(
    (seasonTeam) =>
      seasonTeam.seasonRef === season._id && seasonTeam.status !== "withdrawn",
  );
  const groupCardCounts = mockDisciplineCounts(db, season._id, true);
  const teamsByGroup = new Map<string, typeof participatingTeams>();

  for (const seasonTeam of participatingTeams) {
    const groupKey = seasonTeam.groupRef ?? "ungrouped";
    const entries = teamsByGroup.get(groupKey) ?? [];
    entries.push(seasonTeam);
    teamsByGroup.set(groupKey, entries);
  }

  const tieBreakers = normalizeSeasonTieBreakers(
    season.standingsTieBreakers,
    season.groupStageEnabled !== false,
  );
  return [...teamsByGroup.entries()]
    .map(([groupKey, seasonTeams]) => {
      const rows = seasonTeams.map((seasonTeam) => ({
        team: teamBrief(db, seasonTeam),
        ...teamRecord(db, season._id, seasonTeam._id, true),
        fairPlayScore: season.groupStageEnabled === false
          ? 0
          : getFairPlayScore(groupCardCounts.get(seasonTeam._id) ?? emptyFairPlayCardCounts()),
      }));

      rows.sort((a, b) => {
        for (const tieBreaker of tieBreakers) {
          const difference =
            tieBreaker === "points"
              ? b.points - a.points
              : tieBreaker === "goalDifference"
                ? b.goalDifference - a.goalDifference
                : tieBreaker === "goalsScored"
                  ? b.goalsScored - a.goalsScored
                  : tieBreaker === "fairPlayScore"
                    ? a.fairPlayScore - b.fairPlayScore
                    : a.team.displayName.localeCompare(b.team.displayName);
          if (difference !== 0) return difference;
        }
        return a.team.displayName.localeCompare(b.team.displayName);
      });

      const group = groupKey === "ungrouped" ? null : groupById.get(groupKey);
      return {
        groupRef: groupKey === "ungrouped" ? null : groupKey,
        groupName:
          groupKey === "ungrouped"
            ? "Ungrouped"
            : (group?.groupName ?? "Ungrouped"),
        rows: rows.map((row, index) => ({
          position: index + 1,
          ...row,
          qualified: index < (season.knockoutQualifiersPerGroup ?? 1),
        })),
      };
    })
    .sort((a, b) => a.groupName.localeCompare(b.groupName));
}

function mockAwardReadiness(
  db: SeasonMockDatabase,
  seasonId: string,
): string[] {
  const matches = db.matches.filter((match) => match.seasonRef === seasonId);
  const blockers: string[] = [];
  if (!matches.length)
    blockers.push("Create fixtures before assigning achievements");
  for (const match of matches) {
    if (["live", "scheduled", "postponed", "abandoned"].includes(match.status))
      blockers.push("Match " + match.matchNumber + " is " + match.status);
    if (
      match.status === "cancelled" &&
      !match.resolutionHistory?.some(
        (entry) =>
          entry.status === "cancelled" &&
          entry.reason.trim().length >= 3 &&
          Boolean(entry.decidedAt),
      )
    )
      blockers.push(
        "Match " + match.matchNumber + " needs an audited cancellation reason",
      );
    if (
      match.status === "completed" &&
      match.stage !== "group" &&
      (!match.winnerSeasonTeamRef ||
        (match.winnerSeasonTeamRef !== match.homeSeasonTeamRef &&
          match.winnerSeasonTeamRef !== match.awaySeasonTeamRef))
    )
      blockers.push(
        "Knockout match " + match.matchNumber + " has no valid winner",
      );
  }
  const pending = db.auctionLots.filter(
    (lot) => lot.seasonRef === seasonId && lot.auctionStatus === "pending",
  ).length;
  if (pending) blockers.push(pending + " pending auction lot(s) remain");
  return blockers;
}

function mockOrganizerAdminUser(db: SeasonMockDatabase, userRef: string): SeasonOrganizerAdminUser | null {
  const user = db.users.find((item) => item._id === userRef);
  return user ? {
    _id: user._id,
    name: user.name,
    email: user.email,
    mobile: user.mobile ?? null,
    profilePic: user.profilePic ?? null,
  } : null;
}

function buildMockSeasonOrganizerManagement(
  db: SeasonMockDatabase,
  season: MockSeason,
): SeasonOrganizerManagement {
  const organizingClubs = season.organizingClubs ?? [];
  const organizingCommittee = season.organizingCommittee ?? [];
  const assignedClubRefs = new Set(organizingClubs.map((item) => item.organizingClubRef));
  const assignedCommitteeRefs = new Set(organizingCommittee.map((item) => item.committeeMemberRef));
  const assignedUserRefs = new Set(organizingCommittee.map((item) => item.userRef));

  return {
    season: { _id: season._id, name: season.name, status: season.status },
    organizerAuditHistory: (season.organizerAuditHistory ?? []).map((entry) => ({
      ...entry,
      actorName: db.users.find((user) => user._id === entry.actorRef)?.name ?? null,
    })),
    organizingClubs: organizingClubs.map((item) => ({ ...item })),
    organizingCommittee: organizingCommittee.map((item) => ({
      ...item,
      user: mockOrganizerAdminUser(db, item.userRef),
    })),
    availableOrganizingClubs: db.organizingClubs
      .filter((item) => item.status === "active" && !assignedClubRefs.has(item._id))
      .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name))
      .map((item) => ({ _id: item._id, name: item.name, logo: item.logo, displayOrder: item.displayOrder })),
    availableOrganizingCommittee: db.organizingCommittee
      .filter((item) =>
        item.status === "active"
        && !assignedCommitteeRefs.has(item._id)
        && !assignedUserRefs.has(item.userRef)
        && db.users.some((user) => user._id === item.userRef && user.status === "active"),
      )
      .sort((a, b) => a.displayOrder - b.displayOrder || a.designation.localeCompare(b.designation))
      .map((item) => ({
        committeeMemberRef: item._id,
        userRef: item.userRef,
        designation: item.designation,
        displayOrder: item.displayOrder,
        user: mockOrganizerAdminUser(db, item.userRef),
      })),
  };
}

function buildMockPublicSeason(db: SeasonMockDatabase, season: MockSeason): Season {
  const publicSeason = { ...season };
  delete publicSeason.organizerAuditHistory;
  return {
    ...publicSeason,
    organizingClubs: (season.organizingClubs ?? [])
      .filter((item) => item.isSelected !== false)
      .map((item) => ({ ...item })),
    organizingCommittee: (season.organizingCommittee ?? [])
      .filter((item) => item.isSelected !== false)
      .map((item) => {
        const user = db.users.find((candidate) => candidate._id === item.userRef);
        const publicUser: SeasonOrganizerPublicUser | null = user ? {
          _id: user._id,
          name: user.name,
          profilePic: user.profilePic ?? null,
        } : null;
        return { ...item, user: publicUser };
      }),
  } as unknown as Season;
}

export const seasonPreviewRepository = {
  async getSeasonAwards(seasonId: string) {
    const db = readSeasonDb();
    seasonById(db, seasonId);
    return ok(
      "Season achievements loaded",
      (Array.isArray(db.awards) ? db.awards : [])
        .filter((award) => award?.seasonRef === seasonId)
        .map((award) => presentAward(db, award)),
    );
  },
  async createSeasonAward(seasonId: string, input: SeasonAwardInput) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (season.status !== "active")
      fail(409, "Awards can only be managed while a season is Active");
    const readiness = mockAwardReadiness(db, seasonId);
    if (readiness.length) fail(409, readiness.join("; "));
    if (
      db.awards.some(
        (a) => a.seasonRef === seasonId && a.awardType === input.awardType,
      )
    )
      fail(409, "This award category already exists");
    if (input.awardType === "special" && !input.title?.trim())
      fail(422, "A title is required for a special award");
    const recipients = input.recipients.map((item) => {
      const st = db.seasonTeams.find(
        (x) =>
          x._id === item.seasonTeamId &&
          x.seasonRef === seasonId &&
          (input.awardType === "best_discipline_team"
            ? x.status !== "withdrawn"
            : ["registered", "active"].includes(x.status)),
      );
      if (!st)
        return fail(422, "Recipient SeasonTeam is invalid for this season");
      const player = item.playerId
        ? db.players.find((x) => x._id === item.playerId)
        : null;
      const currentTeam = teamById(db, st.teamRef);
      if (
        item.playerId &&
        (!player ||
          !db.auctionLots.some(
            (lot) =>
              lot.seasonRef === seasonId &&
              lot.seasonTeamRef === st._id &&
              lot.playerRef === player._id &&
              lot.auctionStatus === "sold",
          ))
      )
        fail(422, "Player is not rostered for this SeasonTeam");
      if (input.awardType === "best_discipline_team" && player)
        fail(422, "Best Discipline Team requires SeasonTeam recipients only");
      if (
        ["champions", "runner_up"].includes(input.awardType) &&
        (input.recipients.length !== 1 || player)
      )
        fail(422, "Team awards require exactly one SeasonTeam");
      if (
        !["champions", "runner_up", "best_discipline_team", "special"].includes(input.awardType) &&
        !player
      )
        fail(422, "This award requires a player recipient");
      return {
        _id: newId(),
        recipientType: player ? ("player" as const) : ("season_team" as const),
        seasonTeamRef: st._id,
        playerRef: player?._id ?? null,
        displayNameSnapshot: player?.name ?? currentTeam.name,
        profileImageSnapshot: null,
        teamNameSnapshot: currentTeam.name,
        teamLogoSnapshot: null,
      };
    });
    if (!recipients.length || recipients.length > 64)
      fail(422, "An award must have one to sixty-four recipients");
    if (
      new Set(
        recipients.map((r) =>
          r.playerRef
            ? r.seasonTeamRef + ":" + r.playerRef
            : r.seasonTeamRef + ":team",
        ),
      ).size !== recipients.length
    )
      fail(422, "Duplicate award recipients are not allowed");
    if (input.awardType === "best_discipline_team") {
      const submitted = new Set(recipients.map((recipient) => recipient.seasonTeamRef));
      const leaders = new Set(getMockDisciplineLeaderIds(db, seasonId));
      if (!leaders.size || submitted.size !== leaders.size || [...leaders].some((id) => !submitted.has(id)))
        fail(422, "Best Discipline Team recipients must include every team tied for the lowest season-wide Discipline Score", "INVALID_DISCIPLINE_AWARD_WINNERS");
    }
    if (["champions", "runner_up"].includes(input.awardType)) {
      const other = db.awards.find(
        (a) =>
          a.seasonRef === seasonId &&
          a.awardType !== input.awardType &&
          ["champions", "runner_up"].includes(a.awardType),
      );
      if (other?.recipients[0]?.seasonTeamRef === recipients[0].seasonTeamRef)
        fail(422, "Champion and Runner-up must be different teams");
    }
    const labels: Record<SeasonAwardInput["awardType"], string> = {
      champions: "Champions",
      runner_up: "Runner-up",
      best_discipline_team: "Best Discipline Team",
      golden_boot: "Golden Boot / Top Scorer",
      golden_glove: "Golden Glove",
      player_of_the_season: "Player of the Season",
      best_young_player: "Best Young Player",
      best_defender: "Best Defender",
      best_midfielder: "Best Midfielder",
      special: input.title?.trim() || "Special Award",
    };
    const stamp = now();
    const award: MockSeasonAward = {
      _id: newId(),
      seasonRef: seasonId,
      awardType: input.awardType,
      title: input.title?.trim() || labels[input.awardType],
      description: input.description?.trim() || (input.awardType === "best_discipline_team" ? "Awarded to the team with the lowest Season Discipline Score across the entire tournament season." : null),
      recipients,
      createdAt: stamp,
      updatedAt: stamp,
    };
    db.awards.push(award);
    commitSeasonDb(db);
    return ok("Season achievement saved", presentAward(db, award));
  },
  async updateSeasonAward(
    seasonId: string,
    awardId: string,
    input: Partial<SeasonAwardInput>,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (season.status !== "active")
      fail(409, "Awards can only be edited while a season is Active");
    const readiness = mockAwardReadiness(db, seasonId);
    if (readiness.length) fail(409, readiness.join("; "));
    const award = db.awards.find(
      (a) => a._id === awardId && a.seasonRef === seasonId,
    );
    if (!award) return fail(404, "Season award not found");
    const nextType = input.awardType ?? award.awardType;
    if (
      input.awardType &&
      db.awards.some(
        (a) =>
          a._id !== awardId &&
          a.seasonRef === seasonId &&
          a.awardType === input.awardType,
      )
    )
      fail(409, "This award category already exists");
    if (input.recipients) {
      if (!input.recipients.length || input.recipients.length > 64)
        fail(422, "An award must have one to sixty-four recipients");
      const replacement = input.recipients.map((item) => {
        const st = db.seasonTeams.find(
          (x) =>
            x._id === item.seasonTeamId &&
            x.seasonRef === seasonId &&
            (nextType === "best_discipline_team"
              ? x.status !== "withdrawn"
              : ["registered", "active"].includes(x.status)),
        );
        if (!st)
          return fail(422, "Recipient SeasonTeam is invalid for this season");
        const player = item.playerId
          ? db.players.find((x) => x._id === item.playerId)
          : null;
        const currentTeam = teamById(db, st.teamRef);
        if (
          item.playerId &&
          (!player ||
            !db.auctionLots.some(
              (lot) =>
                lot.seasonRef === seasonId &&
                lot.seasonTeamRef === st._id &&
                lot.playerRef === player._id &&
                lot.auctionStatus === "sold",
            ))
        )
          fail(422, "Player is not rostered for this SeasonTeam");
        if (nextType === "best_discipline_team" && player)
          fail(422, "Best Discipline Team requires SeasonTeam recipients only");
        if (
          ["champions", "runner_up"].includes(nextType) &&
          (input.recipients!.length !== 1 || player)
        )
          fail(422, "Team awards require exactly one SeasonTeam");
        if (
          !["champions", "runner_up", "best_discipline_team", "special"].includes(nextType) &&
          !player
        )
          fail(422, "This award requires a player recipient");
        return {
          _id: newId(),
          recipientType: player
            ? ("player" as const)
            : ("season_team" as const),
          seasonTeamRef: st._id,
          playerRef: player?._id ?? null,
          displayNameSnapshot: player?.name ?? currentTeam.name,
          profileImageSnapshot: null,
          teamNameSnapshot: currentTeam.name,
          teamLogoSnapshot: null,
        };
      });
      if (
        new Set(
          replacement.map((r) =>
            r.playerRef
              ? r.seasonTeamRef + ":" + r.playerRef
              : r.seasonTeamRef + ":team",
          ),
        ).size !== replacement.length
      )
        fail(422, "Duplicate award recipients are not allowed");
      if (nextType === "best_discipline_team") {
        const submitted = new Set(replacement.map((recipient) => recipient.seasonTeamRef));
        const leaders = new Set(getMockDisciplineLeaderIds(db, seasonId));
        if (!leaders.size || submitted.size !== leaders.size || [...leaders].some((id) => !submitted.has(id)))
          fail(422, "Best Discipline Team recipients must include every team tied for the lowest season-wide Discipline Score", "INVALID_DISCIPLINE_AWARD_WINNERS");
      }
      if (["champions", "runner_up"].includes(nextType)) {
        const other = db.awards.find(
          (a) =>
            a.seasonRef === seasonId &&
            a._id !== awardId &&
            ["champions", "runner_up"].includes(a.awardType),
        );
        if (
          other?.recipients[0]?.seasonTeamRef === replacement[0].seasonTeamRef
        )
          fail(422, "Champion and Runner-up must be different teams");
      }
      award.recipients = replacement;
    }
    if (nextType === "best_discipline_team" && !input.recipients) {
      const submitted = new Set(award.recipients.map((recipient) => recipient.seasonTeamRef));
      const leaders = new Set(getMockDisciplineLeaderIds(db, seasonId));
      if (!leaders.size || submitted.size !== leaders.size || [...leaders].some((id) => !submitted.has(id)))
        fail(409, "The saved Best Discipline Team is outdated. Select the current lowest-scoring team or joint winners.", "DISCIPLINE_AWARD_OUTDATED");
    }
    if (input.awardType) award.awardType = input.awardType;
    if (input.title !== undefined) award.title = input.title;
    if (input.description !== undefined) award.description = input.description;
    award.updatedAt = now();
    commitSeasonDb(db);
    return ok("Season achievement updated", presentAward(db, award));
  },
  async deleteSeasonAward(seasonId: string, awardId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (season.status !== "active")
      fail(409, "Awards can only be changed while a season is Active");
    const readiness = mockAwardReadiness(db, seasonId);
    if (readiness.length) fail(409, readiness.join("; "));
    const index = db.awards.findIndex(
      (a) => a._id === awardId && a.seasonRef === seasonId,
    );
    if (index < 0) fail(404, "Season award not found");
    if (["champions", "runner_up"].includes(db.awards[index].awardType))
      fail(409, "Mandatory team achievements cannot be deleted");
    db.awards.splice(index, 1);
    commitSeasonDb(db);
    return ok("Optional award deleted", null);
  },

  async getSeasonGroups(seasonId: string) {
    const db = readSeasonDb();
    seasonById(db, seasonId);
    const groups = db.groups
      .filter((group) => group.seasonRef === seasonId)
      .sort(
        (a, b) =>
          a.displayOrder - b.displayOrder ||
          a.groupName.localeCompare(b.groupName) ||
          a._id.localeCompare(b._id),
      );
    return ok("Season groups loaded", groups as SeasonGroup[]);
  },
  async getSeasonMatches(seasonId: string, query: SeasonMatchQuery = {}) {
    const db = readSeasonDb();
    seasonById(db, seasonId);
    let items = db.matches.filter((match) => match.seasonRef === seasonId);
    if (query.stage)
      items = items.filter((match) => match.stage === query.stage);
    if (query.groupRef)
      items = items.filter((match) => match.groupRef === query.groupRef);
    if (query.status)
      items = items.filter((match) => match.status === query.status);
    if (query.search?.trim()) {
      const needle = query.search.trim().toLowerCase();
      const numberNeedle = Array.from(needle)
        .filter((character) => character >= "0" && character <= "9")
        .join("");
      items = items.filter((match) => {
        const home =
          db.seasonTeams.find((team) => team._id === match.homeSeasonTeamRef)
            ?.displayName ?? "";
        const away =
          db.seasonTeams.find((team) => team._id === match.awaySeasonTeamRef)
            ?.displayName ?? "";
        return (
          (numberNeedle && String(match.matchNumber).includes(numberNeedle)) ||
          home.toLowerCase().includes(needle) ||
          away.toLowerCase().includes(needle)
        );
      });
    }
    const sortBy = query.sortBy ?? "matchNumber";
    items.sort((a, b) => sortBy === "kickoffAt"
      ? a.kickoffAt.localeCompare(b.kickoffAt) || a.matchNumber - b.matchNumber
      : a.matchNumber - b.matchNumber || a.kickoffAt.localeCompare(b.kickoffAt));
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.max(1, query.limit ?? 8);
    const total = items.length;
    const isDefaultNumberListing = !query.stage && !query.groupRef && !query.status && !query.search
      && !query.dateFrom && !query.dateTo && !query.seasonTeamRef;
    const seasonNumbers = isDefaultNumberListing
      ? db.matches.filter(match => match.seasonRef === seasonId).map(match => match.matchNumber)
      : [];
    const numberSet = new Set(seasonNumbers);
    const maximumNumber = Math.max(0, ...seasonNumbers);
    const missingMatchNumbers = Array.from({ length: Math.max(0, maximumNumber - 1) }, (_, index) => index + 1)
      .filter(matchNumber => !numberSet.has(matchNumber));
    const data = items
      .slice((page - 1) * limit, page * limit)
      .map((match) => populatedSeasonMatch(db, match));
    return {
      success: true,
      message: "Season fixtures loaded",
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        ...(isDefaultNumberListing ? { missingMatchNumbers } : {}),
      },
    };
  },
  async getSeasonMatch(seasonId: string, matchId: string) {
    const db = readSeasonDb();
    seasonById(db, seasonId);
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    return ok("Season fixture loaded", populatedSeasonMatch(db, match));
  },

  async setSeasonMatchManOfTheMatch(seasonId: string, matchId: string, input: { playerRef: string; seasonTeamRef: string }) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Man of the Match management");
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    if (match.status !== "completed") return fail(409, "Man of the Match can be recorded only after the Match is completed.", "MATCH_NOT_COMPLETED");
    if (![match.homeSeasonTeamRef, match.awaySeasonTeamRef].includes(input.seasonTeamRef)) return fail(422, "Choose one of the two teams that played this Match.", "INVALID_MAN_OF_THE_MATCH_TEAM");
    const player = db.players.find((item) => item._id === input.playerRef);
    const lot = db.auctionLots.find((item) => item.seasonRef === seasonId && item.seasonTeamRef === input.seasonTeamRef && item.playerRef === input.playerRef && ["sold", "withdrawn"].includes(item.auctionStatus));
    if (!player || !lot) return fail(422, "The selected player must belong to the chosen participating team in this season.", "INVALID_MAN_OF_THE_MATCH_PLAYER");
    const timestamp = now();
    match.manOfTheMatch = { playerRef: input.playerRef, seasonTeamRef: input.seasonTeamRef, awardedAt: timestamp, awardedBy: mockEventActor(), updatedAt: timestamp };
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Man of the Match recorded", populatedSeasonMatch(db, match));
  },
  async clearSeasonMatchManOfTheMatch(seasonId: string, matchId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Man of the Match management");
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    if (match.status !== "completed") return fail(409, "Man of the Match can be removed only from a completed Match.", "MATCH_NOT_COMPLETED");
    if (!match.manOfTheMatch) return fail(404, "No Man of the Match award is recorded for this fixture.", "MAN_OF_THE_MATCH_NOT_FOUND");
    mockEventActor();
    match.manOfTheMatch = null;
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Man of the Match removed", populatedSeasonMatch(db, match));
  },

  async getSeasonMatchResolutionEligibility(seasonId: string, matchId: string) {
    const db = readSeasonDb();
    seasonById(db, seasonId);
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    return ok("Match resolution eligibility fetched", getMockMatchResolutionEligibility(match, {
      homeScore: matchScore(match, match.homeSeasonTeamRef),
      awayScore: matchScore(match, match.awaySeasonTeamRef),
    }));
  },
  async startSeasonMatch(seasonId: string, matchId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match kickoff");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    if (
      match.status !== "scheduled" ||
      match.actualStartedAt ||
      match.phase !== null
    ) {
      fail(
        409,
        "Only a not-yet-started Scheduled Match can be started. Duplicate kickoff actions are rejected.",
        "MATCH_START_NOT_ALLOWED",
      );
    }
    if (match.clock.isRunning || match.clock.clockStartedAt)
      fail(
        409,
        "A scheduled Match cannot already have a running clock segment.",
        "MATCH_CLOCK_INVALID",
      );
    if (
      !match.tieBreakingRules ||
      (match.stage === "group" &&
        (match.tieBreakingRules.extraTime.isAllowed ||
          match.tieBreakingRules.penaltyShootout.isAllowed))
    ) {
      fail(
        409,
        "The saved tie-breaking rules are invalid for this fixture.",
        "MATCH_TIE_BREAKING_RULES_INVALID",
      );
    }
    assertNoOtherLiveMatch(
      db,
      seasonId,
      match.homeSeasonTeamRef,
      match.awaySeasonTeamRef,
      matchId,
    );
    assertNoOtherLiveVenue(db, seasonId, match.venueRef, matchId);
    const previous = mockMatchAuditSnapshot(match);
    const changedAt = now();
    const beforeStatus = match.status;
    match.status = "live";
    match.actualStartedAt = changedAt;
    match.phase = "first_half";
    match.clock = startMockMatchClock(
      match,
      "first_half",
      fail,
      new Date(changedAt),
    );
    match.winnerSeasonTeamRef = null;
    appendMockStatusHistory(match, beforeStatus, "live", null, changedAt);
    appendMockMatchAudit(match, "start_match", previous, null, changedAt);
    match.updatedAt = changedAt;
    commitSeasonDb(db);
    return ok("Match started", populatedSeasonMatch(db, match));
  },

  async pauseSeasonMatchClock(seasonId: string, matchId: string, input: import("@/types/seasonMatch.types").PauseMatchClockWrite) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match clock operations");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    if (match.status !== "live")
      fail(409, "Only a Live Match clock can be paused.", "MATCH_NOT_LIVE");
    if (!match.clock.isRunning)
      fail(
        409,
        "The Match clock is already paused.",
        "MATCH_CLOCK_NOT_RUNNING",
      );
    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    const pauseReasonLabels: Record<import("@/types/seasonMatch.types").MatchPauseReason, string> = {
      player_injury: "Player Injury",
      serious_injury: "Serious Injury",
      medical_emergency: "Medical Emergency",
      heavy_rain: "Heavy Rain",
      lightning_thunderstorm: "Lightning / Thunderstorm",
      strong_wind: "Strong Wind",
      poor_ground_conditions: "Poor Ground Conditions",
      floodlight_failure: "Floodlight Failure",
      player_fight: "Player Fight",
      fight_between_teams: "Fight Between Teams",
      argument_between_players: "Argument Between Players",
      fight_involving_substitutes_or_officials: "Fight Involving Substitutes or Officials",
      goal_controversy: "Goal Controversy",
      offside_controversy: "Offside Controversy",
      penalty_decision_dispute: "Penalty Decision Dispute",
      referee_decision_dispute: "Referee Decision Dispute",
      crowd_disturbance: "Crowd Disturbance",
      spectator_entered_ground: "Spectator Entered the Ground",
      security_issue: "Security Issue",
      referee_consultation: "Referee Consultation",
      player_equipment_issue: "Player Equipment Issue",
      goal_net_issue: "Goal / Net Issue",
      technical_issue: "Technical Issue",
      other: "Other Reason",
    };
    if (!input || !Object.prototype.hasOwnProperty.call(pauseReasonLabels, input.reason)) fail(422, "Choose a valid pause reason.", "MATCH_PAUSE_REASON_REQUIRED");
    const details = input.details?.trim();
    if (details && (details.length < 3 || details.length > 200)) fail(422, "Pause details must contain 3 to 200 characters.", "MATCH_PAUSE_DETAILS_INVALID");
    match.clock = stopMockMatchClock(match, fail, new Date(timestamp));
    appendMockMatchAudit(match, "pause_clock", previous, pauseReasonLabels[input.reason] + (details ? " — " + details : ""), timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Match clock paused", populatedSeasonMatch(db, match));
  },

  async undoSeasonMatchStart(seasonId: string, matchId: string, input: { reason: string }) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Undo accidental Match start");
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) fail(422, "A correction reason is required.", "MATCH_AUDIT_REASON_REQUIRED");
    const hasEvents = match.goals.length > 0 || (match.cards?.length ?? 0) > 0 || (match.eventAuditHistory ?? []).some((entry) => entry.eventType === "goal" || entry.eventType === "card");
    const hasShootout = Boolean(match.penaltyShootout) || (match.auditHistory ?? []).some((entry) => entry.action === "shootout_update" || entry.newValue.phase === "penalty_shootout" || entry.newValue.phase === "penalty_shootout_completed");
    const advancedPhase = (match.auditHistory ?? []).some((entry) => entry.action === "phase_transition" || entry.action === "phase_correction");
    const initialStatus = (match.statusHistory ?? []).length === 1 && match.statusHistory?.[0]?.fromStatus === "scheduled" && match.statusHistory?.[0]?.toStatus === "live";
    const laterProgress = match.clock.periodElapsedSecondsByPeriod.secondHalf > 0 || match.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf > 0 || match.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf > 0;
    if (match.status !== "live" || match.phase !== "first_half" || !match.actualStartedAt || match.clock.isRunning || match.clock.clockStartedAt || hasEvents || hasShootout || advancedPhase || !initialStatus || laterProgress) fail(409, "Undo Start is only available for an accidental kickoff with the clock stopped, still in the initial First Half, and no recorded play or later-period progress.", "MATCH_START_UNDO_NOT_ALLOWED");
    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    match.status = "scheduled";
    match.actualStartedAt = null;
    match.phase = null;
    match.clock = { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } };
    match.winnerSeasonTeamRef = null;
    appendMockStatusHistory(match, "live", "scheduled", reason, timestamp);
    appendMockMatchAudit(match, "undo_start", previous, reason, timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Accidental Match start undone", populatedSeasonMatch(db, match));
  },

  async resumeSeasonMatchClock(seasonId: string, matchId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match clock operations");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    if (match.status !== "live")
      fail(409, "Only a Live Match clock can be resumed.", "MATCH_NOT_LIVE");
    if (match.clock.isRunning)
      fail(
        409,
        "The Match clock is already running.",
        "MATCH_CLOCK_ALREADY_RUNNING",
      );
    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    match.clock = startMockMatchClock(
      match,
      match.phase,
      fail,
      new Date(timestamp),
    );
    appendMockMatchAudit(match, "resume_clock", previous, null, timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Match clock resumed", populatedSeasonMatch(db, match));
  },

  async transitionSeasonMatchPhase(
    seasonId: string,
    matchId: string,
    action: MatchPhaseAction,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match phase operations");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    const canCorrectInterruptedPhase = match.status === "abandoned"
      && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
    if ((match.status !== "live" && !canCorrectInterruptedPhase) || !match.actualStartedAt || match.clock.isRunning || match.clock.clockStartedAt)
      fail(409, "Phase corrections require a stopped clock on a Live Match or an unresolved / approved abandoned attempt.", "MATCH_PHASE_CORRECTION_NOT_ALLOWED");
    if (match.tieRef && match.legNumber === 1 && ["start_extra_time", "extra_time_half_time", "start_extra_time_second_half", "end_extra_time", "start_penalty_shootout", "complete_penalty_shootout"].includes(action)) fail(409, "Tie-breaking stages are available only after the second leg.", "FIRST_LEG_DECIDING_STAGE_NOT_ALLOWED");
    const score = mockNormalScore(match);
    const phaseTieLegs = match.tieRef ? db.matches.filter(leg => leg.tieRef === match.tieRef).map(leg => leg._id === match._id ? { ...leg, status: "completed" as const } : leg) : [];
    const phaseAggregate = match.tieRef ? calculateMockKnockoutTieAggregate(phaseTieLegs) : null;
    if (match.tieRef && match.legNumber === 2 && !phaseAggregate?.isComplete && ["start_extra_time", "start_penalty_shootout"].includes(action)) fail(409, "The first leg must be completed before the second leg can enter a deciding stage.", "KNOCKOUT_TIE_LEG_INCOMPLETE");
    const phaseScore = phaseAggregate && match.legNumber === 2 ? { home: phaseAggregate.homeScore, away: phaseAggregate.awayScore } : score;
    assertMockPhaseTransitionAllowed(match, action, phaseScore.home, phaseScore.away, fail);
    const timestamp = now();
    const endingPeriodByAction: Partial<Record<MatchPhaseAction, import("@/types/seasonMatch.types").MatchTimedPeriod>> = {
      half_time: "first_half",
      regular_full_time: "second_half",
      extra_time_half_time: "extra_time_first_half",
      end_extra_time: "extra_time_second_half",
    };
    const endingPeriod = endingPeriodByAction[action];
    if (endingPeriod) {
      const labels: Record<MatchPhaseAction, string> = {
        half_time: "Half Time",
        start_second_half: "Second Half",
        regular_full_time: "Regular Full Time",
        start_extra_time: "Extra Time",
        extra_time_half_time: "Extra Time Half Time",
        start_extra_time_second_half: "Extra Time Second Half",
        end_extra_time: "Extra Time Full Time",
        start_penalty_shootout: "Penalty Shootout",
        complete_penalty_shootout: "Shootout Complete",
      };
      assertMockTimedPeriodMayEnd(match, endingPeriod, labels[action], fail, new Date(timestamp).getTime());
    }
    const previous = mockMatchAuditSnapshot(match);
    switch (action) {
      case "half_time":
        match.clock = stopMockMatchClock(match, fail, new Date(timestamp));
        match.phase = "half_time";
        break;
      case "start_second_half":
        match.phase = "second_half";
        match.clock = startMockMatchClock(
          match,
          "second_half",
          fail,
          new Date(timestamp),
        );
        break;
      case "regular_full_time":
        match.clock = stopMockMatchClock(match, fail, new Date(timestamp));
        match.phase = "regular_full_time";
        break;
      case "start_extra_time":
        match.phase = "extra_time_first_half";
        match.clock = startMockMatchClock(
          match,
          "extra_time_first_half",
          fail,
          new Date(timestamp),
        );
        break;
      case "extra_time_half_time":
        match.clock = stopMockMatchClock(match, fail, new Date(timestamp));
        match.phase = "extra_time_half_time";
        break;
      case "start_extra_time_second_half":
        match.phase = "extra_time_second_half";
        match.clock = startMockMatchClock(
          match,
          "extra_time_second_half",
          fail,
          new Date(timestamp),
        );
        break;
      case "end_extra_time":
        match.clock = stopMockMatchClock(match, fail, new Date(timestamp));
        match.phase = "extra_time_completed";
        break;
      case "start_penalty_shootout":
        if (match.clock.isRunning || match.clock.clockStartedAt)
          fail(
            409,
            "Stop the timed Match clock before starting a Penalty Shootout.",
            "MATCH_CLOCK_MUST_BE_STOPPED",
          );
        match.phase = "penalty_shootout";
        match.penaltyShootout = {
          status: "pending",
          homeTeamScore: 0,
          awayTeamScore: 0,
          kicks: [],
        };
        match.clock = {
          ...match.clock,
          isRunning: false,
          clockStartedAt: null,
        };
        break;
      case "complete_penalty_shootout": {
        if (!match.penaltyShootout)
          fail(
            409,
            "Record the shootout before completing it.",
            "SHOOTOUT_REQUIRED",
          );
        const completed = {
          ...match.penaltyShootout,
          status: "completed" as const,
        };
        assertMockShootoutCanBeCompleted(match, completed, fail);
        match.penaltyShootout = completed;
        match.phase = "penalty_shootout_completed";
        match.clock = {
          ...match.clock,
          isRunning: false,
          clockStartedAt: null,
        };
        break;
      }
    }
    appendMockMatchAudit(match, "phase_transition", previous, null, timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Match phase updated", populatedSeasonMatch(db, match));
  },

  async correctSeasonMatchActualKickoff(
    seasonId: string,
    matchId: string,
    input: { actualStartedAt: string; reason: string },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Actual kickoff correction");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    const parsed = new Date(input.actualStartedAt);
    const reason = input.reason.trim();
    const canCorrectInterruptedAttempt = match.status === "abandoned"
      && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
    if (!match.actualStartedAt || (match.status !== "live" && !canCorrectInterruptedAttempt) || !Number.isFinite(parsed.getTime())) {
      fail(
        409,
        "Only an existing actual kickoff can be corrected to a valid timestamp.",
        "ACTUAL_KICKOFF_CORRECTION_NOT_ALLOWED",
      );
    }
    if (
      reason.length < 3 ||
      reason.length > 200 ||
      parsed.getTime() > Date.now()
    ) {
      fail(
        422,
        "Enter a valid past actual kickoff and a correction reason.",
        "MATCH_AUDIT_REASON_REQUIRED",
      );
    }
    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    match.actualStartedAt = parsed.toISOString();
    appendMockMatchAudit(
      match,
      "actual_kickoff_correction",
      previous,
      reason,
      timestamp,
    );
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Actual kickoff corrected", populatedSeasonMatch(db, match));
  },

  async correctSeasonMatchClock(
    seasonId: string,
    matchId: string,
    input: {
      periodElapsedSecondsByPeriod: Partial<
        MockSeasonMatch["clock"]["periodElapsedSecondsByPeriod"]
      >;
      reason: string;
    },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match clock correction");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    const canCorrectInterruptedAttempt = match.status === "abandoned"
      && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
    if (!match.actualStartedAt || (match.status !== "live" && !canCorrectInterruptedAttempt) || match.clock.isRunning || match.clock.clockStartedAt)
      fail(409, "Clock corrections require a stopped clock on a Live Match or an unresolved / approved abandoned attempt.", "MATCH_CLOCK_MUST_BE_STOPPED");
    const nextElapsed = resolveMockClockCorrection(
      match,
      input.periodElapsedSecondsByPeriod,
      fail,
    );
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200)
      fail(
        422,
        "A clock correction reason is required.",
        "MATCH_AUDIT_REASON_REQUIRED",
      );
    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    match.clock = {
      ...match.clock,
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: nextElapsed,
    };
    appendMockMatchAudit(
      match,
      "clock_correction",
      previous,
      reason,
      timestamp,
    );
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Match clock corrected", populatedSeasonMatch(db, match));
  },

  async correctSeasonMatchPhase(
    seasonId: string,
    matchId: string,
    input: {
      phase: Exclude<MockSeasonMatch["phase"], null | "full_time">;
      reason: string;
    },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match phase correction");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    const canCorrectInterruptedPhase = match.status === "abandoned"
      && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
    if ((match.status !== "live" && !canCorrectInterruptedPhase) || !match.actualStartedAt || match.clock.isRunning || match.clock.clockStartedAt)
      fail(409, "Phase corrections require a stopped clock on a Live Match or an unresolved / approved abandoned attempt.", "MATCH_PHASE_CORRECTION_NOT_ALLOWED");
    if (match.tieRef && match.legNumber === 1 && (input.phase.startsWith("extra_time_") || input.phase.startsWith("penalty_shootout"))) fail(409, "Tie-breaking stages are available only after the second leg.", "FIRST_LEG_DECIDING_STAGE_NOT_ALLOWED");
    const score = mockNormalScore(match);
    const phaseTieLegs = match.tieRef ? db.matches.filter(leg => leg.tieRef === match.tieRef).map(leg => leg._id === match._id ? { ...leg, status: "completed" as const } : leg) : [];
    const phaseAggregate = match.tieRef ? calculateMockKnockoutTieAggregate(phaseTieLegs) : null;
    const phaseScore = phaseAggregate && match.legNumber === 2 ? { home: phaseAggregate.homeScore, away: phaseAggregate.awayScore } : score;
    assertMockPhaseCorrectionAllowed(match, input.phase, phaseScore.home, phaseScore.away, fail);
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200)
      fail(
        422,
        "A phase correction reason is required.",
        "MATCH_AUDIT_REASON_REQUIRED",
      );
    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    match.phase = input.phase;
    match.clock = {
      ...match.clock,
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: resetMockElapsedPeriodsAfterPhaseCorrection(match, input.phase),
    };
    appendMockMatchAudit(
      match,
      "phase_correction",
      previous,
      reason,
      timestamp,
    );
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Match phase corrected", populatedSeasonMatch(db, match));
  },

  async completeSeasonMatch(seasonId: string, matchId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match completion");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    if (
      match.status !== "live" ||
      match.clock.isRunning ||
      match.clock.clockStartedAt
    )
      fail(
        409,
        "A Match can be completed only while Live with the clock stopped.",
        "MATCH_CLOCK_MUST_BE_STOPPED",
      );
    if (!match.actualStartedAt)
      fail(
        409,
        "A Match cannot be completed before actual kickoff.",
        "MATCH_NOT_STARTED",
      );
    const score = mockNormalScore(match);
    const stage = match.stage;
    const tieLegs = match.tieRef ? db.matches.filter(leg => leg.tieRef === match.tieRef).map(leg => leg._id === match._id ? { ...leg, status: "completed" as const } : leg) : [];
    const tieAggregate = match.tieRef ? calculateMockKnockoutTieAggregate(tieLegs) : null;
    if (match.tieRef && match.legNumber === 2 && !tieAggregate?.isComplete) fail(409, "The first leg must be completed before the second leg can enter its deciding stages.", "KNOCKOUT_TIE_LEG_INCOMPLETE");
    const decidingScore = tieAggregate && match.legNumber === 2 ? { home: tieAggregate.homeScore, away: tieAggregate.awayScore } : score;
    if (stage === "group") {
      if (
        match.phase !== "regular_full_time" ||
        match.tieBreakingRules.extraTime.isAllowed ||
        match.tieBreakingRules.penaltyShootout.isAllowed
      ) {
        fail(
          409,
          "A Group Stage Match must finish after Regular Full Time without Extra Time or Penalty Shootout.",
          "GROUP_TIE_BREAKING_RULES",
        );
      }
    } else if (match.tieRef && match.legNumber === 1) {
      if (match.phase !== "regular_full_time") fail(409, "The first leg must finish at Regular Full Time; tie-breaking stages apply only after the second leg.", "FIRST_LEG_DECIDING_STAGE_NOT_ALLOWED");
    } else if (match.phase === "regular_full_time") {
      const outcome = getMockRegularFullTimeOutcome(match, decidingScore.home, decidingScore.away);
      if (outcome === "unresolved") fail(409, "This knockout match is tied and has no remaining configured deciding method. It must remain unresolved until the Toss decision is available.", "KNOCKOUT_DECISION_REQUIRED");
      if (outcome !== "complete") fail(409, "This Match still requires its configured tie-breaking stage.", outcome === "extra_time" ? "EXTRA_TIME_REQUIRED" : "SHOOTOUT_REQUIRED");
    } else if (match.phase === "extra_time_completed") {
      const outcome = getMockExtraTimeOutcome(match, decidingScore.home, decidingScore.away);
      if (outcome === "unresolved") fail(409, "This knockout match remains tied after Extra Time and has no configured shootout. It must remain unresolved until the Toss decision is available.", "KNOCKOUT_DECISION_REQUIRED");
      if (outcome !== "complete") fail(409, "A tied Match after Extra Time requires the configured Penalty Shootout.", "SHOOTOUT_REQUIRED");
    } else if (match.phase === "penalty_shootout_completed") {
      if (
        !match.penaltyShootout ||
        match.penaltyShootout.status !== "completed"
      )
        fail(
          409,
          "The Penalty Shootout has not been completed.",
          "SHOOTOUT_REQUIRED",
        );
    } else {
      fail(
        409,
        "Complete all required timed periods and tie-breaking stages before completing the Match.",
        "MATCH_PHASE_INCOMPLETE",
      );
    }
    if (match.phase === "penalty_shootout_completed") {
      const participants = [match.homeSeasonTeamRef, match.awaySeasonTeamRef];
      const configuredStages = [...(season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"])];
      if (season.thirdPlaceMatchEnabled && configuredStages.includes("semi_final") && !configuredStages.includes("third_place" as never)) {
        configuredStages.splice(configuredStages.indexOf("semi_final") + 1, 0, "third_place" as never);
      }
      const stageIndex = configuredStages.indexOf(match.stage as typeof configuredStages[number]);
      const downstreamStages = stageIndex >= 0 ? configuredStages.slice(stageIndex + 1) : [];
      const dependent = db.matches.some((fixture) =>
        fixture._id !== match._id && downstreamStages.includes(fixture.stage as typeof downstreamStages[number])
        && participants.some((teamId) => fixture.homeSeasonTeamRef === teamId || fixture.awaySeasonTeamRef === teamId),
      );
      if (dependent) fail(409, "The reopened shootout cannot be completed because a later configured knockout fixture already references one of its teams.", "SHOOTOUT_COMPLETION_AFFECTS_DOWNSTREAM_FIXTURES");
      const teams = db.seasonTeams.filter((team) => team.seasonRef === seasonId && participants.includes(team._id));
      if (teams.length !== 2 || teams.some((team) => team.status !== "registered" && team.status !== "active")) fail(409, "Both teams must remain eligible participants before the reopened shootout can be completed.", "SHOOTOUT_COMPLETION_PARTICIPATION_CONFLICT");
      if (stage === "final" && db.awards.some((award) =>
        ["champions", "runner_up"].includes(award.awardType)
        && award.recipients.some((recipient) => participants.includes(recipient.seasonTeamRef)),
      )) fail(409, "The Final cannot be re-completed while Champion or Runner-up awards are assigned to either finalist. Reassign those awards first.", "SHOOTOUT_COMPLETION_AWARD_CONFLICT");
    }
    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    const resultMatch = {
      ...match,
      status: "completed" as const,
      phase: "full_time" as const,
    };
    const winner = stage === "group" ? calculateMockCompletedWinner(resultMatch, season, fail)
      : match.tieRef && match.legNumber === 1 ? null
      : tieAggregate ? getMockKnockoutTieWinner(tieAggregate, resultMatch)
      : calculateMockCompletedWinner(resultMatch, season, fail);
    if (stage !== "group" && !(match.tieRef && match.legNumber === 1) && !winner) fail(409, "A completed knockout tie requires an aggregate winner or a completed deciding procedure.", "KNOCKOUT_WINNER_REQUIRED");
    const loserId = stage === "group" || stage === "semi_final" || !winner || (match.tieRef && match.legNumber === 1) ? null : (winner === match.homeSeasonTeamRef ? match.awaySeasonTeamRef : winner === match.awaySeasonTeamRef ? match.homeSeasonTeamRef : null);
    if (stage !== "group" && stage !== "semi_final" && !loserId) fail(422, "A valid participating winner is required before elimination.", "KNOCKOUT_WINNER_REQUIRED");
    const fromStatus = match.status;
    match.status = "completed";
    match.phase = "full_time";
    match.clock = { ...match.clock, isRunning: false, clockStartedAt: null };
    match.winnerSeasonTeamRef = winner;
    if (loserId) {
      const loser = db.seasonTeams.find(team => team._id === loserId && team.seasonRef === seasonId);
      if (!loser) fail(409, "The losing SeasonTeam does not belong to this Season.", "SEASON_TEAM_NOT_FOUND");
      if (loser.status === "registered" || loser.status === "active") {
        loser.participationHistory ??= [];
        loser.participationHistory.push({ fromStatus: loser.status, toStatus: "eliminated", reason: `Knockout result: eliminated after Match ${match.matchNumber} (${stage}).`, changedAt: timestamp });
        loser.status = "eliminated";
        loser.updatedAt = timestamp;
      }
    }
    appendMockStatusHistory(
      match,
      fromStatus,
      "completed",
      "Match completed after all required stages were resolved.",
      timestamp,
    );
    appendMockMatchAudit(
      match,
      "status_change",
      previous,
      "Match completed after all required stages were resolved.",
      timestamp,
    );
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Match completed", populatedSeasonMatch(db, match));
  },

  async changeSeasonMatchStatus(
    seasonId: string,
    matchId: string,
    action: MatchStatusAction,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match status changes");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    const reason = action.action === "resume" ? null : action.reason.trim();
    if (
      action.action !== "resume" &&
      (!reason || reason.length < 3 || reason.length > 200)
    )
      fail(
        422,
        "Enter a reason between 3 and 200 characters.",
        "MATCH_STATUS_REASON_REQUIRED",
      );
    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    const fromStatus = match.status;

    if (action.action === "resume") {
      if (match.status !== "postponed" || !match.actualStartedAt)
        fail(
          409,
          "Only a Postponed Match that has already kicked off can resume as the same fixture.",
          "MATCH_RESUME_NOT_ALLOWED",
        );
      assertNoOtherLiveMatch(
        db,
        seasonId,
        match.homeSeasonTeamRef,
        match.awaySeasonTeamRef,
        matchId,
      );
      assertNoOtherLiveVenue(db, seasonId, match.venueRef, matchId);
      if (mockTimedPeriodForPhase(match.phase))
        match.clock = startMockMatchClock(
          match,
          match.phase,
          fail,
          new Date(timestamp),
        );
      match.status = "live";
    } else if (action.action === "postpone") {
      assertMockMatchInterruptionAllowed(match, "postpone");
      match.status = "postponed";
    } else if (action.action === "cancel") {
      if (
        match.actualStartedAt ||
        (match.status !== "scheduled" && match.status !== "postponed")
      )
        fail(
          409,
          "A Match can only be cancelled before its first kickoff.",
          "MATCH_CANCEL_NOT_ALLOWED",
        );
      match.status = "cancelled";
      match.resolution = { decision: "pending", reason: reason!, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null };
      match.resolutionHistory ??= [];
      match.resolutionHistory.push({
        status: "cancelled",
        reason: reason!,
        decidedAt: timestamp,
      });
    } else {
      assertMockMatchInterruptionAllowed(match, "abandon");
      match.clock = {
        ...match.clock,
        isRunning: false,
        clockStartedAt: null,
      };
      match.status = "abandoned";
      match.resolution = { decision: "pending", reason: reason!, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null };
      match.resolutionHistory ??= [];
      match.resolutionHistory.push({
        status: "abandoned",
        reason: reason!,
        decidedAt: timestamp,
      });
    }

    appendMockStatusHistory(match, fromStatus, match.status, reason, timestamp);
    appendMockMatchAudit(match, "status_change", previous, reason, timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Match status updated", populatedSeasonMatch(db, match));
  },

  async decideSeasonMatchByToss(
    seasonId: string,
    matchId: string,
    input: import("@/types/seasonMatch.types").DecideMatchByTossWrite,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Toss decision");
    const match = db.matches.find(item => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    if (match.stage === "group") fail(409, "Toss decisions are disabled for Group-stage matches until the tournament points rule is explicitly defined.", "GROUP_TOSS_NOT_CONFIGURED");
    if (match.tossDecision) fail(409, "This Match already has a Toss decision.", "MATCH_ALREADY_DECIDED_BY_TOSS");
    if (match.winnerSeasonTeamRef) fail(409, "This Match already has a valid winner.", "MATCH_WINNER_ALREADY_EXISTS");
    const tieLegs = match.tieRef ? db.matches.filter(leg => leg.tieRef === match.tieRef).map(leg => leg._id === match._id ? { ...leg, status: "completed" as const } : leg) : [];
    const tieAggregate = match.tieRef ? calculateMockKnockoutTieAggregate(tieLegs) : null;
    if (match.tieRef && (match.legNumber !== 2 || !tieAggregate?.isComplete || tieAggregate.homeScore !== tieAggregate.awayScore)) {
      fail(409, "Toss can decide a two-legged knockout tie only after both legs are completed and the aggregate remains level.", "MATCH_TOSS_NOT_ELIGIBLE");
    }
    const homeScore = tieAggregate && match.legNumber === 2 ? tieAggregate.homeScore : matchScore(match, match.homeSeasonTeamRef);
    const awayScore = tieAggregate && match.legNumber === 2 ? tieAggregate.awayScore : matchScore(match, match.awaySeasonTeamRef);
    const tossEligibility = getMockMatchResolutionEligibility(match, { homeScore, awayScore }).toss;
    if (!tossEligibility.eligible) fail(409, tossEligibility.reason ?? "Toss is not available for this Match.", "MATCH_TOSS_NOT_ELIGIBLE");
    if (input.reason.trim().length < 3 || input.reason.trim().length > 200) fail(422, "Enter a Toss decision reason between 3 and 200 characters.", "MATCH_AUDIT_REASON_REQUIRED");
    if (input.winnerSeasonTeamRef !== match.homeSeasonTeamRef && input.winnerSeasonTeamRef !== match.awaySeasonTeamRef) fail(422, "Select one of the two participating teams as the Toss winner.", "INVALID_TOSS_WINNER");
    const actor = readSession()?._id;
    if (!actor) fail(401, "An authenticated administrator is required.", "UNAUTHENTICATED");
    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    const fromStatus = match.status;
    const loserId = match.stage === "semi_final" ? null : input.winnerSeasonTeamRef === match.homeSeasonTeamRef ? match.awaySeasonTeamRef : match.homeSeasonTeamRef;
    if (loserId) {
      const loser = db.seasonTeams.find(team => team._id === loserId && team.seasonRef === seasonId);
      if (!loser) fail(409, "The losing SeasonTeam does not belong to this Season.", "SEASON_TEAM_NOT_FOUND");
      if (loser.status === "registered" || loser.status === "active") {
        loser.participationHistory ??= [];
        loser.participationHistory.push({ fromStatus: loser.status, toStatus: "eliminated", reason: `Knockout result: eliminated after Match ${match.matchNumber} (${match.stage}). Decision: Toss.`, changedAt: timestamp });
        loser.status = "eliminated";
        loser.updatedAt = timestamp;
      }
    }
    match.winnerSeasonTeamRef = input.winnerSeasonTeamRef;
    match.tossDecision = { decision: "toss", winnerSeasonTeamRef: input.winnerSeasonTeamRef, reason: input.reason.trim(), decidedAt: timestamp, decidedBy: actor };
    match.status = "completed";
    match.phase = "full_time";
    match.clock = { ...match.clock, isRunning: false, clockStartedAt: null };
    match.resolution = null;
    appendMockStatusHistory(match, fromStatus, "completed", input.reason.trim(), timestamp);
    appendMockMatchAudit(match, "toss_decision", previous, input.reason.trim(), timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Match decided by Toss", populatedSeasonMatch(db, match));
  },

  async withdrawSeasonMatchTossDecision(
    seasonId: string,
    matchId: string,
    input: import("@/types/seasonMatch.types").WithdrawTossDecisionWrite,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Toss decision withdrawal");
    const match = db.matches.find(item => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    const decision = match.tossDecision;
    const lastAudit = match.auditHistory?.at(-1);
    const previousSnapshot = lastAudit?.previousValue;
    const decidedSnapshot = lastAudit?.newValue;
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) fail(422, "Enter a Toss withdrawal reason between 3 and 200 characters.", "TOSS_WITHDRAW_REASON_REQUIRED");
    if (
      match.status !== "completed"
      || match.stage === "group"
      || !decision
      || lastAudit?.action !== "toss_decision"
      || lastAudit.reason !== decision.reason
      || previousSnapshot?.status === undefined
      || !["live", "cancelled", "abandoned"].includes(previousSnapshot.status)
      || previousSnapshot.phase === undefined
      || previousSnapshot.actualStartedAt === undefined
      || !previousSnapshot.clock
      || decidedSnapshot?.status !== "completed"
      || decidedSnapshot.phase !== "full_time"
      || decidedSnapshot.winnerSeasonTeamRef !== decision.winnerSeasonTeamRef
      || match.winnerSeasonTeamRef !== decision.winnerSeasonTeamRef
      || match.phase !== "full_time"
      || match.resolution !== null
      || (match.eventAuditHistory ?? []).some(entry => new Date(entry.timestamp).getTime() > new Date(lastAudit.timestamp).getTime())
      || (match.correctionHistory ?? []).some(entry => new Date(entry.correctedAt).getTime() > new Date(lastAudit.timestamp).getTime())
    ) fail(409, "Only the latest, unchanged Toss decision can be withdrawn. The saved match history does not support a safe rollback.", "TOSS_WITHDRAW_NOT_ALLOWED");

    const participantIds = [match.homeSeasonTeamRef, match.awaySeasonTeamRef];
    const stageSequence: MockSeasonMatch["stage"][] = [...(season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"])];
    if ((season.thirdPlaceMatchEnabled ?? true) && stageSequence.includes("semi_final") && !stageSequence.includes("third_place")) {
      stageSequence.splice(stageSequence.indexOf("semi_final") + 1, 0, "third_place");
    }
    const stageIndex = stageSequence.indexOf(match.stage);
    const downstreamStages = stageIndex >= 0 ? stageSequence.slice(stageIndex + 1) : [];
    const dependent = db.matches.find(item =>
      item.seasonRef === seasonId
      && item._id !== match._id
      && downstreamStages.includes(item.stage)
      && [item.homeSeasonTeamRef, item.awaySeasonTeamRef].some(id => participantIds.includes(id)),
    );
    if (dependent) fail(409, "A later knockout fixture already depends on one of this match's teams. Resolve the dependent fixture first.", "TOSS_WITHDRAW_AFFECTS_DOWNSTREAM_FIXTURES");
    if (match.stage === "final" && db.awards.some(award =>
      award.seasonRef === seasonId
      && ["champions", "runner_up"].includes(award.awardType)
      && (award.recipients ?? []).some(recipient => participantIds.includes(recipient.seasonTeamRef)),
    )) fail(409, "Reassign Champion or Runner-up awards before withdrawing the Final Toss decision.", "TOSS_WITHDRAW_AWARD_CONFLICT");

    const loserId = mockKnockoutLoser(match, decision.winnerSeasonTeamRef);
    let restoreLoser: { team: (typeof db.seasonTeams)[number]; status: "registered" | "active"; eliminationReason: string } | null = null;
    if (loserId) {
      const eliminationReason = mockKnockoutEliminationReason(match) + " Decision: Toss.";
      const loser = db.seasonTeams.find(team => team._id === loserId && team.seasonRef === seasonId);
      const lastHistory = loser?.participationHistory?.at(-1);
      if (!loser || loser.status !== "eliminated" || lastHistory?.toStatus !== "eliminated" || lastHistory.reason !== eliminationReason || (lastHistory.fromStatus !== "registered" && lastHistory.fromStatus !== "active")) {
        fail(409, "The losing SeasonTeam's elimination history has changed. The Toss cannot be safely withdrawn.", "TOSS_WITHDRAW_ELIMINATION_CONFLICT");
      }
      restoreLoser = { team: loser, status: lastHistory.fromStatus, eliminationReason };
    }

    let restoredResolution = previousSnapshot.resolution;
    if (restoredResolution === undefined) {
      if (previousSnapshot.status === "cancelled" || previousSnapshot.status === "abandoned") {
        const interruption = match.resolutionHistory?.at(-1);
        if (!interruption || interruption.status !== previousSnapshot.status) fail(409, "The original committee resolution cannot be reconstructed from the match history.", "TOSS_WITHDRAW_HISTORY_MISSING");
        restoredResolution = { decision: "pending", reason: interruption.reason, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null };
      } else restoredResolution = null;
    }

    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    const fromStatus = match.status;
    const actor = readSession()?._id;
    if (!actor) fail(401, "An authenticated administrator is required.", "UNAUTHENTICATED");
    match.status = previousSnapshot.status;
    match.phase = previousSnapshot.phase;
    match.actualStartedAt = previousSnapshot.actualStartedAt;
    match.clock = { ...previousSnapshot.clock, periodElapsedSecondsByPeriod: { ...previousSnapshot.clock.periodElapsedSecondsByPeriod } };
    match.resolution = restoredResolution;
    match.winnerSeasonTeamRef = null;
    match.tossDecision = null;
    match.tossDecisionReopenHistory ??= [];
    match.tossDecisionReopenHistory.push({ previousDecision: { ...decision }, reason, withdrawnAt: timestamp, withdrawnBy: actor });
    if (restoreLoser) {
      restoreLoser.team.status = restoreLoser.status;
      restoreLoser.team.participationHistory ??= [];
      restoreLoser.team.participationHistory.push({
        fromStatus: "eliminated",
        toStatus: restoreLoser.status,
        reason: "Toss decision withdrawn: reversed " + restoreLoser.eliminationReason,
        changedAt: timestamp,
      });
      restoreLoser.team.updatedAt = timestamp;
    }
    appendMockStatusHistory(match, fromStatus, match.status, reason, timestamp);
    appendMockMatchAudit(match, "toss_decision_withdrawn", previous, reason, timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Toss decision withdrawn", populatedSeasonMatch(db, match));
  },

  async reopenOfficialResult(
    seasonId: string,
    matchId: string,
    input: import("@/types/seasonMatch.types").ReopenOfficialResultWrite,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Official Result withdrawal");
    const match = db.matches.find(item => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    if (match.status !== "completed" || match.resolution?.decision !== "official_result")
      fail(409, "Only an active, declared Official Result can be withdrawn.", "OFFICIAL_RESULT_REOPEN_NOT_ALLOWED");
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200)
      fail(422, "Enter a withdrawal reason between 3 and 200 characters.", "OFFICIAL_RESULT_REOPEN_REASON_REQUIRED");
    const actor = readSession()?._id;
    if (!actor) fail(401, "An authenticated administrator is required.", "UNAUTHENTICATED");
    const interruption = match.resolutionHistory?.at(-1);
    const previousAudit = match.auditHistory?.at(-1);
    const previousSnapshot = previousAudit?.previousValue;
    if (
      !interruption
      || (interruption.status !== "cancelled" && interruption.status !== "abandoned")
      || previousAudit?.action !== "status_change"
      || previousSnapshot?.status !== interruption.status
      || previousAudit.newValue.status !== "completed"
      || !previousSnapshot.clock
      || previousSnapshot.actualStartedAt === undefined
    ) fail(409, "The original interrupted match state cannot be verified. Withdrawal was blocked.", "OFFICIAL_RESULT_REOPEN_HISTORY_MISSING");

    const decidingLeg = match.tieRef && match.legNumber === 1
      ? db.matches.find(item => item.seasonRef === seasonId && item.tieRef === match.tieRef && item.legNumber === 2 && item.status === "completed")
      : undefined;
    if (match.tieRef && match.legNumber === 1 && decidingLeg) fail(409, "This first-leg Official Result cannot be withdrawn after the second leg is completed because that would leave the two-legged tie unresolved.", "OFFICIAL_RESULT_REOPEN_TIE_DEPENDENCY");
    const effectiveWinner = decidingLeg?.winnerSeasonTeamRef ?? match.winnerSeasonTeamRef ?? null;
    let restoreLoser: { team: (typeof db.seasonTeams)[number]; status: "registered" | "active"; eliminationReason: string } | null = null;
    if (match.stage !== "group" && effectiveWinner) {
      const stageSequence: MockSeasonMatch["stage"][] = [...(season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"])];
      if ((season.thirdPlaceMatchEnabled ?? true) && stageSequence.includes("semi_final") && !stageSequence.includes("third_place")) {
        stageSequence.splice(stageSequence.indexOf("semi_final") + 1, 0, "third_place");
      }
      const currentStageIndex = stageSequence.indexOf(match.stage);
      const downstreamStages = currentStageIndex >= 0 ? stageSequence.slice(currentStageIndex + 1) : [];
      const dependent = db.matches.find(item =>
        item.seasonRef === seasonId
        && item._id !== match._id
        && downstreamStages.includes(item.stage as typeof downstreamStages[number])
        && ([item.homeSeasonTeamRef, item.awaySeasonTeamRef].some(id => id === match.homeSeasonTeamRef || id === match.awaySeasonTeamRef)),
      );
      if (dependent) fail(409, "A later knockout fixture already depends on one of this match's teams. Resolve the dependent fixture first.", "OFFICIAL_RESULT_REOPEN_AFFECTS_DOWNSTREAM_FIXTURES");
      if (match.stage === "final" && db.awards.some(award =>
        award.seasonRef === seasonId
        && ["champions", "runner_up"].includes(award.awardType)
        && (award.recipients ?? []).some(recipient => recipient.seasonTeamRef === match.homeSeasonTeamRef || recipient.seasonTeamRef === match.awaySeasonTeamRef),
      )) fail(409, "Reassign Champion or Runner-up awards before reopening the Final result.", "OFFICIAL_RESULT_REOPEN_AWARD_CONFLICT");
      const loserId = mockKnockoutLoser(match, effectiveWinner);
      if (loserId) {
        const eliminationReason = mockKnockoutEliminationReason(decidingLeg ?? match);
        const loser = db.seasonTeams.find(team => team._id === loserId && team.seasonRef === seasonId);
        const lastHistory = loser?.participationHistory?.at(-1);
        if (!loser || loser.status !== "eliminated" || lastHistory?.toStatus !== "eliminated" || lastHistory.reason !== eliminationReason || (lastHistory.fromStatus !== "registered" && lastHistory.fromStatus !== "active"))
          fail(409, "The previous knockout elimination history has changed. This result cannot be safely reopened.", "OFFICIAL_RESULT_REOPEN_ELIMINATION_CONFLICT");
        restoreLoser = { team: loser, status: lastHistory.fromStatus, eliminationReason };
      }
    }

    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    const previousDecision = match.resolution;
    const fromStatus = match.status;
    match.status = interruption.status;
    match.phase = previousSnapshot.phase ?? null;
    match.actualStartedAt = previousSnapshot.actualStartedAt;
    match.clock = {
      ...previousSnapshot.clock,
      periodElapsedSecondsByPeriod: { ...previousSnapshot.clock.periodElapsedSecondsByPeriod },
    };
    match.winnerSeasonTeamRef = null;
    if (decidingLeg && effectiveWinner) {
      const tiePrevious = mockMatchAuditSnapshot(decidingLeg);
      decidingLeg.winnerSeasonTeamRef = null;
      appendMockMatchAudit(decidingLeg, "official_result_reopened", tiePrevious, reason, timestamp);
      decidingLeg.updatedAt = timestamp;
    }
    match.resolution = {
      decision: "pending",
      reason: interruption.reason,
      decidedAt: null,
      decidedBy: null,
      officialResult: null,
      scheduledAt: null,
    };
    match.officialResultReopenHistory ??= [];
    match.officialResultReopenHistory.push({
      previousDecision: {
        reason: previousDecision.reason,
        decidedAt: previousDecision.decidedAt!,
        decidedBy: previousDecision.decidedBy!,
        officialResult: { ...previousDecision.officialResult! },
      },
      reason,
      reopenedAt: timestamp,
      reopenedBy: actor,
    });
    if (restoreLoser) {
      restoreLoser.team.status = restoreLoser.status;
      restoreLoser.team.participationHistory ??= [];
      restoreLoser.team.participationHistory.push({
        fromStatus: "eliminated",
        toStatus: restoreLoser.status,
        reason: "Official Result withdrawn: reversed " + restoreLoser.eliminationReason,
        changedAt: timestamp,
      });
      restoreLoser.team.updatedAt = timestamp;
    }
    appendMockStatusHistory(match, fromStatus, interruption.status, reason, timestamp);
    appendMockMatchAudit(match, "official_result_reopened", previous, reason, timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Official Result withdrawn", populatedSeasonMatch(db, match));
  },

  async reopenVoidedMatch(
    seasonId: string,
    matchId: string,
    input: import("@/types/seasonMatch.types").ReopenVoidedMatchWrite,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Voided Match reopening");
    const match = db.matches.find(item => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    if (match.stage !== "group" || (match.status !== "cancelled" && match.status !== "abandoned") || match.resolution?.decision !== "void") {
      fail(409, "Only a group-stage Cancelled or Abandoned fixture with a recorded Void decision can be reopened.", "VOID_REOPEN_NOT_ALLOWED");
    }
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) fail(422, "Enter a reopening reason between 3 and 200 characters.", "VOID_REOPEN_REASON_REQUIRED");
    const actor = readSession()?._id;
    if (!actor) fail(401, "An authenticated administrator is required.", "UNAUTHENTICATED");

    const decision = match.resolution;
    const interruption = match.resolutionHistory?.at(-1);
    const lastAudit = match.auditHistory?.at(-1);
    const previousSnapshot = lastAudit?.previousValue;
    const nextSnapshot = lastAudit?.newValue;
    const sameClock = (left: typeof previousSnapshot, right: typeof nextSnapshot): boolean => Boolean(
      left?.clock && right?.clock
      && left.clock.isRunning === right.clock.isRunning
      && left.clock.clockStartedAt === right.clock.clockStartedAt
      && left.clock.periodElapsedSecondsByPeriod.firstHalf === right.clock.periodElapsedSecondsByPeriod.firstHalf
      && left.clock.periodElapsedSecondsByPeriod.secondHalf === right.clock.periodElapsedSecondsByPeriod.secondHalf
      && left.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf === right.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf
      && left.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf === right.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf,
    );
    if (
      !decision.decidedAt || !decision.decidedBy || decision.officialResult || match.winnerSeasonTeamRef || match.tossDecision
      || !interruption || interruption.status !== match.status
      || lastAudit?.action !== "status_change" || lastAudit.reason !== decision.reason
      || previousSnapshot?.status !== match.status || nextSnapshot?.status !== match.status
      || previousSnapshot.phase !== nextSnapshot.phase
      || previousSnapshot.actualStartedAt !== nextSnapshot.actualStartedAt
      || !sameClock(previousSnapshot, nextSnapshot)
      || !previousSnapshot.clock || previousSnapshot.actualStartedAt === undefined
      || match.phase !== nextSnapshot.phase || match.actualStartedAt !== nextSnapshot.actualStartedAt
      || !sameClock(mockMatchAuditSnapshot(match), nextSnapshot)
      || match.eventAuditHistory?.some(entry => new Date(entry.timestamp).getTime() > new Date(lastAudit.timestamp).getTime())
      || match.correctionHistory?.some(entry => new Date(entry.correctedAt).getTime() > new Date(lastAudit.timestamp).getTime())
    ) {
      fail(409, "The original interrupted match state cannot be verified from the Void audit history. Reopening was blocked.", "VOID_REOPEN_HISTORY_MISSING");
    }

    const participantIds = [match.homeSeasonTeamRef, match.awaySeasonTeamRef];
    const participantTeams = db.seasonTeams.filter(team => team.seasonRef === seasonId && participantIds.includes(team._id));
    if (participantTeams.length !== 2 || participantTeams.some(team => team.status !== "active" && team.status !== "registered")) {
      fail(409, "A participating SeasonTeam has been eliminated, withdrawn or otherwise changed. Reopening will not restore or overwrite team participation state.", "VOID_REOPEN_PARTICIPATION_CONFLICT");
    }
    const dependent = db.matches.find(item => item.seasonRef === seasonId && item._id !== match._id && item.stage !== "group"
      && (participantIds.includes(item.homeSeasonTeamRef) || participantIds.includes(item.awaySeasonTeamRef)));
    if (dependent) fail(409, "A knockout fixture already uses one of this group fixture's teams. Use the group-stage rollback workflow and remove dependent knockout fixtures before reopening.", "VOID_REOPEN_AFFECTS_DOWNSTREAM_FIXTURES");
    const awards = db.awards.some(award => award.seasonRef === seasonId
      && ["champions", "runner_up"].includes(award.awardType)
      && (award.recipients ?? []).some(recipient => participantIds.includes(recipient.seasonTeamRef)));
    if (awards) fail(409, "Champion or Runner-up awards are assigned to a participating team. Reassign those awards before reopening.", "VOID_REOPEN_AWARD_CONFLICT");

    const previous = mockMatchAuditSnapshot(match);
    const timestamp = now();
    match.status = interruption.status;
    match.phase = previousSnapshot.phase ?? null;
    match.actualStartedAt = previousSnapshot.actualStartedAt ?? null;
    match.clock = {
      ...previousSnapshot.clock,
      periodElapsedSecondsByPeriod: { ...previousSnapshot.clock.periodElapsedSecondsByPeriod },
    };
    match.penaltyShootout = previousSnapshot.penaltyShootout ? {
      ...previousSnapshot.penaltyShootout,
      kicks: previousSnapshot.penaltyShootout.kicks.map(kick => ({ ...kick })),
    } : null;
    match.winnerSeasonTeamRef = null;
    match.resolution = { decision: "pending", reason: interruption.reason, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null };
    match.voidReopenHistory ??= [];
    match.voidReopenHistory.push({
      previousDecision: { reason: decision.reason, decidedAt: decision.decidedAt, decidedBy: decision.decidedBy },
      reason,
      reopenedAt: timestamp,
      reopenedBy: actor,
    });
    appendMockMatchAudit(match, "void_reopened", previous, reason, timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Voided Match reopened", populatedSeasonMatch(db, match));
  },

  async resolveSeasonMatch(
    seasonId: string,
    matchId: string,
    input: import("@/types/seasonMatch.types").ResolveSeasonMatchWrite,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match resolution");
    const match = db.matches.find(item => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    if (match.status !== "cancelled" && match.status !== "abandoned")
      fail(409, "Only Cancelled or Abandoned matches require a committee resolution.", "MATCH_RESOLUTION_NOT_REQUIRED");
    if (match.resolution && match.resolution.decision !== "pending")
      fail(409, "This interrupted match already has a committee decision.", "MATCH_ALREADY_RESOLVED");
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200)
      fail(422, "Enter a committee decision reason between 3 and 200 characters.", "MATCH_AUDIT_REASON_REQUIRED");
    const actor = readSession()?._id;
    if (!actor) fail(401, "An authenticated administrator is required.", "UNAUTHENTICATED");
    const timestamp = now();
    const previous = mockMatchAuditSnapshot(match);
    const base = {
      decision: input.decision,
      reason,
      decidedAt: timestamp,
      decidedBy: actor,
      officialResult: null,
      scheduledAt: null,
    } as const;

    const actionEligibility = getMockMatchResolutionEligibility(match, {
      homeScore: matchScore(match, match.homeSeasonTeamRef),
      awayScore: matchScore(match, match.awaySeasonTeamRef),
    }).actions.find((item) => item.decision === input.decision);
    if (!actionEligibility?.eligible) {
      fail(409, actionEligibility?.reason ?? "This resolution action is not available for the current Match state.", actionEligibility?.errorCode ?? "MATCH_RESOLUTION_ACTION_NOT_ALLOWED");
    }
    if (input.decision === "official_result") {
      const homeAdjustment = input.homeAdjustment ?? 0;
      const awayAdjustment = input.awayAdjustment ?? 0;
      if (!Number.isSafeInteger(homeAdjustment) || homeAdjustment < 0 || !Number.isSafeInteger(awayAdjustment) || awayAdjustment < 0)
        fail(422, "Official Result score values must be non-negative whole numbers.", "OFFICIAL_SCORE_ADJUSTMENT_INVALID");
      const originalHomeScore = match.goals.filter(goal => goal.scoringSeasonTeamRef === match.homeSeasonTeamRef).length;
      const originalAwayScore = match.goals.filter(goal => goal.scoringSeasonTeamRef === match.awaySeasonTeamRef).length;
      const homeScore = originalHomeScore + homeAdjustment;
      const awayScore = originalAwayScore + awayAdjustment;
      if (!Number.isSafeInteger(homeScore) || !Number.isSafeInteger(awayScore))
        fail(422, "The final official score exceeds the supported whole-number range.", "OFFICIAL_SCORE_ADJUSTMENT_INVALID");
      const officialResult = { originalHomeScore, originalAwayScore, homeAdjustment, awayAdjustment, homeScore, awayScore };
      let winner: string | null;
      if (match.stage === "group") winner = homeScore === awayScore ? null : homeScore > awayScore ? match.homeSeasonTeamRef : match.awaySeasonTeamRef;
      else if (match.tieRef && match.legNumber === 1) winner = null;
      else if (match.tieRef) {
        const legs = db.matches.filter(leg => leg.tieRef === match.tieRef).map(leg => leg._id === match._id
          ? { ...leg, status: "completed" as const, resolution: {
              ...(leg.resolution ?? { decision: "pending" as const, reason: "", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null }),
              decision: "official_result" as const,
              officialResult,
            } }
          : leg);
        const aggregate = calculateMockKnockoutTieAggregate(legs);
        winner = aggregate?.winnerSeasonTeamRef ?? null;
        if (!winner) fail(422, "The Official Result leaves the two-legged aggregate level. A valid deciding procedure is required before the tie can be completed.", "KNOCKOUT_OFFICIAL_RESULT_REQUIRES_WINNER");
      } else {
        if (homeScore === awayScore) fail(422, "A knockout official result must have a winner; adjust the score or use the configured deciding workflow.", "KNOCKOUT_OFFICIAL_RESULT_REQUIRES_WINNER");
        winner = homeScore > awayScore ? match.homeSeasonTeamRef : match.awaySeasonTeamRef;
      }
      const loserId = match.stage === "group" || match.stage === "semi_final" || !winner || (match.tieRef && match.legNumber === 1) ? null : winner === match.homeSeasonTeamRef ? match.awaySeasonTeamRef : match.homeSeasonTeamRef;
      const fromStatus = match.status;
      match.status = "completed";
      match.phase = "full_time";
      match.clock = { ...match.clock, isRunning: false, clockStartedAt: null };
      match.resolution = { ...base, officialResult };
      match.winnerSeasonTeamRef = winner;
      appendMockStatusHistory(match, fromStatus, "completed", reason, timestamp);
      if (loserId) {
        const loser = db.seasonTeams.find(team => team._id === loserId && team.seasonRef === seasonId);
        if (!loser) fail(409, "The losing SeasonTeam does not belong to this Season.", "SEASON_TEAM_NOT_FOUND");
        if (loser.status === "registered" || loser.status === "active") {
          loser.participationHistory ??= [];
          loser.participationHistory.push({ fromStatus: loser.status, toStatus: "eliminated", reason: `Knockout result: eliminated after Match ${match.matchNumber} (${match.stage}).`, changedAt: timestamp });
          loser.status = "eliminated";
          loser.updatedAt = timestamp;
        }
      }
    } else if (input.decision === "void") {
      if (match.stage !== "group") fail(409, "Void resolution is only allowed for group-stage matches.", "MATCH_VOID_NOT_ALLOWED");
      match.resolution = base;
      match.winnerSeasonTeamRef = null;
    } else if (input.decision === "reschedule" || input.decision === "resume" || input.decision === "replay") {
      if (input.decision === "reschedule" && (match.status !== "cancelled" || match.actualStartedAt))
        fail(409, "Only a Cancelled match that never kicked off can be rescheduled.", "MATCH_RESCHEDULE_NOT_ALLOWED");
      if (input.decision !== "reschedule" && (match.status !== "abandoned" || !match.actualStartedAt))
        fail(409, "Resume and Replay decisions require an Abandoned match that has kicked off.", input.decision === "resume" ? "MATCH_RESUME_NOT_ALLOWED" : "MATCH_REPLAY_NOT_ALLOWED");
      const kickoffAt = input.kickoffAt ? new Date(input.kickoffAt) : null;
      if (input.decision === "reschedule" && !kickoffAt)
        fail(422, "A new scheduled kickoff date and time are required when rescheduling.", "RESCHEDULE_KICKOFF_REQUIRED");
      if (kickoffAt) mockValidateResolutionKickoff(season, kickoffAt);
      const venue = mockResolutionVenue(db, match, input.venueRef);
      if (input.decision === "resume") {
        if (kickoffAt) match.kickoffAt = kickoffAt.toISOString();
        match.venueRef = venue._id;
        match.venue = venue.name;
        match.resolution = { ...base, scheduledAt: kickoffAt?.toISOString() ?? null };
      } else if (input.decision === "reschedule") {
        const fromStatus = match.status;
        const previousKickoff = match.kickoffAt;
        match.status = "scheduled";
        match.kickoffAt = kickoffAt!.toISOString();
        match.venueRef = venue._id;
        match.venue = venue.name;
        match.resolution = { ...base, scheduledAt: kickoffAt!.toISOString() };
        match.statusHistory ??= [];
        const actor = readSession()?._id;
        if (!actor) fail(401, "An authenticated administrator is required to change Match status.", "UNAUTHENTICATED");
        match.statusHistory.push({ fromStatus, toStatus: "scheduled", reason, changedBy: actor, changedAt: timestamp, fromKickoffAt: previousKickoff, toKickoffAt: match.kickoffAt });
      } else {
        const score = mockNormalScore(match);
        match.replayHistory ??= [];
        match.replayHistory.push({
          reason,
          archivedAt: timestamp,
          actualStartedAt: match.actualStartedAt,
          phase: match.phase,
          clock: {
            ...match.clock,
            periodElapsedSecondsByPeriod: { ...match.clock.periodElapsedSecondsByPeriod },
          },
          goals: match.goals.map(goal => ({ ...goal })),
          cards: (match.cards ?? []).map(card => ({ ...card })),
          onFieldPenaltyEvents: (match.onFieldPenaltyEvents ?? []).map(event => ({ ...event })),
          penaltyShootout: match.penaltyShootout
            ? { ...match.penaltyShootout, kicks: match.penaltyShootout.kicks.map(kick => ({ ...kick })) }
            : null,
          homeScore: score.home,
          awayScore: score.away,
        });
        const fromStatus = match.status;
        match.status = "scheduled";
        if (kickoffAt) match.kickoffAt = kickoffAt.toISOString();
        match.venueRef = venue._id;
        match.venue = venue.name;
        match.actualStartedAt = null;
        match.phase = null;
        match.clock = { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } };
        match.goals = [];
        match.cards = [];
        match.onFieldPenaltyEvents = [];
        match.penaltyShootout = null;
        match.winnerSeasonTeamRef = null;
        match.resolution = { ...base, scheduledAt: kickoffAt?.toISOString() ?? null };
        appendMockStatusHistory(match, fromStatus, "scheduled", reason, timestamp, match.kickoffAt);
      }
    }
    appendMockMatchAudit(match, "status_change", previous, reason, timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Match resolution saved", populatedSeasonMatch(db, match));
  },

  async resumeResolvedSeasonMatch(seasonId: string, matchId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match continuation");
    const match = db.matches.find(item => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    if (match.status !== "abandoned" || match.resolution?.decision !== "resume")
      fail(409, "Only an Abandoned Match with an approved continuation can be resumed.", "MATCH_CONTINUATION_NOT_APPROVED");
    const scheduledAt = match.resolution.scheduledAt ? new Date(match.resolution.scheduledAt) : null;
    if (scheduledAt && scheduledAt.getTime() > Date.now())
      fail(409, "The approved continuation kickoff time has not arrived yet.", "MATCH_CONTINUATION_NOT_DUE");
    const timedPeriod = match.phase ? mockTimedPeriodForPhase(match.phase) : null;
    const breakPhase = match.phase === "half_time" || match.phase === "extra_time_half_time";
    const shootoutPhase = match.phase === "penalty_shootout";
    if (!match.actualStartedAt || (!timedPeriod && !breakPhase && !shootoutPhase))
      fail(409, "The saved match phase cannot be continued. Correct the phase before resuming.", "MATCH_CONTINUATION_STATE_INVALID");
    if (match.clock.isRunning || match.clock.clockStartedAt)
      fail(409, "The abandoned Match clock must be stopped before continuation.", "MATCH_CLOCK_INVALID");
    assertNoOtherLiveMatch(db, seasonId, match.homeSeasonTeamRef, match.awaySeasonTeamRef, matchId);
    assertNoOtherLiveVenue(db, seasonId, match.venueRef, matchId);
    const previous = mockMatchAuditSnapshot(match);
    const fromStatus = match.status;
    if (timedPeriod) match.clock = startMockMatchClock(match, match.phase!, fail, new Date());
    else match.clock = { ...match.clock, isRunning: false, clockStartedAt: null };
    match.status = "live";
    appendMockStatusHistory(match, fromStatus, "live", "Started the committee-approved continuation from the saved match time.", now());
    appendMockMatchAudit(match, "status_change", previous, "Started the committee-approved continuation from the saved match time.");
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Match continuation started", populatedSeasonMatch(db, match));
  },

  async updateSeasonTieBreakingRules(
    seasonId: string,
    matchId: string,
    input: { tieBreakingRules: MatchTieBreakingRules; reason?: string },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match tie-breaking rules");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    if (match.status === "completed" || match.phase === "full_time")
      fail(
        409,
        "Completed Match tie-breaking rules are read-only.",
        "MATCH_TIE_BREAKING_RULES_LOCKED",
      );
    const requested = input.tieBreakingRules;
    if (
      match.stage === "group" &&
      (requested.extraTime.isAllowed || requested.penaltyShootout.isAllowed)
    )
      fail(
        422,
        "Group-stage fixtures must always have Extra Time and Penalty Shootout disabled.",
        "GROUP_TIE_BREAKING_RULES",
      );
    if (!validExtraTimeDuration(requested.extraTime.durationMinutes))
      fail(
        422,
        "Extra Time duration must be a positive even whole number of minutes.",
        "INVALID_EXTRA_TIME_DURATION",
      );
    const previous = mockMatchAuditSnapshot(match);
    const extraTimeStarted =
      [
        "extra_time_first_half",
        "extra_time_half_time",
        "extra_time_second_half",
        "extra_time_completed",
        "penalty_shootout",
        "penalty_shootout_completed",
        "full_time",
      ].includes(match.phase ?? "") ||
      match.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf > 0 ||
      match.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf > 0 ||
      (match.auditHistory ?? []).some(
        (entry) =>
          ["phase_transition", "phase_correction"].includes(entry.action) &&
          [
            "extra_time_first_half",
            "extra_time_half_time",
            "extra_time_second_half",
            "extra_time_completed",
          ].includes(String(entry.newValue.phase ?? "")),
      );
    const shootoutStarted =
      ["penalty_shootout", "penalty_shootout_completed", "full_time"].includes(
        match.phase ?? "",
      ) ||
      Boolean(match.penaltyShootout) ||
      (match.auditHistory ?? []).some(
        (entry) =>
          ["phase_transition", "phase_correction"].includes(entry.action) &&
          ["penalty_shootout", "penalty_shootout_completed"].includes(
            String(entry.newValue.phase ?? ""),
          ),
      );
    if (
      extraTimeStarted &&
      (requested.extraTime.isAllowed !==
        match.tieBreakingRules.extraTime.isAllowed ||
        requested.extraTime.durationMinutes !==
          match.tieBreakingRules.extraTime.durationMinutes)
    ) {
      fail(
        409,
        "Extra Time rules are locked once Extra Time starts.",
        "EXTRA_TIME_RULES_LOCKED",
      );
    }
    if (shootoutStarted)
      fail(
        409,
        "All tie-breaking rules are locked once a Penalty Shootout starts.",
        "MATCH_TIE_BREAKING_RULES_LOCKED",
      );
    const reason = input.reason?.trim() ?? "";
    if (match.actualStartedAt && reason.length < 3)
      fail(
        422,
        "A reason is required when tie-breaking rules are changed after kick-off.",
        "MATCH_AUDIT_REASON_REQUIRED",
      );
    if (reason.length > 200)
      fail(
        422,
        "The tie-breaking-rules reason must be 200 characters or fewer.",
        "MATCH_AUDIT_REASON_REQUIRED",
      );
    match.tieBreakingRules = {
      extraTime: { ...requested.extraTime },
      penaltyShootout: { ...requested.penaltyShootout },
    };
    const timestamp = now();
    appendMockMatchAudit(
      match,
      "tie_breaking_rules_change",
      previous,
      reason || null,
      timestamp,
    );
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Match tie rules updated", populatedSeasonMatch(db, match));
  },

  async addSeasonMatchShootoutKick(
    seasonId: string,
    matchId: string,
    input: SeasonShootoutKickWrite,
  ) {
    requireAdmin();
    const actor = mockEventActor();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Penalty Shootout");
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    assertMockShootoutKickManagementAllowed(match);
    const reason = mockAuditReason(input.reason);
    const currentKicks = orderedMockShootoutKicks(match);
    const sequence = currentKicks.length ? currentKicks[currentKicks.length - 1]!.sequence + 1 : 1;
    const kick = buildMockShootoutKick(db, match, input, sequence);
    const nextKicks = [...currentKicks, kick];
    assertMockAlternatingShootoutKickTeams(nextKicks);
    const shootout = createMockPendingShootout(match, nextKicks);
    assertMockShootoutScore(match, shootout, fail);
    match.penaltyShootout = shootout;
    appendMockEventAudit(match, "shootout_kick", "created", kick._id, null, mockShootoutKickAuditValue(kick), reason, actor);
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Penalty kick recorded", populatedSeasonMatch(db, match));
  },

  async updateSeasonMatchShootoutKick(
    seasonId: string,
    matchId: string,
    kickId: string,
    input: SeasonShootoutKickUpdateWrite,
  ) {
    requireAdmin();
    const actor = mockEventActor();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Penalty Shootout");
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    assertMockShootoutKickManagementAllowed(match);
    assertMockShootoutKickId(kickId);
    const currentKicks = orderedMockShootoutKicks(match);
    const previousIndex = currentKicks.findIndex((kick) => kick._id === kickId);
    const existing = currentKicks[previousIndex];
    if (!existing) return fail(404, "Penalty kick not found in this Match.", "SHOOTOUT_KICK_NOT_FOUND");
    const reason = mockAuditReason(input.reason, true);
    const targetPosition = input.sequence ?? previousIndex + 1;
    if (!Number.isSafeInteger(targetPosition) || targetPosition < 1 || targetPosition > currentKicks.length) {
      return fail(422, `Kick number must be between 1 and ${currentKicks.length}.`, "SHOOTOUT_SEQUENCE_INVALID");
    }
    const isReordered = targetPosition !== previousIndex + 1;
    const selectedTeamId = input.seasonTeamRef ?? existing.seasonTeamRef;
    const isTeamChanged = selectedTeamId !== existing.seasonTeamRef;
    const requiresNormalization = isReordered || isTeamChanged;
    const updated = buildMockShootoutKick(db, match, {
      seasonTeamRef: selectedTeamId,
      playerRef: input.playerRef ?? existing.playerRef,
      result: input.result ?? existing.result,
    }, requiresNormalization ? targetPosition : existing.sequence);
    updated._id = existing._id;
    updated.createdAt = existing.createdAt;
    const remainingKicks = currentKicks.filter((kick) => kick._id !== kickId);
    const nextKicks = requiresNormalization
      ? reorderMockShootoutKicks(match, [...remainingKicks, updated], kickId, targetPosition)
      : [...remainingKicks.slice(0, previousIndex), updated, ...remainingKicks.slice(previousIndex)];
    assertMockAlternatingShootoutKickTeams(nextKicks);
    const shootout = createMockPendingShootout(match, nextKicks);
    assertMockShootoutScore(match, shootout, fail);
    match.penaltyShootout = shootout;
    const auditTimestamp = now();
    for (const kick of nextKicks) {
      const previousKick = currentKicks.find((item) => item._id === kick._id);
      if (!previousKick) continue;
      const isEditedKick = kick._id === existing._id;
      if (!isEditedKick && previousKick.sequence === kick.sequence) continue;
      appendMockEventAudit(
        match,
        "shootout_kick",
        "updated",
        kick._id,
        mockShootoutKickAuditValue(previousKick),
        mockShootoutKickAuditValue(kick),
        reason,
        actor,
        auditTimestamp,
      );
    }
    match.updatedAt = auditTimestamp;
    commitSeasonDb(db);
    return ok("Penalty kick updated", populatedSeasonMatch(db, match));
  },

  async deleteSeasonMatchShootoutKick(
    seasonId: string,
    matchId: string,
    kickId: string,
    reasonInput: string,
  ) {
    requireAdmin();
    const actor = mockEventActor();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Penalty Shootout");
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    assertMockShootoutKickManagementAllowed(match);
    assertMockShootoutKickId(kickId);
    const currentKicks = orderedMockShootoutKicks(match);
    const existing = currentKicks.find((kick) => kick._id === kickId);
    if (!existing) return fail(404, "Penalty kick not found in this Match.", "SHOOTOUT_KICK_NOT_FOUND");
    const reason = mockAuditReason(reasonInput, true);
    const remainingKicks = currentKicks.filter((kick) => kick._id !== kickId);
    const nextKicks = normalizeMockShootoutKicksAfterDeletion(match, remainingKicks);
    const shootout = createMockPendingShootout(match, nextKicks);
    assertMockShootoutScore(match, shootout, fail);
    match.penaltyShootout = shootout;
    const auditTimestamp = now();
    for (const kick of nextKicks) {
      const previousKick = currentKicks.find((item) => item._id === kick._id);
      if (!previousKick || previousKick.sequence === kick.sequence) continue;
      appendMockEventAudit(
        match,
        "shootout_kick",
        "updated",
        kick._id,
        mockShootoutKickAuditValue(previousKick),
        mockShootoutKickAuditValue(kick),
        reason,
        actor,
        auditTimestamp,
      );
    }
    appendMockEventAudit(
      match,
      "shootout_kick",
      "deleted",
      existing._id,
      mockShootoutKickAuditValue(existing),
      null,
      reason,
      actor,
      auditTimestamp,
    );
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Penalty kick deleted", populatedSeasonMatch(db, match));
  },

  async reopenSeasonMatchShootout(seasonId: string, matchId: string, reasonInput: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Penalty Shootout");
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    assertMockGroupStageOpen(db, match);
    const isCompletedMatch = match.status === "completed" && match.phase === "full_time";
    const isLiveCompletedShootout = match.status === "live"
      && (match.phase === "penalty_shootout_completed" || match.phase === "penalty_shootout");
    if ((!isCompletedMatch && !isLiveCompletedShootout) || match.stage === "group"
      || !match.tieBreakingRules.penaltyShootout.isAllowed || match.penaltyShootout?.status !== "completed"
      || match.resolution || match.tossDecision) {
      return fail(409, "Only a completed knockout shootout or a Live match with a completed shootout can be reopened.", "SHOOTOUT_REOPEN_NOT_ALLOWED");
    }
    const reason = mockAuditReason(reasonInput, true);
    const previous = mockMatchAuditSnapshot(match);
    const kicks = orderedMockShootoutKicks(match);
    const pending = createMockPendingShootout(match, kicks);
    assertMockShootoutScore(match, pending, fail);
    const loserId = isCompletedMatch ? mockKnockoutLoser(match, match.winnerSeasonTeamRef) : null;
    let restoreLoser: { team: MockSeasonTeam; status: "registered" | "active"; eliminationReason: string } | null = null;
    const participants = [match.homeSeasonTeamRef, match.awaySeasonTeamRef];
    const configuredStages = [...(season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"])];
    if (season.thirdPlaceMatchEnabled && configuredStages.includes("semi_final") && !configuredStages.includes("third_place" as never)) {
      configuredStages.splice(configuredStages.indexOf("semi_final") + 1, 0, "third_place" as never);
    }
    const stageIndex = configuredStages.indexOf(match.stage as typeof configuredStages[number]);
    const downstreamStages = stageIndex >= 0 ? configuredStages.slice(stageIndex + 1) : [];
    const hasDependentFixture = db.matches.some((fixture) =>
      fixture._id !== match._id && downstreamStages.includes(fixture.stage as typeof downstreamStages[number])
      && participants.some((teamId) => fixture.homeSeasonTeamRef === teamId || fixture.awaySeasonTeamRef === teamId),
    );
    if (hasDependentFixture) fail(409, "A later configured knockout fixture already references one of this match's teams. Resolve the dependent fixture before reopening.", "SHOOTOUT_REOPEN_PROGRESSION_CONFLICT");
    const participantTeams = db.seasonTeams.filter((team) => team.seasonRef === seasonId && participants.includes(team._id));
    if (participantTeams.length !== 2) fail(409, "Both participating SeasonTeams must still belong to this Season.", "SHOOTOUT_REOPEN_PROGRESSION_CONFLICT");
    if (isCompletedMatch && match.stage === "final" && db.awards.some((award) =>
      ["champions", "runner_up"].includes(award.awardType)
      && award.recipients.some((recipient) => participants.includes(recipient.seasonTeamRef)),
    )) fail(409, "The completed Final cannot be reopened while Champion or Runner-up awards are assigned to either finalist. Reassign those awards first.", "SHOOTOUT_REOPEN_AWARD_CONFLICT");
    const eliminationReason = mockKnockoutEliminationReason(match);
    for (const team of participantTeams) {
      if (team._id === loserId) {
        const last = team.participationHistory?.at(-1);
        if (team.status === "eliminated" && last?.toStatus === "eliminated" && last.reason === eliminationReason
          && (last.fromStatus === "registered" || last.fromStatus === "active")) {
          restoreLoser = { team, status: last.fromStatus, eliminationReason };
        } else if (team.status !== "registered" && team.status !== "active") {
          fail(409, "The previously eliminated team has since changed participation state. The completed shootout cannot be safely reopened.", "SHOOTOUT_REOPEN_PROGRESSION_CONFLICT");
        }
      } else if (team.status !== "registered" && team.status !== "active") {
        fail(409, "The other participating team has since changed participation state. The completed shootout cannot be safely reopened.", "SHOOTOUT_REOPEN_PROGRESSION_CONFLICT");
      }
    }
    assertNoOtherLiveMatch(db, seasonId, match.homeSeasonTeamRef, match.awaySeasonTeamRef, matchId);
    if (match.venueRef) assertNoOtherLiveVenue(db, seasonId, match.venueRef, matchId);
    const timestamp = now();
    if (restoreLoser) {
      restoreLoser.team.participationHistory ??= [];
      restoreLoser.team.participationHistory.push({
        fromStatus: "eliminated",
        toStatus: restoreLoser.status,
        reason: "Penalty Shootout Reopened: " + reason,
        changedAt: timestamp,
      });
      restoreLoser.team.status = restoreLoser.status;
    }
    match.status = "live";
    match.phase = "penalty_shootout";
    match.penaltyShootout = pending;
    match.winnerSeasonTeamRef = null;
    match.clock = { ...match.clock, isRunning: false, clockStartedAt: null };
    appendMockMatchAudit(match, "shootout_reopened", previous, reason, timestamp);
    if (isCompletedMatch) appendMockStatusHistory(match, "completed", "live", reason, timestamp);
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Penalty Shootout Reopened", populatedSeasonMatch(db, match));
  },

  async updateSeasonMatchStatus(
    seasonId: string,
    matchId: string,
    input: {
      status: MockSeasonMatch["status"];
      statusReason?: string;
      resolutionReason?: string;
    },
  ) {
    requireAdmin();
    fail(
      422,
      `Use the dedicated Match start, phase, completion or status action for Match ${matchId} in Season ${seasonId}. Generic status update to ${input.status} is not permitted.`,
      "MATCH_OPERATION_REQUIRES_DEDICATED_ENDPOINT",
    );
  },
  async rescheduleSeasonMatch(
    seasonId: string,
    matchId: string,
    input: { kickoffAt: string; reason?: string },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (season.auctionLifecycleStatus !== "completed")
      fail(
        409,
        "Complete the auction and validate every team roster before creating or changing fixtures.",
        "AUCTION_NOT_COMPLETED",
      );
    assertActiveSeasonForMatchOperations(season, "Match rescheduling");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    assertMockGroupStageOpen(db, match);
    if (match.status !== "postponed")
      fail(
        409,
        "Only Postponed matches can be rescheduled",
        "MATCH_NOT_POSTPONED",
      );
    if (match.actualStartedAt)
      fail(
        409,
        "A Match that has already kicked off cannot be rescheduled as a new fixture. Resume the same Match or abandon it.",
        "MATCH_RESUME_OR_ABANDON_REQUIRED",
      );
    assertMockStatusTransition(match.status, "scheduled", fail);

    const kickoff = new Date(input.kickoffAt);
    if (Number.isNaN(kickoff.getTime()))
      fail(
        422,
        "A valid new match date and kick-off time are required",
        "RESCHEDULE_KICKOFF_REQUIRED",
        { kickoffAt: "Enter a valid date and kick-off time" },
      );

    if (kickoff.getTime() === new Date(match.kickoffAt).getTime())
      fail(
        422,
        "Choose a new date or kick-off time different from the postponed fixture",
        "RESCHEDULE_KICKOFF_UNCHANGED",
        { kickoffAt: "Choose a different date or time" },
      );
    assertMockKickoffWithinSeason(season, kickoff);

    const reason = input.reason?.trim() || null;
    if (reason !== null && (reason.length < 3 || reason.length > 200)) {
      fail(
        422,
        "Enter a rescheduling reason between 3 and 200 characters",
        "INVALID_RESCHEDULE_REASON",
        { reason: "Reason must contain 3 to 200 characters" },
      );
    }
    const sessionId = readSession()?._id;
    if (!sessionId)
      fail(
        401,
        "An authenticated user is required to reschedule a match",
        "UNAUTHENTICATED",
      );

    const changedAt = now();
    const previousKickoff = match.kickoffAt;
    match.statusHistory ??= [];
    match.statusHistory.push({
      fromStatus: "postponed",
      toStatus: "scheduled",
      reason,
      changedBy: sessionId!,
      changedAt,
      fromKickoffAt: previousKickoff,
      toKickoffAt: kickoff.toISOString(),
    });
    match.status = "scheduled";
    match.kickoffAt = kickoff.toISOString();
    match.updatedAt = changedAt;
    commitSeasonDb(db);
    return ok("Match rescheduled", populatedSeasonMatch(db, match));
  },
  async reopenCompletedSeasonMatch(
    seasonId: string,
    matchId: string,
    input: import("@/types/seasonMatch.types").ReopenCompletedMatchWrite,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Completed match reopening");
    const match = db.matches.find(item => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found", "MATCH_NOT_FOUND");
    if (match.status !== "completed" || match.phase !== "full_time") {
      fail(409, "Only a normally completed Match can be reopened through this operation.", "COMPLETED_MATCH_REOPEN_NOT_ALLOWED");
    }
    if (match.tossDecision) {
      fail(409, "This match was decided by Toss. Use Withdraw Toss Decision in Status & Clock before reopening the completed match.", "COMPLETED_MATCH_TOSS_PROTECTED");
    }
    if (match.resolution?.decision === "official_result") {
      fail(409, "This match has an Official Match Decision. Use the dedicated Official Result withdrawal workflow before making ordinary match corrections.", "COMPLETED_MATCH_OFFICIAL_RESULT_PROTECTED");
    }
    if (match.resolution) {
      fail(409, "This match has a committee resolution. Use its dedicated resolution workflow; generic completed-match reopening cannot bypass it.", "COMPLETED_MATCH_RESOLUTION_PROTECTED");
    }
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) {
      fail(422, "Enter a completed-match reopening reason between 3 and 200 characters.", "COMPLETED_MATCH_REOPEN_REASON_REQUIRED");
    }
    assertMockGroupStageOpen(db, match);

    const completionAudit = (match.auditHistory ?? []).filter(entry =>
      entry.action === "status_change"
      && entry.previousValue.status === "live"
      && entry.newValue.status === "completed"
      && entry.newValue.phase === "full_time",
    ).at(-1);
    const previous = completionAudit?.previousValue;
    const completed = completionAudit?.newValue;
    const sameShootout = (left: typeof match.penaltyShootout, right: typeof match.penaltyShootout): boolean => {
      if (!left || !right) return !left && !right;
      if (left.status !== right.status || left.homeTeamScore !== right.homeTeamScore || left.awayTeamScore !== right.awayTeamScore || left.kicks.length !== right.kicks.length) return false;
      const leftKicks = [...left.kicks].sort((a, b) => a.sequence - b.sequence);
      const rightKicks = [...right.kicks].sort((a, b) => a.sequence - b.sequence);
      return leftKicks.every((kick, index) => {
        const other = rightKicks[index];
        // updatedAt is persistence metadata; eventAuditHistory is authoritative for
        // actual kick edits after the completed-match snapshot.
        return Boolean(other && kick._id === other._id && kick.sequence === other.sequence
          && kick.seasonTeamRef === other.seasonTeamRef && kick.playerRef === other.playerRef
          && kick.result === other.result && kick.createdAt === other.createdAt);
      });
    };
    const latestAudit = match.auditHistory?.at(-1);
    const completedScore = completed?.score;
    const actualHomeScore = match.goals.filter(goal => goal.scoringSeasonTeamRef === match.homeSeasonTeamRef).length;
    const actualAwayScore = match.goals.filter(goal => goal.scoringSeasonTeamRef === match.awaySeasonTeamRef).length;
    const sameClock = (left: typeof previous, right: typeof completed): boolean => Boolean(
      left?.clock && right?.clock
      && left.clock.isRunning === right.clock.isRunning
      && left.clock.clockStartedAt === right.clock.clockStartedAt
      && left.clock.periodElapsedSecondsByPeriod.firstHalf === right.clock.periodElapsedSecondsByPeriod.firstHalf
      && left.clock.periodElapsedSecondsByPeriod.secondHalf === right.clock.periodElapsedSecondsByPeriod.secondHalf
      && left.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf === right.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf
      && left.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf === right.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf,
    );
    if (
      !previous
      || !completed
      || latestAudit !== completionAudit
      || (match.eventAuditHistory ?? []).some(entry => new Date(entry.timestamp).getTime() > new Date(completionAudit.timestamp).getTime())
      || (match.correctionHistory ?? []).some(entry => new Date(entry.correctedAt).getTime() > new Date(completionAudit.timestamp).getTime())
      || (completedScore && (completedScore.homeScore !== actualHomeScore || completedScore.awayScore !== actualAwayScore))
      || match.winnerSeasonTeamRef !== (completed.winnerSeasonTeamRef ?? null)
      || !sameShootout(match.penaltyShootout, completed.penaltyShootout ?? null)
      || previous.kickoffAt !== match.kickoffAt
      || previous.actualStartedAt !== completed.actualStartedAt
      || !sameClock(previous, completed)
      || previous.status !== "live"
      || !previous.phase
      || !["regular_full_time", "extra_time_completed", "penalty_shootout_completed"].includes(previous.phase ?? "")
      || !previous.actualStartedAt
      || !previous.clock
      || previous.clock.isRunning
      || previous.clock.clockStartedAt
      || !completed.clock
      || !sameClock(mockMatchAuditSnapshot(match), completed)
      || match.actualStartedAt !== completed.actualStartedAt
      || match.kickoffAt !== completed.kickoffAt
      || !previous.tieBreakingRules
      || !completed.tieBreakingRules
      || previous.tieBreakingRules.extraTime.isAllowed !== completed.tieBreakingRules.extraTime.isAllowed
      || previous.tieBreakingRules.extraTime.durationMinutes !== completed.tieBreakingRules.extraTime.durationMinutes
      || previous.tieBreakingRules.penaltyShootout.isAllowed !== completed.tieBreakingRules.penaltyShootout.isAllowed
      || previous.tieBreakingRules.extraTime.isAllowed !== match.tieBreakingRules.extraTime.isAllowed
      || previous.tieBreakingRules.extraTime.durationMinutes !== match.tieBreakingRules.extraTime.durationMinutes
      || previous.tieBreakingRules.penaltyShootout.isAllowed !== match.tieBreakingRules.penaltyShootout.isAllowed
    ) {
      fail(409, "The original Live phase and stopped clock cannot be reliably restored from the completion audit snapshot. Reopening was blocked to protect this match.", "COMPLETED_MATCH_REOPEN_SNAPSHOT_MISSING");
    }
    if (match.stage === "group" && previous.phase !== "regular_full_time") {
      fail(409, "A group-stage match can only be restored to Regular Full Time.", "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
    }
    if (match.tieRef && match.legNumber === 1 && previous.phase !== "regular_full_time") {
      fail(409, "The first leg of a two-legged tie must be restored to Regular Full Time.", "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
    }
    if (previous.phase === "extra_time_completed" && !match.tieBreakingRules.extraTime.isAllowed) {
      fail(409, "The completion snapshot references Extra Time, but Extra Time is no longer configured.", "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
    }
    if (previous.phase === "penalty_shootout_completed"
      && (!match.tieBreakingRules.penaltyShootout.isAllowed || match.penaltyShootout?.status !== "completed")) {
      fail(409, "The completed Penalty Shootout record is missing or disabled.", "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
    }

    const participantIds = [match.homeSeasonTeamRef, match.awaySeasonTeamRef];
    const conflictingLive = db.matches.find(item =>
      item.seasonRef === seasonId
      && item._id !== match._id
      && item.status === "live"
      && [item.homeSeasonTeamRef, item.awaySeasonTeamRef].some(id => participantIds.includes(id)),
    );
    if (conflictingLive) {
      fail(409, "One of this match's teams already has another Live Match. Complete or resolve that match before reopening this fixture.", "COMPLETED_MATCH_REOPEN_LIVE_CONFLICT");
    }
    if (db.matches.some(item => item.seasonRef === seasonId && item._id !== match._id
      && item.venueRef === match.venueRef && item.status === "live")) {
      fail(409, "The venue already has another Live Match. Resolve that fixture before reopening this match.", "COMPLETED_MATCH_REOPEN_VENUE_CONFLICT");
    }

    const stageSequence: MockSeasonMatch["stage"][] = [...(season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"])];
    if (season.thirdPlaceMatchEnabled && stageSequence.includes("semi_final") && !stageSequence.includes("third_place")) {
      stageSequence.splice(stageSequence.indexOf("semi_final") + 1, 0, "third_place");
    }
    if (match.stage !== "group" && !stageSequence.includes(match.stage)) {
      fail(409, "This knockout stage is no longer configured for the Season.", "COMPLETED_MATCH_REOPEN_STAGE_NOT_CONFIGURED");
    }
    if (match.stage === "group") {
      if (db.matches.some(item => item.seasonRef === seasonId && stageSequence.includes(item.stage))) {
        fail(409, "This group-stage result may affect qualification, but knockout fixtures already exist. Safely roll back the dependent knockout fixtures before reopening the group match.", "COMPLETED_MATCH_REOPEN_AFFECTS_KNOCKOUT_PROGRESSION");
      }
    } else {
      const stageIndex = stageSequence.indexOf(match.stage);
      const downstream = stageIndex >= 0 ? stageSequence.slice(stageIndex + 1) : [];
      if (db.matches.some(item =>
        item.seasonRef === seasonId
        && item._id !== match._id
        && downstream.includes(item.stage)
        && [item.homeSeasonTeamRef, item.awaySeasonTeamRef].some(id => participantIds.includes(id)),
      )) {
        fail(409, "A later configured knockout fixture already depends on one of this match's teams. Resolve the dependent fixture first.", "COMPLETED_MATCH_REOPEN_AFFECTS_KNOCKOUT_PROGRESSION");
      }
    }
    if (match.tieRef && match.legNumber === 1) {
      const decidingLeg = db.matches.find(item => item.seasonRef === seasonId && item.tieRef === match.tieRef && item.legNumber === 2);
      if (decidingLeg && (
        decidingLeg.status !== "scheduled"
        || decidingLeg.actualStartedAt
        || decidingLeg.goals.length > 0
        || (decidingLeg.cards?.length ?? 0) > 0
        || decidingLeg.penaltyShootout
      )) {
        fail(409, "The deciding leg of this two-legged tie has already started or progressed. Resolve that leg before reopening the earlier leg.", "COMPLETED_MATCH_REOPEN_TIE_DEPENDENCY");
      }
    }
    if (match.stage === "final" && db.awards.some(award =>
      award.seasonRef === seasonId
      && ["champions", "runner_up"].includes(award.awardType)
      && (award.recipients ?? []).some(recipient => participantIds.includes(recipient.seasonTeamRef)),
    )) {
      fail(409, "Champion or Runner-up awards are assigned to one of the finalists. Reassign those awards before reopening the Final.", "COMPLETED_MATCH_REOPEN_AWARD_CONFLICT");
    }

    let restoreLoser: { team: MockSeasonTeam; status: "registered" | "active"; eliminationReason: string } | null = null;
    if (match.stage !== "group" && match.winnerSeasonTeamRef) {
      const loserId = mockKnockoutLoser(match, match.winnerSeasonTeamRef);
      if (loserId) {
        const loser = db.seasonTeams.find(team => team._id === loserId && team.seasonRef === seasonId);
        const last = loser?.participationHistory?.at(-1);
        const eliminationReason = mockKnockoutEliminationReason(match);
        if (!loser || loser.status !== "eliminated" || last?.toStatus !== "eliminated"
          || last.reason !== eliminationReason
          || (last.fromStatus !== "registered" && last.fromStatus !== "active")) {
          fail(409, "The eliminated team's latest participation history no longer matches this match. Its status cannot be safely restored.", "COMPLETED_MATCH_REOPEN_PARTICIPATION_CONFLICT");
        }
        restoreLoser = { team: loser, status: last.fromStatus, eliminationReason };
      }
    } else if (match.stage !== "group" && !(match.tieRef && match.legNumber === 1)) {
      fail(409, "The completed knockout match has no recorded winner to validate its participation history.", "COMPLETED_MATCH_REOPEN_WINNER_MISSING");
    }
    const participantTeams = db.seasonTeams.filter(team => team.seasonRef === seasonId && participantIds.includes(team._id));
    if (participantTeams.length !== 2) {
      fail(409, "Both participating SeasonTeams must still belong to this Season.", "COMPLETED_MATCH_REOPEN_PARTICIPATION_CONFLICT");
    }
    if (participantTeams.some(team =>
      (!restoreLoser || team._id !== restoreLoser.team._id)
      && team.status !== "registered" && team.status !== "active",
    )) {
      fail(409, "A participating SeasonTeam has since been eliminated, withdrawn or completed. Reopening will not overwrite its participation state.", "COMPLETED_MATCH_REOPEN_PARTICIPATION_CONFLICT");
    }

    const actor = readSession()?._id;
    if (!actor) fail(401, "An authenticated administrator is required.", "UNAUTHENTICATED");
    const previousValue = mockMatchAuditSnapshot(match);
    const timestamp = now();
    const fromStatus = match.status;
    match.status = "live";
    match.phase = previous.phase;
    match.actualStartedAt = previous.actualStartedAt;
    match.clock = {
      ...previous.clock,
      periodElapsedSecondsByPeriod: { ...previous.clock.periodElapsedSecondsByPeriod },
    };
    match.winnerSeasonTeamRef = null;
    match.manOfTheMatch = null;
    appendMockStatusHistory(match, fromStatus, "live", reason, timestamp);
    appendMockMatchAudit(match, "completed_match_reopened", previousValue, reason, timestamp);
    if (restoreLoser) {
      restoreLoser.team.status = restoreLoser.status;
      restoreLoser.team.participationHistory ??= [];
      restoreLoser.team.participationHistory.push({
        fromStatus: "eliminated",
        toStatus: restoreLoser.status,
        reason: "Completed Match Reopened: " + reason,
        changedAt: timestamp,
      });
      restoreLoser.team.updatedAt = timestamp;
    }
    match.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("Completed Match reopened", populatedSeasonMatch(db, match));
  },
  async correctCompletedSeasonMatch(
    seasonId: string,
    matchId: string,
    input: SeasonMatchCorrectionWrite,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Completed match corrections");
    if (!season.matchRules)
      fail(
        409,
        "Match rules are unavailable for this historical season",
        "SEASON_RULES_UNAVAILABLE",
      );
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    assertMockGroupStageOpen(db, match);
    if (match.status !== "completed")
      fail(
        409,
        "Only Completed matches can use the correction workflow",
        "MATCH_NOT_COMPLETED",
      );
    if (match.tossDecision) {
      fail(409, "This match was decided by Toss. Ordinary score and goal-event correction is disabled so the recorded Toss winner cannot become inconsistent. A separate audited Toss-correction workflow is required.", "MATCH_TOSS_CORRECTION_NOT_ALLOWED");
    }
    if (match.resolution?.decision === "official_result") {
      fail(
        409,
        "Official committee results cannot be changed through goal-event correction. Use a dedicated audited official-result correction workflow.",
        "OFFICIAL_RESULT_CORRECTION_NOT_ALLOWED",
      );
    }
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200)
      fail(
        422,
        "Enter a correction reason between 3 and 200 characters",
        "MATCH_CORRECTION_REASON_REQUIRED",
        { reason: "A correction reason is required" },
      );
    const correctedBy = readSession()?._id;
    if (!correctedBy)
      fail(
        403,
        "An authenticated administrator is required to correct a completed match",
        "FORBIDDEN",
      );

    const originalGoals = match.goals.map((goal) => ({ ...goal }));
    const originalShootout = match.penaltyShootout
      ? {
          ...match.penaltyShootout,
          kicks: match.penaltyShootout.kicks.map((kick) => ({ ...kick })),
        }
      : null;
    const originalWinner = match.winnerSeasonTeamRef;
    const originalScore = {
      homeScore: originalGoals.filter(
        (goal) => goal.scoringSeasonTeamRef === match.homeSeasonTeamRef,
      ).length,
      awayScore: originalGoals.filter(
        (goal) => goal.scoringSeasonTeamRef === match.awaySeasonTeamRef,
      ).length,
    };
    const usedIds = new Set<string>();
    const correctedGoals: MockSeasonMatch["goals"] = [];
    for (const goal of input.goals) {
      const scoring = goal.scoringSeasonTeamRef;
      if (
        scoring !== match.homeSeasonTeamRef &&
        scoring !== match.awaySeasonTeamRef
      )
        fail(
          422,
          "Credited team must be one of the match participants",
          "INVALID_SCORING_TEAM",
        );
      const scorerId = goal.scorerPlayerRef ?? null;
      if (goal.isPenalty && goal.goalType !== "normal") fail(422, "A penalty goal must use the normal goal type.", "INVALID_PENALTY_GOAL_TYPE");
      const existingGoal = originalGoals.find(
        (item) =>
          !usedIds.has(item._id) &&
          item.scoringSeasonTeamRef === scoring &&
          item.scorerPlayerRef === scorerId &&
          item.goalType === goal.goalType,
      );
      if (existingGoal) {
        usedIds.add(existingGoal._id);
        const legacyUntimed =
          existingGoal.period == null &&
          existingGoal.minute == null &&
          goal.period == null &&
          goal.minute == null &&
          goal.addedMinutes == null;
        const timing = legacyUntimed
          ? {}
          : resolveMockEventTiming(
              match,
              goal,
              fail,
              Date.now(),
              existingGoal,
              true,
            );
        correctedGoals.push({ ...existingGoal, isPenalty: goal.isPenalty ?? existingGoal.isPenalty ?? false, ...timing });
        continue;
      }
      let playerSeasonTeamRef: string | null = null;
      if (goal.goalType === "normal") {
        if (!scorerId) fail(422, "Select the goal scorer", "SCORER_REQUIRED");
        const player = db.players.find(
          (item) => item._id === scorerId && item.status === "active",
        );
        const lot = db.auctionLots.find(
          (item) =>
            item.seasonRef === seasonId &&
            item.playerRef === scorerId &&
            item.auctionStatus === "sold",
        );
        if (!player || !lot || lot.seasonTeamRef !== scoring)
          fail(
            422,
            "Normal goal scorer must be an active player sold to the credited season team",
            "INVALID_SCORER",
          );
        playerSeasonTeamRef = scoring;
      } else if (goal.goalType === "own_goal" && scorerId) {
        const responsibleTeam =
          scoring === match.homeSeasonTeamRef
            ? match.awaySeasonTeamRef
            : match.homeSeasonTeamRef;
        const lot = db.auctionLots.find(
          (item) =>
            item.seasonRef === seasonId &&
            item.playerRef === scorerId &&
            item.auctionStatus === "sold",
        );
        if (!lot || lot.seasonTeamRef !== responsibleTeam)
          fail(
            422,
            "Own-goal player must belong to the opposing season team",
            "INVALID_OWN_GOAL_PLAYER",
          );
        playerSeasonTeamRef = responsibleTeam;
      } else if (goal.goalType !== "own_goal")
        fail(422, "Unsupported goal type", "INVALID_GOAL_TYPE");
      const timing = resolveMockEventTiming(
        match,
        goal,
        fail,
        Date.now(),
        undefined,
        true,
      );
      correctedGoals.push({
        _id: newId(),
        scoringSeasonTeamRef: scoring,
        scorerPlayerRef: scorerId,
        playerSeasonTeamRef,
        goalType: goal.goalType,
        isPenalty: goal.goalType === "normal" && goal.isPenalty === true,
        ...timing,
        createdAt: now(),
      });
    }

    const reusedCardIds = new Set<string>();
    const correctedCards = input.cards === undefined
      ? (match.cards ?? []).map((item) => ({ ...item }))
      : input.cards.map((item) => {
          const previous = item._id ? match.cards?.find((candidate) => candidate._id === item._id) : undefined;
          if (item._id && !previous) fail(409, "A corrected card no longer exists. Refresh and try again.", "MATCH_CARD_CORRECTION_CONFLICT");
          if (previous && reusedCardIds.has(previous._id)) fail(422, "A card cannot appear more than once in the correction.", "DUPLICATE_CORRECTED_CARD");
          if (previous) reusedCardIds.add(previous._id);
          if (item.seasonTeamRef !== match.homeSeasonTeamRef && item.seasonTeamRef !== match.awaySeasonTeamRef) fail(422, "Card recipient team must be one of the match participants.", "INVALID_CARD_TEAM");
          const unchangedIdentity = previous && previous.seasonTeamRef === item.seasonTeamRef && previous.playerRef === item.playerRef;
          if (!unchangedIdentity) {
            const player = db.players.find((candidate) => candidate._id === item.playerRef);
            const lot = db.auctionLots.find((candidate) => candidate.seasonRef === seasonId && candidate.playerRef === item.playerRef && candidate.auctionStatus === "sold");
            if (!player || player.status !== "active" || !lot || lot.seasonTeamRef !== item.seasonTeamRef) fail(422, "Card recipient must be an active player registered to the selected match team.", "INVALID_CARD_PLAYER");
          }
          const timingSupplied = item.period != null || item.minute != null || item.addedMinutes != null;
          const previousHasTiming = previous?.period != null || previous?.minute != null;
          const timing: MockPenaltyEventTiming = timingSupplied || previousHasTiming ? resolveMockEventTiming(match, item, fail, Date.now(), previous, true) : {};
          return { _id: previous?._id ?? newId(), seasonTeamRef: item.seasonTeamRef, playerRef: item.playerRef, cardType: item.cardType, ...timing, createdAt: previous?.createdAt ?? now() };
        });

    const originalPenaltyEvents = match.onFieldPenaltyEvents ?? [];
    const reusedPenaltyEventIds = new Set<string>();
    const correctedPenaltyEvents: NonNullable<MockSeasonMatch["onFieldPenaltyEvents"]> = input.onFieldPenaltyEvents === undefined
      ? originalPenaltyEvents.map((event) => ({ ...event }))
      : input.onFieldPenaltyEvents.map((item) => {
          const previous = item._id ? originalPenaltyEvents.find((event) => event._id === item._id) : undefined;
          if (item._id && !previous) fail(409, "A corrected on-field penalty no longer exists. Refresh and try again.", "MATCH_PENALTY_CORRECTION_CONFLICT");
          if (previous && reusedPenaltyEventIds.has(previous._id)) fail(422, "An on-field penalty cannot appear more than once in the correction.", "DUPLICATE_CORRECTED_PENALTY");
          if (previous) reusedPenaltyEventIds.add(previous._id);
          if (item.seasonTeamRef !== match.homeSeasonTeamRef && item.seasonTeamRef !== match.awaySeasonTeamRef) fail(422, "Penalty taker team must be one of the match participants.", "INVALID_PENALTY_TEAM");
          const samePlayer = previous && previous.seasonTeamRef === item.seasonTeamRef && previous.playerRef === item.playerRef;
          if (!samePlayer) {
            const player = db.players.find((candidate) => candidate._id === item.playerRef && candidate.status === "active");
            const lot = db.auctionLots.find((candidate) => candidate.seasonRef === seasonId && candidate.playerRef === item.playerRef && candidate.auctionStatus === "sold");
            if (!player || !lot || lot.seasonTeamRef !== item.seasonTeamRef) fail(422, "Penalty taker must be an active player registered to the selected match team.", "INVALID_PENALTY_PLAYER");
          }
          const timingSupplied = item.period != null || item.minute != null || item.addedMinutes != null;
          const previousHasTiming = previous?.period != null || previous?.minute != null;
          const timing: MockPenaltyEventTiming = timingSupplied || previousHasTiming ? resolveMockEventTiming(match, item, fail, Date.now(), previous, true) : {};
          const timestamp = now();
          const eventChanged = !previous
            || previous.seasonTeamRef !== item.seasonTeamRef
            || previous.playerRef !== item.playerRef
            || previous.result !== item.result
            || (previous.period ?? null) !== (timing.period ?? previous.period ?? null)
            || (previous.minute ?? null) !== (timing.minute ?? previous.minute ?? null)
            || (previous.addedMinutes ?? 0) !== (timing.addedMinutes ?? previous.addedMinutes ?? 0);
          return { _id: previous?._id ?? newId(), seasonTeamRef: item.seasonTeamRef, playerRef: item.playerRef, result: item.result, ...timing, createdAt: previous?.createdAt ?? timestamp, updatedAt: eventChanged ? timestamp : previous?.updatedAt ?? previous?.createdAt ?? timestamp };
        });

    const shootout = input.penaltyShootout
      ? {
          status: input.penaltyShootout.status,
          homeTeamScore: 0,
          awayTeamScore: 0,
          kicks: input.penaltyShootout.kicks.map((kick, index) => {
            const timestamp = now();
            return {
              _id: kick._id ?? newId(),
              sequence: kick.sequence ?? index + 1,
              seasonTeamRef: kick.seasonTeamRef,
              playerRef: kick.playerRef,
              result: kick.result,
              createdAt: timestamp,
              updatedAt: timestamp,
            };
          }),
        }
      : null;
    if (shootout) {
      let homeTeamScore = 0;
      let awayTeamScore = 0;
      for (const [index, kick] of shootout.kicks.entries()) {
        if (!kick._id || !Number.isSafeInteger(kick.sequence) || kick.sequence < 1 || (index > 0 && kick.sequence <= shootout.kicks[index - 1]!.sequence)) {
          fail(422, "Penalty kick sequence values must be unique and strictly chronological.", "SHOOTOUT_SEQUENCE_INVALID");
        }
        if (kick.seasonTeamRef !== match.homeSeasonTeamRef && kick.seasonTeamRef !== match.awaySeasonTeamRef) {
          fail(422, "Every penalty kick must belong to a team participating in the Match.", "INVALID_SHOOTOUT_TEAM");
        }
        const player = db.players.find((item) => item._id === kick.playerRef && item.status === "active");
        const lot = db.auctionLots.find((item) =>
          item.seasonRef === seasonId &&
          item.playerRef === kick.playerRef &&
          item.auctionStatus === "sold"
        );
        if (!player || !lot || lot.seasonTeamRef !== kick.seasonTeamRef) {
          fail(422, "Shootout player must be an active player assigned to the kicking team in this Season.", "INVALID_SHOOTOUT_PLAYER");
        }
        if (kick.result === "scored") {
          if (kick.seasonTeamRef === match.homeSeasonTeamRef) homeTeamScore += 1;
          else awayTeamScore += 1;
        }
      }
      shootout.homeTeamScore = homeTeamScore;
      shootout.awayTeamScore = awayTeamScore;
      assertMockShootoutScore(match, shootout, fail);
    }
    const correctedMatch = {
      ...match,
      status: "completed" as const,
      goals: correctedGoals,
      cards: correctedCards,
      onFieldPenaltyEvents: correctedPenaltyEvents,
      penaltyShootout: shootout,
    };
    const tieLegs = match.tieRef ? db.matches.filter(leg => leg.tieRef === match.tieRef).map(leg => leg._id === match._id
      ? { ...leg, status: "completed" as const, goals: correctedGoals, penaltyShootout: shootout }
      : leg) : [];
    const tieAggregate = match.tieRef ? calculateMockKnockoutTieAggregate(tieLegs) : null;
    const decidingLeg = tieLegs.find(leg => leg.legNumber === 2);
    const correctedWinner = match.stage === "group" ? calculateMockCompletedWinner(correctedMatch, season, fail)
      : match.tieRef && match.legNumber === 1 ? null
      : tieAggregate && decidingLeg ? getMockKnockoutTieWinner(tieAggregate, decidingLeg)
      : calculateMockCompletedWinner(correctedMatch, season, fail);
    if (match.tieRef && match.legNumber === 2 && !correctedWinner) fail(409, "The corrected second leg leaves the aggregate tie unresolved.", "KNOCKOUT_DECISION_REQUIRED");
    const previousTieWinner = match.tieRef && match.legNumber === 1 ? decidingLeg?.winnerSeasonTeamRef ?? null : null;
    const correctedTieWinner = match.tieRef && match.legNumber === 1 && tieAggregate && decidingLeg
      ? getMockKnockoutTieWinner(tieAggregate, decidingLeg)
      : null;
    const tieWinnerChanged = previousTieWinner !== correctedTieWinner;

    // Keep the preview API consistent with the real repository: a winner
    // correction must not invalidate any later fixture or an already-assigned
    // Champion / Runner-up award.
    const correctionChangesWinner = match.stage !== "group" && (match.tieRef && match.legNumber === 1 ? tieWinnerChanged : correctedWinner !== originalWinner);
    let restoreEliminatedTeam: { team: MockSeasonTeam; status: "registered" | "active"; reason: string } | null = null;
    let eliminateCorrectedLoser: { team: MockSeasonTeam; fromStatus: "registered" | "active"; reason: string } | null = null;
    if (correctionChangesWinner) {
      const stageSequence: MockSeasonMatch["stage"][] = [...(season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"])];
      if ((season.thirdPlaceMatchEnabled ?? true) && stageSequence.includes("semi_final") && !stageSequence.includes("third_place")) {
        stageSequence.splice(stageSequence.indexOf("semi_final") + 1, 0, "third_place");
      }
      const currentStageIndex = stageSequence.indexOf(match.stage);
      const downstreamStages = new Set(currentStageIndex >= 0 ? stageSequence.slice(currentStageIndex + 1) : []);
      const dependent = db.matches.find((fixture) =>
        fixture.seasonRef === seasonId && fixture._id !== match._id && downstreamStages.has(fixture.stage)
        && [fixture.homeSeasonTeamRef, fixture.awaySeasonTeamRef].some(id => id === match.homeSeasonTeamRef || id === match.awaySeasonTeamRef),
      );
      if (dependent) {
        fail(
          409,
          "This result cannot be changed because a later knockout fixture already depends on one of its participants. Correct or remove the dependent fixture first.",
          "MATCH_CORRECTION_AFFECTS_DOWNSTREAM_FIXTURES",
        );
      }

      if (match.stage === "final" && db.awards.some((award) =>
        award.seasonRef === seasonId
        && (award.awardType === "champions" || award.awardType === "runner_up")
        && award.recipients.some((recipient) =>
          recipient.seasonTeamRef === match.homeSeasonTeamRef
          || recipient.seasonTeamRef === match.awaySeasonTeamRef
        ),
      )) {
        fail(
          409,
          "The Final winner cannot be changed while Champion or Runner-up awards are assigned. Reassign those awards before correcting the result.",
          "MATCH_CORRECTION_AWARD_CONFLICT",
        );
      }

      const eliminationFixture = match.tieRef && match.legNumber === 1 ? decidingLeg ?? match : match;
      const reasonForElimination = mockKnockoutEliminationReason(eliminationFixture);
      const oldLoserId = mockKnockoutLoser(match, match.tieRef && match.legNumber === 1 ? previousTieWinner : originalWinner);
      const newLoserId = mockKnockoutLoser(match, match.tieRef && match.legNumber === 1 ? correctedTieWinner : correctedWinner);

      if (oldLoserId && oldLoserId !== newLoserId) {
        const oldLoser = db.seasonTeams.find((team) => team._id === oldLoserId && team.seasonRef === seasonId);
        if (!oldLoser) fail(409, "The previously eliminated SeasonTeam no longer belongs to this Season.", "SEASON_TEAM_NOT_FOUND");
        const lastHistory = oldLoser.participationHistory?.at(-1);
        if (oldLoser.status === "eliminated" && lastHistory?.toStatus === "eliminated" && lastHistory.reason === reasonForElimination) {
          if (lastHistory.fromStatus !== "registered" && lastHistory.fromStatus !== "active") {
            fail(409, "The previous elimination history cannot be safely reversed.", "MATCH_CORRECTION_ELIMINATION_HISTORY_CONFLICT");
          }
          restoreEliminatedTeam = { team: oldLoser, status: lastHistory.fromStatus, reason: reasonForElimination };
        } else if (oldLoser.status === "eliminated") {
          fail(409, "The previous losing team's elimination history has since changed. This result cannot be safely corrected.", "MATCH_CORRECTION_ELIMINATION_HISTORY_CONFLICT");
        }
      }

      if (newLoserId && newLoserId !== oldLoserId) {
        const newLoser = db.seasonTeams.find((team) => team._id === newLoserId && team.seasonRef === seasonId);
        if (!newLoser) fail(409, "The corrected losing SeasonTeam does not belong to this Season.", "SEASON_TEAM_NOT_FOUND");
        if (newLoser.status !== "registered" && newLoser.status !== "active") {
          fail(409, "The newly determined losing SeasonTeam is not eligible to be eliminated.", "SEASON_TEAM_NOT_ELIGIBLE");
        }
        eliminateCorrectedLoser = { team: newLoser, fromStatus: newLoser.status, reason: reasonForElimination };
      }
    }

    const correctedScore = {
      homeScore: correctedGoals.filter(
        (goal) => goal.scoringSeasonTeamRef === match.homeSeasonTeamRef,
      ).length,
      awayScore: correctedGoals.filter(
        (goal) => goal.scoringSeasonTeamRef === match.awaySeasonTeamRef,
      ).length,
    };
    const correctedAt = now();
    match.correctionHistory ??= [];
    match.correctionHistory.push({
      reason,
      correctedBy: correctedBy!,
      correctedAt,
      originalResult: {
        ...originalScore,
        goals: originalGoals,
        onFieldPenaltyEvents: originalPenaltyEvents.map((event) => ({ ...event })),
        penaltyShootout: originalShootout,
        winnerSeasonTeamRef: originalWinner,
      },
      correctedResult: {
        ...correctedScore,
        goals: correctedGoals.map((goal) => ({ ...goal })),
        onFieldPenaltyEvents: correctedPenaltyEvents.map((event) => ({ ...event })),
        penaltyShootout: shootout
          ? { ...shootout, kicks: shootout.kicks.map((kick) => ({ ...kick })) }
          : null,
        winnerSeasonTeamRef: correctedWinner,
      },
    });
    const originalById = new Map(originalGoals.map((goal) => [goal._id, goal]));
    const correctedIds = new Set(correctedGoals.map((goal) => goal._id));
    for (const goal of correctedGoals) {
      const previous = originalById.get(goal._id) ?? null;
      appendMockEventAudit(
        match,
        "goal",
        previous ? "updated" : "created",
        goal._id,
        previous ? mockGoalAuditValue(previous) : null,
        mockGoalAuditValue(goal),
        reason,
        correctedBy!,
        correctedAt,
      );
    }
    for (const previous of originalGoals) {
      if (!correctedIds.has(previous._id))
        appendMockEventAudit(
          match,
          "goal",
          "deleted",
          previous._id,
          mockGoalAuditValue(previous),
          null,
          reason,
          correctedBy!,
          correctedAt,
        );
    }
    if (input.onFieldPenaltyEvents !== undefined) {
      const originalPenaltyEventsById = new Map(originalPenaltyEvents.map((event) => [event._id, event]));
      const correctedPenaltyEventIds = new Set(correctedPenaltyEvents.map((event) => event._id));
      for (const event of correctedPenaltyEvents) {
        const previous = originalPenaltyEventsById.get(event._id) ?? null;
        const changed = !previous
          || previous.seasonTeamRef !== event.seasonTeamRef
          || previous.playerRef !== event.playerRef
          || previous.result !== event.result
          || (previous.period ?? null) !== (event.period ?? null)
          || (previous.minute ?? null) !== (event.minute ?? null)
          || (previous.addedMinutes ?? 0) !== (event.addedMinutes ?? 0);
        if (changed) appendMockEventAudit(match, "on_field_penalty", previous ? "updated" : "created", event._id, previous ? mockOnFieldPenaltyAuditValue(previous) : null, mockOnFieldPenaltyAuditValue(event), reason, correctedBy!, correctedAt);
      }
      for (const previous of originalPenaltyEvents) {
        if (!correctedPenaltyEventIds.has(previous._id)) appendMockEventAudit(match, "on_field_penalty", "deleted", previous._id, mockOnFieldPenaltyAuditValue(previous), null, reason, correctedBy!, correctedAt);
      }
    }
    const originalCards = match.cards ?? [];
    const originalCardsById = new Map(originalCards.map((item) => [item._id, item]));
    const correctedCardIds = new Set(correctedCards.map((item) => item._id));
    for (const item of correctedCards) {
      const previous = originalCardsById.get(item._id) ?? null;
      appendMockEventAudit(match, "card", previous ? "updated" : "created", item._id, previous ? mockCardAuditValue(previous) : null, mockCardAuditValue(item), reason, correctedBy!, correctedAt);
    }
    for (const previous of originalCards) {
      if (!correctedCardIds.has(previous._id)) appendMockEventAudit(match, "card", "deleted", previous._id, mockCardAuditValue(previous), null, reason, correctedBy!, correctedAt);
    }
    match.cards = correctedCards;
    match.goals = correctedGoals;
    match.onFieldPenaltyEvents = correctedPenaltyEvents;
    match.penaltyShootout = shootout;
    match.winnerSeasonTeamRef = correctedWinner;
    if (match.tieRef && match.legNumber === 1 && decidingLeg && tieWinnerChanged) {
      const tiePrevious = mockMatchAuditSnapshot(decidingLeg);
      decidingLeg.winnerSeasonTeamRef = correctedTieWinner;
      appendMockMatchAudit(decidingLeg, "completed_match_correction", tiePrevious, reason, correctedAt);
      decidingLeg.updatedAt = correctedAt;
    }

    if (restoreEliminatedTeam) {
      const { team, status } = restoreEliminatedTeam;
      team.status = status;
      team.participationHistory ??= [];
      team.participationHistory.push({
        fromStatus: "eliminated",
        toStatus: status,
        reason: "Knockout result correction: reversed " + restoreEliminatedTeam.reason,
        changedAt: correctedAt,
      });
      team.updatedAt = correctedAt;
    }
    if (eliminateCorrectedLoser) {
      const { team, fromStatus } = eliminateCorrectedLoser;
      team.status = "eliminated";
      team.participationHistory ??= [];
      team.participationHistory.push({
        fromStatus,
        toStatus: "eliminated",
        reason: eliminateCorrectedLoser.reason,
        changedAt: correctedAt,
      });
      team.updatedAt = correctedAt;
    }

    match.updatedAt = correctedAt;
    commitSeasonDb(db);
    return ok("Completed match corrected", populatedSeasonMatch(db, match));
  },
  async updateSeasonMatchResolution(
    seasonId: string,
    matchId: string,
    input: { status: "cancelled" | "abandoned"; resolutionReason: string },
  ) {
    const reason = input.resolutionReason.trim();
    if (reason.length < 3 || reason.length > 200)
      fail(
        422,
        "Enter a status-change reason between 3 and 200 characters",
        "INVALID_MATCH_STATUS_REASON",
        { statusReason: "Reason must contain 3 to 200 characters" },
      );
    return this.changeSeasonMatchStatus(seasonId, matchId, {
      action: input.status === "cancelled" ? "cancel" : "abandon",
      reason,
    });
  },
  async createSeasonMatch(seasonId: string, input: SeasonMatchCreateWrite) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (season.auctionLifecycleStatus !== "completed")
      fail(
        409,
        "Complete the auction and validate every team roster before creating or changing fixtures.",
        "AUCTION_NOT_COMPLETED",
      );
    assertActiveSeasonForMatchOperations(season, "Fixture creation");
    if (!season.matchRules)
      fail(409, "Match rules are unavailable for this historical season");
    if (
      db.matches.some(
        (match) =>
          match.seasonRef === seasonId &&
          match.matchNumber === input.matchNumber,
      )
    ) {
      fail(409, "Match number already exists in this season");
    }
    if (input.homeSeasonTeamRef === input.awaySeasonTeamRef)
      fail(422, "A team cannot play itself");
    const home = db.seasonTeams.find(
      (team) =>
        team._id === input.homeSeasonTeamRef && team.seasonRef === seasonId,
    );
    const away = db.seasonTeams.find(
      (team) =>
        team._id === input.awaySeasonTeamRef && team.seasonRef === seasonId,
    );
    if (!home || !away)
      return fail(422, "Both teams must be participating in this season");
    if (
      ["withdrawn", "eliminated", "completed"].includes(home.status) ||
      ["withdrawn", "eliminated", "completed"].includes(away.status)
    ) {
      return fail(422, "Both teams must be participating in this season");
    }
    if (season.groupStageEnabled !== false) {
      const participatingTeams = db.seasonTeams.filter(
        (team) =>
          team.seasonRef === seasonId &&
          !["withdrawn", "eliminated", "completed"].includes(team.status),
      );
      const groupBlockers = getMockFixtureGroupReadinessBlockers({
        groupStageEnabled: season.groupStageEnabled,
        groups: db.groups.filter((group) => group.seasonRef === seasonId),
        participatingTeams,
      });
      if (groupBlockers.length) {
        fail(
          409,
          "Season Group-stage setup is incomplete: " + groupBlockers.join("; "),
          "SEASON_GROUPS_INCOMPLETE",
          {
            groups: groupBlockers.join("; "),
          },
        );
      }
    }
    if (input.stage === "group" && season.groupStageEnabled === false)
      fail(409, "Group-stage fixtures are disabled for this season");
    if (input.stage === "group" && season.isGroupStageCompleted === true)
      fail(409, "The group stage is finalized. Reopen the group stage before creating or editing group-stage fixtures.", "GROUP_STAGE_ALREADY_COMPLETED");
    if (input.stage !== "group" && season.groupStageEnabled !== false && season.isGroupStageCompleted !== true)
      fail(409, "The group stage has not been finalized. Finalize it before creating or editing knockout fixtures.", "GROUP_STAGE_NOT_COMPLETED");
    const fixtureFormat = getMockFixtureLegFormat(season, input.stage);
    const legNumber = input.legNumber ?? 1;
    if (fixtureFormat === "single_leg" && (legNumber !== 1 || input.tieRef)) fail(422, "Single-leg fixtures cannot have a second leg or tie reference.", "FIXTURE_LEG_FORMAT_INVALID");
    if (fixtureFormat === "two_leg" && legNumber === 2 && input.stage !== "group" && !input.tieRef) fail(422, "Select the first-leg tie for the second leg.", "FIXTURE_TIE_REQUIRED");
    let tieRef: string | null = null;
    if (fixtureFormat === "two_leg" && input.stage !== "group") {
      if (legNumber === 1) tieRef = newId();
      else {
        const firstLeg = db.matches.find(item => item.seasonRef === seasonId && item.tieRef === input.tieRef && item.legNumber === 1);
        if (!firstLeg || firstLeg.stage !== input.stage || firstLeg.homeSeasonTeamRef !== input.awaySeasonTeamRef || firstLeg.awaySeasonTeamRef !== input.homeSeasonTeamRef
          || db.matches.some(item => item.tieRef === input.tieRef && item.legNumber === 2)) fail(409, "The second leg must reverse an existing first-leg tie and cannot be duplicated.", "FIXTURE_TIE_INVALID");
        tieRef = input.tieRef!;
      }
    }
    validateMockPair(
      db, season, input.stage, input.stage === "group" ? (input.groupRef ?? null) : null,
      input.roundNumber, input.homeSeasonTeamRef, input.awaySeasonTeamRef,
      fixtureFormat === "two_leg", legNumber, tieRef,
    );
    const venue = db.venues.find(
      (item) =>
        item._id === input.venueRef && isMockActiveFixtureVenue(item.status),
    );
    if (!venue) return fail(422, "Choose an active venue from the venue list");
    if (input.stage !== "group") {
      const eligible = mockKnockoutEligibleTeams(db, season, input.stage);
      if (
        !eligible.has(input.homeSeasonTeamRef) ||
        !eligible.has(input.awaySeasonTeamRef)
      )
        fail(422, "Both teams must have qualified for this knockout stage");
    }
    if (input.stage !== "group" && input.groupRef)
      fail(422, "Knockout fixtures cannot belong to a group");
    if (input.stage === "group") {
      const group = input.groupRef
        ? db.groups.find(
            (item) =>
              item._id === input.groupRef && item.seasonRef === seasonId,
          )
        : null;
      if (!group)
        return fail(422, "Both teams must belong to the selected group");
      if (home.groupRef !== group._id || away.groupRef !== group._id) {
        return fail(422, "Both teams must belong to the selected group");
      }
    }
    const kickoff = new Date(input.kickoffAt);
    assertMockKickoffWithinSeason(season, kickoff);
    const status = "scheduled" as const;
    const effectiveDuration =
      input.matchDurationMinutes ??
      season.matchRules.defaultMatchDurationMinutes;
    if (
      !Number.isSafeInteger(effectiveDuration) ||
      effectiveDuration < 10 ||
      effectiveDuration > 120 ||
      effectiveDuration % 2 !== 0
    )
      fail(
        422,
        "Regular Match duration must be an even whole number from 10 to 120 minutes.",
        "INVALID_MATCH_DURATION",
      );
    const requestedRules = input.tieBreakingRules ?? {
      extraTime: {
        isAllowed: season.matchRules.extraTime.isAllowedByDefault,
        durationMinutes: season.matchRules.extraTime.defaultDurationMinutes,
      },
      penaltyShootout: {
        isAllowed: season.matchRules.penaltyShootout.isAllowedByDefault,
      },
    };
    if (!validExtraTimeDuration(requestedRules.extraTime.durationMinutes))
      fail(
        422,
        "Extra Time duration must be a positive even whole number of minutes.",
        "INVALID_EXTRA_TIME_DURATION",
      );
    if (
      input.stage === "group" &&
      (requestedRules.extraTime.isAllowed ||
        requestedRules.penaltyShootout.isAllowed)
    )
      fail(
        422,
        "Group Stage fixtures must have Extra Time and Penalty Shootout disabled.",
        "GROUP_TIE_BREAKING_RULES",
      );
    const effectiveRules = {
      extraTime: {
        ...requestedRules.extraTime,
        isAllowed:
          input.stage === "group" ? false : requestedRules.extraTime.isAllowed,
      },
      penaltyShootout: {
        ...requestedRules.penaltyShootout,
        isAllowed:
          input.stage === "group"
            ? false
            : requestedRules.penaltyShootout.isAllowed,
      },
    };
    const date = now();
    const match: MockSeasonMatch = {
      _id: newId(),
      seasonRef: seasonId,
      matchNumber: input.matchNumber,
      roundNumber: input.roundNumber,
      legNumber,
      tieRef,
      stage: input.stage,
      groupRef: input.stage === "group" ? (input.groupRef ?? null) : null,
      kickoffAt: kickoff.toISOString(),
      venueRef: venue._id,
      venue: venue.name,
      homeSeasonTeamRef: home._id,
      awaySeasonTeamRef: away._id,
      status,
      matchDurationMinutes: effectiveDuration,
      tieBreakingRules: effectiveRules,
      actualStartedAt: null,
      phase: null,
      clock: {
        isRunning: false,
        clockStartedAt: null,
        periodElapsedSecondsByPeriod: {
          firstHalf: 0,
          secondHalf: 0,
          extraTimeFirstHalf: 0,
          extraTimeSecondHalf: 0,
        },
      },
      goals: [],
      penaltyShootout: null,
      winnerSeasonTeamRef: null,
      notes: input.notes ?? null,
      resolutionHistory: [],
      createdAt: date,
      updatedAt: date,
    };
    db.matches.push(match);
    commitSeasonDb(db);
    return ok("Season fixture created", populatedSeasonMatch(db, match));
  },
  async updateSeasonMatch(
    seasonId: string,
    matchId: string,
    input: Partial<SeasonMatchWrite>,
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Fixture editing");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    if (match.stage === "group" && season.isGroupStageCompleted === true) fail(409, "The group stage is finalized. Reopen the group stage before creating or editing group-stage fixtures.", "GROUP_STAGE_ALREADY_COMPLETED");
    if (match.stage !== "group" && season.groupStageEnabled !== false && season.isGroupStageCompleted !== true) fail(409, "The group stage has not been finalized. Finalize it before creating or editing knockout fixtures.", "GROUP_STAGE_NOT_COMPLETED");
    const unsupportedFields = Object.keys(input).filter((key) =>
      [
        "status",
        "phase",
        "clock",
        "actualStartedAt",
        "tieBreakingRules",
        "penaltyShootout",
      ].includes(key),
    );
    if (unsupportedFields.length)
      fail(
        422,
        "Match status, phase, clock, tie-breaking rules and shootout data must use their dedicated Match operations.",
        "MATCH_OPERATION_REQUIRES_DEDICATED_ENDPOINT",
      );
    if (["completed", "cancelled", "abandoned"].includes(match.status))
      fail(
        409,
        "Completed, Cancelled and Abandoned fixtures are terminal.",
        "MATCH_TERMINAL",
      );
    const fixtureDetailFields: Array<keyof SeasonMatchWrite> = [
      "matchNumber",
      "roundNumber",
      "legNumber",
      "tieRef",
      "stage",
      "groupRef",
      "kickoffAt",
      "venueRef",
      "homeSeasonTeamRef",
      "awaySeasonTeamRef",
      "matchDurationMinutes",
      "notes",
    ];
    const coreFields: Array<keyof SeasonMatchWrite> = [
      "matchNumber",
      "roundNumber",
      "legNumber",
      "tieRef",
      "stage",
      "groupRef",
      "kickoffAt",
      "venueRef",
      "homeSeasonTeamRef",
      "awaySeasonTeamRef",
      "matchDurationMinutes",
    ];
    const isFixtureDetailsEdit = fixtureDetailFields.some(
      (field) => input[field] !== undefined,
    );
    const coreMutation = coreFields.some((field) => input[field] !== undefined);
    const matchCards = match.cards ?? [];
    if (match.actualStartedAt && coreMutation)
      fail(
        409,
        "Fixture identity, schedule, participants, venue and regular duration are immutable after the first actual kickoff, including after postponement.",
        "FIXTURE_LOCKED_AFTER_KICKOFF",
      );
    if (match.status === "postponed" && Object.keys(input).length)
      fail(
        409,
        "Postponed fixtures can only be rescheduled before kickoff or resumed/abandoned after kickoff.",
        "MATCH_DETAILS_EDIT_NOT_ALLOWED",
      );
    if (isFixtureDetailsEdit && season.auctionLifecycleStatus !== "completed")
      fail(
        409,
        "Complete the auction before editing fixture details or schedules.",
        "AUCTION_NOT_COMPLETED",
      );
    if (coreMutation && match.status !== "scheduled")
      fail(
        409,
        "Only not-yet-started Scheduled fixtures can be edited.",
        "MATCH_DETAILS_EDIT_NOT_ALLOWED",
      );
    if (
      isFixtureDetailsEdit &&
      (match.goals.length > 0 || matchCards.length > 0)
    )
      fail(
        409,
        "Fixture details cannot be edited after match events have been recorded.",
        "MATCH_HAS_EVENTS",
      );
    const homeId = input.homeSeasonTeamRef ?? match.homeSeasonTeamRef;
    const awayId = input.awaySeasonTeamRef ?? match.awaySeasonTeamRef;
    if (match.status === "live")
      assertNoOtherLiveMatch(db, seasonId, homeId, awayId, matchId);
      assertNoOtherLiveVenue(db, seasonId, input.venueRef ?? match.venueRef, matchId);
    const stage = input.stage ?? match.stage;
    const groupRef =
      stage === "group"
        ? input.groupRef === undefined
          ? match.groupRef
          : input.groupRef
        : null;
    const roundNumber = input.roundNumber ?? match.roundNumber;
    const legNumber = input.legNumber ?? match.legNumber ?? 1;
    const tieRefValue = input.tieRef === undefined ? (match.tieRef ?? null) : input.tieRef;
    const fixtureFormat = getMockFixtureLegFormat(season, stage);
    if (fixtureFormat === "single_leg" && (legNumber !== 1 || tieRefValue)) fail(422, "Single-leg fixtures cannot have a second leg or tie reference.", "FIXTURE_LEG_FORMAT_INVALID");
    if (fixtureFormat === "two_leg" && stage !== "group" && legNumber === 2 && !tieRefValue) fail(422, "A second knockout leg must reference its first leg.", "FIXTURE_TIE_REQUIRED");
    if (fixtureFormat === "two_leg" && stage !== "group" && legNumber === 2) {
      const firstLeg = db.matches.find(item => item._id !== matchId && item.seasonRef === seasonId && item.tieRef === tieRefValue && item.legNumber === 1);
      if (!firstLeg || firstLeg.stage !== stage || firstLeg.homeSeasonTeamRef !== awayId || firstLeg.awaySeasonTeamRef !== homeId
        || db.matches.some(item => item._id !== matchId && item.tieRef === tieRefValue && item.legNumber === 2)) {
        fail(409, "The second leg must reverse the selected first-leg tie and cannot be duplicated.", "FIXTURE_TIE_INVALID");
      }
    }
    const venueRef = input.venueRef ?? match.venueRef;
    const pairingChanged =
      homeId !== match.homeSeasonTeamRef ||
      awayId !== match.awaySeasonTeamRef ||
      stage !== match.stage ||
      groupRef !== match.groupRef ||
      roundNumber !== match.roundNumber || legNumber !== (match.legNumber ?? 1) || tieRefValue !== (match.tieRef ?? null);
    if (pairingChanged) {
      validateMockPair(db, season, stage, groupRef, roundNumber, homeId, awayId, fixtureFormat === "two_leg", legNumber, tieRefValue, matchId);
    } else if (stage !== "group") {
      const stageConflict = getMockKnockoutStageTeamAssignmentConflict(
        db.matches.filter((item) => item.seasonRef === seasonId),
        stage, homeId, awayId, matchId, tieRefValue,
      );
      if (stageConflict)
        fail(409, "A team can participate in only one fixture in the same knockout stage.", "KNOCKOUT_TEAM_ALREADY_ASSIGNED");
    }
    const venue = db.venues.find(
      (item) => item._id === venueRef && isMockActiveFixtureVenue(item.status),
    );
    if (!venue) return fail(422, "Choose an active venue from the venue list");
    if (homeId === awayId) fail(422, "A team cannot play itself");
    if (
      (homeId !== match.homeSeasonTeamRef ||
        awayId !== match.awaySeasonTeamRef ||
        stage !== match.stage ||
        groupRef !== match.groupRef) &&
      (match.goals.length > 0 || (match.resolutionHistory?.length ?? 0) > 0)
    ) {
      fail(
        409,
        "Participating teams, stage and group cannot be changed after goal or resolution history has been recorded",
      );
    }
    const home = db.seasonTeams.find(
      (team) => team._id === homeId && team.seasonRef === seasonId,
    );
    const away = db.seasonTeams.find(
      (team) => team._id === awayId && team.seasonRef === seasonId,
    );
    if (
      !home ||
      !away ||
      ["withdrawn", "eliminated", "completed"].includes(home.status) ||
      ["withdrawn", "eliminated", "completed"].includes(away.status)
    ) {
      return fail(
        422,
        "Both teams must be eligible participants in this season",
      );
    }
    if (stage === "group" && season.groupStageEnabled === false)
      fail(409, "Group-stage fixtures are disabled for this season");
    if (stage === "group" && season.isGroupStageCompleted === true)
      fail(409, "The group stage is finalized. Reopen the group stage before creating or editing group-stage fixtures.", "GROUP_STAGE_ALREADY_COMPLETED");
    if (stage !== "group" && season.groupStageEnabled !== false && season.isGroupStageCompleted !== true)
      fail(409, "The group stage has not been finalized. Finalize it before creating or editing knockout fixtures.", "GROUP_STAGE_NOT_COMPLETED");
    if (stage !== "group") {
      const eligible = mockKnockoutEligibleTeams(db, season, stage);
      if (!eligible.has(homeId) || !eligible.has(awayId))
        fail(422, "Both teams must have qualified for this knockout stage");
    }
    if (stage === "group") {
      const group = groupRef
        ? db.groups.find(
            (item) => item._id === groupRef && item.seasonRef === seasonId,
          )
        : null;
      if (!group || home.groupRef !== group._id || away.groupRef !== group._id)
        return fail(422, "Both teams must belong to the selected group");
    } else if (groupRef)
      fail(422, "Knockout fixtures cannot belong to a group");
    const kickoff = new Date(input.kickoffAt ?? match.kickoffAt);
    if (Number.isNaN(kickoff.getTime()))
      fail(422, "Enter a valid kick-off date and time");
    assertMockKickoffWithinSeason(season, kickoff);
    if (
      input.matchNumber !== undefined &&
      db.matches.some(
        (item) =>
          item._id !== matchId &&
          item.seasonRef === seasonId &&
          item.matchNumber === input.matchNumber,
      )
    )
      fail(409, "Match number already exists in this season");

    match.matchNumber = input.matchNumber ?? match.matchNumber;
    if (stage !== match.stage) {
      match.tieBreakingRules = resolveMockFixtureTieBreakingRulesForStage(
        match.stage,
        stage,
        match.tieBreakingRules,
        season.matchRules,
      );
    }
    match.stage = stage;
    match.roundNumber = roundNumber;
    match.legNumber = legNumber;
    match.tieRef = tieRefValue;
    match.groupRef = groupRef;
    match.venueRef = venue._id;
    match.venue = venue.name;
    match.kickoffAt = kickoff.toISOString();

    match.homeSeasonTeamRef = homeId;
    match.awaySeasonTeamRef = awayId;
    if (input.matchDurationMinutes !== undefined) {
      if (
        !Number.isSafeInteger(input.matchDurationMinutes) ||
        input.matchDurationMinutes < 10 ||
        input.matchDurationMinutes > 120 ||
        input.matchDurationMinutes % 2 !== 0
      )
        fail(
          422,
          "Regular Match duration must be an even whole number from 10 to 120 minutes.",
          "INVALID_MATCH_DURATION",
        );
      match.matchDurationMinutes = input.matchDurationMinutes;
    }
    match.notes =
      input.notes === undefined ? match.notes : (input.notes ?? null);

    this.recalculateMockWinner(season, match);
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Season fixture updated", populatedSeasonMatch(db, match));
  },
  async deleteSeasonMatch(seasonId: string, matchId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    if (match.stage === "group" && season.isGroupStageCompleted === true) fail(409, "The group stage is finalized. Reopen it before deleting group-stage fixtures.", "GROUP_STAGE_ALREADY_COMPLETED");
    if (hasMockMatchIncidents(match)) {
      fail(
        409,
        "This match cannot be deleted because it contains recorded goals, cards, penalty-shootout events or correction history.",
        "MATCH_HAS_EVENTS",
      );
    }
    assertActiveSeasonForMatchOperations(season, "Fixture deletion");
    if (season.auctionLifecycleStatus !== "completed")
      fail(
        409,
        "Complete the auction before deleting fixtures.",
        "AUCTION_NOT_COMPLETED",
      );
    const index = db.matches.findIndex(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (index < 0) return fail(404, "Season fixture not found");
    db.matches.splice(index, 1);
    commitSeasonDb(db);
    return ok("Season fixture deleted", null);
  },
  async addSeasonMatchGoal(
    seasonId: string,
    matchId: string,
    input: {
      scoringSeasonTeamRef: string;
      scorerPlayerRef?: string | null;
      goalType: "normal" | "own_goal";
      isPenalty?: boolean;
      period?: MatchTimedPeriod | null;
      minute?: number | null;
      addedMinutes?: number | null;
      reason?: string;
    },
  ) {
    requireAdmin();
    const actor = mockEventActor();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match incident management");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    assertMockGroupStageOpen(db, match);
    assertLiveMatch(match);
    if (input.isPenalty && input.goalType !== "normal") fail(422, "A penalty goal must use the normal goal type.", "INVALID_PENALTY_GOAL_TYPE");
    const reason = mockAuditReason(input.reason);
    const timing = resolveMockEventTiming(match, input, fail);
    const home = match.homeSeasonTeamRef,
      away = match.awaySeasonTeamRef,
      scoring = input.scoringSeasonTeamRef;
    if (scoring !== home && scoring !== away)
      fail(422, "Credited team must be one of the match participants");
    const scorerId = input.scorerPlayerRef ?? null;
    if (input.goalType === "normal" && !scorerId)
      fail(422, "Select the goal scorer");
    let playerSeasonTeamRef: string | null = null;
    if (scorerId) {
      const player = db.players.find(
        (item) => item._id === scorerId && item.status === "active",
      );
      const lot = db.auctionLots.find(
        (item) =>
          item.seasonRef === seasonId &&
          item.playerRef === scorerId &&
          item.auctionStatus === "sold",
      );
      const expectedTeam =
        input.goalType === "normal" ? scoring : scoring === home ? away : home;
      if (!player || !lot || lot.seasonTeamRef !== expectedTeam)
        return fail(
          422,
          input.goalType === "normal"
            ? "Normal scorer must be an active player belonging to the credited team"
            : "Own-goal player must belong to the opposing team",
        );
      playerSeasonTeamRef = lot.seasonTeamRef;
    }
    const goal = {
      _id: newId(),
      scoringSeasonTeamRef: scoring,
      scorerPlayerRef: scorerId,
      playerSeasonTeamRef,
      goalType: input.goalType,
      isPenalty: input.goalType === "normal" && input.isPenalty === true,
      ...timing,
      createdAt: now(),
    };
    match.goals.push(goal);
    appendMockEventAudit(
      match,
      "goal",
      "created",
      goal._id,
      null,
      mockGoalAuditValue(goal),
      reason,
      actor,
    );
    this.recalculateMockWinner(season, match);
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Goal added", populatedSeasonMatch(db, match));
  },
  async updateSeasonMatchGoal(
    seasonId: string,
    matchId: string,
    goalId: string,
    input: {
      scoringSeasonTeamRef: string;
      scorerPlayerRef?: string | null;
      goalType: "normal" | "own_goal";
      isPenalty?: boolean;
      period?: MatchTimedPeriod | null;
      minute?: number | null;
      addedMinutes?: number | null;
      reason?: string;
    },
  ) {
    requireAdmin();
    const actor = mockEventActor();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match incident management");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    assertMockGroupStageOpen(db, match);
    const canCorrectCancelledMatch = match.status === "cancelled" && match.resolution?.decision === "pending";
    if (!canCorrectCancelledMatch) assertLiveMatch(match);
    const index = match.goals.findIndex((goal) => goal._id === goalId);
    if (index < 0) return fail(404, "Goal not found");
    const reason = mockAuditReason(input.reason);
    const existing = match.goals[index];
    const timing = resolveMockEventTiming(
      match,
      input,
      fail,
      Date.now(),
      existing,
    );
    const home = match.homeSeasonTeamRef,
      away = match.awaySeasonTeamRef,
      scoring = input.scoringSeasonTeamRef;
    if (scoring !== home && scoring !== away)
      fail(422, "Credited team must be one of the match participants");
    const scorerId = input.scorerPlayerRef ?? null;
    if (input.goalType === "normal" && !scorerId)
      fail(422, "Select the goal scorer");
    let playerSeasonTeamRef: string | null = null;
    if (scorerId) {
      const player = db.players.find(
        (item) => item._id === scorerId && item.status === "active",
      );
      const lot = db.auctionLots.find(
        (item) =>
          item.seasonRef === seasonId &&
          item.playerRef === scorerId &&
          item.auctionStatus === "sold",
      );
      const expectedTeam =
        input.goalType === "normal" ? scoring : scoring === home ? away : home;
      if (!player || !lot || lot.seasonTeamRef !== expectedTeam)
        return fail(
          422,
          input.goalType === "normal"
            ? "Normal scorer must be an active player belonging to the credited team"
            : "Own-goal player must belong to the opposing team",
        );
      playerSeasonTeamRef = lot.seasonTeamRef;
    }
    const updated = {
      ...existing,
      scoringSeasonTeamRef: scoring,
      scorerPlayerRef: scorerId,
      playerSeasonTeamRef,
      goalType: input.goalType,
      isPenalty: input.goalType === "normal" && input.isPenalty === true,
      ...timing,
    };
    match.goals[index] = updated;
    appendMockEventAudit(
      match,
      "goal",
      "updated",
      existing._id,
      mockGoalAuditValue(existing),
      mockGoalAuditValue(updated),
      reason,
      actor,
    );
    this.recalculateMockWinner(season, match);
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Goal updated", populatedSeasonMatch(db, match));
  },
  async deleteSeasonMatchGoal(
    seasonId: string,
    matchId: string,
    goalId: string,
    reasonInput?: string,
  ) {
    requireAdmin();
    const actor = mockEventActor();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match incident management");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    assertMockGroupStageOpen(db, match);
    const canCorrectCancelledMatch = match.status === "cancelled" && match.resolution?.decision === "pending";
    if (!canCorrectCancelledMatch) assertLiveMatch(match);
    const index = match.goals.findIndex((goal) => goal._id === goalId);
    if (index < 0) return fail(404, "Goal not found");
    const reason = mockAuditReason(reasonInput);
    const [removed] = match.goals.splice(index, 1);
    appendMockEventAudit(
      match,
      "goal",
      "deleted",
      removed._id,
      mockGoalAuditValue(removed),
      null,
      reason,
      actor,
    );
    this.recalculateMockWinner(season, match);
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Goal deleted", populatedSeasonMatch(db, match));
  },
  async addSeasonMatchOnFieldPenalty(seasonId: string, matchId: string, input: { seasonTeamRef: string; playerRef: string; result: "saved" | "missed"; period?: MatchTimedPeriod | null; minute?: number | null; addedMinutes?: number | null; reason?: string; }) {
    requireAdmin(); const actor = mockEventActor(); const db = readSeasonDb(); const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match incident management");
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found"); assertMockGroupStageOpen(db, match);
    const interrupted = match.status === "abandoned" && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume") && Boolean(match.actualStartedAt) && match.phase !== null && !match.clock.isRunning && !match.clock.clockStartedAt;
    if (match.status !== "live" && !interrupted) fail(409, "Regular penalties can be managed while Live or corrected on an unresolved abandoned attempt.", "MATCH_EVENT_MANAGEMENT_NOT_ALLOWED");
    if (match.phase === "penalty_shootout" || match.phase === "penalty_shootout_completed") fail(409, "Regular on-field penalties cannot be recorded during a Penalty Shootout.", "REGULAR_PENALTY_NOT_ALLOWED_DURING_SHOOTOUT");
    const reason = mockAuditReason(input.reason, interrupted);
    const timing = resolveMockEventTiming(match, input, fail, Date.now(), undefined, false, interrupted);
    if (input.seasonTeamRef !== match.homeSeasonTeamRef && input.seasonTeamRef !== match.awaySeasonTeamRef) fail(422, "Penalty taker team must be one of the match participants.", "INVALID_PENALTY_TEAM");
    const player = db.players.find((candidate) => candidate._id === input.playerRef && candidate.status === "active");
    const lot = db.auctionLots.find((candidate) => candidate.seasonRef === seasonId && candidate.playerRef === input.playerRef && candidate.auctionStatus === "sold");
    if (!player || !lot || lot.seasonTeamRef !== input.seasonTeamRef) fail(422, "Penalty taker must be an active player registered to the selected match team.", "INVALID_PENALTY_PLAYER");
    const timestamp = now(); const event = { _id: newId(), seasonTeamRef: input.seasonTeamRef, playerRef: input.playerRef, result: input.result, ...timing, createdAt: timestamp, updatedAt: timestamp };
    match.onFieldPenaltyEvents ??= []; match.onFieldPenaltyEvents.push(event);
    appendMockEventAudit(match, "on_field_penalty", "created", event._id, null, mockOnFieldPenaltyAuditValue(event), reason, actor);
    match.updatedAt = timestamp; commitSeasonDb(db); return ok("On-field penalty recorded", populatedSeasonMatch(db, match));
  },
  async updateSeasonMatchOnFieldPenalty(seasonId: string, matchId: string, eventId: string, input: { seasonTeamRef: string; playerRef: string; result: "saved" | "missed"; period?: MatchTimedPeriod | null; minute?: number | null; addedMinutes?: number | null; reason?: string; }) {
    requireAdmin(); const actor = mockEventActor(); const db = readSeasonDb(); const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match incident management");
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found"); assertMockGroupStageOpen(db, match);
    const interrupted = match.status === "abandoned" && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume") && Boolean(match.actualStartedAt) && match.phase !== null && !match.clock.isRunning && !match.clock.clockStartedAt;
    if (match.status !== "live" && !interrupted) fail(409, "Regular penalties can be managed while Live or corrected on an unresolved abandoned attempt.", "MATCH_EVENT_MANAGEMENT_NOT_ALLOWED");
    if (match.phase === "penalty_shootout" || match.phase === "penalty_shootout_completed") fail(409, "Regular on-field penalties cannot be recorded during a Penalty Shootout.", "REGULAR_PENALTY_NOT_ALLOWED_DURING_SHOOTOUT");
    const events = match.onFieldPenaltyEvents ?? []; const index = events.findIndex((event) => event._id === eventId);
    if (index < 0) return fail(404, "On-field penalty event not found", "ON_FIELD_PENALTY_NOT_FOUND");
    const previous = events[index]!; const reason = mockAuditReason(input.reason, true);
    const timing = resolveMockEventTiming(match, input, fail, Date.now(), previous, false, interrupted);
    if (input.seasonTeamRef !== match.homeSeasonTeamRef && input.seasonTeamRef !== match.awaySeasonTeamRef) fail(422, "Penalty taker team must be one of the match participants.", "INVALID_PENALTY_TEAM");
    const player = db.players.find((candidate) => candidate._id === input.playerRef && candidate.status === "active");
    const lot = db.auctionLots.find((candidate) => candidate.seasonRef === seasonId && candidate.playerRef === input.playerRef && candidate.auctionStatus === "sold");
    if (!player || !lot || lot.seasonTeamRef !== input.seasonTeamRef) fail(422, "Penalty taker must be an active player registered to the selected match team.", "INVALID_PENALTY_PLAYER");
    const updated = { ...previous, seasonTeamRef: input.seasonTeamRef, playerRef: input.playerRef, result: input.result, ...timing, updatedAt: now() };
    events[index] = updated; match.onFieldPenaltyEvents = events;
    appendMockEventAudit(match, "on_field_penalty", "updated", eventId, mockOnFieldPenaltyAuditValue(previous), mockOnFieldPenaltyAuditValue(updated), reason, actor);
    match.updatedAt = now(); commitSeasonDb(db); return ok("On-field penalty updated", populatedSeasonMatch(db, match));
  },
  async deleteSeasonMatchOnFieldPenalty(seasonId: string, matchId: string, eventId: string, reasonInput?: string) {
    requireAdmin(); const actor = mockEventActor(); const db = readSeasonDb(); const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match incident management");
    const match = db.matches.find((item) => item._id === matchId && item.seasonRef === seasonId);
    if (!match) return fail(404, "Season fixture not found"); assertMockGroupStageOpen(db, match);
    const interrupted = match.status === "abandoned" && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume") && Boolean(match.actualStartedAt) && match.phase !== null && !match.clock.isRunning && !match.clock.clockStartedAt;
    if (match.status !== "live" && !interrupted) fail(409, "Regular penalties can be managed while Live or corrected on an unresolved abandoned attempt.", "MATCH_EVENT_MANAGEMENT_NOT_ALLOWED");
    if (match.phase === "penalty_shootout" || match.phase === "penalty_shootout_completed") fail(409, "Regular on-field penalties cannot be recorded during a Penalty Shootout.", "REGULAR_PENALTY_NOT_ALLOWED_DURING_SHOOTOUT");
    const events = match.onFieldPenaltyEvents ?? []; const index = events.findIndex((event) => event._id === eventId);
    if (index < 0) return fail(404, "On-field penalty event not found", "ON_FIELD_PENALTY_NOT_FOUND");
    const reason = mockAuditReason(reasonInput, true); const [removed] = events.splice(index, 1); match.onFieldPenaltyEvents = events;
    appendMockEventAudit(match, "on_field_penalty", "deleted", eventId, mockOnFieldPenaltyAuditValue(removed!), null, reason, actor);
    match.updatedAt = now(); commitSeasonDb(db); return ok("On-field penalty deleted", populatedSeasonMatch(db, match));
  },
  async addSeasonMatchCard(
    seasonId: string,
    matchId: string,
    input: {
      seasonTeamRef: string;
      playerRef: string;
      cardType: "yellow_card" | "red_card" | "second_yellow";
      period?: MatchTimedPeriod | null;
      minute?: number | null;
      addedMinutes?: number | null;
      reason?: string;
    },
  ) {
    requireAdmin();
    const actor = mockEventActor();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match incident management");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    assertMockGroupStageOpen(db, match);
    const pendingOfficialDecision = (match.status === "cancelled" || match.status === "abandoned") && match.resolution?.decision === "pending";
    if (!pendingOfficialDecision) assertLiveMatch(match);
    const reason = mockAuditReason(input.reason);
    const timing = resolveMockEventTiming(match, input, fail);
    if (
      input.seasonTeamRef !== match.homeSeasonTeamRef &&
      input.seasonTeamRef !== match.awaySeasonTeamRef
    )
      fail(
        422,
        "Card recipient team must be one of the match participants",
        "INVALID_CARD_TEAM",
      );
    const player = db.players.find(
      (item) => item._id === input.playerRef && item.status === "active",
    );
    const lot = db.auctionLots.find(
      (item) =>
        item.seasonRef === seasonId &&
        item.playerRef === input.playerRef &&
        item.auctionStatus === "sold",
    );
    if (!player || !lot || lot.seasonTeamRef !== input.seasonTeamRef)
      fail(
        422,
        "Card recipient must be an active player registered to the selected match team",
        "INVALID_CARD_PLAYER",
      );
    match.cards ??= [];
    const card = {
      _id: newId(),
      seasonTeamRef: input.seasonTeamRef,
      playerRef: input.playerRef,
      cardType: input.cardType,
      ...timing,
      createdAt: now(),
    };
    match.cards.push(card);
    appendMockEventAudit(
      match,
      "card",
      "created",
      card._id,
      null,
      mockCardAuditValue(card),
      reason,
      actor,
    );
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Card recorded", populatedSeasonMatch(db, match));
  },
  async updateSeasonMatchCard(
    seasonId: string,
    matchId: string,
    cardId: string,
    input: {
      seasonTeamRef: string;
      playerRef: string;
      cardType: "yellow_card" | "red_card" | "second_yellow";
      period?: MatchTimedPeriod | null;
      minute?: number | null;
      addedMinutes?: number | null;
      reason?: string;
    },
  ) {
    requireAdmin();
    const actor = mockEventActor();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match incident management");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    assertMockGroupStageOpen(db, match);
    const pendingOfficialDecision = (match.status === "cancelled" || match.status === "abandoned") && match.resolution?.decision === "pending";
    if (!pendingOfficialDecision) assertLiveMatch(match);
    const cards = match.cards ?? [];
    const index = cards.findIndex((card) => card._id === cardId);
    if (index < 0) return fail(404, "Card not found");
    const reason = mockAuditReason(input.reason);
    const existing = cards[index];
    const timing = resolveMockEventTiming(
      match,
      input,
      fail,
      Date.now(),
      existing,
    );
    if (
      input.seasonTeamRef !== match.homeSeasonTeamRef &&
      input.seasonTeamRef !== match.awaySeasonTeamRef
    )
      fail(
        422,
        "Card recipient team must be one of the match participants",
        "INVALID_CARD_TEAM",
      );
    const player = db.players.find(
      (item) => item._id === input.playerRef && item.status === "active",
    );
    const lot = db.auctionLots.find(
      (item) =>
        item.seasonRef === seasonId &&
        item.playerRef === input.playerRef &&
        item.auctionStatus === "sold",
    );
    if (!player || !lot || lot.seasonTeamRef !== input.seasonTeamRef)
      fail(
        422,
        "Card recipient must be an active player registered to the selected match team",
        "INVALID_CARD_PLAYER",
      );
    const updated = {
      ...existing,
      seasonTeamRef: input.seasonTeamRef,
      playerRef: input.playerRef,
      cardType: input.cardType,
      ...timing,
    };
    cards[index] = updated;
    match.cards = cards;
    appendMockEventAudit(
      match,
      "card",
      "updated",
      existing._id,
      mockCardAuditValue(existing),
      mockCardAuditValue(updated),
      reason,
      actor,
    );
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Card updated", populatedSeasonMatch(db, match));
  },
  async deleteSeasonMatchCard(
    seasonId: string,
    matchId: string,
    cardId: string,
    reasonInput?: string,
  ) {
    requireAdmin();
    const actor = mockEventActor();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    assertActiveSeasonForMatchOperations(season, "Match incident management");
    const match = db.matches.find(
      (item) => item._id === matchId && item.seasonRef === seasonId,
    );
    if (!match) return fail(404, "Season fixture not found");
    assertMockGroupStageOpen(db, match);
    assertLiveMatch(match);
    const cards = match.cards ?? [];
    const index = cards.findIndex((card) => card._id === cardId);
    if (index < 0) return fail(404, "Card not found");
    const reason = mockAuditReason(reasonInput);
    const [removed] = cards.splice(index, 1);
    match.cards = cards;
    appendMockEventAudit(
      match,
      "card",
      "deleted",
      removed._id,
      mockCardAuditValue(removed),
      null,
      reason,
      actor,
    );
    match.updatedAt = now();
    commitSeasonDb(db);
    return ok("Card removed", populatedSeasonMatch(db, match));
  },
  recalculateMockWinner(season: MockSeason, match: MockSeasonMatch) {
    match.winnerSeasonTeamRef = calculateMockCompletedWinner(
      match,
      season,
      fail,
    );
  },
  async getVenue(id: string) {
    const db = readSeasonDb();
    const venue = db.venues.find((item) => item._id === id);
    if (!venue) return fail(404, "Venue not found");
    if (venue.status !== "active") requireAdmin();
    return ok("Venue fetched", { ...venue, image: venue.image ?? null } as Venue);
  },
  async getVenues(status: "active" | "inactive" | "all" = "active") {
    if (status !== "active") requireAdmin();
    const db = readSeasonDb();
    const items = db.venues
      .filter((venue) => status === "all" || venue.status === status)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((venue) => ({ ...venue, image: venue.image ?? null }));
    return ok("Venues fetched", items as Venue[]);
  },
  async createVenue(input: VenueWrite) {
    requireAdmin();
    const db = readSeasonDb();
    const normalized = input.name
      .trim()
      .normalize("NFKC")
      .replace(/\s+/g, " ")
      .toLowerCase();
    if (
      db.venues.some(
        (venue) =>
          venue.name
            .trim()
            .normalize("NFKC")
            .replace(/\s+/g, " ")
            .toLowerCase() === normalized,
      )
    )
      fail(409, "A venue with this name already exists");
    const date = now();
    const venue: MockVenue = {
      _id: newId(),
      name: input.name.trim(),
      location: input.location?.trim() || null,
      notes: input.notes?.trim() || null,
      image: input.image ?? null,
      status: "active",
      createdAt: date,
      updatedAt: date,
    };
    db.venues.push(venue);
    commitSeasonDb(db);
    return ok("Venue created", venue as Venue);
  },
  async updateVenue(
    id: string,
    input: Partial<VenueWrite> & { status?: "active" | "inactive" },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const venue = db.venues.find((item) => item._id === id);
    if (!venue) return fail(404, "Venue not found");
    const name = input.name?.trim() ?? venue.name;
    const normalized = name
      .normalize("NFKC")
      .replace(/\s+/g, " ")
      .toLowerCase();
    if (
      db.venues.some(
        (item) =>
          item._id !== id &&
          item.name.normalize("NFKC").replace(/\s+/g, " ").toLowerCase() ===
            normalized,
      )
    )
      fail(409, "A venue with this name already exists");
    venue.name = name;
    if (input.location !== undefined)
      venue.location = input.location?.trim() || null;
    if (input.notes !== undefined) venue.notes = input.notes?.trim() || null;
    if (input.image !== undefined) venue.image = input.image;
    if (input.status !== undefined) venue.status = input.status;
    venue.updatedAt = now();
    db.matches
      .filter((match) => match.venueRef === id)
      .forEach((match) => {
        match.venue = venue.name;
      });
    commitSeasonDb(db);
    return ok("Venue updated", venue as Venue);
  },
  async deleteVenue(id: string) {
    requireAdmin();
    const db = readSeasonDb();
    if (db.matches.some((match) => match.venueRef === id))
      fail(
        409,
        "This venue is used by existing fixtures. Deactivate it instead.",
      );
    const index = db.venues.findIndex((item) => item._id === id);
    if (index < 0) return fail(404, "Venue not found");
    db.venues.splice(index, 1);
    commitSeasonDb(db);
    return ok("Venue deleted", null);
  },
  async getSeasons() {
    const db = readSeasonDb();
    return ok(
      "Seasons loaded",
      [...db.seasons]
        .sort((a, b) => b.seasonNumber - a.seasonNumber)
        .map((season) => buildMockPublicSeason(db, season)),
    );
  },
  async finalizeGroupStage(id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    if (season.status !== "active") fail(409, "Only an Active season can finalize its group stage.", "SEASON_NOT_ACTIVE");
    if (season.groupStageEnabled === false) fail(409, "Group stage is disabled for this season.", "GROUP_STAGE_DISABLED");
    if (season.isGroupStageCompleted) fail(409, "The group stage is already finalized. Reopen it before making corrections.", "GROUP_STAGE_ALREADY_COMPLETED");
    const matches = db.matches.filter((match) => match.seasonRef === id && match.stage === "group");
    if (!matches.length) fail(409, "Create the group-stage fixtures before finalizing the group stage.", "GROUP_STAGE_FINALIZATION_BLOCKED");
    const pending = matches.filter((match) => !["completed", "cancelled", "abandoned"].includes(match.status));
    if (pending.length) fail(409, "Cannot finalize the group stage while fixtures are pending: " + pending.map((match) => "Match " + match.matchNumber + " (" + match.status + ")").join(", ") + ". Complete or formally resolve every fixture first.", "GROUP_STAGE_FINALIZATION_BLOCKED");
    const unresolved = matches.filter((match) => !mockGroupFixtureResolved(match));
    if (unresolved.length) fail(409, "Every group-stage fixture must be completed or settled with an Official Result / Void committee decision before finalization. Pending, rescheduled, resumed or replay fixtures must be completed first.", "GROUP_STAGE_FINALIZATION_BLOCKED");
    const teams = db.seasonTeams.filter((team) => team.seasonRef === id);
    if (teams.some((team) => ["registered", "active"].includes(team.status) && !team.groupRef)) fail(409, "Assign every participating team to a group before finalizing the group stage.", "GROUP_STAGE_FINALIZATION_BLOCKED");
    const qualified = mockGroupQualifiers(db, season);
    const changedAt = now();
    for (const team of teams) {
      if (team.status !== "registered" && team.status !== "active") continue;
      const nextStatus = qualified.has(team._id) ? "active" : "eliminated";
      if (team.status === nextStatus) continue;
      const reason = qualified.has(team._id) ? "Group-stage finalization: qualified for knockout stage" : "Group-stage finalization: did not qualify for knockout stage";
      team.participationHistory ??= [];
      team.participationHistory.push({ fromStatus: team.status, toStatus: nextStatus, reason, changedAt });
      team.status = nextStatus;
      team.updatedAt = changedAt;
    }
    season.isGroupStageCompleted = true;
    season.updatedAt = changedAt;
    season.auctionRevision += 1;
    commitSeasonDb(db);
    return ok("Group Stage Finalized", season as unknown as Season);
  },
  async reopenGroupStage(id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    if (season.status !== "active") fail(409, "Only an Active season can reopen its group stage.", "SEASON_NOT_ACTIVE");
    if (season.groupStageEnabled === false) fail(409, "Group stage is disabled for this season.", "GROUP_STAGE_DISABLED");
    if (season.isGroupStageCompleted !== true) fail(409, "The group stage is not finalized.", "GROUP_STAGE_NOT_COMPLETED");
    const knockoutFixtures = db.matches.filter((match) => match.seasonRef === id && match.stage !== "group");
    if (knockoutFixtures.length) fail(409, "Delete all knockout fixtures before reopening the group stage so they can be recreated from corrected qualification results.", "GROUP_STAGE_REOPEN_BLOCKED");
    const changedAt = now();
    for (const team of db.seasonTeams.filter((item) => item.seasonRef === id && item.status === "eliminated")) {
      const last = team.participationHistory?.[team.participationHistory.length - 1];
      if (!last || last.toStatus !== "eliminated" || !last.reason.startsWith("Group-stage finalization:")) continue;
      team.participationHistory ??= [];
      team.participationHistory.push({ fromStatus: "eliminated", toStatus: "active", reason: "Group-stage finalization reverted by administrator", changedAt });
      team.status = "active";
      team.updatedAt = changedAt;
    }
    season.isGroupStageCompleted = false;
    season.updatedAt = changedAt;
    season.auctionRevision += 1;
    commitSeasonDb(db);
    return ok("Group Stage Reopened", season as unknown as Season);
  },
  async getSeasonOrganizerManagement(seasonId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    return ok(
      "Season Organizer Management Fetched",
      buildMockSeasonOrganizerManagement(db, season),
    );
  },

  async updateSeasonOrganizers(seasonId: string, input: SeasonOrganizersUpdateInput) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (season.status === "completed" || season.status === "archived") {
      fail(409, "Completed and archived seasons are permanently read-only", "SEASON_READ_ONLY");
    }

    const isActiveSeason = season.status === "active";
    if (isActiveSeason && (input.organizingCommittee ?? []).some((change) => change.designation !== undefined)) {
      fail(
        409,
        "Active-season committee designation edits are locked. Use the existing master designation for this season.",
        "ACTIVE_SEASON_ORGANIZERS_RESTRICTED",
      );
    }

    const clubs = season.organizingClubs ?? (season.organizingClubs = []);
    const committee = season.organizingCommittee ?? (season.organizingCommittee = []);
    const auditChanges: import("@/types/season.types").SeasonOrganizerAuditChange[] = [];

    for (const change of input.organizingClubs ?? []) {
      const target = clubs.find((item) => item.organizingClubRef === change.organizingClubRef);
      if (!target) fail(404, "The organizing club is not assigned to this season", "SEASON_ORGANIZER_NOT_ASSIGNED");
      const previousIsSelected = target.isSelected !== false;
      if (isActiveSeason && previousIsSelected !== change.isSelected) {
        auditChanges.push({
          organizerType: "club",
          organizerRef: target.organizingClubRef,
          labelSnapshot: target.clubNameSnapshot,
          previousIsSelected,
          nextIsSelected: change.isSelected,
        });
      }
      target.isSelected = change.isSelected;
    }

    for (const change of input.organizingCommittee ?? []) {
      const target = committee.find((item) => item.committeeMemberRef === change.committeeMemberRef);
      if (!target) fail(404, "The committee member is not assigned to this season", "SEASON_ORGANIZER_NOT_ASSIGNED");
      if (change.isSelected !== undefined) {
        const previousIsSelected = target.isSelected !== false;
        if (isActiveSeason && previousIsSelected !== change.isSelected) {
          auditChanges.push({
            organizerType: "committee",
            organizerRef: target.committeeMemberRef,
            labelSnapshot: target.designation,
            previousIsSelected,
            nextIsSelected: change.isSelected,
          });
        }
        target.isSelected = change.isSelected;
      }
      if (change.designation !== undefined) {
        const designation = change.designation.trim();
        if (designation.length < 2 || designation.length > 80) {
          fail(422, "Season designation must contain 2 to 80 characters", "INVALID_SEASON_ORGANIZER_DESIGNATION");
        }
        target.designation = designation;
      }
    }

    for (const masterId of input.addOrganizingClubRefs ?? []) {
      if (clubs.some((item) => item.organizingClubRef === masterId)) continue;
      const master = db.organizingClubs.find((item) => item._id === masterId && item.status === "active");
      if (!master) fail(409, "Only active organizing clubs can be added to a season", "SEASON_ORGANIZER_MASTER_INACTIVE");
      clubs.push({
        organizingClubRef: master._id,
        clubNameSnapshot: master.name,
        clubLogoSnapshot: master.logo ? { ...master.logo } : null,
        isSelected: true,
        displayOrder: master.displayOrder,
      });
      if (isActiveSeason) {
        auditChanges.push({
          organizerType: "club",
          organizerRef: master._id,
          labelSnapshot: master.name,
          previousIsSelected: false,
          nextIsSelected: true,
        });
      }
    }

    for (const masterId of input.addOrganizingCommitteeRefs ?? []) {
      if (committee.some((item) => item.committeeMemberRef === masterId)) continue;
      const master = db.organizingCommittee.find((item) => item._id === masterId && item.status === "active");
      if (!master) fail(409, "Only active committee members can be added to a season", "SEASON_ORGANIZER_MASTER_INACTIVE");
      if (committee.some((item) => item.userRef === master.userRef)) {
        fail(409, "This User is already represented in the season committee", "DUPLICATE_SEASON_ORGANIZER_USER");
      }
      const linkedUser = db.users.find((user) => user._id === master.userRef);
      if (!linkedUser) fail(409, "The committee member's linked User no longer exists", "SEASON_ORGANIZER_USER_NOT_FOUND");
      if (linkedUser.status !== "active") {
        fail(409, "Blocked Users cannot be added to a season committee", "SEASON_ORGANIZER_USER_BLOCKED");
      }
      committee.push({
        committeeMemberRef: master._id,
        userRef: master.userRef,
        designation: master.designation,
        isSelected: true,
        displayOrder: master.displayOrder,
      });
      if (isActiveSeason) {
        auditChanges.push({
          organizerType: "committee",
          organizerRef: master._id,
          labelSnapshot: master.designation,
          previousIsSelected: false,
          nextIsSelected: true,
        });
      }
    }

    if (isActiveSeason && (auditChanges.length || (input.addOrganizingClubRefs?.length ?? 0) > 0 || (input.addOrganizingCommitteeRefs?.length ?? 0) > 0)) {
      const reason = input.reason?.trim();
      if (!reason || reason.length < 3 || reason.length > 500) {
        fail(422, "A reason of 3 to 500 characters is required for active-season organizer changes", "ACTIVE_SEASON_AUDIT_REQUIRED");
      }
      const actorRef = readSession()?._id
        ?? db.users.find((user) => user.role === "admin" && user.status === "active")?._id;
      if (!actorRef) fail(401, "A valid administrator identity is required to audit this change", "ACTIVE_SEASON_AUDIT_ACTOR_REQUIRED");
      const history = season.organizerAuditHistory ?? (season.organizerAuditHistory = []);
      history.push({
        actorRef,
        reason,
        changedAt: now(),
        changes: auditChanges,
      });
    }

    clubs.sort((a, b) => a.displayOrder - b.displayOrder || a.clubNameSnapshot.localeCompare(b.clubNameSnapshot));
    committee.sort((a, b) => a.displayOrder - b.displayOrder || a.designation.localeCompare(b.designation));
    season.updatedAt = now();
    commitSeasonDb(db);
    return ok(
      "Season Organizers Updated",
      buildMockSeasonOrganizerManagement(db, season),
    );
  },

  async createSeason(input: SeasonWrite) {
    requireAdmin();
    const db = readSeasonDb();
    const normalizedName = input.name.trim().replace(/\s+/g, " ").toLowerCase();
    if (db.seasons.some((s) => s.seasonNumber === input.seasonNumber))
      fail(409, "Season number already exists");
    if (
      db.seasons.some(
        (s) =>
          s.name.trim().replace(/\s+/g, " ").toLowerCase() === normalizedName,
      )
    )
      fail(409, "Season name already exists");
    if (input.startDate && input.endDate && input.endDate < input.startDate)
      fail(422, "End date must be on or after start date");
    const knockoutStages = input.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"];
    const thirdPlaceEnabled = input.thirdPlaceMatchEnabled ?? true;
    if (!knockoutStages.length || new Set(knockoutStages).size !== knockoutStages.length || knockoutStages.some(stage => !["round_of_16", "quarter_final", "semi_final", "final"].includes(stage)) || (thirdPlaceEnabled && !knockoutStages.includes("semi_final"))) {
      fail(422, "Invalid knockout format. Select unique stages in the correct order, include Final, and enable third-place only with Semi-Final.", "INVALID_KNOCKOUT_FORMAT");
    }
    const date = now();
    const eligibleCommittee = db.organizingCommittee.filter((member) =>
      member.status === "active"
      && db.users.some((user) => user._id === member.userRef && user.status === "active"),
    );
    const organizerSnapshots = buildMockSeasonOrganizerSnapshots(db.organizingClubs, eligibleCommittee);
    const season: MockSeason = {
      _id: newId(),
      seasonNumber: input.seasonNumber,
      name: input.name.trim(),
      year: input.year,
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      timeZone: input.timeZone ?? "Asia/Kolkata",
      groupStageEnabled: input.groupStageEnabled ?? true,
      isGroupStageCompleted: false,
      knockoutQualifiersPerGroup: input.knockoutQualifiersPerGroup ?? 1,
      knockoutStages: input.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"],
      thirdPlaceMatchEnabled: input.thirdPlaceMatchEnabled ?? true,
      homeAndAwayFixtures: input.fixtureFormats ? input.fixtureFormats.groupStage === "two_leg" : input.homeAndAwayFixtures ?? false,
      fixtureFormats: input.fixtureFormats ?? { groupStage: input.homeAndAwayFixtures ? "two_leg" : "single_leg", knockoutStages: {}, thirdPlace: "single_leg" },
      status: "draft",
      auctionLifecycleStatus: "not_started",
      auctionSettings: input.auctionSettings,
      pointsRules: input.pointsRules ?? { win: 3, draw: 1, loss: 0 },
      standingsTieBreakers: normalizeSeasonTieBreakers(
        input.standingsTieBreakers,
        input.groupStageEnabled ?? true,
      ),
      organizingClubs: organizerSnapshots.organizingClubs,
      organizingCommittee: organizerSnapshots.organizingCommittee,
      matchRules: input.matchRules ?? {
        defaultMatchDurationMinutes: 30,
        extraTime: { isAllowedByDefault: false, defaultDurationMinutes: 10 },
        penaltyShootout: { isAllowedByDefault: true },
        shootoutCountsForMatchScore: false,
        shootoutCountsForPlayerGoals: false,
      },
      auctionRevision: 0,
      createdAt: date,
      updatedAt: date,
    };
    db.seasons.push(season);
    commitSeasonDb(db);
    return ok("Draft season created", season as unknown as Season);
  },
  async updateSeason(id: string, input: SeasonPatch) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    if (season.status === "completed" || season.status === "archived")
      fail(409, "Completed and archived seasons are read-only");
    if (season.status === "active")
      fail(
        409,
        "Active-season configuration requires an audited correction workflow",
      );
    const teams = db.seasonTeams.filter((st) => st.seasonRef === id);
    const lots = db.auctionLots.filter((lot) => lot.seasonRef === id);
    const matches = db.matches.filter((match) => match.seasonRef === id);
    const hasIdentityDependencies =
      teams.length > 0 ||
      lots.length > 0 ||
      matches.length > 0 ||
      db.groups.some((g) => g.seasonRef === id);
    if (
      (input.name !== undefined ||
        input.seasonNumber !== undefined ||
        input.year !== undefined) &&
      (season.status !== "draft" || hasIdentityDependencies)
    ) {
      fail(
        409,
        "Season name, edition number and year can only be changed on an empty Draft season",
      );
    }
    if (
      input.seasonNumber !== undefined &&
      db.seasons.some(
        (s) => s._id !== id && s.seasonNumber === input.seasonNumber,
      )
    )
      fail(409, "Season number already exists");
    if (input.name !== undefined) {
      const normalized = input.name.trim().replace(/\s+/g, " ").toLowerCase();
      if (
        db.seasons.some(
          (s) =>
            s._id !== id &&
            s.name.trim().replace(/\s+/g, " ").toLowerCase() === normalized,
        )
      )
        fail(409, "Season name already exists");
    }
    if (input.auctionSettings && lots.length)
      fail(
        409,
        "Auction settings are locked after the first AuctionLot is created",
      );
    if (
      (input.pointsRules ||
        input.standingsTieBreakers ||
        input.matchRules ||
        input.groupStageEnabled !== undefined ||
        input.knockoutQualifiersPerGroup !== undefined ||
        input.homeAndAwayFixtures !== undefined ||
        input.fixtureFormats !== undefined) &&
      matches.length
    ) {
      fail(
        409,
        "Points, tiebreaker, match and group-stage rules are locked after the first fixture",
      );
    }
    const effectiveStages = input.knockoutStages ?? season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"];
    const effectiveThirdPlace = input.thirdPlaceMatchEnabled ?? season.thirdPlaceMatchEnabled ?? true;
    if (!effectiveStages.length || new Set(effectiveStages).size !== effectiveStages.length || effectiveStages.some(stage => !["round_of_16", "quarter_final", "semi_final", "final"].includes(stage)) || (effectiveThirdPlace && !effectiveStages.includes("semi_final"))) {
      fail(422, "Invalid knockout format. Select unique stages in the correct order, include Final, and enable third-place only with Semi-Final.", "INVALID_KNOCKOUT_FORMAT");
    }
    const knockoutFormatChanged =
      (input.knockoutStages !== undefined && input.knockoutStages.join("|") !== (season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"]).join("|")) ||
      (input.thirdPlaceMatchEnabled !== undefined && input.thirdPlaceMatchEnabled !== (season.thirdPlaceMatchEnabled ?? true));
    if (knockoutFormatChanged && matches.some((match) => match.stage !== "group")) {
      fail(409, "Knockout format cannot be changed while knockout fixtures exist. Existing participants and results must be preserved.", "KNOCKOUT_FORMAT_LOCKED");
    }
    if (
      input.auctionSettings &&
      input.auctionSettings.seasonTeamCount < teams.length
    )
      fail(409, "Team limit cannot be lower than registered teams");
    const nextStart =
      input.startDate === undefined ? season.startDate : input.startDate;
    const nextEnd =
      input.endDate === undefined ? season.endDate : input.endDate;
    if (nextStart && nextEnd && nextEnd < nextStart)
      fail(422, "End date must be on or after start date");
    if (input.startDate !== undefined || input.endDate !== undefined) {
      const localDate = (date: string) =>
        new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
          new Date(date),
        );
      if (
        matches.some(
          (match) =>
            (nextStart && localDate(match.kickoffAt) < nextStart) ||
            (nextEnd && localDate(match.kickoffAt) > nextEnd),
        )
      ) {
        fail(409, "Season dates cannot exclude existing fixtures");
      }
    }
    const legacyMatchRules = input.matchRules as
      | (typeof input.matchRules & { groupStageDrawAllowed?: unknown })
      | undefined;
    if (
      legacyMatchRules &&
      Object.hasOwn(legacyMatchRules, "groupStageDrawAllowed")
    ) {
      fail(
        422,
        "Group Stage matches always allow draws; groupStageDrawAllowed is no longer a configurable Season rule",
        "LEGACY_MATCH_RULE_REMOVED",
      );
    }
    const { matchRules, ...seasonPatch } = input;
    const patch: SeasonPatch = { ...seasonPatch };
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.knockoutStages !== undefined) patch.knockoutStages = input.knockoutStages;
    if (input.thirdPlaceMatchEnabled !== undefined) patch.thirdPlaceMatchEnabled = input.thirdPlaceMatchEnabled;
    if (input.fixtureFormats !== undefined) { patch.fixtureFormats = input.fixtureFormats; patch.homeAndAwayFixtures = input.fixtureFormats.groupStage === "two_leg"; }
    else if (input.homeAndAwayFixtures !== undefined && !season.fixtureFormats) {
      patch.fixtureFormats = { groupStage: input.homeAndAwayFixtures ? "two_leg" : "single_leg", knockoutStages: {}, thirdPlace: "single_leg" };
    }
    if (input.auctionSettings)
      patch.auctionSettings = {
        ...season.auctionSettings,
        ...input.auctionSettings,
      };
    if (input.pointsRules)
      patch.pointsRules = { ...season.pointsRules, ...input.pointsRules };
    if (input.standingsTieBreakers !== undefined || input.groupStageEnabled !== undefined) {
      patch.standingsTieBreakers = normalizeSeasonTieBreakers(
        input.standingsTieBreakers ?? season.standingsTieBreakers,
        input.groupStageEnabled ?? season.groupStageEnabled ?? true,
      );
    }
    Object.assign(season, patch);
    if (matchRules) {
      season.matchRules = {
        ...season.matchRules,
        ...matchRules,
        extraTime: { ...season.matchRules.extraTime, ...matchRules.extraTime },
        penaltyShootout: {
          ...season.matchRules.penaltyShootout,
          ...matchRules.penaltyShootout,
        },
      };
    }
    season.updatedAt = now();
    commitSeasonDb(db);
    return ok("Season updated", season as unknown as Season);
  },
  async transitionSeason(id: string, next: "draft" | "upcoming" | "active") {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    const allowed =
      (season.status === "draft" && next === "upcoming") ||
      (season.status === "upcoming" && (next === "draft" || next === "active")) ||
      (season.status === "active" && (next === "draft" || next === "upcoming"));
    if (!allowed) fail(409, "This season lifecycle transition is not allowed");
    if (season.status === "active" && (next === "draft" || next === "upcoming")) {
      const fixtureCount = db.matches.filter((match) => match.seasonRef === id).length;
      const awardCount = (Array.isArray(db.awards) ? db.awards : []).filter((award) => award?.seasonRef === id).length;
      const terminalTeamCount = db.seasonTeams.filter(
        (team) => team.seasonRef === id && ["completed", "eliminated"].includes(team.status),
      ).length;
      const blockers = [
        ...(fixtureCount ? [`Remove all ${fixtureCount} fixture(s) and their event history before returning this season to setup.`] : []),
        ...(awardCount ? [`Remove all ${awardCount} season award record(s) before returning this season to setup.`] : []),
        ...(terminalTeamCount ? [`${terminalTeamCount} completed or eliminated team record(s) contain participation history and cannot be reset.`] : []),
      ];
      if (blockers.length) fail(409, blockers.join(" "), "SEASON_ROLLBACK_BLOCKED");
      season.isGroupStageCompleted = false;
    }
    if (next === "active" && season.auctionLifecycleStatus !== "completed")
      fail(
        409,
        "Complete the auction and validate all team rosters before activating this season.",
        "AUCTION_NOT_COMPLETED",
      );
    if (next === "upcoming" || next === "active") {
      const participants = db.seasonTeams.filter(
        (st) =>
          st.seasonRef === id &&
          !["withdrawn", "eliminated", "completed"].includes(st.status),
      );
      if (participants.length < 2)
        fail(422, "At least two participating teams are required");
      if (
        next === "active" &&
        participants.length !== season.auctionSettings.seasonTeamCount
      )
        fail(
          422,
          "Registered participating teams must exactly match the configured season team count",
          "SEASON_TEAM_COUNT_MISMATCH",
        );
      if (participants.length > season.auctionSettings.seasonTeamCount)
        fail(422, "Registered teams exceed the configured limit");
      if (season.groupStageEnabled !== false) {
        const groups = db.groups.filter((g) => g.seasonRef === id);
        const counts = new Map(groups.map((g) => [g._id, 0]));
        for (const team of participants) {
          const groupRef = team.groupRef;
          if (typeof groupRef !== "string" || !counts.has(groupRef)) {
            return fail(
              422,
              "Every participating team must be assigned to a valid season group",
            );
          }
          counts.set(groupRef, (counts.get(groupRef) ?? 0) + 1);
        }
        if (next === "active") {
          const emptyGroups = groups.filter(
            (group) => (counts.get(group._id) ?? 0) === 0,
          );
          if (emptyGroups.length) {
            const names = emptyGroups.map((group) => group.groupName);
            fail(
              422,
              "Remove unused groups before activating the season: " +
                names.join(", "),
              "SEASON_GROUPS_INCOMPLETE",
              { emptyGroups: names.join(", ") },
            );
          }
        }
        if (
          !groups.length ||
          [...counts.values()].some((count) => count > 0 && count < 2)
        ) {
          fail(
            422,
            "Every participating group must contain at least two teams",
            "SEASON_GROUPS_INCOMPLETE",
          );
        }
      }
    }
    if (
      next === "active" &&
      db.seasons.some((s) => s._id !== id && s.status === "active")
    )
      fail(409, "Another season is already Active");
    season.status = next;
    // Keep the auction lifecycle unchanged during a season status rollback.
    // The Auctions page owns explicit remove-all and reset-all actions.
    season.updatedAt = now();
    commitSeasonDb(db);
    return ok("Season status updated", season as unknown as Season);
  },
  async startSeasonAuction(id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    if (
      !["upcoming", "active"].includes(season.status) ||
      season.auctionLifecycleStatus !== "not_started"
    )
      fail(
        409,
        "Auction can only be started once in an Upcoming or Active season",
        "AUCTION_START_NOT_ALLOWED",
      );
    const teams = db.seasonTeams.filter(
      (team) =>
        team.seasonRef === id && ["registered", "active"].includes(team.status),
    );
    const currentLots = db.auctionLots.filter(
      (lot) => lot.seasonRef === id && lot.auctionStatus !== "withdrawn",
    );
    const settings = season.auctionSettings;
    const blockers: string[] = [];
    if (!Number.isInteger(settings.playersCount) || settings.playersCount < 1)
      blockers.push("Season player limit must be a positive whole number");
    if (
      !Number.isInteger(settings.seasonTeamCount) ||
      settings.seasonTeamCount < 2
    )
      blockers.push("Season team limit must be at least two teams");
    if (!Number.isInteger(settings.teamSquadSize) || settings.teamSquadSize < 1)
      blockers.push("Team squad size must be a positive whole number");
    if (
      settings.playersCount !==
      settings.seasonTeamCount * settings.teamSquadSize
    )
      blockers.push(
        "Configured playersCount must equal seasonTeamCount multiplied by teamSquadSize",
      );
    if (teams.length !== settings.seasonTeamCount)
      blockers.push(
        "Registered eligible teams must exactly match the configured season team count",
      );
    if (currentLots.length !== settings.playersCount)
      blockers.push(
        "Current non-withdrawn auction lots must exactly match the configured player count",
      );
    if (blockers.length)
      fail(
        422,
        "Cannot start auction for this season: " + blockers.join("; "),
        "AUCTION_START_BLOCKED",
      );
    season.auctionLifecycleStatus = "in_progress";
    season.auctionRevision += 1;
    season.updatedAt = now();
    commitSeasonDb(db);
    return ok("Auction started", season as unknown as Season);
  },
  async completeSeasonAuction(id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    if (
      !["upcoming", "active"].includes(season.status) ||
      season.auctionLifecycleStatus !== "in_progress"
    )
      fail(
        409,
        "Only an Upcoming or Active auction in progress can be completed",
        "AUCTION_COMPLETE_NOT_ALLOWED",
      );
    const settings = season.auctionSettings;
    // Completion validates the season's persisted team records regardless of
    // their current participation status; completed/eliminated teams retain their auction history.
    const teams = db.seasonTeams.filter(
      (team) => team.seasonRef === id && team.status !== "withdrawn",
    );
    const allLots = db.auctionLots.filter((lot) => lot.seasonRef === id);
    const lots = allLots.filter((lot) => lot.auctionStatus !== "withdrawn");
    const setupBlockers = getMockAuctionSetupBlockers(
      season.auctionSettings.seasonTeamCount,
      teams,
      season.groupStageEnabled !== false,
      db.groups
        .filter((group) => group.seasonRef === id)
        .map((group) => group._id),
    );
    const blockers: string[] = [];
    if (!Number.isFinite(settings.budgetPerTeam) || settings.budgetPerTeam < 0)
      blockers.push("Team budget setting must be zero or greater");
    if (!Number.isInteger(settings.playersCount) || settings.playersCount < 1)
      blockers.push("Season player limit must be a positive whole number");
    if (
      !Number.isInteger(settings.seasonTeamCount) ||
      settings.seasonTeamCount < 2
    )
      blockers.push("Season team limit must be at least two teams");
    if (!Number.isInteger(settings.teamSquadSize) || settings.teamSquadSize < 1)
      blockers.push("Team squad size must be a positive whole number");
    if (
      !Number.isInteger(settings.iconPlayerLimit) ||
      settings.iconPlayerLimit < 0 ||
      settings.iconPlayerLimit > settings.teamSquadSize
    )
      blockers.push(
        "Icon Player limit must be between zero and the team squad size",
      );
    if (
      !Number.isInteger(settings.goalkeeperLimit) ||
      settings.goalkeeperLimit < 0 ||
      settings.goalkeeperLimit > settings.teamSquadSize
    )
      blockers.push(
        "Goalkeeper limit must be between zero and the team squad size",
      );
    if (
      settings.playersCount !==
      settings.seasonTeamCount * settings.teamSquadSize
    )
      blockers.push(
        "Configured playersCount must equal seasonTeamCount multiplied by teamSquadSize",
      );
    blockers.push(...setupBlockers);
    if (lots.length !== settings.playersCount)
      blockers.push(
        "Current non-withdrawn auction lots must exactly match the configured player count",
      );
    if (lots.some((lot) => lot.auctionStatus === "pending"))
      blockers.push("Pending auction lots remain");
    if (lots.some((lot) => lot.auctionStatus === "unsold"))
      blockers.push("Unsold players must be assigned to a team");
    if (lots.some((lot) => lot.auctionStatus !== "sold"))
      blockers.push("Every current non-withdrawn auction lot must be Sold");
    if (
      allLots.some(
        (lot) =>
          lot.auctionStatus === "withdrawn" &&
          (!lot.seasonTeamRef || lot.purchasePrice === null || !lot.soldAt),
      )
    )
      blockers.push(
        "Withdrawn sold players must retain their original team and sale history",
      );
    for (const team of teams) {
      const roster = lots.filter(
        (lot) => lot.auctionStatus === "sold" && lot.seasonTeamRef === team._id,
      );
      if (roster.length !== settings.teamSquadSize)
        blockers.push(
          team.displayName +
            " must have exactly " +
            settings.teamSquadSize +
            " Sold players",
        );
      if (
        roster.filter((lot) => lot.isIconPlayer).length >
        settings.iconPlayerLimit
      )
        blockers.push(team.displayName + " exceeds the Icon Player limit");
      if (
        roster.filter((lot) => lot.isGoalkeeper).length >
        settings.goalkeeperLimit
      )
        blockers.push(team.displayName + " exceeds the Goalkeeper limit");
      if (
        roster.reduce((sum, lot) => sum + (lot.purchasePrice ?? 0), 0) >
        settings.budgetPerTeam
      )
        blockers.push(team.displayName + " exceeds the team auction budget");
      const jerseys = roster
        .map((lot) => lot.jerseyNo)
        .filter((number): number is number => number !== null);
      if (new Set(jerseys).size !== jerseys.length)
        blockers.push(team.displayName + " has duplicate jersey numbers");
    }
    const invalidLots = lots.filter(
      (lot) =>
        lot.auctionStatus === "sold" &&
        (!lot.seasonTeamRef ||
          !teams.some((team) => team._id === lot.seasonTeamRef)),
    );
    if (invalidLots.length)
      blockers.push(
        invalidLots.length +
          " sold auction lot(s) have invalid team assignments",
      );
    if (blockers.length)
      fail(
        422,
        "Auction completion is blocked: " + blockers.join("; "),
        "AUCTION_COMPLETION_BLOCKED",
        Object.fromEntries(
          blockers.map((message, index) => ["blocker." + (index + 1), message]),
        ),
      );
    season.auctionLifecycleStatus = "completed";
    season.auctionRevision += 1;
    season.updatedAt = now();
    commitSeasonDb(db);
    return ok("Auction completed", season as unknown as Season);
  },
  async reopenSeasonAuction(id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    if (!["upcoming", "active"].includes(season.status))
      fail(
        409,
        "Auction cannot be reopened after the season is Completed or Archived",
        "AUCTION_REOPEN_NOT_ALLOWED",
      );
    if (season.auctionLifecycleStatus !== "completed")
      fail(
        409,
        "Only a completed auction can be reopened",
        "AUCTION_NOT_COMPLETED",
      );
    season.auctionLifecycleStatus = "in_progress";
    season.auctionRevision += 1;
    season.updatedAt = now();
    commitSeasonDb(db);
    return ok("Auction reopened", season as unknown as Season);
  },
  async deletePendingAuctionLot(id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const index = db.auctionLots.findIndex((lot) => lot._id === id);
    if (index < 0) fail(404, "Auction lot not found");
    const lot = db.auctionLots[index];
    if (lot.auctionStatus !== "pending")
      fail(
        409,
        "Only pending auction lots can be removed. Sold, Unsold and Withdrawn lots are retained as auction history.",
        "LOT_DELETE_NOT_ALLOWED",
      );
    if (lot.seasonTeamRef)
      fail(
        409,
        "An auction lot assigned to a season team cannot be removed",
        "LOT_ALREADY_ASSIGNED",
      );
    const season = seasonById(db, lot.seasonRef);
    if (
      !["upcoming", "active"].includes(season.status) ||
      !["not_started", "in_progress"].includes(season.auctionLifecycleStatus)
    ) {
      fail(
        409,
        "Pending lots can only be removed before the auction is completed",
        "SEASON_NOT_AUCTION_READY",
      );
    }
    db.auctionLots.splice(index, 1);
    if (!db.auctionLots.some((item) => item.seasonRef === lot.seasonRef)) {
      season.auctionLifecycleStatus = "not_started";
    }
    season.auctionRevision += 1;
    season.updatedAt = now();
    commitSeasonDb(db);
    return ok("Pending auction lot removed", null);
  },
  async removeAllAuctionLots(seasonId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (!["draft", "upcoming"].includes(season.status))
      fail(409, "Auction lots can only be removed while the season is Draft or Upcoming. Return an Active season to Draft first.", "AUCTION_LOT_CLEANUP_BLOCKED");
    const fixtureCount = db.matches.filter((match) => match.seasonRef === seasonId).length;
    const awardCount = (Array.isArray(db.awards) ? db.awards : []).filter((award) => award?.seasonRef === seasonId).length;
    const terminalTeamCount = db.seasonTeams.filter(
      (team) => team.seasonRef === seasonId && ["completed", "eliminated"].includes(team.status),
    ).length;
    if (fixtureCount || awardCount || terminalTeamCount)
      fail(409, "Auction lots cannot be removed while fixture history, season awards or completed/eliminated team history remains.", "AUCTION_LOT_CLEANUP_BLOCKED");
    const beforeCount = db.auctionLots.filter((lot) => lot.seasonRef === seasonId).length;
    db.auctionLots = db.auctionLots.filter((lot) => lot.seasonRef !== seasonId);
    if (!db.auctionLots.some((lot) => lot.seasonRef === seasonId)) {
      season.auctionLifecycleStatus = "not_started";
    }
    season.auctionRevision += 1;
    season.updatedAt = now();
    commitSeasonDb(db);
    return ok("All auction lots removed", { deletedCount: beforeCount });
  },
  async resetAllAuctionLots(seasonId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (!["draft", "upcoming"].includes(season.status))
      fail(409, "Auction lots can only be reset while the season is Draft or Upcoming. Return an Active season to Draft first.", "AUCTION_LOT_CLEANUP_BLOCKED");
    const fixtureCount = db.matches.filter((match) => match.seasonRef === seasonId).length;
    const awardCount = (Array.isArray(db.awards) ? db.awards : []).filter((award) => award?.seasonRef === seasonId).length;
    const terminalTeamCount = db.seasonTeams.filter(
      (team) => team.seasonRef === seasonId && ["completed", "eliminated"].includes(team.status),
    ).length;
    if (fixtureCount || awardCount || terminalTeamCount)
      fail(409, "Auction lots cannot be reset while fixture history, season awards or completed/eliminated team history remains.", "AUCTION_LOT_CLEANUP_BLOCKED");
    const seasonLots = db.auctionLots.filter((lot) => lot.seasonRef === seasonId);
    const timestamp = now();
    for (const lot of seasonLots) {
      lot.auctionStatus = "pending";
      lot.purchasePrice = 0;
      lot.seasonTeamRef = null;
      lot.jerseyNo = null;
      lot.soldAt = null;
      lot.updatedAt = timestamp;
    }
    season.auctionLifecycleStatus = "not_started";
    season.auctionRevision += 1;
    season.updatedAt = timestamp;
    commitSeasonDb(db);
    return ok("All auction lots reset to Pending", { resetCount: seasonLots.length });
  },
  async completeSeason(id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    if (season.status === "completed") return ok("Season already completed", season as unknown as Season);
    if (season.status !== "active")
      fail(409, "Only an Active season can be completed");
    if (season.auctionLifecycleStatus !== "completed")
      fail(
        409,
        "The auction must be completed before completing the season.",
        "AUCTION_NOT_COMPLETED",
      );
    const matches = db.matches.filter((match) => match.seasonRef === id);
    const blockers = matches.filter((match) =>
      match.status !== "completed"
      && !((match.status === "cancelled" || match.status === "abandoned") && match.resolution?.decision === "void"),
    );
    if (blockers.length)
      fail(422, blockers.map((match) => "Match " + match.matchNumber + " is " + match.status + " and has no final resolution").join("; "));

    const invalidKnockoutVoid = matches.filter((match) => match.stage !== "group" && match.resolution?.decision === "void");
    if (invalidKnockoutVoid.length)
      fail(422, "Void resolution is only valid for group-stage matches.");

    const invalidKnockouts = matches.filter((match) =>
      match.stage !== "group"
      && match.status === "completed"
      && (!match.winnerSeasonTeamRef
        || (match.winnerSeasonTeamRef !== match.homeSeasonTeamRef && match.winnerSeasonTeamRef !== match.awaySeasonTeamRef)),
    );
    if (invalidKnockouts.length)
      fail(422, invalidKnockouts.map((match) => "Knockout match " + match.matchNumber + " has no valid winner among its participants").join("; "));

    const validFinalLosers = new Set<string>();
    for (const match of matches) {
      if (match.stage !== "final" || match.status !== "completed" || !match.winnerSeasonTeamRef) continue;
      validFinalLosers.add(match.winnerSeasonTeamRef === match.homeSeasonTeamRef ? match.awaySeasonTeamRef : match.homeSeasonTeamRef);
    }
    const mandatoryAward = (type: "champions" | "runner_up"): string | null => {
      const records = db.awards.filter((award) => award.seasonRef === id && award.awardType === type);
      if (records.length !== 1 || records[0].recipients.length !== 1) return null;
      const recipient = records[0].recipients[0];
      if (!recipient || recipient.recipientType !== "season_team" || recipient.playerRef) return null;
      const team = db.seasonTeams.find((item) => item._id === recipient.seasonTeamRef && item.seasonRef === id);
      if (!team) return null;
      const eligible = team.status === "registered" || team.status === "active" || (type === "runner_up" && validFinalLosers.has(team._id));
      return eligible ? team._id : null;
    };
    const champion = mandatoryAward("champions");
    const runnerUp = mandatoryAward("runner_up");
    if (!champion) fail(422, "Champion not assigned to one eligible participating SeasonTeam");
    if (!runnerUp) fail(422, "Runner-up not assigned to one eligible participating SeasonTeam");
    if (champion === runnerUp) fail(422, "Champion and Runner-up must be different participating teams");

    if (db.auctionLots.some((lot) => lot.seasonRef === id && lot.auctionStatus === "pending"))
      fail(422, "Pending auction lots must be resolved before completion");

    const completedAt = now();
    for (const seasonTeam of db.seasonTeams) {
      if (seasonTeam.seasonRef !== id || seasonTeam.status !== "active") continue;
      seasonTeam.participationHistory ??= [];
      seasonTeam.participationHistory.push({
        fromStatus: "active",
        toStatus: "completed",
        reason: "Season completed.",
        changedAt: completedAt,
      });
      seasonTeam.status = "completed";
      seasonTeam.updatedAt = completedAt;
    }
    season.status = "completed";
    season.updatedAt = completedAt;
    commitSeasonDb(db);
    return ok("Season completed", season as unknown as Season);
  },
  async archiveSeason(id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    if (season.status !== "completed")
      fail(409, "Only a Completed season can be archived");
    season.status = "archived";
    season.updatedAt = now();
    commitSeasonDb(db);
    return ok("Season archived", season as unknown as Season);
  },
  async deleteSeason(id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    if (season.status !== "draft")
      fail(409, "Only an empty Draft season can be deleted");
    const hasDependencies =
      db.seasonTeams.some((st) => st.seasonRef === id) ||
      db.groups.some((group) => group.seasonRef === id) ||
      db.auctionLots.some((lot) => lot.seasonRef === id) ||
      db.matches.some((match) => match.seasonRef === id);
    if (hasDependencies)
      fail(
        409,
        "This season has dependent records. No historical or dependent data will be deleted.",
      );
    db.seasons = db.seasons.filter((item) => item._id !== id);
    commitSeasonDb(db);
    return ok("Empty Draft season deleted", null);
  },
  async getSeasonTeams(id: string) {
    const db = readSeasonDb();
    seasonById(db, id);
    return ok(
      "Season teams loaded",
      db.seasonTeams
        .filter((st) => st.seasonRef === id)
        .map((st) => populatedSeasonTeam(db, st)),
    );
  },
  async registerSeasonTeams(id: string, teamIds: string[]) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, id);
    if (!["draft", "upcoming"].includes(season.status))
      fail(409, "SeasonTeam registration is frozen after activation");
    const existing = db.seasonTeams.filter((st) => st.seasonRef === id);
    if (new Set(teamIds).size !== teamIds.length)
      fail(409, "A team can only be registered once in a season");
    const known = new Set(existing.map((st) => st.teamRef));
    if (teamIds.some((teamId) => known.has(teamId)))
      fail(409, "One or more teams are already registered in this season");
    if (
      existing.length + teamIds.length >
      season.auctionSettings.seasonTeamCount
    )
      fail(422, "Season team limit exceeded");
    const alreadyAssigned = new Set(existing.flatMap((team) => team.managerRefs));
    const additions = teamIds.map((teamId) => {
      const team = teamById(db, teamId);
      if (team.status !== "active") fail(422, "Selected team is not active");
      if (!db.teams.some((item) => item._id === teamId)) db.teams.push({ ...team, logo: null, poster: null });
      const defaultManagerIds = db.managers
        .filter((manager) => manager.status === "active" && manager.defaultTeamRef === teamId && !alreadyAssigned.has(manager._id))
        .map((manager) => manager._id);
      defaultManagerIds.forEach((managerId) => alreadyAssigned.add(managerId));
      return {
        _id: newId(), seasonRef: id, teamRef: teamId, displayName: team.name,
        logoSnapshot: null, groupRef: null, managerRefs: defaultManagerIds,
        status: "registered" as const, createdAt: now(), updatedAt: now(),
      };
    });
    db.seasonTeams.push(...additions);
    commitSeasonDb(db);
    return ok(
      "Season teams registered",
      additions.map((st) => populatedSeasonTeam(db, st)),
    );
  },
  async updateSeasonTeam(
    id: string,
    input: { groupId?: string | null; managerIds?: string[] },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const team = db.seasonTeams.find((st) => st._id === id);
    if (!team) return fail(404, "SeasonTeam not found");
    const season = seasonById(db, team.seasonRef);
    if (["completed", "archived"].includes(season.status))
      fail(409, "Closed season participation is read-only");
    if (input.groupId !== undefined) {
      if (input.groupId !== null && season.groupStageEnabled === false)
        fail(409, "Group assignment is disabled for this season");
      if (!["draft", "upcoming"].includes(season.status))
        fail(409, "Group assignment is frozen after activation");
      if (db.matches.some((match) => match.seasonRef === season._id))
        fail(409, "Group assignment is locked after fixtures exist");
      if (
        input.groupId &&
        !db.groups.some(
          (group) =>
            group._id === input.groupId && group.seasonRef === season._id,
        )
      )
        fail(422, "Group must belong to the same season");
      team.groupRef = input.groupId ?? null;
    }
    if (input.managerIds !== undefined) {
      if (new Set(input.managerIds).size !== input.managerIds.length) {
        fail(422, "Management Personnel must not be duplicated");
      }
      const allExist = input.managerIds.every((managerId) => db.managers.some((manager) => manager._id === managerId));
      if (!allExist) fail(422, "Every assignment must reference an existing Management Personnel profile");
      const newlyAssignedIds = input.managerIds.filter((managerId) => !team.managerRefs.includes(managerId));
      const activeNew = newlyAssignedIds.every((managerId) =>
        db.managers.some((manager) => manager._id === managerId && manager.status === "active"),
      );
      if (!activeNew) fail(422, "New assignments must use active Management Personnel; existing inactive personnel may remain assigned");
      const conflictingTeam = db.seasonTeams.find((other) =>
        other.seasonRef === season._id && other._id !== team._id &&
        input.managerIds!.some((managerId) => other.managerRefs.includes(managerId)),
      );
      if (conflictingTeam) fail(409, "A person can only be assigned to one team in a season. Use Transfer to move an existing assignment.");
      const primaryDb = readPrimaryDb();
      for (const managerId of newlyAssignedIds) {
        const master = primaryDb.managers.find((manager) => manager._id === managerId);
        if (!master || master.status !== "active") fail(422, "Only active Management Personnel can be assigned");
        master.defaultTeamRef = team.teamRef;
        const seasonProfile = db.managers.find((manager) => manager._id === managerId);
        if (seasonProfile) seasonProfile.defaultTeamRef = team.teamRef;
      }
      team.managerRefs = [...input.managerIds];
      commitPrimaryDb(primaryDb);
    }
    team.updatedAt = now();
    commitSeasonDb(db);
    return ok("SeasonTeam updated", populatedSeasonTeam(db, team));
  },
  async updateSeasonTeamJerseyNumbers(
    seasonId: string,
    seasonTeamId: string,
    input: { items: SeasonTeamJerseyNumberChange[] },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (!["upcoming", "active"].includes(season.status)) {
      fail(409, "Jersey numbers can only be managed before a season is completed or archived", "SEASON_JERSEY_MANAGEMENT_CLOSED");
    }
    const team = db.seasonTeams.find((item) => item._id === seasonTeamId && item.seasonRef === seasonId);
    if (!team) fail(404, "Season team not found in this season", "SEASON_TEAM_NOT_FOUND");

    const currentLots = db.auctionLots.filter((lot) =>
      lot.seasonRef === seasonId && lot.seasonTeamRef === seasonTeamId && lot.auctionStatus === "sold",
    );
    const submittedIds = input.items.map((item) => item.auctionLotId);
    const currentIds = new Set(currentLots.map((lot) => lot._id));
    if (
      new Set(submittedIds).size !== submittedIds.length ||
      submittedIds.length !== currentIds.size ||
      submittedIds.some((lotId) => !currentIds.has(lotId))
    ) {
      fail(409, "The current squad changed. Refresh the team details page and try again.", "SEASON_TEAM_SQUAD_CHANGED");
    }

    const numbers = input.items.flatMap((item) => item.jerseyNo === null ? [] : [item.jerseyNo]);
    if (input.items.some((item) => item.jerseyNo !== null &&
      (!Number.isInteger(item.jerseyNo) || item.jerseyNo < 1 || item.jerseyNo > 99))) {
      fail(422, "Jersey numbers must be whole numbers between 1 and 99", "INVALID_SEASON_TEAM_JERSEY_NUMBERS");
    }
    if (new Set(numbers).size !== numbers.length) {
      fail(422, "Each player in a team must have a unique jersey number", "INVALID_SEASON_TEAM_JERSEY_NUMBERS");
    }

    const lotsById = new Map(currentLots.map((lot) => [lot._id, lot]));
    for (const item of input.items) {
      const lot = lotsById.get(item.auctionLotId);
      if (!lot) fail(409, "The current squad changed. Refresh the team details page and try again.", "SEASON_TEAM_SQUAD_CHANGED");
      lot.jerseyNo = item.jerseyNo;
      lot.updatedAt = now();
    }
    season.auctionRevision += 1;
    season.updatedAt = now();
    commitSeasonDb(db);
    return ok("Season team jersey numbers updated", { updatedCount: input.items.length });
  },
  async transferSeasonTeamManager(seasonId: string, destinationSeasonTeamId: string, input: { managerId: string; sourceSeasonTeamId: string }) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (["completed", "archived"].includes(season.status)) fail(409, "Closed season personnel assignments are read-only");
    if (input.sourceSeasonTeamId === destinationSeasonTeamId) fail(422, "Choose a different destination team");
    const source = db.seasonTeams.find((item) => item._id === input.sourceSeasonTeamId && item.seasonRef === seasonId);
    const destination = db.seasonTeams.find((item) => item._id === destinationSeasonTeamId && item.seasonRef === seasonId);
    if (!source || !destination) fail(422, "Source and destination must both belong to this season");
    const assignedTeams = db.seasonTeams.filter((item) => item.seasonRef === seasonId && item.managerRefs.includes(input.managerId));
    if (assignedTeams.length !== 1 || assignedTeams[0]._id !== source._id) fail(409, "The person must be assigned only to the selected source team");
    const masterDb = readPrimaryDb();
    const master = masterDb.managers.find((manager) => manager._id === input.managerId);
    const seasonProfile = db.managers.find((manager) => manager._id === input.managerId);
    if (!master || !seasonProfile || master.status !== "active" || seasonProfile.status !== "active") {
      fail(422, "Only active Management Personnel can be transferred");
    }
    if (destination.managerRefs.includes(input.managerId)) fail(409, "This person is already assigned to the destination team");
    source.managerRefs = source.managerRefs.filter((managerId) => managerId !== input.managerId);
    destination.managerRefs = [...destination.managerRefs, input.managerId];
    master.defaultTeamRef = destination.teamRef;
    seasonProfile.defaultTeamRef = destination.teamRef;
    commitPrimaryDb(masterDb);
    commitSeasonDb(db);
    return ok("Management Personnel transferred", populatedSeasonTeam(db, destination));
  },
  async removeSeasonTeam(seasonId: string, id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (!["draft", "upcoming"].includes(season.status))
      fail(
        409,
        "SeasonTeam registrations can only be removed before activation",
      );
    const team = db.seasonTeams.find(
      (st) => st._id === id && st.seasonRef === seasonId,
    );
    if (!team) return fail(404, "SeasonTeam not found");
    if (
      db.auctionLots.some(
        (lot) => lot.seasonRef === seasonId && lot.seasonTeamRef === id,
      ) ||
      db.matches.some(
        (match) =>
          match.seasonRef === seasonId &&
          (match.homeSeasonTeamRef === id || match.awaySeasonTeamRef === id),
      )
    ) {
      fail(
        409,
        "This SeasonTeam has auction or fixture history and cannot be hard-deleted",
      );
    }
    db.seasonTeams = db.seasonTeams.filter((st) => st._id !== id);
    commitSeasonDb(db);
    return ok("Unused registration removed", null);
  },
  async recallSeasonTeam(seasonId: string, id: string, reason: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (season.status !== "active")
      fail(
        409,
        "A withdrawn team can only be recalled during an Active season",
      );
    const team = db.seasonTeams.find(
      (st) => st._id === id && st.seasonRef === seasonId,
    );
    if (!team) return fail(404, "SeasonTeam not found");
    if (team.status !== "withdrawn")
      fail(409, "Only a withdrawn SeasonTeam can be recalled");
    const normalizedReason = reason.trim();
    if (normalizedReason.length < 3 || normalizedReason.length > 500)
      fail(422, "Provide a recall reason between 3 and 500 characters");
    const related = db.matches.filter(
      (match) =>
        match.seasonRef === seasonId &&
        (match.homeSeasonTeamRef === id || match.awaySeasonTeamRef === id),
    );
    const blockers = related.filter((match) => {
      if (match.status === "completed") return false;
      if (match.status === "cancelled")
        return !match.resolutionHistory?.some(
          (entry) =>
            entry.status === "cancelled" &&
            entry.reason.trim().length >= 3 &&
            Boolean(entry.decidedAt),
        );
      return true;
    });
    if (blockers.length)
      fail(409, "Resolve every fixture before recalling this team");
    team.status = "active";
    team.participationHistory ??= [];
    team.participationHistory.push({
      fromStatus: "withdrawn",
      toStatus: "active",
      reason: normalizedReason,
      changedAt: now(),
    });
    team.updatedAt = now();
    commitSeasonDb(db);
    return ok("Season team reinstated", populatedSeasonTeam(db, team));
  },
  async withdrawSeasonTeam(seasonId: string, id: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (season.status !== "active")
      fail(
        409,
        "Controlled withdrawal is available only during an Active season",
      );
    const team = db.seasonTeams.find(
      (st) => st._id === id && st.seasonRef === seasonId,
    );
    if (!team) return fail(404, "SeasonTeam not found");
    if (!["registered", "active"].includes(team.status))
      fail(409, "Only a registered or active SeasonTeam can be withdrawn");
    const teamMatches = db.matches.filter(
      (match) =>
        match.seasonRef === seasonId &&
        (match.homeSeasonTeamRef === id || match.awaySeasonTeamRef === id),
    );
    const blockers = teamMatches.flatMap((match) => {
      if (match.status === "completed") return [];
      if (match.status === "live")
        return ["Match " + match.matchNumber + " is live"];
      if (match.status === "scheduled" || match.status === "postponed")
        return [
          "Match " +
            match.matchNumber +
            " is " +
            match.status +
            " and must be resolved first",
        ];
      if (match.status === "cancelled" || match.status === "abandoned") {
        const audited = match.resolutionHistory?.some(
          (entry) =>
            entry.status === match.status &&
            entry.reason.trim().length >= 3 &&
            Boolean(entry.decidedAt),
        );
        return audited
          ? []
          : [
              "Match " +
                match.matchNumber +
                " is " +
                match.status +
                " without an audited resolution reason",
            ];
      }
      return [
        "Match " +
          match.matchNumber +
          " has an unsupported status: " +
          match.status,
      ];
    });
    if (blockers.length) fail(409, blockers.join("; "));
    const previousStatus = team.status;
    team.status = "withdrawn";
    team.participationHistory ??= [];
    team.participationHistory.push({
      fromStatus: previousStatus,
      toStatus: "withdrawn",
      reason: "Withdrawn by tournament administrator",
      changedAt: now(),
    });
    team.updatedAt = now();
    commitSeasonDb(db);
    return ok(
      "SeasonTeam withdrawn; history preserved",
      populatedSeasonTeam(db, team),
    );
  },
  async createSeasonGroup(
    seasonId: string,
    input: { groupName: string; displayOrder?: number },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (
      !["draft", "upcoming"].includes(season.status) ||
      db.matches.some((match) => match.seasonRef === seasonId)
    )
      fail(409, "Groups can only be created before fixtures exist");
    if (season.groupStageEnabled === false)
      fail(409, "Groups are not enabled for this season");
    if (!db.seasonTeams.some((team) => team.seasonRef === seasonId))
      fail(409, "Register participating SeasonTeams before creating groups");
    const groupName = input.groupName.trim();
    if (!groupName || groupName.length > 40)
      fail(422, "Group name must contain 1 to 40 characters");
    const displayOrder = input.displayOrder ?? 0;
    if (
      !Number.isInteger(displayOrder) ||
      displayOrder < 0 ||
      displayOrder > 1000
    )
      fail(422, "Display order must be a whole number between 0 and 1000");
    const normalized = groupName.replace(/\s+/g, " ").toLocaleLowerCase("en");
    if (
      db.groups.some(
        (group) =>
          group.seasonRef === seasonId &&
          group.groupName
            .trim()
            .replace(/\s+/g, " ")
            .toLocaleLowerCase("en") === normalized,
      )
    )
      fail(409, "Group name already exists in this season");
    const group = {
      _id: newId(),
      seasonRef: seasonId,
      groupName,
      displayOrder,
      createdAt: now(),
      updatedAt: now(),
    };
    db.groups.push(group);
    commitSeasonDb(db);
    return ok("Season group created", group);
  },
  async updateSeasonGroup(
    seasonId: string,
    groupId: string,
    input: { groupName?: string; displayOrder?: number },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (
      !["draft", "upcoming"].includes(season.status) ||
      db.matches.some((match) => match.seasonRef === seasonId)
    )
      fail(409, "Groups are locked after fixtures exist");
    if (season.groupStageEnabled === false)
      fail(409, "Groups are not enabled for this season");
    if (input.groupName === undefined && input.displayOrder === undefined)
      fail(422, "At least one group field is required");
    if (
      input.displayOrder !== undefined &&
      (!Number.isInteger(input.displayOrder) ||
        input.displayOrder < 0 ||
        input.displayOrder > 1000)
    )
      fail(422, "Display order must be a whole number between 0 and 1000");
    const group = db.groups.find(
      (item) => item._id === groupId && item.seasonRef === seasonId,
    );
    if (!group) return fail(404, "Group not found");
    if (input.groupName !== undefined) {
      const groupName = input.groupName.trim();
      if (!groupName || groupName.length > 40)
        fail(422, "Group name must contain 1 to 40 characters");
      const normalized = groupName.replace(/\s+/g, " ").toLocaleLowerCase("en");
      if (
        db.groups.some(
          (item) =>
            item._id !== groupId &&
            item.seasonRef === seasonId &&
            item.groupName
              .trim()
              .replace(/\s+/g, " ")
              .toLocaleLowerCase("en") === normalized,
        )
      )
        fail(409, "Group name already exists in this season");
      group.groupName = groupName;
    }
    if (input.displayOrder !== undefined)
      group.displayOrder = input.displayOrder;
    group.updatedAt = now();
    commitSeasonDb(db);
    return ok("Group updated", group);
  },
  async deleteSeasonGroup(seasonId: string, groupId: string) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    if (!["draft", "upcoming"].includes(season.status))
      fail(409, "Groups can only be deleted before activation");
    if (season.groupStageEnabled === false)
      fail(409, "Groups are not enabled for this season");
    const group = db.groups.find(
      (item) => item._id === groupId && item.seasonRef === seasonId,
    );
    if (!group) return fail(404, "Group not found");
    const assignedSeasonTeamIds = new Set(
      db.seasonTeams
        .filter((st) => st.seasonRef === seasonId && st.groupRef === groupId)
        .map((st) => st._id),
    );
    if (assignedSeasonTeamIds.size)
      fail(
        409,
        "Remove all team assignments from this group before deleting it",
      );
    if (
      db.matches.some((match) => {
        if (match.seasonRef !== seasonId) return false;
        return (
          match.groupRef === groupId ||
          assignedSeasonTeamIds.has(match.homeSeasonTeamRef) ||
          assignedSeasonTeamIds.has(match.awaySeasonTeamRef)
        );
      })
    ) {
      fail(
        409,
        "Fixtures reference this group or one of its assigned teams and must be preserved",
      );
    }
    db.groups = db.groups.filter((item) => item._id !== groupId);
    commitSeasonDb(db);
    return ok("Unused group deleted", null);
  },
  async getAuctionSummary(id: string) {
    const db = readSeasonDb();
    return ok("Auction summary loaded", summaryFor(db, seasonById(db, id)));
  },
  async getAuctionLots(query: AuctionLotsQuery) {
    const db = readSeasonDb();
    seasonById(db, query.seasonId);
    let lots = db.auctionLots.filter((lot) => lot.seasonRef === query.seasonId);
    if (query.seasonTeamId)
      lots = lots.filter((lot) => lot.seasonTeamRef === query.seasonTeamId);
    if (query.playerPosition)
      lots = lots.filter((lot) => lot.playerPosition === query.playerPosition);
    if (query.auctionStatus)
      lots = lots.filter((lot) => lot.auctionStatus === query.auctionStatus);
    if (query.isIconPlayer !== undefined)
      lots = lots.filter((lot) => lot.isIconPlayer === query.isIconPlayer);
    if (query.isGoalkeeper !== undefined)
      lots = lots.filter((lot) => lot.isGoalkeeper === query.isGoalkeeper);
    if (query.playerName) {
      const needle = query.playerName.toLowerCase();
      lots = lots.filter((lot) =>
        playerById(db, lot.playerRef).name.toLowerCase().includes(needle),
      );
    }
    lots.sort((a, b) => (a.lotNumber ?? 0) - (b.lotNumber ?? 0));
    const total = lots.length;
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const start = (page - 1) * limit;
    return {
      success: true,
      message: "Auction lots loaded",
      data: lots
        .slice(start, start + limit)
        .map((lot) => populatedLot(db, lot)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  },
  async nominatePlayer(input: {
    seasonId: string;
    playerId: string;
    playerPosition: MockAuctionLot["playerPosition"];
    isIconPlayer: boolean;
    isGoalkeeper?: boolean;
  }) {
    requireAdmin();
    const db = readSeasonDb();
    const season = seasonById(db, input.seasonId);
    if (
      !["upcoming", "active"].includes(season.status) ||
      !["not_started", "in_progress"].includes(season.auctionLifecycleStatus)
    )
      fail(
        409,
        "Auction nominations are available only before or during an Upcoming or Active season auction.",
        "SEASON_NOT_AUCTION_READY",
      );
    if (season.status === "completed" || season.status === "archived")
      fail(409, "Auction is closed for this season");
    const player = playerById(db, input.playerId);
    const isGoalkeeper = input.playerPosition === "goalkeeper";
    if (input.isGoalkeeper !== undefined && input.isGoalkeeper !== isGoalkeeper)
      fail(
        422,
        "Goalkeeper designation must match the selected Goalkeeper position.",
        "GOALKEEPER_POSITION_MISMATCH",
      );
    if (player.status !== "active")
      fail(422, "Only active players can be nominated");
    if (
      db.auctionLots.some(
        (lot) => lot.seasonRef === season._id && lot.playerRef === player._id,
      )
    )
      fail(409, "This player has already been nominated in this season");
    const seasonLots = db.auctionLots.filter(
      (lot) =>
        lot.seasonRef === season._id && lot.auctionStatus !== "withdrawn",
    );
    if (seasonLots.length >= season.auctionSettings.playersCount)
      fail(422, "Season player nomination limit reached");
    const date = now();
    const lot: MockAuctionLot = {
      _id: newId(),
      seasonRef: season._id,
      seasonTeamRef: null,
      playerRef: player._id,
      lotNumber: seasonLots.length + 1,
      auctionStatus: "pending",
      purchasePrice: null,
      playerPosition: input.playerPosition,
      isIconPlayer: input.isIconPlayer,
      isGoalkeeper,
      jerseyNo: null,
      nominatedAt: date,
      soldAt: null,
      createdAt: date,
      updatedAt: date,
    };
    db.auctionLots.push(lot);
    season.auctionRevision += 1;
    commitSeasonDb(db);
    return ok("Player nominated", populatedLot(db, lot));
  },
  async sellAuctionLot(
    id: string,
    input: {
      seasonTeamId: string;
      purchasePrice: number;
    },
  ) {
    requireAdmin();
    const db = readSeasonDb();
    const lot = db.auctionLots.find((item) => item._id === id);
    if (!lot) return fail(404, "Auction lot not found");
    const season = seasonById(db, lot.seasonRef);
    if (
      !["upcoming", "active"].includes(season.status) ||
      season.auctionLifecycleStatus !== "in_progress"
    )
      fail(
        409,
        "Auction sales are available only while an Upcoming or Active season auction is in progress.",
        "SEASON_NOT_AUCTION_READY",
      );
    if (season.status === "completed" || season.status === "archived")
      fail(409, "Auction is closed for this season");
    if (lot.auctionStatus !== "pending")
      fail(409, "Only pending lots can be sold");
    const st = db.seasonTeams.find(
      (item) =>
        item._id === input.seasonTeamId && item.seasonRef === lot.seasonRef,
    );
    if (!st || !["registered", "active"].includes(st.status))
      return fail(
        422,
        "Winning team must be an eligible participating team in the same season",
      );
    if (!Number.isFinite(input.purchasePrice) || input.purchasePrice < 0)
      fail(422, "Purchase price must be zero or greater");
    const existing = soldLots(db, lot.seasonRef, st._id);
    const settings = season.auctionSettings;
    const spent = existing.reduce(
      (sum, item) => sum + (item.purchasePrice ?? 0),
      0,
    );
    if (existing.length >= settings.teamSquadSize)
      fail(422, "Team squad size limit reached for this team");
    if (spent + input.purchasePrice > settings.budgetPerTeam)
      fail(422, "Team auction budget exceeded");
    if (
      lot.isIconPlayer &&
      existing.filter((item) => item.isIconPlayer).length >=
        settings.iconPlayerLimit
    )
      fail(422, "Icon player limit reached");
    if (
      lot.isGoalkeeper &&
      existing.filter((item) => item.isGoalkeeper).length >=
        settings.goalkeeperLimit
    )
      fail(422, "Goalkeeper limit reached");
    const date = now();
    lot.seasonTeamRef = st._id;
    lot.auctionStatus = "sold";
    lot.purchasePrice = input.purchasePrice;
    lot.jerseyNo = null;
    lot.soldAt = date;
    lot.updatedAt = date;
    season.auctionRevision += 1;
    commitSeasonDb(db);
    return ok("Auction sale completed", populatedLot(db, lot));
  },
  async updateAuctionLot(id: string, input: UpdateAuctionLotInput) {
    requireAdmin();
    const db = readSeasonDb();
    const lot = db.auctionLots.find((item) => item._id === id);
    if (!lot) return fail(404, "Auction lot not found");
    const season = seasonById(db, lot.seasonRef);
    const previousStatus = lot.auctionStatus;
    const pendingPreparationEdit =
      season.auctionLifecycleStatus === "not_started" &&
      previousStatus === "pending" &&
      input.auctionStatus === "pending";
    if (
      !["upcoming", "active"].includes(season.status) ||
      (season.auctionLifecycleStatus !== "in_progress" &&
        !pendingPreparationEdit)
    ) {
      fail(
        409,
        "Before the auction starts, only Pending lot details can be edited. Start the auction to record sales or change lot status.",
        "SEASON_NOT_AUCTION_READY",
      );
    }
    if (previousStatus === "withdrawn")
      fail(
        409,
        "Withdrawn auction lots are historical records and cannot be changed again.",
        "LOT_WITHDRAWN_READ_ONLY",
      );
    if (input.auctionStatus === "withdrawn" && previousStatus !== "sold")
      fail(
        409,
        "Only a Sold player can be marked Withdrawn.",
        "LOT_WITHDRAWAL_NOT_ALLOWED",
      );
    if (
      previousStatus === "sold" &&
      (input.auctionStatus === "pending" || input.auctionStatus === "unsold")
    ) {
      const hasFixtures = db.matches.some(
        (match) =>
          match.seasonRef === lot.seasonRef &&
          (match.homeSeasonTeamRef === lot.seasonTeamRef ||
            match.awaySeasonTeamRef === lot.seasonTeamRef),
      );
      if (hasFixtures)
        fail(
          409,
          "A Sold player cannot be reset to Pending or Unsold after the team has fixtures. Mark the player Withdrawn to preserve history.",
          "LOT_HAS_FIXTURES",
        );
    }

    const nextPosition = input.playerPosition ?? lot.playerPosition;
    const nextIconStatus = input.isIconPlayer ?? lot.isIconPlayer;
    const nextGoalkeeperStatus = nextPosition === "goalkeeper";
    if (
      input.isGoalkeeper !== undefined &&
      input.isGoalkeeper !== nextGoalkeeperStatus
    )
      fail(
        422,
        "Goalkeeper designation must match the selected Goalkeeper position.",
        "GOALKEEPER_POSITION_MISMATCH",
      );
    if (input.auctionStatus === "sold") {
      const selectedSeasonTeamId =
        input.seasonTeamId ??
        (lot.auctionStatus === "sold" ? lot.seasonTeamRef : null);
      const purchasePrice =
        input.purchasePrice ??
        (lot.auctionStatus === "sold" ? lot.purchasePrice : null);
      if (!selectedSeasonTeamId)
        return fail(
          422,
          "A sold lot must have a season team and purchase price",
        );
      if (purchasePrice === null || purchasePrice === undefined)
        return fail(
          422,
          "A sold lot must have a season team and purchase price",
        );
      if (!Number.isFinite(purchasePrice) || purchasePrice < 0)
        return fail(422, "Purchase price must be zero or greater");

      const seasonTeam = db.seasonTeams.find(
        (item) =>
          item._id === selectedSeasonTeamId && item.seasonRef === lot.seasonRef,
      );
      if (!seasonTeam)
        return fail(422, "Select an eligible team registered in this season");
      if (
        ["withdrawn", "eliminated", "completed"].includes(seasonTeam.status)
      ) {
        return fail(422, "Select an eligible team registered in this season");
      }
      const player = playerById(db, lot.playerRef);
      if (player.status !== "active")
        fail(409, "Only active players can be assigned to a team");

      const existing = soldLots(db, lot.seasonRef, seasonTeam._id).filter(
        (item) => item._id !== lot._id,
      );
      const settings = season.auctionSettings;
      const spent = existing.reduce(
        (sum, item) => sum + (item.purchasePrice ?? 0),
        0,
      );
      if (existing.length >= settings.teamSquadSize)
        fail(
          422,
          "Team squad size limit reached for " + seasonTeam.displayName,
        );
      if (spent + purchasePrice > settings.budgetPerTeam)
        fail(422, "Team auction budget exceeded");
      if (
        nextIconStatus &&
        existing.filter((item) => item.isIconPlayer).length >=
          settings.iconPlayerLimit
      ) {
        fail(422, "Icon player limit reached");
      }
      if (
        nextGoalkeeperStatus &&
        existing.filter((item) => item.isGoalkeeper).length >=
          settings.goalkeeperLimit
      ) {
        fail(422, "Goalkeeper limit reached");
      }

      const sameSeasonTeam = lot.auctionStatus === "sold" && lot.seasonTeamRef === seasonTeam._id;
      lot.auctionStatus = "sold";
      lot.seasonTeamRef = seasonTeam._id;
      lot.purchasePrice = purchasePrice;
      if (!sameSeasonTeam) lot.jerseyNo = null;
      lot.soldAt = previousStatus === "sold" && lot.soldAt ? lot.soldAt : now();
    } else {
      lot.auctionStatus = input.auctionStatus;
      if (input.auctionStatus !== "withdrawn") {
        lot.seasonTeamRef = null;
        lot.purchasePrice = null;
        lot.jerseyNo = null;
        lot.soldAt = null;
      } else {
        season.auctionLifecycleStatus = "in_progress";
      }
    }

    lot.playerPosition = nextPosition;
    lot.isIconPlayer = nextIconStatus;
    lot.isGoalkeeper = nextGoalkeeperStatus;
    lot.updatedAt = now();
    season.auctionRevision += 1;
    commitSeasonDb(db);
    return ok("Auction lot updated", populatedLot(db, lot));
  },
  async updateAuctionLotStatus(
    id: string,
    auctionStatus: "pending" | "unsold" | "withdrawn",
  ) {
    return this.updateAuctionLot(id, { auctionStatus });
  },
  async getSeasonTeamDashboard(teamId: string, seasonId: string) {
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    const team = teamById(db, teamId);
    const st =
      db.seasonTeams.find(
        (item) => item.seasonRef === seasonId && item.teamRef === teamId,
      ) ?? null;
    const emptyStats = {
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsScored: 0,
      goalsConceded: 0,
      goalDifference: 0,
      cleanSheets: 0,
      topScorer: null,
      topScorers: [],
    };
    if (!st)
      return ok("Team season dashboard loaded", {
        participates: false,
        season: seasonBrief(season),
        team: {
          _id: team._id,
          name: team.name,
          logo: team.logo,
        },
        seasonTeam: null,
        managers: [],
        squad: [],
        stats: emptyStats,
        recentFixtures: [],
        upcomingFixtures: [],
        manOfTheMatchAwards: [],
      } as unknown as SeasonTeamDashboard);
    const { points: groupStagePoints, ...stats } = teamRecord(
      db,
      seasonId,
      st._id,
    );
    void groupStagePoints;
    const squad = db.auctionLots
      .filter(
        (lot) =>
          lot.seasonRef === seasonId &&
          lot.seasonTeamRef === st._id &&
          ["sold", "withdrawn"].includes(lot.auctionStatus),
      )
      .map((lot) => {
        const player = playerById(db, lot.playerRef);
        return {
          auctionLotId: lot._id,
          player: {
            _id: player._id,
            name: player.name,
            profilePic: player.profilePic,
          },
          position: lot.playerPosition,
          jerseyNo: lot.jerseyNo,
          purchasePrice: lot.purchasePrice,
          isIconPlayer: lot.isIconPlayer,
          isGoalkeeper: lot.isGoalkeeper,
          auctionStatus: lot.auctionStatus,
        };
      });
    const related = db.matches.filter(
      (m) =>
        m.seasonRef === seasonId &&
        (m.homeSeasonTeamRef === st._id || m.awaySeasonTeamRef === st._id),
    );
    const manOfTheMatchAwards = related.flatMap((match) => {
      const award = match.manOfTheMatch;
      if (match.status !== "completed" || !award || award.seasonTeamRef !== st._id) return [];
      const player = db.players.find((item) => item._id === award.playerRef);
      const opponentId = match.homeSeasonTeamRef === st._id ? match.awaySeasonTeamRef : match.homeSeasonTeamRef;
      const opponentSeasonTeam = db.seasonTeams.find((item) => item._id === opponentId);
      return player ? [{
        _id: match._id,
        matchNumber: match.matchNumber,
        stage: match.stage,
        kickoffAt: match.kickoffAt,
        season: seasonBrief(season),
        team: teamBrief(db, st),
        opponent: opponentSeasonTeam ? teamBrief(db, opponentSeasonTeam) : null,
        player: { _id: player._id, name: player.name, profilePic: player.profilePic },
      }] : [];
    }).sort((a, b) => b.kickoffAt.localeCompare(a.kickoffAt));
    const recentFixtures = related
      .filter((m) => m.status === "completed")
      .sort((a, b) => b.kickoffAt.localeCompare(a.kickoffAt))
      .slice(0, 5)
      .map((m) => fixture(db, m));
    const upcomingFixtures = related
      .filter((m) => m.status === "scheduled" || m.status === "live")
      .sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt))
      .slice(0, 5)
      .map((m) => fixture(db, m));
    const managersForTeam = st.managerRefs
      .map((id) => db.managers.find((m) => m._id === id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => ({
        _id: m._id,
        name: m.name,
        role: m.role,
        profilePic: m.profilePic,
      }));
    return ok("Team season dashboard loaded", {
      participates: true,
      season: seasonBrief(season),
      team: {
        _id: team._id,
        name: team.name,
        logo: team.logo,
      },
      seasonTeam: teamBrief(db, st),
      managers: managersForTeam,
      squad,
      stats,
      recentFixtures,
      upcomingFixtures,
      manOfTheMatchAwards,
    } as SeasonTeamDashboard);
  },
  async getPlayerHistory(playerId: string) {
    const db = readSeasonDb();
    const player = playerById(db, playerId);
    const orderedLots = db.auctionLots
      .filter((lot) => lot.playerRef === playerId)
      .sort((a, b) => {
        const aSeason = seasonById(db, a.seasonRef).seasonNumber;
        const bSeason = seasonById(db, b.seasonRef).seasonNumber;
        return aSeason - bSeason;
      });
    const currentSeason = db.seasons.find((s) => s.status === "active") ?? null;
    const mapHistory = (lot: MockAuctionLot) => {
      const season = seasonById(db, lot.seasonRef);
      const st = lot.seasonTeamRef
        ? (db.seasonTeams.find((item) => item._id === lot.seasonTeamRef) ??
          null)
        : null;
      return {
        season: seasonBrief(season),
        status: lot.auctionStatus,
        team: st ? teamBrief(db, st) : null,
        position: lot.playerPosition,
        jerseyNo: lot.jerseyNo,
        purchasePrice: lot.purchasePrice,
        isIconPlayer: lot.isIconPlayer,
        isGoalkeeper: lot.isGoalkeeper,
        soldAt: lot.soldAt,
      };
    };
    const goalCounts = new Map<string, number>();
    for (const match of db.matches)
      if (match.status === "completed" && match.resolution?.decision !== "official_result" && match.resolution?.decision !== "void")
        for (const goal of match.goals) {
          if (goal.goalType === "normal" && goal.scorerPlayerRef === playerId)
            goalCounts.set(
              match.seasonRef,
              (goalCounts.get(match.seasonRef) ?? 0) + 1,
            );
        }
    const goalHistory = db.seasons
      .filter((s) => goalCounts.has(s._id))
      .sort((a, b) => a.seasonNumber - b.seasonNumber)
      .map((s) => ({ season: seasonBrief(s), goals: goalCounts.get(s._id)! }));
    const manOfTheMatchAwards = db.matches.flatMap((match) => {
      const award = match.manOfTheMatch;
      if (match.status !== "completed" || !award || award.playerRef !== playerId) return [];
      const season = db.seasons.find((item) => item._id === match.seasonRef);
      const seasonTeam = db.seasonTeams.find((item) => item._id === award.seasonTeamRef);
      const opponentId = match.homeSeasonTeamRef === award.seasonTeamRef ? match.awaySeasonTeamRef : match.homeSeasonTeamRef;
      const opponentSeasonTeam = db.seasonTeams.find((item) => item._id === opponentId);
      return season && seasonTeam ? [{
        _id: match._id,
        matchNumber: match.matchNumber,
        stage: match.stage,
        kickoffAt: match.kickoffAt,
        season: seasonBrief(season),
        team: teamBrief(db, seasonTeam),
        opponent: opponentSeasonTeam ? teamBrief(db, opponentSeasonTeam) : null,
        player: { _id: player._id, name: player.name, profilePic: player.profilePic },
      }] : [];
    }).sort((a, b) => b.kickoffAt.localeCompare(a.kickoffAt));
    const currentLot = currentSeason
      ? orderedLots.find(
          (lot) =>
            lot.seasonRef === currentSeason._id && lot.auctionStatus === "sold",
        )
      : undefined;
    const currentSt = currentLot?.seasonTeamRef
      ? db.seasonTeams.find((st) => st._id === currentLot.seasonTeamRef)
      : null;
    return ok("Player history loaded", {
      player: {
        _id: player._id,
        name: player.name,
        mobile: player.mobile,
        email: player.email,
        dateOfBirth: player.dateOfBirth,
        profilePic: player.profilePic,
        status: player.status,
      },
      currentSeason: currentSeason ? seasonBrief(currentSeason) : null,
      currentSeasonTeam:
        currentLot && currentSt
          ? {
              seasonTeamId: currentSt._id,
              team: teamBrief(db, currentSt),
              position: currentLot.playerPosition,
              jerseyNo: currentLot.jerseyNo,
              purchasePrice: currentLot.purchasePrice,
              isIconPlayer: currentLot.isIconPlayer,
              isGoalkeeper: currentLot.isGoalkeeper,
            }
          : null,
      auctionHistory: orderedLots.map(mapHistory),
      teamMovementHistory: orderedLots
        .filter(
          (lot) =>
            lot.auctionStatus === "sold" || lot.auctionStatus === "withdrawn",
        )
        .map(mapHistory),
      goalHistory,
      totalNormalGoals: [...goalCounts.values()].reduce(
        (sum, count) => sum + count,
        0,
      ),
      manOfTheMatchAwards,
    } as PlayerHistory);
  },
  async getHeadToHead(teamAId: string, teamBId: string, page = 1, limit = 10) {
    const db = readSeasonDb();
    if (!/^[a-f\d]{24}$/i.test(teamAId) || !/^[a-f\d]{24}$/i.test(teamBId)) {
      fail(400, "Enter two valid permanent Team IDs", "INVALID_ID");
    }
    if (teamAId.toLowerCase() === teamBId.toLowerCase()) {
      fail(422, "Choose two different permanent teams", "HEAD_TO_HEAD_TEAMS_MUST_DIFFER");
    }
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
      fail(400, "Invalid Head-to-Head pagination values", "INVALID_PAGINATION");
    }
    const teamA = teamById(db, teamAId);
    const teamB = teamById(db, teamBId);
    const calculated = calculateMockHeadToHead(db, teamA, teamB);
    const offset = (page - 1) * limit;
    const result: HeadToHeadResponse = {
      teams: calculated.teams,
      completeness: calculated.completeness,
      summary: calculated.summary,
      recentMeetings: calculated.recentMeetings,
      overallRecentForm: calculated.overallRecentForm,
      seasonBreakdown: calculated.seasonBreakdown,
      history: {
        items: calculated.allHistory.slice(offset, offset + limit),
        pagination: {
          page,
          limit,
          total: calculated.allHistory.length,
          totalPages: Math.ceil(calculated.allHistory.length / limit),
        },
      },
    };
    return ok("Head-to-Head comparison fetched", result);
  },
  async getSeasonStandings(seasonId: string) {
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    return ok("Season standings loaded", {
      season: seasonBrief(season),
      groups: groupStandings(db, season),
      disciplineRankings: buildMockDisciplineRankings(db, season),
    });
  },
  async getSeasonTopScorers(seasonId: string) {
    const db = readSeasonDb();
    const season = seasonById(db, seasonId);
    const counts = new Map<string, number>();
    const playerTeams = new Map<string, string>();
    for (const match of db.matches) {
      if (
        match.seasonRef !== seasonId ||
        (match.status !== "completed" && match.status !== "live" && match.resolution?.decision !== "official_result") ||
        match.resolution?.decision === "void"
      )
        continue;
      for (const goal of match.goals) {
        if (goal.goalType !== "normal" || !goal.scorerPlayerRef) continue;
        counts.set(
          goal.scorerPlayerRef,
          (counts.get(goal.scorerPlayerRef) ?? 0) + 1,
        );
        if (goal.playerSeasonTeamRef)
          playerTeams.set(goal.scorerPlayerRef, goal.playerSeasonTeamRef);
      }
    }
    const rows = [...counts.entries()]
      .map(([playerId, goals]) => {
        const player = playerById(db, playerId);
        const lot = db.auctionLots.find(
          (item) =>
            item.seasonRef === seasonId &&
            item.playerRef === playerId &&
            item.auctionStatus === "sold",
        );
        const seasonTeamId =
          playerTeams.get(playerId) ?? lot?.seasonTeamRef ?? null;
        const seasonTeam = seasonTeamId
          ? (db.seasonTeams.find(
              (item) =>
                item._id === seasonTeamId && item.seasonRef === seasonId,
            ) ?? null)
          : null;
        const position = lot?.playerPosition ?? null;
        return {
          rank: 0,
          player: {
            _id: player._id,
            name: player.name,
            profilePic: player.profilePic,
          },
          team: seasonTeam ? teamBrief(db, seasonTeam) : null,
          position,
          jerseyNo: lot?.jerseyNo ?? null,
          goals,
        };
      })
      .sort(
        (a, b) =>
          b.goals - a.goals || a.player.name.localeCompare(b.player.name),
      );
    let currentRank = 0;
    let previousGoals = -1;
    rows.forEach((row, index) => {
      if (row.goals !== previousGoals) {
        currentRank = index + 1;
        previousGoals = row.goals;
      }
      row.rank = currentRank;
    });
    return ok("Season top scorers loaded", {
      season: seasonBrief(season),
      items: rows,
    });
  },
};
