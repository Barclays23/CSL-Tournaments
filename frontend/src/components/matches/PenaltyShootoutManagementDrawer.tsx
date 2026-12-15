import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { ICONS, TONES, ToneHeader, ToneIcon, fieldClass } from "@/components/ui/Tones";
import type { Asset } from "@/types/api.types";
import {
  getNextShootoutTeamId,
  getShootoutKickFormError,
  getShootoutKickOrderError,
  type ShootoutKickOrderItem,
} from "@/utils/penaltyShootout";

type Team = { id: string; name: string; logo: Asset | null };
type Player = {
  id: string;
  name: string;
  seasonTeamId: string;
  profilePic: Asset | null;
  jerseyNo: number | null;
};
type KickResult = "scored" | "missed" | "saved";

const RESULT_OPTIONS: Array<{ value: KickResult; label: string; hint: string; tone: "success" | "gold" | "info" }> = [
  { value: "scored", label: "Scored", hint: "The kick resulted in a goal.", tone: "success" },
  { value: "missed", label: "Missed", hint: "The kick did not reach the goal.", tone: "gold" },
  { value: "saved", label: "Saved", hint: "The goalkeeper stopped the kick.", tone: "info" },
];

export function PenaltyShootoutManagementDrawer({
  open,
  onClose,
  editing,
  home,
  away,
  kickOrder,
  editingKickId,
  sequence,
  onSequenceChange,
  teamId,
  onTeamChange,
  playerId,
  onPlayerChange,
  result,
  onResultChange,
  reason,
  onReasonChange,
  players,
  playersLoading,
  saving,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  editing: boolean;
  home: Team;
  away: Team;
  kickOrder: ShootoutKickOrderItem[];
  editingKickId: string | null;
  sequence: number;
  onSequenceChange: (sequence: number) => void;
  teamId: string;
  onTeamChange: (id: string) => void;
  playerId: string;
  onPlayerChange: (id: string) => void;
  result: KickResult;
  onResultChange: (result: KickResult) => void;
  reason: string;
  onReasonChange: (reason: string) => void;
  players: Player[];
  playersLoading: boolean;
  saving: boolean;
  error?: string | null;
  onSubmit: () => void;
}) {
  const eligiblePlayers = players.filter((player) => player.seasonTeamId === teamId);
  const selectedTeam = teamId === away.id ? away : home;
  const nextTeamId = editing ? null : getNextShootoutTeamId(kickOrder, home.id, away.id);
  const validationError = getShootoutKickFormError({ teamId, playerId, editing, reason }, players);
  const orderError = getShootoutKickOrderError({
    kicks: kickOrder,
    homeTeamId: home.id,
    awayTeamId: away.id,
    teamId,
    editingKickId,
    sequence,
  });
  const canSave = !validationError && !orderError && !saving && !playersLoading;

  return (
    <Drawer
      open={open}
      title={editing ? "Edit Penalty Kick" : "Record Penalty Kick"}
      description="Record one kick at a time. The penalty shootout score is calculated automatically and stays separate from the match score."
      onClose={onClose}
    >
      <form className="grid gap-5" onSubmit={(event) => { event.preventDefault(); if (canSave) onSubmit(); }}>
        <section className={`grid gap-3 rounded-2xl border p-3 backdrop-blur-xl ${TONES.success.section}`}>
          <ToneHeader tone="success" icon={<ToneIcon d={ICONS.users} />} title="Kicking team" />
          <div className="grid grid-cols-2 gap-3">
            {[home, away].map((team) => {
              const selected = teamId === team.id;
              return (
                <button
                  key={team.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={!editing && nextTeamId !== null && nextTeamId !== team.id}
                  onClick={() => onTeamChange(team.id)}
                  className={`flex min-w-0 items-center gap-2 rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${selected ? `${TONES.success.cardOn} ring-1 ring-success/30` : TONES.success.cardOff}`}
                >
                  <Avatar name={team.name} asset={team.logo} className="h-9 w-9 shrink-0 rounded-lg" />
                  <span className="min-w-0">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted">{team.id === home.id ? "Home" : "Away"}</span>
                    <span className="block truncate text-xs font-semibold text-fg">{team.name}</span>
                  </span>
                  {selected ? <span className="ml-auto text-success" aria-hidden="true">✓</span> : null}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted">
            {editing
              ? "The selected team's kicks will be assigned to the same odd/even positions as the new kick number. The other team's kicks fill the remaining positions, preserving each team's order."
              : nextTeamId
                ? `The next kick must be taken by ${nextTeamId === home.id ? "the home team" : "the away team"} to keep the sequence alternating.`
                : "Choose the team that will take the first kick. The other team must take the next kick."}
          </p>
        </section>

        <section className={`grid gap-3 rounded-2xl border p-3 backdrop-blur-xl ${TONES.info.section}`}>
          <div className="flex items-center justify-between gap-2">
            <ToneHeader tone="info" icon={<ToneIcon d={ICONS.users} />} title="Kicking player" />
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES.info.pill}`}>{selectedTeam.name}</span>
          </div>
          <label className="grid gap-1 text-sm">
            Player
            <select
              required
              className={fieldClass("info")}
              value={playerId}
              onChange={(event) => onPlayerChange(event.target.value)}
            >
              <option value="">Select a player</option>
              {eligiblePlayers.map((player) => (
                <option key={player.id} value={player.id}>{player.name}{player.jerseyNo != null ? ` · #${player.jerseyNo}` : ""}</option>
              ))}
            </select>
          </label>
          <p className="text-xs text-muted">
            Only active players assigned to {selectedTeam.name} in this season are available.
          </p>
          {playersLoading ? (
            <p className="rounded-lg border border-dashed border-line p-3 text-center text-xs text-muted" role="status">Loading the season roster…</p>
          ) : !eligiblePlayers.length ? (
            <p className="rounded-lg border border-dashed border-line p-3 text-center text-xs text-muted">No eligible players are available for this team.</p>
          ) : null}
        </section>

        <section className={`grid gap-3 rounded-2xl border p-3 backdrop-blur-xl ${TONES.accent.section}`}>
          <ToneHeader tone="accent" icon={<ToneIcon d={ICONS.target} />} title="Kick result" />
          <div className="grid grid-cols-1 gap-2 @sm:grid-cols-3">
            {RESULT_OPTIONS.map((option) => {
              const tone = TONES[option.tone];
              const selected = result === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onResultChange(option.value)}
                  className={`rounded-xl border p-3 text-left transition ${selected ? `${tone.cardOn} ring-1 ring-current/20` : tone.cardOff}`}
                >
                  <span className={`block text-sm font-semibold ${tone.text}`}>{option.label}</span>
                  <span className="mt-1 block text-[11px] text-muted">{option.hint}</span>
                </button>
              );
            })}
          </div>
        </section>

        {editing ? (
          <section className={`grid gap-3 rounded-2xl border p-3 backdrop-blur-xl ${TONES.gold.section} ${TONES.gold.labels}`}>
            <label className="grid gap-1 text-sm">
              Kick number
              <input
                type="number"
                className={fieldClass("gold")}
                min={1}
                max={Math.max(1, kickOrder.length)}
                step={1}
                value={Number.isSafeInteger(sequence) ? sequence : ""}
                onChange={(event) => onSequenceChange(event.target.value === "" ? Number.NaN : event.target.valueAsNumber)}
              />
              <span className="text-xs text-muted">Changing this number reassigns both teams' kicks to alternating odd/even positions while preserving each team's internal order.</span>
            </label>
            <label className="grid gap-1 text-sm">
              Correction reason
              <textarea
                className={fieldClass("gold", "min-h-20 rounded-xl font-normal")}
                value={reason}
                onChange={(event) => onReasonChange(event.target.value)}
                maxLength={200}
                minLength={3}
                required
                placeholder="Explain why this penalty kick is being corrected."
              />
              <span className="text-xs text-muted">{reason.trim().length}/200 characters · Minimum 3</span>
            </label>
          </section>
        ) : null}

        {orderError ? <p className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger" role="alert">{orderError}</p> : null}
        {error ? <p className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger" role="alert">{error}</p> : null}

        <div className="flex gap-2 border-t border-line pt-4">
          <Button type="button" variant="surface" className="flex-1" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" className="flex-1" disabled={!canSave}>{saving ? "Saving…" : editing ? "Save changes" : "Save kick"}</Button>
        </div>
      </form>
    </Drawer>
  );
}
