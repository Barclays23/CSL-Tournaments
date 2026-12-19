import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { calculateHeadToHead } from "./headToHead.calculations.js";
import type { HeadToHeadMatchRecord, HeadToHeadSeasonRecord, HeadToHeadSeasonTeamRecord } from "./headToHead.repository.js";
import type { TeamEntity } from "../teams/team.types.js";

const objectId = (value: number) => new Types.ObjectId(value.toString(16).padStart(24, "0"));
const teamAId = objectId(1);
const teamBId = objectId(2);
const seasonOne = objectId(10);
const seasonTwo = objectId(11);
const a1 = objectId(101);
const b1 = objectId(102);
const a2 = objectId(201);
const b2 = objectId(202);
const teamA = { _id: teamAId, name: "Alpha", shortName: "A", logo: null } as TeamEntity;
const teamB = { _id: teamBId, name: "Beta", shortName: "B", logo: null } as TeamEntity;
const seasonTeams: HeadToHeadSeasonTeamRecord[] = [
  { _id: a1, seasonRef: seasonOne, teamRef: teamAId, displayName: "Alpha", logoSnapshot: null },
  { _id: b1, seasonRef: seasonOne, teamRef: teamBId, displayName: "Beta", logoSnapshot: null },
  { _id: a2, seasonRef: seasonTwo, teamRef: teamAId, displayName: "Alpha", logoSnapshot: null },
  { _id: b2, seasonRef: seasonTwo, teamRef: teamBId, displayName: "Beta", logoSnapshot: null },
];
const seasons: HeadToHeadSeasonRecord[] = [
  { _id: seasonOne, name: "Season One", seasonNumber: 1, year: 2024, status: "completed", historyCompleteness: "full" },
  { _id: seasonTwo, name: "Season Two", seasonNumber: 2, year: 2025, status: "completed", historyCompleteness: "partial" },
];

function match(options: {
  season?: Types.ObjectId; home?: Types.ObjectId; away?: Types.ObjectId; homeGoals?: number; awayGoals?: number;
  status?: "completed" | "abandoned" | "scheduled" | "live" | "postponed" | "cancelled";
  stage?: "group" | "final"; winner?: Types.ObjectId | null;
  shootout?: { status: "pending" | "completed"; homeTeamScore: number; awayTeamScore: number } | null;
  toss?: Types.ObjectId | null; official?: { homeScore: number; awayScore: number } | null;
  extraTime?: boolean; cards?: Array<{ seasonTeamRef: Types.ObjectId; cardType: "yellow_card" | "second_yellow" | "red_card" }>;
  tieRef?: Types.ObjectId | null; matchNumber?: number;
} = {}): HeadToHeadMatchRecord {
  const home = options.home ?? a1;
  const away = options.away ?? b1;
  const goals = [
    ...Array.from({ length: options.homeGoals ?? 0 }, () => ({ scoringSeasonTeamRef: home, period: options.extraTime ? "extra_time_first_half" as const : "first_half" as const, goalType: "normal" as const })),
    ...Array.from({ length: options.awayGoals ?? 0 }, () => ({ scoringSeasonTeamRef: away, period: "second_half" as const, goalType: "normal" as const })),
  ];
  return {
    _id: objectId(options.matchNumber ?? 100),
    seasonRef: options.season ?? seasonOne,
    matchNumber: options.matchNumber ?? 1,
    stage: options.stage ?? "group",
    kickoffAt: new Date("2025-01-01T10:00:00.000Z"),
    status: options.status ?? "completed",
    legNumber: 1,
    tieRef: options.tieRef ?? null,
    phase: options.extraTime ? "extra_time_completed" : "full_time",
    clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 900, secondHalf: 900, extraTimeFirstHalf: options.extraTime ? 300 : 0, extraTimeSecondHalf: 0 } },
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
    goals,
    cards: options.cards ?? [],
    winnerSeasonTeamRef: options.winner ?? null,
    tossDecision: options.toss ? { winnerSeasonTeamRef: options.toss } : null,
    penaltyShootout: options.shootout ? { ...options.shootout, kicks: [] } : null,
    resolution: options.official ? { decision: "official_result", officialResult: options.official } : null,
  };
}

function calculate(matches: HeadToHeadMatchRecord[]) {
  return calculateHeadToHead({ teamA, teamB, seasonTeams, seasons, matches });
}

test("compares permanent teams across seasons and changing SeasonTeam references in both home orientations", () => {
  const result = calculate([
    match({ home: a1, away: b1, homeGoals: 2, awayGoals: 1 }),
    match({ season: seasonTwo, home: b2, away: a2, homeGoals: 0, awayGoals: 1, matchNumber: 2 }),
  ]);
  assert.equal(result.summary.totalMeetings, 2);
  assert.equal(result.summary.teamA.wins, 2);
  assert.equal(result.summary.teamB.losses, 2);
  assert.equal(result.summary.teamA.goalsScored, 3);
  assert.equal(result.summary.teamA.homeRecord.wins, 1);
  assert.equal(result.summary.teamA.awayRecord.wins, 1);
  assert.equal(result.completeness.isComplete, false);
  assert.equal(result.completeness.fullyVerifiedSeasons, 1);
});

test("penalty shootout goals never enter actual goals but a completed shootout decides W/D/L", () => {
  const result = calculate([match({ homeGoals: 2, awayGoals: 2, stage: "final", shootout: { status: "completed", homeTeamScore: 4, awayTeamScore: 3 } })]);
  assert.equal(result.summary.teamA.goalsScored, 2);
  assert.equal(result.summary.teamA.goalsConceded, 2);
  assert.equal(result.summary.teamA.wins, 1);
  assert.equal(result.summary.teamB.losses, 1);
  assert.equal(result.summary.teamA.records.biggestVictory, null);
});

test("Toss and Official Result decide outcomes without changing actual goal statistics", () => {
  const toss = match({ homeGoals: 0, awayGoals: 0, stage: "final", toss: a1, winner: a1 });
  const official = match({ season: seasonTwo, homeGoals: 2, awayGoals: 2, official: { homeScore: 3, awayScore: 2 } });
  const result = calculate([toss, official]);
  assert.equal(result.summary.teamA.wins, 2);
  assert.equal(result.summary.teamA.goalsScored, 2);
  assert.equal(result.summary.teamA.goalsConceded, 2);
  assert.equal(result.summary.officialResultMeetings, 1);
});

test("group draws count as draws while unresolved knockout ties and non-final statuses are excluded", () => {
  const result = calculate([
    match({ homeGoals: 1, awayGoals: 1 }),
    match({ stage: "final", homeGoals: 0, awayGoals: 0, matchNumber: 2 }),
    match({ status: "abandoned", matchNumber: 3 }),
    match({ status: "scheduled", matchNumber: 4 }),
    match({ status: "live", matchNumber: 5 }),
    match({ status: "postponed", matchNumber: 6 }),
    match({ status: "cancelled", matchNumber: 7 }),
  ]);
  assert.equal(result.summary.totalMeetings, 1);
  assert.equal(result.summary.teamA.draws, 1);
});

test("Extra-time goal events count in actual score and clean sheets require a completed on-field match", () => {
  const result = calculate([
    match({ homeGoals: 2, awayGoals: 1, extraTime: true, stage: "final" }),
    match({ season: seasonTwo, status: "abandoned", official: { homeScore: 3, awayScore: 0 }, homeGoals: 0, awayGoals: 0, matchNumber: 2 }),
  ]);
  assert.equal(result.summary.teamA.goalsScored, 2);
  assert.equal(result.summary.teamA.goalsConceded, 1);
  assert.equal(result.summary.teamA.cleanSheets, 0);
});

test("discipline counts second yellow separately and does not double-count it as a direct red", () => {
  const result = calculate([match({
    cards: [
      { seasonTeamRef: a1, cardType: "yellow_card" },
      { seasonTeamRef: a1, cardType: "second_yellow" },
      { seasonTeamRef: b1, cardType: "red_card" },
    ],
  })]);
  assert.equal(result.summary.teamA.discipline.yellowCards, 1);
  assert.equal(result.summary.teamA.discipline.secondYellowCards, 1);
  assert.equal(result.summary.teamA.discipline.directRedCards, 0);
  assert.equal(result.summary.teamA.discipline.disciplinePoints, 3);
  assert.equal(result.summary.teamB.discipline.totalRecordedCards, 1);
});

test("void and other excluded formal resolutions do not create meetings", () => {
  const voidMatch = match({ homeGoals: 1, awayGoals: 0 });
  voidMatch.resolution = { decision: "void", officialResult: null };
  const result = calculate([voidMatch]);
  assert.equal(result.summary.totalMeetings, 0);
});


test("own-goal events credit the recorded scoring SeasonTeam and extra-time goals remain actual goals", () => {
  const ownGoal = match({ homeGoals: 1, awayGoals: 0, extraTime: true, stage: "final" });
  ownGoal.goals[0] = { scoringSeasonTeamRef: a1, scorerPlayerRef: null, playerSeasonTeamRef: null, period: "extra_time_first_half", goalType: "own_goal" };
  const result = calculate([ownGoal]);
  assert.equal(result.summary.teamA.goalsScored, 1);
  assert.equal(result.summary.teamB.goalsConceded, 1);
  assert.equal(result.summary.teamA.decidingMethodWins.regularTimeOrExtraTime, 1);
});

test("a completed 0-0 penalty or toss decision is a clean sheet for both teams", () => {
  const shootout = match({ stage: "final", shootout: { status: "completed", homeTeamScore: 4, awayTeamScore: 3 } });
  const toss = match({ season: seasonTwo, home: a2, away: b2, stage: "final", toss: a2, matchNumber: 2 });
  const result = calculate([shootout, toss]);
  assert.equal(result.summary.teamA.cleanSheets, 2);
  assert.equal(result.summary.teamB.cleanSheets, 2);
  assert.equal(result.summary.teamA.goalsScored, 0);
  assert.equal(result.summary.teamA.goalsConceded, 0);
});

test("each leg of a two-legged tie is counted as an individual meeting", () => {
  const tieRef = objectId(900);
  const firstLeg = match({ homeGoals: 1, awayGoals: 0, winner: a1, tieRef, matchNumber: 1 });
  const secondLeg = match({ season: seasonTwo, home: b2, away: a2, homeGoals: 2, awayGoals: 0, winner: b2, tieRef, matchNumber: 2 });
  const result = calculate([firstLeg, secondLeg]);
  assert.equal(result.summary.totalMeetings, 2);
  assert.equal(result.summary.teamA.wins, 1);
  assert.equal(result.summary.teamB.wins, 1);
  assert.equal(result.summary.teamA.goalsScored, 1);
  assert.equal(result.summary.teamB.goalsScored, 2);
});

test("biggest victories and defeats and highest-scoring records use actual goal difference", () => {
  const result = calculate([
    match({ homeGoals: 4, awayGoals: 0, matchNumber: 1 }),
    match({ season: seasonTwo, home: b2, away: a2, homeGoals: 3, awayGoals: 0, matchNumber: 2 }),
    match({ homeGoals: 4, awayGoals: 4, matchNumber: 3 }),
  ]);
  assert.equal(result.summary.teamA.records.biggestVictory?.goalDifference, 4);
  assert.equal(result.summary.teamA.records.biggestDefeat?.goalDifference, 3);
  assert.equal(result.summary.highestScoringMeeting?.homeScore, 4);
  assert.equal(result.summary.highestScoringMeeting?.awayScore, 4);
});

test("completed official group draws remain draws even if a stale winner reference exists", () => {
  const officialDraw = match({ homeGoals: 1, awayGoals: 1, official: { homeScore: 2, awayScore: 2 }, winner: a1 });
  const result = calculate([officialDraw]);
  assert.equal(result.summary.teamA.draws, 1);
  assert.equal(result.summary.teamA.wins, 0);
});
