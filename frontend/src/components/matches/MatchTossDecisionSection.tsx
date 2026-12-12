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
  context: "match-play" | "committee";
  onMatchUpdated: (match: SeasonMatch) => void;
}

export function MatchTossDecisionSection({
  seasonId,
  match,
  isAdmin,
  context,
  onMatchUpdated,
}: MatchTossDecisionSectionProps) {
  const [winnerSeasonTeamRef, setWinnerSeasonTeamRef] = useState("");
  const [reason, setReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const home = readTeam(match.homeSeasonTeamRef, "Home");
  const away = readTeam(match.awaySeasonTeamRef, "Away");
  const homeId = refId(match.homeSeasonTeamRef);
  const awayId = refId(match.awaySeasonTeamRef);
  if (!isAdmin || match.stage === "group") return null;
  const pendingCommitteeResolution =
    (match.status === "cancelled" || match.status === "abandoned")
    && (!match.resolution || match.resolution.decision === "pending");
  const showForMatchPlay = context === "match-play" && match.status === "live";
  const showForCommittee = context === "committee" && pendingCommitteeResolution;
  if (!showForMatchPlay && !showForCommittee) return null;

  // The backend is the single source of truth for both phase-based Toss and
  // the committee override exposed from Match Resolution.
  const tossEligible = match.resolutionEligibility?.toss?.eligible ?? match.tossEligible === true;
  if (!tossEligible) return null;
  const winner = winnerSeasonTeamRef === refId(match.homeSeasonTeamRef)
    ? home
    : winnerSeasonTeamRef === refId(match.awaySeasonTeamRef)
      ? away
      : null;

  const requestConfirmation = () => {
    if (!winnerSeasonTeamRef) {
      setError("Select the team that won the Toss decision.");
      return;
    }
    if (reason.trim().length < 3) {
      setError("Enter the mandatory Toss decision reason (at least 3 characters).");
      return;
    }
    setError("");
    setConfirmOpen(true);
  };

  const submit = async () => {
    if (!winner || reason.trim().length < 3) return;
    setSaving(true);
    setError("");
    try {
      const response = await decideSeasonMatchByToss(seasonId, match._id, {
        winnerSeasonTeamRef,
        reason: reason.trim(),
      });
      onMatchUpdated(response.data);
      setConfirmOpen(false);
      setReason("");
      toast.success("Match decision recorded by Toss");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to save the Toss decision.";
      setError(message);
      setConfirmOpen(false);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-gold/35 bg-gold/5 p-4 sm:p-5" aria-label="Toss decision">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-fg">{showForCommittee ? "Toss — Committee Resolution" : "Decide match by Toss"}</p>
          <p className="mt-1 text-xs text-muted">
            {showForCommittee
              ? "The committee may resolve this pending knockout fixture by Toss. The recorded score, goals, cards and shootout record will be retained."
              : "All configured deciding phases are complete. The match score and completed shootout score, when used, must both remain tied."}
            {" "}Select the winner and record the reason.
          </p>
        </div>
        <span className="rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-gold">Toss eligible</span>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Button type="button" className="w-full" variant={winnerSeasonTeamRef === refId(match.homeSeasonTeamRef) ? "primary" : "surface"} onClick={() => { setWinnerSeasonTeamRef(refId(match.homeSeasonTeamRef) ?? ""); setError(""); }}>
          {home.name}
        </Button>
        <Button type="button" className="w-full" variant={winnerSeasonTeamRef === refId(match.awaySeasonTeamRef) ? "primary" : "surface"} onClick={() => { setWinnerSeasonTeamRef(refId(match.awaySeasonTeamRef) ?? ""); setError(""); }}>
          {away.name}
        </Button>
      </div>
      <div className="mt-3">
        <label className="grid gap-1.5 text-sm font-medium text-fg">Toss decision reason<Textarea value={reason} onChange={(event) => { setReason(event.target.value); setError(""); }} placeholder="Explain why the Toss decision was used..." rows={3} maxLength={200} /></label>
      </div>
      {error ? <p role="alert" className="mt-3 text-sm font-semibold text-danger">{error}</p> : null}
      <div className="mt-3 flex justify-end">
        <Button type="button" disabled={!winnerSeasonTeamRef || reason.trim().length < 3} onClick={requestConfirmation}>Review Toss Decision</Button>
      </div>
      <Modal open={confirmOpen} title="Confirm Toss Decision" description="This will complete the knockout match and record the selected team as the winner." onClose={() => !saving && setConfirmOpen(false)}>
        <div className="grid gap-4">
          <p className="text-sm text-muted">Winner: <strong className="text-fg">{winner?.name ?? "Not selected"}</strong></p>
          <p className="rounded-xl border border-line bg-glass p-3 text-sm text-fg">{reason.trim()}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="surface" disabled={saving} onClick={() => setConfirmOpen(false)}>Go back</Button>
            <Button type="button" disabled={saving || !winner} onClick={submit}>{saving ? "Saving..." : "Confirm Toss Winner"}</Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
