import type { SeasonMatch } from "@/types/seasonMatch.types";
import { getMatchPhaseLabel, getMatchPauseDetails, getMatchStoppedMinuteLabel } from "../../utils/matchTiming.js";
import { getPenaltyShootoutWinnerTeamId } from "../../utils/penaltyShootout.js";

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

function getStageLabel(stage: SeasonMatch["stage"]): string {
  switch (stage) {
    case "round_of_16": return "Round of 16";
    case "quarter_final": return "Quarter-Final";
    case "semi_final": return "Semi-Final";
    case "third_place": return "Third-Place Play-off";
    case "final": return "Final";
    default: return "Knockout";
  }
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
    const aggregate = match.aggregateScore ?? {
      homeScore: match.goals.filter((goal) => referenceId(goal.scoringSeasonTeamRef) === referenceId(match.homeSeasonTeamRef)).length,
      awayScore: match.goals.filter((goal) => referenceId(goal.scoringSeasonTeamRef) === referenceId(match.awaySeasonTeamRef)).length,
    };
    return {
      title: "Second Leg",
      message: `The ${getStageLabel(match.stage)} will be played over two legs. Aggregate score: ${aggregate.homeScore}–${aggregate.awayScore}. The second leg will follow.`,
      reason: null,
      kind: "next_step",
    };
  }
  if (match.status !== "live" || match.stage === "group") return null;

  const extraTimeComplete = phase === "extra_time_completed";
  const shootoutComplete = phase === "penalty_shootout_completed";
  if (!regularFullTime && !extraTimeComplete && !shootoutComplete) return null;

  const homeId = referenceId(match.homeSeasonTeamRef);
  const awayId = referenceId(match.awaySeasonTeamRef);
  const homeScore = match.goals.filter((goal) => referenceId(goal.scoringSeasonTeamRef) === homeId).length;
  const awayScore = match.goals.filter((goal) => referenceId(goal.scoringSeasonTeamRef) === awayId).length;

  if (match.tieRef && match.legNumber === 1 && regularFullTime) {
    const aggregate = match.aggregateScore ?? { homeScore, awayScore };
    return {
      title: "Second Leg",
      message: `The ${getStageLabel(match.stage)} will be played over two legs. Aggregate score: ${aggregate.homeScore}–${aggregate.awayScore}. The second leg will follow.`,
      reason: null,
      kind: "next_step",
    };
  }
  const aggregateTieIsPending = Boolean(
    match.tieRef
    && match.legNumber === 2
    && match.aggregateScore
    && match.aggregateScore.homeScore === match.aggregateScore.awayScore,
  );
  const isAggregateTie = Boolean(match.tieRef && match.legNumber === 2);
  const scoreIsLevel = isAggregateTie
    ? aggregateTieIsPending
    : homeScore === awayScore;
  if (!scoreIsLevel) return null;

  const scoreLabel = isAggregateTie ? "aggregate score" : "final score";
  const completedPhase = regularFullTime
    ? "Regular Full Time"
    : extraTimeComplete
      ? "Extra Time"
      : "Penalty Shoot-out";

  if (regularFullTime && match.tieBreakingRules.extraTime.isAllowed) {
    const totalMinutes = match.tieBreakingRules.extraTime.durationMinutes;
    return {
      title: "Extra Time",
      message: `The ${scoreLabel} remains level at the end of Regular Full Time. The match will proceed to ${totalMinutes} minutes of Added Extra Time.`,
      reason: null,
      kind: "next_step",
    };
  }

  if (regularFullTime && match.tieBreakingRules.penaltyShootout.isAllowed && !match.tieBreakingRules.extraTime.isAllowed) {
    return {
      title: "Penalty Shoot-out",
      message: `The ${scoreLabel} remains level after ${completedPhase}. The winner will be decided by a Penalty Shoot-out.`,
      reason: null,
      kind: "next_step",
    };
  }

  if (extraTimeComplete && match.tieBreakingRules.penaltyShootout.isAllowed) {
    return {
      title: "Penalty Shoot-out",
      message: `The ${scoreLabel} remains level after ${completedPhase}. The winner will be decided by a Penalty Shoot-out.`,
      reason: null,
      kind: "next_step",
    };
  }

  if (
    (regularFullTime && !match.tieBreakingRules.extraTime.isAllowed && !match.tieBreakingRules.penaltyShootout.isAllowed)
    || (extraTimeComplete && !match.tieBreakingRules.penaltyShootout.isAllowed)
    || shootoutComplete
  ) {
    const tossEligible = match.resolutionEligibility?.toss?.eligible ?? match.tossEligible === true;
    if (tossEligible) {
      return {
        title: "Toss",
        message: `The ${scoreLabel} remains level after ${completedPhase}. The winner will be decided by a toss.`,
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
      message: `${winner} won the match by toss.`,
      reason: match.tossDecision.reason?.trim() || null,
      kind: "toss",
      winner,
    };
  }

  if (match.status === "completed" && match.resolution?.decision === "official_result" && match.resolution.officialResult) {
    const { homeScore, awayScore } = match.resolution.officialResult;
    const outcome = homeScore === awayScore
      ? `Draw (${homeScore}–${awayScore}).`
      : homeScore > awayScore
        ? `${home} win (${homeScore}–${awayScore}).`
        : `${away} win (${homeScore}–${awayScore}).`;
    return {
      title: "Official Result",
      message: outcome,
      reason: match.resolution.reason?.trim() || null,
      kind: "official",
      winner: homeScore === awayScore ? undefined : homeScore > awayScore ? home : away,
    };
  }

  if ((match.status === "cancelled" || match.status === "abandoned") && match.resolution?.decision === "void") {
    return {
      title: "Match Voided",
      message: "This fixture has been voided.",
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
      title: "Play Suspended",
      message: position
        ? `Play suspended ${position}.`
        : "Play has been suspended.",
      reason: pause.reason,
      kind: "paused",
    };
  }

  if (match.resolution?.decision === "reschedule" && match.status === "scheduled") {
    const when = formattedDate(match.resolution.scheduledAt) ?? formattedDate(match.kickoffAt);
    return {
      title: "Match Rescheduled",
      message: when ? `New kickoff: ${when}.` : "New kickoff time to be confirmed.",
      reason: match.resolution.reason?.trim() || null,
      kind: "schedule",
    };
  }

  if (match.resolution?.decision === "resume" && match.status === "abandoned") {
    const when = formattedDate(match.resolution.scheduledAt);
    const score = matchScoreLabel(match);
    const position = matchContinuationPosition(match);
    return {
      title: "Match Resumption",
      message: when
        ? `The match will resume at ${score}, from ${position}, on ${when}.`
        : `The match will resume at ${score}, from ${position}.`,
      reason: match.resolution.reason?.trim() || null,
      kind: "schedule",
    };
  }

  if (match.resolution?.decision === "replay" && match.status === "scheduled") {
    const when = formattedDate(match.resolution.scheduledAt);
    return {
      title: "Replay",
      message: when
        ? `Replay scheduled: ${when}.`
        : "Replay to start at 0–0.",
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
        ? "Awaiting an official decision."
        : position
          ? `Abandoned ${position}. Awaiting an official decision.`
          : "Awaiting an official decision.",
      reason: (match.resolution?.reason ?? latest?.reason ?? "").trim() || null,
      kind: "interruption",
    };
  }

  // A completed shootout already has a decisive result, even though the Match
  // itself remains Live until the administrator presses Complete Match.
  const homeId = referenceId(match.homeSeasonTeamRef) ?? "";
  const awayId = referenceId(match.awaySeasonTeamRef) ?? "";
  const shootoutWinnerId = getPenaltyShootoutWinnerTeamId(
    match.penaltyShootout,
    homeId,
    awayId,
  );
  const shootoutWinnerRef = shootoutWinnerId
    ? [match.homeSeasonTeamRef, match.awaySeasonTeamRef]
      .find((team) => referenceId(team) === shootoutWinnerId)
    : null;
  const scoreWinnerName = shootoutWinnerRef ? teamName(shootoutWinnerRef) : null;
  const shootoutIsTied = match.penaltyShootout?.status === "completed"
    && match.penaltyShootout.homeTeamScore === match.penaltyShootout.awayTeamScore;
  const resolvedShootoutWinnerName = scoreWinnerName
    ?? (shootoutIsTied ? null : shootoutWinnerName);
  const canShowShootoutResult = match.status === "completed"
    || (match.status === "live" && match.phase === "penalty_shootout_completed");

  if (
    match.penaltyShootout?.status === "completed"
    && canShowShootoutResult
    && resolvedShootoutWinnerName
  ) {
    const shootoutScoreLabel = shootoutWinnerId === homeId
      ? `${match.penaltyShootout.homeTeamScore}-${match.penaltyShootout.awayTeamScore}`
      : shootoutWinnerId === awayId
        ? `${match.penaltyShootout.awayTeamScore}-${match.penaltyShootout.homeTeamScore}`
        : null;

    return {
      title: "Penalty Shoot-out",
      message: `${resolvedShootoutWinnerName} win${shootoutScoreLabel ? ` ${shootoutScoreLabel}` : ""} on penalties.`,
      reason: null,
      kind: "shootout",
      winner: resolvedShootoutWinnerName,
    };
  }

  return getKnockoutNextStepNotice(match);
}

interface NoticeToneStyle {
  readonly container: string;
  readonly badge: string;
  readonly divider: string;
}

const GOLD_NOTICE_STYLE: NoticeToneStyle = {
  container: "border-gold/35 bg-gold/10",
  badge: "bg-gold text-gold-fg",
  divider: "border-gold/20",
};

const WARNING_NOTICE_STYLE: NoticeToneStyle = {
  container: "border-warning/35 bg-warning/10",
  badge: "bg-warning text-warning-fg",
  divider: "border-warning/20",
};

const INFO_NOTICE_STYLE: NoticeToneStyle = {
  container: "border-info/35 bg-info/10",
  badge: "bg-info text-info-fg",
  divider: "border-info/20",
};

const ACCENT_NOTICE_STYLE: NoticeToneStyle = {
  container: "border-accent/35 bg-accent/10",
  badge: "bg-accent text-accent-fg",
  divider: "border-accent/20",
};

const NOTICE_TONE_STYLES: Record<MatchStatusNoticeData["kind"], NoticeToneStyle> = {
  toss: GOLD_NOTICE_STYLE,
  toss_pending: GOLD_NOTICE_STYLE,
  official: GOLD_NOTICE_STYLE,
  schedule: GOLD_NOTICE_STYLE,
  shootout: GOLD_NOTICE_STYLE,
  interruption: WARNING_NOTICE_STYLE,
  void: WARNING_NOTICE_STYLE,
  paused: INFO_NOTICE_STYLE,
  next_step: ACCENT_NOTICE_STYLE,
};

export interface MatchStatusNoticeProps {
  readonly match: SeasonMatch;
  readonly shootoutWinnerName?: string | null;
}

export function MatchStatusNotice({
  match,
  shootoutWinnerName = null,
}: MatchStatusNoticeProps) {
  const notice = getMatchStatusNoticeData(match, shootoutWinnerName);
  if (!notice) return null;

  const tone = NOTICE_TONE_STYLES[notice.kind];
  const displayMessage =
    notice.kind === "toss_pending" ? "Winner to be decided by toss" : notice.message;

  return (
    <aside
      className={`mt-4 rounded-lg border px-3 py-1.5 text-center backdrop-blur-md ${tone.container}`}
      aria-label="Match status notice"
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span
          className={`inline-flex shrink-0 items-center rounded-md px-2 py-1 text-[9px] font-extrabold uppercase tracking-[0.16em] ${tone.badge}`}
        >
          {notice.title}
        </span>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-fg @sm:text-xs">
          {displayMessage}
        </p>
      </div>

      {notice.reason ? (
        <p
          className={`mt-1.5 border-t pt-1.5 text-left text-[10px] font-semibold uppercase tracking-[0.06em] text-muted ${tone.divider}`}
        >
          <span className="text-fg">Reason:</span> {notice.reason}
        </p>
      ) : null}
    </aside>
  );
}