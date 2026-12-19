import { Types } from "mongoose";
import { TeamModel } from "../teams/team.model.js";
import { SeasonModel } from "../seasons/season.model.js";
import { SeasonTeamModel } from "../seasonTeams/seasonTeam.model.js";
import { SeasonMatchModel } from "../matches/seasonMatch.model.js";
import type { TeamEntity } from "../teams/team.types.js";
import type { SeasonEntity, SeasonHistoryCompleteness } from "../seasons/season.types.js";
import type { SeasonMatchEntity, SeasonMatchStage, SeasonMatchStatus, MatchPhase, MatchTimedPeriod, MatchResolutionDecision, SeasonGoalType, SeasonCardType, SeasonPenaltyShootout } from "../matches/seasonMatch.types.js";
import type { Asset } from "../../shared/types/common.types.js";

export interface HeadToHeadSeasonTeamRecord {
  _id: Types.ObjectId;
  seasonRef: Types.ObjectId;
  teamRef: Types.ObjectId | {
    _id: Types.ObjectId;
    name: string;
    shortName: string | null;
    logo: Asset | null;
  };
  displayName: string;
  logoSnapshot: Asset | null;
}

export interface HeadToHeadSeasonRecord extends Pick<SeasonEntity, "_id" | "name" | "seasonNumber" | "year" | "status" | "historyCompleteness"> {}

export interface HeadToHeadMatchRecord {
  _id: Types.ObjectId;
  seasonRef: Types.ObjectId;
  matchNumber: number;
  stage: SeasonMatchStage;
  kickoffAt: Date;
  status: SeasonMatchStatus;
  legNumber: 1 | 2;
  tieRef: Types.ObjectId | null;
  phase: MatchPhase;
  clock: SeasonMatchEntity["clock"];
  homeSeasonTeamRef: Types.ObjectId;
  awaySeasonTeamRef: Types.ObjectId;
  goals: Array<{
    scoringSeasonTeamRef: Types.ObjectId;
    period?: MatchTimedPeriod | null;
    goalType: SeasonGoalType;
  }>;
  cards: Array<{
    seasonTeamRef: Types.ObjectId;
    cardType: SeasonCardType;
  }>;
  winnerSeasonTeamRef: Types.ObjectId | null;
  tossDecision: { winnerSeasonTeamRef: Types.ObjectId } | null;
  penaltyShootout: SeasonPenaltyShootout | null;
  resolution: {
    decision: MatchResolutionDecision;
    officialResult: { homeScore: number; awayScore: number } | null;
  } | null;
}

export class HeadToHeadRepository {
  async findTeam(id: string): Promise<TeamEntity | null> {
    return TeamModel.findById(new Types.ObjectId(id)).lean<TeamEntity>().exec();
  }

  async findSeasonTeamsForTeams(teamAId: string, teamBId: string): Promise<HeadToHeadSeasonTeamRecord[]> {
    return SeasonTeamModel.find({
      teamRef: { $in: [new Types.ObjectId(teamAId), new Types.ObjectId(teamBId)] },
    })
      .select("_id seasonRef teamRef displayName logoSnapshot")
      .populate({ path: "teamRef", select: "name shortName logo" })
      .lean<HeadToHeadSeasonTeamRecord[]>()
      .exec();
  }

  async findSeasonsByIds(ids: string[]): Promise<HeadToHeadSeasonRecord[]> {
    if (!ids.length) return [];
    return SeasonModel.find({ _id: { $in: ids.map((id) => new Types.ObjectId(id)) } })
      .select("_id name seasonNumber year status historyCompleteness")
      .sort({ seasonNumber: -1 })
      .lean<HeadToHeadSeasonRecord[]>()
      .exec();
  }

  async findMatchesBetweenTeams(
    seasonIds: string[],
    teamASeasonTeamIds: string[],
    teamBSeasonTeamIds: string[],
  ): Promise<HeadToHeadMatchRecord[]> {
    if (!seasonIds.length || !teamASeasonTeamIds.length || !teamBSeasonTeamIds.length) return [];
    const teamARefs = teamASeasonTeamIds.map((id) => new Types.ObjectId(id));
    const teamBRefs = teamBSeasonTeamIds.map((id) => new Types.ObjectId(id));
    return SeasonMatchModel.find({
      seasonRef: { $in: seasonIds.map((id) => new Types.ObjectId(id)) },
      $and: [
        {
          $or: [
            { homeSeasonTeamRef: { $in: teamARefs }, awaySeasonTeamRef: { $in: teamBRefs } },
            { homeSeasonTeamRef: { $in: teamBRefs }, awaySeasonTeamRef: { $in: teamARefs } },
          ],
        },
        { $or: [{ status: "completed" }, { "resolution.decision": "official_result" }] },
      ],
    })
      .select("_id seasonRef matchNumber stage kickoffAt status legNumber tieRef phase clock homeSeasonTeamRef awaySeasonTeamRef goals.scoringSeasonTeamRef goals.period goals.goalType cards.seasonTeamRef cards.cardType winnerSeasonTeamRef tossDecision.winnerSeasonTeamRef penaltyShootout.status penaltyShootout.homeTeamScore penaltyShootout.awayTeamScore resolution.decision resolution.officialResult.homeScore resolution.officialResult.awayScore")
      .sort({ kickoffAt: -1, _id: -1 })
      .lean<HeadToHeadMatchRecord[]>()
      .exec();
  }
}

export type { SeasonHistoryCompleteness };
