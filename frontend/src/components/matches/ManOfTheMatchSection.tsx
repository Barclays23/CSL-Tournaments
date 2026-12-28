import { useState } from "react";
import { Award, Trophy } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";

export interface ManOfTheMatchCandidate {
  playerId: string;
  playerName: string;
  profilePic: import("@/types/api.types").Asset | null;
  seasonTeamId: string;
  teamName: string;
  jerseyNo: number | null;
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
  const [saving, setSaving] = useState(false);
  const currentPlayer = match.manOfTheMatch?.playerRef;
  const currentTeam = match.manOfTheMatch?.seasonTeamRef;
  const player = currentPlayer && typeof currentPlayer !== "string" ? currentPlayer : null;
  const team = currentTeam && typeof currentTeam !== "string" ? currentTeam : null;
  const currentKey = player && team ? player._id + ":" + team._id : "";
  const selectedKey = selection || currentKey;
  const save = async () => {
    const candidate = candidates.find((item) => item.playerId + ":" + item.seasonTeamId === selectedKey);
    if (!candidate) return;
    setSaving(true);
    try {
      await onSave(candidate.playerId, candidate.seasonTeamId);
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
              <p className="mt-1 text-xs text-muted">Choose a player from either participating team. This option is available after the Match is completed.</p>
            </div>
            <Select value={selectedKey} onChange={(event) => setSelection(event.target.value)} disabled={saving || candidatesLoading}>
              <option value="">Select a player</option>
              {candidates.map((candidate) => (
                <option key={candidate.playerId + ":" + candidate.seasonTeamId} value={candidate.playerId + ":" + candidate.seasonTeamId}>
                  {candidate.playerName}{candidate.jerseyNo ? " · #" + candidate.jerseyNo : ""} · {candidate.teamName}
                </option>
              ))}
            </Select>
            {candidatesError ? <p className="text-xs text-danger">{candidatesError}</p> : null}
            {!candidatesLoading && !candidates.length ? <p className="text-xs text-muted">No eligible seasonal squad players were found for this fixture.</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void save()} disabled={saving || candidatesLoading || !candidates.some((item) => item.playerId + ":" + item.seasonTeamId === selectedKey)}>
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
