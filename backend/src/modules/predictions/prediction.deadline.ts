export const PREDICTION_DEADLINE_MINUTES = 15;
export const PREDICTION_DEADLINE_MILLISECONDS = PREDICTION_DEADLINE_MINUTES * 60 * 1000;

/** Deadline is derived from the fixture's current scheduled kickoffAt. */
export function getPredictionDeadline(kickoffAt: Date): Date {
  return new Date(kickoffAt.getTime() - PREDICTION_DEADLINE_MILLISECONDS);
}

/** Submissions are accepted strictly before the deadline, never at/after it. */
export function isPredictionDeadlineOpen(kickoffAt: Date, now: Date = new Date()): boolean {
  const kickoffTime = kickoffAt.getTime();
  const currentTime = now.getTime();
  if (!Number.isFinite(kickoffTime) || !Number.isFinite(currentTime)) return false;
  return currentTime < kickoffTime - PREDICTION_DEADLINE_MILLISECONDS;
}

export function getPredictionDeadlineState(
  kickoffAt: Date,
  now: Date = new Date(),
): { deadlineAt: Date; isOpen: boolean } {
  const deadlineAt = getPredictionDeadline(kickoffAt);
  return { deadlineAt, isOpen: isPredictionDeadlineOpen(kickoffAt, now) };
}

/** Match predictions become public after actual kickoff or the scheduled 15-minute cutoff. */
export function arePredictionResultsAvailable(
  kickoffAt: Date,
  actualStartedAt: Date | null,
  now: Date = new Date(),
): boolean {
  if (actualStartedAt && Number.isFinite(actualStartedAt.getTime()) && actualStartedAt.getTime() <= now.getTime()) {
    return true;
  }
  const kickoffTime = kickoffAt.getTime();
  const currentTime = now.getTime();
  return Number.isFinite(kickoffTime)
    && Number.isFinite(currentTime)
    && currentTime >= kickoffTime - PREDICTION_DEADLINE_MILLISECONDS;
}
