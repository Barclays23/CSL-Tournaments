import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { withdrawSeasonMatchTossDecision } from "@/services/seasonMatchService";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { readTeam } from "@/components/matches/MatchTeamBadge";
import { refId } from "@/utils/refs";

interface TossDecisionWithdrawalModalProps {
  seasonId: string;
  match: SeasonMatch;
  open: boolean;
  onClose: () => void;
  onMatchUpdated: (match: SeasonMatch) => void;
}

export function TossDecisionWithdrawalModal({
  seasonId,
  match,
  open,
  onClose,
  onMatchUpdated,
}: TossDecisionWithdrawalModalProps) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!match.tossDecision) return null;
  const winner = match.tossDecision.winnerSeasonTeamRef === refId(match.homeSeasonTeamRef)
    ? readTeam(match.homeSeasonTeamRef, "Home").name
    : readTeam(match.awaySeasonTeamRef, "Away").name;

  const close = () => {
    if (saving) return;
    setReason("");
    setError("");
    onClose();
  };

  const submit = async () => {
    const normalizedReason = reason.trim();
    if (normalizedReason.length < 3 || normalizedReason.length > 200) {
      setError("Enter a mandatory withdrawal reason between 3 and 200 characters.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await withdrawSeasonMatchTossDecision(seasonId, match._id, {
        reason: normalizedReason,
      });
      onMatchUpdated(response.data);
      toast.success("Toss decision withdrawn. The previous match state has been restored.");
      setReason("");
      onClose();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to withdraw the Toss decision.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Withdraw Toss Decision"
      description="Use this only when the recorded Toss winner or decision was incorrect."
      onClose={close}
    >
      <div className="grid gap-4">
        <section className="rounded-xl border border-warning/35 bg-warning/10 p-3">
          <p className="text-sm font-bold text-fg">The current Toss winner is {winner}.</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Withdrawing restores the match status, phase, clock and any committee resolution saved before the Toss. The recorded goals, cards and shootout data are retained. The losing team's Toss-based elimination is reversed when its participation history is unchanged.
          </p>
          <p className="mt-2 text-xs font-semibold text-warning">
            Withdrawal is blocked when a later knockout fixture or Final award already depends on this result.
          </p>
        </section>

        <div className="grid gap-1.5">
          <label htmlFor="toss-withdrawal-reason" className="text-sm font-semibold text-fg">
            Withdrawal reason
          </label>
          <Textarea
            id="toss-withdrawal-reason"
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              setError("");
            }}
            placeholder="Explain why this Toss decision is being withdrawn..."
            rows={4}
            minLength={3}
            maxLength={200}
          />
          <span className="text-right text-[10px] font-medium text-muted">
            {reason.trim().length}/200 characters
          </span>
        </div>

        {error ? (
          <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
          <Button type="button" variant="surface" disabled={saving} onClick={close}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={saving || reason.trim().length < 3 || reason.trim().length > 200}
            onClick={() => void submit()}
          >
            {saving ? "Withdrawing..." : "Confirm Withdrawal"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
