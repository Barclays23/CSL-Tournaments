import { useEffect, useState } from "react";
import type { SeasonMatchScoreboardSnapshot } from "@/types/seasonMatch.types";
import { getSeasonMatchScoreboard } from "@/services/seasonMatchService";
import {
  isScoreboardSnapshotPollingEligible,
  nextScoreboardPollDelay,
  ScoreboardRequestGate,
} from "@/utils/scoreboardPolling";

const DEFAULT_POLL_INTERVAL_MS = 60_000;

export function useLiveScoreboardRefresh(
  seasonId: string,
  matchId: string,
  eligible: boolean,
  stateKey: string,
  intervalMs = DEFAULT_POLL_INTERVAL_MS,
): SeasonMatchScoreboardSnapshot | null {
  const [result, setResult] = useState<{ key: string; stateKey: string; snapshot: SeasonMatchScoreboardSnapshot } | null>(null);
  const key = seasonId + ":" + matchId;

  useEffect(() => {
    if (!eligible) return;

    let disposed = false;
    let visible = document.visibilityState !== "hidden";
    let continuePolling = true;
    let failures = 0;
    let timer: number | null = null;
    const gate = new ScoreboardRequestGate();

    const clearTimer = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const schedule = (delay: number) => {
      clearTimer();
      if (disposed || !visible || !continuePolling) return;
      timer = window.setTimeout(() => {
        timer = null;
        void refresh();
      }, delay);
    };

    const refresh = async () => {
      if (disposed || !visible || !continuePolling) return;
      try {
        const status = await gate.run(
          (signal) => getSeasonMatchScoreboard(seasonId, matchId, signal).then(response => response.data),
          (snapshot) => {
            if (disposed) return;
            setResult({ key, stateKey, snapshot });
            if (!isScoreboardSnapshotPollingEligible(snapshot)) continuePolling = false;
          },
        );
        if (status === "success") failures = 0;
        else if (status === "skipped") failures += 1;
      } catch {
        failures += 1;
      }
      if (!disposed && visible && continuePolling) {
        schedule(nextScoreboardPollDelay(intervalMs, failures));
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        visible = false;
        clearTimer();
        gate.abort();
        return;
      }
      visible = true;
      if (continuePolling) void refresh();
    };

    schedule(nextScoreboardPollDelay(intervalMs));
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      continuePolling = false;
      clearTimer();
      gate.abort();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [eligible, stateKey, intervalMs, key, matchId, seasonId]);

  return eligible && result?.key === key && result.stateKey === stateKey ? result.snapshot : null;
}
