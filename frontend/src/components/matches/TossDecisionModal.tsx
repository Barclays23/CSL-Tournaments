import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { decideSeasonMatchByToss } from "@/services/seasonMatchService";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { readTeam, TeamBadge } from "@/components/matches/MatchTeamBadge";
import { refId } from "@/utils/refs";
import { canAttemptTossWithShootoutScoreMismatch } from "@/utils/matchTossActionAvailability";

interface TossDecisionModalProps {
  seasonId: string;
  match: SeasonMatch;
  open: boolean;
  onClose: () => void;
  onMatchUpdated: (match: SeasonMatch) => void;
}

export function TossDecisionModal({
  seasonId,
  match,
  open,
  onClose,
  onMatchUpdated,
}: TossDecisionModalProps) {
  const [winnerSeasonTeamRef, setWinnerSeasonTeamRef] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const home = readTeam(match.homeSeasonTeamRef, "Home");
  const away = readTeam(match.awaySeasonTeamRef, "Away");
  const homeId = refId(match.homeSeasonTeamRef);
  const awayId = refId(match.awaySeasonTeamRef);
  const winner = winnerSeasonTeamRef === homeId
    ? home
    : winnerSeasonTeamRef === awayId
      ? away
      : null;
  const tossEligible = match.resolutionEligibility?.toss?.eligible ?? match.tossEligible === true;
  const canOpenToss = tossEligible || canAttemptTossWithShootoutScoreMismatch(match);
  const unavailableReason = match.resolutionEligibility?.toss?.reason
    ?? "Toss eligibility details are not available. Refresh the match to retrieve the latest rules.";

  const close = () => {
    if (saving) return;
    setWinnerSeasonTeamRef("");
    setReason("");
    setConfirming(false);
    setError("");
    onClose();
  };

  const reviewDecision = () => {
    if (!canOpenToss) {
      setError(unavailableReason);
      return;
    }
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
    if (!winner || reason.trim().length < 3 || reason.trim().length > 200 || !canOpenToss) return;
    setSaving(true);
    setError("");
    try {
      const response = await decideSeasonMatchByToss(seasonId, match._id, {
        winnerSeasonTeamRef,
        reason: reason.trim(),
      });
      onMatchUpdated(response.data);
      toast.success("Match decision recorded by Toss");
      setWinnerSeasonTeamRef("");
      setReason("");
      setConfirming(false);
      onClose();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to save the Toss decision.";
      setError(message);
      setConfirming(false);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={confirming ? "Confirm Toss Decision" : "Toss Decision"}
      description={confirming
        ? "Review the selected winner and official reason before recording the final match decision."
        : "A decisive knockout moment. Select the team awarded the match and record why the Toss was required."}
      onClose={close}
    >
      <div className="grid gap-4">
        <section className="relative overflow-hidden rounded-2xl border border-gold/35 bg-linear-to-br from-gold/12 via-glass to-accent/10 p-4 sm:p-5">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,color-mix(in_oklab,var(--csl-gold)_18%,transparent),transparent_65%)]" />
          <div className="relative grid gap-4">
            <div className="text-center">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-gold">Knockout · Deciding Moment</p>
              <p className="mt-1 font-display text-lg text-fg">The match winner</p>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4">
              <div className="grid min-w-0 justify-items-center gap-2 text-center">
                <TeamBadge name={home.name} logo={home.logo} tone="gold" size="lg" />
                <p className="max-w-full wrap-break-word text-xs font-bold text-fg sm:text-sm">{home.name}</p>
                <span className="text-[9px] font-semibold uppercase tracking-wider text-muted">Home</span>
              </div>
              <span className="rounded-full border border-gold/30 bg-surface/70 px-3 py-1 font-display text-xs font-bold tracking-widest text-gold">VS</span>
              <div className="grid min-w-0 justify-items-center gap-2 text-center">
                <TeamBadge name={away.name} logo={away.logo} tone="gold" size="lg" />
                <p className="max-w-full wrap-break-word text-xs font-bold text-fg sm:text-sm">{away.name}</p>
                <span className="text-[9px] font-semibold uppercase tracking-wider text-muted">Away</span>
              </div>
            </div>
          </div>
        </section>

        {!tossEligible ? (
          <p role="alert" className="rounded-xl border border-warning/35 bg-warning/10 p-3 text-sm text-warning">
            {canOpenToss
              ? `${unavailableReason} The Toss request can still be submitted so the backend can enforce this rule and return its validation message.`
              : `Toss is not available yet. ${unavailableReason}`}
          </p>
        ) : null}

        {confirming ? (
          <>
            <section className="grid gap-3 rounded-2xl border border-success/30 bg-success/5 p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-success">Selected match winner</p>
              <div className="flex items-center gap-3">
                <TeamBadge name={winner?.name ?? "Winner"} logo={winner?.logo} tone="success" size="lg" />
                <div className="min-w-0">
                  <p className="font-display text-xl text-fg">{winner?.name ?? "Not selected"}</p>
                  <p className="text-xs text-muted">Awarded the match by Toss</p>
                </div>
              </div>
              <div className="border-t border-success/20 pt-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">Official decision reason</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-fg">{reason.trim()}</p>
              </div>
            </section>
            {error ? <p role="alert" className="text-sm font-semibold text-danger">{error}</p> : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="surface" disabled={saving} onClick={() => setConfirming(false)}>
                Back to Selection
              </Button>
              <Button type="button" disabled={saving || !winner || !canOpenToss} onClick={() => void submit()}>
                {saving ? "Recording Decision…" : "Confirm Match Winner"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <fieldset className="grid gap-2">
              <legend className="text-sm font-semibold text-fg">1. Select the Toss winner</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={!canOpenToss}
                  aria-pressed={winnerSeasonTeamRef === homeId}
                  onClick={() => { setWinnerSeasonTeamRef(homeId ?? ""); setError(""); }}
                  className={"flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition-all " + (winnerSeasonTeamRef === homeId ? "border-gold/60 bg-gold/12 ring-1 ring-gold/30" : "border-line bg-glass hover:border-gold/35") + (!tossEligible ? " cursor-not-allowed opacity-60" : "")}
                >
                  <TeamBadge name={home.name} logo={home.logo} tone={winnerSeasonTeamRef === homeId ? "gold" : "primary"} size="lg" />
                  <span className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Home Team</span>
                    <span className="block wrap-break-word text-sm font-bold text-fg">{home.name}</span>
                  </span>
                  <span className="ml-auto text-gold" aria-hidden="true">{winnerSeasonTeamRef === homeId ? "✓" : "○"}</span>
                </button>
                <button
                  type="button"
                  disabled={!canOpenToss}
                  aria-pressed={winnerSeasonTeamRef === awayId}
                  onClick={() => { setWinnerSeasonTeamRef(awayId ?? ""); setError(""); }}
                  className={"flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition-all " + (winnerSeasonTeamRef === awayId ? "border-gold/60 bg-gold/12 ring-1 ring-gold/30" : "border-line bg-glass hover:border-gold/35") + (!tossEligible ? " cursor-not-allowed opacity-60" : "")}
                >
                  <TeamBadge name={away.name} logo={away.logo} tone={winnerSeasonTeamRef === awayId ? "gold" : "info"} size="lg" />
                  <span className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Away Team</span>
                    <span className="block wrap-break-word text-sm font-bold text-fg">{away.name}</span>
                  </span>
                  <span className="ml-auto text-gold" aria-hidden="true">{winnerSeasonTeamRef === awayId ? "✓" : "○"}</span>
                </button>
              </div>
            </fieldset>

            <label className="grid gap-1.5 text-sm font-semibold text-fg">
              2. Official Toss decision reason
              <Textarea
                value={reason}
                onChange={event => { setReason(event.target.value); setError(""); }}
                placeholder="Explain why the match winner had to be decided by Toss..."
                rows={3}
                minLength={3}
                maxLength={200}
              />
              <span className="text-right text-[10px] font-medium text-muted">{reason.trim().length}/200 characters</span>
            </label>
            {error ? <p role="alert" className="text-sm font-semibold text-danger">{error}</p> : null}
            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
              <Button type="button" variant="surface" disabled={saving} onClick={close}>Cancel</Button>
              <Button
                type="button"
                disabled={!canOpenToss || !winnerSeasonTeamRef || reason.trim().length < 3 || reason.trim().length > 200 || saving}
                onClick={reviewDecision}
              >
                Review Decision
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
