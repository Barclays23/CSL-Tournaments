import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { SeasonStatisticsService } from "./seasonStatistics.service.js";
import type { SeasonStatisticsRepository } from "./seasonStatistics.repository.js";

const ids = {
  season: "507f1f77bcf86cd799439011",
  group: "507f1f77bcf86cd799439012",
  homeSeasonTeam: "507f1f77bcf86cd799439013",
  awaySeasonTeam: "507f1f77bcf86cd799439014",
  homeTeam: "507f1f77bcf86cd799439015",
  awayTeam: "507f1f77bcf86cd799439016",
  homePlayer: "507f1f77bcf86cd799439017",
  awayPlayer: "507f1f77bcf86cd799439018",
  secondHomePlayer: "507f1f77bcf86cd799439019",
  reserveHomePlayer: "507f1f77bcf86cd799439020",
  unregisteredPlayer: "507f1f77bcf86cd799439021",
};

const group = { _id: new Types.ObjectId(ids.group), groupName: "Group A", displayOrder: 1 };
function seasonTeam(id: string, teamId: string, name: string) {
  return {
    _id: new Types.ObjectId(id),
    displayName: name,
    logoSnapshot: null,
    teamRef: { _id: new Types.ObjectId(teamId), name, logo: null },
    groupRef: group,
    managerRefs: [],
  };
}
const home = seasonTeam(ids.homeSeasonTeam, ids.homeTeam, "Home FC");
const away = seasonTeam(ids.awaySeasonTeam, ids.awayTeam, "Away FC");

function goal(scoringTeamId: string, scorerId: string | null, playerTeam: typeof home | typeof away | null, goalType = "normal") {
  return {
    scoringSeasonTeamRef: new Types.ObjectId(scoringTeamId),
    scorerPlayerRef: scorerId ? new Types.ObjectId(scorerId) : null,
    playerSeasonTeamRef: playerTeam,
    goalType,
  };
}

function match(status: "live" | "completed", stage: string, goals: ReturnType<typeof goal>[]) {
  return {
    _id: new Types.ObjectId(),
    status,
    stage,
    kickoffAt: new Date("2026-11-18T12:00:00.000Z"),
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
    goals,
  };
}

const season = {
  _id: new Types.ObjectId(ids.season),
  name: "Test Season",
  seasonNumber: 1,
  year: 2026,
  status: "active",
  pointsRules: { win: 3, draw: 1, loss: 0 },
  standingsTieBreakers: ["points", "goalDifference", "goalsScored", "teamNameAsc"],
};

const completedGroupMatch = match("completed", "group", [
  goal(ids.homeSeasonTeam, ids.homePlayer, home),
  goal(ids.homeSeasonTeam, ids.homePlayer, home),
]);
const liveGroupMatch = match("live", "group", [
  goal(ids.awaySeasonTeam, ids.awayPlayer, away),
]);
const completedScorerMatch = match("completed", "group", [
  goal(ids.homeSeasonTeam, ids.homePlayer, home),
]);
const liveKnockoutMatch = match("live", "final", [
  goal(ids.awaySeasonTeam, ids.awayPlayer, away),
  goal(ids.awaySeasonTeam, ids.awayPlayer, away),
  goal(ids.homeSeasonTeam, ids.homePlayer, home, "own_goal"),
  goal(ids.homeSeasonTeam, null, home),
]);

const players = [
  { _id: new Types.ObjectId(ids.homePlayer), name: "Home Scorer", profilePic: null },
  { _id: new Types.ObjectId(ids.awayPlayer), name: "Away Scorer", profilePic: null },
];

function service() {
  const repository = {
    findSeason: async () => season,
    findSeasonTeams: async () => [home, away],
    findGroups: async () => [group],
    findGroupStandingsMatches: async () => [completedGroupMatch, liveGroupMatch],
    findMatchesForTopScorers: async () => [completedScorerMatch, liveKnockoutMatch],
    findSoldLots: async () => [],
    findPlayersByIds: async (playerIds: string[]) => players.filter((player) => playerIds.includes(String(player._id))),
  };
  return new SeasonStatisticsService(repository as unknown as SeasonStatisticsRepository);
}

test("group standings include completed and live group-stage matches", async () => {
  const result = await service().getStandings(ids.season);
  const rows = result.groups[0].rows;

  assert.equal(rows.length, 2);
  const homeRow = rows.find((row) => row.team.teamId === ids.homeTeam);
  const awayRow = rows.find((row) => row.team.teamId === ids.awayTeam);
  assert.ok(homeRow);
  assert.ok(awayRow);
  assert.equal(homeRow.played, 2);
  assert.equal(awayRow.played, 2);
  assert.equal(homeRow.goalsScored, 2);
  assert.equal(homeRow.goalsConceded, 1);
  assert.equal(homeRow.points, 3);
  assert.equal(awayRow.goalsScored, 1);
  assert.equal(awayRow.points, 3);
});

test("top scorers include normal goals from live matches across all stages", async () => {
  const result = await service().getTopScorers(ids.season);

  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].player._id, ids.awayPlayer);
  assert.equal(result.items[0].goals, 2);
  assert.equal(result.items[1].player._id, ids.homePlayer);
  assert.equal(result.items[1].goals, 1);
});


test("official results contribute to standings without adding scorer goals and void matches do not count", async () => {
  const officialMatch = {
    ...match("completed", "group", [goal(ids.homeSeasonTeam, ids.homePlayer, home)]),
    status: "abandoned",
    resolution: { decision: "official_result", officialResult: { homeScore: 1, awayScore: 0 } },
  };
  const voidMatch = {
    ...match("completed", "group", [goal(ids.awaySeasonTeam, ids.awayPlayer, away)]),
    status: "cancelled",
    resolution: { decision: "void", officialResult: null },
  };
  const reopenedVoidMatch = {
    ...match("completed", "group", [goal(ids.awaySeasonTeam, ids.awayPlayer, away)]),
    status: "abandoned",
    resolution: { decision: "pending", reason: "Void decision was reopened" },
  };
  const repository = {
    findSeason: async () => season,
    findSeasonTeams: async () => [home, away],
    findGroups: async () => [group],
    findGroupStandingsMatches: async () => [officialMatch, voidMatch, reopenedVoidMatch],
    findMatchesForTopScorers: async () => [officialMatch, voidMatch, reopenedVoidMatch],
    findSoldLots: async () => [],
    findPlayersByIds: async (playerIds: string[]) => players.filter(player => playerIds.includes(String(player._id))),
  };
  const statistics = new SeasonStatisticsService(repository as unknown as SeasonStatisticsRepository);
  const standings = await statistics.getStandings(ids.season);
  const homeRow = standings.groups[0].rows.find(row => row.team.teamId === ids.homeTeam)!;
  const awayRow = standings.groups[0].rows.find(row => row.team.teamId === ids.awayTeam)!;
  assert.equal(homeRow.played, 1);
  assert.equal(homeRow.goalsScored, 1);
  assert.equal(homeRow.points, 3);
  assert.equal(awayRow.played, 1);
  assert.equal(awayRow.goalsConceded, 1);
  assert.equal(awayRow.points, 0);
  const scorers = await statistics.getTopScorers(ids.season);
  assert.equal(scorers.items.length, 1);
  assert.equal(scorers.items[0].player._id, ids.homePlayer);
  assert.equal(scorers.items[0].goals, 1);
});


test("Official Score Adjustments count toward standings and draw points without becoming player goals", async () => {
  const officialDraw = {
    ...match("completed", "group", []),
    status: "abandoned",
    resolution: {
      decision: "official_result",
      officialResult: {
        originalHomeScore: 0,
        originalAwayScore: 0,
        homeAdjustment: 2,
        awayAdjustment: 2,
        homeScore: 2,
        awayScore: 2,
      },
    },
  };
  const voidMatch = {
    ...match("completed", "group", [goal(ids.homeSeasonTeam, ids.homePlayer, home)]),
    status: "cancelled",
    resolution: { decision: "void", officialResult: null },
  };
  const reopenedVoidMatch = {
    ...match("completed", "group", [goal(ids.awaySeasonTeam, ids.awayPlayer, away)]),
    status: "abandoned",
    resolution: { decision: "pending", reason: "Void decision was reopened" },
  };
  const repository = {
    findSeason: async () => season,
    findSeasonTeams: async () => [home, away],
    findGroups: async () => [group],
    findGroupStandingsMatches: async () => [officialDraw, voidMatch, reopenedVoidMatch],
    findMatchesForTopScorers: async () => [officialDraw, voidMatch, reopenedVoidMatch],
    findSoldLots: async () => [],
    findPlayersByIds: async (playerIds: string[]) => players.filter(player => playerIds.includes(String(player._id))),
  };
  const statistics = new SeasonStatisticsService(repository as unknown as SeasonStatisticsRepository);
  const standings = await statistics.getStandings(ids.season);
  const homeRow = standings.groups[0].rows.find(row => row.team.teamId === ids.homeTeam)!;
  const awayRow = standings.groups[0].rows.find(row => row.team.teamId === ids.awayTeam)!;
  for (const row of [homeRow, awayRow]) {
    assert.equal(row.played, 1);
    assert.equal(row.goalsScored, 2);
    assert.equal(row.goalsConceded, 2);
    assert.equal(row.goalDifference, 0);
    assert.equal(row.points, 1);
  }
  const scorers = await statistics.getTopScorers(ids.season);
  assert.equal(scorers.items.length, 0);
});

test("team dashboard lists every roster player with a normal goal, ordered by goals scored", async () => {
  const makeLot = (playerId: string, name: string, jerseyNo: number) => ({
    _id: new Types.ObjectId(),
    seasonRef: new Types.ObjectId(ids.season),
    seasonTeamRef: new Types.ObjectId(ids.homeSeasonTeam),
    playerRef: { _id: new Types.ObjectId(playerId), name, profilePic: null },
    playerPosition: "forward" as const,
    jerseyNo,
    purchasePrice: 100,
    isIconPlayer: false,
    isGoalkeeper: false,
    auctionStatus: "sold" as const,
  });
  const lots = [
    makeLot(ids.homePlayer, "Home Scorer", 9),
    makeLot(ids.secondHomePlayer, "Second Scorer", 10),
    makeLot(ids.reserveHomePlayer, "Reserve Scorer", 11),
  ];
  const matches = [
    match("completed", "group", [
      goal(ids.homeSeasonTeam, ids.homePlayer, home),
      goal(ids.homeSeasonTeam, ids.homePlayer, home),
      goal(ids.homeSeasonTeam, ids.secondHomePlayer, home),
    ]),
    match("live", "final", [
      goal(ids.homeSeasonTeam, ids.homePlayer, home),
      goal(ids.homeSeasonTeam, ids.secondHomePlayer, home),
      goal(ids.homeSeasonTeam, ids.reserveHomePlayer, home),
      goal(ids.homeSeasonTeam, ids.reserveHomePlayer, home, "own_goal"),
      goal(ids.homeSeasonTeam, null, home),
      goal(ids.homeSeasonTeam, ids.unregisteredPlayer, home),
      goal(ids.awaySeasonTeam, ids.awayPlayer, away),
    ]),
  ];
  const repository = {
    findSeason: async () => season,
    findTeam: async () => ({
      _id: new Types.ObjectId(ids.homeTeam),
      name: "Home FC",
      logo: null,
      status: "active",
    }),
    findSeasonTeam: async () => home,
    findSquadLots: async () => lots,
    findMatchesForSeasonTeam: async () => matches,
  };
  const result = await new SeasonStatisticsService(
    repository as unknown as SeasonStatisticsRepository,
  ).getTeamDashboard(ids.homeTeam, ids.season);

  assert.equal(result.participates, true);
  assert.deepEqual(
    result.stats.topScorers.map((scorer) => ({
      rank: scorer.rank,
      playerId: scorer.player._id,
      goals: scorer.goals,
    })),
    [
      { rank: 1, playerId: ids.homePlayer, goals: 3 },
      { rank: 2, playerId: ids.secondHomePlayer, goals: 2 },
      { rank: 3, playerId: ids.reserveHomePlayer, goals: 1 },
    ],
  );
  assert.equal(result.stats.topScorer?.player._id, ids.homePlayer);
  assert.equal(result.stats.topScorer?.goals, 3);
});


test("team and player history expose Man of the Match honours from completed fixtures only", async () => {
  const awardedAt = new Date("2026-11-19T12:00:00.000Z");
  const awardMatch = {
    ...match("completed", "group", []),
    _id: new Types.ObjectId(),
    matchNumber: 7,
    kickoffAt: awardedAt,
    manOfTheMatch: {
      playerRef: { _id: new Types.ObjectId(ids.homePlayer), name: "Home Scorer", profilePic: null },
      seasonTeamRef: home,
      awardedAt,
      updatedAt: awardedAt,
    },
  };
  const reopenedAwardMatch = {
    ...awardMatch,
    _id: new Types.ObjectId(),
    status: "live" as const,
    matchNumber: 8,
  };
  const teamRepository = {
    findSeason: async () => season,
    findTeam: async () => ({ _id: new Types.ObjectId(ids.homeTeam), name: "Home FC", logo: null, status: "active" }),
    findSeasonTeam: async () => home,
    findSquadLots: async () => [],
    findMatchesForSeasonTeam: async () => [awardMatch, reopenedAwardMatch],
  };
  const dashboard = await new SeasonStatisticsService(
    teamRepository as unknown as SeasonStatisticsRepository,
  ).getTeamDashboard(ids.homeTeam, ids.season);

  assert.equal(dashboard.manOfTheMatchAwards.length, 1);
  assert.equal(dashboard.manOfTheMatchAwards[0]?.matchNumber, 7);
  assert.equal(dashboard.manOfTheMatchAwards[0]?.player._id, ids.homePlayer);
  assert.equal(dashboard.manOfTheMatchAwards[0]?.team._id, ids.homeSeasonTeam);
  assert.equal(dashboard.manOfTheMatchAwards[0]?.opponent?._id, ids.awaySeasonTeam);
  assert.equal(dashboard.manOfTheMatchAwards[0]?.opponent?.displayName, "Away FC");

  const playerRepository = {
    findPlayer: async () => ({ _id: new Types.ObjectId(ids.homePlayer), name: "Home Scorer", profilePic: null, status: "active" }),
    findLotsForPlayer: async () => [],
    findActiveSeason: async () => season,
    findCompletedMatchesForPlayer: async () => [{
      ...awardMatch,
      seasonRef: {
        ...season,
      },
    }],
  };
  const history = await new SeasonStatisticsService(
    playerRepository as unknown as SeasonStatisticsRepository,
  ).getPlayerHistory(ids.homePlayer);

  assert.equal(history.manOfTheMatchAwards.length, 1);
  assert.equal(history.manOfTheMatchAwards[0]?.matchNumber, 7);
  assert.equal(history.manOfTheMatchAwards[0]?.season._id, ids.season);
  assert.equal(history.manOfTheMatchAwards[0]?.opponent?._id, ids.awaySeasonTeam);
});
