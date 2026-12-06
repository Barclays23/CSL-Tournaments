import { MatchDecidingRulesSection } from "@/components/matches/MatchDecidingRulesSection";
import { MatchEngineCorrectionSection } from "@/components/matches/MatchEngineCorrectionSection";
import { MatchStatusManager } from "@/components/matches/MatchStatusManager";
import { MatchResolutionSection } from "@/components/matches/MatchResolutionSection";
import type { Season } from "@/types/season.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";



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
  return (
    <>
      <MatchEngineCorrectionSection
        key={`${match._id}:corrections:${match.updatedAt}`}
        seasonId={seasonId}
        match={match}
        isAdmin={isAdmin}
        onMatchUpdated={onMatchUpdated}
      />
      <MatchResolutionSection
        key={`${match._id}:resolution:${match.updatedAt}`}
        seasonId={seasonId}
        match={match}
        isAdmin={isAdmin}
        onMatchUpdated={onMatchUpdated}
      />
      {season ? (
        <MatchDecidingRulesSection
          key={`${match._id}:${match.updatedAt}`}
          seasonId={seasonId}
          season={season}
          match={match}
          isAdmin={isAdmin}
          onMatchUpdated={onMatchUpdated}
        />
      ) : null}
      <MatchStatusManager
        seasonId={seasonId}
        match={match}
        isAdmin={isAdmin}
        onMatchUpdated={onMatchUpdated}
      />
    </>
  );
}
