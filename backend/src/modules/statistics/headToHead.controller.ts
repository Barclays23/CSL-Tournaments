import type { Request, Response, NextFunction } from "express";
import { ApiResponse } from "../../utils/apiResponse.utils.js";
import type { IHeadToHeadService } from "./headToHead.interfaces.js";
import type { HeadToHeadQueryDto } from "./headToHead.dto.js";

export class HeadToHeadController {
  constructor(private readonly service: IHeadToHeadService) {}

  getComparison = async (_request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const query = response.locals.validatedQuery as HeadToHeadQueryDto;
      const result = await this.service.getComparison(query);
      response.status(200).json(ApiResponse.success("Head-to-Head comparison fetched", result));
    } catch (error) {
      next(error);
    }
  };
}
