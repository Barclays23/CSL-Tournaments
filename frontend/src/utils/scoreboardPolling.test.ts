import assert from "node:assert/strict";
import test from "node:test";
import { isScoreboardPollingEligible, nextScoreboardPollDelay, ScoreboardRequestGate } from "./scoreboardPolling.js";

test("scoreboard polling is limited to a live running timed period", () => {
  assert.equal(isScoreboardPollingEligible({ status: "live", phase: "first_half", clock: { isRunning: true } }), true);
  assert.equal(isScoreboardPollingEligible({ status: "live", phase: "second_half", clock: { isRunning: true } }), true);
  assert.equal(isScoreboardPollingEligible({ status: "live", phase: "extra_time_first_half", clock: { isRunning: true } }), true);
  assert.equal(isScoreboardPollingEligible({ status: "live", phase: "extra_time_second_half", clock: { isRunning: true } }), true);
  for (const phase of ["half_time", "regular_full_time", "extra_time_half_time", "extra_time_completed", "penalty_shootout", "full_time"] as const) {
    assert.equal(isScoreboardPollingEligible({ status: "live", phase, clock: { isRunning: false } }), false);
  }
  assert.equal(isScoreboardPollingEligible({ status: "live", phase: "first_half", clock: { isRunning: false } }), false);
  assert.equal(isScoreboardPollingEligible({ status: "completed", phase: "second_half", clock: { isRunning: true } }), false);
});

test("poll delays use the default interval, bounded jitter and capped retry backoff", () => {
  assert.equal(nextScoreboardPollDelay(60_000, 0, 0), 60_000);
  assert.equal(nextScoreboardPollDelay(60_000, 0, 1), 66_000);
  assert.equal(nextScoreboardPollDelay(60_000, 1, 0.5), 123_000);
  assert.equal(nextScoreboardPollDelay(60_000, 20, 0), 300_000);
});

test("request gate prevents overlapping refreshes", async () => {
  const gate = new ScoreboardRequestGate();
  let release: ((value: string) => void) | undefined;
  const values: string[] = [];
  const pending = gate.run(
    () => new Promise<string>((resolve) => { release = resolve; }),
    (value) => values.push(value),
  );
  assert.equal(gate.pending, true);
  assert.equal(await gate.run(async () => "overlap", (value) => values.push(value)), "skipped");
  release?.("latest");
  assert.equal(await pending, "success");
  assert.deepEqual(values, ["latest"]);
  assert.equal(gate.pending, false);
});

test("aborting a request prevents stale data from updating after cleanup", async () => {
  const gate = new ScoreboardRequestGate();
  let release: ((value: string) => void) | undefined;
  let observedSignal: AbortSignal | undefined;
  const values: string[] = [];
  const pending = gate.run(
    (signal) => {
      observedSignal = signal;
      return new Promise<string>((resolve) => { release = resolve; });
    },
    (value) => values.push(value),
  );
  gate.abort();
  assert.equal(observedSignal?.aborted, true);
  release?.("stale result");
  assert.equal(await pending, "aborted");
  assert.deepEqual(values, []);
  assert.equal(gate.pending, false);
});
