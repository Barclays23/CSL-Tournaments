import type { PredictionFixture, PredictionResponse } from "../types/prediction.types.js";

export interface PredictionHistoryRow {
  fixture: PredictionFixture;
  prediction: PredictionResponse | null;
}

export function getRevealedPredictionFixtures(
  fixtures: readonly PredictionFixture[],
  now = new Date(),
): PredictionFixture[] {
  const nowMs = now.getTime();
  return fixtures
    .filter((fixture) => {
      const deadline = new Date(fixture.predictionDeadlineAt).getTime();
      const actualStartedAt = fixture.actualStartedAt ? new Date(fixture.actualStartedAt).getTime() : Number.NaN;
      const hasStarted = Number.isFinite(actualStartedAt) && actualStartedAt <= nowMs;
      const deadlinePassed = Number.isFinite(deadline) && nowMs >= deadline;
      const canRevealAfterDeadline =
        fixture.status === "scheduled"
        || fixture.status === "postponed"
        || fixture.status === "live"
        || fixture.status === "completed";
      return hasStarted || (canRevealAfterDeadline && deadlinePassed);
    })
    .sort((a, b) => new Date(b.kickoffAt).getTime() - new Date(a.kickoffAt).getTime());
}

export function buildPredictionHistoryRows(
  fixtures: readonly PredictionFixture[],
  predictions: readonly PredictionResponse[],
): PredictionHistoryRow[] {
  const predictionsByMatch = new Map(predictions.map((prediction) => [prediction.matchRef, prediction]));
  return [...fixtures]
    .sort((a, b) => new Date(a.kickoffAt).getTime() - new Date(b.kickoffAt).getTime())
    .map((fixture) => ({
      fixture,
      prediction: predictionsByMatch.get(fixture._id) ?? null,
    }));
}

export interface PredictionMatchDay {
  dateKey: string;
  fixtures: PredictionFixture[];
}

function dateKeyAt(value: string | Date, timeZone: string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function isPredictionEditable(fixture: PredictionFixture, now = new Date()): boolean {
  const deadline = new Date(fixture.predictionDeadlineAt).getTime();
  const kickoff = new Date(fixture.kickoffAt).getTime();
  return fixture.predictionOpen
    && Number.isFinite(deadline)
    && Number.isFinite(kickoff)
    && now.getTime() < deadline
    && now.getTime() < kickoff
    && (fixture.status === "scheduled" || fixture.status === "postponed");
}

/** Prefer today's editable match day; otherwise return the next day with editable fixtures. */
export function selectPredictionMatchDay(
  fixtures: PredictionFixture[],
  now = new Date(),
  timeZone = "Asia/Kolkata",
): PredictionMatchDay | null {
  const today = dateKeyAt(now, timeZone);
  const eligible = fixtures
    .filter((fixture) => isPredictionEditable(fixture, now))
    .sort((a, b) => new Date(a.kickoffAt).getTime() - new Date(b.kickoffAt).getTime());
  if (eligible.length === 0) return null;

  const grouped = new Map<string, PredictionFixture[]>();
  for (const fixture of eligible) {
    const key = dateKeyAt(fixture.kickoffAt, timeZone);
    if (!key) continue;
    const group = grouped.get(key) ?? [];
    group.push(fixture);
    grouped.set(key, group);
  }

  const selectedKey = grouped.has(today)
    ? today
    : [...grouped.keys()].filter((key) => key > today).sort()[0];
  if (!selectedKey) return null;
  return { dateKey: selectedKey, fixtures: grouped.get(selectedKey) ?? [] };
}

export interface PredictionCountdown {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

export function getPredictionCountdown(deadlineAt: string, now = new Date()): PredictionCountdown {
  const deadline = new Date(deadlineAt).getTime();
  const remaining = Number.isFinite(deadline) ? Math.max(0, deadline - now.getTime()) : 0;
  const totalSeconds = Math.floor(remaining / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    expired: !Number.isFinite(deadline) || remaining <= 0,
  };
}

export function formatPredictionDateTime(value: string, options: Intl.DateTimeFormatOptions = {}): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Kickoff to be confirmed";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...options,
  }).format(date);
}

export function formatMatchDay(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00+05:30`);
  if (Number.isNaN(date.getTime())) return dateKey;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function safeReturnPath(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return undefined;
  }
  return value;
}
