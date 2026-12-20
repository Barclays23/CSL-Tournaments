import { useState, type Dispatch, type SetStateAction, type FormEvent } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/contexts/ConfirmContext";
import { Check, Lock, Plus, Search, Users } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { GlassCard } from "@/components/ui/GlassCard";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getTeams } from "@/services/teamService";
import { registerSeasonTeams, removeSeasonTeam, recallSeasonTeam, withdrawSeasonTeam } from "@/services/seasonService";
import { errorMessage } from "@/utils/errorHandler";
import { SeasonDetailsSectionHeader, SeasonTeamAvatar } from "@/components/seasons/SeasonDetailsPrimitives";
import type { AuctionLot, Season, SeasonTeam } from "@/types/season.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";

interface QueryStatus {
  loading: boolean;
  error: string | null;
  reload: () => void;
}

interface SeasonTeamsSectionProps {
  selected: Season;
  preActivation: boolean;
  saving: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  registeredTeams: SeasonTeam[];
  seasonLots: AuctionLot[];
  seasonFixtures: SeasonMatch[];
  seasonTeamsQuery: QueryStatus;
  onRefresh: () => void;
}

export function SeasonTeamsSection({
  selected,
  preActivation,
  saving,
  setSaving,
  registeredTeams,
  seasonLots,
  seasonFixtures,
  seasonTeamsQuery,
  onRefresh,
}: SeasonTeamsSectionProps) {
  const confirm = useConfirm();
  const [registrationIds, setRegistrationIds] = useState<string[]>([]);
  const [teamsTab, setTeamsTab] = useState<"registered" | "add">("registered");
  const [teamSearch, setTeamSearch] = useState("");
  const [recallTarget, setRecallTarget] = useState<SeasonTeam | null>(null);
  const [recallReason, setRecallReason] = useState(
    "Recalled by tournament administrator after review",
  );
  const permanentTeams = useServiceQuery(() => getTeams(), []);
  const seasonTeams = seasonTeamsQuery;
  const registeredTeamIds = new Set(registeredTeams.map((team) => team.teamRef));
  const allCandidates = (permanentTeams.data?.data ?? []).filter(
    (team) => team.status === "active" && !registeredTeamIds.has(team._id),
  );
  const candidateTeams = allCandidates.filter(
    (team) =>
      !teamSearch.trim() ||
      team.name.toLowerCase().includes(teamSearch.trim().toLowerCase()),
  );
  const teamCap = selected.auctionSettings?.seasonTeamCount ?? 0;
  const teamSquadSize = selected.auctionSettings?.teamSquadSize ?? 0;
  const slotsLeft = Math.max(teamCap - registeredTeams.length, 0);
  const activeTeamsTab = preActivation ? teamsTab : "registered";

  const toggleRegistrationTeam = (teamId: string) =>
    setRegistrationIds((current) =>
      current.includes(teamId)
        ? current.filter((id) => id !== teamId)
        : [...current, teamId],
    );

  const clearRegistrationSelection = () => setRegistrationIds([]);

  const registerTeams = async () => {
    if (!registrationIds.length) return;
    setSaving(true);
    try {
      await registerSeasonTeams(selected._id, registrationIds);
      toast.success("Teams registered");
      clearRegistrationSelection();
      setTeamsTab("registered");
      onRefresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const manageSeasonTeam = async (
    team: SeasonTeam,
    action: "remove" | "withdraw" | "recall",
  ) => {
    const yes = await confirm({
      title:
        action === "remove"
          ? "Remove unused registration?"
          : action === "withdraw"
            ? "Withdraw this team?"
            : "Recall this team?",
      description:
        action === "remove"
          ? "This permanently removes only the unused SeasonTeam registration. Teams with auction or fixture history cannot be deleted."
          : action === "withdraw"
            ? "Withdrawal is not permanent removal. The SeasonTeam record, auction history and completed match history are preserved. This team cannot participate in future auction sales or fixtures. Finish live matches, reschedule or cancel scheduled/postponed fixtures, and record a reason for every cancelled or abandoned fixture before withdrawing."
            : "Reinstate this withdrawn team. Its historical auction and completed match records remain unchanged. A recall reason is required, and unresolved fixtures prevent reinstatement.",
      confirmLabel:
        action === "remove"
          ? "Remove registration"
          : action === "withdraw"
            ? "Withdraw team"
            : "Recall team",
      danger: action !== "recall",
    });
    if (!yes) return;

    setSaving(true);
    try {
      if (action === "remove") {
        await removeSeasonTeam(selected._id, team._id);
        toast.success("Registration removed");
        onRefresh();
      } else if (action === "withdraw") {
        await withdrawSeasonTeam(selected._id, team._id);
        toast.success("Team withdrawn");
        onRefresh();
      } else {
        setRecallTarget(team);
        setRecallReason("Recalled by tournament administrator after review");
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const submitRecall = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!recallTarget) return;
    if (recallReason.trim().length < 3) {
      toast.error("A recall reason of at least 3 characters is required.");
      return;
    }
    setSaving(true);
    try {
      await recallSeasonTeam(selected._id, recallTarget._id, recallReason.trim());
      toast.success("Team recalled");
      setRecallTarget(null);
      setRecallReason("Recalled by tournament administrator after review");
      onRefresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
            <GlassCard className="p-5 sm:p-6">
              <SeasonDetailsSectionHeader
                icon={Users}
                title="Participating teams"
                hint="Team registration closes at activation. Group assignments lock after the first fixture."
                aside={
                  <Badge
                    tone={teamCap > 0 && slotsLeft === 0 ? "accent" : "info"}
                  >
                    {registeredTeams.length} / {teamCap} slots
                  </Badge>
                }
              />
              {/* slot meter for team registration*/}
              <div className="mb-4">
                <div
                  className="flex gap-1"
                  role="img"
                  aria-label={
                    registeredTeams.length +
                    " of " +
                    teamCap +
                    " team slots filled"
                  }
                >
                  {Array.from(
                    { length: Math.min(Math.max(teamCap, 1), 24) },
                    (_, index) => (
                      <span
                        key={index}
                        className={
                          "h-1.5 flex-1 rounded-full transition-colors duration-300 " +
                          (index < registeredTeams.length
                            ? "bg-accent"
                            : activeTeamsTab === "add" &&
                                index <
                                  registeredTeams.length +
                                    registrationIds.length
                              ? "bg-accent/40"
                              : "bg-line")
                        }
                      />
                    ),
                  )}
                </div>
                <p className="mt-2 text-xs text-muted">
                  {teamCap > 0
                    ? slotsLeft
                      ? slotsLeft + " slot(s) left. "
                      : "All slots are filled. "
                    : "Set a team limit in the auction settings. "}
                  Registration is open in Draft and Upcoming, and freezes when
                  the season becomes Active.
                </p>
              </div>

              {preActivation ? (
                <div
                  role="tablist"
                  aria-label="Team registration"
                  className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface/40 p-1 backdrop-blur-md"
                >
                  {(
                    [
                      ["registered", "Registered", registeredTeams.length],
                      ["add", "Add teams", allCandidates.length],
                    ] as const
                  ).map(([key, label, count]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={activeTeamsTab === key}
                      onClick={() => setTeamsTab(key)}
                      className={
                        "flex items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition " +
                        (activeTeamsTab === key
                          ? "bg-primary text-primary-fg shadow-glass"
                          : "text-muted hover:text-fg")
                      }
                    >
                      {label}
                      <span className="rounded-full bg-bg/40 px-1.5 text-xs tabular">
                        {count}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}

              {/* Registered Teams List */}
              {activeTeamsTab === "registered" ? (
                <>
                  {seasonTeams.loading ? (
                    <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
                      <Skeleton className="h-48 rounded-card" />
                      <Skeleton className="h-48 rounded-card" />
                    </div>
                  ) : null}
                  {seasonTeams.error ? (
                    <ErrorState
                      message={seasonTeams.error}
                      onRetry={seasonTeams.reload}
                    />
                  ) : null}

                  {/* 2 teams per row on md+ */}
                  <ul className="grid items-start gap-4 md:grid-cols-2">
                    {registeredTeams.map((team) => {
                      const linked =
                        seasonLots.some((lot) => {
                          const lotSeasonTeamId =
                            typeof lot.seasonTeamRef === "object"
                              ? lot.seasonTeamRef?._id
                              : lot.seasonTeamRef;
                          return lotSeasonTeamId === team._id;
                        }) ||
                        seasonFixtures.some((match) => {
                          const home =
                            typeof match.homeSeasonTeamRef === "object"
                              ? match.homeSeasonTeamRef._id
                              : match.homeSeasonTeamRef;
                          const away =
                            typeof match.awaySeasonTeamRef === "object"
                              ? match.awaySeasonTeamRef._id
                              : match.awaySeasonTeamRef;
                          return home === team._id || away === team._id;
                        });
                      const withdrawn = team.status === "withdrawn";
                      const canRemove = preActivation && !["completed", "eliminated"].includes(team.status);
                      const canWithdraw =
                        selected.status === "active" &&
                        ["registered", "active"].includes(team.status);
                      const canRecall =
                        selected.status === "active" && withdrawn;
                      const managementPersonnelCount = team.managerRefs.length;

                      return (
                        <li
                          key={team._id}
                          className={
                            "relative overflow-hidden rounded-card border bg-glass shadow-glass backdrop-blur-xl transition duration-200 " +
                            (withdrawn
                              ? "border-danger/30"
                              : "border-line hover:border-accent/50")
                          }
                        >
                          {/* Crest banner: pitch stripes fading out, with the logo overlapping the edge */}
                          <div className="relative h-20 overflow-hidden">
                            <div
                              aria-hidden="true"
                              className={
                                "pitch-stripes absolute inset-0 " +
                                (withdrawn
                                  ? "opacity-20 grayscale"
                                  : "opacity-50")
                              }
                            />
                            <div
                              aria-hidden="true"
                              className="absolute inset-0 bg-linear-to-b from-transparent to-glass-strong"
                            />
                            <div className="relative flex items-start justify-between gap-2 p-3">
                              <Badge
                                tone={withdrawn ? "danger" : "accent"}
                                className="px-2 py-0.5 text-[10px] uppercase tracking-wide"
                              >
                                {team.status}
                              </Badge>
                              {canRemove || (preActivation && linked) ? (
                                <div className="flex items-center gap-1.5">
                                  {preActivation && linked ? (
                                    <span
                                      className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-line bg-glass-strong backdrop-blur-md"
                                      title="Has auction or fixture history"
                                    >
                                      <Lock
                                        className="h-3.5 w-3.5 text-muted"
                                        aria-label="Has auction or fixture history"
                                      />
                                    </span>
                                  ) : null}
                                  {canRemove ? (
                                    <button
                                      type="button"
                                      disabled={saving || linked}
                                      title={
                                        linked
                                          ? "Can't remove: team has auction or fixture history"
                                          : "Remove team from season"
                                      }
                                      aria-label={
                                        "Remove " +
                                        team.displayName +
                                        " from season"
                                      }
                                      onClick={() =>
                                        void manageSeasonTeam(team, "remove")
                                      }
                                      className="inline-flex h-6 items-center gap-1 rounded-full border border-danger/40 bg-bg px-2 text-[11px] font-semibold text-danger backdrop-blur-md transition-colors hover:bg-danger hover:text-danger-fg disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-glass-strong disabled:hover:text-danger"
                                    >
                                      <svg
                                        aria-hidden="true"
                                        viewBox="0 0 16 16"
                                        className="h-3 w-3"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                      >
                                        <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8h5.8l.6-8" />
                                      </svg>
                                      Remove
                                    </button>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          </div>

                          <div className="relative px-4 pb-4 sm:px-5">
                            <div className="-mt-9 flex items-end gap-3">
                              <Avatar
                                name={team.displayName}
                                asset={team.team?.logo ?? team.logoSnapshot}
                                className={
                                  "h-18 w-18 shrink-0 rounded-2xl border-2 border-surface bg-surface object-cover shadow-glass " +
                                  (withdrawn ? "grayscale opacity-60" : "")
                                }
                              />
                              <div className="min-w-0 flex-1 pb-1">
                                <p
                                  className={
                                    "wrap-break-word font-display text-lg leading-tight " +
                                    (withdrawn ? "text-muted" : "text-fg")
                                  }
                                >
                                  {team.displayName}
                                </p>
                                {team.group ? (
                                  <p className="mt-0.5 text-xs text-muted">
                                    {team.group.groupName}
                                  </p>
                                ) : null}
                              </div>
                            </div>

                            <div className="mt-2 grid grid-cols-2 gap-2">
                              <div className="min-w-0 rounded-control border border-line bg-surface/40 px-3 py-2.5 backdrop-blur-md">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs text-muted">Players</span>
                                  <span className="tabular text-xs font-semibold text-fg">
                                    {team.playersCount}{teamSquadSize > 0 ? ` / ${teamSquadSize}` : ""}
                                  </span>
                                </div>
                                {teamSquadSize > 0 ? (
                                  <>
                                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                                      <span
                                        className="block h-full rounded-full bg-accent transition-all"
                                        style={{ width: `${Math.min(100, Math.round((team.playersCount / teamSquadSize) * 100))}%` }}
                                      />
                                    </div>
                                    <p className="mt-1 text-[10px] text-muted">
                                      {Math.max(teamSquadSize - team.playersCount, 0)} squad slot(s) remaining
                                    </p>
                                  </>
                                ) : null}
                              </div>
                              <div className="min-w-0 rounded-control border border-line bg-surface/40 px-3 py-2.5 backdrop-blur-md">
                                <span className="block text-xs text-muted">Management Personnel</span>
                                <span className="mt-1 block tabular text-sm font-semibold text-fg">
                                  {managementPersonnelCount} {managementPersonnelCount === 1 ? "person" : "people"}
                                </span>
                              </div>
                            </div>

                            {/* Actions */}
                            {canWithdraw || canRecall ? (
                              <div className="mt-3 flex flex-wrap items-center gap-2">
                                {canWithdraw ? (
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={saving}
                                    onClick={() =>
                                      void manageSeasonTeam(team, "withdraw")
                                    }
                                  >
                                    Withdraw
                                  </Button>
                                ) : null}
                                {canRecall ? (
                                  <Button
                                    size="sm"
                                    disabled={saving}
                                    onClick={() =>
                                      void manageSeasonTeam(team, "recall")
                                    }
                                  >
                                    Recall / Reinstate
                                  </Button>
                                ) : null}
                              </div>
                            ) : null}


                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {!registeredTeams.length && !seasonTeams.loading ? (
                    <div className="rounded-card border border-dashed border-line bg-glass px-4 py-10 text-center shadow-glass backdrop-blur-xl">
                      <p className="text-sm text-muted">
                        No teams are registered in this season yet.
                      </p>
                      {preActivation ? (
                        <Button
                          className="mt-4"
                          size="sm"
                          onClick={() => setTeamsTab("add")}
                        >
                          <Plus className="h-4 w-4" /> Add teams
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="space-y-4">
                  {/* Search */}
                  <div className="flex items-center gap-3 rounded-card border border-line bg-glass p-2 shadow-glass backdrop-blur-xl">
                    <div className="relative min-w-0 flex-1">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
                      <Input
                        className="border-transparent bg-transparent pl-10"
                        aria-label="Search permanent teams"
                        placeholder="Search teams…"
                        value={teamSearch}
                        onChange={(event) => setTeamSearch(event.target.value)}
                      />
                    </div>
                    <span className="tabular hidden shrink-0 rounded-full border border-line bg-surface/60 px-3 py-1 text-xs text-muted sm:inline">
                      {candidateTeams.length} available
                    </span>
                  </div>

                  {/* Crest tile picker */}
                  {allCandidates.length ? (
                    candidateTeams.length ? (
                      <div className="grid max-h-104 grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-3 lg:grid-cols-4">
                        {candidateTeams.map((team) => {
                          const checked = registrationIds.includes(team._id);
                          const blocked =
                            !checked && registrationIds.length >= slotsLeft;
                          return (
                            <button
                              key={team._id}
                              type="button"
                              role="checkbox"
                              aria-checked={checked}
                              disabled={blocked}
                              onClick={() =>
                                toggleRegistrationTeam(team._id)
                              }
                              className={
                                "group relative flex flex-col items-center gap-2.5 rounded-card border px-3 pb-3 pt-5 text-center backdrop-blur-xl transition duration-200 disabled:cursor-not-allowed disabled:opacity-45 " +
                                (checked
                                  ? "border-accent bg-accent/10 shadow-glass ring-1 ring-accent"
                                  : "border-line bg-glass hover:-translate-y-0.5 hover:border-accent/60 motion-reduce:transform-none")
                              }
                            >
                              <span
                                className={
                                  "absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full border transition " +
                                  (checked
                                    ? "border-accent bg-accent text-accent-fg"
                                    : "border-line bg-surface/50 text-transparent")
                                }
                              >
                                <Check className="h-3 w-3" />
                              </span>
                              <SeasonTeamAvatar name={team.name} />
                              <span className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-fg">
                                {team.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="rounded-card border border-dashed border-line bg-glass px-3 py-8 text-center text-xs text-muted backdrop-blur-xl">
                        No teams match your search.
                      </p>
                    )
                  ) : (
                    <p className="rounded-card border border-dashed border-line bg-glass px-3 py-8 text-center text-xs text-muted backdrop-blur-xl">
                      All active teams are already registered in this season.
                    </p>
                  )}

                  {/* Floating selection bar */}
                  <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-full border border-line bg-glass-strong py-2 pl-5 pr-2 shadow-glass backdrop-blur-xl">
                    <p className="text-xs text-muted">
                      <span className="tabular font-display text-base text-fg">
                        {registrationIds.length}
                      </span>
                      <span className="ml-1.5">
                        selected ·{" "}
                        {Math.max(slotsLeft - registrationIds.length, 0)}{" "}
                        slot(s) left
                      </span>
                    </p>
                    <div className="flex gap-2">
                      {registrationIds.length ? (
                        <Button
                          size="sm"
                          variant="surface"
                          disabled={saving}
                          onClick={() => clearRegistrationSelection()}
                        >
                          Clear
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        disabled={
                          saving ||
                          !registrationIds.length ||
                          registeredTeams.length + registrationIds.length >
                            teamCap
                        }
                        onClick={() => void registerTeams()}
                      >
                        Register selected teams
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </GlassCard>
            <Modal
              open={Boolean(recallTarget)}
              title="Recall / reinstate team"
              description={
                recallTarget
                  ? `Enter the reason for reinstating ${recallTarget.displayName}. This reason will be saved in the team's participation history.`
                  : undefined
              }
              onClose={() => setRecallTarget(null)}
            >
              <form className="grid gap-3" onSubmit={submitRecall}>
                <label className="grid gap-1.5 text-sm text-fg">
                  Recall reason
                  <Input
                    autoFocus
                    value={recallReason}
                    onChange={(event) => setRecallReason(event.target.value)}
                    placeholder="Enter a reason for recalling this team"
                    required
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="surface"
                    disabled={saving}
                    onClick={() => setRecallTarget(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={saving || recallReason.trim().length < 3}
                  >
                    {saving ? "Saving…" : "Recall team"}
                  </Button>
                </div>
              </form>
            </Modal>
    </>
  );
}
