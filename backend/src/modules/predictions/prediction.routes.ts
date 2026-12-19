import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.middleware.js";
import { predictionController } from "../../container/dependencies.js";

export const predictionRouter = Router();

predictionRouter.get("/seasons/:seasonId/fixtures", predictionController.listFixtures);
predictionRouter.get("/seasons/:seasonId/standings", predictionController.getStandings);
predictionRouter.get("/matches/:matchId/results", predictionController.getMatchResults);
predictionRouter.get("/me", authenticate, predictionController.listMine);
predictionRouter.post("/bulk", authenticate, predictionController.submitBulk);
predictionRouter.post("/", authenticate, predictionController.submit);
predictionRouter.get("/:predictionId", authenticate, predictionController.getMine);
predictionRouter.patch("/:predictionId", authenticate, predictionController.update);
