import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import {
  ICONS,
  TONES,
  ToneIcon,
  fieldClass,
  type Tone,
} from "@/components/ui/Tones";
import type { MatchPhase, SeasonMatch } from "@/types/seasonMatch.types";
import {
  getLastCompletedPeriodIndex,
  getLastPlayedPeriodIndex,
  getLatestMatchEventElapsedSeconds,
  getMinimumClockCorrectionSeconds,
  getPeriodLengthMinutes,
} from "@/utils/matchTiming";
import { getMatchPhaseCorrectionOptions } from "@/utils/matchPhaseCorrection";
import {
  correctSeasonMatchActualKickoff,
  correctSeasonMatchClock,
  correctSeasonMatchPhase,
} from "@/services/seasonMatchService";

type CorrectablePhase = Exclude<MatchPhase, null | "full_time">;
type TabKey = "kickoff" | "clock" | "phase";

const PHASE_LABEL: Record<CorrectablePhase, string> = {
  first_half: "First Half",
  half_time: "Half Time",
  second_half: "Second Half",
  regular_full_time: "Regular Full Time",
  extra_time_first_half: "Extra Time · First Half",
  extra_time_half_time: "Extra Time · Half Time",
  extra_time_second_half: "Extra Time · Second Half",
  extra_time_completed: "Extra Time Completed",
  penalty_shootout: "Penalty Shootout",
  penalty_shootout_completed: "Penalty Shootout Completed",
};
const TAB_META: Record<
  TabKey,
  { label: string; hint: string; tone: Tone; icon: string }
> = {
  kickoff: {
    label: "Kickoff",
    hint: "Fix the recorded start time",
    tone: "info",
    icon: ICONS.calendar,
  },
  clock: {
    label: "Clock",
    hint: "Fix elapsed seconds per period",
    tone: "gold",
    icon: ICONS.clock,
  },
  phase: {
    label: "Phase",
    hint: "Undo an incorrect phase advance",
    tone: "accent",
    icon: ICONS.flag,
  },
};
const CLOCK_FIELDS = [
  ["firstHalf", "First Half", "first_half"],
  ["secondHalf", "Second Half", "second_half"],
  ["extraTimeFirstHalf", "Extra Time · 1st Half", "extra_time_first_half"],
  ["extraTimeSecondHalf", "Extra Time · 2nd Half", "extra_time_second_half"],
] as const;

function toDateTimeLocal(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Date(date.getTime() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
}
function mmss(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "--:--";
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function MatchEngineCorrectionSection({
  seasonId,
  match,
  isAdmin,
  onMatchUpdated,
}: {
  seasonId: string;
  match: SeasonMatch;
  isAdmin: boolean;
  onMatchUpdated: (match: SeasonMatch) => void;
}) {
  const [actualKickoff, setActualKickoff] = useState(() =>
    toDateTimeLocal(match.actualStartedAt),
  );
  const [kickoffReason, setKickoffReason] = useState("");
  const [clockValues, setClockValues] = useState({
    ...match.clock.periodElapsedSecondsByPeriod,
  });
  const [clockReason, setClockReason] = useState("");
  useEffect(() => {
    setClockValues({ ...match.clock.periodElapsedSecondsByPeriod });
  }, [
    match._id,
    match.clock.periodElapsedSecondsByPeriod.firstHalf,
    match.clock.periodElapsedSecondsByPeriod.secondHalf,
    match.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf,
    match.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf,
  ]);

  const [phase, setPhase] = useState<CorrectablePhase | null>(null);
  const [phaseReason, setPhaseReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<TabKey>("kickoff");
  const phaseOptions = useMemo(() => getMatchPhaseCorrectionOptions(match), [match]);
  const selectedCorrectionPhase = phase && phaseOptions.some(option => option.phase === phase && option.eligible)
    ? phase
    : null;
  const canCorrectInterruptedAttempt = match.status === "abandoned"
    && (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
  if (!isAdmin || (match.status !== "live" && !canCorrectInterruptedAttempt) || !match.actualStartedAt) return null;
  const clockStopped = !match.clock.isRunning && !match.clock.clockStartedAt;
  const lastReachedPeriodIndex = getLastPlayedPeriodIndex(match);
  const extraTimeClockUnavailable = match.stage === "group" || !match.tieBreakingRules.extraTime.isAllowed;
  const invalidClock = Object.values(clockValues).some(
    (value) => !Number.isSafeInteger(value) || value < 0,
  );
  const clockCorrectionViolations = CLOCK_FIELDS.flatMap(([key, label, period], index) => {
    const minimumSeconds = getMinimumClockCorrectionSeconds(match, period);
    if (minimumSeconds <= 0 || clockValues[key] >= minimumSeconds) return [];

    const completedMinimumSeconds = index <= getLastCompletedPeriodIndex(match)
      ? Math.ceil(getPeriodLengthMinutes(match, period) * 60)
      : 0;
    const latestEventSeconds = getLatestMatchEventElapsedSeconds(match, period);
    const reason = latestEventSeconds > completedMinimumSeconds
      ? `${label} has an event recorded at ${mmss(latestEventSeconds)}. The clock cannot be set earlier than that event.`
      : `${label} has ended and must remain at or above ${mmss(completedMinimumSeconds)} (${completedMinimumSeconds} seconds).`;
    return [{ label, minimumSeconds, reason }];
  });
  const clockCorrectionInvalid = clockCorrectionViolations.length > 0;
  const clockChanged = (
    Object.keys(clockValues) as Array<keyof typeof clockValues>
  ).some(
    (key) => clockValues[key] !== match.clock.periodElapsedSecondsByPeriod[key],
  );
  const publish = (updated: SeasonMatch, message: string) => {
    onMatchUpdated(updated);
    toast.success(message);
  };

  const submitKickoff = async () => {
    if (!actualKickoff || kickoffReason.trim().length < 3) return;
    const timestamp = new Date(actualKickoff);
    if (
      !Number.isFinite(timestamp.getTime()) ||
      timestamp.getTime() > Date.now()
    ) {
      toast.error("Actual kickoff must be a valid timestamp in the past.");
      return;
    }
    setSaving(true);
    try {
      const response = await correctSeasonMatchActualKickoff(
        seasonId,
        match._id,
        {
          actualStartedAt: timestamp.toISOString(),
          reason: kickoffReason.trim(),
        },
      );
      publish(response.data, "Actual kickoff corrected");
      setKickoffReason("");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to correct actual kickoff",
      );
    } finally {
      setSaving(false);
    }
  };
  const submitClock = async () => {
    if (
      !clockChanged ||
      invalidClock ||
      clockCorrectionInvalid ||
      clockReason.trim().length < 3 ||
      !clockStopped
    )
      return;
    setSaving(true);
    try {
      const response = await correctSeasonMatchClock(seasonId, match._id, {
        periodElapsedSecondsByPeriod: clockValues,
        reason: clockReason.trim(),
      });
      publish(response.data, "Match clock corrected");
      setClockReason("");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to correct Match clock",
      );
    } finally {
      setSaving(false);
    }
  };
  const submitPhase = async () => {
    if (
      !selectedCorrectionPhase ||
      phaseReason.trim().length < 3 ||
      !clockStopped
    )
      return;
    setSaving(true);
    try {
      const response = await correctSeasonMatchPhase(seasonId, match._id, {
        phase: selectedCorrectionPhase,
        reason: phaseReason.trim(),
      });
      publish(response.data, "Match phase corrected");
      setPhase(null);
      setPhaseReason("");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to correct Match phase",
      );
    } finally {
      setSaving(false);
    }
  };

  const tabs: TabKey[] =
    match.status === "live" || canCorrectInterruptedAttempt
      ? ["kickoff", "clock", "phase"]
      : ["kickoff", "clock"];
  const activeTab: TabKey = tabs.includes(tab) ? tab : "kickoff";
  const t = TONES[TAB_META[activeTab].tone];
  const dirty: Record<TabKey, boolean> = {
    kickoff: kickoffReason.trim().length > 0,
    clock: clockChanged,
    phase: Boolean(selectedCorrectionPhase),
  };
  const currentPhase =
    match.phase && match.phase !== "full_time"
      ? PHASE_LABEL[match.phase as CorrectablePhase]
      : "Full Time";

  const reasonField = (
    value: string,
    onChange: (v: string) => void,
    placeholder: string,
    disabled: boolean,
  ) => (
    <label className="grid min-w-0 flex-1 gap-1 text-xs">
      Correction Reason
      <Input
        className={t.input}
        value={value}
        maxLength={200}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
    </label>
  );

  return (
    <CollapsibleSection
      title="Match Engine Corrections"
      description="Admin-only, audited. Clock corrections never move scheduled kickoff or event minutes."
      icon={ICONS.wrench}
      tone="primary"
      className="mt-4"
      meta={
        <>
          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES.accent.pill}`}>
            {currentPhase}
          </span>
          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${clockStopped ? TONES.gold.pill : TONES.success.pill}`}>
            {clockStopped ? "Clock stopped" : "Clock running"}
          </span>
        </>
      }
    >
          {/* Segmented tabs */}
          <div
            role="tablist"
            aria-label="Correction type"
            className={`grid gap-2 ${tabs.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
          >
            {tabs.map((key) => {
              const meta = TAB_META[key];
              const tt = TONES[meta.tone];
              const selected = key === activeTab;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTab(key)}
                  className={`relative flex items-center gap-3 rounded-xl border p-3 text-left transition backdrop-blur-md ${selected ? `${tt.cardOn} border-2 ring-1 ring-line` : tt.cardOff}`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${selected ? tt.chipOn : tt.chip}`}
                  >
                    <ToneIcon d={meta.icon} />
                  </span>
                  <span className="min-w-0">
                    <span
                      className={`block text-sm font-semibold ${selected ? tt.text : "text-fg"}`}
                    >
                      {meta.label}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {meta.hint}
                    </span>
                  </span>
                  {dirty[key] ? (
                    <span
                      className={`absolute right-2.5 top-2.5 h-2 w-2 rounded-full ${tt.dot}`}
                      title="Unsaved changes"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Active panel */}
          <div
            role="tabpanel"
            className={`mt-4 grid gap-4 rounded-2xl border-2 p-4 backdrop-blur-md ${t.section} ${t.labels}`}
          >
            {activeTab === "kickoff" ? (
              <>
                <p className="text-xs text-muted">
                  Scheduled kickoff stays{" "}
                  <span className="font-semibold text-fg">
                    {new Date(match.kickoffAt).toLocaleString()}
                  </span>{" "}
                  and is not changed.
                </p>
                <label className="grid gap-1 text-xs sm:max-w-xs">
                  Recorded Actual Kickoff
                  <Input
                    className={t.input}
                    type="datetime-local"
                    value={actualKickoff}
                    disabled={saving}
                    onChange={(event) => setActualKickoff(event.target.value)}
                  />
                </label>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  {reasonField(
                    kickoffReason,
                    setKickoffReason,
                    "Why is the recorded kickoff wrong?",
                    saving,
                  )}
                  <Button
                    size="sm"
                    disabled={
                      saving ||
                      !actualKickoff ||
                      kickoffReason.trim().length < 3
                    }
                    onClick={() => void submitKickoff()}
                  >
                    {saving ? "Saving…" : "Correct kickoff"}
                  </Button>
                </div>
              </>
            ) : null}

            {activeTab === "clock" ? (
              <>
                {!clockStopped ? (
                  <p
                    className={`rounded-lg border px-3 py-1.5 text-xs ${t.note}`}
                  >
                    Pause the Match clock before correcting elapsed time.
                  </p>
                ) : null}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {CLOCK_FIELDS.map(([key, label, period]) => {
                    const isExtraTimePeriod = period.startsWith("extra_time_");
                    const periodReached = CLOCK_FIELDS.findIndex((field) => field[0] === key) <= lastReachedPeriodIndex;
                    const unavailable = isExtraTimePeriod && (extraTimeClockUnavailable || !periodReached);
                    const minimumSeconds = getMinimumClockCorrectionSeconds(match, period);
                    const belowMinimum = clockValues[key] < minimumSeconds;
                    const original = match.clock.periodElapsedSecondsByPeriod[key];
                    const changed = clockValues[key] !== original;
                    return (
                      <label
                        key={key}
                        className={`grid gap-1 rounded-xl border p-3 text-xs transition ${belowMinimum ? "border-danger/50 bg-danger/5" : changed ? t.cardOn : t.cardOff}`}
                      >
                        <span>{label}</span>
                        <span className="font-display text-xl tabular-nums text-fg">
                          {mmss(clockValues[key])}
                        </span>
                        <Input
                          className={t.input}
                          type="number"
                          min={minimumSeconds}
                          step={1}
                          value={clockValues[key]}
                          disabled={saving || !clockStopped || unavailable}
                          onChange={(event) =>
                            setClockValues((current) => ({
                              ...current,
                              [key]: Number(event.target.value),
                            }))
                          }
                        />
                        <span className="font-normal text-muted">
                          {unavailable
                            ? (extraTimeClockUnavailable ? "Extra Time is not available for this fixture." : "This Extra Time period has not been reached yet.")
                            : belowMinimum
                              ? `Minimum allowed: ${mmss(minimumSeconds)} (${minimumSeconds}s).`
                              : changed
                                ? `Was ${mmss(original)} (${original}s)`
                                : "seconds · unchanged"}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {invalidClock ? (
                  <p className="text-xs text-danger">
                    Elapsed-time values must be non-negative whole numbers of
                    seconds.
                  </p>
                ) : null}
                {clockCorrectionInvalid ? (
                  <p role="alert" className="text-xs text-danger">
                    {clockCorrectionViolations.map(({ reason }) => reason).join(" ")}
                  </p>
                ) : null}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  {reasonField(
                    clockReason,
                    setClockReason,
                    "Why is the stored elapsed time wrong?",
                    saving || !clockStopped,
                  )}
                  <Button
                    size="sm"
                    disabled={
                      saving ||
                      !clockStopped ||
                      invalidClock ||
                      clockCorrectionInvalid ||
                      !clockChanged ||
                      clockReason.trim().length < 3
                    }
                    onClick={() => void submitClock()}
                  >
                    {saving ? "Saving…" : "Correct clock"}
                  </Button>
                </div>
              </>
            ) : null}

            {activeTab === "phase" ? (
              <>
                <div className={`rounded-xl border p-3 text-xs leading-relaxed ${t.note}`}>
                  <p className="font-semibold">Phase Correction undoes an incorrect or accidental phase advance.</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    <li>Only phases earlier than the currently saved phase are offered. The current phase and all later phases are excluded.</li>
                    <li>A rollback is blocked while any goal or card remains recorded in a period after the selected phase. Delete or correct that event first.</li>
                    <li>Later-period elapsed time by itself does not block a rollback. When the correction is saved, elapsed time for every period after the selected phase is reset to <strong>00:00</strong> automatically. Earlier and completed-period times are preserved.</li>
                    <li>The clock remains stopped after the correction. Resume it when play is ready to continue in the corrected phase.</li>
                    <li>To move forward during a match, use the normal controls in <strong>Match Phases &amp; Clock</strong>.</li>
                  </ul>
                </div>
                {phaseOptions.length === 0 ? (
                  <p className={`rounded-lg border px-3 py-2 text-xs ${t.note}`}>
                    There is no earlier phase to show from the current phase. Use the normal Match Phases &amp; Clock controls for forward progression.
                  </p>
                ) : (
                  <>
                    {!clockStopped ? (
                      <p className={`rounded-lg border px-3 py-1.5 text-xs ${t.note}`}>
                        Phase Correction is available only while the Match clock is stopped.
                      </p>
                    ) : null}
                    <label className="grid gap-1 text-xs sm:max-w-xs">
                      Roll back to phase
                      <select
                        className={fieldClass("accent")}
                        value={selectedCorrectionPhase ?? ""}
                        disabled={saving || !clockStopped}
                        onChange={(event) => {
                          const selected = phaseOptions.find(option => option.phase === event.target.value && option.eligible);
                          setPhase(selected?.phase ?? null);
                        }}
                      >
                        <option value="">Choose an earlier phase</option>
                        {phaseOptions.map((option) => (
                          <option
                            key={option.phase}
                            value={option.phase}
                            disabled={!option.eligible}
                            title={option.reason ?? undefined}
                          >
                            {PHASE_LABEL[option.phase]}{option.eligible ? "" : " — Unavailable"}
                          </option>
                        ))}
                      </select>
                    </label>
                    {phaseOptions.some(option => !option.eligible) ? (
                      <ul className="grid gap-1 rounded-lg border border-line bg-glass px-3 py-2 text-xs text-muted">
                        {phaseOptions.filter(option => !option.eligible).map(option => (
                          <li key={option.phase}>
                            <span className="font-semibold text-fg">{PHASE_LABEL[option.phase]}:</span> {option.reason}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                      {reasonField(
                        phaseReason,
                        setPhaseReason,
                        "Why must the current phase be rolled back?",
                        saving || !clockStopped,
                      )}
                      <Button
                        size="sm"
                        disabled={
                          saving ||
                          !clockStopped ||
                          !selectedCorrectionPhase ||
                          phaseReason.trim().length < 3
                        }
                        onClick={() => void submitPhase()}
                      >
                        {saving ? "Saving…" : "Correct phase"}
                      </Button>
                    </div>
                  </>
                )}
              </>
            ) : null}
          </div>

    </CollapsibleSection>
  );
}
