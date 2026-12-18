import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateFairPlayCardCounts,emptyFairPlayCardCounts,getFairPlayCardPoints,getFairPlayScore,normalizeSeasonTieBreakers } from "./fairPlayScoring.js";
test("yellow card scores one point",()=>{const c=calculateFairPlayCardCounts([{seasonTeamRef:"a",cardType:"yellow_card"}]).get("a")!;assert.equal(getFairPlayScore(c),1);});
test("second yellow scores two points and no direct-red points",()=>{const c=calculateFairPlayCardCounts([{seasonTeamRef:"a",cardType:"second_yellow"}]).get("a")!;assert.equal(c.secondYellowCards,1);assert.equal(c.directRedCards,0);assert.equal(getFairPlayScore(c),2);});
test("first yellow followed by second yellow totals three",()=>{const c=calculateFairPlayCardCounts([{seasonTeamRef:"a",cardType:"yellow_card"},{seasonTeamRef:"a",cardType:"second_yellow"}]).get("a")!;assert.equal(getFairPlayScore(c),3);});
test("direct red scores three and breakdowns aggregate independently",()=>{const c=calculateFairPlayCardCounts([{seasonTeamRef:"a",cardType:"yellow_card"},{seasonTeamRef:"a",cardType:"second_yellow"},{seasonTeamRef:"a",cardType:"red_card"}]).get("a")!;assert.deepEqual(getFairPlayCardPoints(c),{yellowCards:1,secondYellowCards:1,directRedCards:1,yellowCardPoints:1,secondYellowPoints:2,directRedCardPoints:3,seasonDisciplineScore:6});});
test("no cards produce a zero score",()=>assert.equal(getFairPlayScore(emptyFairPlayCardCounts()),0));
test("Team name is always present and last, even when received in another position",()=>assert.deepEqual(normalizeSeasonTieBreakers(["teamNameAsc","goalDifference","points"]),["goalDifference","points","teamNameAsc"]));
test("Fair Play remains optional while Group Stage is enabled",()=>assert.deepEqual(normalizeSeasonTieBreakers(["goalDifference","points","teamNameAsc"]),["goalDifference","points","teamNameAsc"]));
test("group-stage-disabled seasons omit Fair Play and keep Team name last",()=>assert.deepEqual(normalizeSeasonTieBreakers(["points","fairPlayScore","teamNameAsc"],false),["points","teamNameAsc"]));
test("default priorities include Fair Play only when Group Stage is enabled",()=>{
 assert.deepEqual(normalizeSeasonTieBreakers(undefined,true),["points","goalDifference","goalsScored","fairPlayScore","teamNameAsc"]);
 assert.deepEqual(normalizeSeasonTieBreakers(undefined,false),["points","goalDifference","goalsScored","teamNameAsc"]);
});
