import test from "node:test";
import assert from "node:assert/strict";
import { ELIGIBLE_SEASON_TEAM_STATUSES, isAllowedSeasonTransition, isEligibleSeasonTeamStatus, isKickoffWithinSeasonDateWindow, isSeasonReadOnly, isSeasonIdentityEditable, isWinnerOfMatch, normalizeSeasonName, normalizeSeasonTieBreakers } from "./season.rules.js";
import { seasonCreateSchema, seasonUpdateSchema } from "./season.schema.js";
import { normalizeGroupName } from "../groups/group.repository.js";
import { getKnockoutFormatIssues } from "./season.knockoutRules.js";

test("season names normalize spaces and case for global uniqueness", () => {
  assert.equal(normalizeSeasonName("  CSL   Season  10 "), "csl season 10");
});

test("season lifecycle accepts only the specified forward transitions", () => {
  assert.equal(isAllowedSeasonTransition("draft", "upcoming"), true);
  assert.equal(isAllowedSeasonTransition("upcoming", "draft"), true);
  assert.equal(isAllowedSeasonTransition("upcoming", "active"), true);
  assert.equal(isAllowedSeasonTransition("active", "completed"), true);
  assert.equal(isAllowedSeasonTransition("completed", "archived"), true);
  assert.equal(isAllowedSeasonTransition("active", "draft"), true);
  assert.equal(isAllowedSeasonTransition("active", "upcoming"), true);
  assert.equal(isAllowedSeasonTransition("completed", "active"), false);
  assert.equal(isAllowedSeasonTransition("archived", "draft"), false);
});

test("fixture scheduling uses inclusive season calendar dates and accepts past in-season kickoffs", () => {
  const window = {
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: new Date("2026-12-15T00:00:00.000Z"),
    timeZone: "Asia/Kolkata",
  };
  assert.equal(isKickoffWithinSeasonDateWindow(new Date("2026-11-30T18:30:00.000Z"), window), true);
  assert.equal(isKickoffWithinSeasonDateWindow(new Date("2026-12-15T18:29:59.999Z"), window), true);
  assert.equal(isKickoffWithinSeasonDateWindow(new Date("2026-12-15T18:30:00.000Z"), window), false);
  assert.equal(isKickoffWithinSeasonDateWindow(new Date("2026-11-30T18:29:59.999Z"), window), false);
  assert.equal(isKickoffWithinSeasonDateWindow(new Date("2026-12-02T12:00:00.000Z"), window), true);
});


test("normal Season updates cannot mutate lifecycle status", () => {
  assert.equal(seasonUpdateSchema.safeParse({ status: "active" }).success, false);
  assert.equal(seasonUpdateSchema.safeParse({ name: "Renamed Season" }).success, true);
});

test("Season creation validates configuration and rejects embedded team registration data", () => {
  const valid = {
    seasonNumber: 1,
    name: "CSL Season 1",
    year: 2026,
    startDate: "2026-11-10",
    endDate: "2026-11-20",
    auctionSettings: {
      currency: "INR",
      budgetPerTeam: 10000,
      playersCount: 50,
      seasonTeamCount: 6,
      teamSquadSize: 9,
      iconPlayerLimit: 1,
      goalkeeperLimit: 1,
    },
  };
  assert.equal(seasonCreateSchema.safeParse(valid).success, true);
  assert.equal(seasonCreateSchema.safeParse({ ...valid, seasonNumber: 1000 }).success, true);
  assert.equal(seasonCreateSchema.safeParse({ ...valid, teamIds: ["507f1f77bcf86cd799439011"] }).success, false);
  assert.equal(seasonCreateSchema.safeParse({ ...valid, initialTeamIds: ["507f1f77bcf86cd799439011"] }).success, false);
  assert.equal(seasonCreateSchema.safeParse({ ...valid, initialParticipatingTeams: ["507f1f77bcf86cd799439011"] }).success, false);
  assert.equal(seasonCreateSchema.safeParse({ ...valid, startDate: "2026-11-21", endDate: "2026-11-20" }).success, false);
});


test("only registered and active SeasonTeams qualify for lifecycle readiness", () => {
  assert.deepEqual(ELIGIBLE_SEASON_TEAM_STATUSES, ["registered", "active"]);
  assert.equal(isEligibleSeasonTeamStatus("registered"), true);
  assert.equal(isEligibleSeasonTeamStatus("active"), true);
  assert.equal(isEligibleSeasonTeamStatus("withdrawn"), false);
  assert.equal(isEligibleSeasonTeamStatus("eliminated"), false);
  assert.equal(isEligibleSeasonTeamStatus("completed"), false);
});

test("completed and archived seasons are read-only", () => {
  assert.equal(isSeasonReadOnly("completed"), true);
  assert.equal(isSeasonReadOnly("archived"), true);
  assert.equal(isSeasonReadOnly("draft"), false);
  assert.equal(isSeasonReadOnly("upcoming"), false);
  assert.equal(isSeasonReadOnly("active"), false);
});


test("knockout winner must be one of the fixture participants", () => {
  assert.equal(isWinnerOfMatch("home", "away", "home"), true);
  assert.equal(isWinnerOfMatch("home", "away", "away"), true);
  assert.equal(isWinnerOfMatch("home", "away", null), false);
  assert.equal(isWinnerOfMatch("home", "away", "other"), false);
});

test("group names normalize repeated whitespace and case for season-scoped uniqueness", () => {
  assert.equal(normalizeGroupName("  Group   A  "), "group a");
  assert.equal(normalizeGroupName("GROUP A"), "group a");
  assert.equal(normalizeGroupName("Group\tA"), "group a");
});

test("season identity is editable only for an empty Draft season", () => {
  assert.equal(isSeasonIdentityEditable("draft", false), true);
  assert.equal(isSeasonIdentityEditable("draft", true), false);
  assert.equal(isSeasonIdentityEditable("upcoming", false), false);
  assert.equal(isSeasonIdentityEditable("active", false), false);
  assert.equal(isSeasonIdentityEditable("completed", false), false);
  assert.equal(isSeasonIdentityEditable("archived", false), false);
});

test("Season create and update contracts reject the retired Group Stage draw toggle", () => {
  const valid = {
    seasonNumber: 1,
    name: "CSL Season 1",
    year: 2026,
    auctionSettings: {
      currency: "INR" as const,
      budgetPerTeam: 10000,
      playersCount: 50,
      seasonTeamCount: 6,
      teamSquadSize: 9,
      iconPlayerLimit: 1,
      goalkeeperLimit: 1,
    },
    matchRules: {
      defaultMatchDurationMinutes: 30,
      extraTime: { isAllowedByDefault: false, defaultDurationMinutes: 10 },
      penaltyShootout: { isAllowedByDefault: true },
      shootoutCountsForMatchScore: false as const,
      shootoutCountsForPlayerGoals: false as const,
    },
  };
  assert.equal(seasonCreateSchema.safeParse(valid).success, true);
  assert.equal(seasonCreateSchema.safeParse({
    ...valid,
    matchRules: { ...valid.matchRules, groupStageDrawAllowed: false },
  }).success, false);
  assert.equal(seasonUpdateSchema.safeParse({
    matchRules: { groupStageDrawAllowed: false },
  }).success, false);
  assert.equal(seasonUpdateSchema.safeParse({
    matchRules: { defaultMatchDurationMinutes: 32 },
  }).success, true);
});

test("season creation accepts each supported knockout format and rejects invalid formats", () => {
  const formats = [["semi_final", "final"], ["quarter_final", "semi_final", "final"], ["round_of_16", "quarter_final", "semi_final", "final"], ["final"]];
  for (const knockoutStages of formats) {
    const parsed = seasonCreateSchema.safeParse({
      seasonNumber: 1, name: "CSL Format", year: 2026, knockoutStages, thirdPlaceMatchEnabled: false,
      auctionSettings: { currency: "INR", budgetPerTeam: 10000, playersCount: 50, seasonTeamCount: 6, teamSquadSize: 9, iconPlayerLimit: 1, goalkeeperLimit: 1 },
    });
    assert.equal(parsed.success, true);
  }
  assert.equal(seasonCreateSchema.safeParse({
    seasonNumber: 1, name: "Invalid", year: 2026, knockoutStages: ["final"], thirdPlaceMatchEnabled: true,
    auctionSettings: { currency: "INR", budgetPerTeam: 10000, playersCount: 50, seasonTeamCount: 6, teamSquadSize: 9, iconPlayerLimit: 1, goalkeeperLimit: 1 },
  }).success, false);
  assert.deepEqual(getKnockoutFormatIssues(["semi_final", "quarter_final"], false), []);
});

test("season tiebreaker normalization keeps Team name checked and last", () => {
  assert.deepEqual(
    normalizeSeasonTieBreakers(["teamNameAsc", "goalDifference", "points"]),
    ["goalDifference", "points", "teamNameAsc"],
  );
  assert.deepEqual(
    normalizeSeasonTieBreakers(["points", "fairPlayScore", "teamNameAsc"], false),
    ["points", "teamNameAsc"],
  );
  assert.deepEqual(
    normalizeSeasonTieBreakers(["points", "teamNameAsc"]),
    ["points", "teamNameAsc"],
  );
});
