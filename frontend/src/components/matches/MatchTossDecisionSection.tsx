import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { decideSeasonMatchByToss } from "@/services/seasonMatchService";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { readTeam } from "@/components/matches/MatchTeamBadge";
import { refId } from "@/utils/refs";

interface MatchTossDecisionSectionProps {
  seasonId: string;
  match: SeasonMatch;
  isAdmin: boolean;
  presentation: "resolution-option" | "status-clock";
  onMatchUpdated: (match: SeasonMatch) => void;
}

export function MatchTossDecisionSection({
  seasonId,
  match,
  isAdmin,
  presentation,
  onMatchUpdated,
}: MatchTossDecisionSectionProps) {
  const [winnerSeasonTeamRef, setWinnerSeasonTeamRef] = useState("");
  const [reason, setReason] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const home = readTeam(match.homeSeasonTeamRef, "Home");
  const away = readTeam(match.awaySeasonTeamRef, "Away");
  const homeId = refId(match.homeSeasonTeamRef);
  const awayId = refId(match.awaySeasonTeamRef);
  const pendingCommitteeResolution =
    (match.status === "cancelled" || match.status === "abandoned")
    && (!match.resolution || match.resolution.decision === "pending");

  // The backend remains the source of truth for availability. Keep the option
  // visible when unavailable so administrators can understand why it is disabled.
  const tossEligible = match.resolutionEligibility?.toss?.eligible ?? match.tossEligible === true;
  const unavailableReason = match.resolutionEligibility?.toss?.reason
    ?? (tossEligible
      ? null
      : "Toss eligibility details are not available. Refresh the match to retrieve the latest backend rules.");
  const eligibilityDescription = tossEligible
    ? pendingCommitteeResolution
      ? "The committee can resolve this pending knockout fixture by Toss. The recorded goals, cards and shootout data will be retained."
      : "Toss is available after the configured deciding phases are complete and the result remains tied."
    : unavailableReason ?? "Toss is not available for the current match state.";

  const winner = winnerSeasonTeamRef === homeId
    ? home
    : winnerSeasonTeamRef === awayId
      ? away
      : null;

  if (!isAdmin) return null;

  const openForm = () => {
    setWinnerSeasonTeamRef("");
    setReason("");
    setError("");
    setConfirming(false);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setConfirming(false);
    setError("");
  };

  const reviewDecision = () => {
    if (!tossEligible) return;
    if (!winnerSeasonTeamRef || (winnerSeasonTeamRef !== homeId && winnerSeasonTeamRef !== awayId)) {
      setError("Select one of the two participating teams as the Toss winner.");
      return;
    }
    if (reason.trim().length < 3 || reason.trim().length > 200) {
      setError("Enter the mandatory Toss decision reason (3–200 characters).");
      return;
    }
    setError("");
    setConfirming(true);
  };

  const submit = async () => {
    if (!winner || reason.trim().length < 3 || reason.trim().length > 200 || !tossEligible) return;
    setSaving(true);
    setError("");
    try {
      const response = await decideSeasonMatchByToss(seasonId, match._id, {
        winnerSeasonTeamRef,
        reason: reason.trim(),
      });
      onMatchUpdated(response.data);
      setFormOpen(false);
      setConfirming(false);
      setWinnerSeasonTeamRef("");
      setReason("");
      toast.success("Match decision recorded by Toss");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to save the Toss decision.";
      setError(message);
      setConfirming(false);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const formModal = (
    <Modal
      open={formOpen}
      title={confirming ? "Confirm Toss Decision" : "Toss Decision"}
      description={confirming
        ? "Confirm the selected team and the recorded reason. This will complete the knockout match."
        : eligibilityDescription}
      onClose={closeForm}
    >
      <div className="grid gap-4">
        {confirming ? (
          <>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-xl border border-line bg-glass p-3">
              <p className="text-center text-sm font-semibold text-fg">{home.name}</p>
              <span className="text-xs font-bold uppercase text-muted">VS</span>
              <p className="text-center text-sm font-semibold text-fg">{away.name}</p>
            </div>
            <p className="text-sm text-muted">
              Toss winner: <strong className="text-fg">{winner?.name ?? "Not selected"}</strong>
            </p>
            <p className="rounded-xl border border-line bg-glass p-3 text-sm text-fg">{reason.trim()}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="surface" disabled={saving} onClick={() => setConfirming(false)}>
                Back to Form
              </Button>
              <Button type="button" disabled={saving || !winner} onClick={() => void submit()}>
                {saving ? "Saving..." : "Confirm Toss Winner"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="button"
                className="w-full"
                variant={winnerSeasonTeamRef === homeId ? "primary" : "surface"}
                aria-pressed={winnerSeasonTeamRef === homeId}
                onClick={() => { setWinnerSeasonTeamRef(homeId ?? ""); setError(""); }}
              >
                {home.name}
              </Button>
              <Button
                type="button"
                className="w-full"
                variant={winnerSeasonTeamRef === awayId ? "primary" : "surface"}
                aria-pressed={winnerSeasonTeamRef === awayId}
                onClick={() => { setWinnerSeasonTeamRef(awayId ?? ""); setError(""); }}
              >
                {away.name}
              </Button>
            </div>
            <label className="grid gap-1.5 text-sm font-medium text-fg">
              Toss decision reason
              <Textarea
                value={reason}
                onChange={(event) => { setReason(event.target.value); setError(""); }}
                placeholder="Explain why the Toss decision was used..."
                rows={3}
                minLength={3}
                maxLength={200}
              />
            </label>
            {error ? <p role="alert" className="text-sm font-semibold text-danger">{error}</p> : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="surface" disabled={saving} onClick={closeForm}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!winnerSeasonTeamRef || reason.trim().length < 3 || reason.trim().length > 200 || saving}
                onClick={reviewDecision}
              >
                Review Toss Decision
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );

  if (presentation === "resolution-option") {
    return (
      <>
        <button
          type="button"
          disabled={!tossEligible}
          title={unavailableReason ?? "Open the Toss decision form"}
          onClick={openForm}
          className={
            "group relative flex min-h-full w-full flex-col items-start gap-2 rounded-2xl border p-3.5 text-left backdrop-blur-md transition-all " +
            (tossEligible
              ? "border-gold/40 bg-gold/10 hover:-translate-y-0.5 hover:bg-gold/15"
              : "cursor-not-allowed border-line bg-glass opacity-65")
          }
        >
          <span className="flex w-full items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 text-sm font-bold text-gold">
              T
            </span>
            <span className={
              "rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-wide " +
              (tossEligible ? "border-success/30 bg-success/10 text-success" : "border-line bg-surface text-muted")
            }>
              {tossEligible ? "Available" : "Unavailable"}
            </span>
          </span>
          <span className="text-sm font-semibold text-fg">Decide by Toss</span>
          <span className="text-xs leading-5 text-muted">{eligibilityDescription}</span>
        </button>
        {formModal}
      </>
    );
  }

  return (
    <>
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/30 bg-gold/5 p-3 sm:p-4" aria-label="Toss decision">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-fg">Toss Decision</p>
          <p className="mt-1 text-xs text-muted">
            {tossEligible ? eligibilityDescription : `Not available: ${eligibilityDescription}`}
          </p>
        </div>
        <Button
          type="button"
          variant="accent"
          disabled={!tossEligible}
          title={unavailableReason ?? "Open the Toss decision form"}
          onClick={openForm}
        >
          Decide by Toss
        </Button>
      </section>
      {formModal}
    </>
  );
}
