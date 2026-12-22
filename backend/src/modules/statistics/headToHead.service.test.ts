import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { HeadToHeadService } from "./headToHead.service.js";
import type { HeadToHeadRepository, HeadToHeadSeasonTeamRecord, HeadToHeadSeasonRecord, HeadToHeadMatchRecord, HeadToHeadOverallRecentMatchRecord } from "./headToHead.repository.js";
import type { TeamEntity } from "../teams/team.types.js";

const ids = {
  teamA: "507f1f77bcf86cd799439011",
  teamB: "507f1f77bcf86cd799439012",
  season1: "507f1f77bcf86cd799439013",
  season2: "507f1f77bcf86cd799439014",
  a1: "507f1f77bcf86cd799439015",
  b1: "507f1f77bcf86cd799439016",
  a2: "507f1f77bcf86cd799439017",
  b2: "507f1f77bcf86cd799439018",
};
const oid = (id: string) => new Types.ObjectId(id);
const teamA = { _id: oid(ids.teamA), name: "Team A", shortName: "A", logo: null } as TeamEntity;
const teamB = { _id: oid(ids.teamB), name: "Team B", shortName: "B", logo: null } as TeamEntity;
const seasonTeams: HeadToHeadSeasonTeamRecord[] = [
  { _id: oid(ids.a1), seasonRef: oid(ids.season1), teamRef: oid(ids.teamA), displayName: "A", logoSnapshot: null },
  { _id: oid(ids.b1), seasonRef: oid(ids.season1), teamRef: oid(ids.teamB), displayName: "B", logoSnapshot: null },
  { _id: oid(ids.a2), seasonRef: oid(ids.season2), teamRef: oid(ids.teamA), displayName: "A", logoSnapshot: null },
  { _id: oid(ids.b2), seasonRef: oid(ids.season2), teamRef: oid(ids.teamB), displayName: "B", logoSnapshot: null },
];
const seasons: HeadToHeadSeasonRecord[] = [
  { _id: oid(ids.season1), name: "Season 1", seasonNumber: 1, year: 2024, status: "completed", historyCompleteness: "full" },
  { _id: oid(ids.season2), name: "Season 2", seasonNumber: 2, year: 2025, status: "completed", historyCompleteness: "partial" },
];

function createMatch(options: {
  matchNumber: number;
  season?: string;
  home?: string;
  away?: string;
  homeGoals?: number;
  awayGoals?: number;
  status?: HeadToHeadMatchRecord["status"];
  stage?: HeadToHeadMatchRecord["stage"];
  winner?: string | null;
  shootout?: { status: "pending" | "completed"; homeTeamScore: number; awayTeamScore: number } | null;
  toss?: string | null;
  official?: { homeScore: number; awayScore: number } | null;
  extraTime?: boolean;
  tieRef?: string | null;
  legNumber?: 1 | 2;
  cards?: HeadToHeadMatchRecord["cards"];
}): HeadToHeadMatchRecord {
  const home = oid(options.home ?? ids.a1);
  const away = oid(options.away ?? ids.b1);
  return {
    _id: oid(options.matchNumber.toString(16).padStart(24, "0")),
    seasonRef: oid(options.season ?? ids.season1),
    matchNumber: options.matchNumber,
    stage: options.stage ?? "group",
    kickoffAt: new Date("2025-01-01T10:00:00.000Z"),
    status: options.status ?? "completed",
    legNumber: options.legNumber ?? 1,
    tieRef: options.tieRef ? oid(options.tieRef) : null,
    phase: options.extraTime ? "extra_time_completed" : "full_time",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: options.extraTime ? 300 : 0, extraTimeSecondHalf: 0 } },
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
    goals: [
      ...Array.from({ length: options.homeGoals ?? 0 }, () => ({ scoringSeasonTeamRef: home, period: options.extraTime ? "extra_time_first_half" as const : "first_half" as const, goalType: "normal" as const })),
      ...Array.from({ length: options.awayGoals ?? 0 }, () => ({ scoringSeasonTeamRef: away, period: "second_half" as const, goalType: "normal" as const })),
    ],
    cards: options.cards ?? [],
    winnerSeasonTeamRef: options.winner ? oid(options.winner) : null,
    tossDecision: options.toss ? { winnerSeasonTeamRef: oid(options.toss) } : null,
    penaltyShootout: options.shootout ? { ...options.shootout, kicks: [] } : null,
    resolution: options.official ? { decision: "official_result", officialResult: options.official } : null,
  };
}

function createService(overrides: Partial<HeadToHeadRepository> = {}) {
  const repository = {
    findTeam: async (id: string) => id === ids.teamA ? teamA : id === ids.teamB ? teamB : null,
    findSeasonTeamsForTeams: async () => seasonTeams,
    findSeasonsByIds: async () => seasons,
    findMatchesBetweenTeams: async () => [],
    findRecentMatchesForTeam: async () => [],
    ...overrides,
  };
  return new HeadToHeadService(repository as unknown as HeadToHeadRepository);
}

test("rejects invalid and identical permanent Team IDs", async () => {
  const service = createService();
  await assert.rejects(() => service.getComparison({ teamAId: "bad", teamBId: ids.teamB, page: 1, limit: 10 }));
  await assert.rejects(() => service.getComparison({ teamAId: ids.teamA, teamBId: ids.teamA, page: 1, limit: 10 }));
});

test("returns an empty comparison with valid pagination when teams have no eligible meetings", async () => {
  const result = await createService().getComparison({ teamAId: ids.teamA, teamBId: ids.teamB, page: 1, limit: 10 });
  assert.equal(result.summary.totalMeetings, 0);
  assert.equal(result.history.items.length, 0);
  assert.equal(result.history.pagination.totalPages, 0);
  assert.equal(result.completeness.participatingSeasons, 2);
});

test("keeps the all-time summary independent of the paginated match-history page", async () => {
  const matches = [
    createMatch({ matchNumber: 1, homeGoals: 2, awayGoals: 0 }),
    createMatch({ matchNumber: 2, season: ids.season2, home: ids.b2, away: ids.a2, homeGoals: 0, awayGoals: 1 }),
    createMatch({ matchNumber: 3, homeGoals: 1, awayGoals: 1 }),
  ];
  const service = createService({ findMatchesBetweenTeams: async () => matches });
  const result = await service.getComparison({ teamAId: ids.teamA, teamBId: ids.teamB, page: 2, limit: 1 });
  assert.equal(result.summary.totalMeetings, 3);
  assert.equal(result.summary.teamA.wins, 2);
  assert.equal(result.history.items.length, 1);
  assert.equal(result.history.pagination.total, 3);
  assert.equal(result.history.pagination.totalPages, 3);
  assert.equal(result.completeness.isComplete, false);
});

test("returns separate overall recent match form for both teams across opponents", async () => {
  const base = createMatch({ matchNumber: 9, home: ids.a1, away: ids.b1, homeGoals: 2, awayGoals: 1 });
  const populatedMatch = {
    ...base,
    seasonRef: { _id: oid(ids.season1), name: "Season 1", seasonNumber: 1 },
    homeSeasonTeamRef: {
      _id: oid(ids.a1), displayName: "Team A", logoSnapshot: null,
      teamRef: { _id: oid(ids.teamA), name: "Team A", logo: null },
    },
    awaySeasonTeamRef: {
      _id: oid(ids.b1), displayName: "Team B", logoSnapshot: null,
      teamRef: { _id: oid(ids.teamB), name: "Team B", logo: null },
    },
  } as unknown as HeadToHeadOverallRecentMatchRecord;

  const service = createService({
    findRecentMatchesForTeam: async () => [populatedMatch],
  });
  const result = await service.getComparison({ teamAId: ids.teamA, teamBId: ids.teamB, page: 1, limit: 10 });

  assert.equal(result.overallRecentForm.teamA.played, 1);
  assert.equal(result.overallRecentForm.teamA.wins, 1);
  assert.equal(result.overallRecentForm.teamA.items[0]?.teamScore, 2);
  assert.equal(result.overallRecentForm.teamA.items[0]?.opponentScore, 1);
  assert.equal(result.overallRecentForm.teamA.items[0]?.outcome, "W");
  assert.equal(result.overallRecentForm.teamA.items[0]?.opponentName, "Team B");

  assert.equal(result.overallRecentForm.teamB.played, 1);
  assert.equal(result.overallRecentForm.teamB.losses, 1);
  assert.equal(result.overallRecentForm.teamB.items[0]?.teamScore, 1);
  assert.equal(result.overallRecentForm.teamB.items[0]?.opponentScore, 2);
  assert.equal(result.overallRecentForm.teamB.items[0]?.outcome, "L");
  assert.equal(result.overallRecentForm.teamB.items[0]?.opponentName, "Team A");
});
