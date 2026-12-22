import assert from "node:assert/strict";
import test from "node:test";
import { createSeasonDatabase, type MockSeasonMatch } from "./seasonSeed.js";
import { calculateMockHeadToHead } from "./headToHeadCalculations.js";
import { seasonPreviewRepository } from "./seasonRepository.js";
import { resetSeasonPreviewData } from "./seasonStore.js";

const id = (value: number) => value.toString(16).padStart(24, "0");

test("mock Head-to-Head resolves permanent teams across their season-specific registrations", () => {
  const db = createSeasonDatabase();
  const teamA = db.teams[0]!;
  const teamB = db.teams[1]!;
  const aRefs = db.seasonTeams.filter((team) => team.teamRef === teamA._id).map((team) => team._id);
  const bRefs = db.seasonTeams.filter((team) => team.teamRef === teamB._id).map((team) => team._id);
  assert.ok(aRefs.length > 1);
  assert.ok(bRefs.length > 1);
  assert.equal(new Set(aRefs).size, aRefs.length);
  const result = calculateMockHeadToHead(db, teamA, teamB);
  assert.equal(result.completeness.participatingSeasons, db.seasons.length);
  assert.ok(result.summary.totalMeetings >= 3);
  assert.equal(result.summary.teamA.played, result.summary.teamB.played);
  assert.equal(result.summary.teamA.wins, result.summary.teamB.losses);
  assert.equal(result.summary.teamA.draws, result.summary.teamB.draws);
  assert.ok(result.overallRecentForm.teamA.played > 0);
  assert.ok(result.overallRecentForm.teamB.played > 0);
  assert.equal(result.overallRecentForm.teamA.items.length, Math.min(5, result.overallRecentForm.teamA.played));
  assert.equal(result.overallRecentForm.teamB.items.length, Math.min(5, result.overallRecentForm.teamB.played));
});

test("mock calculation separates actual goals from shootout, Toss and official outcomes", () => {
  const db = createSeasonDatabase();
  const teamA = db.teams[0]!;
  const teamB = db.teams[1]!;
  const seasonOne = db.seasons[0]!;
  const seasonTwo = db.seasons[1]!;
  const a1 = db.seasonTeams.find((team) => team.seasonRef === seasonOne._id && team.teamRef === teamA._id)!;
  const b1 = db.seasonTeams.find((team) => team.seasonRef === seasonOne._id && team.teamRef === teamB._id)!;
  const a2 = db.seasonTeams.find((team) => team.seasonRef === seasonTwo._id && team.teamRef === teamA._id)!;
  const b2 = db.seasonTeams.find((team) => team.seasonRef === seasonTwo._id && team.teamRef === teamB._id)!;
  const template = db.matches[0]!;
  const makeMatch = (matchId: string, seasonRef: string, home: string, away: string, matchNumber: number): MockSeasonMatch => ({
    ...structuredClone(template),
    _id: matchId,
    seasonRef,
    matchNumber,
    roundNumber: 1,
    legNumber: 1,
    tieRef: null,
    stage: "final",
    groupRef: null,
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
    status: "completed",
    kickoffAt: "2025-01-01T10:00:00.000Z",
    phase: "full_time",
    goals: [],
    cards: [],
    winnerSeasonTeamRef: null,
    penaltyShootout: null,
    tossDecision: null,
    resolution: null,
  });

  const shootout = makeMatch(id(9101), seasonOne._id, a1._id, b1._id, 9101);
  shootout.phase = "penalty_shootout_completed";
  shootout.goals = [
    { _id: id(9201), scoringSeasonTeamRef: a1._id, scorerPlayerRef: null, playerSeasonTeamRef: b1._id, goalType: "own_goal", period: "extra_time_first_half", minute: 2, addedMinutes: 0, createdAt: shootout.kickoffAt },
    { _id: id(9202), scoringSeasonTeamRef: a1._id, scorerPlayerRef: null, playerSeasonTeamRef: null, goalType: "normal", period: "second_half", minute: 4, addedMinutes: 0, createdAt: shootout.kickoffAt },
    { _id: id(9203), scoringSeasonTeamRef: b1._id, scorerPlayerRef: null, playerSeasonTeamRef: null, goalType: "normal", period: "second_half", minute: 7, addedMinutes: 0, createdAt: shootout.kickoffAt },
    { _id: id(9204), scoringSeasonTeamRef: b1._id, scorerPlayerRef: null, playerSeasonTeamRef: null, goalType: "normal", period: "first_half", minute: 9, addedMinutes: 0, createdAt: shootout.kickoffAt },
  ];
  shootout.penaltyShootout = { status: "completed", homeTeamScore: 4, awayTeamScore: 3, kicks: [] };
  shootout.cards = [
    { _id: id(9301), seasonTeamRef: a1._id, playerRef: db.players[0]!._id, cardType: "yellow_card", period: "first_half", minute: 1, addedMinutes: 0, createdAt: shootout.kickoffAt },
    { _id: id(9302), seasonTeamRef: a1._id, playerRef: db.players[0]!._id, cardType: "second_yellow", period: "second_half", minute: 2, addedMinutes: 0, createdAt: shootout.kickoffAt },
    { _id: id(9303), seasonTeamRef: b1._id, playerRef: db.players[1]!._id, cardType: "red_card", period: "second_half", minute: 3, addedMinutes: 0, createdAt: shootout.kickoffAt },
  ];

  const toss = makeMatch(id(9102), seasonTwo._id, a2._id, b2._id, 9102);
  toss.tossDecision = { decision: "toss", winnerSeasonTeamRef: b2._id, reason: "Test toss", decidedAt: toss.kickoffAt, decidedBy: db.users[0]!._id };

  const official = makeMatch(id(9103), seasonTwo._id, b2._id, a2._id, 9103);
  official.goals = [
    { _id: id(9205), scoringSeasonTeamRef: b2._id, scorerPlayerRef: null, playerSeasonTeamRef: null, goalType: "normal", period: "first_half", minute: 2, addedMinutes: 0, createdAt: official.kickoffAt },
    { _id: id(9206), scoringSeasonTeamRef: b2._id, scorerPlayerRef: null, playerSeasonTeamRef: null, goalType: "normal", period: "second_half", minute: 2, addedMinutes: 0, createdAt: official.kickoffAt },
    { _id: id(9207), scoringSeasonTeamRef: a2._id, scorerPlayerRef: null, playerSeasonTeamRef: null, goalType: "normal", period: "second_half", minute: 5, addedMinutes: 0, createdAt: official.kickoffAt },
  ];
  official.resolution = { decision: "official_result", reason: "Admin test result", decidedAt: official.kickoffAt, decidedBy: db.users[0]!._id, officialResult: { homeScore: 3, awayScore: 2, originalHomeScore: 2, originalAwayScore: 1, homeAdjustment: 1, awayAdjustment: 1 }, scheduledAt: null };

  const pending = makeMatch(id(9104), seasonTwo._id, a2._id, b2._id, 9104);
  pending.status = "abandoned";
  pending.resolution = { decision: "pending", reason: "Awaiting resolution", decidedAt: null, decidedBy: null, officialResult: null, scheduledAt: null };
  const voided = makeMatch(id(9105), seasonTwo._id, b2._id, a2._id, 9105);
  voided.status = "cancelled";
  voided.resolution = { decision: "void", reason: "Void test", decidedAt: voided.kickoffAt, decidedBy: db.users[0]!._id, officialResult: null, scheduledAt: null };

  db.matches = [shootout, toss, official, pending, voided];
  const result = calculateMockHeadToHead(db, teamA, teamB);
  assert.equal(result.summary.totalMeetings, 3);
  assert.equal(result.summary.teamA.goalsScored, 3);
  assert.equal(result.summary.teamB.goalsScored, 4);
  assert.equal(result.summary.teamA.wins, 1);
  assert.equal(result.summary.teamB.wins, 2);
  assert.equal(result.summary.teamA.discipline.yellowCards, 1);
  assert.equal(result.summary.teamA.discipline.secondYellowCards, 1);
  assert.equal(result.summary.teamA.discipline.directRedCards, 0);
  assert.equal(result.summary.teamB.discipline.directRedCards, 1);
  assert.equal(result.summary.officialResultMeetings, 1);
  assert.equal(result.allHistory.find((item) => item.matchId === shootout._id)?.homeScore, 2);
  assert.equal(result.allHistory.find((item) => item.matchId === shootout._id)?.awayScore, 2);
});


test("mock repository returns an independently paginated Head-to-Head history", async () => {
  resetSeasonPreviewData();
  const db = createSeasonDatabase();
  const teamA = db.teams[0]!;
  const teamB = db.teams[1]!;
  const firstPage = await seasonPreviewRepository.getHeadToHead(teamA._id, teamB._id, 1, 1);
  const secondPage = await seasonPreviewRepository.getHeadToHead(teamA._id, teamB._id, 2, 1);
  assert.equal(firstPage.data.history.pagination.page, 1);
  assert.equal(firstPage.data.history.pagination.limit, 1);
  assert.equal(firstPage.data.history.items.length, 1);
  assert.equal(secondPage.data.history.pagination.page, 2);
  assert.equal(secondPage.data.history.items.length, 1);
  assert.equal(firstPage.data.summary.totalMeetings, secondPage.data.summary.totalMeetings);
  assert.notEqual(firstPage.data.history.items[0]?.matchId, secondPage.data.history.items[0]?.matchId);
});
