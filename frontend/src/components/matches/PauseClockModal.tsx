
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import {
  ICONS,
  TONES,
  ToneGlassSection,
  ToneIcon,
  fieldClass,
  pillClass,
} from "@/components/ui/Tones";
import type { MatchPauseReason } from "@/types/seasonMatch.types";

export type PauseClockPayload = {
  reason: MatchPauseReason;
  details?: string;
};

const PAUSE_REASON_GROUPS: {
  label: string;
  options: { value: MatchPauseReason; label: string }[];
}[] = [
  {
    label: "Medical",
    options: [
      { value: "player_injury", label: "Player Injury" },
      { value: "serious_injury", label: "Serious Injury" },
      { value: "medical_emergency", label: "Medical Emergency" },
    ],
  },
  {
    label: "Weather & Ground",
    options: [
      { value: "heavy_rain", label: "Heavy Rain" },
      { value: "lightning_thunderstorm", label: "Lightning / Thunderstorm" },
      { value: "strong_wind", label: "Strong Wind" },
      { value: "poor_ground_conditions", label: "Poor Ground Conditions" },
      { value: "floodlight_failure", label: "Floodlight Failure" },
    ],
  },
  {
    label: "Players & Team Fights",
    options: [
      { value: "player_fight", label: "Player Fight" },
      { value: "fight_between_teams", label: "Fight Between Teams" },
      { value: "argument_between_players", label: "Argument Between Players" },
      {
        value: "fight_involving_substitutes_or_officials",
        label: "Fight Involving Substitutes or Officials",
      },
    ],
  },
  {
    label: "Referee Decisions & Disputes",
    options: [
      { value: "goal_controversy", label: "Goal Controversy" },
      { value: "offside_controversy", label: "Offside Controversy" },
      { value: "penalty_decision_dispute", label: "Penalty Decision Dispute" },
      { value: "referee_decision_dispute", label: "Referee Decision Dispute" },
    ],
  },
  {
    label: "Discipline & Security",
    options: [
      { value: "crowd_disturbance", label: "Crowd Disturbance" },
      {
        value: "spectator_entered_ground",
        label: "Spectator Entered the Ground",
      },
      { value: "security_issue", label: "Security Issue" },
    ],
  },
  {
    label: "Officials & Equipment",
    options: [
      { value: "referee_consultation", label: "Referee Consultation" },
      { value: "player_equipment_issue", label: "Player Equipment Issue" },
      { value: "goal_net_issue", label: "Goal / Net Issue" },
      { value: "technical_issue", label: "Technical Issue" },
    ],
  },
  {
    label: "Other",
    options: [{ value: "other", label: "Other Reason" }],
  },
];

const DETAILS_MAX = 500;

export function PauseClockModal({
  open,
  saving,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  saving: boolean;
  /** Error from the parent (e.g. failed API call) */
  error?: string;
  onClose: () => void;
  onSubmit: (payload: PauseClockPayload) => void | Promise<void>;
}) {
  const [reason, setReason] = useState<MatchPauseReason | "">("");
  const [details, setDetails] = useState("");
  const [validationError, setValidationError] = useState("");

  // Reset the form each time the modal is opened.
  useEffect(() => {
    if (open) {
      setReason("");
      setDetails("");
      setValidationError("");
    }
  }, [open]);

  const trimmed = details.trim();
  const isOther = reason === "other";

  const detailsInvalid = isOther
    ? trimmed.length < 3
    : trimmed.length > 0 && trimmed.length < 3;

  const selectedGroup = reason
    ? PAUSE_REASON_GROUPS.find((group) =>
        group.options.some((option) => option.value === reason),
      )
    : undefined;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!reason) {
      setValidationError("Please select a pause reason.");
      return;
    }

    if (detailsInvalid) {
      setValidationError(
        "Please describe the reason (at least 3 characters).",
      );
      return;
    }

    setValidationError("");

    await onSubmit({
      reason,
      ...(trimmed ? { details: trimmed } : {}),
    });
  };

  const shownError = validationError || error;

  return (
    <Modal
      open={open}
      title="Pause Match Clock"
      description="Choose why the referee has paused play. This reason and time are recorded in Match history."
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => void handleSubmit(event)}
      >
        {/* Clock notice */}
        <ToneGlassSection
          tone="gold"
          icon={<ToneIcon d={ICONS.clock} />}
          title="Clock will stop"
          description="Paused time is excluded when the clock resumes. Status and phase stay unchanged."
        />

        {/* Pause Reason */}
        <ToneGlassSection
          tone="info"
          icon={<ToneIcon d={ICONS.flag} />}
          title="Pause Reason"
          description="What stopped play?"
          aside={
            selectedGroup ? (
              <span className={pillClass("info")}>
                {selectedGroup.label}
              </span>
            ) : null
          }
        >
          <label className="grid gap-1.5 text-sm">
            Reason

            <select
              className={fieldClass(
                "info",
                "w-full backdrop-blur-md"
              )}
              value={reason}
              required
              onChange={(event) => {
                setReason(event.target.value as MatchPauseReason | "");
                setValidationError("");
              }}
            >
              <option
                value=""
                disabled
                className="bg-surface text-muted"
              >
                Select a pause reason
              </option>

              {PAUSE_REASON_GROUPS.map((group) => (
                <optgroup
                  key={group.label}
                  label={group.label}
                  className="bg-surface text-accent font-extrabold"
                >
                  {group.options.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      className="bg-surface text-fg font-normal"
                    >
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </ToneGlassSection>

        {/* Additional Details */}
        <ToneGlassSection
          tone="accent"
          icon={<ToneIcon d={ICONS.note} />}
          title="Additional details"
          description="A short note for the Match history."
          aside={
            <span className={pillClass(isOther ? "gold" : "success")}>
              {isOther ? "Required" : "Optional"}
            </span>
          }
        >
          <label className="grid gap-1.5 text-sm">
            Details

            <Textarea
              className={TONES.accent.input}
              required={isOther}
              minLength={isOther ? 3 : undefined}
              maxLength={DETAILS_MAX}
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              placeholder={
                isOther
                  ? "Please describe the reason."
                  : "Add a short explanation if needed."
              }
            />

            <span className="flex items-center justify-between gap-2 text-xs font-normal text-muted">
              <span>
                Add details if needed. A description is required for Other
                Reason.
              </span>

              <span className="tabular shrink-0 text-faint">
                {details.length}/{DETAILS_MAX}
              </span>
            </span>
          </label>
        </ToneGlassSection>

        {/* Errors */}
        {shownError ? (
          <p
            className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger backdrop-blur-md"
            role="alert"
          >
            {shownError}
          </p>
        ) : null}

        {/* Actions */}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button
            type="button"
            variant="surface"
            disabled={saving}
            onClick={onClose}
          >
            Back
          </Button>

          <Button
            type="submit"
            variant="primary"
            disabled={saving || !reason || detailsInvalid}
          >
            {saving ? "Saving…" : "Confirm"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
