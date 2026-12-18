import {z} from "zod";
const objectId=z.string().regex(/^[a-f\d]{24}$/i,"Invalid ID");
export const updateSeasonTeamSchema=z.object({
 managerIds:z.array(objectId).max(20).optional(),
 groupId:objectId.nullable().optional(),

}).strict().refine(v=>Object.keys(v).length>0,"At least one field is required")
.superRefine((v,c)=>{if(v.managerIds&&new Set(v.managerIds).size!==v.managerIds.length)c.addIssue({code:"custom",path:["managerIds"],message:"Managers must not be duplicated"});});

export const updateSeasonTeamJerseyNumbersSchema=z.object({
 items:z.array(z.object({
  auctionLotId:objectId,
  jerseyNo:z.number().int().min(1).max(99).nullable()
 }).strict()).min(1).max(100)
}).strict();
export const transferSeasonTeamManagerSchema=z.object({managerId:objectId,sourceSeasonTeamId:objectId}).strict();
export const recallSeasonTeamSchema=z.object({reason:z.string().trim().min(3).max(500)}).strict();
