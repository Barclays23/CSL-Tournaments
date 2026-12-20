import type {ControllerMethod} from "../../shared/types/common.types.js";
import type {NominatePlayerDto,SellAuctionLotDto,UpdateAuctionLotStatusDto,UpdateAuctionLotDto,AuctionSummaryDto,AuctionLotResponseDto,AuctionLotsQueryDto,AuctionLotsListResult} from "./auctionLot.dto.js";

export interface IAuctionLotService {
  summary(seasonId:string):Promise<AuctionSummaryDto>;
  list(query:AuctionLotsQueryDto):Promise<AuctionLotsListResult>;
  nominate(input:NominatePlayerDto):Promise<AuctionLotResponseDto>;
  sell(id:string,input:SellAuctionLotDto):Promise<AuctionLotResponseDto>;
  updateStatus(id:string,input:UpdateAuctionLotStatusDto):Promise<AuctionLotResponseDto>;
  update(id:string,input:UpdateAuctionLotDto):Promise<AuctionLotResponseDto>;
  deletePending(id:string):Promise<void>;
  removeAllForSeason(seasonId:string):Promise<{deletedCount:number}>;
  resetAllForSeason(seasonId:string):Promise<{resetCount:number}>;
}

export interface IAuctionLotController {
  summary:ControllerMethod;
  list:ControllerMethod;
  nominate:ControllerMethod;
  sell:ControllerMethod;
  updateStatus:ControllerMethod;
  update:ControllerMethod;
  deletePending:ControllerMethod;
  removeAllForSeason:ControllerMethod;
  resetAllForSeason:ControllerMethod;
}
