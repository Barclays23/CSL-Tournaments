import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.middleware.js";
import { requireAdmin } from "../../middlewares/authorizeAdmin.middleware.js";
import { seasonMatchController } from "../../container/dependencies.js";

export const seasonMatchRouter = Router({ mergeParams: true });
seasonMatchRouter.get("/", seasonMatchController.list);
seasonMatchRouter.get("/:matchId/scoreboard", seasonMatchController.getScoreboard);
seasonMatchRouter.get("/:matchId/resolution-eligibility", seasonMatchController.getResolutionEligibility);
seasonMatchRouter.get("/:matchId", seasonMatchController.get);
seasonMatchRouter.post("/", authenticate, requireAdmin, seasonMatchController.create);
seasonMatchRouter.patch("/:matchId", authenticate, requireAdmin, seasonMatchController.update);
seasonMatchRouter.delete("/:matchId", authenticate, requireAdmin, seasonMatchController.delete);

// All referee operations are explicit admin-only actions.
seasonMatchRouter.post("/:matchId/start", authenticate, requireAdmin, seasonMatchController.start);
seasonMatchRouter.post("/:matchId/start/undo", authenticate, requireAdmin, seasonMatchController.undoAccidentalStart);
seasonMatchRouter.post("/:matchId/clock/pause", authenticate, requireAdmin, seasonMatchController.pauseClock);
seasonMatchRouter.post("/:matchId/clock/resume", authenticate, requireAdmin, seasonMatchController.resumeClock);
seasonMatchRouter.post("/:matchId/phase-transition", authenticate, requireAdmin, seasonMatchController.transitionPhase);
seasonMatchRouter.patch("/:matchId/phase/correction", authenticate, requireAdmin, seasonMatchController.correctPhase);
seasonMatchRouter.post("/:matchId/complete", authenticate, requireAdmin, seasonMatchController.complete);
seasonMatchRouter.post("/:matchId/reopen-completed", authenticate, requireAdmin, seasonMatchController.reopenCompletedMatch);
seasonMatchRouter.patch("/:matchId/tie-breaking-rules", authenticate, requireAdmin, seasonMatchController.updateTieBreakingRules);
seasonMatchRouter.post("/:matchId/resolution", authenticate, requireAdmin, seasonMatchController.resolve);
seasonMatchRouter.post("/:matchId/resolution/reopen", authenticate, requireAdmin, seasonMatchController.reopenOfficialResult);
seasonMatchRouter.post("/:matchId/resolution/reopen-void", authenticate, requireAdmin, seasonMatchController.reopenVoidedMatch);
seasonMatchRouter.post("/:matchId/toss", authenticate, requireAdmin, seasonMatchController.decideByToss);
seasonMatchRouter.post("/:matchId/toss/withdraw", authenticate, requireAdmin, seasonMatchController.withdrawTossDecision);
seasonMatchRouter.post("/:matchId/resolution/resume", authenticate, requireAdmin, seasonMatchController.resumeResolved);
seasonMatchRouter.post("/:matchId/status", authenticate, requireAdmin, seasonMatchController.changeStatus);
seasonMatchRouter.patch("/:matchId/timing/actual-kickoff", authenticate, requireAdmin, seasonMatchController.correctActualKickoff);
seasonMatchRouter.patch("/:matchId/timing/clock", authenticate, requireAdmin, seasonMatchController.correctClock);
seasonMatchRouter.post("/:matchId/shootout/kicks", authenticate, requireAdmin, seasonMatchController.addShootoutKick);
seasonMatchRouter.patch("/:matchId/shootout/kicks/:kickId", authenticate, requireAdmin, seasonMatchController.updateShootoutKick);
seasonMatchRouter.delete("/:matchId/shootout/kicks/:kickId", authenticate, requireAdmin, seasonMatchController.deleteShootoutKick);
seasonMatchRouter.post("/:matchId/shootout/reopen", authenticate, requireAdmin, seasonMatchController.reopenPenaltyShootout);

seasonMatchRouter.patch("/:matchId/reschedule", authenticate, requireAdmin, seasonMatchController.reschedule);
seasonMatchRouter.post("/:matchId/corrections", authenticate, requireAdmin, seasonMatchController.correctCompleted);
seasonMatchRouter.post("/:matchId/goals", authenticate, requireAdmin, seasonMatchController.addGoal);
seasonMatchRouter.patch("/:matchId/goals/:goalId", authenticate, requireAdmin, seasonMatchController.updateGoal);
seasonMatchRouter.delete("/:matchId/goals/:goalId", authenticate, requireAdmin, seasonMatchController.deleteGoal);
seasonMatchRouter.post("/:matchId/cards", authenticate, requireAdmin, seasonMatchController.addCard);
seasonMatchRouter.patch("/:matchId/cards/:cardId", authenticate, requireAdmin, seasonMatchController.updateCard);
seasonMatchRouter.delete("/:matchId/cards/:cardId", authenticate, requireAdmin, seasonMatchController.deleteCard);
seasonMatchRouter.post("/:matchId/on-field-penalties", authenticate, requireAdmin, seasonMatchController.addOnFieldPenaltyEvent);
seasonMatchRouter.patch("/:matchId/on-field-penalties/:eventId", authenticate, requireAdmin, seasonMatchController.updateOnFieldPenaltyEvent);
seasonMatchRouter.delete("/:matchId/on-field-penalties/:eventId", authenticate, requireAdmin, seasonMatchController.deleteOnFieldPenaltyEvent);
