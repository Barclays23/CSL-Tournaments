import assert from "node:assert/strict";
import { test } from "node:test";
import { Types } from "mongoose";
import { SeasonAwardService } from "./seasonAward.service.js";
import { SEASON_AWARD_CATEGORIES, type SeasonAwardEntity } from "./seasonAward.types.js";
import type { SeasonAwardRepository } from "./seasonAward.repository.js";
import type { SeasonTeamEntity, SeasonTeamStatus } from "../seasonTeams/seasonTeam.types.js";

const seasonId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const teamA = "bbbbbbbbbbbbbbbbbbbbbbbb";
const teamB = "cccccccccccccccccccccccc";
const teamC = "dddddddddddddddddddddddd";
const awardId = "eeeeeeeeeeeeeeeeeeeeeeee";
const timestamp = new Date("2026-11-27T12:00:00.000Z");

function seasonTeam(id: string, status: SeasonTeamStatus = "registered"): SeasonTeamEntity {
  return {
    _id: new Types.ObjectId(id),
    seasonRef: new Types.ObjectId(seasonId),
    teamRef: new Types.ObjectId("ffffffffffffffffffffffff"),
    displayName: `Team ${id.slice(-1)}`,
    logoSnapshot: null,
    groupRef: null,
    managerRefs: [],
    status,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function awardEntity(recipientIds: string[]): SeasonAwardEntity {
  return {
    _id: new Types.ObjectId(awardId),
    seasonRef: new Types.ObjectId(seasonId),
    awardType: "best_discipline_team",
    title: "Best Discipline Team",
    description: "Awarded to the team with the lowest Season Discipline Score across the entire tournament season.",
    recipients: recipientIds.map((id) => ({
      recipientType: "season_team" as const,
      seasonTeamRef: new Types.ObjectId(id),
      playerRef: null,
      displayNameSnapshot: `Team ${id.slice(-1)}`,
      profileImageSnapshot: null,
      teamNameSnapshot: `Team ${id.slice(-1)}`,
      teamLogoSnapshot: null,
    })),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function repository(options: {
  status?: string;
  teams?: SeasonTeamEntity[];
  leaderIds?: string[];
  savedAward?: SeasonAwardEntity;
} = {}): SeasonAwardRepository {
  const teams = new Map(
    (options.teams ?? [seasonTeam(teamA, "eliminated"), seasonTeam(teamB)]).map((team) => [String(team._id), team]),
  );
  const snapshotTeamIds = [...teams.keys()];
  const defaults = {
    findSeasonStatus: async () => options.status ?? "active",
    getAwardReadinessSnapshot: async () => ({
      matches: [{
        matchNumber: 1,
        stage: "group",
        status: "completed",
        homeSeasonTeamRef: teamA,
        awaySeasonTeamRef: teamB,
        winnerSeasonTeamRef: null,
      }],
      seasonTeamIds: snapshotTeamIds,
      pendingAuctionLots: 0,
    }),
    findSeasonTeam: async (_id: string, teamId: string) => teams.get(teamId) ?? null,
    findSeasonDisciplineLeaderIds: async () => options.leaderIds ?? [teamA, teamB],
    findAwardTypeInSeason: async () => null,
    createWhileActive: async (_id: string, fields: Omit<SeasonAwardEntity, "_id" | "createdAt" | "updatedAt">) => ({
      ...fields,
      _id: new Types.ObjectId(awardId),
      createdAt: timestamp,
      updatedAt: timestamp,
    }),
    findBySeason: async () => options.savedAward ? [options.savedAward] : [],
    findByIdInSeason: async () => options.savedAward ?? null,
  };
  return defaults as unknown as SeasonAwardRepository;
}

async function expectCode(action: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(action, (error: unknown) =>
    error instanceof Error && "errorCode" in error && error.errorCode === code,
  );
}

test("Best Discipline Team is optional and accepts all tied lowest-scoring teams", async () => {
  const category = SEASON_AWARD_CATEGORIES.find((item) => item.awardType === "best_discipline_team");
  assert.equal(category?.mandatory, false);
  assert.equal(category?.allowMultiple, true);

  const service = new SeasonAwardService(repository());
  const result = await service.create(seasonId, {
    awardType: "best_discipline_team",
    recipients: [{ seasonTeamId: teamA }, { seasonTeamId: teamB }],
  });

  assert.equal(result.awardType, "best_discipline_team");
  assert.equal(result.recipients.length, 2);
  assert.deepEqual(result.recipients.map((item) => item.seasonTeamRef).sort(), [teamA, teamB].sort());
  assert.equal(result.description, "Awarded to the team with the lowest Season Discipline Score across the entire tournament season.");
});

test("Best Discipline Team rejects a participating team that is not an overall leader", async () => {
  const service = new SeasonAwardService(repository({ leaderIds: [teamB] }));
  await expectCode(service.create(seasonId, {
    awardType: "best_discipline_team",
    recipients: [{ seasonTeamId: teamA }],
  }), "INVALID_DISCIPLINE_AWARD_WINNERS");
});

test("Best Discipline Team never accepts player recipients", async () => {
  const service = new SeasonAwardService(repository());
  await expectCode(service.create(seasonId, {
    awardType: "best_discipline_team",
    recipients: [{ seasonTeamId: teamA, playerId: teamC }],
  }), "INVALID_TEAM_AWARD");
});

test("Best Discipline Team includes eliminated teams among eligible joint winners", async () => {
  const eliminated = seasonTeam(teamA, "eliminated");
  const service = new SeasonAwardService(repository({ teams: [eliminated, seasonTeam(teamB)], leaderIds: [teamA, teamB] }));
  const result = await service.create(seasonId, {
    awardType: "best_discipline_team",
    recipients: [{ seasonTeamId: teamA }, { seasonTeamId: teamB }],
  });
  assert.ok(result.recipients.some((recipient) => recipient.seasonTeamRef === teamA));
});

test("saved Best Discipline Team is marked outdated when persisted card leaders change", async () => {
  const saved = awardEntity([teamA]);
  const service = new SeasonAwardService(repository({ savedAward: saved, leaderIds: [teamB] }));
  const [listed] = await service.list(seasonId);
  assert.equal(listed?.isOutdated, true);
});

test("outdated Best Discipline Team cannot be updated without selecting current leaders", async () => {
  const saved = awardEntity([teamA]);
  const service = new SeasonAwardService(repository({ savedAward: saved, leaderIds: [teamB] }));
  await expectCode(service.update(seasonId, awardId, {}), "DISCIPLINE_AWARD_OUTDATED");
});

test("completed and archived seasons retain the existing read-only award restriction", async () => {
  for (const status of ["completed", "archived"]) {
    const service = new SeasonAwardService(repository({ status }));
    await expectCode(service.create(seasonId, {
      awardType: "best_discipline_team",
      recipients: [{ seasonTeamId: teamA }, { seasonTeamId: teamB }],
    }), "SEASON_AWARDS_LOCKED");
  }
});
