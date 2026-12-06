import { useState } from "react";
import { Tabs } from "@/components/ui/Tabs";
import type { Tone } from "@/components/ui/Tones";
import { MatchAuditHistory } from "@/components/matches/MatchAuditHistory";
import { MatchDecidingRulesSection } from "@/components/matches/MatchDecidingRulesSection";
import { MatchEngineCorrectionSection } from "@/components/matches/MatchEngineCorrectionSection";
import { MatchResolutionHistory } from "@/components/matches/MatchResolutionHistory";
import { MatchStatusManager } from "@/components/matches/MatchStatusManager";
import { MatchResolutionSection } from "@/components/matches/MatchResolutionSection";
import type { Season } from "@/types/season.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";

type OperationsTab =
  | "status"
  | "corrections"
  | "resolution"
  | "rules"
  | "resolution_history"
  | "audit_history";

interface MatchOperationsPanelProps {
  seasonId: string;
  season: Season | undefined;
  match: SeasonMatch;
  isAdmin: boolean;
  onMatchUpdated: (match: SeasonMatch) => void;
}

export function MatchOperationsPanel({
  seasonId,
  season,
  match,
  isAdmin,
  onMatchUpdated,
}: MatchOperationsPanelProps) {
  const [activeTab, setActiveTab] = useState<OperationsTab>("status");

  // Same condition under which MatchResolutionSection renders (it returns null otherwise)
  const isInterrupted = match.status === "cancelled" || match.status === "abandoned";
  const showResolution = isInterrupted || Boolean(match.resolution);
  const showResolutionHistory = (match.resolutionHistory?.length ?? 0) > 0;

  const tabs: { value: OperationsTab; label: string; tone: Tone }[] = [
    { value: "status", label: "Status & Clock", tone: "success" },
    { value: "corrections", label: "Match Corrections", tone: "accent" },
  ];
  if (season) tabs.push({ value: "rules", label: "Deciding Rules", tone: "gold" });
  if (showResolution) tabs.push({ value: "resolution", label: "Match Resolution", tone: "info" });
  if (showResolutionHistory)
    tabs.push({ value: "resolution_history", label: "Resolution History", tone: "gold" });
  tabs.push({ value: "audit_history", label: "Audit History", tone: "primary" });

  // If the selected tab disappears (e.g. the match state changed), fall back to Status
  const current: OperationsTab = tabs.some((t) => t.value === activeTab)
    ? activeTab
    : "status";

  return (
    <>
      <div className="mt-4">
        <Tabs
          variant="switcher"
          ariaLabel="Match operations"
          tabs={tabs}
          value={current}
          onChange={(value) => setActiveTab(value as OperationsTab)}
        />
      </div>

      <div role="tabpanel" aria-label={tabs.find((t) => t.value === current)?.label}>
        {current === "status" ? (
          <MatchStatusManager
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "corrections" ? (
          <MatchEngineCorrectionSection
            key={`${match._id}:corrections:${match.updatedAt}`}
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}


        {current === "rules" && season ? (
          <MatchDecidingRulesSection
            key={`${match._id}:${match.updatedAt}`}
            seasonId={seasonId}
            season={season}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "resolution" ? (
          <MatchResolutionSection
            key={`${match._id}:resolution:${match.updatedAt}`}
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "audit_history" ? <MatchAuditHistory match={match} /> : null}

        {current === "resolution_history" ? <MatchResolutionHistory match={match} /> : null}
      </div>
    </>
  );
}