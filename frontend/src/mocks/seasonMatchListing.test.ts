import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { seasonPreviewRepository } from "./seasonRepository.js";
import { readSeasonDb, commitSeasonDb } from "./seasonStore.js";
import { resetMockSeasonRepositoryState, seedMockSeasonMatch } from "./matchEngineTestUtils.js";

const groupRef = "ffffffffffffffffffffffff";

beforeEach(() => {
  resetMockSeasonRepositoryState();
});

test("mock match listing uses match number ascending before pagination", async () => {
  const first = seedMockSeasonMatch({
    status: "scheduled", stage: "group", groupRef, matchNumber: 7,
    kickoffAt: "2026-12-01T18:00:00.000Z", actualStartedAt: null, phase: null,
  });
  seedMockSeasonMatch({
    seasonRef: first.seasonId, status: "scheduled", stage: "group", groupRef, matchNumber: 2,
    kickoffAt: "2026-12-03T18:00:00.000Z", actualStartedAt: null, phase: null,
  });
  seedMockSeasonMatch({
    seasonRef: first.seasonId, status: "scheduled", stage: "group", groupRef, matchNumber: 4,
    kickoffAt: "2026-12-02T18:00:00.000Z", actualStartedAt: null, phase: null,
  });

  const pageOne = await seasonPreviewRepository.getSeasonMatches(first.seasonId, {
    stage: "group", groupRef, status: "scheduled", sortBy: "matchNumber", page: 1, limit: 2,
  });
  const pageTwo = await seasonPreviewRepository.getSeasonMatches(first.seasonId, {
    stage: "group", groupRef, status: "scheduled", sortBy: "matchNumber", page: 2, limit: 2,
  });

  assert.deepEqual(pageOne.data.map(match => match.matchNumber), [2, 4]);
  assert.deepEqual(pageTwo.data.map(match => match.matchNumber), [7]);
  assert.equal(pageOne.pagination?.total, 3);
});

test("mock match listing preserves explicit kickoff date and time sorting", async () => {
  const first = seedMockSeasonMatch({
    status: "scheduled", stage: "group", groupRef, matchNumber: 7,
    kickoffAt: "2026-12-01T18:00:00.000Z", actualStartedAt: null, phase: null,
  });
  seedMockSeasonMatch({
    seasonRef: first.seasonId, status: "scheduled", stage: "group", groupRef, matchNumber: 2,
    kickoffAt: "2026-12-03T18:00:00.000Z", actualStartedAt: null, phase: null,
  });
  seedMockSeasonMatch({
    seasonRef: first.seasonId, status: "scheduled", stage: "group", groupRef, matchNumber: 4,
    kickoffAt: "2026-12-02T18:00:00.000Z", actualStartedAt: null, phase: null,
  });

  const response = await seasonPreviewRepository.getSeasonMatches(first.seasonId, {
    stage: "group", groupRef, status: "scheduled", sortBy: "kickoffAt", page: 1, limit: 3,
  });

  assert.deepEqual(response.data.map(match => match.matchNumber), [7, 4, 2]);
});

test("mock default listing reports missing match numbers without changing fixture assignments", async () => {
  const database = readSeasonDb();
  const original = database.matches[0];
  assert.ok(original, "seed data should include at least one fixture");
  database.matches = [
    { ...original, _id: "fa00000000000000000000001", matchNumber: 1 },
    { ...original, _id: "fa00000000000000000000002", matchNumber: 3 },
  ];
  commitSeasonDb(database);

  const response = await seasonPreviewRepository.getSeasonMatches(original.seasonRef, { page: 1, limit: 8 });
  assert.deepEqual(response.data.map(match => match.matchNumber), [1, 3]);
  assert.deepEqual(response.pagination?.missingMatchNumbers, [2]);

  const stored = readSeasonDb().matches.map(match => match.matchNumber).sort((a, b) => a - b);
  assert.deepEqual(stored, [1, 3]);
});
