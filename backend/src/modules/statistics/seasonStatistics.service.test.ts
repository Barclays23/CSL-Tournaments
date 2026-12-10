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
};

const group = { _id: new Types.ObjectId(ids.group), groupName: "Group A", displayOrder: 1 };
function seasonTeam(id: string, teamId: string, name: string) {
  return {
    _id: new Types.ObjectId(id),
    displayName: name,
    logoSnapshot: null,
    teamRef: { _id: new Types.ObjectId(teamId), name, shortName: name.slice(0, 3), logo: null },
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
  {
    scoringSeasonTeamRef: new Types.ObjectId(ids.homeSeasonTeam),
    scorerPlayerRef: null,
    playerSeasonTeamRef: null,
    goalType: "committee_decision",
  },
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


test("committee-decision goals count for team results but never increase player scorer statistics", async () => {
  const liveMatch = {
    ...match("live", "group", [goal(ids.homeSeasonTeam, ids.homePlayer, home)]),
  };
  const officialMatch = {
    ...match("completed", "group", [
      goal(ids.homeSeasonTeam, ids.homePlayer, home),
      {
        scoringSeasonTeamRef: new Types.ObjectId(ids.homeSeasonTeam),
        scorerPlayerRef: null,
        playerSeasonTeamRef: null,
        goalType: "committee_decision",
      },
    ]),
    status: "abandoned",
    resolution: { decision: "official_result", officialResult: { homeScore: 2, awayScore: 0 } },
  };
  const repository = {
    findSeason: async () => season,
    findSeasonTeams: async () => [home, away],
    findGroups: async () => [group],
    findGroupStandingsMatches: async () => [liveMatch, officialMatch],
    findMatchesForTopScorers: async () => [liveMatch, officialMatch],
    findSoldLots: async () => [],
    findTeam: async () => ({ _id: new Types.ObjectId(ids.homeTeam), name: "Home FC", shortName: "Hom", logo: null, status: "active" }),
    findSeasonTeam: async () => home,
    findSquadLots: async () => [{ seasonTeamRef: home, playerRef: players[0], playerPosition: "forward", jerseyNo: 9, purchasePrice: 100, isIconPlayer: false, isGoalkeeper: false, auctionStatus: "sold" }],
    findMatchesForSeasonTeam: async () => [liveMatch, officialMatch],
    findPlayersByIds: async (playerIds: string[]) => players.filter(player => playerIds.includes(String(player._id))),
  };
  const statistics = new SeasonStatisticsService(repository as unknown as SeasonStatisticsRepository);
  const dashboard = await statistics.getTeamDashboard(ids.homeTeam, ids.season);
  assert.equal(dashboard.stats.played, 2);
  assert.equal(dashboard.stats.goalsScored, 3);
  assert.equal(dashboard.stats.won, 2);
  assert.equal(dashboard.stats.topScorer?.player._id, ids.homePlayer);
  assert.equal(dashboard.stats.topScorer?.goals, 2);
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
