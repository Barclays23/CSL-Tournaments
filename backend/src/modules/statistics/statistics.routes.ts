import { Router } from "express";
import { statisticsController, headToHeadController } from "../../container/dependencies.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { headToHeadQuerySchema } from "./headToHead.schema.js";



export const statisticsRouter = Router();



statisticsRouter.get("/standings", statisticsController.getGroupStandings);
statisticsRouter.get("/top-scorers", statisticsController.getTopScorers);
statisticsRouter.get("/dashboard/summary", statisticsController.getDashboardStatistics);
statisticsRouter.get("/head-to-head", validate(headToHeadQuerySchema, "query"), headToHeadController.getComparison);
