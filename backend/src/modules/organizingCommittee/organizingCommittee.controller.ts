import type { Request, Response, NextFunction } from "express";
import { ApiResponse } from "../../utils/apiResponse.utils.js";
import { HTTP_STATUS } from "../../shared/constants/http-status.constants.js";
import { getRequiredRouteParam } from "../../shared/utils/routeParams.js";
import type { IOrganizingCommitteeService } from "./organizingCommittee.interfaces.js";
import { organizingCommitteeCreateSchema, organizingCommitteeQuerySchema, organizingCommitteeUpdateSchema } from "./organizingCommittee.schema.js";

export class OrganizingCommitteeController {
  constructor(private readonly service: IOrganizingCommitteeService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = organizingCommitteeQuerySchema.parse(req.query);
      const result = await this.service.list(query);
      res.status(HTTP_STATUS.OK).json(ApiResponse.success("Organizing committee fetched", result.items, result.pagination));
    } catch (error) { next(error); }
  };

  get = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.get(getRequiredRouteParam(req.params.id, "id"));
      res.status(HTTP_STATUS.OK).json(ApiResponse.success("Organizing committee member fetched", result));
    } catch (error) { next(error); }
  };

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.create(organizingCommitteeCreateSchema.parse(req.body));
      res.status(HTTP_STATUS.CREATED).json(ApiResponse.success("Organizing committee member created", result));
    } catch (error) { next(error); }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.update(getRequiredRouteParam(req.params.id, "id"), organizingCommitteeUpdateSchema.parse(req.body));
      res.status(HTTP_STATUS.OK).json(ApiResponse.success("Organizing committee member updated", result));
    } catch (error) { next(error); }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.service.delete(getRequiredRouteParam(req.params.id, "id"));
      res.status(HTTP_STATUS.OK).json(ApiResponse.success("Organizing committee member deleted", null));
    } catch (error) { next(error); }
  };
}
