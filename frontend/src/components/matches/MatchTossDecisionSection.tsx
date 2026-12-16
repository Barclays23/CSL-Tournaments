import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { TossDecisionModal } from "@/components/matches/TossDecisionModal";
import { TossDecisionWithdrawalModal } from "@/components/matches/TossDecisionWithdrawalModal";
import { readTeam } from "@/components/matches/MatchTeamBadge";
import { refId } from "@/utils/refs";
import { canAttemptTossWithShootoutScoreMismatch } from "@/utils/matchTossActionAvailability";

interface MatchTossDecisionSectionProps {
  seasonId: string;
  match: SeasonMatch;
  isAdmin: boolean;
  presentation: "resolution-option" | "resolution-action" | "status-clock";
  selected?: boolean;
  onSelect?: () => void;
  onMatchUpdated: (match: SeasonMatch) => void;
}

export function MatchTossDecisionSection({
  seasonId,
  match,
  isAdmin,
  presentation,
  selected = false,
  onSelect,
  onMatchUpdated,
}: MatchTossDecisionSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  if (!isAdmin) return null;

  const pendingCommitteeResolution =
    (match.status === "cancelled" || match.status === "abandoned")
    && (!match.resolution || match.resolution.decision === "pending");
  const tossEligible = match.resolutionEligibility?.toss?.eligible ?? match.tossEligible === true;
  const canAttemptDespiteScoreMismatch = canAttemptTossWithShootoutScoreMismatch(match);
  const canOpenToss = tossEligible || canAttemptDespiteScoreMismatch;
  const unavailableReason = match.resolutionEligibility?.toss?.reason
    ?? (tossEligible
      ? null
      : "Toss eligibility details are not available. Refresh the match to retrieve the latest backend rules.");
  const eligibilityDescription = tossEligible
    ? pendingCommitteeResolution
      ? "The committee can resolve this pending knockout fixture by Toss. Recorded goals, cards and shootout data will be retained."
      : "Toss is available after every configured deciding phase is complete and the result remains tied."
    : canAttemptDespiteScoreMismatch
      ? `${unavailableReason} You can open the Toss form, but the backend will validate the score and reject the decision until the on-field score or aggregate is level.`
      : unavailableReason ?? "Toss is not available for the current match state.";

  if (presentation === "resolution-option") {
    return (
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        aria-disabled={!canOpenToss}
        disabled={!canOpenToss}
        title={unavailableReason ?? "Select Toss as the match decision"}
        onClick={onSelect}
        className={
          "group relative flex min-h-full w-full flex-col items-start gap-2 rounded-2xl border p-3.5 text-left backdrop-blur-md transition-all hover:-translate-y-0.5 " +
          (selected ? "border-gold/55 bg-gold/15 shadow-glass ring-1 ring-gold/30" : "border-gold/35 bg-gold/5 hover:bg-gold/10") +
          (!canOpenToss ? " cursor-not-allowed opacity-65" : "")
        }
      >
        <span className="flex w-full items-center justify-between">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 text-sm font-bold text-gold">T</span>
          <span className="flex items-center gap-2">
            <span className={"rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-wide " + (tossEligible ? "border-success/30 bg-success/10 text-success" : "border-line bg-surface text-muted")}>
              {tossEligible ? "Available" : canAttemptDespiteScoreMismatch ? "Backend check" : "Unavailable"}
            </span>
            <span className={"flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold " + (selected ? "border-gold bg-gold text-bg" : "border-line text-muted")}>
              {selected ? "✓" : ""}
            </span>
          </span>
        </span>
        <span className="text-sm font-semibold text-fg">Decide by Toss</span>
        <span className="text-xs leading-5 text-muted">{eligibilityDescription}</span>
      </button>
    );
  }

  if (presentation === "status-clock" && match.status === "completed" && match.tossDecision) {
    const homeId = refId(match.homeSeasonTeamRef);
    const winner = match.tossDecision.winnerSeasonTeamRef === homeId
      ? readTeam(match.homeSeasonTeamRef, "Home").name
      : readTeam(match.awaySeasonTeamRef, "Away").name;
    return (
      <>
        <section className="grid gap-3 rounded-xl border border-gold/30 bg-gold/5 p-3 sm:p-4" aria-label="Toss decision withdrawal">
          <div className="min-w-0">
            <p className="text-sm font-bold text-fg">Match decided by Toss</p>
            <p className="mt-1 text-xs text-muted">Recorded winner: {winner}. An administrator can withdraw an incorrect Toss decision and return the match to its saved pre-Toss state.</p>
          </div>
          <div className="flex justify-end">
            <Button type="button" variant="danger" onClick={() => setWithdrawModalOpen(true)}>
              Withdraw Toss Decision
            </Button>
          </div>
        </section>
        <TossDecisionWithdrawalModal
          seasonId={seasonId}
          match={match}
          open={withdrawModalOpen}
          onClose={() => setWithdrawModalOpen(false)}
          onMatchUpdated={onMatchUpdated}
        />
      </>
    );
  }

  return (
    <>
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/30 bg-gold/5 p-3 sm:p-4" aria-label="Toss decision">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-fg">Toss Decision</p>
          <p className="mt-1 text-xs text-muted">
            {tossEligible || canAttemptDespiteScoreMismatch
              ? eligibilityDescription
              : `Not available: ${eligibilityDescription}`}
          </p>
        </div>
        <Button
          type="button"
          variant="accent"
          disabled={!canOpenToss}
          title={unavailableReason ?? "Open the Toss decision form"}
          onClick={() => setModalOpen(true)}
        >
          {presentation === "status-clock" ? "Decide by Toss" : "Open Toss Decision"}
        </Button>
      </section>
      <TossDecisionModal
        seasonId={seasonId}
        match={match}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onMatchUpdated={onMatchUpdated}
      />
    </>
  );
}
