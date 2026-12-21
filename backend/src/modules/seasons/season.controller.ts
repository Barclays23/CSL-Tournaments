import type { Request, Response, NextFunction } from "express";
import { ApiResponse } from "../../utils/apiResponse.utils.js";
import { getRequiredRouteParam } from "../../shared/utils/routeParams.js";
import { HTTP_STATUS } from "../../shared/constants/http-status.constants.js";
import type { ISeasonService } from "./season.interfaces.js";
import type { CreateSeasonDto, UpdateSeasonDto, SeasonQueryDto, RegisterSeasonTeamsDto, SeasonLifecycleDto, SeasonOrganizersUpdateDto } from "./season.dto.js";
import { seasonCreateSchema, seasonUpdateSchema, seasonQuerySchema, registerSeasonTeamsSchema, seasonLifecycleSchema, seasonOrganizersUpdateSchema } from "./season.schema.js";

export class SeasonController {
  constructor(private readonly service: ISeasonService) {}

  list = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const query = seasonQuerySchema.parse(request.query) as SeasonQueryDto;
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Seasons Fetched", await this.service.list(query)));
    } catch (error) { next(error); }
  };

  get = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Season Fetched", await this.service.get(getRequiredRouteParam(request.params.id, "id"))));
    } catch (error) { next(error); }
  };

  getOrganizerManagement = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      response.status(HTTP_STATUS.OK).json(ApiResponse.success(
        "Season Organizer Management Fetched",
        await this.service.getOrganizerManagement(getRequiredRouteParam(request.params.id, "id")),
      ));
    } catch (error) { next(error); }
  };

  updateOrganizers = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const input = seasonOrganizersUpdateSchema.parse(request.body) as SeasonOrganizersUpdateDto;
      response.status(HTTP_STATUS.OK).json(ApiResponse.success(
        "Season Organizers Updated",
        await this.service.updateOrganizers(getRequiredRouteParam(request.params.id, "id"), input, request.user?.id ?? ""),
      ));
    } catch (error) { next(error); }
  };

  create = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const input = seasonCreateSchema.parse(request.body) as CreateSeasonDto;
      response.status(HTTP_STATUS.CREATED).json(ApiResponse.success("Draft Season Created", await this.service.create(input)));
    } catch (error) { next(error); }
  };

  update = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const input = seasonUpdateSchema.parse(request.body) as UpdateSeasonDto;
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Season Updated", await this.service.update(getRequiredRouteParam(request.params.id, "id"), input)));
    } catch (error) { next(error); }
  };

  transition = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const input = seasonLifecycleSchema.parse(request.body) as SeasonLifecycleDto;
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Season Status Updated", await this.service.transition(getRequiredRouteParam(request.params.id, "id"), input)));
    } catch (error) { next(error); }
  };

  complete = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Season Completed", await this.service.complete(getRequiredRouteParam(request.params.id, "id"))));
    } catch (error) { next(error); }
  };

  finalizeGroupStage = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try { response.status(HTTP_STATUS.OK).json(ApiResponse.success("Group Stage Finalized", await this.service.finalizeGroupStage(getRequiredRouteParam(request.params.id, "id")))); }
    catch (error) { next(error); }
  };

  reopenGroupStage = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try { response.status(HTTP_STATUS.OK).json(ApiResponse.success("Group Stage Reopened", await this.service.reopenGroupStage(getRequiredRouteParam(request.params.id, "id")))); }
    catch (error) { next(error); }
  };

  startAuction = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      response.status(HTTP_STATUS.OK).json(ApiResponse.success(
        "Season Auction Started",
        await this.service.startAuction(getRequiredRouteParam(request.params.id, "id")),
      ));
    } catch (error) { next(error); }
  };

  completeAuction = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      response.status(HTTP_STATUS.OK).json(ApiResponse.success(
        "Season Auction Completed",
        await this.service.completeAuction(getRequiredRouteParam(request.params.id, "id")),
      ));
    } catch (error) { next(error); }
  };

  reopenAuction = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      response.status(HTTP_STATUS.OK).json(ApiResponse.success(
        "Season Auction Reopened",
        await this.service.reopenAuction(getRequiredRouteParam(request.params.id, "id")),
      ));
    } catch (error) { next(error); }
  };

  archive = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Season Archived", await this.service.archive(getRequiredRouteParam(request.params.id, "id"))));
    } catch (error) { next(error); }
  };

  delete = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      await this.service.delete(getRequiredRouteParam(request.params.id, "id"));
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Empty Draft Season Deleted", null));
    } catch (error) { next(error); }
  };

  registerTeams = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const input = registerSeasonTeamsSchema.parse(request.body) as RegisterSeasonTeamsDto;
      response.status(HTTP_STATUS.CREATED).json(ApiResponse.success("Season Teams Registered", await this.service.registerTeams(getRequiredRouteParam(request.params.id, "id"), input)));
    } catch (error) { next(error); }
  };
}
