import type { Request, Response, NextFunction } from "express";
import { AppError } from "../../shared/errors/appError.js";
import { ApiResponse } from "../../utils/apiResponse.utils.js";
import { HTTP_STATUS } from "../../shared/constants/http-status.constants.js";
import type { IPredictionController, IPredictionService } from "./prediction.interfaces.js";
import {
  bulkPredictionSubmissionSchema, predictionFixtureQuerySchema, predictionMineQuerySchema,
  predictionResultsQuerySchema, predictionStandingsQuerySchema, predictionSubmissionSchema,
  predictionUpdateSchema,
} from "./prediction.schema.js";

export class PredictionController implements IPredictionController {
  constructor(private readonly _predictionService: IPredictionService) {}

  submit = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = this.requireUser(request);
      const result = await this._predictionService.submit(userId, predictionSubmissionSchema.parse(request.body));
      response.status(HTTP_STATUS.CREATED).json(ApiResponse.success("Prediction submitted", result));
    } catch (error) { next(error); }
  };
  submitBulk = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = this.requireUser(request);
      const input = bulkPredictionSubmissionSchema.parse(request.body);
      const result = await this._predictionService.submitBulk(userId, input.predictions);
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Bulk prediction submission processed", result));
    } catch (error) { next(error); }
  };
  update = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = this.requireUser(request);
      const predictionId = this.routeParam(request.params.predictionId, "predictionId");
      const result = await this._predictionService.update(userId, predictionId, predictionUpdateSchema.parse(request.body));
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Prediction updated", result));
    } catch (error) { next(error); }
  };
  listFixtures = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const seasonId = this.routeParam(request.params.seasonId, "seasonId");
      const result = await this._predictionService.listFixtures(seasonId, predictionFixtureQuerySchema.parse(request.query));
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Prediction fixtures fetched", result.items, result.pagination));
    } catch (error) { next(error); }
  };
  listMine = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = this.requireUser(request);
      const result = await this._predictionService.listMine(userId, predictionMineQuerySchema.parse(request.query));
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Your predictions fetched", result.items, result.pagination));
    } catch (error) { next(error); }
  };
  getMine = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = this.requireUser(request);
      const predictionId = this.routeParam(request.params.predictionId, "predictionId");
      const result = await this._predictionService.getMine(userId, predictionId);
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Prediction fetched", result));
    } catch (error) { next(error); }
  };
  getStandings = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const seasonId = this.routeParam(request.params.seasonId, "seasonId");
      const query = predictionStandingsQuerySchema.parse(request.query);
      const result = await this._predictionService.getStandings(seasonId, query.page, query.limit);
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Prediction standings fetched", result.items, result.pagination));
    } catch (error) { next(error); }
  };
  listSeasonPredictionsAdmin = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const seasonId = this.routeParam(request.params.seasonId, "seasonId");
      const result = await this._predictionService.listSeasonPredictionsAdmin(seasonId);
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Season predictions fetched", result));
    } catch (error) { next(error); }
  };

  getMatchResults = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = this.routeParam(request.params.matchId, "matchId");
      const result = await this._predictionService.getMatchResults(matchId, predictionResultsQuerySchema.parse(request.query));
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Match prediction results fetched", result));
    } catch (error) { next(error); }
  };

  private requireUser(request: Request): string {
    const userId = request.user?.id;
    if (!userId) throw new AppError("Authentication required", 401, "UNAUTHENTICATED");
    return userId;
  }
  private routeParam(value: string | string[] | undefined, name: string): string {
    const resolved = Array.isArray(value) ? value[0] : value;
    if (!resolved) throw new AppError("Missing " + name, 400, "INVALID_ROUTE_PARAM");
    return resolved;
  }
}
