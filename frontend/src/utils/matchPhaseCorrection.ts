import type { SeasonMatch, MatchPhase } from "@/types/seasonMatch.types";

type CorrectablePhase = Exclude<MatchPhase, null | "full_time">;
type PhaseCorrectionMatch = Pick<
  SeasonMatch,
  | "status"
  | "resolution"
  | "phase"
  | "stage"
  | "matchDurationMinutes"
  | "tieBreakingRules"
  | "clock"
  | "goals"
  | "cards"
  | "penaltyShootout"
  | "homeSeasonTeamRef"
  | "awaySeasonTeamRef"
>;

const PHASE_CORRECTION_ORDER: Record<CorrectablePhase, number> = {
  first_half: 0,
  half_time: 1,
  second_half: 2,
  regular_full_time: 3,
  extra_time_first_half: 4,
  extra_time_half_time: 5,
  extra_time_second_half: 6,
  extra_time_completed: 7,
  penalty_shootout: 8,
  penalty_shootout_completed: 9,
};

function getScore(match: PhaseCorrectionMatch) {
  const home =
    typeof match.homeSeasonTeamRef === "string"
      ? match.homeSeasonTeamRef
      : match.homeSeasonTeamRef._id;
  const away =
    typeof match.awaySeasonTeamRef === "string"
      ? match.awaySeasonTeamRef
      : match.awaySeasonTeamRef._id;
  return {
    home: match.goals.filter(
      (goal) =>
        (typeof goal.scoringSeasonTeamRef === "string"
          ? goal.scoringSeasonTeamRef
          : goal.scoringSeasonTeamRef._id) === home,
    ).length,
    away: match.goals.filter(
      (goal) =>
        (typeof goal.scoringSeasonTeamRef === "string"
          ? goal.scoringSeasonTeamRef
          : goal.scoringSeasonTeamRef._id) === away,
    ).length,
  };
}

export function getMatchPhaseCorrectionCandidates(
  match: PhaseCorrectionMatch,
): CorrectablePhase[] {
  const canCorrectInterruptedAttempt = match.status === "abandoned"
    && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
  if ((match.status !== "live" && !canCorrectInterruptedAttempt) || !match.phase || match.phase === "full_time") return [];

  const options: CorrectablePhase[] = [
    "first_half",
    "half_time",
    "second_half",
    "regular_full_time",
  ];
  if (match.stage !== "group" && match.tieBreakingRules.extraTime.isAllowed) {
    options.push(
      "extra_time_first_half",
      "extra_time_half_time",
      "extra_time_second_half",
      "extra_time_completed",
    );
  }
  const result = getScore(match);
  if (
    match.stage !== "group" &&
    match.tieBreakingRules.penaltyShootout.isAllowed &&
    result.home === result.away
  ) {
    options.push("penalty_shootout");
    if (match.penaltyShootout?.status === "completed") {
      options.push("penalty_shootout_completed");
    }
  }

  const currentOrder = PHASE_CORRECTION_ORDER[match.phase as CorrectablePhase];
  if (currentOrder == null) return [];

  const lastPeriodIndexByPhase: Record<CorrectablePhase, number> = {
    first_half: 0,
    half_time: 0,
    second_half: 1,
    regular_full_time: 1,
    extra_time_first_half: 2,
    extra_time_half_time: 2,
    extra_time_second_half: 3,
    extra_time_completed: 3,
    penalty_shootout: match.tieBreakingRules.extraTime.isAllowed ? 3 : 1,
    penalty_shootout_completed: match.tieBreakingRules.extraTime.isAllowed ? 3 : 1,
  };
  const timedPeriods = [
    "first_half",
    "second_half",
    "extra_time_first_half",
    "extra_time_second_half",
  ] as const;
  const elapsedByPeriod = [
    match.clock.periodElapsedSecondsByPeriod.firstHalf,
    match.clock.periodElapsedSecondsByPeriod.secondHalf,
    match.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf,
    match.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf,
  ];
  const requiredForPhase: Record<CorrectablePhase, number[]> = {
    first_half: [],
    half_time: [0],
    second_half: [0],
    regular_full_time: [0, 1],
    extra_time_first_half: [0, 1],
    extra_time_half_time: [0, 1, 2],
    extra_time_second_half: [0, 1, 2],
    extra_time_completed: [0, 1, 2, 3],
    penalty_shootout: match.tieBreakingRules.extraTime.isAllowed
      ? [0, 1, 2, 3]
      : [0, 1],
    penalty_shootout_completed: match.tieBreakingRules.extraTime.isAllowed
      ? [0, 1, 2, 3]
      : [0, 1],
  };
  const requiredSeconds = (index: number) =>
    (index < 2
      ? match.matchDurationMinutes / 2
      : match.tieBreakingRules.extraTime.durationMinutes / 2) * 60;

  return options.filter((candidate) => {
    if (PHASE_CORRECTION_ORDER[candidate] >= currentOrder) return false;
    const targetPeriodIndex = lastPeriodIndexByPhase[candidate];
    const laterElapsedTimeExists = elapsedByPeriod.some(
      (seconds, index) => index > targetPeriodIndex && seconds > 0,
    );
    const laterEventExists = [...match.goals, ...(match.cards ?? [])].some(
      (event) =>
        event.period != null &&
        timedPeriods.indexOf(event.period) > targetPeriodIndex,
    );
    const shootoutKicksExist = (match.penaltyShootout?.kicks.length ?? 0) > 0;
    const rollsBackBeforeShootout =
      PHASE_CORRECTION_ORDER[candidate] <
      PHASE_CORRECTION_ORDER.penalty_shootout;
    const requiredPeriodsAreComplete = requiredForPhase[candidate].every(
      (index) => elapsedByPeriod[index] >= requiredSeconds(index),
    );

    return (
      !laterElapsedTimeExists &&
      !laterEventExists &&
      !(shootoutKicksExist && rollsBackBeforeShootout) &&
      requiredPeriodsAreComplete
    );
  });
}
