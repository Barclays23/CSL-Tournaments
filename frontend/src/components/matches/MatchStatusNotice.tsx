import type { SeasonMatch } from "@/types/seasonMatch.types";
import { getMatchPhaseLabel, getMatchPauseDetails, getMatchStoppedMinuteLabel } from "../../utils/matchTiming.js";

function referenceId(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object" || !("_id" in value)) return null;
  const id = (value as { _id: unknown })._id;
  return id == null ? null : String(id);
}

function teamName(value: unknown): string {
  if (!value || typeof value !== "object") return "Selected participating team";
  const team = value as { displayName?: string; team?: { name?: string } | string | null };
  return team.displayName
    ?? (team.team && typeof team.team === "object" ? team.team.name : undefined)
    ?? "Selected participating team";
}

function formattedDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : null;
}

function matchPeriodDescription(match: SeasonMatch): string | null {
  if (!match.phase) return null;
  const phase = getMatchPhaseLabel(match.phase);
  return phase.startsWith("Extra Time") ? phase : `the ${phase}`;
}

function matchIncidentPosition(match: SeasonMatch): string | null {
  const minute = getMatchStoppedMinuteLabel(match);
  const period = matchPeriodDescription(match);
  if (minute && period) return `at the ${minute} minute of ${period}`;
  if (minute) return `at the ${minute} minute`;
  if (period) return `during ${period}`;
  return null;
}

function matchContinuationPosition(match: SeasonMatch): string {
  const minute = getMatchStoppedMinuteLabel(match);
  const period = matchPeriodDescription(match);
  if (minute) return `the ${minute} minute${period ? ` of ${period}` : ""}`;
  if (period) return `the saved point in ${period}`;
  return "the saved match position";
}

function matchScoreLabel(match: SeasonMatch): string {
  const homeId = referenceId(match.homeSeasonTeamRef);
  const awayId = referenceId(match.awaySeasonTeamRef);
  const homeScore = match.goals.filter((goal) => referenceId(goal.scoringSeasonTeamRef) === homeId).length;
  const awayScore = match.goals.filter((goal) => referenceId(goal.scoringSeasonTeamRef) === awayId).length;
  return `${homeScore}–${awayScore}`;
}

function getKnockoutNextStepNotice(match: SeasonMatch): MatchStatusNoticeData | null {
  const phase = match.phase;
  const regularFullTime = phase === "regular_full_time" || phase === "full_time";
  const firstLegCompleted = Boolean(
    match.tieRef
    && match.legNumber === 1
    && regularFullTime
    && match.status === "completed",
  );

  if (match.winnerSeasonTeamRef || match.tossDecision) return null;
  if (firstLegCompleted) {
    return {
      title: "Next Step · Second Leg",
      message: "The first leg is complete. The tie remains open and the aggregate winner will be determined after the second leg.",
      reason: null,
      kind: "next_step",
    };
  }
  if (match.status !== "live" || match.stage === "group") return null;

  const extraTimeComplete = phase === "extra_time_completed";
  const shootoutComplete = phase === "penalty_shootout_completed";
  if (!regularFullTime && !extraTimeComplete && !shootoutComplete) return null;

  if (match.tieRef && match.legNumber === 1 && regularFullTime) {
    return {
      title: "Next Step · Second Leg",
      message: "The first leg is complete. The tie remains open and the aggregate winner will be determined after the second leg.",
      reason: null,
      kind: "next_step",
    };
  }

  const homeId = referenceId(match.homeSeasonTeamRef);
  const awayId = referenceId(match.awaySeasonTeamRef);
  const homeScore = match.goals.filter(goal => referenceId(goal.scoringSeasonTeamRef) === homeId).length;
  const awayScore = match.goals.filter(goal => referenceId(goal.scoringSeasonTeamRef) === awayId).length;
  const eligibilityReason = match.resolutionEligibility?.toss?.reason ?? "";
  const tossEligible = match.resolutionEligibility?.toss?.eligible ?? match.tossEligible === true;
  const aggregateTieIsPending = Boolean(
    match.tieRef
    && match.legNumber === 2
    && (tossEligible || eligibilityReason.startsWith("Complete ")),
  );
  if (homeScore !== awayScore && !aggregateTieIsPending) return null;

  if (regularFullTime && match.tieBreakingRules.extraTime.isAllowed) {
    const totalMinutes = match.tieBreakingRules.extraTime.durationMinutes;
    const periodMinutes = totalMinutes / 2;
    const periodLabel = Number.isInteger(periodMinutes) ? String(periodMinutes) : periodMinutes.toFixed(1);
    return {
      title: "Next Step · Extra Time",
      message: `The score is level after Regular Full Time. Next, both teams will play ${totalMinutes} minutes of Extra Time in two ${periodLabel}-minute periods to decide the winner.`,
      reason: null,
      kind: "next_step",
    };
  }

  if (regularFullTime && match.tieBreakingRules.penaltyShootout.isAllowed) {
    return {
      title: "Next Step · Penalty Shootout",
      message: "The score is level after Regular Full Time. The winner will be decided by a Penalty Shootout.",
      reason: null,
      kind: "next_step",
    };
  }

  if (extraTimeComplete && match.tieBreakingRules.penaltyShootout.isAllowed) {
    return {
      title: "Next Step · Penalty Shootout",
      message: "Extra Time is complete and the result remains level. The winner will now be decided by a Penalty Shootout.",
      reason: null,
      kind: "next_step",
    };
  }

  if (
    (regularFullTime && !match.tieBreakingRules.extraTime.isAllowed && !match.tieBreakingRules.penaltyShootout.isAllowed)
    || (extraTimeComplete && !match.tieBreakingRules.penaltyShootout.isAllowed)
    || shootoutComplete
  ) {
    if (tossEligible) {
      return {
        title: "TOSS",
        message: "Winner to be decided by toss.",
        reason: null,
        kind: "toss_pending",
      };
    }
  }

  return null;
}

export interface MatchStatusNoticeData {
  title: string;
  message: string;
  reason: string | null;
  kind: "toss" | "official" | "interruption" | "void" | "schedule" | "paused" | "shootout" | "next_step" | "toss_pending";
  winner?: string;
}

// eslint-disable-next-line react-refresh/only-export-components -- exported pure mapper is also consumed by unit tests.
export function getMatchStatusNoticeData(
  match: SeasonMatch,
  shootoutWinnerName: string | null = null,
): MatchStatusNoticeData | null {
  const home = teamName(match.homeSeasonTeamRef);
  const away = teamName(match.awaySeasonTeamRef);

  if (match.status === "completed" && match.tossDecision) {
    const winnerId = referenceId(match.tossDecision.winnerSeasonTeamRef);
    const winnerRef = [match.homeSeasonTeamRef, match.awaySeasonTeamRef]
      .find((team) => referenceId(team) === winnerId);
    const winner = teamName(winnerRef);
    return {
      title: "Decided by Toss",
      message: `${winner} was awarded the match by Toss.`,
      reason: match.tossDecision.reason?.trim() || null,
      kind: "toss",
      winner,
    };
  }

  if (match.status === "completed" && match.resolution?.decision === "official_result" && match.resolution.officialResult) {
    const { homeScore, awayScore } = match.resolution.officialResult;
    const outcome = homeScore === awayScore
      ? `The match was declared a draw (${homeScore}–${awayScore}).`
      : homeScore > awayScore
        ? `${home} was declared the winner (${homeScore}–${awayScore}).`
        : `${away} was declared the winner (${homeScore}–${awayScore}).`;
    return {
      title: "Official Result Declared",
      message: outcome,
      reason: match.resolution.reason?.trim() || null,
      kind: "official",
      winner: homeScore === awayScore ? undefined : homeScore > awayScore ? home : away,
    };
  }

  if ((match.status === "cancelled" || match.status === "abandoned") && match.resolution?.decision === "void") {
    return {
      title: "Match Voided",
      message: "This fixture has been voided and does not count towards standings or points.",
      reason: match.resolution.reason?.trim() || null,
      kind: "void",
    };
  }

  const pause = !match.clock.isRunning && !match.clock.clockStartedAt
    ? getMatchPauseDetails(match)
    : null;
  if (pause) {
    const position = matchIncidentPosition(match);
    return {
      title: "Match Stopped Temporarily",
      message: position
        ? `Play was stopped ${position}.`
        : "Play has been stopped temporarily during the match.",
      reason: pause.reason,
      kind: "paused",
    };
  }

  if (match.resolution?.decision === "reschedule" && match.status === "scheduled") {
    const when = formattedDate(match.resolution.scheduledAt) ?? formattedDate(match.kickoffAt);
    return {
      title: "Match Rescheduled",
      message: when ? `The fixture has been rescheduled for ${when}.` : "The fixture has been rescheduled. The new kickoff time has not been recorded.",
      reason: match.resolution.reason?.trim() || null,
      kind: "schedule",
    };
  }

  if (match.resolution?.decision === "resume" && match.status === "abandoned") {
    const when = formattedDate(match.resolution.scheduledAt);
    const score = matchScoreLabel(match);
    const position = matchContinuationPosition(match);
    return {
      title: "Continuation Approved",
      message: when
        ? `The abandoned match is approved to resume with the score at ${score}, continuing from ${position}, on ${when}. Recorded events will be preserved.`
        : `The abandoned match is approved to resume immediately with the score at ${score}, continuing from ${position}. Recorded events will be preserved.`,
      reason: match.resolution.reason?.trim() || null,
      kind: "schedule",
    };
  }

  if (match.resolution?.decision === "replay" && match.status === "scheduled") {
    const when = formattedDate(match.resolution.scheduledAt);
    return {
      title: "Replay Ready",
      message: when
        ? `The previous attempt has been archived. The replay is scheduled for ${when} and starts at 0–0.`
        : "The previous attempt has been archived. The replay is ready to start at 0–0.",
      reason: match.resolution.reason?.trim() || null,
      kind: "schedule",
    };
  }

  if (match.status === "cancelled" || match.status === "abandoned") {
    if (match.resolution && match.resolution.decision !== "pending") return null;
    const latest = match.resolutionHistory?.at(-1);
    const position = match.status === "abandoned" ? matchIncidentPosition(match) : null;
    return {
      title: match.status === "cancelled" ? "Match Cancelled" : "Match Abandoned",
      message: match.status === "cancelled"
        ? "This fixture has been cancelled and is awaiting a committee / official resolution."
        : position
          ? `This match was abandoned ${position} and is awaiting a committee / official resolution.`
          : "This match was abandoned and is awaiting a committee / official resolution.",
      reason: (match.resolution?.reason ?? latest?.reason ?? "").trim() || null,
      kind: "interruption",
    };
  }

  // A live resumed match or a live replay is simply in progress; the running
  // clock and current phase already communicate that. Do not show a stale
  // resolution notice for those states.
  if (match.status === "completed" && match.penaltyShootout && shootoutWinnerName) {
    return {
      title: "Penalty Shootout Result",
      message: `${shootoutWinnerName} won on penalty shootout.`,
      reason: null,
      kind: "shootout",
      winner: shootoutWinnerName,
    };
  }

  return getKnockoutNextStepNotice(match);
}

export function MatchStatusNotice({
  match,
  shootoutWinnerName = null,
}: {
  match: SeasonMatch;
  shootoutWinnerName?: string | null;
}) {
  const notice = getMatchStatusNoticeData(match, shootoutWinnerName);
  if (!notice) return null;
  if (notice.kind === "toss_pending") {
    return (
      <aside
        className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-gold/35 bg-gold/8 px-3 py-2.5 text-center"
        aria-label="Match status notice"
      >
        <span className="inline-flex shrink-0 items-center rounded-md bg-gold px-2 py-1 text-[9px] font-extrabold tracking-[0.16em] text-bg">
          TOSS
        </span>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-fg sm:text-sm">
          Winner to be decided by toss
        </p>
      </aside>
    );
  }

  const tone = notice.kind === "interruption" || notice.kind === "void"
    ? "border-warning/30 bg-warning/10 text-warning"
    : notice.kind === "paused"
      ? "border-info/30 bg-info/10 text-info"
      : notice.kind === "next_step"
        ? "border-accent/35 bg-accent/10 text-accent"
        : "border-gold/35 bg-gold/10 text-gold";

  return (
    <aside className={`mt-4 rounded-xl border px-4 py-3 text-center ${tone}`} aria-label="Match status notice">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.14em]">{notice.title}</p>
      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-fg">{notice.message}</p>
      {notice.reason ? (
        <p className="mt-2 border-t border-current/15 pt-2 text-left text-xs leading-relaxed text-muted">
          <span className="font-semibold text-fg">Recorded reason:</span> {notice.reason}
        </p>
      ) : null}
    </aside>
  );
}
