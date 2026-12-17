import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createMockObjectId } from "./objectId.js";
import { resetMockSeasonRepositoryState } from "./matchEngineTestUtils.js";
import { readDb, commit as commitPrimaryDb, type StoredManager, type StoredTeam } from "./store.js";
import { commitSeasonDb, readSeasonDb } from "./seasonStore.js";
import type { MockManager, MockTeam } from "./seasonSeed.js";
import { seasonPreviewRepository } from "./seasonRepository.js";
import { previewRepository } from "./repository.js";

function addPermanentTeam(teamId: string, name: string): void {
  const primaryDb = readDb();
  const seasonDb = readSeasonDb();
  const timestamp = new Date().toISOString();
  const primaryTeam: StoredTeam = {
    _id: teamId, name, shortName: null, description: null, logo: null, poster: null,
    status: "active", createdAt: timestamp, updatedAt: timestamp,
  };
  const seasonTeam: MockTeam = {
    ...primaryTeam, __v: 0,
  };
  primaryDb.teams.push(primaryTeam);
  seasonDb.teams.push(seasonTeam);
  commitPrimaryDb(primaryDb);
  commitSeasonDb(seasonDb);
}

function addManager(status: "active" | "inactive", defaultTeamRef: string | null): string {
  const primaryDb = readDb();
  const seasonDb = readSeasonDb();
  const managerId = createMockObjectId();
  const timestamp = new Date().toISOString();
  const manager: StoredManager = {
    _id: managerId, name: `Test Personnel ${managerId.slice(-4)}`,
    mobile: `9${managerId.slice(0, 9)}`, email: null, dateOfBirth: null,
    role: "Team Manager", profilePic: null, defaultTeamRef, status,
  };
  const seasonManager: MockManager = {
    ...manager, __v: 0, createdAt: timestamp, updatedAt: timestamp,
  };
  primaryDb.managers.push(manager);
  seasonDb.managers.push(seasonManager);
  commitPrimaryDb(primaryDb);
  commitSeasonDb(seasonDb);
  return managerId;
}

function prepareDraftSeason(teamRegistrations: number) {
  const database = readSeasonDb();
  const season = database.seasons[0];
  if (!season) throw new Error("The preview database must contain a season.");
  season.status = "draft";
  const currentCount = database.seasonTeams.filter((team) => team.seasonRef === season._id).length;
  const settings = season.auctionSettings ?? {
    currency: "INR" as const, budgetPerTeam: 10000, playersCount: 12,
    seasonTeamCount: currentCount + teamRegistrations, teamSquadSize: 12,
    iconPlayerLimit: 2, goalkeeperLimit: 2,
  };
  season.auctionSettings = { ...settings, seasonTeamCount: currentCount + teamRegistrations };
  commitSeasonDb(database);
  return season._id;
}

beforeEach(() => resetMockSeasonRepositoryState());

test("mock registration assigns every active person by default permanent Team and skips inactive or unaligned profiles", async () => {
  const seasonId = prepareDraftSeason(2);
  const firstTeamId = createMockObjectId();
  const secondTeamId = createMockObjectId();
  addPermanentTeam(firstTeamId, "Default Affiliation FC");
  addPermanentTeam(secondTeamId, "No Active Staff FC");

  const activeOne = addManager("active", firstTeamId);
  const activeTwo = addManager("active", firstTeamId);
  const inactive = addManager("inactive", secondTeamId);
  const noDefaultTeam = addManager("active", null);

  await seasonPreviewRepository.registerSeasonTeams(seasonId, [firstTeamId, secondTeamId]);

  const database = readSeasonDb();
  const firstRegistration = database.seasonTeams.find((team) => team.seasonRef === seasonId && team.teamRef === firstTeamId);
  const secondRegistration = database.seasonTeams.find((team) => team.seasonRef === seasonId && team.teamRef === secondTeamId);
  assert.ok(firstRegistration);
  assert.ok(secondRegistration);
  assert.deepEqual(new Set(firstRegistration.managerRefs), new Set([activeOne, activeTwo]));
  assert.deepEqual(secondRegistration.managerRefs, []);
  assert.equal(firstRegistration.managerRefs.includes(inactive), false);
  assert.equal(firstRegistration.managerRefs.includes(noDefaultTeam), false);
});

test("mock manual assignment updates the default Team, removal preserves it, and explicit transfer updates both teams", async () => {
  const seasonId = prepareDraftSeason(2);
  const sourceTeamId = createMockObjectId();
  const destinationTeamId = createMockObjectId();
  addPermanentTeam(sourceTeamId, "Source Affiliation FC");
  addPermanentTeam(destinationTeamId, "Destination Affiliation FC");
  const sourceOnlyManager = addManager("active", null);
  const transferredManager = addManager("active", null);

  await seasonPreviewRepository.registerSeasonTeams(seasonId, [sourceTeamId, destinationTeamId]);
  let database = readSeasonDb();
  const source = database.seasonTeams.find((team) => team.seasonRef === seasonId && team.teamRef === sourceTeamId);
  const destination = database.seasonTeams.find((team) => team.seasonRef === seasonId && team.teamRef === destinationTeamId);
  assert.ok(source);
  assert.ok(destination);

  await seasonPreviewRepository.updateSeasonTeam(source._id, { managerIds: [sourceOnlyManager] });
  assert.equal(readDb().managers.find((manager) => manager._id === sourceOnlyManager)?.defaultTeamRef, sourceTeamId);
  await seasonPreviewRepository.updateSeasonTeam(source._id, { managerIds: [] });
  assert.equal(readDb().managers.find((manager) => manager._id === sourceOnlyManager)?.defaultTeamRef, sourceTeamId);

  await seasonPreviewRepository.updateSeasonTeam(source._id, { managerIds: [transferredManager] });
  await seasonPreviewRepository.transferSeasonTeamManager(seasonId, destination._id, {
    managerId: transferredManager,
    sourceSeasonTeamId: source._id,
  });

  database = readSeasonDb();
  const updatedSource = database.seasonTeams.find((team) => team._id === source._id);
  const updatedDestination = database.seasonTeams.find((team) => team._id === destination._id);
  assert.ok(updatedSource);
  assert.ok(updatedDestination);
  assert.equal(updatedSource.managerRefs.includes(transferredManager), false);
  assert.equal(updatedDestination.managerRefs.includes(transferredManager), true);
  assert.equal(readDb().managers.find((manager) => manager._id === transferredManager)?.defaultTeamRef, destinationTeamId);
});


test("mock Management Personnel listing searches names and mobile numbers and filters by team, position and status", async () => {
  const teamId = createMockObjectId();
  const otherTeamId = createMockObjectId();
  addPermanentTeam(teamId, "Search Team FC");
  addPermanentTeam(otherTeamId, "Other Search FC");

  const targetId = addManager("active", teamId);
  const otherId = addManager("active", otherTeamId);
  const inactiveId = addManager("inactive", teamId);
  const database = readDb();
  const target = database.managers.find((manager) => manager._id === targetId);
  const other = database.managers.find((manager) => manager._id === otherId);
  const inactive = database.managers.find((manager) => manager._id === inactiveId);
  assert.ok(target && other && inactive);

  target.name = "Aisha Rahman";
  target.mobile = "9876543210";
  target.role = "Head Coach";
  other.name = "Bilal Kareem";
  other.mobile = "9123456780";
  other.role = "Team Manager";
  inactive.name = "Aisha Inactive";
  inactive.mobile = "9000012345";
  inactive.role = "Head Coach";
  commitPrimaryDb(database);

  const byName = await previewRepository.getManagers({ search: "Aisha Rahman" });
  assert.ok(byName.data.some((manager) => manager._id === targetId));

  const byMobile = await previewRepository.getManagers({ search: "765432" });
  assert.ok(byMobile.data.some((manager) => manager._id === targetId));

  const byTeam = await previewRepository.getManagers({ defaultTeamRef: teamId });
  assert.ok(byTeam.data.some((manager) => manager._id === targetId));
  assert.equal(byTeam.data.some((manager) => manager._id === otherId), false);

  const byPosition = await previewRepository.getManagers({ role: "Head Coach" });
  assert.ok(byPosition.data.some((manager) => manager._id === targetId));

  const byStatus = await previewRepository.getManagers({ status: "inactive" });
  assert.ok(byStatus.data.some((manager) => manager._id === inactiveId));
  assert.equal(byStatus.data.some((manager) => manager._id === targetId), false);

  const withoutDefaultTeam = await previewRepository.getManagers({ defaultTeamRef: "none" });
  assert.ok(withoutDefaultTeam.data.every((manager) => manager.defaultTeamRef === null));
});
