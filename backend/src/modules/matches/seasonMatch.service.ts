import { getFixtureGroupReadinessBlockers } from "./seasonMatch.readiness.js";
import { Types } from "mongoose";
import { getKnockoutStageTeamAssignmentConflict, getPairFixtureError, isActiveFixtureVenue, resolveFixtureTieBreakingRulesForStage } from "./seasonMatch.fixtureRules.js";
import { getFixtureLegFormat, calculateKnockoutTieAggregate, getKnockoutTieDecidingWinner } from "./seasonMatch.knockoutTieRules.js";
import { getSeasonFixtureFormats } from "../seasons/season.types.js";
import { getScoreboardScore } from "./seasonMatch.scoreboardRules.js";
import { getMissingMatchNumbers } from "./seasonMatch.listing.js";
import { hasRecordedMatchIncidents } from "./seasonMatch.deletion.js";
import {
  assertStageMatchesResolved,
  groupStageQualifiers,
  qualifiedTeamsForStage,
} from "./seasonMatch.qualification.js";
import { getKnockoutLoserToEliminate, knockoutEliminationReason } from "./seasonMatch.eliminationRules.js";
import { getTossDecisionEligibility } from "./seasonMatch.tossRules.js";
import { getMatchResolutionEligibility } from "./seasonMatch.resolutionRules.js";
import { assertMatchInterruptionAllowed } from "./seasonMatch.interruptionRules.js";
import {
  isKickoffWithinSeasonDateWindow,
} from "../seasons/season.rules.js";
import {
  assertPenaltyShootoutScore,
  assertPenaltyShootoutCanBeCompleted,
  calculateCompletedMatchWinner,
} from "./seasonMatch.completionRules.js";
import { assertMatchStatusTransition } from "./seasonMatch.statusRules.js";
import { getTimedPeriodForPhase, getLastAvailablePeriodIndex, assertClockCorrectionDoesNotRegressCompletedPeriods, MATCH_TIMED_PERIODS, MATCH_PERIOD_CLOCK_KEYS, resolveMatchEventTiming, stopTimedPeriodClock, startTimedPeriodClock, assertClockCorrectionDoesNotPrecedeRecordedEvents, assertTimedPeriodMayEnd, assertPhaseCorrectionPeriodsComplete, assertPhaseCorrectionIsRollback, resetElapsedPeriodsAfterPhaseCorrection, getClockElapsedSeconds, type MatchPhaseAction, type MatchEventTimingInput } from "./seasonMatch.engine.js";
import { assertPhaseTransitionAllowed, getRegularFullTimeOutcome, getExtraTimeOutcome } from "./seasonMatch.phaseRules.js";
import { AppError } from "../../shared/errors/appError.js";
import type { PaginatedResult } from "../../shared/types/common.types.js";
import type { SeasonMatchRepository } from "./seasonMatch.repository.js";
import type { IPredictionScoringSync } from "../predictions/prediction.interfaces.js";
import type { ISeasonMatchService } from "./seasonMatch.interfaces.js";
import type {
  CreateSeasonMatchDto,
  UpdateSeasonMatchDto,
  SeasonMatchQueryDto,
  SeasonGoalDto,
  SeasonMatchCardDto,
  OnFieldPenaltyEventDto,
  SeasonOnFieldPenaltyEventResponseDto,
  SeasonMatchCardResponseDto,
  CreateShootoutKickDto,
  UpdateShootoutKickDto,
  SeasonMatchResponseDto,
  SeasonMatchScoreboardDto,
  SeasonGoalResponseDto,
  SeasonMatchTeamDto,
  SeasonMatchPlayerDto,
  MatchAuditSnapshotDto,
} from "./seasonMatch.dto.js";
import type {
  SeasonMatchFields,
  SeasonMatchEntity,
  PopulatedSeasonMatch,
  PopulatedSeasonGoal,
  PopulatedSeasonMatchCard,
  PopulatedSeasonOnFieldPenalty,
  SeasonMatchCardFields,
  SeasonOnFieldPenaltyFields,
  SeasonShootoutKick,
  MatchAuditHistoryEntry,
  MatchAuditAction,
  MatchAuditSnapshot,
  MatchEventAuditHistoryEntry,
  MatchEventAuditValue,
  SeasonGoalFields,
  MatchClock,
  MatchTimedPeriod,
} from "./seasonMatch.types.js";

export class SeasonMatchService implements ISeasonMatchService {
  constructor(
    private readonly _seasonMatchRepo: SeasonMatchRepository,
    private readonly _predictionScoringService?: IPredictionScoringSync,
  ) {}

  private async syncPredictionScoring(matchId: string): Promise<void> {
    try {
      await this._predictionScoringService?.recalculateMatch(matchId);
    } catch (error) {
      // Match lifecycle writes are already committed. Settlement failures are repaired
      // on prediction standings/results reads and must not turn a successful match
      // operation into a misleading request failure.
      console.error("[PREDICTION_SCORE_SYNC_FAILED]", { matchId, error });
    }
  }
  async list(
    seasonId: string,
    query: SeasonMatchQueryDto,
  ): Promise<PaginatedResult<SeasonMatchResponseDto>> {
    this.id(seasonId, "season");
    const filter: import("./seasonMatch.types.js").SeasonMatchListFilter = {
      seasonRef: new Types.ObjectId(seasonId),
    };
    if (query.stage) filter.stage = query.stage;
    if (query.groupRef !== undefined)
      filter.groupRef = query.groupRef
        ? new Types.ObjectId(query.groupRef)
        : null;
    if (query.status) filter.status = query.status;
    if (query.dateFrom || query.dateTo)
      filter.kickoffAt = {
        ...(query.dateFrom ? { $gte: query.dateFrom } : {}),
        ...(query.dateTo ? { $lte: query.dateTo } : {}),
      };

    const clauses: Array<{
      $or: Array<
        Partial<import("./seasonMatch.types.js").SeasonMatchListFilter>
      >;
    }> = [];
    if (query.seasonTeamRef) {
      const teamId = new Types.ObjectId(query.seasonTeamRef);
      clauses.push({
        $or: [{ homeSeasonTeamRef: teamId }, { awaySeasonTeamRef: teamId }],
      });
    }
    if (query.search) {
      const search = query.search.trim();
      const conditions: Array<
        Partial<import("./seasonMatch.types.js").SeasonMatchListFilter>
      > = [];
      const numberMatch = search.match(/\d+/)?.[0];
      if (numberMatch) conditions.push({ matchNumber: Number(numberMatch) });
      const matchingTeams = await this._seasonMatchRepo.findSeasonTeamIdsByName(
        seasonId,
        search,
      );
      if (matchingTeams.length)
        conditions.push(
          { homeSeasonTeamRef: { $in: matchingTeams } },
          { awaySeasonTeamRef: { $in: matchingTeams } },
        );
      if (!conditions.length)
        return {
          items: [],
          pagination: {
            page: query.page,
            limit: query.limit,
            total: 0,
            totalPages: 0,
          },
        };
      clauses.push({ $or: conditions });
    }
    if (clauses.length === 1) filter.$or = clauses[0].$or;
    else if (clauses.length > 1) filter.$and = clauses;

    const sortBy = query.sortBy ?? "matchNumber";
    const shouldReportMissingNumbers = !query.stage
      && query.groupRef === undefined
      && !query.status
      && !query.dateFrom
      && !query.dateTo
      && !query.seasonTeamRef
      && !query.search;
    const [result, seasonMatchNumbers] = await Promise.all([
      this._seasonMatchRepo.find(filter, query.page, query.limit, sortBy),
      shouldReportMissingNumbers
        ? this._seasonMatchRepo.findMatchNumbersForSeason(seasonId)
        : Promise.resolve(null),
    ]);
    return {
      items: result.items.map((m) => this.map(m)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / query.limit),
        ...(seasonMatchNumbers !== null
          ? { missingMatchNumbers: getMissingMatchNumbers(seasonMatchNumbers) }
          : {}),
      },
    };
  }
  async get(id: string): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    const m = await this._seasonMatchRepo.findPopulatedById(id);
    if (!m) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    const response = this.map(m);
    const resolutionEligibility = await this.getResolutionEligibility(id);
    let aggregateScore: { homeScore: number; awayScore: number } | null = null;
    if (m.tieRef && m.legNumber === 2) {
      const legs = await this._seasonMatchRepo.findByTieRef(String(m.seasonRef), String(m.tieRef));
      const aggregate = calculateKnockoutTieAggregate(legs.map(leg =>
        String(leg._id) === String(m._id) ? { ...leg, status: "completed" } : leg,
      ));
      if (aggregate) aggregateScore = { homeScore: aggregate.homeScore, awayScore: aggregate.awayScore };
    } else if (m.tieRef && m.legNumber === 1 && m.status === "completed") {
      const legs = await this._seasonMatchRepo.findByTieRef(String(m.seasonRef), String(m.tieRef));
      const aggregate = calculateKnockoutTieAggregate(legs);
      if (aggregate) aggregateScore = { homeScore: aggregate.homeScore, awayScore: aggregate.awayScore };
    }
    return {
      ...response,
      tossEligible: resolutionEligibility.toss.eligible,
      aggregateScore,
      resolutionEligibility,
    };
  }
  async getScoreboard(id: string): Promise<SeasonMatchScoreboardDto> {
    this.id(id, "match");
    const match = await this._seasonMatchRepo.findScoreboardById(id);
    if (!match) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    const serverNow = new Date();
    const score = getScoreboardScore(match);
    const mapPlayer = (value: Types.ObjectId | { _id: Types.ObjectId; name: string } | null) => {
      if (!value) return null;
      if (value instanceof Types.ObjectId) return String(value);
      return { _id: String(value._id), name: value.name, profilePic: null };
    };
    return {
      status: match.status,
      phase: match.phase,
      actualStartedAt: match.actualStartedAt?.toISOString() ?? null,
      matchDurationMinutes: match.matchDurationMinutes,
      tieBreakingRules: {
        extraTime: { ...match.tieBreakingRules.extraTime },
        penaltyShootout: { ...match.tieBreakingRules.penaltyShootout },
      },
      clock: {
        isRunning: match.clock.isRunning,
        clockStartedAt: match.clock.clockStartedAt?.toISOString() ?? null,
        periodElapsedSecondsByPeriod: { ...match.clock.periodElapsedSecondsByPeriod },
      },
      elapsedSeconds: getClockElapsedSeconds(match, serverNow),
      serverNow: serverNow.toISOString(),
      score,
      goals: match.goals.map((goal) => ({
        _id: String(goal._id),
        scoringSeasonTeamRef: String(goal.scoringSeasonTeamRef),
        scorerPlayerRef: mapPlayer(goal.scorerPlayerRef),
        playerSeasonTeamRef: goal.playerSeasonTeamRef ? String(goal.playerSeasonTeamRef) : null,
        goalType: goal.goalType,
        isPenalty: goal.isPenalty ?? false,
        period: goal.period ?? null,
        minute: goal.minute ?? null,
        addedMinutes: goal.addedMinutes ?? 0,
        createdAt: (goal.createdAt ?? match.createdAt).toISOString(),
      })),
      onFieldPenaltyEvents: (match.onFieldPenaltyEvents ?? []).map((event) => ({
        _id: String(event._id),
        seasonTeamRef: String(event.seasonTeamRef),
        playerRef: mapPlayer(event.playerRef)!,
        result: event.result,
        period: event.period ?? null,
        minute: event.minute ?? null,
        addedMinutes: event.addedMinutes ?? 0,
        createdAt: (event.createdAt ?? match.createdAt).toISOString(),
        updatedAt: (event.updatedAt ?? event.createdAt ?? match.createdAt).toISOString(),
      })),
      cards: (match.cards ?? []).map((card) => ({
        _id: String(card._id),
        seasonTeamRef: String(card.seasonTeamRef),
        playerRef: mapPlayer(card.playerRef)!,
        cardType: card.cardType,
        period: card.period ?? null,
        minute: card.minute ?? null,
        addedMinutes: card.addedMinutes ?? 0,
        createdAt: (card.createdAt ?? match.createdAt).toISOString(),
      })),
      penaltyShootout: match.penaltyShootout ? {
        status: match.penaltyShootout.status,
        homeTeamScore: match.penaltyShootout.homeTeamScore,
        awayTeamScore: match.penaltyShootout.awayTeamScore,
        kicks: match.penaltyShootout.kicks.map((kick, index) => {
          const createdAt = kick.createdAt ?? match.createdAt;
          return { _id: String(kick._id), sequence: kick.sequence ?? index + 1,
            seasonTeamRef: String(kick.seasonTeamRef), playerRef: String(kick.playerRef), result: kick.result,
            createdAt: createdAt.toISOString(), updatedAt: (kick.updatedAt ?? createdAt).toISOString() };
        }),
      } : null,
      winnerSeasonTeamRef: match.winnerSeasonTeamRef ? String(match.winnerSeasonTeamRef) : null,
      resolution: match.resolution ? {
        decision: match.resolution.decision,
        reason: match.resolution.reason,
        decidedAt: match.resolution.decidedAt?.toISOString() ?? null,
        decidedBy: match.resolution.decidedBy ? String(match.resolution.decidedBy) : null,
        officialResult: match.resolution.officialResult ? { ...match.resolution.officialResult } : null,
        scheduledAt: match.resolution.scheduledAt?.toISOString() ?? null,
      } : null,
      tossDecision: match.tossDecision ? {
        decision: "toss",
        winnerSeasonTeamRef: String(match.tossDecision.winnerSeasonTeamRef),
        reason: match.tossDecision.reason,
        decidedAt: match.tossDecision.decidedAt.toISOString(),
        decidedBy: String(match.tossDecision.decidedBy),
      } : null,
    };
  }

  async getResolutionEligibility(id: string): Promise<import("./seasonMatch.resolutionRules.js").SeasonMatchResolutionEligibility> {
    this.id(id, "match");
    const match = await this.getExisting(id);
    let score = this.score(match);
    let tossBlockReason: string | null = null;

    if (match.tieRef) {
      if (match.legNumber !== 2) {
        tossBlockReason = "Toss is available only after the second leg of a two-legged knockout tie.";
      } else {
        const legs = await this._seasonMatchRepo.findByTieRef(String(match.seasonRef), String(match.tieRef));
        const aggregate = calculateKnockoutTieAggregate(legs.map(leg =>
          String(leg._id) === String(match._id) ? { ...leg, status: "completed" } : leg,
        ));
        if (!aggregate?.isComplete) {
          tossBlockReason = "Complete both legs of this knockout tie before using Toss.";
        } else {
          score = { homeScore: aggregate.homeScore, awayScore: aggregate.awayScore };
        }
      }
    }

    const eligibility = getMatchResolutionEligibility(match, score);
    return tossBlockReason
      ? { ...eligibility, toss: { eligible: false, reason: tossBlockReason } }
      : eligibility;
  }
  private requireActor(actor?: string): Types.ObjectId {
    if (!actor || !Types.ObjectId.isValid(actor)) {
      throw new AppError("An authenticated administrator is required for this Match operation.", 401, "UNAUTHENTICATED");
    }
    return new Types.ObjectId(actor);
  }

  private auditSnapshot(match: SeasonMatchEntity): MatchAuditSnapshot {
    return {
      status: match.status,
      phase: match.phase,
      actualStartedAt: match.actualStartedAt,
      clock: {
        isRunning: match.clock.isRunning,
        clockStartedAt: match.clock.clockStartedAt,
        periodElapsedSecondsByPeriod: { ...match.clock.periodElapsedSecondsByPeriod },
      },
      tieBreakingRules: {
        extraTime: { ...match.tieBreakingRules.extraTime },
        penaltyShootout: { ...match.tieBreakingRules.penaltyShootout },
      },
      kickoffAt: match.kickoffAt,
      winnerSeasonTeamRef: match.winnerSeasonTeamRef,
      penaltyShootout: match.penaltyShootout ? {
        ...match.penaltyShootout,
        kicks: match.penaltyShootout.kicks.map(kick => ({ ...kick })),
      } : null,
      score: match.resolution?.decision === "official_result" && match.resolution.officialResult ? { homeScore: match.resolution.officialResult.homeScore, awayScore: match.resolution.officialResult.awayScore } : this.score(match),
      officialResult: match.resolution?.decision === "official_result" ? match.resolution.officialResult : null,
      resolution: match.resolution ? { ...match.resolution } : null,
      tossDecision: match.tossDecision ? { ...match.tossDecision } : null,
    };
  }

  private async persistOperation(
    match: SeasonMatchEntity,
    set: Partial<SeasonMatchFields>,
    action: MatchAuditAction,
    actor: string | undefined,
    reason: string | null = null,
    serializeSeasonStart = false,
    requireAuctionCompleted = false,
    pauseMetadata?: { code: import("./seasonMatch.types.js").MatchPauseReason; category: import("./seasonMatch.types.js").MatchPauseCategory; details: string | null },
    seasonTeamStatusChanges?: Array<{ seasonTeamId: string; reason: string }>,
  ): Promise<SeasonMatchResponseDto> {
    const actorRef = this.requireActor(actor);
    const timestamp = new Date();
    const previousValue = this.auditSnapshot(match);
    const nextValue = this.auditSnapshot({ ...match, ...set });
    const entry: MatchAuditHistoryEntry = {
      action,
      actor: actorRef,
      timestamp,
      previousValue,
      newValue: nextValue,
      reason,
      ...(pauseMetadata ? {
        pauseReasonCode: pauseMetadata.code,
        pauseReasonCategory: pauseMetadata.category,
        pauseDetails: pauseMetadata.details,
      } : {}),
    };
    const saved = await this._seasonMatchRepo.applyOperationalUpdate(
      String(match._id),
      match.updatedAt,
      set,
      entry,
      { serializeSeasonStart, requireAuctionCompleted, seasonTeamStatusChanges },
    );
    if (!saved) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    await this.syncPredictionScoring(String(match._id));
    const populated = await this._seasonMatchRepo.findPopulatedById(String(match._id));
    if (!populated) throw new AppError("Updated Match could not be retrieved.", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  private async requireWritableSeason(match: SeasonMatchEntity): Promise<void> {
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (season.status !== "active") {
      throw new AppError("Completed or Archived Seasons are read-only.", 409, "SEASON_WRITE_LOCKED");
    }
  }

  private async requireMatchAndActiveSeason(id: string): Promise<SeasonMatchEntity> {
    const match = await this.getExisting(id);
    if (match.status === "completed" || match.status === "cancelled" || match.status === "abandoned") {
      throw new AppError("This Match is terminal. Use the audited correction workflow where permitted.", 409, "MATCH_TERMINAL");
    }
    await this.requireWritableSeason(match);
    return match;
  }

  async startMatch(id: string, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    if (match.status !== "scheduled" || match.actualStartedAt || match.phase !== null) {
      throw new AppError("Only a not-yet-started Scheduled Match can be started. Duplicate kickoff actions are rejected.", 409, "MATCH_START_NOT_ALLOWED");
    }
    if (match.clock.isRunning || match.clock.clockStartedAt) {
      throw new AppError("A scheduled Match cannot already have a running clock segment.", 409, "MATCH_CLOCK_INVALID");
    }
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season || season.status !== "active") {
      throw new AppError("A Match can only start while its Season is Active.", 409, "SEASON_NOT_ACTIVE");
    }
    if (!match.tieBreakingRules || (match.stage === "group" && (match.tieBreakingRules.extraTime.isAllowed || match.tieBreakingRules.penaltyShootout.isAllowed))) {
      throw new AppError("The saved tie-breaking rules are invalid for this fixture.", 409, "MATCH_TIE_BREAKING_RULES_INVALID");
    }
    const now = new Date();
    const clock = startTimedPeriodClock(match.clock, "first_half", now);
    return this.persistOperation(match, {
      status: "live",
      actualStartedAt: now,
      phase: "first_half",
      clock,
      winnerSeasonTeamRef: null,
    }, "start_match", actor, null, true);
  }

  async pauseClock(id: string, input: import("./seasonMatch.dto.js").PauseMatchClockDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.requireMatchAndActiveSeason(id);
    if (match.status !== "live") throw new AppError("Only a Live Match clock can be paused.", 409, "MATCH_NOT_LIVE");
    if (!match.clock.isRunning) throw new AppError("The Match clock is already paused.", 409, "MATCH_CLOCK_NOT_RUNNING");
    const definitions: Record<import("./seasonMatch.types.js").MatchPauseReason, { label: string; category: import("./seasonMatch.types.js").MatchPauseCategory }> = {"player_injury":{"label":"Player Injury","category":"medical"},"serious_injury":{"label":"Serious Injury","category":"medical"},"medical_emergency":{"label":"Medical Emergency","category":"medical"},"heavy_rain":{"label":"Heavy Rain","category":"weather_ground"},"lightning_thunderstorm":{"label":"Lightning / Thunderstorm","category":"weather_ground"},"strong_wind":{"label":"Strong Wind","category":"weather_ground"},"poor_ground_conditions":{"label":"Poor Ground Conditions","category":"weather_ground"},"floodlight_failure":{"label":"Floodlight Failure","category":"weather_ground"},"player_fight":{"label":"Player Fight","category":"players_team_fights"},"fight_between_teams":{"label":"Fight Between Teams","category":"players_team_fights"},"argument_between_players":{"label":"Argument Between Players","category":"players_team_fights"},"fight_involving_substitutes_or_officials":{"label":"Fight Involving Substitutes or Officials","category":"players_team_fights"},"goal_controversy":{"label":"Goal Controversy","category":"referee_decisions_disputes"},"offside_controversy":{"label":"Offside Controversy","category":"referee_decisions_disputes"},"penalty_decision_dispute":{"label":"Penalty Decision Dispute","category":"referee_decisions_disputes"},"referee_decision_dispute":{"label":"Referee Decision Dispute","category":"referee_decisions_disputes"},"crowd_disturbance":{"label":"Crowd Disturbance","category":"discipline_security"},"spectator_entered_ground":{"label":"Spectator Entered the Ground","category":"discipline_security"},"security_issue":{"label":"Security Issue","category":"discipline_security"},"referee_consultation":{"label":"Referee Consultation","category":"officials_equipment"},"player_equipment_issue":{"label":"Player Equipment Issue","category":"officials_equipment"},"goal_net_issue":{"label":"Goal / Net Issue","category":"officials_equipment"},"technical_issue":{"label":"Technical Issue","category":"officials_equipment"},"other":{"label":"Other Reason","category":"other"}};
    const selected = definitions[input.reason];
    if (!selected) throw new AppError("Choose a valid pause reason.", 422, "MATCH_PAUSE_REASON_REQUIRED");
    const details = input.details?.trim();
    if (details && (details.length < 3 || details.length > 200)) throw new AppError("Pause details must contain 3 to 200 characters.", 422, "MATCH_PAUSE_DETAILS_INVALID");
    if (input.reason === "other" && !details) throw new AppError("Please describe the reason when Other Reason is selected.", 422, "MATCH_PAUSE_DETAILS_REQUIRED");
    const clock = stopTimedPeriodClock(match, new Date());
    return this.persistOperation(
      match,
      { clock },
      "pause_clock",
      actor,
      selected.label + (details ? " — " + details : ""),
      false,
      false,
      { code: input.reason, category: selected.category, details: details || null },
    );
  }

  async undoAccidentalStart(id: string, input: import("./seasonMatch.dto.js").UndoAccidentalStartDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.requireMatchAndActiveSeason(id);
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) throw new AppError("A correction reason is required.", 422, "MATCH_AUDIT_REASON_REQUIRED");
    const hasRecordedEvent = (match.goals?.length ?? 0) > 0 || (match.cards?.length ?? 0) > 0 || (match.eventAuditHistory ?? []).some((entry) => entry.eventType === "goal" || entry.eventType === "card");
    const hasShootoutHistory = match.penaltyShootout !== null || (match.auditHistory ?? []).some((entry) => entry.action === "shootout_update" || entry.newValue.phase === "penalty_shootout" || entry.newValue.phase === "penalty_shootout_completed");
    const hasAdvancedPhase = (match.auditHistory ?? []).some((entry) => entry.action === "phase_transition" || entry.action === "phase_correction");
    const hasLaterClockProgress = match.clock.periodElapsedSecondsByPeriod.secondHalf > 0 || match.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf > 0 || match.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf > 0;
    const onlyInitialStartStatus = (match.statusHistory ?? []).length === 1 && match.statusHistory?.[0]?.fromStatus === "scheduled" && match.statusHistory?.[0]?.toStatus === "live";
    if (match.status !== "live" || !match.actualStartedAt || match.phase !== "first_half" || match.clock.isRunning || match.clock.clockStartedAt || hasRecordedEvent || hasShootoutHistory || hasAdvancedPhase || hasLaterClockProgress || !onlyInitialStartStatus) {
      throw new AppError("Undo Start is only available for an accidental kickoff that is still in the initial First Half, with the clock stopped and no match events, shootout activity or later-period progress.", 409, "MATCH_START_UNDO_NOT_ALLOWED");
    }
    const clock: MatchClock = { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } };
    return this.persistOperation(match, { status: "scheduled", actualStartedAt: null, phase: null, clock, winnerSeasonTeamRef: null }, "undo_start", actor, reason, true);
  }

  async resumeClock(id: string, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.requireMatchAndActiveSeason(id);
    if (match.status !== "live") throw new AppError("Only a Live Match clock can be resumed.", 409, "MATCH_NOT_LIVE");
    if (match.clock.isRunning) throw new AppError("The Match clock is already running.", 409, "MATCH_CLOCK_ALREADY_RUNNING");
    const clock = startTimedPeriodClock(match.clock, match.phase, new Date());
    return this.persistOperation(match, { clock }, "resume_clock", actor);
  }

  async transitionPhase(id: string, action: MatchPhaseAction, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.requireMatchAndActiveSeason(id);
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season || !season.matchRules) throw new AppError("Season match rules are unavailable.", 409, "SEASON_RULES_UNAVAILABLE");
    const score = this.score(match);
    if (match.tieRef && match.legNumber === 1 && ["start_extra_time", "extra_time_half_time", "start_extra_time_second_half", "end_extra_time", "start_penalty_shootout", "complete_penalty_shootout"].includes(action)) {
      throw new AppError("Extra Time and Penalty Shootout are available only after the second leg of a two-legged knockout tie.", 409, "FIRST_LEG_DECIDING_STAGE_NOT_ALLOWED");
    }
    const phaseTieLegs = match.tieRef ? await this._seasonMatchRepo.findByTieRef(String(match.seasonRef), String(match.tieRef)) : [];
    const phaseTieAggregate = match.tieRef ? calculateKnockoutTieAggregate(phaseTieLegs.map(leg => String(leg._id) === String(match._id) ? { ...leg, status: "completed", goals: match.goals } : leg)) : null;
    const isShootoutPhaseAction = action === "start_penalty_shootout" || action === "complete_penalty_shootout";
    if (match.tieRef && match.legNumber === 2 && !phaseTieAggregate?.isComplete
      && ["start_extra_time", "start_penalty_shootout", "complete_penalty_shootout"].includes(action)) {
      throw new AppError("The first leg must be completed before the second leg can enter or finish a deciding stage.", 409, "KNOCKOUT_TIE_LEG_INCOMPLETE");
    }
    const phaseScore = phaseTieAggregate && match.legNumber === 2
      ? { homeScore: phaseTieAggregate.homeScore, awayScore: phaseTieAggregate.awayScore }
      : score;
    if (isShootoutPhaseAction) {
      this.assertShootoutOnFieldScoreIsTied(
        phaseScore,
        Boolean(match.tieRef && match.legNumber === 2),
        action === "start_penalty_shootout" ? "start" : "finish",
      );
    }
    assertPhaseTransitionAllowed(match, action, phaseScore.homeScore, phaseScore.awayScore);

    const now = new Date();
    const endingPeriodByAction: Partial<Record<MatchPhaseAction, MatchTimedPeriod>> = {
      half_time: "first_half",
      regular_full_time: "second_half",
      extra_time_half_time: "extra_time_first_half",
      end_extra_time: "extra_time_second_half",
    };
    const endingPeriod = endingPeriodByAction[action];
    if (endingPeriod) {
      const nextPhaseLabel: Record<MatchPhaseAction, string> = {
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
      assertTimedPeriodMayEnd(match, endingPeriod, nextPhaseLabel[action], now);
    }
    let phase: SeasonMatchFields["phase"] = match.phase;
    let clock = match.clock;
    let penaltyShootout = match.penaltyShootout;

    switch (action) {
      case "half_time":
        clock = stopTimedPeriodClock(match, now);
        phase = "half_time";
        break;
      case "start_second_half":
        phase = "second_half";
        clock = startTimedPeriodClock(clock, phase, now);
        break;
      case "regular_full_time":
        clock = stopTimedPeriodClock(match, now);
        phase = "regular_full_time";
        break;
      case "start_extra_time":
        phase = "extra_time_first_half";
        clock = startTimedPeriodClock(clock, phase, now);
        break;
      case "extra_time_half_time":
        clock = stopTimedPeriodClock(match, now);
        phase = "extra_time_half_time";
        break;
      case "start_extra_time_second_half":
        phase = "extra_time_second_half";
        clock = startTimedPeriodClock(clock, phase, now);
        break;
      case "end_extra_time":
        clock = stopTimedPeriodClock(match, now);
        phase = "extra_time_completed";
        break;
      case "start_penalty_shootout":
        if (match.clock.isRunning || match.clock.clockStartedAt) throw new AppError("Stop the timed Match clock before starting a Penalty Shootout.", 409, "MATCH_CLOCK_MUST_BE_STOPPED");
        phase = "penalty_shootout";
        penaltyShootout = {
          status: "pending",
          homeTeamScore: 0,
          awayTeamScore: 0,
          kicks: [],
        };
        clock = { ...clock, isRunning: false, clockStartedAt: null };
        break;
      case "complete_penalty_shootout": {
        if (match.status !== "live" || match.stage === "group" || !match.tieBreakingRules.penaltyShootout.isAllowed || match.phase !== "penalty_shootout") {
          throw new AppError("Only an enabled knockout Penalty Shootout in its active phase can be completed.", 409, "SHOOTOUT_COMPLETION_NOT_ALLOWED");
        }
        if (!penaltyShootout) throw new AppError("Record the shootout before completing it.", 409, "SHOOTOUT_REQUIRED");
        const recalculated = this.createPendingShootout(match, this.orderedShootoutKicks(match));
        const completedShootout = { ...recalculated, status: "completed" as const };
        assertPenaltyShootoutCanBeCompleted(match, completedShootout);
        penaltyShootout = completedShootout;
        phase = "penalty_shootout_completed";
        clock = { ...clock, isRunning: false, clockStartedAt: null };
        break;
      }
    }
    const updated = await this.persistOperation(
      match,
      { phase, clock, penaltyShootout },
      "phase_transition",
      actor,
    );
    // Shootout completion can unlock Toss immediately. Return the full Match
    // read model so the response includes freshly calculated toss eligibility
    // and the latest aggregate score without requiring a page refresh.
    return action === "complete_penalty_shootout" ? this.get(id) : updated;
  }

  async completeMatch(id: string, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.requireMatchAndActiveSeason(id);
    if (match.status !== "live" || match.clock.isRunning || match.clock.clockStartedAt) {
      throw new AppError("A Match can be completed only while Live with the clock stopped.", 409, "MATCH_CLOCK_MUST_BE_STOPPED");
    }
    if (!match.actualStartedAt) throw new AppError("A Match cannot be completed before its actual kickoff.", 409, "MATCH_NOT_STARTED");
    if (!["regular_full_time", "extra_time_completed", "penalty_shootout_completed"].includes(match.phase ?? "")) {
      throw new AppError("Complete all required timed periods and tie-breaking stages before completing the Match.", 409, "MATCH_PHASE_INCOMPLETE");
    }
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season?.matchRules) throw new AppError("Season match rules are unavailable.", 409, "SEASON_RULES_UNAVAILABLE");
    const score = this.score(match);
    let completedShootout = match.penaltyShootout;
    const tieLegs = match.tieRef ? await this._seasonMatchRepo.findByTieRef(String(match.seasonRef), String(match.tieRef)) : [];
    let tieAggregate = match.tieRef ? calculateKnockoutTieAggregate(tieLegs.map(leg => String(leg._id) === String(match._id) ? { ...leg, status: "completed" } : leg)) : null;
    if (match.tieRef && match.legNumber === 2 && !tieAggregate?.isComplete) throw new AppError("The first leg must be completed before the second leg can enter its deciding stages.", 409, "KNOCKOUT_TIE_LEG_INCOMPLETE");
    const decidingScore = tieAggregate && match.legNumber === 2 ? { homeScore: tieAggregate.homeScore, awayScore: tieAggregate.awayScore } : score;
    const shootoutHasStarted = Boolean(match.penaltyShootout)
      || match.phase === "penalty_shootout"
      || match.phase === "penalty_shootout_completed";
    const shootoutDecisionConfigured = match.stage !== "group"
      && match.tieBreakingRules.penaltyShootout.isAllowed;
    if (shootoutHasStarted || shootoutDecisionConfigured) {
      this.assertShootoutOnFieldScoreIsTied(
        decidingScore,
        Boolean(match.tieRef && match.legNumber === 2),
        "complete the Match while Penalty Shootout is enabled or recorded",
      );
    }
    if (match.stage === "group") {
      if (match.tieBreakingRules.extraTime.isAllowed || match.tieBreakingRules.penaltyShootout.isAllowed || match.phase !== "regular_full_time") {
        throw new AppError("A group-stage Match must finish after Regular Full Time without Extra Time or Penalty Shootout.", 409, "GROUP_TIE_BREAKING_RULES");
      }
    } else if (match.tieRef && match.legNumber === 1) {
      if (match.phase !== "regular_full_time") throw new AppError("The first leg of a two-legged tie must finish at Regular Full Time without an individual deciding stage.", 409, "FIRST_LEG_DECIDING_STAGE_NOT_ALLOWED");
    } else if (match.phase === "regular_full_time") {
      const outcome = getRegularFullTimeOutcome(match.stage, match.tieBreakingRules, decidingScore.homeScore, decidingScore.awayScore);
      if (outcome === "unresolved") throw new AppError("This knockout match is tied and has no remaining configured deciding method. It must remain unresolved until the Toss decision is available.", 409, "KNOCKOUT_DECISION_REQUIRED");
      if (outcome !== "complete") throw new AppError("This Match still requires its configured tie-breaking stage.", 409, outcome === "extra_time" ? "EXTRA_TIME_REQUIRED" : "SHOOTOUT_REQUIRED");
    } else if (match.phase === "extra_time_completed") {
      const outcome = getExtraTimeOutcome(match.tieBreakingRules, decidingScore.homeScore, decidingScore.awayScore);
      if (outcome === "unresolved") throw new AppError("This knockout match remains tied after Extra Time and has no configured shootout. It must remain unresolved until the Toss decision is available.", 409, "KNOCKOUT_DECISION_REQUIRED");
      if (outcome !== "complete") throw new AppError("A tied Match after Extra Time requires the configured Penalty Shootout.", 409, "SHOOTOUT_REQUIRED");
    } else if (match.phase === "penalty_shootout_completed") {
      if (!match.tieBreakingRules.penaltyShootout.isAllowed) {
        throw new AppError("Penalty Shootout is not enabled for this fixture.", 409, "SHOOTOUT_COMPLETION_NOT_ALLOWED");
      }
      if (!match.penaltyShootout || match.penaltyShootout.status !== "completed") {
        throw new AppError("The Penalty Shootout has not been completed.", 409, "SHOOTOUT_REQUIRED");
      }
      // The explicit Complete Penalty Shootout transition has already saved the
      // completed score and kicks. Revalidate that persisted record, but retain its
      // exact kick subdocuments and timestamps for the match-completion audit.
      const orderedKicks = this.orderedShootoutKicks(match);
      completedShootout = { ...match.penaltyShootout, kicks: orderedKicks };
      assertPenaltyShootoutCanBeCompleted(match, completedShootout);
    }
    const resultMatch: SeasonMatchFields = { ...match, status: "completed", penaltyShootout: completedShootout };
    if (match.tieRef && match.phase === "penalty_shootout_completed") {
      tieAggregate = calculateKnockoutTieAggregate(tieLegs.map(leg => String(leg._id) === String(match._id)
        ? { ...leg, status: "completed", penaltyShootout: completedShootout }
        : leg));
    }
    let winner: Types.ObjectId | null;
    if (match.stage === "group") winner = score.homeScore === score.awayScore ? null : this.calculateWinner(resultMatch, season.matchRules, season.pointsRules);
    else if (match.tieRef && match.legNumber === 1) winner = null;
    else if (tieAggregate) {
      const decided = getKnockoutTieDecidingWinner(tieAggregate, resultMatch);
      winner = decided ? new Types.ObjectId(decided) : null;
    } else winner = this.calculateWinner(resultMatch, season.matchRules, season.pointsRules);
    if (match.stage !== "group" && !(match.tieRef && match.legNumber === 1) && !winner) throw new AppError("The completed knockout tie must have a valid aggregate winner or a completed deciding procedure.", 409, "KNOCKOUT_WINNER_REQUIRED");
    resultMatch.winnerSeasonTeamRef = winner;
    const loser = match.stage === "group" || match.stage === "semi_final" || !winner || (match.tieRef && match.legNumber === 1) ? null : getKnockoutLoserToEliminate(match.stage, match.homeSeasonTeamRef, match.awaySeasonTeamRef, winner);
    const changes = loser ? [{ seasonTeamId: loser, reason: knockoutEliminationReason(match.stage, match.matchNumber) }] : [];
    // The completed shootout is already persisted by the phase transition. Do not
    // rewrite its nested kick array here; Mongoose timestamps can refresh each
    // kick's updatedAt even though no kick was edited.
    return this.persistOperation(match, { status: "completed", phase: "full_time", clock: { ...match.clock, isRunning: false, clockStartedAt: null }, winnerSeasonTeamRef: winner }, "status_change", actor, "Match completed after all required stages were resolved.", false, false, undefined, changes);
  }


  async reopenCompletedMatch(
    id: string,
    input: import("./seasonMatch.dto.js").ReopenCompletedMatchDto,
    actor?: string,
  ): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    const match = await this.getExisting(id);
    const actorRef = this.requireActor(actor);
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) {
      throw new AppError("Enter a reopening reason between 3 and 200 characters.", 422, "COMPLETED_MATCH_REOPEN_REASON_REQUIRED", { reason: "A reopening reason is required" });
    }
    if (match.status !== "completed" || match.phase !== "full_time") {
      throw new AppError("Only a normally completed Match can be reopened through this operation.", 409, "COMPLETED_MATCH_REOPEN_NOT_ALLOWED");
    }
    if (match.tossDecision) {
      throw new AppError("This match was decided by Toss. Use Withdraw Toss Decision in Status & Clock before reopening the completed match.", 409, "COMPLETED_MATCH_TOSS_PROTECTED");
    }
    if (match.resolution?.decision === "official_result") {
      throw new AppError("This match has an Official Match Decision. Use the dedicated Official Result withdrawal workflow before making ordinary match corrections.", 409, "COMPLETED_MATCH_OFFICIAL_RESULT_PROTECTED");
    }
    if (match.resolution) {
      throw new AppError("This match has a committee resolution. Use its dedicated resolution workflow; generic completed-match reopening cannot bypass it.", 409, "COMPLETED_MATCH_RESOLUTION_PROTECTED");
    }
    await this.requireWritableSeason(match);
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season) throw new AppError("Season not found.", 404, "SEASON_NOT_FOUND");
    this.assertGroupStageFixtureState(season, match.stage);

    const completionAudit = (match.auditHistory ?? []).filter(entry =>
      entry.action === "status_change"
      && entry.previousValue.status === "live"
      && entry.newValue.status === "completed"
      && entry.newValue.phase === "full_time",
    ).at(-1);
    const previous = completionAudit?.previousValue;
    const completed = completionAudit?.newValue;
    const sameClock = (
      left: MatchClock | undefined,
      right: MatchClock | undefined,
    ): boolean => Boolean(
      left && right
      && left.isRunning === right.isRunning
      && (left.clockStartedAt?.getTime() ?? null) === (right.clockStartedAt?.getTime() ?? null)
      && left.periodElapsedSecondsByPeriod.firstHalf === right.periodElapsedSecondsByPeriod.firstHalf
      && left.periodElapsedSecondsByPeriod.secondHalf === right.periodElapsedSecondsByPeriod.secondHalf
      && left.periodElapsedSecondsByPeriod.extraTimeFirstHalf === right.periodElapsedSecondsByPeriod.extraTimeFirstHalf
      && left.periodElapsedSecondsByPeriod.extraTimeSecondHalf === right.periodElapsedSecondsByPeriod.extraTimeSecondHalf,
    );
    if (
      !completionAudit
      || !previous
      || !completed
      || previous.status !== "live"
      || !previous.phase
      || !["regular_full_time", "extra_time_completed", "penalty_shootout_completed"].includes(previous.phase ?? "")
      || previous.actualStartedAt == null
      || !previous.clock
      || previous.clock.isRunning
      || previous.clock.clockStartedAt
      || !completed.clock
      || !sameClock(match.clock, completed.clock)
      || (match.actualStartedAt?.getTime() ?? null) !== (completed.actualStartedAt?.getTime() ?? null)
      || (completed.kickoffAt?.getTime() ?? null) !== match.kickoffAt.getTime()
      || !previous.tieBreakingRules
      || !completed.tieBreakingRules
      || previous.tieBreakingRules.extraTime.isAllowed !== completed.tieBreakingRules.extraTime.isAllowed
      || previous.tieBreakingRules.extraTime.durationMinutes !== completed.tieBreakingRules.extraTime.durationMinutes
      || previous.tieBreakingRules.penaltyShootout.isAllowed !== completed.tieBreakingRules.penaltyShootout.isAllowed
      || previous.tieBreakingRules.extraTime.isAllowed !== match.tieBreakingRules.extraTime.isAllowed
      || previous.tieBreakingRules.extraTime.durationMinutes !== match.tieBreakingRules.extraTime.durationMinutes
      || previous.tieBreakingRules.penaltyShootout.isAllowed !== match.tieBreakingRules.penaltyShootout.isAllowed
    ) {
      throw new AppError("The original Live phase and stopped clock cannot be reliably restored from the completion audit snapshot. Reopening was blocked to protect this match.", 409, "COMPLETED_MATCH_REOPEN_SNAPSHOT_MISSING");
    }
    if (match.stage === "group" && previous.phase !== "regular_full_time") {
      throw new AppError("A group-stage match can only be restored to Regular Full Time. Its completion snapshot is inconsistent.", 409, "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
    }
    if (match.tieRef && match.legNumber === 1 && previous.phase !== "regular_full_time") {
      throw new AppError("The first leg of a two-legged tie must be restored to Regular Full Time.", 409, "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
    }
    if (previous.phase === "extra_time_completed" && !match.tieBreakingRules.extraTime.isAllowed) {
      throw new AppError("The completion snapshot references Extra Time, but Extra Time is no longer configured for this match.", 409, "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
    }
    if (previous.phase === "penalty_shootout_completed"
      && (!match.tieBreakingRules.penaltyShootout.isAllowed || match.penaltyShootout?.status !== "completed")) {
      throw new AppError("The completion snapshot references a completed Penalty Shootout, but its required shootout record is missing or disabled.", 409, "COMPLETED_MATCH_REOPEN_PHASE_INVALID");
    }
    const reopenedAt = new Date();
    const reopenedMatch: SeasonMatchEntity = {
      ...match,
      status: "live",
      phase: previous.phase,
      actualStartedAt: previous.actualStartedAt,
      clock: previous.clock,
      winnerSeasonTeamRef: null,
    };
    const auditEntry: MatchAuditHistoryEntry = {
      action: "completed_match_reopened",
      actor: actorRef,
      timestamp: reopenedAt,
      previousValue: this.auditSnapshot(match),
      newValue: this.auditSnapshot(reopenedMatch),
      reason,
    };
    const saved = await this._seasonMatchRepo.reopenCompletedMatch(id, match.updatedAt, auditEntry);
    if (!saved) throw new AppError("Match not found.", 404, "MATCH_NOT_FOUND");
    await this.syncPredictionScoring(id);
    return this.get(id);
  }

  async updateTieBreakingRules(id: string, input: import("./seasonMatch.dto.js").UpdateMatchTieBreakingRulesDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.requireMatchAndActiveSeason(id);
    if (match.status === "completed") throw new AppError("Completed Match tie-breaking rules are read-only.", 409, "MATCH_TIE_BREAKING_RULES_LOCKED");
    const requested = input.tieBreakingRules;
    if (match.stage === "group" && (requested.extraTime.isAllowed || requested.penaltyShootout.isAllowed)) {
      throw new AppError("Group-stage fixtures must always have Extra Time and Penalty Shootout disabled.", 422, "GROUP_TIE_BREAKING_RULES");
    }
    const extraTimeStarted = ["extra_time_first_half", "extra_time_half_time", "extra_time_second_half", "extra_time_completed", "penalty_shootout", "penalty_shootout_completed"].includes(match.phase ?? "")
      || match.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf > 0
      || match.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf > 0
      || (match.auditHistory ?? []).some(entry =>
        ["phase_transition", "phase_correction"].includes(entry.action)
        && ["extra_time_first_half", "extra_time_half_time", "extra_time_second_half", "extra_time_completed"].includes(entry.newValue.phase ?? ""),
      );
    const shootoutStarted = ["penalty_shootout", "penalty_shootout_completed"].includes(match.phase ?? "")
      || Boolean(match.penaltyShootout && (
        match.penaltyShootout.status === "completed" || match.penaltyShootout.kicks.length > 0
      ))
      || (match.auditHistory ?? []).some(entry =>
        ["phase_transition", "phase_correction"].includes(entry.action)
        && ["penalty_shootout", "penalty_shootout_completed"].includes(entry.newValue.phase ?? ""),
      );
    if (extraTimeStarted && (
      requested.extraTime.isAllowed !== match.tieBreakingRules.extraTime.isAllowed
      || requested.extraTime.durationMinutes !== match.tieBreakingRules.extraTime.durationMinutes
    )) throw new AppError("Extra Time rules are locked once Extra Time starts.", 409, "EXTRA_TIME_RULES_LOCKED");
    if (shootoutStarted) throw new AppError("All tie-breaking rules are locked once a Penalty Shootout starts.", 409, "MATCH_TIE_BREAKING_RULES_LOCKED");
    if (!Number.isSafeInteger(requested.extraTime.durationMinutes) || requested.extraTime.durationMinutes <= 0 || requested.extraTime.durationMinutes % 2 !== 0) {
      throw new AppError("Extra Time duration must be a positive even number of minutes.", 422, "INVALID_EXTRA_TIME_DURATION");
    }
    const reason = input.reason?.trim() ?? null;
    if (reason && (reason.length < 3 || reason.length > 200)) {
      throw new AppError("Enter a tie-breaking-rules reason between 3 and 200 characters.", 422, "MATCH_AUDIT_REASON_REQUIRED");
    }
    if (match.actualStartedAt && !reason) throw new AppError("A reason is required when tie-breaking rules are changed after kick-off.", 422, "MATCH_AUDIT_REASON_REQUIRED");
    const updated = await this.persistOperation(match, { tieBreakingRules: requested }, "tie_breaking_rules_change", actor, reason);
    const resolutionEligibility = await this.getResolutionEligibility(id);
    return {
      ...updated,
      tossEligible: resolutionEligibility.toss.eligible,
      resolutionEligibility,
    };
  }

  async changeStatus(id: string, input: import("./seasonMatch.dto.js").MatchStatusActionDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.requireMatchAndActiveSeason(id);
    const reason = input.action === "resume" ? null : input.reason.trim();
    if (input.action !== "resume" && (reason!.length < 3 || reason!.length > 200)) {
      throw new AppError("Enter a reason between 3 and 200 characters.", 422, "MATCH_STATUS_REASON_REQUIRED");
    }
    if (input.action === "resume") {
      assertMatchStatusTransition(match.status, "live");
      if (match.status !== "postponed" || !match.actualStartedAt) {
        throw new AppError("Only a Postponed Match that has already kicked off can resume as the same fixture.", 409, "MATCH_RESUME_NOT_ALLOWED");
      }
      let clock = match.clock;
      if (getTimedPeriodForPhase(match.phase)) clock = startTimedPeriodClock(clock, match.phase, new Date());
      return this.persistOperation(match, { status: "live", clock }, "status_change", actor, "Resumed the postponed Match at its preserved phase and clock position.", true);
    }

    if (input.action === "postpone") {
      assertMatchInterruptionAllowed(match, "postpone", this.score(match));
      assertMatchStatusTransition(match.status, "postponed");
      return this.persistOperation(match, { status: "postponed" }, "status_change", actor, reason);
    }

    if (input.action === "cancel") {
      assertMatchStatusTransition(match.status, "cancelled");
      if (match.actualStartedAt || (match.status !== "scheduled" && match.status !== "postponed")) throw new AppError("A Match can only be cancelled before its first kickoff.", 409, "MATCH_CANCEL_NOT_ALLOWED");
      const decidedAt = new Date();
      const resolutionHistory = [...(match.resolutionHistory ?? []), { status: "cancelled" as const, reason: reason!, decidedAt }];
      return this.persistOperation(match, { status: "cancelled", resolutionHistory, resolution: { decision: "pending", reason: reason!, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null } }, "status_change", actor, reason);
    }

    if (input.action === "abandon") {
      assertMatchInterruptionAllowed(match, "abandon", this.score(match));
      assertMatchStatusTransition(match.status, "abandoned");
      const clock = match.clock.isRunning ? stopTimedPeriodClock(match, new Date()) : { ...match.clock, isRunning: false, clockStartedAt: null };
      const decidedAt = new Date();
      const resolutionHistory = [...(match.resolutionHistory ?? []), { status: "abandoned" as const, reason: reason!, decidedAt }];
      return this.persistOperation(match, { status: "abandoned", clock, resolutionHistory, resolution: { decision: "pending", reason: reason!, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null } }, "status_change", actor, reason);
    }
    throw new AppError("Unsupported Match status action.", 422, "INVALID_MATCH_STATUS_ACTION");
  }

  async decideByToss(id: string, input: import("./seasonMatch.dto.js").DecideMatchByTossDto, actor?: string): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) throw new AppError("Enter a Toss decision reason between 3 and 200 characters.", 422, "MATCH_AUDIT_REASON_REQUIRED");
    if (match.stage === "group") throw new AppError("Toss decisions are disabled for Group-stage matches until the tournament points rule is explicitly defined.", 409, "GROUP_TOSS_NOT_CONFIGURED");
    const tossTieLegs = match.tieRef ? await this._seasonMatchRepo.findByTieRef(String(match.seasonRef), String(match.tieRef)) : [];
    const tieAggregate = match.tieRef ? calculateKnockoutTieAggregate(tossTieLegs.map(leg => String(leg._id) === String(match._id) ? { ...leg, status: "completed" } : leg)) : null;
    if (match.tieRef && (match.legNumber !== 2 || !tieAggregate?.isComplete)) {
      throw new AppError("Toss can decide a two-legged knockout tie only after both legs are completed and the aggregate remains level.", 409, "MATCH_TOSS_NOT_ELIGIBLE");
    }
    if (match.tossDecision) throw new AppError("This Match already has a Toss decision.", 409, "MATCH_ALREADY_DECIDED_BY_TOSS");
    if (match.winnerSeasonTeamRef) throw new AppError("This Match already has a valid winner.", 409, "MATCH_WINNER_ALREADY_EXISTS");
    const tossScore = tieAggregate && match.legNumber === 2
      ? { homeScore: tieAggregate.homeScore, awayScore: tieAggregate.awayScore }
      : this.score(match);
    const shootoutHasStarted = Boolean(match.penaltyShootout)
      || match.phase === "penalty_shootout"
      || match.phase === "penalty_shootout_completed";
    if (shootoutHasStarted) {
      this.assertShootoutOnFieldScoreIsTied(
        tossScore,
        Boolean(match.tieRef && match.legNumber === 2),
        "use Toss after a Penalty Shootout has started",
      );
    }
    if (match.tieRef && tieAggregate!.homeScore !== tieAggregate!.awayScore) {
      throw new AppError("Toss can decide a two-legged knockout tie only after both legs are completed and the aggregate remains level.", 409, "MATCH_TOSS_NOT_ELIGIBLE");
    }
    const tossEligibility = getTossDecisionEligibility(match, tossScore);
    if (!tossEligibility.eligible) throw new AppError(tossEligibility.reason ?? "Toss is not available for this Match.", 409, "MATCH_TOSS_NOT_ELIGIBLE");
    const homeId = String(match.homeSeasonTeamRef), awayId = String(match.awaySeasonTeamRef);
    if (input.winnerSeasonTeamRef !== homeId && input.winnerSeasonTeamRef !== awayId) throw new AppError("Select one of the two participating teams as the Toss winner.", 422, "INVALID_TOSS_WINNER");
    const actorRef = this.requireActor(actor);
    const loser = match.tieRef && match.legNumber === 1 ? null : getKnockoutLoserToEliminate(match.stage, match.homeSeasonTeamRef, match.awaySeasonTeamRef, input.winnerSeasonTeamRef);
    const changes = loser ? [{ seasonTeamId: loser, reason: knockoutEliminationReason(match.stage, match.matchNumber) + " Decision: Toss." }] : [];
    return this.persistOperation(match, {
      status: "completed",
      phase: "full_time",
      clock: { ...match.clock, isRunning: false, clockStartedAt: null },
      resolution: null,
      winnerSeasonTeamRef: new Types.ObjectId(input.winnerSeasonTeamRef),
      tossDecision: { decision: "toss", winnerSeasonTeamRef: new Types.ObjectId(input.winnerSeasonTeamRef), reason, decidedAt: new Date(), decidedBy: actorRef },
    }, "toss_decision", actor, reason, false, false, undefined, changes);
  }

  async withdrawTossDecision(
    id: string,
    input: import("./seasonMatch.dto.js").WithdrawTossDecisionDto,
    actor?: string,
  ): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) {
      throw new AppError("Enter a Toss withdrawal reason between 3 and 200 characters.", 422, "TOSS_WITHDRAW_REASON_REQUIRED");
    }
    const decision = match.tossDecision;
    const lastAudit = match.auditHistory?.at(-1);
    const previousSnapshot = lastAudit?.previousValue;
    const decidedSnapshot = lastAudit?.newValue;
    if (
      match.status !== "completed"
      || match.stage === "group"
      || !decision
      || !lastAudit
      || lastAudit.action !== "toss_decision"
      || lastAudit.reason !== decision.reason
      || previousSnapshot?.status === undefined
      || !["live", "cancelled", "abandoned"].includes(previousSnapshot.status)
      || previousSnapshot.phase === undefined
      || previousSnapshot.actualStartedAt === undefined
      || !previousSnapshot.clock
      || decidedSnapshot?.status !== "completed"
      || decidedSnapshot.phase !== "full_time"
      || String(decidedSnapshot.winnerSeasonTeamRef ?? "") !== String(decision.winnerSeasonTeamRef)
      || (match.winnerSeasonTeamRef ? String(match.winnerSeasonTeamRef) : null) !== String(decision.winnerSeasonTeamRef)
      || match.phase !== "full_time"
      || match.resolution !== null
      || (match.eventAuditHistory ?? []).some(entry => entry.timestamp.getTime() > lastAudit.timestamp.getTime())
      || (match.correctionHistory ?? []).some(entry => entry.correctedAt.getTime() > lastAudit.timestamp.getTime())
    ) {
      throw new AppError("Only the latest, unchanged Toss decision can be withdrawn. The saved match history does not support a safe rollback.", 409, "TOSS_WITHDRAW_NOT_ALLOWED");
    }
    const actorRef = this.requireActor(actor);
    let restoredResolution = previousSnapshot.resolution;
    if (restoredResolution === undefined) {
      if (previousSnapshot.status === "cancelled" || previousSnapshot.status === "abandoned") {
        const interruption = match.resolutionHistory?.at(-1);
        if (!interruption || interruption.status !== previousSnapshot.status) {
          throw new AppError("The original committee resolution cannot be reconstructed from the match history. Withdrawal was blocked.", 409, "TOSS_WITHDRAW_HISTORY_MISSING");
        }
        restoredResolution = {
          decision: "pending",
          reason: interruption.reason,
          decidedAt: null,
          decidedBy: null,
          officialResult: null,
          scheduledAt: null,
        };
      } else {
        restoredResolution = null;
      }
    }
    const withdrawnAt = new Date();
    const restoredMatch = {
      ...match,
      status: previousSnapshot.status,
      phase: previousSnapshot.phase,
      actualStartedAt: previousSnapshot.actualStartedAt,
      clock: previousSnapshot.clock,
      resolution: restoredResolution,
      winnerSeasonTeamRef: null,
      tossDecision: null,
    };
    const auditEntry: MatchAuditHistoryEntry = {
      action: "toss_decision_withdrawn",
      actor: actorRef,
      timestamp: withdrawnAt,
      previousValue: this.auditSnapshot(match),
      newValue: this.auditSnapshot(restoredMatch),
      reason,
    };
    const saved = await this._seasonMatchRepo.withdrawTossDecision(
      id,
      match.updatedAt,
      reason,
      actorRef,
      withdrawnAt,
      auditEntry,
    );
    if (!saved) throw new AppError("Match not found.", 404, "MATCH_NOT_FOUND");
    await this.syncPredictionScoring(id);
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated Match could not be retrieved.", 500, "MATCH_UPDATE_FAILED");

    // Return the same freshly evaluated Toss eligibility as the normal Match GET.
    // The basic mapper only sees the current fixture's score; two-legged ties need
    // their aggregate score evaluated after the withdrawal has restored the match.
    const response = this.map(populated);
    const resolutionEligibility = await this.getResolutionEligibility(id);
    let aggregateScore: { homeScore: number; awayScore: number } | null = null;
    if (populated.tieRef && populated.legNumber === 2) {
      const legs = await this._seasonMatchRepo.findByTieRef(String(populated.seasonRef), String(populated.tieRef));
      const aggregate = calculateKnockoutTieAggregate(legs.map(leg =>
        String(leg._id) === String(populated._id) ? { ...leg, status: "completed" } : leg,
      ));
      if (aggregate) aggregateScore = { homeScore: aggregate.homeScore, awayScore: aggregate.awayScore };
    } else if (populated.tieRef && populated.legNumber === 1 && populated.status === "completed") {
      const legs = await this._seasonMatchRepo.findByTieRef(String(populated.seasonRef), String(populated.tieRef));
      const aggregate = calculateKnockoutTieAggregate(legs);
      if (aggregate) aggregateScore = { homeScore: aggregate.homeScore, awayScore: aggregate.awayScore };
    }

    return {
      ...response,
      tossEligible: resolutionEligibility.toss.eligible,
      aggregateScore,
      resolutionEligibility,
    };
  }

  async reopenOfficialResult(
    id: string,
    input: import("./seasonMatch.dto.js").ReopenOfficialResultDto,
    actor?: string,
  ): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    if (match.status !== "completed" || match.resolution?.decision !== "official_result") {
      throw new AppError("Only an active, declared Official Result can be withdrawn.", 409, "OFFICIAL_RESULT_REOPEN_NOT_ALLOWED");
    }
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) {
      throw new AppError("Enter a withdrawal reason between 3 and 200 characters.", 422, "OFFICIAL_RESULT_REOPEN_REASON_REQUIRED", {
        reason: "A withdrawal reason is required",
      });
    }
    const actorRef = this.requireActor(actor);
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season) throw new AppError("Season not found.", 404, "SEASON_NOT_FOUND");
    this.assertGroupStageFixtureState(season, match.stage);
    const interruption = match.resolutionHistory?.at(-1);
    const lastAudit = match.auditHistory?.at(-1);
    if (
      !interruption
      || (interruption.status !== "cancelled" && interruption.status !== "abandoned")
      || !lastAudit
      || lastAudit.action !== "status_change"
      || lastAudit.previousValue.status !== interruption.status
      || lastAudit.newValue.status !== "completed"
      || !lastAudit.previousValue.clock
      || lastAudit.previousValue.actualStartedAt === undefined
    ) {
      throw new AppError("The original interrupted match state cannot be verified from its audit history. Withdrawal was blocked.", 409, "OFFICIAL_RESULT_REOPEN_HISTORY_MISSING");
    }
    const reopenedAt = new Date();
    const pendingResolution = {
      decision: "pending" as const,
      reason: interruption.reason,
      decidedAt: null,
      decidedBy: null,
      officialResult: null,
      scheduledAt: null,
    };
    const reopenedSnapshot = this.auditSnapshot({
      ...match,
      status: interruption.status,
      phase: lastAudit.previousValue.phase ?? null,
      actualStartedAt: lastAudit.previousValue.actualStartedAt,
      clock: lastAudit.previousValue.clock,
      resolution: pendingResolution,
      winnerSeasonTeamRef: null,
    });
    const auditEntry: MatchAuditHistoryEntry = {
      action: "official_result_reopened",
      actor: actorRef,
      timestamp: reopenedAt,
      previousValue: this.auditSnapshot(match),
      newValue: reopenedSnapshot,
      reason,
    };
    const saved = await this._seasonMatchRepo.reopenOfficialResult(
      id,
      match.updatedAt,
      reason,
      actorRef,
      reopenedAt,
      auditEntry,
    );
    if (!saved) throw new AppError("Match not found.", 404, "MATCH_NOT_FOUND");
    await this.syncPredictionScoring(id);
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Withdrawn Match could not be retrieved.", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async reopenVoidedMatch(
    id: string,
    input: import("./seasonMatch.dto.js").ReopenVoidedMatchDto,
    actor?: string,
  ): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    if (match.stage !== "group" || (match.status !== "cancelled" && match.status !== "abandoned") || match.resolution?.decision !== "void") {
      throw new AppError("Only a group-stage Cancelled or Abandoned fixture with a recorded Void decision can be reopened.", 409, "VOID_REOPEN_NOT_ALLOWED");
    }
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) {
      throw new AppError("Enter a reopening reason between 3 and 200 characters.", 422, "VOID_REOPEN_REASON_REQUIRED", { reason: "A reopening reason is required" });
    }
    const actorRef = this.requireActor(actor);
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season) throw new AppError("Season not found.", 404, "SEASON_NOT_FOUND");
    if (season.isGroupStageCompleted === true) {
      throw new AppError("The group stage is finalized. Reopen the group stage through its safe rollback workflow first. That workflow will block while knockout fixtures exist; remove dependent knockout fixtures before retrying.", 409, "GROUP_STAGE_ALREADY_COMPLETED");
    }
    const decision = match.resolution;
    if (!decision.decidedAt || !decision.decidedBy || decision.officialResult || match.winnerSeasonTeamRef || match.tossDecision) {
      throw new AppError("The saved Void decision is incomplete or conflicts with a match winner. Reopening was blocked.", 409, "VOID_REOPEN_HISTORY_MISSING");
    }
    const interruption = match.resolutionHistory?.at(-1);
    const lastAudit = match.auditHistory?.at(-1);
    const previousSnapshot = lastAudit?.previousValue;
    const nextSnapshot = lastAudit?.newValue;
    const sameClock = (left: MatchAuditSnapshot | undefined, right: MatchAuditSnapshot | undefined): boolean => Boolean(
      left?.clock && right?.clock
      && left.clock.isRunning === right.clock.isRunning
      && (left.clock.clockStartedAt?.getTime() ?? null) === (right.clock.clockStartedAt?.getTime() ?? null)
      && left.clock.periodElapsedSecondsByPeriod.firstHalf === right.clock.periodElapsedSecondsByPeriod.firstHalf
      && left.clock.periodElapsedSecondsByPeriod.secondHalf === right.clock.periodElapsedSecondsByPeriod.secondHalf
      && left.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf === right.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf
      && left.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf === right.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf,
    );
    if (
      !interruption
      || interruption.status !== match.status
      || lastAudit?.action !== "status_change"
      || lastAudit.reason !== decision.reason
      || previousSnapshot?.status !== match.status
      || nextSnapshot?.status !== match.status
      || previousSnapshot.phase !== nextSnapshot.phase
      || (previousSnapshot.actualStartedAt?.getTime() ?? null) !== (nextSnapshot.actualStartedAt?.getTime() ?? null)
      || !sameClock(previousSnapshot, nextSnapshot)
      || !previousSnapshot.clock
      || previousSnapshot.actualStartedAt === undefined
      || match.phase !== nextSnapshot.phase
      || (match.actualStartedAt?.getTime() ?? null) !== (nextSnapshot.actualStartedAt?.getTime() ?? null)
      || !sameClock(this.auditSnapshot(match), nextSnapshot)
      || match.eventAuditHistory?.some((entry) => entry.timestamp.getTime() > lastAudit.timestamp.getTime())
      || match.correctionHistory?.some((entry) => entry.correctedAt.getTime() > lastAudit.timestamp.getTime())
    ) {
      throw new AppError("The original interrupted match state cannot be verified from the Void audit history. Reopening was blocked to protect the fixture.", 409, "VOID_REOPEN_HISTORY_MISSING");
    }
    const reopenedAt = new Date();
    const pendingResolution = { decision: "pending" as const, reason: interruption.reason, decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null };
    const reopenedSnapshot = this.auditSnapshot({
      ...match,
      status: interruption.status,
      phase: previousSnapshot.phase ?? null,
      actualStartedAt: previousSnapshot.actualStartedAt,
      clock: previousSnapshot.clock!,
      penaltyShootout: previousSnapshot.penaltyShootout ?? null,
      winnerSeasonTeamRef: null,
      resolution: pendingResolution,
    });
    const auditEntry: MatchAuditHistoryEntry = {
      action: "void_reopened",
      actor: actorRef,
      timestamp: reopenedAt,
      previousValue: this.auditSnapshot(match),
      newValue: reopenedSnapshot,
      reason,
    };
    const saved = await this._seasonMatchRepo.reopenVoidedMatch(id, match.updatedAt, reason, actorRef, reopenedAt, auditEntry);
    if (!saved) throw new AppError("Match not found.", 404, "MATCH_NOT_FOUND");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Reopened Match could not be retrieved.", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async resolveMatch(
    id: string,
    input: import("./seasonMatch.dto.js").ResolveSeasonMatchDto,
    actor?: string,
  ): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    if (match.status !== "cancelled" && match.status !== "abandoned") {
      throw new AppError("Only Cancelled or Abandoned matches require a committee resolution.", 409, "MATCH_RESOLUTION_NOT_REQUIRED");
    }
    const seasonForLock = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!seasonForLock) throw new AppError("Season not found.", 404, "SEASON_NOT_FOUND");
    this.assertGroupStageFixtureState(seasonForLock, match.stage);
    if (match.resolution && match.resolution.decision !== "pending") {
      throw new AppError("This interrupted match already has a committee decision.", 409, "MATCH_ALREADY_RESOLVED");
    }
    if (!actor || !Types.ObjectId.isValid(actor)) {
      throw new AppError("An authenticated administrator is required.", 401, "UNAUTHENTICATED");
    }
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) {
      throw new AppError("Enter a match decision reason between 3 and 200 characters.", 422, "MATCH_AUDIT_REASON_REQUIRED", {
        reason: "Reason must contain 3 to 200 characters",
      });
    }
    const now = new Date();
    const baseResolution = { decision: input.decision, reason, decidedAt: now, decidedBy: new Types.ObjectId(actor), officialResult: null, scheduledAt: null };
    const actionEligibility = getMatchResolutionEligibility(match, this.score(match)).actions.find(item => item.decision === input.decision);
    if (!actionEligibility?.eligible) {
      throw new AppError(actionEligibility?.reason ?? "This resolution action is not available for the current Match state.", 409, actionEligibility?.errorCode ?? "MATCH_RESOLUTION_ACTION_NOT_ALLOWED");
    }
    if (input.decision === "official_result") {
      const { calculateOfficialScoreAdjustment } = await import("./seasonMatch.completionRules.js");
      const officialScore = calculateOfficialScoreAdjustment(match, input.homeAdjustment ?? 0, input.awayAdjustment ?? 0);
      const { homeScore, awayScore } = officialScore;
      let winner: Types.ObjectId | null;
      if (match.stage === "group") winner = homeScore === awayScore ? null : (homeScore > awayScore ? match.homeSeasonTeamRef : match.awaySeasonTeamRef);
      else if (match.tieRef && match.legNumber === 1) winner = null;
      else if (match.tieRef) {
        const legs = await this._seasonMatchRepo.findByTieRef(String(match.seasonRef), String(match.tieRef));
        const aggregate = calculateKnockoutTieAggregate(legs.map(leg => String(leg._id) === String(match._id)
          ? { ...leg, status: "completed", resolution: { decision: "official_result", officialResult: officialScore } }
          : leg));
        winner = aggregate?.winnerSeasonTeamRef ? new Types.ObjectId(aggregate.winnerSeasonTeamRef) : null;
        if (!winner) throw new AppError("The declared Official Result leaves the two-legged aggregate level. A valid deciding procedure is required before the tie can be completed.", 422, "KNOCKOUT_OFFICIAL_RESULT_REQUIRES_WINNER");
      } else {
        if (homeScore === awayScore) throw new AppError("A knockout official result must have a winner; the event-derived scores cannot be tied.", 422, "KNOCKOUT_OFFICIAL_RESULT_REQUIRES_WINNER");
        winner = homeScore > awayScore ? match.homeSeasonTeamRef : match.awaySeasonTeamRef;
      }
      const loser = match.stage === "group" || match.stage === "semi_final" || !winner || (match.tieRef && match.legNumber === 1)
        ? null : getKnockoutLoserToEliminate(match.stage, match.homeSeasonTeamRef, match.awaySeasonTeamRef, winner);
      const changes = loser ? [{ seasonTeamId: loser, reason: knockoutEliminationReason(match.stage, match.matchNumber) }] : [];
      return this.persistOperation(match, { status: "completed", phase: "full_time", clock: { ...match.clock, isRunning: false, clockStartedAt: null }, winnerSeasonTeamRef: winner, resolution: { ...baseResolution, officialResult: officialScore } }, "status_change", actor, reason, false, false, undefined, changes);
    }
    if (input.decision === "void") {
      if (match.stage !== "group") throw new AppError("Void resolution is only allowed for group-stage matches. Knockout fixtures must remain in the progression system.", 409, "MATCH_VOID_NOT_ALLOWED");
      return this.persistOperation(match, { resolution: baseResolution, winnerSeasonTeamRef: null }, "status_change", actor, reason);
    }
    if (input.decision === "reschedule") {
      if (match.status !== "cancelled" || match.actualStartedAt) {
        throw new AppError("Only a Cancelled match that never kicked off can be rescheduled.", 409, "MATCH_RESCHEDULE_NOT_ALLOWED");
      }
      if (!input.kickoffAt) throw new AppError("A new scheduled kickoff date and time are required when rescheduling.", 422, "RESCHEDULE_KICKOFF_REQUIRED");
      const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
      if (!season) throw new AppError("Season not found.", 404, "SEASON_NOT_FOUND");
      this.assertKickoffWithinSeason(season, input.kickoffAt);
      const venue = await this._seasonMatchRepo.findVenue(input.venueRef ? input.venueRef : String(match.venueRef));
      if (!venue || venue.status !== "active") throw new AppError("Choose an active venue for the rescheduled fixture.", 422, "INVALID_VENUE");
      return this.persistOperation(match, {
        status: "scheduled", kickoffAt: input.kickoffAt, venueRef: new Types.ObjectId(venue._id),
        resolution: { ...baseResolution, scheduledAt: input.kickoffAt },
      }, "status_change", actor, reason, false, true);
    }
    if (input.decision === "resume") {
      if (match.status !== "abandoned" || !match.actualStartedAt) throw new AppError("Only an Abandoned match that has kicked off can be continued.", 409, "MATCH_RESUME_NOT_ALLOWED");
      const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
      if (!season) throw new AppError("Season not found.", 404, "SEASON_NOT_FOUND");
      if (input.kickoffAt) this.assertKickoffWithinSeason(season, input.kickoffAt);
      const venue = await this._seasonMatchRepo.findVenue(input.venueRef ? input.venueRef : String(match.venueRef));
      if (!venue || venue.status !== "active") throw new AppError("Choose an active venue for the continuation or keep its existing active venue.", 422, "INVALID_VENUE");
      return this.persistOperation(match, {
        ...(input.kickoffAt ? { kickoffAt: input.kickoffAt } : {}),
        venueRef: new Types.ObjectId(venue._id),
        resolution: { ...baseResolution, scheduledAt: input.kickoffAt ?? null },
      }, "status_change", actor, reason);
    }
    if (input.decision === "replay") {
      if (match.status !== "abandoned" || !match.actualStartedAt) throw new AppError("Only an Abandoned match can be replayed.", 409, "MATCH_REPLAY_NOT_ALLOWED");
      const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
      if (!season) throw new AppError("Season not found.", 404, "SEASON_NOT_FOUND");
      if (input.kickoffAt) this.assertKickoffWithinSeason(season, input.kickoffAt);
      const venue = await this._seasonMatchRepo.findVenue(input.venueRef ? input.venueRef : String(match.venueRef));
      if (!venue || venue.status !== "active") throw new AppError("Choose an active venue for the replay or keep its existing active venue.", 422, "INVALID_VENUE");
      const homeScore = match.goals.filter(g => String(g.scoringSeasonTeamRef) === String(match.homeSeasonTeamRef)).length;
      const awayScore = match.goals.filter(g => String(g.scoringSeasonTeamRef) === String(match.awaySeasonTeamRef)).length;
      const replayHistory = [...(match.replayHistory ?? []), {
        reason, archivedAt: now, actualStartedAt: match.actualStartedAt, phase: match.phase, clock: match.clock,
        goals: match.goals, cards: match.cards ?? [], onFieldPenaltyEvents: match.onFieldPenaltyEvents ?? [], penaltyShootout: match.penaltyShootout ?? null, homeScore, awayScore,
      }];
      const clock = { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } };
      return this.persistOperation(match, {
        status: "scheduled",
        ...(input.kickoffAt ? { kickoffAt: input.kickoffAt } : {}),
        venueRef: new Types.ObjectId(venue._id),
        actualStartedAt: null, phase: null, clock, goals: [], cards: [], onFieldPenaltyEvents: [], penaltyShootout: null, winnerSeasonTeamRef: null,
        replayHistory, resolution: { ...baseResolution, scheduledAt: input.kickoffAt ?? null },
      }, "status_change", actor, reason, false, true);
    }
    throw new AppError("Unsupported committee decision.", 422, "INVALID_MATCH_RESOLUTION");
  }

  async resumeResolvedMatch(id: string, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    const seasonForLock = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!seasonForLock) throw new AppError("Season not found.", 404, "SEASON_NOT_FOUND");
    this.assertGroupStageFixtureState(seasonForLock, match.stage);
    if (match.status !== "abandoned" || match.resolution?.decision !== "resume") {
      throw new AppError("Only an Abandoned Match with an approved continuation can be resumed.", 409, "MATCH_CONTINUATION_NOT_APPROVED");
    }
    if (match.resolution.scheduledAt && match.resolution.scheduledAt.getTime() > Date.now()) {
      throw new AppError("The approved continuation kickoff time has not arrived yet.", 409, "MATCH_CONTINUATION_NOT_DUE");
    }
    const resumableBreakPhase = match.phase === "half_time" || match.phase === "extra_time_half_time";
    const resumableShootoutPhase = match.phase === "penalty_shootout";
    const timedPeriod = match.phase ? getTimedPeriodForPhase(match.phase) : null;
    if (!match.actualStartedAt || (!timedPeriod && !resumableBreakPhase && !resumableShootoutPhase)) {
      throw new AppError("The saved match phase cannot be continued. Correct the phase before resuming.", 409, "MATCH_CONTINUATION_STATE_INVALID");
    }
    if (match.clock.isRunning || match.clock.clockStartedAt) {
      throw new AppError("The abandoned Match clock must be stopped before continuation.", 409, "MATCH_CLOCK_INVALID");
    }
    const clock = timedPeriod
      ? startTimedPeriodClock(match.clock, match.phase!, new Date())
      : { ...match.clock, isRunning: false, clockStartedAt: null };
    return this.persistOperation(match, { status: "live", clock }, "status_change", actor, "Started the committee-approved continuation from the saved match time.", true);
  }

  async correctActualKickoff(id: string, input: import("./seasonMatch.dto.js").CorrectActualKickoffDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    const canCorrectInterruptedAttempt = match.status === "abandoned"
      && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
    if (!match.actualStartedAt || (!canCorrectInterruptedAttempt && match.status !== "live") || !input.actualStartedAt || Number.isNaN(input.actualStartedAt.getTime())) {
      throw new AppError("Actual kickoff can be corrected only while Live or while an abandoned attempt is awaiting / approved for continuation.", 409, "ACTUAL_KICKOFF_CORRECTION_NOT_ALLOWED");
    }
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200 || input.actualStartedAt.getTime() > Date.now()) throw new AppError("Enter a valid past actual kickoff and a correction reason.", 422, "MATCH_AUDIT_REASON_REQUIRED");
    return this.persistOperation(match, { actualStartedAt: input.actualStartedAt }, "actual_kickoff_correction", actor, reason);
  }

  async correctClock(id: string, input: import("./seasonMatch.dto.js").CorrectMatchClockDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    const canCorrectInterruptedAttempt = match.status === "abandoned"
      && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
    if (!match.actualStartedAt || (match.status !== "live" && !canCorrectInterruptedAttempt) || match.clock.isRunning || match.clock.clockStartedAt) {
      throw new AppError("Clock corrections require a stopped clock on a Live Match or an unresolved / approved abandoned attempt.", 409, "MATCH_CLOCK_MUST_BE_STOPPED");
    }
    const nextElapsed = { ...match.clock.periodElapsedSecondsByPeriod, ...input.periodElapsedSecondsByPeriod };
    const lastAvailablePeriodIndex = getLastAvailablePeriodIndex(match);
    for (const [index, period] of MATCH_TIMED_PERIODS.entries()) {
      if (index > lastAvailablePeriodIndex && nextElapsed[MATCH_PERIOD_CLOCK_KEYS[period]] > 0) {
        throw new AppError(
          "Clock correction cannot add elapsed time to a period that the Match has not reached.",
          409,
          "MATCH_CLOCK_FUTURE_PERIOD",
        );
      }
    }
    if (
      (match.stage === "group" || !match.tieBreakingRules.extraTime.isAllowed)
      && (nextElapsed.extraTimeFirstHalf > 0 || nextElapsed.extraTimeSecondHalf > 0)
    ) {
      throw new AppError(
        "Extra Time clock values are not valid for a fixture with Extra Time disabled.",
        409,
        "EXTRA_TIME_DISABLED",
      );
    }
    assertClockCorrectionDoesNotRegressCompletedPeriods(match, nextElapsed);
    assertClockCorrectionDoesNotPrecedeRecordedEvents(match, nextElapsed);
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) throw new AppError("A clock correction reason is required.", 422, "MATCH_AUDIT_REASON_REQUIRED");
    const clock: MatchClock = { ...match.clock, isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: nextElapsed };
    return this.persistOperation(match, { clock }, "clock_correction", actor, reason);
  }

  async correctPhase(id: string, input: import("./seasonMatch.dto.js").CorrectMatchPhaseDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    const canCorrectInterruptedAttempt = match.status === "abandoned"
      && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
    if ((match.status !== "live" && !canCorrectInterruptedAttempt) || !match.actualStartedAt || match.clock.isRunning || match.clock.clockStartedAt) {
      throw new AppError("Phase corrections require a started Live Match or an unresolved abandoned attempt, with its clock stopped.", 409, "MATCH_PHASE_CORRECTION_NOT_ALLOWED");
    }
    const phase = input.phase;
    if (match.tieRef && match.legNumber === 1 && (phase.startsWith("extra_time_") || phase.startsWith("penalty_shootout"))) {
      throw new AppError("Extra Time and Penalty Shootout are available only after the second leg of a two-legged knockout tie.", 409, "FIRST_LEG_DECIDING_STAGE_NOT_ALLOWED");
    }
    assertPhaseCorrectionIsRollback(match, phase);
    const indexByPhase: Record<Exclude<SeasonMatchFields["phase"], null | "full_time">, number> = {
      first_half: 0, half_time: 0, second_half: 1, regular_full_time: 1,
      extra_time_first_half: 2, extra_time_half_time: 2,
      extra_time_second_half: 3, extra_time_completed: 3,
      penalty_shootout: match.tieBreakingRules.extraTime.isAllowed ? 3 : 1,
      penalty_shootout_completed: match.tieBreakingRules.extraTime.isAllowed ? 3 : 1,
    };
    const targetIndex = indexByPhase[phase];
    for (const event of [...match.goals, ...(match.cards ?? [])]) {
      if (event.period && MATCH_TIMED_PERIODS.indexOf(event.period) > targetIndex) {
        throw new AppError("Phase correction is blocked because a goal or card is still recorded in a later period. Delete or correct that event first.", 409, "MATCH_PHASE_BEFORE_EVENT");
      }
    }
    if (phase.startsWith("extra_time_")) {
      if (match.stage === "group" || !match.tieBreakingRules.extraTime.isAllowed) throw new AppError("Extra Time is not enabled for this fixture.", 409, "EXTRA_TIME_DISABLED");
    }
    assertPhaseCorrectionPeriodsComplete(match, phase);
    if (phase.startsWith("penalty_shootout")) {
      const score = this.score(match);
      const tieLegs = match.tieRef ? await this._seasonMatchRepo.findByTieRef(String(match.seasonRef), String(match.tieRef)) : [];
      const aggregate = match.tieRef ? calculateKnockoutTieAggregate(tieLegs.map(leg => String(leg._id) === String(match._id) ? { ...leg, status: "completed" } : leg)) : null;
      const decidingScore = aggregate && match.legNumber === 2 ? { homeScore: aggregate.homeScore, awayScore: aggregate.awayScore } : score;
      if (match.stage === "group" || !match.tieBreakingRules.penaltyShootout.isAllowed || decidingScore.homeScore !== decidingScore.awayScore) {
        throw new AppError("Penalty Shootout is not valid for this fixture state.", 409, "SHOOTOUT_NOT_ALLOWED");
      }
      if (match.tieBreakingRules.extraTime.isAllowed && phase === "penalty_shootout" && match.phase !== "extra_time_completed" && match.phase !== "penalty_shootout" && match.phase !== "penalty_shootout_completed") {
        throw new AppError("Complete the configured Extra Time before correcting the phase to Penalty Shootout.", 409, "EXTRA_TIME_REQUIRED");
      }
      if (phase === "penalty_shootout_completed" && match.penaltyShootout?.status !== "completed") {
        throw new AppError("A completed shootout record is required for this phase.", 409, "SHOOTOUT_REQUIRED");
      }
    }
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) throw new AppError("A phase correction reason is required.", 422, "MATCH_AUDIT_REASON_REQUIRED");
    const correctedElapsed = resetElapsedPeriodsAfterPhaseCorrection(
      match.clock.periodElapsedSecondsByPeriod,
      targetIndex,
    );
    const clock: MatchClock = {
      ...match.clock,
      isRunning: false,
      clockStartedAt: null,
      periodElapsedSecondsByPeriod: correctedElapsed,
    };
    const pendingShootout = match.status === "live"
      && phase === "penalty_shootout"
      && match.penaltyShootout?.status === "completed"
      ? this.createPendingShootout(match, this.orderedShootoutKicks(match))
      : null;
    if (pendingShootout) assertPenaltyShootoutScore(match, pendingShootout);
    return this.persistOperation(
      match,
      {
        phase,
        clock,
        ...(pendingShootout
          ? { penaltyShootout: pendingShootout, winnerSeasonTeamRef: null }
          : {}),
      },
      "phase_correction",
      actor,
      reason,
    );
  }

  async reopenPenaltyShootout(id: string, input: import("./seasonMatch.dto.js").ReopenPenaltyShootoutDto, actor?: string): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    const isLiveShootout = match.status === "live"
      && (match.phase === "penalty_shootout_completed" || match.phase === "penalty_shootout");
    if (!isLiveShootout
      || match.stage === "group" || !match.tieBreakingRules.penaltyShootout.isAllowed
      || match.penaltyShootout?.status !== "completed"
      || match.resolution || match.tossDecision) {
      throw new AppError("Reopen the Completed Match first. A Penalty Shootout can only be reopened while the Match is Live.", 409, "SHOOTOUT_REOPEN_NOT_ALLOWED");
    }
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) {
      throw new AppError("Enter a reopening reason between 3 and 200 characters.", 422, "SHOOTOUT_REOPEN_REASON_REQUIRED", { reason: "A reopening reason is required" });
    }
    await this.assertShootoutOnFieldScoreRemainsTied(match, "reopen the Penalty Shootout");
    const actorRef = this.requireActor(actor);
    const currentKicks = this.orderedShootoutKicks(match);
    const pendingShootout = this.createPendingShootout(match, currentKicks);
    assertPenaltyShootoutScore(match, pendingShootout);
    const auditEntry: MatchAuditHistoryEntry = {
      action: "shootout_reopened",
      actor: actorRef,
      timestamp: new Date(),
      previousValue: this.auditSnapshot(match),
      newValue: this.auditSnapshot({
        ...match,
        status: "live",
        phase: "penalty_shootout",
        penaltyShootout: pendingShootout,
        winnerSeasonTeamRef: null,
      }),
      reason,
    };
    const saved = await this._seasonMatchRepo.reopenShootout(
      id, match.updatedAt, pendingShootout, auditEntry, null, null,
    );
    if (!saved) throw new AppError("The Match changed while the Penalty Shootout was being reopened. Refresh and try again.", 409, "SHOOTOUT_REOPEN_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Reopened Match could not be retrieved.", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async addShootoutKick(id: string, input: CreateShootoutKickDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.assertShootoutKickManagementAllowed(match);
    await this.assertShootoutOnFieldScoreRemainsTied(match, "record or correct Penalty Shootout kicks");
    const actorRef = this.requireEventActor(actor);
    const currentKicks = this.orderedShootoutKicks(match);
    const sequence = currentKicks.length ? currentKicks[currentKicks.length - 1]!.sequence + 1 : 1;
    const kick = await this.buildShootoutKick(match, sequence, input);
    const nextKicks = [...currentKicks, kick];
    this.assertAlternatingShootoutKickTeams(nextKicks);
    const shootout = this.createPendingShootout(match, nextKicks);
    assertPenaltyShootoutScore(match, shootout);
    const auditEntry = this.createShootoutKickAuditEntry(kick, "created", actorRef, null, this.auditReason(input.reason));
    const saved = await this._seasonMatchRepo.savePendingShootoutKickMutation(id, match.updatedAt, shootout, [auditEntry]);
    if (!saved) throw new AppError("The Match or Penalty Shootout changed while the kick was being recorded. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async updateShootoutKick(id: string, kickId: string, input: UpdateShootoutKickDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.assertShootoutKickManagementAllowed(match);
    await this.assertShootoutOnFieldScoreRemainsTied(match, "record or correct Penalty Shootout kicks");
    this.id(kickId, "shootout kick");
    const currentKicks = this.orderedShootoutKicks(match);
    const previousIndex = currentKicks.findIndex((item) => String(item._id) === kickId);
    const previous = currentKicks[previousIndex];
    if (!previous) throw new AppError("Penalty kick not found in this Match.", 404, "SHOOTOUT_KICK_NOT_FOUND");
    const actorRef = this.requireEventActor(actor);
    const targetPosition = input.sequence ?? previousIndex + 1;
    if (!Number.isSafeInteger(targetPosition) || targetPosition < 1 || targetPosition > currentKicks.length) {
      throw new AppError(
        `Kick number must be between 1 and ${currentKicks.length}.`,
        422,
        "SHOOTOUT_SEQUENCE_INVALID",
      );
    }
    const isReordered = targetPosition !== previousIndex + 1;
    const selectedTeamId = input.seasonTeamRef ?? String(previous.seasonTeamRef);
    const isTeamChanged = selectedTeamId !== String(previous.seasonTeamRef);
    const requiresNormalization = isReordered || isTeamChanged;
    const kick = await this.buildShootoutKick(match, requiresNormalization ? targetPosition : previous.sequence, {
      seasonTeamRef: selectedTeamId,
      playerRef: input.playerRef ?? String(previous.playerRef),
      result: input.result ?? previous.result,
    });
    kick._id = previous._id;
    kick.createdAt = previous.createdAt ?? match.createdAt;
    const remainingKicks = currentKicks.filter((item) => String(item._id) !== kickId);
    const nextKicks = requiresNormalization
      ? this.reorderShootoutKicks(match, [...remainingKicks, kick], kickId, targetPosition)
      : [...remainingKicks.slice(0, previousIndex), kick, ...remainingKicks.slice(previousIndex)];
    this.assertAlternatingShootoutKickTeams(nextKicks);
    const shootout = this.createPendingShootout(match, nextKicks);
    assertPenaltyShootoutScore(match, shootout);
    const auditReason = this.auditReason(input.reason, true);
    const auditEntries = nextKicks.flatMap((item) => {
      const original = currentKicks.find((current) => String(current._id) === String(item._id));
      if (!original) return [];
      const isEditedKick = String(item._id) === kickId;
      if (!isEditedKick && original.sequence === item.sequence) return [];
      return [this.createShootoutKickAuditEntry(item, "updated", actorRef, original, auditReason)];
    });
    const saved = await this._seasonMatchRepo.savePendingShootoutKickMutation(id, match.updatedAt, shootout, auditEntries, kickId);
    if (!saved) throw new AppError("The Match or Penalty Kick changed while the correction was being saved. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async deleteShootoutKick(id: string, kickId: string, actor?: string, reason?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.assertShootoutKickManagementAllowed(match);
    await this.assertShootoutOnFieldScoreRemainsTied(match, "record or correct Penalty Shootout kicks");
    this.id(kickId, "shootout kick");
    const currentKicks = this.orderedShootoutKicks(match);
    const previous = currentKicks.find((item) => String(item._id) === kickId);
    if (!previous) throw new AppError("Penalty kick not found in this Match.", 404, "SHOOTOUT_KICK_NOT_FOUND");
    const actorRef = this.requireEventActor(actor);
    const remainingKicks = currentKicks.filter((item) => String(item._id) !== kickId);
    const nextKicks = this.normalizeShootoutKicksAfterDeletion(match, remainingKicks);
    const shootout = this.createPendingShootout(match, nextKicks);
    assertPenaltyShootoutScore(match, shootout);
    const auditReason = this.auditReason(reason, true);
    const sequenceAuditEntries = nextKicks.flatMap((item) => {
      const original = currentKicks.find((current) => String(current._id) === String(item._id));
      if (!original || original.sequence === item.sequence) return [];
      return [this.createShootoutKickAuditEntry(item, "updated", actorRef, original, auditReason)];
    });
    const deleteAuditEntry = this.createShootoutKickAuditEntry(previous, "deleted", actorRef, previous, auditReason);
    const saved = await this._seasonMatchRepo.savePendingShootoutKickMutation(
      id, match.updatedAt, shootout, [...sequenceAuditEntries, deleteAuditEntry], kickId,
    );
    if (!saved) throw new AppError("The Match or Penalty Kick changed while the deletion was being saved. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  private assertShootoutKickManagementAllowed(match: SeasonMatchEntity): void {
    if (match.status !== "live" || match.phase !== "penalty_shootout" || match.stage === "group" || !match.tieBreakingRules.penaltyShootout.isAllowed) {
      throw new AppError("Penalty kicks can only be managed during an enabled knockout Penalty Shootout that is Live.", 409, "SHOOTOUT_MANAGEMENT_NOT_ALLOWED");
    }
    if (match.penaltyShootout?.status === "completed") {
      throw new AppError("A completed Penalty Shootout cannot be changed through pending kick operations.", 409, "SHOOTOUT_ALREADY_COMPLETED");
    }
  }

  private orderedShootoutKicks(match: SeasonMatchEntity): SeasonShootoutKick[] {
    const kicks = [...(match.penaltyShootout?.kicks ?? [])].sort((a, b) => a.sequence - b.sequence);
    if (kicks.some((item, index) => !item._id || !Number.isSafeInteger(item.sequence) || item.sequence < 1 || (index > 0 && item.sequence <= kicks[index - 1]!.sequence))) {
      throw new AppError("The recorded Penalty Shootout kick sequence is invalid.", 409, "SHOOTOUT_SEQUENCE_INVALID");
    }
    return kicks;
  }

  private assertAlternatingShootoutKickTeams(kicks: SeasonShootoutKick[]): void {
    const ordered = [...kicks].sort((a, b) => a.sequence - b.sequence);
    for (let index = 1; index < ordered.length; index += 1) {
      const previous = ordered[index - 1]!;
      const current = ordered[index]!;
      if (String(current.seasonTeamRef) === String(previous.seasonTeamRef)) {
        throw new AppError(
          "Penalty kicks must alternate between the home and away teams. Consecutive kicks by the same team are not allowed.",
          422,
          "SHOOTOUT_TEAM_SEQUENCE_INVALID",
        );
      }
    }
  }

  private reorderShootoutKicks(
    match: SeasonMatchEntity,
    kicks: SeasonShootoutKick[],
    editedKickId: string,
    targetPosition: number,
  ): SeasonShootoutKick[] {
    const editedKick = kicks.find((item) => String(item._id) === editedKickId);
    if (!editedKick) throw new AppError("Penalty kick not found in this Match.", 404, "SHOOTOUT_KICK_NOT_FOUND");

    const selectedTeamId = String(editedKick.seasonTeamRef);
    const homeTeamId = String(match.homeSeasonTeamRef);
    const awayTeamId = String(match.awaySeasonTeamRef);
    const otherTeamId = selectedTeamId === homeTeamId ? awayTeamId : homeTeamId;
    const remainingKicks = kicks
      .filter((item) => String(item._id) !== editedKickId)
      .sort((a, b) => a.sequence - b.sequence);
    const selectedTeamKicks = remainingKicks.filter((item) => String(item.seasonTeamRef) === selectedTeamId);
    const otherTeamKicks = remainingKicks.filter((item) => String(item.seasonTeamRef) === otherTeamId);

    const totalKicks = kicks.length;
    const expectedSelectedTeamKicks = targetPosition % 2 === 1
      ? Math.ceil(totalKicks / 2)
      : Math.floor(totalKicks / 2);
    if (
      selectedTeamKicks.length + 1 !== expectedSelectedTeamKicks ||
      otherTeamKicks.length !== totalKicks - expectedSelectedTeamKicks ||
      selectedTeamKicks.length + otherTeamKicks.length + 1 !== totalKicks
    ) {
      throw new AppError(
        "This kick cannot be moved to that position while keeping every recorded kick in alternating team order. Choose a position that matches the teams' recorded kick counts.",
        422,
        "SHOOTOUT_TEAM_SEQUENCE_INVALID",
      );
    }

    selectedTeamKicks.splice(Math.ceil(targetPosition / 2) - 1, 0, editedKick);
    const updatedAt = new Date();
    return Array.from({ length: totalKicks }, (_, index) => {
      const sequence = index + 1;
      const belongsToSelectedTeam = sequence % 2 === targetPosition % 2;
      const teamKicks = belongsToSelectedTeam ? selectedTeamKicks : otherTeamKicks;
      const currentKick = teamKicks[Math.floor(index / 2)];
      if (!currentKick) {
        throw new AppError("The recorded Penalty Shootout team order cannot be normalized.", 422, "SHOOTOUT_TEAM_SEQUENCE_INVALID");
      }
      return currentKick.sequence === sequence ? currentKick : { ...currentKick, sequence, updatedAt };
    });
  }

  private normalizeShootoutKicksAfterDeletion(
    match: SeasonMatchEntity,
    kicks: SeasonShootoutKick[],
  ): SeasonShootoutKick[] {
    const ordered = [...kicks].sort((a, b) => a.sequence - b.sequence);
    const homeTeamId = String(match.homeSeasonTeamRef);
    const awayTeamId = String(match.awaySeasonTeamRef);
    const homeKicks = ordered.filter((item) => String(item.seasonTeamRef) === homeTeamId);
    const awayKicks = ordered.filter((item) => String(item.seasonTeamRef) === awayTeamId);

    if (homeKicks.length + awayKicks.length !== ordered.length || Math.abs(homeKicks.length - awayKicks.length) > 1) {
      throw new AppError(
        "Deleting this kick would leave " + homeKicks.length + " home-team kicks and " + awayKicks.length +
          " away-team kicks. To keep the remaining sequence alternating, the two counts must be equal or differ by one. " +
          "Correct the team/number of a kick first, or delete a kick from the team with the extra recorded attempt.",
        422,
        "SHOOTOUT_TEAM_SEQUENCE_INVALID",
      );
    }
    if (!ordered.length) return [];

    const firstTeamId = homeKicks.length > awayKicks.length
      ? homeTeamId
      : awayKicks.length > homeKicks.length
        ? awayTeamId
        : String(ordered[0]!.seasonTeamRef);
    const firstTeamKicks = firstTeamId === homeTeamId ? homeKicks : awayKicks;
    const secondTeamKicks = firstTeamId === homeTeamId ? awayKicks : homeKicks;
    const updatedAt = new Date();

    return Array.from({ length: ordered.length }, (_, index) => {
      const sequence = index + 1;
      const teamKicks = index % 2 === 0 ? firstTeamKicks : secondTeamKicks;
      const kick = teamKicks[Math.floor(index / 2)];
      if (!kick) {
        throw new AppError(
          "The remaining Penalty Shootout kicks cannot be arranged into a valid alternating order.",
          422,
          "SHOOTOUT_TEAM_SEQUENCE_INVALID",
        );
      }
      return kick.sequence === sequence ? kick : { ...kick, sequence, updatedAt };
    });
  }

  private createPendingShootout(match: SeasonMatchEntity, kicks: SeasonShootoutKick[]): NonNullable<SeasonMatchFields["penaltyShootout"]> {
    let homeTeamScore = 0;
    let awayTeamScore = 0;
    for (const item of kicks) {
      if (item.result !== "scored") continue;
      if (String(item.seasonTeamRef) === String(match.homeSeasonTeamRef)) homeTeamScore += 1;
      else if (String(item.seasonTeamRef) === String(match.awaySeasonTeamRef)) awayTeamScore += 1;
    }
    return { status: "pending", homeTeamScore, awayTeamScore, kicks };
  }

  private async buildShootoutKick(
    match: SeasonMatchEntity,
    sequence: number,
    input: { seasonTeamRef: string; playerRef: string; result: import("./seasonMatch.types.js").ShootoutKickResult },
  ): Promise<SeasonShootoutKick> {
    if (input.seasonTeamRef !== String(match.homeSeasonTeamRef) && input.seasonTeamRef !== String(match.awaySeasonTeamRef)) {
      throw new AppError("The kicking team must be one of the teams participating in this Match.", 422, "INVALID_SHOOTOUT_TEAM");
    }
    const [player, lot] = await Promise.all([
      this._seasonMatchRepo.findPlayer(input.playerRef),
      this._seasonMatchRepo.findSoldLot(String(match.seasonRef), input.playerRef),
    ]);
    if (!player || player.status !== "active" || !lot || String(lot.seasonTeamRef) !== input.seasonTeamRef) {
      throw new AppError("The selected player must be an active player assigned to the kicking team in this Season.", 422, "INVALID_SHOOTOUT_PLAYER");
    }
    const now = new Date();
    return {
      _id: new Types.ObjectId(), sequence,
      seasonTeamRef: new Types.ObjectId(input.seasonTeamRef),
      playerRef: new Types.ObjectId(input.playerRef),
      result: input.result, createdAt: now, updatedAt: now,
    };
  }

  private async getShootoutOnFieldScore(match: SeasonMatchEntity): Promise<{ homeScore: number; awayScore: number }> {
    const score = this.score(match);
    if (!match.tieRef) return score;
    if (match.legNumber !== 2) {
      throw new AppError(
        "Penalty Shootout is available only in the deciding second leg of a two-legged knockout tie.",
        409,
        "FIRST_LEG_DECIDING_STAGE_NOT_ALLOWED",
      );
    }
    const legs = await this._seasonMatchRepo.findByTieRef(String(match.seasonRef), String(match.tieRef));
    const aggregate = calculateKnockoutTieAggregate(legs.map((leg) =>
      String(leg._id) === String(match._id)
        ? { ...leg, status: "completed", goals: match.goals }
        : leg,
    ));
    if (!aggregate?.isComplete) {
      throw new AppError(
        "Both legs of the knockout tie must be completed before the Penalty Shootout score can be validated.",
        409,
        "KNOCKOUT_TIE_LEG_INCOMPLETE",
      );
    }
    return { homeScore: aggregate.homeScore, awayScore: aggregate.awayScore };
  }

  private assertShootoutOnFieldScoreIsTied(
    score: { homeScore: number; awayScore: number },
    isAggregate: boolean,
    action: string,
  ): void {
    if (score.homeScore === score.awayScore) return;
    const scoreLabel = isAggregate ? "aggregate score" : "on-field score";
    throw new AppError(
      `Cannot ${action}: the ${scoreLabel} is ${score.homeScore}-${score.awayScore}, not level. Correct the on-field goal events until the score is tied, then try again.`,
      409,
      "SHOOTOUT_ON_FIELD_SCORE_NOT_TIED",
      { score: `Current ${scoreLabel}: ${score.homeScore}-${score.awayScore}.` },
    );
  }

  private async assertShootoutOnFieldScoreRemainsTied(match: SeasonMatchEntity, action: string): Promise<void> {
    const score = await this.getShootoutOnFieldScore(match);
    this.assertShootoutOnFieldScoreIsTied(
      score,
      Boolean(match.tieRef && match.legNumber === 2),
      action,
    );
  }

  private score(match: { homeSeasonTeamRef: unknown; awaySeasonTeamRef: unknown; goals: Array<{ scoringSeasonTeamRef: unknown }>; resolution?: SeasonMatchFields["resolution"] }): { homeScore: number; awayScore: number } {
    if (match.resolution?.decision === "void") return { homeScore: 0, awayScore: 0 };
    if (match.resolution?.decision === "official_result" && match.resolution.officialResult) {
      return {
        homeScore: match.resolution.officialResult.homeScore,
        awayScore: match.resolution.officialResult.awayScore,
      };
    }
    let homeScore = 0;
    let awayScore = 0;
    const home = String(match.homeSeasonTeamRef);
    const away = String(match.awaySeasonTeamRef);
    for (const goal of match.goals ?? []) {
      if (String(goal.scoringSeasonTeamRef) === home) homeScore += 1;
      else if (String(goal.scoringSeasonTeamRef) === away) awayScore += 1;
    }
    return { homeScore, awayScore };
  }

  async create(
    seasonId: string,
    input: CreateSeasonMatchDto,
  ): Promise<SeasonMatchResponseDto> {
    this.id(seasonId, "season");
    const season = await this._seasonMatchRepo.findSeason(seasonId);
    if (!season || season.status !== "active")
      throw new AppError(
        "Fixtures can only be created after the season has been activated",
        409,
        "SEASON_NOT_FIXTURE_READY",
      );
    if (season.auctionLifecycleStatus !== "completed")
      throw new AppError(
        "Complete the auction and validate every team roster before creating fixtures.",
        409,
        "AUCTION_NOT_COMPLETED",
      );
    this.assertGroupStageFixtureState(season, input.stage);
    if (season.groupStageEnabled !== false) {
      const readiness = await this._seasonMatchRepo.getGroupReadiness(seasonId);
      const blockers = getFixtureGroupReadinessBlockers(true, readiness);
      if (blockers.length)
        throw new AppError(
          "Assign every participating team to a valid group before creating fixtures.",
          409,
          "SEASON_GROUPS_INCOMPLETE",
          {
            groups: blockers.join("; "),
          },
        );
    }
    if (!season.matchRules)
      throw new AppError(
        "Match rules are unavailable for this historical season",
        409,
        "SEASON_RULES_UNAVAILABLE",
      );
    if (input.stage === "group" && season.groupStageEnabled === false)
      throw new AppError(
        "Group-stage fixtures are disabled for this season",
        409,
        "GROUP_STAGE_DISABLED",
      );
    this.assertKickoffWithinSeason(season, input.kickoffAt);
    if (await this._seasonMatchRepo.findByNumber(seasonId, input.matchNumber))
      throw new AppError(
        "Match number already exists in this season",
        409,
        "DUPLICATE_MATCH_NUMBER",
      );
    const homeId = input.homeSeasonTeamRef,
      awayId = input.awaySeasonTeamRef;
    const fixtureFormats = getSeasonFixtureFormats(season.fixtureFormats, season.homeAndAwayFixtures ?? false);
    const fixtureFormat = getFixtureLegFormat(input.stage, fixtureFormats);
    const legNumber = (input.legNumber ?? 1) as 1 | 2;
    if (fixtureFormat === "single_leg" && (legNumber !== 1 || input.tieRef)) throw new AppError("Single-leg fixtures cannot have a second leg or tie reference.", 422, "FIXTURE_LEG_FORMAT_INVALID");
    if (fixtureFormat === "two_leg" && legNumber === 2 && !input.tieRef) throw new AppError("Select the existing first-leg tie when creating the second leg.", 422, "FIXTURE_TIE_REQUIRED");
    let tieRef: Types.ObjectId | null = null;
    if (fixtureFormat === "two_leg" && input.stage !== "group") {
      if (legNumber === 1) tieRef = new Types.ObjectId();
      else {
        const legs = await this._seasonMatchRepo.findByTieRef(seasonId, input.tieRef!);
        const firstLeg = legs.find(leg => leg.legNumber === 1);
        if (legs.length !== 1 || !firstLeg || firstLeg.stage !== input.stage || String(firstLeg.homeSeasonTeamRef) !== awayId || String(firstLeg.awaySeasonTeamRef) !== homeId) {
          throw new AppError("The second leg must reverse the participating teams from the selected first leg.", 422, "FIXTURE_TIE_INVALID");
        }
        tieRef = new Types.ObjectId(input.tieRef!);
      }
    }
    await this.validateSeasonTeams(
      seasonId,
      homeId,
      awayId,
      input.stage,
      input.groupRef ?? null,
    );
    await this.validateFixturePair(
      seasonId,
      input.stage,
      input.groupRef ?? null,
      input.roundNumber,
      homeId,
      awayId,
      fixtureFormat === "two_leg",
      undefined,
      legNumber,
      tieRef ? String(tieRef) : null,
    );
    const venue = await this._seasonMatchRepo.findVenue(input.venueRef);
    if (!isActiveFixtureVenue(venue))
      throw new AppError(
        "Choose an active venue from the venue list",
        422,
        "INVALID_VENUE",
        { venueRef: "Choose an active venue" },
      );
    await this.validateKnockoutQualification(
      seasonId,
      input.stage,
      homeId,
      awayId,
      season,
    );
    const matchDurationMinutes=input.matchDurationMinutes??season.matchRules.defaultMatchDurationMinutes;
    const firstLegOfTwoLegTie = fixtureFormat === "two_leg" && input.stage !== "group" && legNumber === 1;
    const tieBreakingRules=input.stage==="group" || firstLegOfTwoLegTie?{
      extraTime:{isAllowed:false,durationMinutes:season.matchRules.extraTime.defaultDurationMinutes},
      penaltyShootout:{isAllowed:false},
    }:{
      extraTime:{isAllowed:input.tieBreakingRules?.extraTime.isAllowed??season.matchRules.extraTime.isAllowedByDefault,durationMinutes:input.tieBreakingRules?.extraTime.durationMinutes??season.matchRules.extraTime.defaultDurationMinutes},
      penaltyShootout:{isAllowed:input.tieBreakingRules?.penaltyShootout.isAllowed??season.matchRules.penaltyShootout.isAllowedByDefault},
    };
    if(input.stage==="group"&&(tieBreakingRules.extraTime.isAllowed||tieBreakingRules.penaltyShootout.isAllowed))throw new AppError("Group-stage fixtures cannot enable Extra Time or Penalty Shootout",422,"GROUP_TIE_BREAKING_RULES");
    const fields: SeasonMatchFields = {
      seasonRef: new Types.ObjectId(seasonId),
      matchNumber: input.matchNumber,
      roundNumber: input.roundNumber,
      legNumber,
      tieRef,
      stage: input.stage,
      groupRef:
        input.stage === "group" && input.groupRef
          ? new Types.ObjectId(input.groupRef)
          : null,
      kickoffAt: input.kickoffAt,
      venueRef: new Types.ObjectId(input.venueRef),
      homeSeasonTeamRef: new Types.ObjectId(homeId),
      awaySeasonTeamRef: new Types.ObjectId(awayId),
      status: "scheduled",
      matchDurationMinutes,
      tieBreakingRules,
      actualStartedAt:null,
      phase:null,
      clock:{isRunning:false,clockStartedAt:null,periodElapsedSecondsByPeriod:{firstHalf:0,secondHalf:0,extraTimeFirstHalf:0,extraTimeSecondHalf:0}},
      goals: [],
      penaltyShootout: null,
      winnerSeasonTeamRef: null,
      notes: input.notes ?? null,
      resolutionHistory: [],
    };
    const created = await this._seasonMatchRepo.create(
      fields,
      fixtureFormat === "two_leg",
    );
    const populated = await this._seasonMatchRepo.findPopulatedById(String(created._id));
    if (!populated)
      throw new AppError(
        "Created fixture could not be retrieved",
        500,
        "MATCH_CREATE_FAILED",
      );
    return this.map(populated);
  }
  async update(
    id: string,
    input: UpdateSeasonMatchDto,
    changedBy?: string,
  ): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    const existing = await this._seasonMatchRepo.findById(id);
    if (!existing) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    const allowedFields = new Set(["matchNumber", "roundNumber", "legNumber", "tieRef", "stage", "groupRef", "kickoffAt", "venueRef", "homeSeasonTeamRef", "awaySeasonTeamRef", "notes", "matchDurationMinutes"]);
    const unsupportedFields = Object.keys(input).filter(field => !allowedFields.has(field));
    if (unsupportedFields.length) throw new AppError("Match status, phase, clock, tie-breaking rules and shootout must use their dedicated Match operations.", 422, "MATCH_OPERATION_REQUIRES_DEDICATED_ENDPOINT");
    if (["completed", "cancelled", "abandoned"].includes(existing.status)) {
      throw new AppError("Completed, Cancelled and Abandoned matches are terminal. Use the audited correction workflow where permitted.", 409, "MATCH_TERMINAL");
    }
    const coreFields = ["kickoffAt", "homeSeasonTeamRef", "awaySeasonTeamRef", "stage", "groupRef", "roundNumber", "legNumber", "tieRef", "matchNumber", "venueRef", "matchDurationMinutes"] as const;
    const coreMutation = coreFields.some(field => input[field] !== undefined);
    if (existing.actualStartedAt && coreMutation) {
      throw new AppError("Fixture identity, schedule, participants, venue and regular duration are immutable after the first actual kickoff, including after postponement.", 409, "FIXTURE_LOCKED_AFTER_KICKOFF");
    }
    if (existing.status === "postponed" && Object.keys(input).length > 0) {
      throw new AppError("Postponed fixtures can only be rescheduled or cancelled before kickoff, or resumed/abandoned after kickoff.", 409, "MATCH_DETAILS_EDIT_NOT_ALLOWED");
    }
    const season = await this._seasonMatchRepo.findSeason(String(existing.seasonRef));
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (season.status !== "active") throw new AppError("Match management is available only while the season is Active.", 409, "SEASON_NOT_ACTIVE");
    this.assertGroupStageFixtureState(season, input.stage ?? existing.stage);
    if (existing.status !== "scheduled" && coreMutation) {
      throw new AppError("Only not-yet-started Scheduled fixtures can be edited. Use the dedicated reschedule or Match operations for other states.", 409, "MATCH_DETAILS_EDIT_NOT_ALLOWED");
    }
    if (season.auctionLifecycleStatus !== "completed") {
      throw new AppError("Complete the auction before editing fixture details or schedules.", 409, "AUCTION_NOT_COMPLETED");
    }
    if (input.matchDurationMinutes !== undefined
      && (!Number.isSafeInteger(input.matchDurationMinutes) || input.matchDurationMinutes < 10 || input.matchDurationMinutes > 120 || input.matchDurationMinutes % 2 !== 0)) {
      throw new AppError("Regular match duration must be an even whole number from 10 through 120 minutes.", 422, "INVALID_MATCH_DURATION");
    }

    const homeId = input.homeSeasonTeamRef ?? String(existing.homeSeasonTeamRef);
    const awayId = input.awaySeasonTeamRef ?? String(existing.awaySeasonTeamRef);
    const stage = input.stage ?? existing.stage;
    const groupId = input.groupRef === undefined
      ? (existing.groupRef ? String(existing.groupRef) : null)
      : input.groupRef;
    const roundNumber = input.roundNumber ?? existing.roundNumber;
    const legNumber = (input.legNumber ?? existing.legNumber ?? 1) as 1 | 2;
    const tieRefValue = input.tieRef === undefined ? (existing.tieRef ? String(existing.tieRef) : null) : input.tieRef;
    const fixtureFormats = getSeasonFixtureFormats(season.fixtureFormats, season.homeAndAwayFixtures ?? false);
    const fixtureFormat = getFixtureLegFormat(stage, fixtureFormats);
    if (fixtureFormat === "single_leg" && (legNumber !== 1 || tieRefValue)) throw new AppError("Single-leg fixtures cannot have a second leg or tie reference.", 422, "FIXTURE_LEG_FORMAT_INVALID");
    if (fixtureFormat === "two_leg" && stage !== "group" && legNumber === 2 && !tieRefValue) throw new AppError("A second knockout leg must reference its first leg.", 422, "FIXTURE_TIE_REQUIRED");
    if (fixtureFormat === "two_leg" && stage !== "group" && legNumber === 2) {
      const tieLegs = await this._seasonMatchRepo.findByTieRef(String(existing.seasonRef), tieRefValue!);
      const firstLeg = tieLegs.find(leg => leg.legNumber === 1);
      const duplicateSecond = tieLegs.some(leg => leg.legNumber === 2 && String(leg._id) !== id);
      if (!firstLeg || firstLeg.stage !== stage || String(firstLeg.homeSeasonTeamRef) !== awayId || String(firstLeg.awaySeasonTeamRef) !== homeId || duplicateSecond) {
        throw new AppError("The second leg must reverse the selected first-leg tie and cannot be duplicated.", 409, "FIXTURE_TIE_INVALID");
      }
    }
    const venueRef = input.venueRef ?? String(existing.venueRef);
    const kickoffAt = input.kickoffAt ?? existing.kickoffAt;

    if (coreMutation) {
      if (!season.matchRules) throw new AppError("Match rules are unavailable for this historical season.", 409, "SEASON_RULES_UNAVAILABLE");
      await this.validateSeasonTeams(String(existing.seasonRef), homeId, awayId, stage, groupId);
      const pairChanged = homeId !== String(existing.homeSeasonTeamRef)
        || awayId !== String(existing.awaySeasonTeamRef)
        || stage !== existing.stage
        || groupId !== (existing.groupRef ? String(existing.groupRef) : null)
        || roundNumber !== existing.roundNumber;
      if (pairChanged) {
        await this.validateFixturePair(String(existing.seasonRef), stage, groupId, roundNumber, homeId, awayId, fixtureFormat === "two_leg", id, legNumber, tieRefValue);
      }
      const venue = await this._seasonMatchRepo.findVenue(venueRef);
      if (!isActiveFixtureVenue(venue)) {
        throw new AppError("Choose an active venue from the venue list.", 422, "INVALID_VENUE", { venueRef: "Choose an active venue" });
      }
      this.assertKickoffWithinSeason(season, kickoffAt);
      if (stage === "group" && season.groupStageEnabled === false) throw new AppError("Group-stage fixtures are disabled for this season.", 409, "GROUP_STAGE_DISABLED");
      await this.validateKnockoutQualification(String(existing.seasonRef), stage, homeId, awayId, season);
      if (input.matchNumber !== undefined && input.matchNumber !== existing.matchNumber) {
        const duplicate = await this._seasonMatchRepo.findByNumber(String(existing.seasonRef), input.matchNumber);
        if (duplicate && String(duplicate._id) !== id) throw new AppError("Match number already exists in this season.", 409, "DUPLICATE_MATCH_NUMBER");
      }
    }

    const data: Partial<SeasonMatchFields> = {};
    if (input.matchNumber !== undefined) data.matchNumber = input.matchNumber;
    if (input.roundNumber !== undefined) data.roundNumber = input.roundNumber;
    if (input.legNumber !== undefined) data.legNumber = input.legNumber as 1 | 2;
    if (input.tieRef !== undefined) data.tieRef = input.tieRef ? new Types.ObjectId(input.tieRef) : null;
    if (input.stage !== undefined) data.stage = input.stage;
    if (input.groupRef !== undefined) data.groupRef = stage === "group" && groupId ? new Types.ObjectId(groupId) : null;
    if (input.kickoffAt !== undefined) data.kickoffAt = input.kickoffAt;
    if (input.venueRef !== undefined) data.venueRef = new Types.ObjectId(input.venueRef);
    if (input.homeSeasonTeamRef !== undefined) data.homeSeasonTeamRef = new Types.ObjectId(input.homeSeasonTeamRef);
    if (input.awaySeasonTeamRef !== undefined) data.awaySeasonTeamRef = new Types.ObjectId(input.awaySeasonTeamRef);
    if (input.matchDurationMinutes !== undefined) data.matchDurationMinutes = input.matchDurationMinutes;
    if (stage !== existing.stage) {
      if (!season.matchRules) throw new AppError("Season match defaults are unavailable for fixture stage conversion.", 409, "SEASON_RULES_UNAVAILABLE");
      data.tieBreakingRules = resolveFixtureTieBreakingRulesForStage(
        existing.stage,
        stage,
        existing.tieBreakingRules,
        season.matchRules,
      );
    }
    if (input.notes !== undefined) data.notes = input.notes ?? null;

    const saved = await this._seasonMatchRepo.update(
      id,
      data,
      fixtureFormat === "two_leg",
      undefined,
      { requireEditableWithoutEvents: false, requireAuctionCompleted: true },
    );
    if (!saved) throw new AppError("Match changed during fixture update. Refresh and try again.", 409, "MATCH_OPERATION_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated fixture could not be retrieved.", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }
  async reschedule(
    id: string,
    input: import("./seasonMatch.dto.js").RescheduleSeasonMatchDto,
    changedBy?: string,
  ): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    const existing = await this._seasonMatchRepo.findById(id);
    if (!existing) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    if (existing.status !== "postponed") {
      throw new AppError("Only Postponed matches can be rescheduled", 409, "MATCH_NOT_POSTPONED");
    }
    if (existing.actualStartedAt) {
      throw new AppError("A Match that has already kicked off must resume in its preserved phase or be abandoned; it cannot be rescheduled as a new fixture.", 409, "STARTED_MATCH_RESCHEDULE_NOT_ALLOWED");
    }
    assertMatchStatusTransition(existing.status, "scheduled");
    const season = await this._seasonMatchRepo.findSeason(String(existing.seasonRef));
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (season.auctionLifecycleStatus !== "completed") {
      throw new AppError("Complete the auction before rescheduling this fixture.", 409, "AUCTION_NOT_COMPLETED");
    }
    if (season.status !== "active") {
      throw new AppError("Matches can only be rescheduled while the season is Active.", 409, "SEASON_NOT_ACTIVE");
    }
    if (!(input.kickoffAt instanceof Date) || Number.isNaN(input.kickoffAt.getTime())) {
      throw new AppError("A valid new match date and kick-off time are required", 422, "RESCHEDULE_KICKOFF_REQUIRED", {
        kickoffAt: "Enter a valid date and kick-off time",
      });
    }
    if (input.kickoffAt.getTime() === existing.kickoffAt.getTime()) {
      throw new AppError("Choose a new date or kick-off time different from the postponed fixture", 422, "RESCHEDULE_KICKOFF_UNCHANGED", {
        kickoffAt: "Choose a different date or time",
      });
    }
    this.assertKickoffWithinSeason(season, input.kickoffAt);
    const reason = input.reason?.trim() ?? null;
    if (reason !== null && (reason.length < 3 || reason.length > 200)) {
      throw new AppError("Enter a rescheduling reason between 3 and 200 characters", 422, "INVALID_RESCHEDULE_REASON", {
        reason: "Reason must contain 3 to 200 characters",
      });
    }
    if (!changedBy || !Types.ObjectId.isValid(changedBy)) {
      throw new AppError("An authenticated user is required to reschedule a match", 401, "UNAUTHENTICATED");
    }
    return this.persistOperation(
      existing,
      { status: "scheduled", kickoffAt: input.kickoffAt },
      "status_change",
      changedBy,
      reason,
      false,
      true,
    );
  }

  async setManOfTheMatch(
    id: string,
    input: import("./seasonMatch.dto.js").SetSeasonMatchManOfTheMatchDto,
    actor?: string,
  ): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    this.id(input.playerRef, "player");
    this.id(input.seasonTeamRef, "season team");
    const actorId = this.requireActor(actor);
    const existing = await this._seasonMatchRepo.findById(id);
    if (!existing) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    if (existing.status !== "completed") throw new AppError("Man of the Match can be recorded only after the Match is completed.", 409, "MATCH_NOT_COMPLETED");
    const season = await this._seasonMatchRepo.findSeason(String(existing.seasonRef));
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (season.status !== "active") throw new AppError("Man of the Match can be recorded while the season is Active. Completed and Archived seasons are read-only.", 409, "SEASON_NOT_ACTIVE");
    const participatingTeams = [String(existing.homeSeasonTeamRef), String(existing.awaySeasonTeamRef)];
    if (!participatingTeams.includes(input.seasonTeamRef)) {
      throw new AppError("Choose one of the two teams that played this Match.", 422, "INVALID_MAN_OF_THE_MATCH_TEAM", { seasonTeamRef: "The selected team did not participate in this Match" });
    }
    const [player, lot] = await Promise.all([
      this._seasonMatchRepo.findPlayer(input.playerRef),
      this._seasonMatchRepo.findMatchAwardLot(String(existing.seasonRef), input.seasonTeamRef, input.playerRef),
    ]);
    if (!player || !lot) {
      throw new AppError("The selected player must belong to the chosen participating team in this season.", 422, "INVALID_MAN_OF_THE_MATCH_PLAYER", { playerRef: "Choose a player from one of the two participating teams" });
    }
    const awardedAt = new Date();
    const saved = await this._seasonMatchRepo.saveManOfTheMatch(id, {
      playerRef: new Types.ObjectId(input.playerRef),
      seasonTeamRef: new Types.ObjectId(input.seasonTeamRef),
      awardedAt,
      awardedBy: actorId,
      updatedAt: awardedAt,
    }, existing.updatedAt);
    if (!saved) throw new AppError("This Match changed while the Man of the Match award was being saved. Refresh and try again.", 409, "MAN_OF_THE_MATCH_CONFLICT");
    return this.get(id);
  }

  async clearManOfTheMatch(id: string, actor?: string): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    this.requireActor(actor);
    const existing = await this._seasonMatchRepo.findById(id);
    if (!existing) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    if (existing.status !== "completed") throw new AppError("Man of the Match can be removed only from a completed Match.", 409, "MATCH_NOT_COMPLETED");
    const season = await this._seasonMatchRepo.findSeason(String(existing.seasonRef));
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (season.status !== "active") throw new AppError("Completed and Archived seasons are read-only.", 409, "SEASON_NOT_ACTIVE");
    if (!existing.manOfTheMatch) throw new AppError("No Man of the Match award is recorded for this fixture.", 404, "MAN_OF_THE_MATCH_NOT_FOUND");
    const saved = await this._seasonMatchRepo.saveManOfTheMatch(id, null, existing.updatedAt);
    if (!saved) throw new AppError("This Match changed while the Man of the Match award was being removed. Refresh and try again.", 409, "MAN_OF_THE_MATCH_CONFLICT");
    return this.get(id);
  }

  async correctCompletedMatch(
    id: string,
    input: import("./seasonMatch.dto.js").CorrectCompletedMatchDto,
    correctedBy?: string,
  ): Promise<SeasonMatchResponseDto> {
    this.id(id, "match");
    if (!correctedBy || !Types.ObjectId.isValid(correctedBy))
      throw new AppError(
        "An authenticated administrator is required to correct a completed match",
        403,
        "FORBIDDEN",
      );
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200)
      throw new AppError(
        "Enter a correction reason between 3 and 200 characters",
        422,
        "MATCH_CORRECTION_REASON_REQUIRED",
        { reason: "A correction reason is required" },
      );
    const existing = await this._seasonMatchRepo.findById(id);
    if (!existing)
      throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    if (existing.status !== "completed") throw new AppError("Only Completed matches can use the correction workflow", 409, "MATCH_NOT_COMPLETED");
    if (existing.tossDecision) throw new AppError("This match was decided by Toss. Ordinary score and goal-event correction is disabled so the recorded Toss winner cannot become inconsistent. A separate audited Toss-correction workflow is required.", 409, "MATCH_TOSS_CORRECTION_NOT_ALLOWED");
    if (existing.resolution?.decision === "official_result") throw new AppError("Official committee results cannot be changed through goal-event correction. Use a dedicated audited official-result correction workflow.", 409, "OFFICIAL_RESULT_CORRECTION_NOT_ALLOWED");
    const season = await this._seasonMatchRepo.findSeason(String(existing.seasonRef));
    if (!season)
      throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (season.status !== "active")
      throw new AppError(
        "Completed match corrections are available only while the season is Active.",
        409,
        "SEASON_NOT_ACTIVE",
      );
    this.assertGroupStageFixtureState(season, existing.stage);
    if (!season.matchRules)
      throw new AppError(
        "Match rules are unavailable for this historical season",
        409,
        "SEASON_RULES_UNAVAILABLE",
      );
    const correctedAt = new Date();
    const reusedGoalIds = new Set<string>();
    const correctedGoals = await Promise.all(
      input.goals.map(async (goal) => {
        const existingGoal = existing.goals.find((candidate) => {
          const candidateId = String(candidate._id);
          return (
            !reusedGoalIds.has(candidateId) &&
            String(candidate.scoringSeasonTeamRef) ===
              goal.scoringSeasonTeamRef &&
            String(candidate.scorerPlayerRef ?? "") ===
              (goal.scorerPlayerRef ?? "") &&
            candidate.goalType === goal.goalType
          );
        });
        if (existingGoal) {
          reusedGoalIds.add(String(existingGoal._id));
          const timingWasSupplied = goal.period != null || goal.minute != null || goal.addedMinutes != null;
          const existingHasTiming = existingGoal.period != null || existingGoal.minute != null;
          const timing = timingWasSupplied || existingHasTiming
            ? resolveMatchEventTiming(existing, goal, new Date(), existingGoal, true)
            : {};
          // Preserve unchanged historical player/team identities even when the
          // player was later inactivated or the sold-lot record is no longer live.
          // Any explicit timing correction still goes through clock validation.
          return { ...existingGoal, isPenalty: goal.isPenalty ?? existingGoal.isPenalty ?? false, ...timing };
        }
        return {
          ...(await this.buildGoal(existing, goal, true)),
          _id: new Types.ObjectId(),
          createdAt: correctedAt,
        };
      }),
    );
    const reusedCardIds = new Set<string>();
    const correctedCards = input.cards === undefined
      ? (existing.cards ?? []).map((card) => ({ ...card }))
      : await Promise.all(input.cards.map(async (card) => {
          const previous = card._id ? existing.cards?.find((candidate) => String(candidate._id) === card._id) : undefined;
          if (card._id && !previous) throw new AppError("A corrected card no longer exists. Refresh and try again.", 409, "MATCH_CARD_CORRECTION_CONFLICT");
          if (previous && reusedCardIds.has(String(previous._id))) throw new AppError("A card cannot appear more than once in the correction.", 422, "DUPLICATE_CORRECTED_CARD");
          if (previous) reusedCardIds.add(String(previous._id));
          const value = await this.buildCompletedCorrectionCard(existing, card, previous);
          value._id = previous?._id ?? new Types.ObjectId();
          value.createdAt = previous?.createdAt ?? correctedAt;
          return value;
        }));
    const shootout = input.penaltyShootout
      ? this.buildShootout(input.penaltyShootout)
      : null;
    if (shootout)
      await this.validateShootout(
        String(existing.seasonRef),
        existing,
        shootout,
      );
    const reusedOnFieldPenaltyIds = new Set<string>();
    const correctedOnFieldPenaltyEvents = input.onFieldPenaltyEvents === undefined
      ? (existing.onFieldPenaltyEvents ?? []).map((event) => ({ ...event }))
      : await Promise.all(input.onFieldPenaltyEvents.map(async (event) => {
          const previous = event._id ? existing.onFieldPenaltyEvents?.find((candidate) => String(candidate._id) === event._id) : undefined;
          if (event._id && !previous) throw new AppError("A corrected on-field penalty no longer exists. Refresh and try again.", 409, "MATCH_PENALTY_CORRECTION_CONFLICT");
          if (previous && reusedOnFieldPenaltyIds.has(String(previous._id))) throw new AppError("An on-field penalty cannot appear more than once in the correction.", 422, "DUPLICATE_CORRECTED_PENALTY");
          if (previous) reusedOnFieldPenaltyIds.add(String(previous._id));
          const value = await this.buildCompletedCorrectionOnFieldPenalty(existing, event, previous);
          value._id = previous?._id ?? new Types.ObjectId();
          value.createdAt = previous?.createdAt ?? correctedAt;
          const eventChanged = !previous
            || String(previous.seasonTeamRef) !== String(value.seasonTeamRef)
            || String(previous.playerRef) !== String(value.playerRef)
            || previous.result !== value.result
            || (previous.period ?? null) !== (value.period ?? null)
            || (previous.minute ?? null) !== (value.minute ?? null)
            || (previous.addedMinutes ?? 0) !== (value.addedMinutes ?? 0);
          value.updatedAt = eventChanged ? correctedAt : previous?.updatedAt ?? previous?.createdAt ?? correctedAt;
          return value;
        }));
    const correctedMatch: SeasonMatchEntity = {
      ...existing,
      status: "completed",
      goals: correctedGoals,
      cards: correctedCards,
      onFieldPenaltyEvents: correctedOnFieldPenaltyEvents,
      penaltyShootout: shootout,
      winnerSeasonTeamRef: null,
    };
    const correctedScoreBeforeWinner = this.score(correctedMatch);
    let tieWinnerUpdate: {
      tieRef: Types.ObjectId;
      decidingLegId: Types.ObjectId;
      previousWinnerSeasonTeamRef: Types.ObjectId | null;
      winnerSeasonTeamRef: Types.ObjectId | null;
      eliminationReason: string;
    } | undefined;
    let winner: Types.ObjectId | null;
    if (existing.stage === "group") {
      winner = correctedScoreBeforeWinner.homeScore === correctedScoreBeforeWinner.awayScore ? null : this.calculateWinner(correctedMatch, season.matchRules, season.pointsRules);
    } else if (existing.tieRef) {
      const legs = await this._seasonMatchRepo.findByTieRef(String(existing.seasonRef), String(existing.tieRef));
      const decidingLeg = legs.find(leg => leg.legNumber === 2);
      const aggregate = calculateKnockoutTieAggregate(legs.map(leg => String(leg._id) === id
        ? { ...leg, status: "completed", goals: correctedGoals, penaltyShootout: shootout }
        : leg));
      if (existing.legNumber === 1) {
        winner = null;
        if (decidingLeg?.status === "completed") {
          const nextTieWinner = aggregate ? getKnockoutTieDecidingWinner(aggregate, decidingLeg) : null;
          tieWinnerUpdate = {
            tieRef: new Types.ObjectId(existing.tieRef),
            decidingLegId: decidingLeg._id,
            previousWinnerSeasonTeamRef: decidingLeg.winnerSeasonTeamRef ?? null,
            winnerSeasonTeamRef: nextTieWinner ? new Types.ObjectId(nextTieWinner) : null,
            eliminationReason: knockoutEliminationReason(existing.stage, decidingLeg.matchNumber),
          };
        }
      } else {
        const tieWinner = aggregate && decidingLeg ? getKnockoutTieDecidingWinner(aggregate, { ...decidingLeg, goals: correctedGoals, penaltyShootout: shootout }) : null;
        winner = tieWinner ? new Types.ObjectId(tieWinner) : null;
        if (!winner) throw new AppError("The corrected second leg leaves the aggregate tie unresolved. Complete the configured deciding procedure before saving the correction.", 409, "KNOCKOUT_DECISION_REQUIRED");
      }
    } else {
      winner = this.calculateWinner(correctedMatch, season.matchRules, season.pointsRules);
    }
    correctedMatch.winnerSeasonTeamRef = winner;
    const rules = await import("./seasonMatch.completionRules.js");
    const originalScore = rules.deriveMatchScore(existing),
      correctedScore = rules.deriveMatchScore(correctedMatch);
    const snapshot = (
      match: SeasonMatchEntity,
      score: { homeScore: number; awayScore: number },
    ) => ({
      homeScore: score.homeScore,
      awayScore: score.awayScore,
      goals: match.goals.map((goal) => ({ ...goal })),
      cards: (match.cards ?? []).map((card) => ({ ...card })),
      onFieldPenaltyEvents: (match.onFieldPenaltyEvents ?? []).map((event) => ({ ...event })),
      penaltyShootout: match.penaltyShootout
        ? {
            ...match.penaltyShootout,
            kicks: match.penaltyShootout.kicks.map((kick) => ({ ...kick })),
          }
        : null,
      winnerSeasonTeamRef: match.winnerSeasonTeamRef,
    });
    const historyEntry: import("./seasonMatch.types.js").SeasonMatchCorrectionHistoryEntry =
      {
        reason,
        correctedBy: new Types.ObjectId(correctedBy),
        correctedAt,
        originalResult: snapshot(existing, originalScore),
        correctedResult: snapshot(correctedMatch, correctedScore),
      };
    const eventAuditEntries: MatchEventAuditHistoryEntry[] = [];
    const originalById = new Map(existing.goals.map((goal) => [String(goal._id), goal]));
    const correctedIds = new Set(correctedGoals.map((goal) => String(goal._id)));
    for (const goal of correctedGoals) {
      const previous = originalById.get(String(goal._id)) ?? null;
      eventAuditEntries.push(this.createGoalAuditEntry(goal, previous ? "updated" : "created", new Types.ObjectId(correctedBy), previous, reason));
    }
    for (const previous of existing.goals) {
      if (!correctedIds.has(String(previous._id))) eventAuditEntries.push(this.createGoalAuditEntry(previous, "deleted", new Types.ObjectId(correctedBy), previous, reason));
    }
    const originalCardsById = new Map((existing.cards ?? []).map((card) => [String(card._id), card]));
    const correctedCardIds = new Set(correctedCards.map((card) => String(card._id)));
    for (const card of correctedCards) {
      const previous = originalCardsById.get(String(card._id)) ?? null;
      eventAuditEntries.push(this.createCardAuditEntry(card, previous ? "updated" : "created", new Types.ObjectId(correctedBy), previous, reason));
    }
    for (const previous of existing.cards ?? []) {
      if (!correctedCardIds.has(String(previous._id))) eventAuditEntries.push(this.createCardAuditEntry(previous, "deleted", new Types.ObjectId(correctedBy), previous, reason));
    }
    if (input.onFieldPenaltyEvents !== undefined) {
      const originalPenaltyEventsById = new Map((existing.onFieldPenaltyEvents ?? []).map((event) => [String(event._id), event]));
      const correctedPenaltyEventIds = new Set(correctedOnFieldPenaltyEvents.map((event) => String(event._id)));
      for (const event of correctedOnFieldPenaltyEvents) {
        const previous = originalPenaltyEventsById.get(String(event._id)) ?? null;
        const changed = !previous
          || String(previous.seasonTeamRef) !== String(event.seasonTeamRef)
          || String(previous.playerRef) !== String(event.playerRef)
          || previous.result !== event.result
          || (previous.period ?? null) !== (event.period ?? null)
          || (previous.minute ?? null) !== (event.minute ?? null)
          || (previous.addedMinutes ?? 0) !== (event.addedMinutes ?? 0);
        if (changed) eventAuditEntries.push(this.createOnFieldPenaltyAuditEntry(event, previous ? "updated" : "created", new Types.ObjectId(correctedBy), previous, reason));
      }
      for (const previous of existing.onFieldPenaltyEvents ?? []) {
        if (!correctedPenaltyEventIds.has(String(previous._id))) eventAuditEntries.push(this.createOnFieldPenaltyAuditEntry(previous, "deleted", new Types.ObjectId(correctedBy), previous, reason));
      }
    }
    const saved = await this._seasonMatchRepo.correctCompletedMatch(
      id,
      existing.updatedAt,
      correctedGoals,
      correctedCards,
      shootout,
      winner,
      historyEntry,
      {
        action: "completed_match_correction",
        actor: new Types.ObjectId(correctedBy),
        timestamp: correctedAt,
        previousValue: this.auditSnapshot(existing),
        newValue: this.auditSnapshot(correctedMatch),
        reason,
      },
      eventAuditEntries,
      tieWinnerUpdate,
      correctedOnFieldPenaltyEvents,
    );
    if (!saved) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    await this.syncPredictionScoring(id);
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated)
      throw new AppError(
        "Corrected match could not be retrieved",
        500,
        "MATCH_CORRECTION_FAILED",
      );
    return this.map(populated);
  }

  async delete(id: string): Promise<void> {
    this.id(id, "match");
    const existing = await this._seasonMatchRepo.findById(id);
    if (!existing)
      throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    if (existing.status !== "scheduled" && !(existing.status === "postponed" && !existing.actualStartedAt)) {
      throw new AppError("Only not-yet-started Scheduled or Postponed fixtures can be deleted.", 409, "MATCH_DELETE_NOT_ALLOWED");
    }
    if (await this._predictionScoringService?.hasPredictionsForMatch(id)) {
      throw new AppError("This fixture has prediction records and cannot be deleted. Preserve the match history for the Prediction Competition.", 409, "MATCH_HAS_PREDICTIONS");
    }
    if (hasRecordedMatchIncidents(existing))
      throw new AppError(
        "This match cannot be deleted because it contains recorded goals, cards, penalty-shootout events or correction history.",
        409,
        "MATCH_HAS_EVENTS",
      );
    const season = await this._seasonMatchRepo.findSeason(String(existing.seasonRef));
    if (!season)
      throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (season.status !== "active")
      throw new AppError(
        "Fixtures can only be deleted while the season is Active.",
        409,
        "SEASON_NOT_ACTIVE",
      );
    if (season.auctionLifecycleStatus !== "completed")
      throw new AppError(
        "Complete the auction before deleting fixtures.",
        409,
        "AUCTION_NOT_COMPLETED",
      );
    const deleted = await this._seasonMatchRepo.delete(id);
    if (!deleted) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
  }

  async addCard(id: string, input: SeasonMatchCardDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.assertCardManagementAllowed(match);
    const actorId = this.requireEventActor(actor);
    const allowInterruptedCorrection = this.isInterruptedEventCorrection(match);
    const card = await this.buildCard(match, input, undefined, allowInterruptedCorrection);
    card._id = new Types.ObjectId();
    card.createdAt = new Date();
    const auditEntry = this.createCardAuditEntry(card, "created", actorId, null, this.auditReason(input.reason, allowInterruptedCorrection));
    const saved = await this._seasonMatchRepo.appendCard(id, card, match.updatedAt, auditEntry);
    if (!saved) throw new AppError("Match changed while the card was being recorded. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async updateCard(id: string, cardId: string, input: SeasonMatchCardDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.assertCardManagementAllowed(match);
    const actorId = this.requireEventActor(actor);
    this.id(cardId, "card");
    const old = (match.cards ?? []).find((card) => String(card._id) === cardId);
    if (!old) throw new AppError("Card not found", 404, "CARD_NOT_FOUND");
    const card = await this.buildCard(match, input, old, this.isInterruptedEventCorrection(match));
    card._id = new Types.ObjectId(cardId);
    card.createdAt = old.createdAt ?? new Date();
    const auditEntry = this.createCardAuditEntry(card, "updated", actorId, old, this.auditReason(input.reason, true));
    const saved = await this._seasonMatchRepo.updateCard(id, cardId, card, match.updatedAt, auditEntry);
    if (!saved) throw new AppError("Match or Card changed while the correction was being saved. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async deleteCard(id: string, cardId: string, actor?: string, reason?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.assertCardManagementAllowed(match);
    const actorId = this.requireEventActor(actor);
    this.id(cardId, "card");
    const old = (match.cards ?? []).find((card) => String(card._id) === cardId);
    if (!old) throw new AppError("Card not found", 404, "CARD_NOT_FOUND");
    const auditEntry = this.createCardAuditEntry(old, "deleted", actorId, old, this.auditReason(reason, true));
    const saved = await this._seasonMatchRepo.removeCard(id, cardId, match.updatedAt, auditEntry);
    if (!saved) throw new AppError("Match or Card changed while the deletion was being saved. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async addOnFieldPenaltyEvent(id: string, input: OnFieldPenaltyEventDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.assertCardManagementAllowed(match);
    const actorId = this.requireEventActor(actor);
    const allowInterruptedCorrection = this.isInterruptedEventCorrection(match);
    const event = await this.buildOnFieldPenaltyEvent(match, input, undefined, allowInterruptedCorrection);
    event._id = new Types.ObjectId();
    event.createdAt = new Date();
    event.updatedAt = event.createdAt;
    const auditEntry = this.createOnFieldPenaltyAuditEntry(event, "created", actorId, null, this.auditReason(input.reason, allowInterruptedCorrection));
    const saved = await this._seasonMatchRepo.appendOnFieldPenaltyEvent(id, event, match.updatedAt, auditEntry);
    if (!saved) throw new AppError("Match changed while the penalty event was being recorded. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async updateOnFieldPenaltyEvent(id: string, eventId: string, input: OnFieldPenaltyEventDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.assertCardManagementAllowed(match);
    const actorId = this.requireEventActor(actor);
    this.id(eventId, "on-field penalty event");
    const previous = (match.onFieldPenaltyEvents ?? []).find((event) => String(event._id) === eventId);
    if (!previous) throw new AppError("On-field penalty event not found", 404, "ON_FIELD_PENALTY_NOT_FOUND");
    const event = await this.buildOnFieldPenaltyEvent(match, input, previous, this.isInterruptedEventCorrection(match));
    event._id = previous._id;
    event.createdAt = previous.createdAt ?? match.createdAt;
    event.updatedAt = new Date();
    const auditEntry = this.createOnFieldPenaltyAuditEntry(event, "updated", actorId, previous, this.auditReason(input.reason, true));
    const saved = await this._seasonMatchRepo.updateOnFieldPenaltyEvent(id, eventId, event, match.updatedAt, auditEntry);
    if (!saved) throw new AppError("Match or penalty event changed while the correction was being saved. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async deleteOnFieldPenaltyEvent(id: string, eventId: string, actor?: string, reason?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.assertCardManagementAllowed(match);
    const actorId = this.requireEventActor(actor);
    this.id(eventId, "on-field penalty event");
    const previous = (match.onFieldPenaltyEvents ?? []).find((event) => String(event._id) === eventId);
    if (!previous) throw new AppError("On-field penalty event not found", 404, "ON_FIELD_PENALTY_NOT_FOUND");
    const auditEntry = this.createOnFieldPenaltyAuditEntry(previous, "deleted", actorId, previous, this.auditReason(reason, true));
    const saved = await this._seasonMatchRepo.removeOnFieldPenaltyEvent(id, eventId, match.updatedAt, auditEntry);
    if (!saved) throw new AppError("Match or penalty event changed while the deletion was being saved. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async addGoal(id: string, input: SeasonGoalDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.assertGoalManagementAllowed(match, "create");
    const actorId = this.requireEventActor(actor);
    const allowInterruptedCorrection = this.isInterruptedEventCorrection(match);
    const goal = await this.buildGoal(match, input, false, undefined, allowInterruptedCorrection);
    goal._id = new Types.ObjectId();
    goal.createdAt = new Date();
    const goals = [...match.goals, goal];
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (!season.matchRules) throw new AppError("Match rules are unavailable for this season", 409, "SEASON_RULES_UNAVAILABLE");
    const winner = this.calculateWinner({ ...match, goals }, season.matchRules, season.pointsRules);
    const auditEntry = this.createGoalAuditEntry(
      goal,
      "created",
      actorId,
      null,
      this.auditReason(input.reason, allowInterruptedCorrection),
    );
    const saved = await this._seasonMatchRepo.appendGoalWithWinner(
      id,
      goal,
      winner ? new Types.ObjectId(String(winner)) : null,
      match.updatedAt,
      auditEntry,
    );
    if (!saved) throw new AppError("Match changed while the Goal was being recorded. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    await this.syncPredictionScoring(id);
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async updateGoal(id: string, goalId: string, input: SeasonGoalDto, actor?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.id(goalId, "goal");
    const existingGoal = match.goals.find((goal) => String(goal._id) === goalId);
    if (!existingGoal) throw new AppError("Goal not found", 404, "GOAL_NOT_FOUND");
    this.assertGoalManagementAllowed(match, "update");
    const actorId = this.requireEventActor(actor);
    const goal = await this.buildGoal(match, input, false, existingGoal, this.isInterruptedEventCorrection(match));
    goal._id = existingGoal._id;
    goal.createdAt = existingGoal.createdAt ?? match.createdAt;
    const goals = match.goals.map((item) => String(item._id) === goalId ? goal : item);
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (!season.matchRules) throw new AppError("Match rules are unavailable for this season", 409, "SEASON_RULES_UNAVAILABLE");
    const winner = this.calculateWinner({ ...match, goals }, season.matchRules, season.pointsRules);
    const auditEntry = this.createGoalAuditEntry(goal, "updated", actorId, existingGoal, this.auditReason(input.reason, true));
    const saved = await this._seasonMatchRepo.updateGoalWithWinner(
      id,
      goalId,
      goal,
      winner ? new Types.ObjectId(String(winner)) : null,
      match.updatedAt,
      auditEntry,
    );
    if (!saved) throw new AppError("Match or Goal changed while the correction was being saved. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    await this.syncPredictionScoring(id);
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  async deleteGoal(id: string, goalId: string, actor?: string, reason?: string): Promise<SeasonMatchResponseDto> {
    const match = await this.getExisting(id);
    await this.requireWritableSeason(match);
    this.id(goalId, "goal");
    const existingGoal = match.goals.find((goal) => String(goal._id) === goalId);
    if (!existingGoal) throw new AppError("Goal not found", 404, "GOAL_NOT_FOUND");
    this.assertGoalManagementAllowed(match, "delete");
    const actorId = this.requireEventActor(actor);
    const goals = match.goals.filter((goal) => String(goal._id) !== goalId);
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (!season.matchRules) throw new AppError("Match rules are unavailable for this season", 409, "SEASON_RULES_UNAVAILABLE");
    const winner = this.calculateWinner({ ...match, goals }, season.matchRules, season.pointsRules);
    const auditEntry = this.createGoalAuditEntry(existingGoal, "deleted", actorId, existingGoal, this.auditReason(reason, true));
    const saved = await this._seasonMatchRepo.removeGoalWithWinner(
      id,
      goalId,
      winner ? new Types.ObjectId(String(winner)) : null,
      match.updatedAt,
      auditEntry,
    );
    if (!saved) throw new AppError("Match or Goal changed while the deletion was being saved. Refresh and try again.", 409, "MATCH_EVENT_CONFLICT");
    await this.syncPredictionScoring(id);
    const populated = await this._seasonMatchRepo.findPopulatedById(id);
    if (!populated) throw new AppError("Updated match could not be retrieved", 500, "MATCH_UPDATE_FAILED");
    return this.map(populated);
  }

  private assertGroupStageFixtureState(season: NonNullable<Awaited<ReturnType<SeasonMatchRepository["findSeason"]>>>, stage: SeasonMatchFields["stage"]): void {
    if (stage === "group" && season.isGroupStageCompleted === true) {
      throw new AppError("The group stage is finalized. Reopen the group stage from the Matches page before creating or editing group-stage fixtures.", 409, "GROUP_STAGE_ALREADY_COMPLETED");
    }
    if (stage !== "group" && season.groupStageEnabled !== false && season.isGroupStageCompleted !== true) {
      throw new AppError("The group stage has not been finalized. Complete all group-stage fixtures, review the standings, and finalize the group stage before creating or editing knockout fixtures.", 409, "GROUP_STAGE_NOT_COMPLETED");
    }
  }

  private async validateKnockoutQualification(
    seasonId: string,
    stage: SeasonMatchFields["stage"],
    homeId: string,
    awayId: string,
    season: NonNullable<Awaited<ReturnType<SeasonMatchRepository["findSeason"]>>>,
  ): Promise<void> {
    if (stage === "group") return;
    const knockoutStages = season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"];
    const thirdPlaceEnabled = season.thirdPlaceMatchEnabled ?? true;
    if (stage === "third_place") {
      if (!thirdPlaceEnabled || !knockoutStages.includes("semi_final")) {
        throw new AppError("The third-place playoff is not enabled for this season.", 409, "THIRD_PLACE_MATCH_DISABLED");
      }
    } else if (!knockoutStages.includes(stage)) {
      throw new AppError("This knockout stage is not configured for the season.", 409, "KNOCKOUT_STAGE_NOT_CONFIGURED", {
        stage: "Select a stage configured in the Season settings",
      });
    }
    if (season.groupStageEnabled !== false && season.isGroupStageCompleted !== true) {
      throw new AppError("The group stage must be finalized before creating or editing knockout fixtures.", 409, "GROUP_STAGE_NOT_COMPLETED");
    }
    const [teams, groupMatches, ...configuredStageFixtures] = await Promise.all([
      this._seasonMatchRepo.findSeasonTeams(seasonId),
      this._seasonMatchRepo.findByStage(seasonId, "group"),
      ...knockoutStages.map(configuredStage => this._seasonMatchRepo.findByStage(seasonId, configuredStage)),
    ]);
    let firstStageParticipants = new Set<string>();
    if (season.groupStageEnabled !== false) {
      if (!season.pointsRules) throw new AppError("Season points rules are required to validate group qualification", 409, "SEASON_POINTS_RULES_UNAVAILABLE");
      firstStageParticipants = groupStageQualifiers(
        teams, groupMatches, season.pointsRules,
        season.standingsTieBreakers ?? ["points", "goalDifference", "goalsScored", "fairPlayScore", "teamNameAsc"],
        season.knockoutQualifiersPerGroup ?? 1,
      );
    } else {
      firstStageParticipants = new Set(teams
        .filter((team) => team.status === "registered" || team.status === "active")
        .map((team) => String(team._id)));
    }
    const matchesByStage = new Map<SeasonMatchFields["stage"], SeasonMatchEntity[]>(
      knockoutStages.map((configuredStage, index) => [configuredStage, configuredStageFixtures[index]]),
    );
    const eligible = qualifiedTeamsForStage(stage, knockoutStages, firstStageParticipants, matchesByStage);
    if (!eligible.has(homeId) || !eligible.has(awayId)) {
      throw new AppError("Both teams must be eligible for this knockout stage based on the configured progression and resolved previous fixtures.", 422, "KNOCKOUT_QUALIFICATION_REQUIRED");
    }
  }
  private async validateFixturePair(
    seasonId: string,
    stage: SeasonMatchFields["stage"],
    groupId: string | null,
    roundNumber: number,
    homeId: string,
    awayId: string,
    twoLegs: boolean,
    excludeId?: string,
    legNumber: 1 | 2 = 1,
    tieRef: string | null = null,
  ): Promise<void> {
    if (stage !== "group") {
      const stageFixtures = await this._seasonMatchRepo.findByStage(seasonId, stage);
      const conflictingTeamId = getKnockoutStageTeamAssignmentConflict(stageFixtures, stage, homeId, awayId, excludeId, tieRef);
      if (conflictingTeamId) {
        const field = conflictingTeamId === homeId ? "homeSeasonTeamRef" : "awaySeasonTeamRef";
        throw new AppError(
          "A team can participate in only one fixture in the same knockout stage. A semifinal loser may still play the separate third-place fixture.",
          409,
          "KNOCKOUT_TEAM_ALREADY_ASSIGNED",
          { [field]: "This team already has a fixture in this knockout stage" },
        );
      }
    }
    const fixtures = await this._seasonMatchRepo.findPairFixtures(
      seasonId,
      stage,
      stage === "group" ? groupId : null,
      homeId,
      awayId,
    );
    const issue = getPairFixtureError(
      fixtures,
      roundNumber,
      homeId,
      awayId,
      twoLegs,
      excludeId,
      legNumber,
    );
    if (issue === "DUPLICATE_PAIR_IN_ROUND")
      throw new AppError(
        "These two teams already have a fixture in this round. Reversing home and away does not create a separate round fixture.",
        409,
        issue,
        {
          roundNumber: "This team pairing already exists in the selected round",
        },
      );
    if (issue === "DUPLICATE_TEAM_PAIR")
      throw new AppError(
        "This team pairing already has a fixture. Enable Home and Away Fixtures in the season settings to schedule the return fixture.",
        409,
        issue,
        { homeSeasonTeamRef: "This team pair already has a fixture" },
      );
    if (issue === "PAIR_FIXTURE_LIMIT")
      throw new AppError(
        "A two-legged stage can contain only one first leg and one second leg",
        409,
        issue,
      );
    if (issue === "DUPLICATE_LEG" || issue === "LEG_ORDER_INVALID" || issue === "LEG_ORIENTATION_INVALID") throw new AppError("Two-legged fixtures require a first leg followed by one reversed second leg in a different round.", 409, issue);
    if (issue === "DUPLICATE_HOME_AWAY_ORIENTATION")
      throw new AppError(
        "This home/away orientation already exists. The return fixture must reverse the home and away teams.",
        409,
        issue,
        {
          homeSeasonTeamRef:
            "Reverse the home and away teams for the return fixture",
        },
      );
  }
  private assertKickoffWithinSeason(
    season: NonNullable<
      Awaited<ReturnType<SeasonMatchRepository["findSeason"]>>
    >,
    kickoffAt: Date,
  ): void {
    if (
      !isKickoffWithinSeasonDateWindow(kickoffAt, {
        startDate: season.startDate,
        endDate: season.endDate,
        timeZone: season.timeZone,
      })
    ) {
      const day = new Intl.DateTimeFormat("en-CA", {
        timeZone: season.timeZone,
      }).format(kickoffAt);
      const start = season.startDate
        ? season.startDate.toISOString().slice(0, 10)
        : null;
      const end = season.endDate
        ? season.endDate.toISOString().slice(0, 10)
        : null;
      if (start && day < start)
        throw new AppError(
          "Fixture date should not be before the season start date",
          422,
          "FIXTURE_BEFORE_SEASON",
          { kickoffAt: "Choose a fixture date on or after " + start },
        );
      throw new AppError(
        "Fixture date should not be after the season end date",
        422,
        "FIXTURE_AFTER_SEASON",
        { kickoffAt: "Choose a fixture date on or before " + end },
      );
    }
  }
  private async validateSeasonTeams(
    seasonId: string,
    homeId: string,
    awayId: string,
    stage: SeasonMatchFields["stage"],
    groupId: string | null,
  ): Promise<void> {
    if (homeId === awayId)
      throw new AppError("A team cannot play itself", 422, "SAME_TEAMS");
    const [home, away] = await Promise.all([
      this._seasonMatchRepo.findSeasonTeam(seasonId, homeId),
      this._seasonMatchRepo.findSeasonTeam(seasonId, awayId),
    ]);
    if (
      !home ||
      !away ||
      ["withdrawn", "eliminated", "completed"].includes(home.status) ||
      ["withdrawn", "eliminated", "completed"].includes(away.status)
    )
      throw new AppError(
        "Both teams must be participating in the selected season",
        422,
        "INVALID_SEASON_TEAMS",
      );
    if (stage === "group") {
      if (!groupId)
        throw new AppError(
          "Group is required for a group-stage fixture",
          422,
          "GROUP_REQUIRED",
        );
      const group = await this._seasonMatchRepo.findGroup(seasonId, groupId);
      if (!group)
        throw new AppError(
          "Select a group from this season",
          422,
          "INVALID_GROUP",
        );
      if (
        String(home.groupRef) !== groupId ||
        String(away.groupRef) !== groupId
      )
        throw new AppError(
          "Both teams must be assigned to the selected group",
          422,
          "GROUP_MISMATCH",
        );
    } else if (groupId) {
      throw new AppError(
        "Knockout fixtures cannot belong to a group",
        422,
        "INVALID_GROUP_STAGE",
      );
    }
  }
  private isInterruptedEventCorrection(match: SeasonMatchEntity): boolean {
    return match.status === "abandoned"
      && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume")
      && Boolean(match.actualStartedAt)
      && match.phase !== null
      && !match.clock.isRunning
      && !match.clock.clockStartedAt;
  }

  private assertGoalManagementAllowed(
    match: SeasonMatchEntity,
    operation: "create" | "update" | "delete",
  ): void {
    void operation;
    const pendingDecision = match.resolution?.decision === "pending";
    const canCorrectAbandoned = match.status === "abandoned"
      && (pendingDecision || match.resolution?.decision === "resume");
    if (match.status === "completed") {
      throw new AppError("Completed match events are read-only.", 409, "MATCH_TERMINAL");
    }
    if (match.status === "cancelled" && pendingDecision) {
      if (operation === "create") {
        throw new AppError("Cancelled matches awaiting an Official Result cannot receive new goal events. Set the declared score in the Official Result form.", 409, "MATCH_GOAL_MANAGEMENT_NOT_ALLOWED");
      }
      return;
    }
    if (match.status !== "live" && !canCorrectAbandoned) {
      throw new AppError(
        "Goals can be managed while Live or corrected on an unresolved / approved abandoned attempt. Settled attempts are read-only.",
        409,
        match.status === "abandoned" || match.status === "cancelled" ? "MATCH_TERMINAL" : "MATCH_GOAL_MANAGEMENT_NOT_ALLOWED",
      );
    }
  }

  private assertCardManagementAllowed(match: SeasonMatchEntity): void {
    const canCorrectInterrupted = match.status === "abandoned"
      && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
    if (match.status === "completed") throw new AppError("Completed match events are read-only.", 409, "MATCH_TERMINAL");
    if (match.status !== "live" && !canCorrectInterrupted)
      throw new AppError("Cards can be managed while Live or corrected on an unresolved / approved abandoned attempt. Cancelled and settled attempts are read-only.", 409, match.status === "cancelled" || match.status === "abandoned" ? "MATCH_TERMINAL" : "MATCH_CARD_MANAGEMENT_NOT_ALLOWED");
  }
  private async buildCompletedCorrectionCard(
    match: SeasonMatchEntity,
    input: import("./seasonMatch.dto.js").CorrectCompletedMatchCardDto,
    previous?: SeasonMatchCardFields,
  ): Promise<SeasonMatchCardFields> {
    const teamId = input.seasonTeamRef;
    if (teamId !== String(match.homeSeasonTeamRef) && teamId !== String(match.awaySeasonTeamRef)) {
      throw new AppError("Card recipient team must be one of the match participants", 422, "INVALID_CARD_TEAM");
    }
    if (previous && teamId === String(previous.seasonTeamRef) && input.playerRef === String(previous.playerRef)) {
      const timingWasSupplied = input.period != null || input.minute != null || input.addedMinutes != null;
      const previousHasTiming = previous.period != null || previous.minute != null;
      const timing = timingWasSupplied || previousHasTiming
        ? resolveMatchEventTiming(match, input, new Date(), previous, true)
        : {};
      return { ...previous, cardType: input.cardType, ...timing };
    }
    const [player, lot] = await Promise.all([
      this._seasonMatchRepo.findPlayer(input.playerRef),
      this._seasonMatchRepo.findSoldLot(String(match.seasonRef), input.playerRef),
    ]);
    if (!player || player.status !== "active" || !lot || String(lot.seasonTeamRef) !== teamId) {
      throw new AppError("Card recipient must be an active player registered to the selected match team", 422, "INVALID_CARD_PLAYER");
    }
    const timing = resolveMatchEventTiming(match, input, new Date(), previous, true);
    return { seasonTeamRef: new Types.ObjectId(teamId), playerRef: new Types.ObjectId(input.playerRef), cardType: input.cardType, ...timing };
  }
  private async buildCompletedCorrectionOnFieldPenalty(
    match: SeasonMatchEntity,
    input: import("./seasonMatch.dto.js").CorrectCompletedMatchOnFieldPenaltyDto,
    previous?: SeasonOnFieldPenaltyFields,
  ): Promise<SeasonOnFieldPenaltyFields> {
    if (previous && input.seasonTeamRef === String(previous.seasonTeamRef) && input.playerRef === String(previous.playerRef)) {
      const timingWasSupplied = input.period != null || input.minute != null || input.addedMinutes != null;
      const previousHasTiming = previous.period != null || previous.minute != null;
      const timing = timingWasSupplied || previousHasTiming ? resolveMatchEventTiming(match, input, new Date(), previous, true) : {};
      return { ...previous, result: input.result, ...timing };
    }
    return this.buildOnFieldPenaltyEvent(match, input, previous, false, true);
  }

  private async buildOnFieldPenaltyEvent(
    match: SeasonMatchEntity,
    input: OnFieldPenaltyEventDto | import("./seasonMatch.dto.js").CorrectCompletedMatchOnFieldPenaltyDto,
    existingTiming?: MatchEventTimingInput,
    allowInterruptedCorrection = false,
    allowCompletedCorrection = false,
  ): Promise<SeasonOnFieldPenaltyFields> {
    if (!allowCompletedCorrection && (match.phase === "penalty_shootout" || match.phase === "penalty_shootout_completed")) {
      throw new AppError("Regular on-field penalties cannot be recorded during a Penalty Shootout.", 409, "REGULAR_PENALTY_NOT_ALLOWED_DURING_SHOOTOUT");
    }
    const teamId = input.seasonTeamRef;
    if (teamId !== String(match.homeSeasonTeamRef) && teamId !== String(match.awaySeasonTeamRef)) {
      throw new AppError("Penalty taker team must be one of the match participants", 422, "INVALID_PENALTY_TEAM");
    }
    const [player, lot] = await Promise.all([
      this._seasonMatchRepo.findPlayer(input.playerRef),
      this._seasonMatchRepo.findSoldLot(String(match.seasonRef), input.playerRef),
    ]);
    if (!player || player.status !== "active" || !lot || String(lot.seasonTeamRef) !== teamId) {
      throw new AppError("Penalty taker must be an active player registered to the selected match team", 422, "INVALID_PENALTY_PLAYER");
    }
    const timing = resolveMatchEventTiming(match, input, new Date(), existingTiming, allowCompletedCorrection, allowInterruptedCorrection);
    return { seasonTeamRef: new Types.ObjectId(teamId), playerRef: new Types.ObjectId(input.playerRef), result: input.result, ...timing };
  }

  private async buildCard(
    match: SeasonMatchEntity,
    input: SeasonMatchCardDto,
    existingTiming?: MatchEventTimingInput,
    allowInterruptedCorrection = false,
  ): Promise<SeasonMatchCardFields> {
    const teamId = input.seasonTeamRef;
    if (
      teamId !== String(match.homeSeasonTeamRef) &&
      teamId !== String(match.awaySeasonTeamRef)
    )
      throw new AppError(
        "Card recipient team must be one of the match participants",
        422,
        "INVALID_CARD_TEAM",
      );
    const [player, lot] = await Promise.all([
      this._seasonMatchRepo.findPlayer(input.playerRef),
      this._seasonMatchRepo.findSoldLot(String(match.seasonRef), input.playerRef),
    ]);
    if (
      !player ||
      player.status !== "active" ||
      !lot ||
      String(lot.seasonTeamRef) !== teamId
    )
      throw new AppError(
        "Card recipient must be an active player registered to the selected match team",
        422,
        "INVALID_CARD_PLAYER",
      );
    const timing = resolveMatchEventTiming(match, input, new Date(), existingTiming, false, allowInterruptedCorrection);
    return {
      seasonTeamRef: new Types.ObjectId(teamId),
      playerRef: new Types.ObjectId(input.playerRef),
      cardType: input.cardType,
      ...timing,
    };
  }
  private async buildGoal(
    match: SeasonMatchEntity,
    input: SeasonGoalDto,
    allowCompletedCorrection = false,
    existingTiming?: MatchEventTimingInput,
    allowInterruptedCorrection = false,
  ): Promise<SeasonMatchFields["goals"][number]> {
    // Preserve legacy completed-match goals that predate explicit period/minute
    // fields. Do not infer a historical event minute from createdAt.
    const preserveLegacyUntimedGoal = allowCompletedCorrection
      && existingTiming !== undefined
      && existingTiming.period == null
      && existingTiming.minute == null
      && input.period == null
      && input.minute == null;
    const timing = preserveLegacyUntimedGoal
      ? {}
      : resolveMatchEventTiming(match, input, new Date(), existingTiming, allowCompletedCorrection, allowInterruptedCorrection);
    const home = String(match.homeSeasonTeamRef),
      away = String(match.awaySeasonTeamRef),
      scoring = input.scoringSeasonTeamRef;
    if (scoring !== home && scoring !== away)
      throw new AppError(
        "Credited team must be one of the match participants",
        422,
        "INVALID_SCORING_TEAM",
      );
    if (input.isPenalty && input.goalType !== "normal") throw new AppError("A penalty goal must use the normal goal type.", 422, "INVALID_PENALTY_GOAL_TYPE");
    if (input.goalType === "normal") {
      if (!input.scorerPlayerRef)
        throw new AppError("Select the goal scorer", 422, "SCORER_REQUIRED");
      const [player, lot] = await Promise.all([
        this._seasonMatchRepo.findPlayer(input.scorerPlayerRef),
        this._seasonMatchRepo.findSoldLot(String(match.seasonRef), input.scorerPlayerRef),
      ]);
      if (
        !player ||
        player.status !== "active" ||
        !lot ||
        String(lot.seasonTeamRef) !== scoring
      )
        throw new AppError(
          "Normal goal scorer must be an active player sold to the credited season team",
          422,
          "INVALID_SCORER",
        );
      return {
        scoringSeasonTeamRef: new Types.ObjectId(scoring),
        scorerPlayerRef: new Types.ObjectId(input.scorerPlayerRef),
        playerSeasonTeamRef: new Types.ObjectId(scoring),
        goalType:"normal", isPenalty: input.isPenalty === true, ...timing,
      };
    }
    if (!input.scorerPlayerRef)
      return {
        scoringSeasonTeamRef: new Types.ObjectId(scoring),
        scorerPlayerRef: null,
        playerSeasonTeamRef: null,
        goalType:"own_goal", isPenalty: false, ...timing,
      };
    const [player, lot] = await Promise.all([
      this._seasonMatchRepo.findPlayer(input.scorerPlayerRef),
      this._seasonMatchRepo.findSoldLot(String(match.seasonRef), input.scorerPlayerRef),
    ]);
    const responsibleTeam = scoring === home ? away : home;
    if (!player || !lot || String(lot.seasonTeamRef) !== responsibleTeam)
      throw new AppError(
        "Own-goal player must belong to the opposing season team",
        422,
        "INVALID_OWN_GOAL_PLAYER",
      );
    return {
      scoringSeasonTeamRef: new Types.ObjectId(scoring),
      scorerPlayerRef: new Types.ObjectId(input.scorerPlayerRef),
      playerSeasonTeamRef: new Types.ObjectId(responsibleTeam),
      goalType:"own_goal", isPenalty: false, ...timing,
    };
  }
  private buildShootout(
    input: import("./seasonMatch.dto.js").SeasonMatchShootoutInput | null | undefined,
  ): SeasonMatchFields["penaltyShootout"] {
    if (!input) return null;
    const now = new Date();
    return {
      status: input.status, homeTeamScore: 0, awayTeamScore: 0,
      kicks: input.kicks.map((item, index) => ({
        _id: item._id ? new Types.ObjectId(item._id) : new Types.ObjectId(),
        sequence: item.sequence ?? index + 1,
        seasonTeamRef: new Types.ObjectId(item.seasonTeamRef),
        playerRef: new Types.ObjectId(item.playerRef),
        result: item.result, createdAt: now, updatedAt: now,
      })),
    };
  }
  private async validateShootout(
    seasonId: string,
    match: SeasonMatchFields,
    shootout: NonNullable<SeasonMatchFields["penaltyShootout"]>,
  ): Promise<void> {
    let homeTeamScore = 0;
    let awayTeamScore = 0;
    const ordered = [...shootout.kicks].sort((a, b) => a.sequence - b.sequence);
    for (const [index, item] of ordered.entries()) {
      if (!item._id || !Number.isSafeInteger(item.sequence) || item.sequence < 1 || (index > 0 && item.sequence <= ordered[index - 1]!.sequence)) {
        throw new AppError("Penalty kick sequence values must be unique and strictly chronological.", 422, "SHOOTOUT_SEQUENCE_INVALID");
      }
      const team = String(item.seasonTeamRef);
      if (team !== String(match.homeSeasonTeamRef) && team !== String(match.awaySeasonTeamRef)) {
        throw new AppError("Every penalty kick must belong to a team participating in the Match.", 422, "INVALID_SHOOTOUT_TEAM");
      }
      const [player, lot] = await Promise.all([
        this._seasonMatchRepo.findPlayer(String(item.playerRef)),
        this._seasonMatchRepo.findSoldLot(seasonId, String(item.playerRef)),
      ]);
      if (!player || player.status !== "active" || !lot || String(lot.seasonTeamRef) !== team) {
        throw new AppError("Shootout player must be an active player assigned to the kicking team in this Season.", 422, "INVALID_SHOOTOUT_PLAYER");
      }
      if (item.result === "scored") {
        if (team === String(match.homeSeasonTeamRef)) homeTeamScore += 1;
        else awayTeamScore += 1;
      }
    }
    shootout.homeTeamScore = homeTeamScore;
    shootout.awayTeamScore = awayTeamScore;
    assertPenaltyShootoutScore(match, shootout);
  }
  private calculateWinner(
    match: SeasonMatchFields,
    rules: import("../seasons/season.types.js").SeasonMatchRules,
    pointsRules: import("../seasons/season.types.js").SeasonPointsRules | null,
  ): Types.ObjectId | null {
    const winner = calculateCompletedMatchWinner(match, rules, pointsRules);
    return winner ? new Types.ObjectId(winner) : null;
  }
  private mapTeam(ref: unknown): string | SeasonMatchTeamDto | null {
    if (!ref) return null;
    if (ref instanceof Types.ObjectId) return String(ref);
    const r = ref as any;
    if (!r.displayName) return String(r._id ?? r);
    const team =
      r.teamRef && typeof r.teamRef === "object" && r.teamRef.name
        ? {
            _id: String(r.teamRef._id),
            name: r.teamRef.name,
            shortName: r.teamRef.shortName,
            logo: r.teamRef.logo,
          }
        : null;
    return {
      _id: String(r._id),
      displayName: r.teamRef?.name ?? r.displayName,
      logoSnapshot: r.teamRef?.logo ?? r.logoSnapshot,
      team,
    };
  }
  private mapPlayer(ref: unknown): string | SeasonMatchPlayerDto | null {
    if (!ref) return null;
    if (ref instanceof Types.ObjectId) return String(ref);
    const p = ref as any;
    if (!p.name) return String(p._id ?? p);
    return { _id: String(p._id), name: p.name, profilePic: p.profilePic };
  }

  private mapGoal(
    g: PopulatedSeasonGoal,
    fallbackCreatedAt: Date,
  ): SeasonGoalResponseDto {
    return {
      _id: String(g._id),
      scoringSeasonTeamRef: this.mapTeam(g.scoringSeasonTeamRef)!,
      scorerPlayerRef: this.mapPlayer(g.scorerPlayerRef),
      playerSeasonTeamRef: this.mapTeam(g.playerSeasonTeamRef),
      goalType: g.goalType,
      isPenalty: g.isPenalty ?? false,
      period:g.period??null,minute:g.minute??null,addedMinutes:g.addedMinutes??0,
      // Older match records may not have timestamps on embedded goal documents.
      createdAt: (g.createdAt ?? fallbackCreatedAt).toISOString(),
    };
  }
  
  private mapCard(
    c: PopulatedSeasonMatchCard,
    fallbackCreatedAt: Date,
  ): SeasonMatchCardResponseDto {
    return {
      _id: String(c._id),
      seasonTeamRef: this.mapTeam(c.seasonTeamRef)!,
      playerRef: this.mapPlayer(c.playerRef)!,
      cardType: c.cardType,
      period:c.period??null,minute:c.minute??null,addedMinutes:c.addedMinutes??0,
      createdAt: (c.createdAt ?? fallbackCreatedAt).toISOString(),
    };
  }
  private mapOnFieldPenaltyEvent(event: PopulatedSeasonOnFieldPenalty, fallbackCreatedAt: Date): SeasonOnFieldPenaltyEventResponseDto {
    const createdAt = event.createdAt ?? fallbackCreatedAt;
    return {
      _id: String(event._id),
      seasonTeamRef: this.mapTeam(event.seasonTeamRef)!,
      playerRef: this.mapPlayer(event.playerRef)!,
      result: event.result,
      period: event.period ?? null,
      minute: event.minute ?? null,
      addedMinutes: event.addedMinutes ?? 0,
      createdAt: createdAt.toISOString(),
      updatedAt: (event.updatedAt ?? createdAt).toISOString(),
    };
  }
  private mapAuditSnapshot(snapshot: MatchAuditSnapshot): MatchAuditSnapshotDto {
    return {
      ...(snapshot.status !== undefined ? { status: snapshot.status } : {}),
      ...(snapshot.phase !== undefined ? { phase: snapshot.phase } : {}),
      ...(snapshot.actualStartedAt !== undefined ? { actualStartedAt: snapshot.actualStartedAt?.toISOString() ?? null } : {}),
      ...(snapshot.clock ? {
        clock: {
          isRunning: snapshot.clock.isRunning,
          clockStartedAt: snapshot.clock.clockStartedAt?.toISOString() ?? null,
          periodElapsedSecondsByPeriod: { ...snapshot.clock.periodElapsedSecondsByPeriod },
        },
      } : {}),
      ...(snapshot.tieBreakingRules ? {
        tieBreakingRules: {
          extraTime: { ...snapshot.tieBreakingRules.extraTime },
          penaltyShootout: { ...snapshot.tieBreakingRules.penaltyShootout },
        },
      } : {}),
      ...(snapshot.kickoffAt ? { kickoffAt: snapshot.kickoffAt.toISOString() } : {}),
      ...(snapshot.winnerSeasonTeamRef !== undefined ? {
        winnerSeasonTeamRef: snapshot.winnerSeasonTeamRef ? String(snapshot.winnerSeasonTeamRef) : null,
      } : {}),
      ...(snapshot.penaltyShootout !== undefined ? {
        penaltyShootout: snapshot.penaltyShootout ? {
          status: snapshot.penaltyShootout.status,
          homeTeamScore: snapshot.penaltyShootout.homeTeamScore,
          awayTeamScore: snapshot.penaltyShootout.awayTeamScore,
          kicks: snapshot.penaltyShootout.kicks.map((kick, index) => {
            const createdAt = kick.createdAt ?? new Date(0);
            return { _id: String(kick._id), sequence: kick.sequence ?? index + 1,
              seasonTeamRef: String(kick.seasonTeamRef), playerRef: String(kick.playerRef), result: kick.result,
              createdAt: createdAt.toISOString(), updatedAt: (kick.updatedAt ?? createdAt).toISOString() };
          }),
        } : null,
      } : {}),
      ...(snapshot.score ? { score: { ...snapshot.score } } : {}),
      ...(snapshot.officialResult !== undefined ? { officialResult: snapshot.officialResult ? { ...snapshot.officialResult } : null } : {}),
      ...(snapshot.resolution !== undefined ? { resolution: snapshot.resolution ? { decision: snapshot.resolution.decision, reason: snapshot.resolution.reason, decidedAt: snapshot.resolution.decidedAt?.toISOString() ?? null, decidedBy: snapshot.resolution.decidedBy ? String(snapshot.resolution.decidedBy) : null, officialResult: snapshot.resolution.officialResult ? { ...snapshot.resolution.officialResult } : null, scheduledAt: snapshot.resolution.scheduledAt?.toISOString() ?? null } : null } : {}),
      ...(snapshot.tossDecision !== undefined ? { tossDecision: snapshot.tossDecision ? { decision: "toss", winnerSeasonTeamRef: String(snapshot.tossDecision.winnerSeasonTeamRef), reason: snapshot.tossDecision.reason, decidedAt: snapshot.tossDecision.decidedAt.toISOString(), decidedBy: String(snapshot.tossDecision.decidedBy) } : null } : {}),
    };
  }

  private map(m: PopulatedSeasonMatch): SeasonMatchResponseDto {
    const venue =
      m.venueRef &&
      !(m.venueRef instanceof Types.ObjectId) &&
      typeof m.venueRef === "object"
        ? {
            _id: String(m.venueRef._id),
            name: m.venueRef.name,
            location: m.venueRef.location,
            image: m.venueRef.image ?? null,
          }
        : String(m.venueRef);
    return {
      _id: String(m._id),
      seasonRef: String(m.seasonRef),
      matchNumber: m.matchNumber,
      roundNumber: m.roundNumber,
      legNumber: m.legNumber ?? 1,
      tieRef: m.tieRef ? String(m.tieRef) : null,
      stage: m.stage,
      groupRef: m.groupRef ? String(m.groupRef) : null,
      kickoffAt: m.kickoffAt.toISOString(),
      venueRef: venue,
      venue: typeof venue === "string" ? null : venue.name,
      homeSeasonTeamRef: this.mapTeam(m.homeSeasonTeamRef)!,
      awaySeasonTeamRef: this.mapTeam(m.awaySeasonTeamRef)!,
      status:m.status,
      matchDurationMinutes:m.matchDurationMinutes??30,
      tieBreakingRules:m.tieBreakingRules??{extraTime:{isAllowed:false,durationMinutes:10},penaltyShootout:{isAllowed:m.stage!=="group"}},
      actualStartedAt:m.actualStartedAt?.toISOString()??null,
      phase:m.phase??null,
      clock:{isRunning:m.clock?.isRunning??false,clockStartedAt:m.clock?.clockStartedAt?.toISOString()??null,periodElapsedSecondsByPeriod:{
        firstHalf:m.clock?.periodElapsedSecondsByPeriod?.firstHalf??0,secondHalf:m.clock?.periodElapsedSecondsByPeriod?.secondHalf??0,
        extraTimeFirstHalf:m.clock?.periodElapsedSecondsByPeriod?.extraTimeFirstHalf??0,extraTimeSecondHalf:m.clock?.periodElapsedSecondsByPeriod?.extraTimeSecondHalf??0}},
      goals: m.goals.map((g) => this.mapGoal(g, m.createdAt)),
      cards: (m.cards ?? []).map((c) => this.mapCard(c, m.createdAt)),
      onFieldPenaltyEvents: (m.onFieldPenaltyEvents ?? []).map((event) => this.mapOnFieldPenaltyEvent(event, m.createdAt)),
      manOfTheMatch: m.manOfTheMatch ? {
        playerRef: this.mapPlayer(m.manOfTheMatch.playerRef)!,
        seasonTeamRef: this.mapTeam(m.manOfTheMatch.seasonTeamRef)!,
        awardedAt: m.manOfTheMatch.awardedAt.toISOString(),
        updatedAt: m.manOfTheMatch.updatedAt.toISOString(),
      } : null,
      resolution: m.resolution ? { decision: m.resolution.decision, reason: m.resolution.reason, decidedAt: m.resolution.decidedAt?.toISOString() ?? null, decidedBy: m.resolution.decidedBy ? String(m.resolution.decidedBy) : null, officialResult: m.resolution.officialResult ? { ...m.resolution.officialResult } : null, scheduledAt: m.resolution.scheduledAt?.toISOString() ?? null } : ((m.status === "cancelled" || m.status === "abandoned") ? { decision: "pending", reason: m.resolutionHistory?.at(-1)?.reason ?? "Awaiting committee decision", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null } : null),
      officialResultReopenHistory: (m.officialResultReopenHistory ?? []).map((entry) => ({ previousDecision: { reason: entry.previousDecision.reason, decidedAt: entry.previousDecision.decidedAt.toISOString(), decidedBy: String(entry.previousDecision.decidedBy), officialResult: { ...entry.previousDecision.officialResult } }, reason: entry.reason, reopenedAt: entry.reopenedAt.toISOString(), reopenedBy: String(entry.reopenedBy) })),
      voidReopenHistory: (m.voidReopenHistory ?? []).map((entry) => ({ previousDecision: { reason: entry.previousDecision.reason, decidedAt: entry.previousDecision.decidedAt.toISOString(), decidedBy: String(entry.previousDecision.decidedBy) }, reason: entry.reason, reopenedAt: entry.reopenedAt.toISOString(), reopenedBy: String(entry.reopenedBy) })),
      tossDecision: m.tossDecision ? { decision: "toss", winnerSeasonTeamRef: String(m.tossDecision.winnerSeasonTeamRef), reason: m.tossDecision.reason, decidedAt: m.tossDecision.decidedAt.toISOString(), decidedBy: String(m.tossDecision.decidedBy) } : null,
      tossDecisionReopenHistory: (m.tossDecisionReopenHistory ?? []).map(entry => ({
        previousDecision: { decision: "toss" as const, winnerSeasonTeamRef: String(entry.previousDecision.winnerSeasonTeamRef), reason: entry.previousDecision.reason, decidedAt: entry.previousDecision.decidedAt.toISOString(), decidedBy: String(entry.previousDecision.decidedBy) },
        reason: entry.reason,
        withdrawnAt: entry.withdrawnAt.toISOString(),
        withdrawnBy: String(entry.withdrawnBy),
      })),
      tossEligible: getTossDecisionEligibility(m, this.score(m)).eligible,
      resolutionEligibility: getMatchResolutionEligibility(m, this.score(m)),
      replayHistory: (m.replayHistory ?? []).map((attempt) => ({
        reason: attempt.reason,
        archivedAt: attempt.archivedAt.toISOString(),
        actualStartedAt: attempt.actualStartedAt?.toISOString() ?? null,
        phase: attempt.phase ?? null,
        clock: {
          isRunning: attempt.clock?.isRunning ?? false,
          clockStartedAt: attempt.clock?.clockStartedAt?.toISOString() ?? null,
          periodElapsedSecondsByPeriod: { ...attempt.clock?.periodElapsedSecondsByPeriod },
        },
        goals: (attempt.goals ?? []).map((goal) => ({
          _id: String(goal._id),
          scoringSeasonTeamRef: String(goal.scoringSeasonTeamRef),
          scorerPlayerRef: goal.scorerPlayerRef ? String(goal.scorerPlayerRef) : null,
          playerSeasonTeamRef: goal.playerSeasonTeamRef ? String(goal.playerSeasonTeamRef) : null,
          goalType: goal.goalType,
          period: goal.period ?? null,
          minute: goal.minute ?? null,
          addedMinutes: goal.addedMinutes ?? 0,
          createdAt: (goal.createdAt ?? m.createdAt).toISOString(),
        })),
        cards: (attempt.cards ?? []).map((card) => ({
          _id: String(card._id),
          seasonTeamRef: String(card.seasonTeamRef),
          playerRef: String(card.playerRef),
          cardType: card.cardType,
          period: card.period ?? null,
          minute: card.minute ?? null,
          addedMinutes: card.addedMinutes ?? 0,
          createdAt: (card.createdAt ?? m.createdAt).toISOString(),
        })),
        onFieldPenaltyEvents: (attempt.onFieldPenaltyEvents ?? []).map((event) => ({
          _id: String(event._id), seasonTeamRef: String(event.seasonTeamRef), playerRef: String(event.playerRef),
          result: event.result, period: event.period ?? null, minute: event.minute ?? null,
          addedMinutes: event.addedMinutes ?? 0, createdAt: (event.createdAt ?? attempt.archivedAt).toISOString(),
          updatedAt: (event.updatedAt ?? event.createdAt ?? attempt.archivedAt).toISOString(),
        })),
        penaltyShootout: attempt.penaltyShootout ? {
          status: attempt.penaltyShootout.status,
          homeTeamScore: attempt.penaltyShootout.homeTeamScore,
          awayTeamScore: attempt.penaltyShootout.awayTeamScore,
          kicks: attempt.penaltyShootout.kicks.map((kick, index) => {
            const createdAt = kick.createdAt ?? attempt.archivedAt;
            return {
              _id: String(kick._id),
              sequence: kick.sequence ?? index + 1,
              seasonTeamRef: String(kick.seasonTeamRef),
              playerRef: String(kick.playerRef),
              result: kick.result,
              createdAt: createdAt.toISOString(),
              updatedAt: (kick.updatedAt ?? createdAt).toISOString(),
            };
          }),
        } : null,
        homeScore: attempt.homeScore,
        awayScore: attempt.awayScore,
      })),
      resolutionHistory: (m.resolutionHistory ?? []).map((entry) => ({
        status: entry.status,
        reason: entry.reason,
        decidedAt: entry.decidedAt.toISOString(),
      })),
      statusHistory: (m.statusHistory ?? []).map((entry) => ({
        fromStatus: entry.fromStatus,
        toStatus: entry.toStatus,
        reason: entry.reason ?? null,
        changedBy: String(entry.changedBy),
        changedAt: entry.changedAt.toISOString(),
        fromKickoffAt: entry.fromKickoffAt?.toISOString() ?? null,
        toKickoffAt: entry.toKickoffAt?.toISOString() ?? null,
      })),
      correctionHistory: (m.correctionHistory ?? []).map((entry) => ({
        reason: entry.reason,
        correctedBy: String(entry.correctedBy),
        correctedAt: entry.correctedAt.toISOString(),
        originalResult: {
          homeScore: entry.originalResult.homeScore,
          awayScore: entry.originalResult.awayScore,
          cards: (entry.originalResult.cards ?? []).map((card) => ({ _id: String(card._id), seasonTeamRef: String(card.seasonTeamRef), playerRef: String(card.playerRef), cardType: card.cardType, period: card.period ?? null, minute: card.minute ?? null, addedMinutes: card.addedMinutes ?? 0, createdAt: card.createdAt?.toISOString() ?? entry.correctedAt.toISOString() })),
          onFieldPenaltyEvents: (entry.originalResult.onFieldPenaltyEvents ?? []).map((event) => ({ _id: String(event._id), seasonTeamRef: String(event.seasonTeamRef), playerRef: String(event.playerRef), result: event.result, period: event.period ?? null, minute: event.minute ?? null, addedMinutes: event.addedMinutes ?? 0, createdAt: event.createdAt?.toISOString() ?? entry.correctedAt.toISOString(), updatedAt: event.updatedAt?.toISOString() ?? entry.correctedAt.toISOString() })),
          goals: entry.originalResult.goals.map((g) => ({
            _id: String(g._id),
            scoringSeasonTeamRef: String(g.scoringSeasonTeamRef),
            scorerPlayerRef: g.scorerPlayerRef
              ? String(g.scorerPlayerRef)
              : null,
            playerSeasonTeamRef: g.playerSeasonTeamRef
              ? String(g.playerSeasonTeamRef)
              : null,
            goalType:g.goalType,isPenalty:g.isPenalty??false,period:g.period??null,minute:g.minute??null,addedMinutes:g.addedMinutes??0,
            createdAt:
              g.createdAt?.toISOString() ?? entry.correctedAt.toISOString(),
          })),
          penaltyShootout: entry.originalResult.penaltyShootout
            ? {
                ...entry.originalResult.penaltyShootout,
                kicks: entry.originalResult.penaltyShootout.kicks.map((k, index) => {
                  const createdAt = k.createdAt ?? entry.correctedAt;
                  return { _id: String(k._id), sequence: k.sequence ?? index + 1,
                    seasonTeamRef: String(k.seasonTeamRef), playerRef: String(k.playerRef), result: k.result,
                    createdAt: createdAt.toISOString(), updatedAt: (k.updatedAt ?? createdAt).toISOString() };
                }),
              }
            : null,
          winnerSeasonTeamRef: entry.originalResult.winnerSeasonTeamRef
            ? String(entry.originalResult.winnerSeasonTeamRef)
            : null,
        },
        correctedResult: {
          homeScore: entry.correctedResult.homeScore,
          awayScore: entry.correctedResult.awayScore,
          cards: (entry.correctedResult.cards ?? []).map((card) => ({ _id: String(card._id), seasonTeamRef: String(card.seasonTeamRef), playerRef: String(card.playerRef), cardType: card.cardType, period: card.period ?? null, minute: card.minute ?? null, addedMinutes: card.addedMinutes ?? 0, createdAt: card.createdAt?.toISOString() ?? entry.correctedAt.toISOString() })),
          onFieldPenaltyEvents: (entry.correctedResult.onFieldPenaltyEvents ?? []).map((event) => ({ _id: String(event._id), seasonTeamRef: String(event.seasonTeamRef), playerRef: String(event.playerRef), result: event.result, period: event.period ?? null, minute: event.minute ?? null, addedMinutes: event.addedMinutes ?? 0, createdAt: event.createdAt?.toISOString() ?? entry.correctedAt.toISOString(), updatedAt: event.updatedAt?.toISOString() ?? entry.correctedAt.toISOString() })),
          goals: entry.correctedResult.goals.map((g) => ({
            _id: String(g._id),
            scoringSeasonTeamRef: String(g.scoringSeasonTeamRef),
            scorerPlayerRef: g.scorerPlayerRef
              ? String(g.scorerPlayerRef)
              : null,
            playerSeasonTeamRef: g.playerSeasonTeamRef
              ? String(g.playerSeasonTeamRef)
              : null,
            goalType: g.goalType,
            isPenalty: g.isPenalty ?? false,
            period: g.period ?? null,
            minute: g.minute ?? null,
            addedMinutes: g.addedMinutes ?? 0,
            createdAt:
              g.createdAt?.toISOString() ?? entry.correctedAt.toISOString(),
          })),
          penaltyShootout: entry.correctedResult.penaltyShootout
            ? {
                ...entry.correctedResult.penaltyShootout,
                kicks: entry.correctedResult.penaltyShootout.kicks.map((k, index) => {
                  const createdAt = k.createdAt ?? entry.correctedAt;
                  return { _id: String(k._id), sequence: k.sequence ?? index + 1,
                    seasonTeamRef: String(k.seasonTeamRef), playerRef: String(k.playerRef), result: k.result,
                    createdAt: createdAt.toISOString(), updatedAt: (k.updatedAt ?? createdAt).toISOString() };
                }),
              }
            : null,
          winnerSeasonTeamRef: entry.correctedResult.winnerSeasonTeamRef
            ? String(entry.correctedResult.winnerSeasonTeamRef)
            : null,
        },
      })),
      penaltyShootout: m.penaltyShootout
        ? {
            status: m.penaltyShootout.status,
            homeTeamScore: m.penaltyShootout.homeTeamScore,
            awayTeamScore: m.penaltyShootout.awayTeamScore,
            kicks: m.penaltyShootout.kicks.map((k, index) => {
              const createdAt = k.createdAt ?? m.createdAt;
              return { _id: String(k._id), sequence: k.sequence ?? index + 1,
                seasonTeamRef: String(k.seasonTeamRef), playerRef: String(k.playerRef), result: k.result,
                createdAt: createdAt.toISOString(), updatedAt: (k.updatedAt ?? createdAt).toISOString() };
            }),
          }
        : null,
      winnerSeasonTeamRef: this.mapTeam(m.winnerSeasonTeamRef),
      notes: m.notes,
      eventAuditHistory: (m.eventAuditHistory ?? []).map((entry) => ({
        eventId: String(entry.eventId),
        eventType: entry.eventType,
        operation: entry.operation,
        actor: String(entry.actor),
        timestamp: entry.timestamp.toISOString(),
        previousValue: this.mapEventAuditValue(entry.previousValue),
        newValue: this.mapEventAuditValue(entry.newValue),
        reason: entry.reason ?? null,
      })),
      auditHistory: (m.auditHistory ?? []).map((entry) => ({
        action: entry.action,
        actor: String(entry.actor),
        timestamp: entry.timestamp.toISOString(),
        previousValue: this.mapAuditSnapshot(entry.previousValue),
        newValue: this.mapAuditSnapshot(entry.newValue),
        reason: entry.reason ?? null,
        ...(entry.pauseReasonCode ? { pauseReasonCode: entry.pauseReasonCode } : {}),
        ...(entry.pauseReasonCategory ? { pauseReasonCategory: entry.pauseReasonCategory } : {}),
        ...(entry.pauseDetails !== undefined ? { pauseDetails: entry.pauseDetails } : {}),
      })),
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
    };
  }
  private async getExisting(id: string): Promise<SeasonMatchEntity> {
    this.id(id, "match");
    const match = await this._seasonMatchRepo.findById(id);
    if (!match) throw new AppError("Match not found", 404, "MATCH_NOT_FOUND");
    const season = await this._seasonMatchRepo.findSeason(String(match.seasonRef));
    if (!season)
      throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    return match;
  }
  private requireEventActor(actor?: string): Types.ObjectId {
    if (!actor || !Types.ObjectId.isValid(actor)) {
      throw new AppError("An authenticated administrator is required for Match event operations.", 401, "UNAUTHENTICATED");
    }
    return new Types.ObjectId(actor);
  }

  private auditReason(reason?: string, required = false): string | null {
    const normalized = reason?.trim() ?? "";
    if ((required && normalized.length < 3) || (normalized && (normalized.length < 3 || normalized.length > 200))) {
      throw new AppError("Event audit reason must be between 3 and 200 characters.", 422, "MATCH_EVENT_AUDIT_REASON_INVALID");
    }
    return normalized || null;
  }

  private createGoalAuditEntry(
    goal: SeasonGoalFields,
    operation: "created" | "updated" | "deleted",
    actor: Types.ObjectId,
    previous: SeasonGoalFields | null,
    reason: string | null,
  ): MatchEventAuditHistoryEntry {
    if (!goal._id) throw new AppError("Goal identity is required for event auditing.", 500, "MATCH_EVENT_AUDIT_INVALID");
    const toValue = (value: SeasonGoalFields | null): MatchEventAuditValue | null => value ? ({
      eventType: "goal",
      eventId: value._id!,
      scoringSeasonTeamRef: value.scoringSeasonTeamRef,
      scorerPlayerRef: value.scorerPlayerRef,
      playerSeasonTeamRef: value.playerSeasonTeamRef,
      goalType: value.goalType,
      isPenalty: value.isPenalty ?? false,
      period: value.period ?? null,
      minute: value.minute ?? null,
      addedMinutes: value.addedMinutes ?? 0,
      createdAt: value.createdAt ?? null,
    }) : null;
    return {
      eventId: goal._id,
      eventType: "goal",
      operation,
      actor,
      timestamp: new Date(),
      previousValue: toValue(previous),
      newValue: operation === "deleted" ? null : toValue(goal),
      reason,
    };
  }

  private createCardAuditEntry(
    card: SeasonMatchCardFields,
    operation: "created" | "updated" | "deleted",
    actor: Types.ObjectId,
    previous: SeasonMatchCardFields | null,
    reason: string | null,
  ): MatchEventAuditHistoryEntry {
    if (!card._id) throw new AppError("Card identity is required for event auditing.", 500, "MATCH_EVENT_AUDIT_INVALID");
    const toValue = (value: SeasonMatchCardFields | null): MatchEventAuditValue | null => value ? ({
      eventType: "card",
      eventId: value._id!,
      seasonTeamRef: value.seasonTeamRef,
      playerRef: value.playerRef,
      cardType: value.cardType,
      period: value.period ?? null,
      minute: value.minute ?? null,
      addedMinutes: value.addedMinutes ?? 0,
      createdAt: value.createdAt ?? null,
    }) : null;
    return {
      eventId: card._id,
      eventType: "card",
      operation,
      actor,
      timestamp: new Date(),
      previousValue: toValue(previous),
      newValue: operation === "deleted" ? null : toValue(card),
      reason,
    };
  }

  private createOnFieldPenaltyAuditEntry(event: SeasonOnFieldPenaltyFields, operation: "created" | "updated" | "deleted", actor: Types.ObjectId, previous: SeasonOnFieldPenaltyFields | null, reason: string | null): MatchEventAuditHistoryEntry {
    if (!event._id) throw new AppError("On-field penalty identity is required for event auditing.", 500, "MATCH_EVENT_AUDIT_INVALID");
    const toValue = (value: SeasonOnFieldPenaltyFields | null): MatchEventAuditValue | null => value ? ({
      eventType: "on_field_penalty", eventId: value._id!, seasonTeamRef: value.seasonTeamRef, playerRef: value.playerRef,
      result: value.result, period: value.period ?? null, minute: value.minute ?? null, addedMinutes: value.addedMinutes ?? 0,
      createdAt: value.createdAt ?? null, updatedAt: value.updatedAt ?? null,
    }) : null;
    return { eventId: event._id, eventType: "on_field_penalty", operation, actor, timestamp: new Date(),
      previousValue: toValue(previous), newValue: operation === "deleted" ? null : toValue(event), reason };
  }

  private createShootoutKickAuditEntry(kick: SeasonShootoutKick, operation: "created" | "updated" | "deleted", actor: Types.ObjectId, previous: SeasonShootoutKick | null, reason: string | null): MatchEventAuditHistoryEntry {
    if (!kick._id) throw new AppError("Penalty kick identity is required for event auditing.", 500, "MATCH_EVENT_AUDIT_INVALID");
    const toValue = (value: SeasonShootoutKick | null): MatchEventAuditValue | null => value ? ({
      eventType: "shootout_kick", eventId: value._id!, sequence: value.sequence,
      seasonTeamRef: value.seasonTeamRef, playerRef: value.playerRef, result: value.result,
      createdAt: value.createdAt ?? null, updatedAt: value.updatedAt ?? null,
    }) : null;
    return { eventId: kick._id, eventType: "shootout_kick", operation, actor, timestamp: new Date(),
      previousValue: toValue(previous), newValue: operation === "deleted" ? null : toValue(kick), reason };
  }

  private mapEventAuditValue(value: MatchEventAuditValue | null): import("./seasonMatch.dto.js").MatchEventAuditValueDto | null {
    if (!value) return null;
    if (value.eventType === "shootout_kick") {
      return { eventType: "shootout_kick", eventId: String(value.eventId), sequence: value.sequence,
        seasonTeamRef: String(value.seasonTeamRef), playerRef: String(value.playerRef), result: value.result,
        createdAt: value.createdAt?.toISOString() ?? null, updatedAt: value.updatedAt?.toISOString() ?? null };
    }
    if (value.eventType === "on_field_penalty") {
      return { eventType: "on_field_penalty", eventId: String(value.eventId), seasonTeamRef: String(value.seasonTeamRef),
        playerRef: String(value.playerRef), result: value.result, period: value.period ?? null, minute: value.minute ?? null,
        addedMinutes: value.addedMinutes ?? 0, createdAt: value.createdAt?.toISOString() ?? null,
        updatedAt: value.updatedAt?.toISOString() ?? null };
    }
    if (value.eventType === "goal") {
      return {
        eventType: "goal",
        eventId: String(value.eventId),
        scoringSeasonTeamRef: String(value.scoringSeasonTeamRef),
        scorerPlayerRef: value.scorerPlayerRef ? String(value.scorerPlayerRef) : null,
        playerSeasonTeamRef: value.playerSeasonTeamRef ? String(value.playerSeasonTeamRef) : null,
        goalType: value.goalType,
        isPenalty: value.isPenalty ?? false,
        period: value.period ?? null,
        minute: value.minute ?? null,
        addedMinutes: value.addedMinutes ?? 0,
        createdAt: value.createdAt?.toISOString() ?? null,
      };
    }
    return {
      eventType: "card",
      eventId: String(value.eventId),
      seasonTeamRef: String(value.seasonTeamRef),
      playerRef: String(value.playerRef),
      cardType: value.cardType,
      period: value.period ?? null,
      minute: value.minute ?? null,
      addedMinutes: value.addedMinutes ?? 0,
      createdAt: value.createdAt?.toISOString() ?? null,
    };
  }

  private id(value: string, label: string) {
    if (!Types.ObjectId.isValid(value))
      throw new AppError("Invalid " + label + " ID", 400, "INVALID_ID");
  }
}
