import type { Request, Response, NextFunction } from "express";
import { ApiResponse } from "../../utils/apiResponse.utils.js";
import { HTTP_STATUS } from "../../shared/constants/http-status.constants.js";
import { getRequiredRouteParam } from "../../shared/utils/routeParams.js";
import type { IOrganizingClubService } from "./organizingClub.interfaces.js";
import { organizingClubCreateSchema, organizingClubQuerySchema, organizingClubUpdateSchema } from "./organizingClub.schema.js";

export class OrganizingClubController {
  constructor(private readonly service: IOrganizingClubService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = organizingClubQuerySchema.parse(req.query);
      const result = await this.service.list(query);
      res.status(HTTP_STATUS.OK).json(ApiResponse.success("Organizing clubs fetched", result.items, result.pagination));
    } catch (error) { next(error); }
  };

  get = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.get(getRequiredRouteParam(req.params.id, "id"));
      res.status(HTTP_STATUS.OK).json(ApiResponse.success("Organizing club fetched", result));
    } catch (error) { next(error); }
  };

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.create(organizingClubCreateSchema.parse(req.body));
      res.status(HTTP_STATUS.CREATED).json(ApiResponse.success("Organizing club created", result));
    } catch (error) { next(error); }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.update(getRequiredRouteParam(req.params.id, "id"), organizingClubUpdateSchema.parse(req.body));
      res.status(HTTP_STATUS.OK).json(ApiResponse.success("Organizing club updated", result));
    } catch (error) { next(error); }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.service.delete(getRequiredRouteParam(req.params.id, "id"));
      res.status(HTTP_STATUS.OK).json(ApiResponse.success("Organizing club deleted", null));
    } catch (error) { next(error); }
  };
}
