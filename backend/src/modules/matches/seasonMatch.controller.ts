import type { Request, Response, NextFunction } from "express";
import { ApiResponse } from "../../utils/apiResponse.utils.js";
import { getRequiredRouteParam } from "../../shared/utils/routeParams.js";
import {
  seasonGoalSchema, onFieldPenaltyEventSchema, seasonMatchManOfTheMatchSchema, seasonMatchCreateSchema, seasonMatchQuerySchema, seasonMatchUpdateSchema,
  seasonMatchRescheduleSchema, seasonMatchCorrectionSchema, seasonMatchCardSchema, reopenCompletedMatchSchema,
  tieBreakingRulesUpdateSchema, matchStatusActionSchema, actualKickoffCorrectionSchema,
  matchClockCorrectionSchema, shootoutKickCreateSchema, shootoutKickUpdateSchema, matchPhaseTransitionSchema,
  matchPhaseCorrectionSchema,
  matchEventDeleteSchema, pauseMatchClockSchema, undoAccidentalStartSchema, resolveSeasonMatchSchema, decideMatchByTossSchema, reopenOfficialResultSchema, reopenVoidedMatchSchema, withdrawTossDecisionSchema,
} from "./seasonMatch.schema.js";
import type { ISeasonMatchService } from "./seasonMatch.interfaces.js";

export class SeasonMatchController {
  constructor(private readonly service: ISeasonMatchService) {}
  private matchId(req: Request): string { return getRequiredRouteParam(req.params.matchId, "matchId"); }
  private actor(req: Request): string { return req.user?.id ?? ""; }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = seasonMatchQuerySchema.parse(req.query);
      res.status(200).json(ApiResponse.success("Season matches fetched", await this.service.list(getRequiredRouteParam(req.params.seasonId, "seasonId"), query)));
    } catch (error) { next(error); }
  };
  get = async (req: Request, res: Response, next: NextFunction) => {
    try { res.status(200).json(ApiResponse.success("Season match fetched", await this.service.get(this.matchId(req)))); }
    catch (error) { next(error); }
  };
  getScoreboard = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json(ApiResponse.success("Match scoreboard refreshed", await this.service.getScoreboard(this.matchId(req))));
    } catch (error) { next(error); }
  };
  getResolutionEligibility = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json(ApiResponse.success("Match resolution eligibility fetched", await this.service.getResolutionEligibility(this.matchId(req))));
    } catch (error) { next(error); }
  };
  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = seasonMatchCreateSchema.parse(req.body);
      res.status(201).json(ApiResponse.success("Season match created", await this.service.create(getRequiredRouteParam(req.params.seasonId, "seasonId"), input)));
    } catch (error) { next(error); }
  };
  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = seasonMatchUpdateSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Season match updated", await this.service.update(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  start = async (req: Request, res: Response, next: NextFunction) => {
    try { res.status(200).json(ApiResponse.success("Match started", await this.service.startMatch(this.matchId(req), this.actor(req)))); }
    catch (error) { next(error); }
  };
  pauseClock = async (req: Request, res: Response, next: NextFunction) => {
    try { const input = pauseMatchClockSchema.parse(req.body); res.status(200).json(ApiResponse.success("Match clock paused", await this.service.pauseClock(this.matchId(req), input, this.actor(req)))); }
    catch (error) { next(error); }
  };
  undoAccidentalStart = async (req: Request, res: Response, next: NextFunction) => {
    try { const input = undoAccidentalStartSchema.parse(req.body); res.status(200).json(ApiResponse.success("Accidental Match start undone", await this.service.undoAccidentalStart(this.matchId(req), input, this.actor(req)))); }
    catch (error) { next(error); }
  };
  resumeClock = async (req: Request, res: Response, next: NextFunction) => {
    try { res.status(200).json(ApiResponse.success("Match clock resumed", await this.service.resumeClock(this.matchId(req), this.actor(req)))); }
    catch (error) { next(error); }
  };
  transitionPhase = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { action } = matchPhaseTransitionSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Match phase updated", await this.service.transitionPhase(this.matchId(req), action, this.actor(req))));
    } catch (error) { next(error); }
  };
  correctPhase = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = matchPhaseCorrectionSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Match phase corrected", await this.service.correctPhase(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  complete = async (req: Request, res: Response, next: NextFunction) => {
    try { res.status(200).json(ApiResponse.success("Match completed", await this.service.completeMatch(this.matchId(req), this.actor(req)))); }
    catch (error) { next(error); }
  };
  updateTieBreakingRules = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = tieBreakingRulesUpdateSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Match tie-breaking rules updated", await this.service.updateTieBreakingRules(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  resumeResolved = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json(ApiResponse.success("Approved Match continuation started", await this.service.resumeResolvedMatch(this.matchId(req), this.actor(req))));
    } catch (error) { next(error); }
  };
  decideByToss = async (req: Request, res: Response, next: NextFunction) => {
    try { const input = decideMatchByTossSchema.parse(req.body); res.status(200).json(ApiResponse.success("Match decided by Toss", await this.service.decideByToss(this.matchId(req), input, this.actor(req)))); }
    catch (error) { next(error); }
  };
  withdrawTossDecision = async (req: Request, res: Response, next: NextFunction) => {
    try { const input = withdrawTossDecisionSchema.parse(req.body); res.status(200).json(ApiResponse.success("Toss decision withdrawn", await this.service.withdrawTossDecision(this.matchId(req), input, this.actor(req)))); }
    catch (error) { next(error); }
  };
  reopenCompletedMatch = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = reopenCompletedMatchSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Completed Match reopened", await this.service.reopenCompletedMatch(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  reopenOfficialResult = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = reopenOfficialResultSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Official Result reopened", await this.service.reopenOfficialResult(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  reopenVoidedMatch = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = reopenVoidedMatchSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Voided Match reopened", await this.service.reopenVoidedMatch(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  resolve = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = resolveSeasonMatchSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Match resolution recorded", await this.service.resolveMatch(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  changeStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = matchStatusActionSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Match status updated", await this.service.changeStatus(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  correctActualKickoff = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = actualKickoffCorrectionSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Actual kickoff corrected", await this.service.correctActualKickoff(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  correctClock = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = matchClockCorrectionSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Match clock corrected", await this.service.correctClock(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  addShootoutKick = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = shootoutKickCreateSchema.parse(req.body);
      res.status(201).json(ApiResponse.success("Penalty kick recorded", await this.service.addShootoutKick(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  updateShootoutKick = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = shootoutKickUpdateSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Penalty kick updated", await this.service.updateShootoutKick(this.matchId(req), getRequiredRouteParam(req.params.kickId, "kickId"), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  reopenPenaltyShootout = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = reopenOfficialResultSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Penalty Shootout Reopened", await this.service.reopenPenaltyShootout(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  deleteShootoutKick = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json(ApiResponse.success("Penalty kick deleted", await this.service.deleteShootoutKick(this.matchId(req), getRequiredRouteParam(req.params.kickId, "kickId"), this.actor(req), matchEventDeleteSchema.parse(req.body ?? {}).reason)));
    } catch (error) { next(error); }
  };
  reschedule = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = seasonMatchRescheduleSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Match rescheduled", await this.service.reschedule(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  setManOfTheMatch = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = seasonMatchManOfTheMatchSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Man of the Match recorded", await this.service.setManOfTheMatch(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  clearManOfTheMatch = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json(ApiResponse.success("Man of the Match removed", await this.service.clearManOfTheMatch(this.matchId(req), this.actor(req))));
    } catch (error) { next(error); }
  };
  correctCompleted = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = seasonMatchCorrectionSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Completed match corrected", await this.service.correctCompletedMatch(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  delete = async (req: Request, res: Response, next: NextFunction) => {
    try { await this.service.delete(this.matchId(req)); res.status(200).json(ApiResponse.success("Season match deleted", null)); }
    catch (error) { next(error); }
  };
  addGoal = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = seasonGoalSchema.parse(req.body);
      res.status(201).json(ApiResponse.success("Goal added", await this.service.addGoal(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  updateGoal = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = seasonGoalSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Goal updated", await this.service.updateGoal(this.matchId(req), getRequiredRouteParam(req.params.goalId, "goalId"), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  deleteGoal = async (req: Request, res: Response, next: NextFunction) => {
    try { res.status(200).json(ApiResponse.success("Goal deleted", await this.service.deleteGoal(this.matchId(req), getRequiredRouteParam(req.params.goalId, "goalId"), this.actor(req), matchEventDeleteSchema.parse(req.body ?? {}).reason))); }
    catch (error) { next(error); }
  };
  addCard = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = seasonMatchCardSchema.parse(req.body);
      res.status(201).json(ApiResponse.success("Card recorded", await this.service.addCard(this.matchId(req), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  updateCard = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = seasonMatchCardSchema.parse(req.body);
      res.status(200).json(ApiResponse.success("Card updated", await this.service.updateCard(this.matchId(req), getRequiredRouteParam(req.params.cardId, "cardId"), input, this.actor(req))));
    } catch (error) { next(error); }
  };
  deleteCard = async (req: Request, res: Response, next: NextFunction) => {
    try { res.status(200).json(ApiResponse.success("Card deleted", await this.service.deleteCard(this.matchId(req), getRequiredRouteParam(req.params.cardId, "cardId"), this.actor(req), matchEventDeleteSchema.parse(req.body ?? {}).reason))); }
    catch (error) { next(error); }
  };
  addOnFieldPenaltyEvent = async (req: Request, res: Response, next: NextFunction) => {
    try { const input = onFieldPenaltyEventSchema.parse(req.body); res.status(201).json(ApiResponse.success("On-field penalty recorded", await this.service.addOnFieldPenaltyEvent(this.matchId(req), input, this.actor(req)))); }
    catch (error) { next(error); }
  };
  updateOnFieldPenaltyEvent = async (req: Request, res: Response, next: NextFunction) => {
    try { const input = onFieldPenaltyEventSchema.parse(req.body); res.status(200).json(ApiResponse.success("On-field penalty updated", await this.service.updateOnFieldPenaltyEvent(this.matchId(req), getRequiredRouteParam(req.params.eventId, "eventId"), input, this.actor(req)))); }
    catch (error) { next(error); }
  };
  deleteOnFieldPenaltyEvent = async (req: Request, res: Response, next: NextFunction) => {
    try { res.status(200).json(ApiResponse.success("On-field penalty deleted", await this.service.deleteOnFieldPenaltyEvent(this.matchId(req), getRequiredRouteParam(req.params.eventId, "eventId"), this.actor(req), matchEventDeleteSchema.parse(req.body ?? {}).reason))); }
    catch (error) { next(error); }
  };
}
