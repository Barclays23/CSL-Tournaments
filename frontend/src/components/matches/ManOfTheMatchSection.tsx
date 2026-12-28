import { useState } from "react";
import { Award, Check, ChevronDown, Shield, Trophy } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { Asset } from "@/types/api.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { getAssetUrl } from "@/utils/getAssetUrl";

export interface ManOfTheMatchCandidate {
  playerId: string;
  playerName: string;
  profilePic: Asset | null;
  seasonTeamId: string;
  teamName: string;
  teamLogo: Asset | null;
  jerseyNo: number | null;
}

function TeamMark({ asset, size = "h-7 w-7" }: { asset: Asset | null; size?: string }) {
  const logoUrl = getAssetUrl(asset);
  return logoUrl ? (
    <img src={logoUrl} alt="" className={size + " shrink-0 rounded-lg bg-surface object-contain p-0.5"} />
  ) : (
    <span className={"inline-flex " + size + " shrink-0 items-center justify-center rounded-lg bg-surface text-muted"}>
      <Shield className="h-4 w-4" aria-hidden="true" />
    </span>
  );
}

export function ManOfTheMatchSection({
  match,
  adminMode,
  canManage,
  candidates,
  candidatesLoading,
  candidatesError,
  onSave,
  onRemove,
}: {
  match: SeasonMatch;
  adminMode: boolean;
  canManage: boolean;
  candidates: ManOfTheMatchCandidate[];
  candidatesLoading: boolean;
  candidatesError: string | null;
  onSave: (playerRef: string, seasonTeamRef: string) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const [selection, setSelection] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const currentPlayer = match.manOfTheMatch?.playerRef;
  const currentTeam = match.manOfTheMatch?.seasonTeamRef;
  const player = currentPlayer && typeof currentPlayer !== "string" ? currentPlayer : null;
  const team = currentTeam && typeof currentTeam !== "string" ? currentTeam : null;
  const currentKey = player && team ? player._id + ":" + team._id : "";
  const selectedKey = selection || currentKey;
  const selectedCandidate = candidates.find(
    (item) => item.playerId + ":" + item.seasonTeamId === selectedKey,
  );

  const groupsByTeam = new Map<string, {
    seasonTeamId: string;
    teamName: string;
    teamLogo: Asset | null;
    players: ManOfTheMatchCandidate[];
  }>();
  for (const candidate of candidates) {
    const group = groupsByTeam.get(candidate.seasonTeamId) ?? {
      seasonTeamId: candidate.seasonTeamId,
      teamName: candidate.teamName,
      teamLogo: candidate.teamLogo,
      players: [],
    };
    group.players.push(candidate);
    groupsByTeam.set(candidate.seasonTeamId, group);
  }
  const teamGroups = [...groupsByTeam.values()]
    .map((group) => ({
      ...group,
      players: [...group.players].sort((a, b) =>
        a.playerName.localeCompare(b.playerName, "en", { sensitivity: "base" }),
      ),
    }))
    .sort((a, b) => a.teamName.localeCompare(b.teamName, "en", { sensitivity: "base" }));

  const save = async () => {
    if (!selectedCandidate) return;
    setSaving(true);
    try {
      await onSave(selectedCandidate.playerId, selectedCandidate.seasonTeamId);
    } catch {
      // The page-level handler displays the API error toast.
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    setSaving(true);
    try {
      await onRemove();
      setSelection("");
      setPickerOpen(false);
    } catch {
      // The page-level handler displays the API error toast.
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-6 overflow-hidden rounded-3xl border border-gold/30 bg-glass shadow-glass backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gold/20 bg-gold/5 px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gold/15 text-gold">
            <Trophy className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-gold">Match honour</p>
            <h2 className="font-display text-2xl text-fg">Man of the Match</h2>
          </div>
        </div>
        <Badge tone={player ? "gold" : "neutral"}>{player ? "Awarded" : "Not announced"}</Badge>
      </div>

      <div className="grid gap-5 p-5 md:grid-cols-[minmax(0,1fr)_minmax(280px,0.9fr)] md:items-center">
        {player && team ? (
          <div className="flex min-w-0 items-center gap-4">
            <div className="rounded-full p-1 ring-2 ring-gold/40">
              <Avatar name={player.name} asset={player.profilePic} className="h-16 w-16" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-gold">Player of the Match</p>
              <Link to={adminMode ? "/admin/players/$playerId" : "/players/$playerId"} params={{ playerId: player._id }} className="mt-1 block truncate font-display text-xl text-fg hover:text-accent">
                {player.name}
              </Link>
              {team.team?._id ? (
                <Link to="/teams/$teamId" params={{ teamId: team.team._id }} className="mt-0.5 inline-flex items-center gap-2 text-sm text-muted hover:text-accent">
                  {team.team.logo?.url ? <img src={team.team.logo.url} alt="" className="h-5 w-5 rounded object-contain" /> : null}
                  {team.displayName}
                </Link>
              ) : <p className="mt-0.5 text-sm text-muted">{team.displayName}</p>}
              <p className="mt-1 text-[11px] text-muted">Recorded {new Date(match.manOfTheMatch!.awardedAt).toLocaleDateString()}</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-sm text-muted">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-muted">
              <Award className="h-5 w-5" aria-hidden="true" />
            </span>
            <p>The Man of the Match award has not been announced for this fixture yet.</p>
          </div>
        )}

        {canManage ? (
          <div className="space-y-3 rounded-2xl border border-line bg-surface/65 p-4">
            <div>
              <p className="text-sm font-semibold text-fg">{player ? "Update the award" : "Record the award"}</p>
              <p className="mt-1 text-xs text-muted">
                Choose from either team. Players are listed alphabetically within their own team.
              </p>
            </div>

            <div className="relative">
              <button
                type="button"
                aria-expanded={pickerOpen}
                aria-controls="man-of-the-match-player-options"
                onClick={() => setPickerOpen((open) => !open)}
                disabled={saving || candidatesLoading || !candidates.length}
                className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-glass-strong px-3 py-2 text-left outline-none transition hover:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {selectedCandidate ? (
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar name={selectedCandidate.playerName} asset={selectedCandidate.profilePic} className="h-11 w-11" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-fg">{selectedCandidate.playerName}</span>
                      <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted">
                        <TeamMark asset={selectedCandidate.teamLogo} size="h-5 w-5" />
                        <span className="truncate">{selectedCandidate.teamName}</span>
                        {selectedCandidate.jerseyNo ? <span className="shrink-0">· #{selectedCandidate.jerseyNo}</span> : null}
                      </span>
                    </span>
                  </span>
                ) : (
                  <span className="text-sm text-muted">
                    {candidatesLoading ? "Loading eligible players…" : "Select a player"}
                  </span>
                )}
                <ChevronDown className={"h-4 w-4 shrink-0 text-muted transition-transform " + (pickerOpen ? "rotate-180" : "")} aria-hidden="true" />
              </button>

              {pickerOpen ? (
                <div
                  id="man-of-the-match-player-options"
                  className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(26rem,65vh)] space-y-3 overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-2xl"
                >
                  {teamGroups.map((group) => (
                    <section key={group.seasonTeamId} aria-label={group.teamName}>
                      <div className="sticky top-0 z-10 flex items-center gap-2 rounded-xl border-b border-line bg-surface/95 px-3 py-2 backdrop-blur">
                        <TeamMark asset={group.teamLogo} size="h-8 w-8" />
                        <span className="min-w-0 flex-1 truncate text-xs font-bold uppercase tracking-wider text-fg">{group.teamName}</span>
                        <span className="shrink-0 text-[10px] text-muted">{group.players.length} {group.players.length === 1 ? "player" : "players"}</span>
                      </div>
                      <div className="space-y-1 pt-1">
                        {group.players.map((candidate) => {
                          const key = candidate.playerId + ":" + candidate.seasonTeamId;
                          const isSelected = selectedKey === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => {
                                setSelection(key);
                                setPickerOpen(false);
                              }}
                              className={
                                "flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition " +
                                (isSelected
                                  ? "border-accent/50 bg-accent/10"
                                  : "border-transparent hover:border-line hover:bg-glass")
                              }
                            >
                              <Avatar name={candidate.playerName} asset={candidate.profilePic} className="h-11 w-11 shrink-0" />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-fg">{candidate.playerName}</span>
                                <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted">
                                  <TeamMark asset={candidate.teamLogo} size="h-5 w-5" />
                                  <span className="truncate">{candidate.teamName}</span>
                                  {candidate.jerseyNo ? <span className="shrink-0">· #{candidate.jerseyNo}</span> : null}
                                </span>
                              </span>
                              {isSelected ? <Check className="h-4 w-4 shrink-0 text-accent" aria-label="Selected" /> : null}
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              ) : null}
            </div>

            {candidatesError ? <p className="text-xs text-danger">{candidatesError}</p> : null}
            {!candidatesLoading && !candidates.length ? <p className="text-xs text-muted">No eligible seasonal squad players were found for this fixture.</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void save()} disabled={saving || candidatesLoading || !selectedCandidate}>
                {saving ? "Saving…" : player ? "Update Man of the Match" : "Record Man of the Match"}
              </Button>
              {player ? <Button size="sm" variant="surface" disabled={saving} onClick={() => void remove()}>Remove award</Button> : null}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
