import { describe, expect, it } from "vitest";
import { calculateMockKnockoutTieAggregate, getMockKnockoutTieWinner } from "./knockoutTieRules";
import type { MockSeasonMatch } from "./seasonSeed";

const leg = (legNumber: 1 | 2, home: string, away: string, goals: string[], status: "completed" | "scheduled" = "completed") => ({
  _id: String(legNumber), seasonRef: "s", matchNumber: legNumber, roundNumber: legNumber, legNumber, tieRef: "tie",
  stage: "quarter_final", groupRef: null, kickoffAt: "", venueRef: "", venue: null,
  homeSeasonTeamRef: home, awaySeasonTeamRef: away, status, matchDurationMinutes: 30,
  tieBreakingRules: { extraTime: { isAllowed: false, durationMinutes: 10 }, penaltyShootout: { isAllowed: false } },
  actualStartedAt: null, phase: null, clock: { isRunning: false, clockStartedAt: null, periodElapsedSecondsByPeriod: { firstHalf: 0, secondHalf: 0, extraTimeFirstHalf: 0, extraTimeSecondHalf: 0 } },
  goals: goals.map((scoringSeasonTeamRef, index) => ({ _id: String(index), scoringSeasonTeamRef, scorerPlayerRef: null, playerSeasonTeamRef: null, goalType: "normal" as const, createdAt: "" })),
  penaltyShootout: null, winnerSeasonTeamRef: null, notes: null, createdAt: "", updatedAt: "",
} as unknown as MockSeasonMatch);

describe("mock knockout tie aggregate", () => {
  it("sums reversed legs in first-leg team orientation", () => {
    expect(calculateMockKnockoutTieAggregate([leg(1,"A","B",["A","B"]),leg(2,"B","A",["B","A","A"])] )?.winnerSeasonTeamRef).toBe("A");
  });
  it("does not resolve after only one completed leg", () => {
    expect(calculateMockKnockoutTieAggregate([leg(1,"A","B",["A"]),leg(2,"B","A",[],"scheduled")])?.isComplete).toBe(false);
  });
  it("uses the final tie decision when aggregate remains level", () => {
    const legs = [leg(1,"A","B",["A"]), { ...leg(2,"B","A",["B"]), tossDecision: { decision: "toss" as const, winnerSeasonTeamRef: "B", reason: "", decidedAt: "", decidedBy: "" } }];
    const aggregate = calculateMockKnockoutTieAggregate(legs)!;
    expect(getMockKnockoutTieWinner(aggregate, legs[1])).toBe("B");
  });
});
