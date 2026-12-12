import type { MatchPhase, SeasonMatchScoreboardSnapshot, SeasonMatchStatus } from "@/types/seasonMatch.types";

export interface ScoreboardPollingState {
  status: SeasonMatchStatus;
  phase: MatchPhase;
  clock: { isRunning: boolean };
}

const TIMED_PHASES = new Set<MatchPhase>([
  "first_half",
  "second_half",
  "extra_time_first_half",
  "extra_time_second_half",
]);

export function isScoreboardPollingEligible(match: ScoreboardPollingState | null | undefined): boolean {
  return Boolean(match && match.status === "live" && match.clock.isRunning && TIMED_PHASES.has(match.phase));
}

export type ScoreboardRequestResult = "success" | "aborted" | "skipped";

export class ScoreboardRequestGate {
  private inFlight = false;
  private controller: AbortController | null = null;

  async run<T>(
    loader: (signal: AbortSignal) => Promise<T>,
    onValue: (value: T) => void,
  ): Promise<ScoreboardRequestResult> {
    if (this.inFlight) return "skipped";
    const controller = new AbortController();
    this.controller = controller;
    this.inFlight = true;
    try {
      const value = await loader(controller.signal);
      if (controller.signal.aborted) return "aborted";
      onValue(value);
      return "success";
    } catch (error) {
      if (controller.signal.aborted) return "aborted";
      throw error;
    } finally {
      if (this.controller === controller) {
        this.controller = null;
        this.inFlight = false;
      }
    }
  }

  abort(): void {
    this.controller?.abort();
  }

  get pending(): boolean {
    return this.inFlight;
  }
}

export function nextScoreboardPollDelay(
  intervalMs = 60_000,
  failedAttempts = 0,
  random = Math.random(),
): number {
  const safeRandom = Math.min(1, Math.max(0, random));
  const backoff = Math.min(300_000, intervalMs * (2 ** Math.max(0, failedAttempts)));
  const jitter = Math.round(safeRandom * Math.min(6_000, intervalMs * 0.1));
  return backoff + jitter;
}

export function isScoreboardSnapshotPollingEligible(snapshot: SeasonMatchScoreboardSnapshot): boolean {
  return isScoreboardPollingEligible(snapshot);
}
