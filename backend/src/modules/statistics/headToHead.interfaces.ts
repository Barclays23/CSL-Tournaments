import type { ControllerMethod } from "../../shared/types/common.types.js";
import type { HeadToHeadQueryDto, HeadToHeadResponseDto } from "./headToHead.dto.js";

export interface IHeadToHeadService {
  getComparison(query: HeadToHeadQueryDto): Promise<HeadToHeadResponseDto>;
}

export interface IHeadToHeadController {
  getComparison: ControllerMethod;
}
