import assert from "node:assert/strict";
import test from "node:test";
import { getMissingMatchNumbers, getSeasonMatchSort } from "./seasonMatch.listing.js";

interface Fixture {
  matchNumber: number;
  kickoffAt: string;
  stage: "group" | "semi_final";
}

const fixtures: Fixture[] = [
  { matchNumber: 4, kickoffAt: "2026-12-01T18:00:00.000Z", stage: "group" },
  { matchNumber: 2, kickoffAt: "2026-12-03T18:00:00.000Z", stage: "group" },
  { matchNumber: 1, kickoffAt: "2026-12-02T18:00:00.000Z", stage: "group" },
  { matchNumber: 3, kickoffAt: "2026-12-04T18:00:00.000Z", stage: "semi_final" },
];

test("default fixture listing sorts by ascending match number before applying pagination", () => {
  const sort = getSeasonMatchSort();
  assert.deepEqual(sort, { matchNumber: 1, kickoffAt: 1 });
  const filtered = fixtures.filter(fixture => fixture.stage === "group");
  const ordered = [...filtered].sort((left, right) => left.matchNumber - right.matchNumber);
  assert.deepEqual(ordered.slice(0, 2).map(fixture => fixture.matchNumber), [1, 2]);
  assert.deepEqual(ordered.slice(2, 4).map(fixture => fixture.matchNumber), [4]);
});

test("kickoff date sorting remains available when explicitly requested", () => {
  assert.deepEqual(getSeasonMatchSort("kickoffAt"), { kickoffAt: 1, matchNumber: 1 });
  const ordered = [...fixtures].sort((left, right) =>
    left.kickoffAt.localeCompare(right.kickoffAt) || left.matchNumber - right.matchNumber,
  );
  assert.deepEqual(ordered.map(fixture => fixture.matchNumber), [4, 1, 2, 3]);
});

test("missing match numbers identify internal numbering gaps without renumbering fixtures", () => {
  assert.deepEqual(getMissingMatchNumbers([1, 2, 4, 6, 7]), [3, 5]);
  assert.deepEqual(getMissingMatchNumbers([4, 2, 1, 3]), []);
  assert.deepEqual(getMissingMatchNumbers([]), []);
});
