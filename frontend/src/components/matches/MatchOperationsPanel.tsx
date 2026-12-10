import { useState } from "react";
import { Tabs } from "@/components/ui/Tabs";
import type { Tone } from "@/components/ui/Tones";
import { MatchAuditHistory } from "@/components/matches/MatchAuditHistory";
import { MatchResultCorrectionSection } from "@/components/matches/MatchResultCorrectionSection";
import { MatchTieBreakingRulesSection } from "@/components/matches/MatchTieBreakingRulesSection";
import { MatchEngineCorrectionSection } from "@/components/matches/MatchEngineCorrectionSection";
import { MatchFixtureBanner } from "@/components/matches/MatchFixtureBanner";
import { MatchResolutionHistory } from "@/components/matches/MatchResolutionHistory";
import { MatchStatusManager } from "@/components/matches/MatchStatusManager";
import { MatchResolutionSection } from "@/components/matches/MatchResolutionSection";
import { MatchTossDecisionSection } from "@/components/matches/MatchTossDecisionSection";
import type { Season } from "@/types/season.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";

type OperationsTab =
  | "status&clock"
  | "live_corrections"
  | "completed_correction"
  | "tie_breaking_rules"
  | "match_resolution"
  | "resolution_history"
  | "audit_history";

interface MatchOperationsPanelProps {
  seasonId: string;
  season: Season | undefined;
  match: SeasonMatch;
  isAdmin: boolean;
  onMatchUpdated: (match: SeasonMatch) => void;
  onCorrectCompletedResult: () => void;
}

export function MatchOperationsPanel({
  seasonId,
  season,
  match,
  isAdmin,
  onMatchUpdated,
  onCorrectCompletedResult,
}: MatchOperationsPanelProps) {
  const [activeTab, setActiveTab] = useState<OperationsTab>("status&clock");

  const isInterrupted = match.status === "cancelled" || match.status === "abandoned";
  const showResolution = isInterrupted || Boolean(match.resolution);
  const showResolutionHistory = (match.resolutionHistory?.length ?? 0) > 0;

  // Same conditions under which MatchEngineCorrectionSection renders (it returns null otherwise)
  const canCorrectInterruptedAttempt =
    match.status === "abandoned" &&
    (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
  const showLiveCorrections =
    isAdmin &&
    (match.status === "live" || canCorrectInterruptedAttempt) &&
    Boolean(match.actualStartedAt);
  const showCompletedCorrection = isAdmin && match.status === "completed" && match.resolution?.decision !== "official_result" && !match.tossDecision;
  const tabs: { value: OperationsTab; label: string; tone: Tone }[] = [
    { value: "status&clock", label: "Status & Clock", tone: "success" },
  ];
  if (showResolution) tabs.push({ value: "match_resolution", label: "Match Resolution", tone: "info" });

  if (showLiveCorrections)
    tabs.push({ value: "live_corrections", label: "Live Match Corrections", tone: "accent" });
  if (showCompletedCorrection)
    tabs.push({ value: "completed_correction", label: "Completed Result Correction", tone: "gold" });
  if (season) tabs.push({ value: "tie_breaking_rules", label: "Tie-Breaking Rules", tone: "gold" });
  if (showResolutionHistory)
    tabs.push({ value: "resolution_history", label: "Resolution History", tone: "gold" });
  tabs.push({ value: "audit_history", label: "Audit History", tone: "primary" });

  // If the selected tab disappears (e.g. the match state changed), fall back to Status
  const current: OperationsTab = tabs.some((t) => t.value === activeTab)
    ? activeTab
    : "status&clock";

  return (
    <>
      <MatchFixtureBanner match={match} className="mt-4" />
      <MatchTossDecisionSection
        seasonId={seasonId}
        match={match}
        isAdmin={isAdmin}
        onMatchUpdated={onMatchUpdated}
      />
      {isAdmin && match.status === "completed" && match.tossDecision ? (
        <aside className="mt-3 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3 text-sm text-fg" role="status">
          <p className="font-semibold">Toss-decided result is protected</p>
          <p className="mt-1 text-muted">This match was decided by Toss. Ordinary score and goal-event correction is disabled so the recorded Toss winner cannot become inconsistent. A separate audited Toss-correction workflow is not currently available.</p>
        </aside>
      ) : null}

      <div className="mt-4">
        <Tabs
          variant="switcher"
          ariaLabel="Match Operations"
          tabs={tabs}
          value={current}
          onChange={(value) => setActiveTab(value as OperationsTab)}
        />
      </div>

      <div role="tabpanel" aria-label={tabs.find((t) => t.value === current)?.label}>
        {current === "status&clock" ? (
          <MatchStatusManager
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "live_corrections" ? (
          <MatchEngineCorrectionSection
            key={`${match._id}:corrections:${match.updatedAt}`}
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "completed_correction" ? (
          <MatchResultCorrectionSection
            className="mt-4"
            onCorrect={onCorrectCompletedResult}
          />
        ) : null}

        {current === "tie_breaking_rules" && season ? (
          <MatchTieBreakingRulesSection
            key={`${match._id}:${match.updatedAt}`}
            seasonId={seasonId}
            season={season}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "match_resolution" ? (
          <MatchResolutionSection
            key={`${match._id}:resolution:${match.updatedAt}`}
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "resolution_history" ? <MatchResolutionHistory match={match} /> : null}

        {current === "audit_history" ? <MatchAuditHistory match={match} /> : null}
      </div>
    </>
  );
}