import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import type { IHeadToHeadService } from "./headToHead.interfaces.js";
import type { HeadToHeadQueryDto, HeadToHeadResponseDto } from "./headToHead.dto.js";
import type { HeadToHeadRepository } from "./headToHead.repository.js";
import { calculateHeadToHead } from "./headToHead.calculations.js";

function referenceId(value: unknown): string {
  if (value && typeof value === "object" && "_id" in value) return String(value._id);
  return String(value ?? "");
}

export class HeadToHeadService implements IHeadToHeadService {
  constructor(private readonly repo: HeadToHeadRepository) {}

  async getComparison(query: HeadToHeadQueryDto): Promise<HeadToHeadResponseDto> {
    this.assertId(query.teamAId, "Team A");
    this.assertId(query.teamBId, "Team B");
    if (query.teamAId.toLowerCase() === query.teamBId.toLowerCase()) {
      throw new AppError("Choose two different permanent teams.", 422, "HEAD_TO_HEAD_TEAMS_MUST_DIFFER");
    }
    if (!Number.isInteger(query.page) || query.page < 1 || !Number.isInteger(query.limit) || query.limit < 1 || query.limit > 50) {
      throw new AppError("Invalid Head-to-Head pagination values.", 400, "INVALID_PAGINATION");
    }

    const teamAId = query.teamAId.toLowerCase();
    const teamBId = query.teamBId.toLowerCase();
    const [teamA, teamB] = await Promise.all([
      this.repo.findTeam(teamAId),
      this.repo.findTeam(teamBId),
    ]);
    if (!teamA) throw new AppError("Team A was not found.", 404, "TEAM_NOT_FOUND");
    if (!teamB) throw new AppError("Team B was not found.", 404, "TEAM_NOT_FOUND");

    const seasonTeams = await this.repo.findSeasonTeamsForTeams(teamAId, teamBId);
    const teamASeasonTeams = seasonTeams.filter((seasonTeam) => referenceId(seasonTeam.teamRef).toLowerCase() === teamAId);
    const teamBSeasonTeams = seasonTeams.filter((seasonTeam) => referenceId(seasonTeam.teamRef).toLowerCase() === teamBId);
    const teamASeasons = new Set(teamASeasonTeams.map((seasonTeam) => referenceId(seasonTeam.seasonRef)));
    const teamBSeasons = new Set(teamBSeasonTeams.map((seasonTeam) => referenceId(seasonTeam.seasonRef)));
    const commonSeasonIds = [...teamASeasons].filter((seasonId) => teamBSeasons.has(seasonId));
    const [seasons, matches] = await Promise.all([
      this.repo.findSeasonsByIds(commonSeasonIds),
      this.repo.findMatchesBetweenTeams(
        commonSeasonIds,
        teamASeasonTeams.map((seasonTeam) => referenceId(seasonTeam._id)),
        teamBSeasonTeams.map((seasonTeam) => referenceId(seasonTeam._id)),
      ),
    ]);

    const calculated = calculateHeadToHead({ teamA, teamB, seasonTeams, seasons, matches });
    const offset = (query.page - 1) * query.limit;
    const items = calculated.allHistory.slice(offset, offset + query.limit);
    return {
      teams: calculated.teams,
      completeness: calculated.completeness,
      summary: calculated.summary,
      recentMeetings: calculated.recentMeetings,
      seasonBreakdown: calculated.seasonBreakdown,
      history: {
        items,
        pagination: {
          page: query.page,
          limit: query.limit,
          total: calculated.allHistory.length,
          totalPages: Math.ceil(calculated.allHistory.length / query.limit),
        },
      },
    };
  }

  private assertId(value: string, label: string): void {
    if (!Types.ObjectId.isValid(value)) throw new AppError("Invalid " + label + " ID.", 400, "INVALID_ID");
  }
}

