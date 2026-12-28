import { useMemo, useState } from "react";
import {
  Award,
  Calendar,
  Check,
  Pencil,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { Asset } from "@/types/api.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { TONES, fieldClass, pillClass } from "@/components/ui/Tones";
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

export interface ManOfTheMatchSectionProps {
  match: SeasonMatch;
  adminMode: boolean;
  canManage: boolean;
  candidates: ManOfTheMatchCandidate[];
  candidatesLoading: boolean;
  candidatesError: string | null;
  onSave: (playerRef: string, seasonTeamRef: string) => Promise<void>;
  onRemove: () => Promise<void>;
}

interface TeamTab {
  seasonTeamId: string;
  teamName: string;
  teamLogo: Asset | null;
  count: number;
}

interface AwardedPlayer {
  _id: string;
  name: string;
  profilePic?: Asset | null;
}

interface AwardedTeam {
  _id: string;
  displayName: string;
  team?: {
    _id: string;
    logo?: Asset | null;
  } | null;
}

const GOLD = TONES.gold;
const ALL_TEAMS_TAB = "ALL";

function buildCandidateKey(playerId: string, seasonTeamId: string): string {
  return `${playerId}:${seasonTeamId}`;
}

function buildTeamTabs(candidates: readonly ManOfTheMatchCandidate[]): TeamTab[] {
  const map = new Map<string, TeamTab>();

  for (const candidate of candidates) {
    const existing = map.get(candidate.seasonTeamId);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(candidate.seasonTeamId, {
        seasonTeamId: candidate.seasonTeamId,
        teamName: candidate.teamName,
        teamLogo: candidate.teamLogo,
        count: 1,
      });
    }
  }

  return [...map.values()].sort((a, b) =>
    a.teamName.localeCompare(b.teamName, "en", { sensitivity: "base" }),
  );
}

function filterCandidates(
  candidates: readonly ManOfTheMatchCandidate[],
  activeTeamId: string,
  searchQuery: string,
): ManOfTheMatchCandidate[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  return candidates
    .filter((candidate) => {
      if (activeTeamId !== ALL_TEAMS_TAB && candidate.seasonTeamId !== activeTeamId) {
        return false;
      }
      if (!normalizedQuery) return true;

      const matchesName = candidate.playerName.toLowerCase().includes(normalizedQuery);
      const matchesTeam = candidate.teamName.toLowerCase().includes(normalizedQuery);
      const matchesJersey =
        candidate.jerseyNo !== null && String(candidate.jerseyNo).includes(normalizedQuery);

      return matchesName || matchesTeam || matchesJersey;
    })
    .sort((a, b) =>
      a.playerName.localeCompare(b.playerName, "en", { sensitivity: "base" }),
    );
}

function formatAwardedDate(value: string | Date | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;

  return parsed.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

interface TeamMarkProps {
  asset: Asset | null | undefined;
  size?: string;
}

function TeamMark({ asset, size = "h-6 w-6" }: TeamMarkProps) {
  const logoUrl = getAssetUrl(asset ?? null);
  return logoUrl ? (
    <img
      src={logoUrl}
      alt=""
      className={`${size} shrink-0 rounded-lg border border-line bg-surface object-contain p-0.5`}
    />
  ) : (
    <span
      className={`inline-flex ${size} shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-muted`}
    >
      <Shield className="h-3.5 w-3.5" aria-hidden="true" />
    </span>
  );
}

interface AwardedPlayerShowcaseProps {
  player: AwardedPlayer;
  team: AwardedTeam;
  awardedAt: string | Date | undefined;
  jerseyNo: number | null;
  adminMode: boolean;
  canManage: boolean;
  pickerOpen: boolean;
  saving: boolean;
  onTogglePicker: () => void;
  onRemove: () => void;
}

function AwardedPlayerShowcase({
  player,
  team,
  awardedAt,
  jerseyNo,
  adminMode,
  canManage,
  pickerOpen,
  saving,
  onTogglePicker,
  onRemove,
}: AwardedPlayerShowcaseProps) {
  const formattedDate = formatAwardedDate(awardedAt);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border p-4 sm:p-5 ${GOLD.section}`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${GOLD.glow}`}
      />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
          <div className="relative w-fit shrink-0">
            <div className="rounded-full bg-gold/15 p-1.5 ring-2 ring-gold/50">
              <Avatar
                name={player.name}
                asset={player.profilePic ?? null}
                className="h-18 w-18 sm:h-20 sm:w-20"
              />
            </div>
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface bg-gold text-gold-fg shadow-glass"
            >
              <Trophy className="h-3.5 w-3.5" />
            </span>
          </div>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={pillClass("gold")}>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Player of the Match
              </span>
              {jerseyNo !== null ? (
                <span className="tabular inline-flex items-center rounded-full border border-line bg-surface/80 px-2.5 py-0.5 text-xs font-semibold text-muted">
                  #{jerseyNo}
                </span>
              ) : null}
            </div>

            <Link
              to={adminMode ? "/admin/players/$playerId" : "/players/$playerId"}
              params={{ playerId: player._id }}
              className="block truncate font-display text-2xl tracking-wide text-fg transition-colors hover:text-gold sm:text-3xl"
            >
              {player.name}
            </Link>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {team.team?._id ? (
                <Link
                  to="/teams/$teamId"
                  params={{ teamId: team.team._id }}
                  className="inline-flex min-w-0 items-center gap-2 rounded-xl border border-line bg-glass-strong px-2.5 py-1 text-sm font-medium text-fg transition-colors hover:border-gold/50 hover:text-gold"
                >
                  <TeamMark asset={team.team.logo} size="h-5 w-5" />
                  <span className="truncate">{team.displayName}</span>
                </Link>
              ) : (
                <span className="inline-flex min-w-0 items-center gap-2 rounded-xl border border-line bg-glass-strong px-2.5 py-1 text-sm font-medium text-muted">
                  <TeamMark asset={null} size="h-5 w-5" />
                  <span className="truncate">{team.displayName}</span>
                </span>
              )}

              {formattedDate ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-faint">
                  <Calendar className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
                  Awarded {formattedDate}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {canManage ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
            <Button size="sm" variant="surface" disabled={saving} onClick={onTogglePicker}>
              <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {pickerOpen ? "Close Picker" : "Change Player"}
            </Button>
            <Button size="sm" variant="surface" disabled={saving} onClick={onRemove}>
              <Trash2 className="mr-1.5 h-3.5 w-3.5 text-danger" aria-hidden="true" />
              Remove
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface InlineSquadPickerProps {
  candidates: readonly ManOfTheMatchCandidate[];
  selectedKey: string;
  currentAwardedKey: string;
  selectedCandidate: ManOfTheMatchCandidate | undefined;
  loading: boolean;
  error: string | null;
  saving: boolean;
  hasExistingAward: boolean;
  isUnchanged: boolean;
  onSelect: (key: string) => void;
  onSave: () => void;
  onCancel?: () => void;
}

function InlineSquadPicker({
  candidates,
  selectedKey,
  currentAwardedKey,
  selectedCandidate,
  loading,
  error,
  saving,
  hasExistingAward,
  isUnchanged,
  onSelect,
  onSave,
  onCancel,
}: InlineSquadPickerProps) {
  const [activeTeamId, setActiveTeamId] = useState<string>(ALL_TEAMS_TAB);
  const [search, setSearch] = useState("");

  const teamTabs = useMemo(() => buildTeamTabs(candidates), [candidates]);
  const filteredCandidates = useMemo(
    () => filterCandidates(candidates, activeTeamId, search),
    [candidates, activeTeamId, search],
  );

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-glass-strong p-4 sm:p-5">
      {/* Picker Header + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-fg">
            {hasExistingAward ? "Select a new Man of the Match" : "Select Man of the Match"}
          </p>
          <p className="text-xs text-muted">
            Filter by team or search by name or jersey number, then confirm below.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search player or #…"
            disabled={loading || candidates.length === 0}
            className={fieldClass("gold", "w-full pl-9 pr-8 py-1.5 text-xs")}
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted transition-colors hover:text-fg"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Team Filter Tabs */}
      {teamTabs.length > 0 ? (
        <div
          role="tablist"
          aria-label="Filter players by team"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTeamId === ALL_TEAMS_TAB}
            onClick={() => setActiveTeamId(ALL_TEAMS_TAB)}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
              activeTeamId === ALL_TEAMS_TAB ? GOLD.cardOn : GOLD.cardOff
            }`}
          >
            <span className="text-fg">All Squads</span>
            <span className="tabular rounded-full bg-surface/80 px-1.5 py-0.5 text-[10px] text-muted">
              {candidates.length}
            </span>
          </button>

          {teamTabs.map((tab) => {
            const isActive = activeTeamId === tab.seasonTeamId;
            return (
              <button
                key={tab.seasonTeamId}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTeamId(tab.seasonTeamId)}
                className={`inline-flex max-w-full items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                  isActive ? GOLD.cardOn : GOLD.cardOff
                }`}
              >
                <TeamMark asset={tab.teamLogo} size="h-4 w-4" />
                <span className="truncate text-fg">{tab.teamName}</span>
                <span className="tabular shrink-0 rounded-full bg-surface/80 px-1.5 py-0.5 text-[10px] text-muted">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Error / Loading / Empty / Player Grid */}
      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-xs text-danger"
        >
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-16 animate-pulse rounded-xl border border-line bg-surface/60"
            />
          ))}
        </div>
      ) : candidates.length === 0 ? (
        <p className={`rounded-xl border px-3 py-3 text-xs ${GOLD.note}`}>
          No eligible seasonal squad players were found for this fixture.
        </p>
      ) : filteredCandidates.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line py-8 text-center text-xs text-muted">
          No players match &ldquo;{search}&rdquo;.
        </p>
      ) : (
        <div
          role="listbox"
          aria-label="Eligible squad players"
          className="grid max-h-72 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3"
        >
          {filteredCandidates.map((candidate) => {
            const key = buildCandidateKey(candidate.playerId, candidate.seasonTeamId);
            const isSelected = selectedKey === key;
            const isCurrentWinner = currentAwardedKey === key;

            return (
              <button
                key={key}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={saving}
                onClick={() => onSelect(key)}
                className={`group flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-all disabled:opacity-60 ${
                  isSelected ? GOLD.cardOn : GOLD.cardOff
                }`}
              >
                <Avatar
                  name={candidate.playerName}
                  asset={candidate.profilePic}
                  className="h-10 w-10 shrink-0"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-fg">
                      {candidate.playerName}
                    </span>
                    {isCurrentWinner ? (
                      <span className="shrink-0 rounded-full bg-gold/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-gold">
                        Current
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                    <TeamMark asset={candidate.teamLogo} size="h-4 w-4" />
                    <span className="truncate">{candidate.teamName}</span>
                    {candidate.jerseyNo !== null ? (
                      <span className="tabular shrink-0 text-faint">
                        · #{candidate.jerseyNo}
                      </span>
                    ) : null}
                  </span>
                </span>
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    isSelected ? GOLD.checkOn : "border-line bg-surface/60"
                  }`}
                >
                  {isSelected ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Confirmation Footer */}
      <div
        className={`flex flex-col gap-3 border-t pt-3.5 sm:flex-row sm:items-center sm:justify-between ${GOLD.divider}`}
      >
        <div className="min-w-0 text-xs text-muted">
          {selectedCandidate ? (
            <span className="flex items-center gap-2">
              <span className="shrink-0 text-faint">Selected:</span>
              <span className="truncate font-semibold text-fg">
                {selectedCandidate.playerName}
              </span>
              <span className="truncate text-muted">({selectedCandidate.teamName})</span>
            </span>
          ) : (
            <span>Tap a player card above to select them.</span>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {onCancel ? (
            <Button size="sm" variant="surface" disabled={saving} onClick={onCancel}>
              Cancel
            </Button>
          ) : null}
          <Button
            size="sm"
            onClick={onSave}
            disabled={saving || loading || !selectedCandidate || isUnchanged}
          >
            {saving
              ? "Saving…"
              : hasExistingAward
                ? "Update Man of the Match"
                : "Record Man of the Match"}
          </Button>
        </div>
      </div>
    </div>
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
}: ManOfTheMatchSectionProps) {
  const currentPlayerRef = match.manOfTheMatch?.playerRef;
  const currentTeamRef = match.manOfTheMatch?.seasonTeamRef;
  const player: AwardedPlayer | null =
    currentPlayerRef && typeof currentPlayerRef !== "string" ? currentPlayerRef : null;
  const team: AwardedTeam | null =
    currentTeamRef && typeof currentTeamRef !== "string" ? currentTeamRef : null;

  const [selection, setSelection] = useState("");
  const [pickerOpen, setPickerOpen] = useState(!player);
  const [saving, setSaving] = useState(false);

  const currentKey = player && team ? buildCandidateKey(player._id, team._id) : "";
  const selectedKey = selection || currentKey;

  const selectedCandidate = useMemo(
    () =>
      candidates.find(
        (item) => buildCandidateKey(item.playerId, item.seasonTeamId) === selectedKey,
      ),
    [candidates, selectedKey],
  );

  const awardedCandidate = useMemo(
    () =>
      currentKey
        ? candidates.find(
            (item) => buildCandidateKey(item.playerId, item.seasonTeamId) === currentKey,
          )
        : undefined,
    [candidates, currentKey],
  );

  const isUnchanged = Boolean(currentKey && selectedKey === currentKey);
  const showPicker = canManage && (!player || pickerOpen);

  const handleSave = async () => {
    if (!selectedCandidate || isUnchanged) return;
    setSaving(true);
    try {
      await onSave(selectedCandidate.playerId, selectedCandidate.seasonTeamId);
      setSelection("");
      setPickerOpen(false);
    } catch {
      // The page-level handler displays the API error toast.
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setSaving(true);
    try {
      await onRemove();
      setSelection("");
      setPickerOpen(true);
    } catch {
      // The page-level handler displays the API error toast.
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="motm-heading"
      className={`relative mt-6 overflow-hidden rounded-3xl border ${GOLD.glass}`}
    >
      <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${GOLD.glow}`} />

      {/* Header */}
      <div
        className={`relative flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${GOLD.divider}`}
      >
        <div className="flex items-center gap-3">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${GOLD.chip}`}
          >
            <Trophy className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${GOLD.text}`}>
              Match Honour
            </p>
            <h2 id="motm-heading" className="font-display text-2xl text-fg">
              Man of the Match
            </h2>
          </div>
        </div>
        <Badge tone={player ? "gold" : "neutral"}>
          {player ? "Awarded" : "Pending"}
        </Badge>
      </div>

      {/* Body */}
      <div className="relative space-y-4 p-5">
        {player && team ? (
          <AwardedPlayerShowcase
            player={player}
            team={team}
            awardedAt={match.manOfTheMatch?.awardedAt}
            jerseyNo={awardedCandidate?.jerseyNo ?? null}
            adminMode={adminMode}
            canManage={canManage}
            pickerOpen={pickerOpen}
            saving={saving}
            onTogglePicker={() => setPickerOpen((prev) => !prev)}
            onRemove={() => void handleRemove()}
          />
        ) : !canManage ? (
          <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-gold/30 bg-surface/40 p-5 sm:flex-row sm:items-center">
            <span
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${GOLD.chip}`}
            >
              <Award className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="font-display text-lg text-fg">Awaiting Official Selection</p>
              <p className="text-sm text-muted">
                The Man of the Match honour has not been announced for this fixture yet.
              </p>
            </div>
          </div>
        ) : null}

        {showPicker ? (
          <InlineSquadPicker
            candidates={candidates}
            selectedKey={selectedKey}
            currentAwardedKey={currentKey}
            selectedCandidate={selectedCandidate}
            loading={candidatesLoading}
            error={candidatesError}
            saving={saving}
            hasExistingAward={Boolean(player)}
            isUnchanged={isUnchanged}
            onSelect={setSelection}
            onSave={() => void handleSave()}
            onCancel={player ? () => { setPickerOpen(false); setSelection(""); } : undefined}
          />
        ) : null}
      </div>
    </section>
  );
}