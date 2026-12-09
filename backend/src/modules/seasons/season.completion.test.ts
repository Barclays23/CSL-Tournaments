import test from "node:test";
import assert from "node:assert/strict";
import { getSeasonCompletionBlockers, getSeasonTeamCompletionIds, type SeasonCompletionSnapshot } from "./season.completion.js";

const home = "507f1f77bcf86cd799439011";
const away = "507f1f77bcf86cd799439012";
const base = (): SeasonCompletionSnapshot => ({
  matches: [{ matchNumber: 1, stage: "group", status: "completed", homeSeasonTeamRef: home, awaySeasonTeamRef: away, winnerSeasonTeamRef: null }],
  seasonTeams: [{ _id: home, status: "active" }, { _id: away, status: "registered" }],
  awards: [
    { awardType: "champions", recipients: [{ recipientType: "season_team", seasonTeamRef: home, playerRef: null }] },
    { awardType: "runner_up", recipients: [{ recipientType: "season_team", seasonTeamRef: away, playerRef: null }] },
  ],
  pendingAuctionLots: 0,
});

test("only Active SeasonTeams are marked Completed; eliminated and withdrawn teams remain unchanged", () => {
  const snapshot = base();
  snapshot.seasonTeams.push(
    { _id: "507f1f77bcf86cd799439013", status: "eliminated" },
    { _id: "507f1f77bcf86cd799439014", status: "withdrawn" },
    { _id: "507f1f77bcf86cd799439015", status: "registered" },
  );
  assert.deepEqual(getSeasonTeamCompletionIds(snapshot), [home]);
});

test("league season can complete without a Final fixture", () => {
  assert.deepEqual(getSeasonCompletionBlockers(base()), []);
});

test("scheduled, postponed, live and abandoned matches block completion", () => {
  const snapshot = base();
  snapshot.matches.push(
    { matchNumber: 2, stage: "group", status: "scheduled", homeSeasonTeamRef: home, awaySeasonTeamRef: away, winnerSeasonTeamRef: null },
    { matchNumber: 3, stage: "group", status: "postponed", homeSeasonTeamRef: home, awaySeasonTeamRef: away, winnerSeasonTeamRef: null },
    { matchNumber: 4, stage: "group", status: "live", homeSeasonTeamRef: home, awaySeasonTeamRef: away, winnerSeasonTeamRef: null },
    { matchNumber: 5, stage: "group", status: "abandoned", homeSeasonTeamRef: home, awaySeasonTeamRef: away, winnerSeasonTeamRef: null },
  );
  assert.deepEqual(getSeasonCompletionBlockers(snapshot).filter((message) => message.includes("match(es) remaining")), [
    "1 scheduled match(es) remaining", "1 postponed match(es) remaining", "1 live match(es) remaining", "1 abandoned match(es) remaining",
  ]);
});

test("cancelled or abandoned matches block completion until an audited Void decision is recorded", () => {
  const snapshot = base();
  snapshot.matches.push({ matchNumber: 2, stage: "group", status: "cancelled", homeSeasonTeamRef: home, awaySeasonTeamRef: away, winnerSeasonTeamRef: null, resolution: { decision: "pending" } });
  assert.ok(getSeasonCompletionBlockers(snapshot).some((message) => message.includes("cancelled match(es) remaining")));
  snapshot.matches[1].resolution = { decision: "void" };
  assert.deepEqual(getSeasonCompletionBlockers(snapshot), []);
  snapshot.matches[1].status = "abandoned";
  assert.deepEqual(getSeasonCompletionBlockers(snapshot), []);
});

test("Void resolution cannot be used to bypass a knockout winner requirement", () => {
  const snapshot = base();
  snapshot.matches.push({ matchNumber: 2, stage: "final", status: "cancelled", homeSeasonTeamRef: home, awaySeasonTeamRef: away, winnerSeasonTeamRef: null, resolution: { decision: "void" } });
  assert.ok(getSeasonCompletionBlockers(snapshot).some((message) => message.includes("Void resolution is only valid")));
});

test("completed knockout matches require a winner who participated", () => {
  const snapshot = base();
  snapshot.matches.push({ matchNumber: 2, stage: "semi_final", status: "completed", homeSeasonTeamRef: home, awaySeasonTeamRef: away, winnerSeasonTeamRef: null });
  assert.ok(getSeasonCompletionBlockers(snapshot).some((message) => message.includes("completed knockout match")));
  snapshot.matches[1].winnerSeasonTeamRef = "507f1f77bcf86cd799439013";
  assert.ok(getSeasonCompletionBlockers(snapshot).some((message) => message.includes("completed knockout match")));
  snapshot.matches[1].winnerSeasonTeamRef = home;
  assert.ok(!getSeasonCompletionBlockers(snapshot).some((message) => message.includes("completed knockout match")));
});

test("champion and runner-up are mandatory and must differ", () => {
  const snapshot = base();
  snapshot.awards[1].recipients[0].seasonTeamRef = home;
  assert.ok(getSeasonCompletionBlockers(snapshot).some((message) => message.includes("different participating teams")));
  snapshot.awards = snapshot.awards.slice(0, 1);
  assert.ok(getSeasonCompletionBlockers(snapshot).some((message) => message.startsWith("Runner-up not assigned")));
});

test("optional player awards are not required and pending auction lots are blockers", () => {
  const snapshot = base();
  snapshot.awards.push({ awardType: "golden_boot", recipients: [] });
  assert.deepEqual(getSeasonCompletionBlockers(snapshot), []);
  snapshot.pendingAuctionLots = 3;
  assert.deepEqual(getSeasonCompletionBlockers(snapshot), ["3 pending auction lot(s) remain"]);
});

test("withdrawn teams cannot be selected as champion or runner-up", () => {
  const snapshot = base();
  snapshot.seasonTeams[0].status = "withdrawn";
  assert.ok(getSeasonCompletionBlockers(snapshot).some((message) => message.startsWith("Champion not assigned")));
});


test("verified eliminated Final loser is accepted as Runner-up", () => {
  const snapshot = base();
  snapshot.seasonTeams[1].status = "eliminated";
  snapshot.matches.push({
    matchNumber: 2,
    stage: "final",
    status: "completed",
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
    winnerSeasonTeamRef: home,
  });
  assert.deepEqual(getSeasonCompletionBlockers(snapshot), []);
});

test("an eliminated team is not accepted as Runner-up without a completed Final loss", () => {
  const snapshot = base();
  snapshot.seasonTeams[1].status = "eliminated";
  assert.ok(getSeasonCompletionBlockers(snapshot).some(message => message.startsWith("Runner-up not assigned")));
});

test("an invalid Final winner cannot establish a Runner-up", () => {
  const snapshot = base();
  snapshot.seasonTeams[1].status = "eliminated";
  snapshot.matches.push({
    matchNumber: 2,
    stage: "final",
    status: "completed",
    homeSeasonTeamRef: home,
    awaySeasonTeamRef: away,
    winnerSeasonTeamRef: "507f1f77bcf86cd799439099",
  });
  assert.ok(getSeasonCompletionBlockers(snapshot).some(message => message.startsWith("Runner-up not assigned")));
});
