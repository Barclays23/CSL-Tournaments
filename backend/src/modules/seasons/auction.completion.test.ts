
import test from "node:test";
import assert from "node:assert/strict";
import { getAuctionCompletionBlockers, getAuctionNominationQuotaBlockers, getAuctionStartBlockers, getAuctionTeamQuotaBlockers, getSeasonOutfieldQuotaBlockers, getTeamOutfieldQuotaBlockers, type AuctionCompletionLot } from "./auction.completion.js";

const settings = { currency: "INR" as const, budgetPerTeam: 1000, playersCount: 12, seasonTeamCount: 4, teamSquadSize: 3, iconPlayerLimit: 1, goalkeeperLimit: 1 };
const teams = [
  { _id: "team-a", status: "registered", displayName: "Team A" },
  { _id: "team-b", status: "registered", displayName: "Team B" },
  { _id: "team-c", status: "registered", displayName: "Team C" },
  { _id: "team-d", status: "registered", displayName: "Team D" },
];
const lot = (team: string, overrides: Partial<AuctionCompletionLot> = {}): AuctionCompletionLot => ({
  auctionStatus: "sold", seasonTeamRef: team, purchasePrice: 100, isIconPlayer: false,
  isGoalkeeper: false, jerseyNo: null, soldAt: new Date("2026-01-01T00:00:00.000Z"), ...overrides,
});
const validLots = () => teams.flatMap((team) => [
  lot(String(team._id)),
  lot(String(team._id), { isIconPlayer: true }),
  lot(String(team._id), { isGoalkeeper: true }),
]);

test("auction start requires exact configured player and team counts", () => {
  assert.deepEqual(getAuctionStartBlockers(settings, teams, 12), []);
  assert.ok(getAuctionStartBlockers(settings, teams, 11).some((message) => message.includes("non-withdrawn")));
  assert.ok(getAuctionStartBlockers(settings, teams.slice(0, 3), 12).some((message) => message.includes("teams")));
  assert.ok(getAuctionStartBlockers({ ...settings, playersCount: 11 }, teams, 11).some((message) => message.includes("playersCount")));
});

test("auction completion accepts exactly full valid team squads", () => {
  assert.deepEqual(getAuctionCompletionBlockers(settings, teams, validLots()), []);
});

test("auction completion requires every configured Icon Player and Goalkeeper slot on every team", () => {
  const lots = validLots();
  lots[1] = { ...lots[1], isIconPlayer: false };
  lots[11] = { ...lots[11], isGoalkeeper: false };

  const blockers = getAuctionCompletionBlockers(settings, teams, lots);
  assert.ok(blockers.some((message) => message.includes("Team A") && message.includes("Icon Player slots") && message.includes("expected 1, assigned 0")));
  assert.ok(blockers.some((message) => message.includes("Team D") && message.includes("Goalkeeper slots") && message.includes("expected 1, assigned 0")));
});

test("auction completion treats each team's budget as a ceiling, not a required spend", () => {
  const lots = validLots().map((item) => ({ ...item, purchasePrice: 1 }));
  assert.deepEqual(getAuctionCompletionBlockers(settings, teams, lots), []);
});

test("auction re-completion accepts completed and eliminated teams with unchanged sold rosters", () => {
  const progressedTeams = teams.map((team, index) => ({
    ...team,
    status: (["completed", "eliminated", "active", "completed"] as const)[index],
  }));
  assert.deepEqual(getAuctionCompletionBlockers(settings, progressedTeams, validLots()), []);
});

test("auction completion continues to exclude withdrawn teams from the participating team count", () => {
  const withdrawnTeams = teams.map((team, index) => ({
    ...team,
    status: index === 3 ? "withdrawn" : team.status,
  }));
  const blockers = getAuctionCompletionBlockers(settings, withdrawnTeams, validLots());
  assert.ok(blockers.some((message) => message.includes("season team count")));
  assert.ok(blockers.some((message) => message.includes("invalid team assignment")));
});

test("auction completion still rejects sold lots without a SeasonTeam in this season", () => {
  const progressedTeams = teams.map((team) => ({ ...team, status: "completed" }));
  const lots = validLots();
  lots[0] = lot("team-from-another-season");
  const blockers = getAuctionCompletionBlockers(settings, progressedTeams, lots);
  assert.ok(blockers.some((message) => message.includes("invalid team assignment")));
});

test("auction completion blocks pending and unsold current lots", () => {
  const lots = validLots();
  lots[0] = lot("team-a", { auctionStatus: "pending", seasonTeamRef: null, purchasePrice: null });
  lots[1] = lot("team-a", { auctionStatus: "unsold", seasonTeamRef: null, purchasePrice: null });
  const blockers = getAuctionCompletionBlockers(settings, teams, lots);
  assert.ok(blockers.some((message) => message.includes("pending")));
  assert.ok(blockers.some((message) => message.includes("unsold")));
  assert.ok(blockers.some((message) => message.includes("exactly")));
});

test("withdrawn lots are excluded from current count and roster but must retain sale history", () => {
  const lots = validLots();
  lots.push(lot("team-a", { auctionStatus: "withdrawn" }));
  assert.deepEqual(getAuctionCompletionBlockers(settings, teams, lots), []);
  lots[lots.length - 1] = lot("", { auctionStatus: "withdrawn", seasonTeamRef: null, purchasePrice: null, soldAt: null });
  assert.ok(getAuctionCompletionBlockers(settings, teams, lots).some((message) => message.includes("Withdrawn sold players")));
});

test("completion requires exact squad size for every team and enforces limits", () => {
  const lots = validLots().filter((_, index) => index !== 3);
  lots.push(lot("team-a", { isIconPlayer: true, isGoalkeeper: true, purchasePrice: 700 }));
  lots.push(lot("team-a", { isIconPlayer: true, isGoalkeeper: true, purchasePrice: 700 }));
  const blockers = getAuctionCompletionBlockers(settings, teams, lots);
  assert.ok(blockers.some((message) => message.includes("exactly 3 Sold players")));
  assert.ok(blockers.some((message) => message.includes("Icon Player limit")));
  assert.ok(blockers.some((message) => message.includes("Goalkeeper limit")));
  assert.ok(blockers.some((message) => message.includes("auction budget")));
});

test("completion rejects duplicate jersey numbers and invalid configuration", () => {
  const lots = validLots();
  lots[0] = lot("team-a", { jerseyNo: 10 });
  lots[1] = lot("team-a", { jerseyNo: 10 });
  const blockers = getAuctionCompletionBlockers({ ...settings, playersCount: 10 }, teams, lots);
  assert.ok(blockers.some((message) => message.includes("duplicate jersey")));
  assert.ok(blockers.some((message) => message.includes("playersCount")));
});

test("auction completion requires every eligible team to be assigned to a valid season group", () => {
  const groupReadiness = { groupStageEnabled: true, groupIds: ["group-a", "group-b"] };
  const assignedTeams: Array<typeof teams[number] & { groupRef: string | null }> = teams.map((team, index) => ({ ...team, groupRef: index < 2 ? "group-a" : "group-b" }));
  assert.deepEqual(getAuctionCompletionBlockers(settings, assignedTeams, validLots(), groupReadiness), []);

  const unassignedTeams = assignedTeams.map((team) => ({ ...team }));
  unassignedTeams[2].groupRef = null;
  const unassignedBlockers = getAuctionCompletionBlockers(settings, unassignedTeams, validLots(), groupReadiness);
  assert.ok(unassignedBlockers.some((message) => message.includes("Team C") && message.includes("Season Group")));

  const invalidGroupTeams = assignedTeams.map((team) => ({ ...team }));
  invalidGroupTeams[1].groupRef = "group-from-another-season";
  assert.ok(getAuctionCompletionBlockers(settings, invalidGroupTeams, validLots(), groupReadiness)
    .some((message) => message.includes("Team B") && message.includes("Season Group")));
});

test("auction completion blocks unfilled configured team registration slots", () => {
  const partialTeams = teams.slice(0, 3).map((team) => ({ ...team, groupRef: "group-a" }));
  const blockers = getAuctionCompletionBlockers(
    settings,
    partialTeams,
    validLots(),
    { groupStageEnabled: true, groupIds: ["group-a"] },
  );
  assert.ok(blockers.some((message) => message.includes("Registered eligible teams must exactly match the configured season team count")));
});

test("auction completion skips group assignment validation when the group stage is disabled", () => {
  const noGroups = teams.map((team) => ({ ...team, groupRef: null }));
  assert.deepEqual(getAuctionCompletionBlockers(settings, noGroups, validLots(), { groupStageEnabled: false, groupIds: [] }), []);
});

test("season-wide nomination quotas are based on configured teams and per-team designation limits", () => {

  assert.deepEqual(getAuctionNominationQuotaBlockers(settings, { iconPlayers: 3, goalkeepers: 3 }, { isIconPlayer: true, isGoalkeeper: true }), []);
  const blockers = getAuctionNominationQuotaBlockers(settings, { iconPlayers: 4, goalkeepers: 4 }, { isIconPlayer: true, isGoalkeeper: true });
  assert.equal(blockers.length, 2);
  assert.ok(blockers[0].includes("maximum of 4 Icon Player"));
  assert.ok(blockers[1].includes("maximum of 4 Goalkeeper"));
});

test("season-wide nomination quota permits ordinary players after designation quotas are full", () => {

  assert.deepEqual(getAuctionNominationQuotaBlockers(settings, { iconPlayers: 4, goalkeepers: 4 }, { isIconPlayer: false, isGoalkeeper: false }), []);
});

test("team assignment quota reports the selected team's own goalkeeper limit", () => {
  const blockers = getAuctionTeamQuotaBlockers(
    settings,
    { iconPlayers: 0, goalkeepers: 1 },
    { isIconPlayer: false, isGoalkeeper: true },
    "Team A",
  );

  assert.deepEqual(blockers, [
    "Team A already has 1 Goalkeeper. Each team can have a maximum of 1 Goalkeeper.",
  ]);
});

test("team assignment quota reports icon and goalkeeper limits independently", () => {
  const blockers = getAuctionTeamQuotaBlockers(
    settings,
    { iconPlayers: 1, goalkeepers: 1 },
    { isIconPlayer: true, isGoalkeeper: true },
    "Team B",
  );

  assert.equal(blockers.length, 2);
  assert.ok(blockers[0].includes("Team B"));
  assert.ok(blockers[0].includes("maximum of 1 Icon Player"));
  assert.ok(blockers[1].includes("Team B"));
  assert.ok(blockers[1].includes("maximum of 1 Goalkeeper"));
});

test("season outfield cap blocks the first player above total players minus season goalkeeper slots", () => {
  const seasonSettings = { ...settings, playersCount: 54, seasonTeamCount: 6, teamSquadSize: 9, goalkeeperLimit: 1 };
  assert.deepEqual(getSeasonOutfieldQuotaBlockers(seasonSettings, 47, true), []);
  assert.deepEqual(getSeasonOutfieldQuotaBlockers(seasonSettings, 48, true), [
    "The season outfield player limit is full. A maximum of 48 outfield players are allowed (54 total players - 6 Goalkeepers).",
  ]);
  assert.deepEqual(getSeasonOutfieldQuotaBlockers(seasonSettings, 48, false), []);
});

test("team outfield cap blocks a player above squad size minus goalkeeper limit", () => {
  const teamSettings = { ...settings, teamSquadSize: 9, goalkeeperLimit: 1 };
  assert.deepEqual(getTeamOutfieldQuotaBlockers(teamSettings, 7, true, "Team A"), []);
  assert.deepEqual(getTeamOutfieldQuotaBlockers(teamSettings, 8, true, "Team A"), [
    "Outfield player limit reached for Team A. A maximum of 8 outfield players are allowed per team (9 squad spots - 1 goalkeeper).",
  ]);
  assert.deepEqual(getTeamOutfieldQuotaBlockers(teamSettings, 8, false, "Team A"), []);
});

test("team assignment quota allows a player when the selected team has capacity", () => {
  assert.deepEqual(
    getAuctionTeamQuotaBlockers(
      settings,
      { iconPlayers: 0, goalkeepers: 0 },
      { isIconPlayer: true, isGoalkeeper: true },
      "Team C",
    ),
    [],
  );
});
