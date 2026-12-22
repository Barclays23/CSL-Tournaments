import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import type { IHeadToHeadService } from "./headToHead.interfaces.js";
import type { HeadToHeadQueryDto, HeadToHeadResponseDto, HeadToHeadOutcome, HeadToHeadOverallRecentFormDto } from "./headToHead.dto.js";
import type { HeadToHeadRepository, HeadToHeadSeasonTeamRecord, HeadToHeadOverallRecentMatchRecord, HeadToHeadMatchRecord } from "./headToHead.repository.js";
import { actualScore, calculateHeadToHead, outcomeAndMethod } from "./headToHead.calculations.js";

function referenceId(value: unknown): string {
  if (value && typeof value === "object" && "_id" in value) return String(value._id);
  return String(value ?? "");
}


function buildOverallRecentForm(
  permanentTeamId: string,
  seasonTeams: HeadToHeadSeasonTeamRecord[],
  matches: HeadToHeadOverallRecentMatchRecord[],
): HeadToHeadOverallRecentFormDto {
  const ownSeasonTeamIds = new Set(
    seasonTeams
      .filter((seasonTeam) => referenceId(seasonTeam.teamRef).toLowerCase() === permanentTeamId.toLowerCase())
      .map((seasonTeam) => referenceId(seasonTeam._id)),
  );
  const form: HeadToHeadOverallRecentFormDto = { played: 0, wins: 0, draws: 0, losses: 0, items: [] };

  for (const match of matches) {
    const homeSeasonTeamId = referenceId(match.homeSeasonTeamRef);
    const awaySeasonTeamId = referenceId(match.awaySeasonTeamRef);
    const isHome = ownSeasonTeamIds.has(homeSeasonTeamId);
    const isAway = ownSeasonTeamIds.has(awaySeasonTeamId);
    if (isHome === isAway || match.resolution?.decision === "void") continue;

    const season = match.seasonRef && typeof match.seasonRef === "object" && "name" in match.seasonRef
      ? match.seasonRef
      : null;
    if (!season) continue;

    const score = actualScore(match as unknown as HeadToHeadMatchRecord);
    const decision = outcomeAndMethod(match as unknown as HeadToHeadMatchRecord, score);
    if (!decision) continue;

    const ownSeasonTeamId = isHome ? homeSeasonTeamId : awaySeasonTeamId;
    const ownScore = isHome ? score.home : score.away;
    const opponentScore = isHome ? score.away : score.home;
    const outcome: HeadToHeadOutcome = decision.draw
      ? "D"
      : decision.winnerSeasonTeamId === ownSeasonTeamId
        ? "W"
        : "L";

    const opponentSeasonTeam = isHome ? match.awaySeasonTeamRef : match.homeSeasonTeamRef;
    if (!opponentSeasonTeam || typeof opponentSeasonTeam !== "object" || !("displayName" in opponentSeasonTeam)) continue;
    const opponentPermanentTeam = opponentSeasonTeam.teamRef && typeof opponentSeasonTeam.teamRef === "object" && "name" in opponentSeasonTeam.teamRef
      ? opponentSeasonTeam.teamRef
      : null;
    const opponentName = opponentPermanentTeam?.name ?? opponentSeasonTeam.displayName;
    const opponentLogo = opponentPermanentTeam?.logo ?? opponentSeasonTeam.logoSnapshot ?? null;

    form.items.push({
      matchId: String(match._id),
      seasonId: String(season._id),
      seasonName: season.name,
      matchDate: match.kickoffAt.toISOString(),
      stage: match.stage,
      opponentName,
      opponentLogo,
      teamScore: ownScore,
      opponentScore,
      outcome,
    });
    form.played += 1;
    if (outcome === "W") form.wins += 1;
    else if (outcome === "D") form.draws += 1;
    else form.losses += 1;
    if (form.items.length === 5) break;
  }

  return form;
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
    const [seasons, matches, overallMatchesA, overallMatchesB] = await Promise.all([
      this.repo.findSeasonsByIds(commonSeasonIds),
      this.repo.findMatchesBetweenTeams(
        commonSeasonIds,
        teamASeasonTeams.map((seasonTeam) => referenceId(seasonTeam._id)),
        teamBSeasonTeams.map((seasonTeam) => referenceId(seasonTeam._id)),
      ),
      this.repo.findRecentMatchesForTeam(teamASeasonTeams.map((seasonTeam) => referenceId(seasonTeam._id))),
      this.repo.findRecentMatchesForTeam(teamBSeasonTeams.map((seasonTeam) => referenceId(seasonTeam._id))),
    ]);

    const calculated = calculateHeadToHead({ teamA, teamB, seasonTeams, seasons, matches });
    const offset = (query.page - 1) * query.limit;
    const items = calculated.allHistory.slice(offset, offset + query.limit);
    return {
      teams: calculated.teams,
      completeness: calculated.completeness,
      summary: calculated.summary,
      recentMeetings: calculated.recentMeetings,
      overallRecentForm: {
        teamA: buildOverallRecentForm(teamAId, seasonTeams, overallMatchesA),
        teamB: buildOverallRecentForm(teamBId, seasonTeams, overallMatchesB),
      },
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

