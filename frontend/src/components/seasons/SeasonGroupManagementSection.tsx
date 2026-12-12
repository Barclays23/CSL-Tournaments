import { useState, type Dispatch, type SetStateAction, type FormEvent } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/contexts/ConfirmContext";
import { Layers3, Lock, Plus, UserPlus, Users, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { GlassCard } from "@/components/ui/GlassCard";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  SEASON_PANEL_CLASS,
  SeasonDetailsNote,
  SeasonDetailsSectionHeader,
  SeasonTeamAvatar,
} from "@/components/seasons/SeasonDetailsPrimitives";
import { createSeasonGroup, deleteSeasonGroup, updateSeasonGroup } from "@/services/seasonMatchService";
import { updateSeasonTeam } from "@/services/seasonService";
import { errorMessage } from "@/utils/errorHandler";
import type { Season, SeasonTeam } from "@/types/season.types";
import type { SeasonGroup, SeasonMatch } from "@/types/seasonMatch.types";

interface GroupQueryState {
  loading: boolean;
  error: string | null;
  hasData: boolean;
  reload: () => void;
}

interface SeasonGroupManagementSectionProps {
  selected: Season;
  hasFixtures: boolean;
  preActivation: boolean;
  saving: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  seasonGroups: SeasonGroup[];
  registeredTeams: SeasonTeam[];
  seasonFixtures: SeasonMatch[];
  groups: GroupQueryState;
  auctionLotCount: number;
  fixtureCount: number;
  onRefresh: () => void;
}

export function SeasonGroupManagementSection({
  selected,
  hasFixtures,
  preActivation,
  saving,
  setSaving,
  seasonGroups,
  registeredTeams,
  seasonFixtures,
  groups,
  auctionLotCount,
  fixtureCount,
  onRefresh,
}: SeasonGroupManagementSectionProps) {
  const confirm = useConfirm();
  const panel = SEASON_PANEL_CLASS;
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupOrder, setNewGroupOrder] = useState(1);
  const [groupDrafts, setGroupDrafts] = useState<
    Record<string, { groupName: string; displayOrder: number }>
  >({});
  const assignableTeams = registeredTeams.filter((team) => team.status !== "withdrawn");
  const unassignedTeams = assignableTeams.filter((team) => !team.groupRef);
  const assignedTeamCount = assignableTeams.length - unassignedTeams.length;
  const groupsLocked =
    !preActivation || hasFixtures || selected.groupStageEnabled === false;

  const setNewGroupName = (value: string) => setNewGroupName(value);
  const setNewGroupOrder = (value: number) => setNewGroupOrder(value);
  const updateGroupDraft = (
    groupId: string,
    draft: { groupName: string; displayOrder: number },
  ) => setGroupDrafts((current) => ({ ...current, [groupId]: draft }));

  const createGroup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const groupName = newGroupName.trim().replace(/\\s+/g, " ");
    if (!groupName) {
      toast.error("Enter a group name");
      return;
    }
    if (groupName.length > 40) {
      toast.error("Group name must be 40 characters or fewer");
      return;
    }
    if (!Number.isInteger(newGroupOrder) || newGroupOrder < 0 || newGroupOrder > 1000) {
      toast.error("Display order must be a whole number between 0 and 1000");
      return;
    }
    if (!registeredTeams.length) {
      toast.error("Register participating teams before creating groups");
      return;
    }
    if (selected.groupStageEnabled === false) {
      toast.error("Groups are disabled for this season");
      return;
    }

    setSaving(true);
    try {
      await createSeasonGroup(selected._id, { groupName, displayOrder: newGroupOrder });
      toast.success("Group created");
      setNewGroupName("");
      setNewGroupOrder(
        Math.max(newGroupOrder, ...seasonGroups.map((group) => group.displayOrder), 0) + 1,
      );
      groups.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const editGroup = (group: SeasonGroup) => {
    setGroupDrafts((current) => ({
      ...current,
      [group._id]: { groupName: group.groupName, displayOrder: group.displayOrder },
    }));
  };

  const cancelGroupEdit = (groupId: string) => {
    setGroupDrafts((current) => {
      const next = { ...current };
      delete next[groupId];
      return next;
    });
  };

  const saveGroup = async (group: SeasonGroup) => {
    const draft = groupDrafts[group._id];
    if (!draft) return;
    const groupName = draft.groupName.trim().replace(/\\s+/g, " ");
    if (!groupName) {
      toast.error("Group name cannot be empty");
      return;
    }
    if (groupName.length > 40) {
      toast.error("Group name must be 40 characters or fewer");
      return;
    }
    if (!Number.isInteger(draft.displayOrder) || draft.displayOrder < 0 || draft.displayOrder > 1000) {
      toast.error("Display order must be a whole number between 0 and 1000");
      return;
    }
    const patch: { groupName?: string; displayOrder?: number } = {};
    if (groupName !== group.groupName) patch.groupName = groupName;
    if (draft.displayOrder !== group.displayOrder) patch.displayOrder = draft.displayOrder;
    if (!Object.keys(patch).length) {
      toast.info("There are no changes to save");
      return;
    }

    setSaving(true);
    try {
      await updateSeasonGroup(selected._id, group._id, patch);
      toast.success("Group updated");
      cancelGroupEdit(group._id);
      groups.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const removeGroup = async (group: SeasonGroup) => {
    const yes = await confirm({
      title: "Delete unused group?",
      description:
        "A group can be deleted only when no SeasonTeam or fixture references it. No team or match history will be deleted.",
      confirmLabel: "Delete group",
      danger: true,
    });
    if (!yes) return;

    setSaving(true);
    try {
      await deleteSeasonGroup(selected._id, group._id);
      toast.success("Group deleted");
      onRefresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const changeGroupAssignment = async (team: SeasonTeam, groupId: string) => {
    setSaving(true);
    try {
      await updateSeasonTeam(selected._id, team._id, { groupId: groupId || null });
      toast.success("Group assignment updated");
      onRefresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

            <div className="grid items-start gap-5 lg:grid-cols-5">
              {/* ───── Season groups ───── */}
              <GlassCard className="p-5 sm:p-6 lg:col-span-3">
                <SeasonDetailsSectionHeader
                  icon={Layers3}
                  title="Season groups"
                  hint={
                    <div className="space-y-0.5">
                      <p>
                        Create groups and assign teams to them before fixtures
                        are created.
                      </p>
                      <p>
                        A group cannot be deleted while any team registration is
                        assigned to it, or while a fixture references the group
                        or any team assigned to it. This includes knockout
                        fixtures.
                      </p>
                      {hasFixtures ? (
                        <p>
                          Group editing and team assignment are locked because
                          this season already has fixtures. An unused group with
                          no team assignments or fixture references can still be
                          deleted.
                        </p>
                      ) : null}
                    </div>
                  }
                  aside={
                    <Badge
                      tone={
                        assignableTeams.length > 0 &&
                        unassignedTeams.length === 0
                          ? "accent"
                          : "info"
                      }
                    >
                      {assignedTeamCount} / {assignableTeams.length} assigned
                    </Badge>
                  }
                />

                {/* slot meter for the season groups assignment */}
                {assignableTeams.length > 0 ? (
                  <div className={panel + " mb-4 p-3"}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-fg">
                        {unassignedTeams.length
                          ? `${unassignedTeams.length} team(s) waiting for a group`
                          : "Every team has a group"}
                      </span>
                      <span className="tabular text-muted">
                        {assignedTeamCount} of {assignableTeams.length}
                      </span>
                    </div>
                    <div
                      className="mt-2 flex gap-1"
                      role="img"
                      aria-label={`${assignedTeamCount} of ${assignableTeams.length} teams assigned to groups`}
                    >
                      {Array.from(
                        { length: Math.min(assignableTeams.length, 24) },
                        (_, index) => (
                          <span
                            key={index}
                            className={
                              "h-1.5 flex-1 rounded-full transition-colors duration-300 " +
                              (index < assignedTeamCount
                                ? "bg-accent"
                                : "bg-line")
                            }
                          />
                        ),
                      )}
                    </div>
                  </div>
                ) : null}

                {preActivation &&
                !hasFixtures &&
                selected.groupStageEnabled !== false ? (
                  <form
                    className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_auto] sm:items-end"
                    onSubmit={createGroup}
                  >
                    <label
                      className="block text-sm font-medium text-fg"
                      htmlFor="season-group-name"
                    >
                      Group name
                      <Input
                        id="season-group-name"
                        className="mt-1"
                        placeholder="For example, Group A"
                        maxLength={40}
                        required
                        value={newGroupName}
                        onChange={(e) => setNewGroupName(e.target.value)}
                      />
                    </label>
                    <label
                      className="block text-sm font-medium text-fg"
                      htmlFor="season-group-order"
                    >
                      Display order
                      <Input
                        id="season-group-order"
                        className="mt-1"
                        type="number"
                        min="0"
                        max="1000"
                        step="1"
                        required
                        value={newGroupOrder}
                        onChange={(e) => setNewGroupOrder(Number(e.target.value))}
                      />
                    </label>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={
                        saving ||
                        !newGroupName.trim() ||
                        !registeredTeams.length
                      }
                    >
                      Add group
                    </Button>
                  </form>
                ) : selected.groupStageEnabled === false ? (
                  <div className="mb-3">
                    <SeasonDetailsNote>
                      Group management is disabled for this season's format.
                    </Note>
                  </div>
                ) : (
                  <div className="mb-3">
                    <SeasonDetailsNote>
                      Group creation, editing and team assignment are frozen
                      after activation or fixture creation.
                    </Note>
                  </div>
                )}
                {preActivation &&
                !hasFixtures &&
                selected.groupStageEnabled !== false &&
                !registeredTeams.length ? (
                  <div className="mb-3">
                    <SeasonDetailsNote>
                      Register participating teams before creating groups.
                    </Note>
                  </div>
                ) : null}

                {groups.loading ? <Skeleton className="mb-3 h-20" /> : null}
                {groups.error ? (
                  <ErrorState message={groups.error} onRetry={groups.reload} />
                ) : null}
                {!groups.loading && !groups.error && groups.hasData ? (
                  <div className="space-y-4">
                    {seasonGroups.map((group) => {
                      const draft = groupDrafts[group._id];
                      const assigned = registeredTeams.filter(
                        (team) => team.groupRef === group._id,
                      );
                      const assignedTeamIds = new Set(
                        assigned.map((team) => team._id),
                      );
                      const groupHasFixtures = seasonFixtures.some((match) => {
                        const homeTeamId =
                          typeof match.homeSeasonTeamRef === "object"
                            ? match.homeSeasonTeamRef._id
                            : match.homeSeasonTeamRef;
                        const awayTeamId =
                          typeof match.awaySeasonTeamRef === "object"
                            ? match.awaySeasonTeamRef._id
                            : match.awaySeasonTeamRef;
                        return (
                          match.groupRef === group._id ||
                          assignedTeamIds.has(homeTeamId) ||
                          assignedTeamIds.has(awayTeamId)
                        );
                      });
                      const deleteBlockers = [
                        !preActivation
                          ? "Groups cannot be deleted after season activation."
                          : "",
                        selected.groupStageEnabled === false
                          ? "Group management is disabled for this season."
                          : "",
                        groupHasFixtures
                          ? "One or more fixtures reference this group or a team assigned to it. Fixture history must be preserved."
                          : "",
                        assigned.length > 0
                          ? `${assigned.length} team registration(s) are assigned to this group. Remove the assignments before deleting it.`
                          : "",
                      ].filter(Boolean);
                      const deleteBlocker = deleteBlockers.length
                        ? "Cannot delete this group: " +
                          deleteBlockers.join(" ")
                        : "";
                      const historicalCount = assigned.filter(
                        (team) =>
                          !["registered", "active"].includes(team.status),
                      ).length;
                      return (
                        <div
                          key={group._id}
                          className={panel + " overflow-hidden"}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-primary/10 px-4 py-3">
                            {!draft ? (
                              <>
                                <div className="flex min-w-0 items-center gap-3">
                                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary font-display text-lg text-primary-fg">
                                    {group.groupName.charAt(0).toUpperCase()}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-fg">
                                      {group.groupName}
                                    </p>
                                    <p className="text-xs text-muted">
                                      Display order {group.displayOrder} ·{" "}
                                      {assigned.length}{" "}
                                      {assigned.length === 1 ? "team" : "teams"}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Button
                                    size="sm"
                                    variant="surface"
                                    disabled={saving || groupsLocked}
                                    onClick={() => editGroup(group)}
                                  >
                                    Edit
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={saving || Boolean(deleteBlocker)}
                                    title={deleteBlocker || "Delete group"}
                                    onClick={() => void removeGroup(group)}
                                  >
                                    Delete
                                  </Button>
                                </div>
                              </>
                            ) : (
                              <div className="grid w-full gap-3 sm:grid-cols-[minmax(0,1fr)_7rem] sm:items-end">
                                <label className="block text-sm font-medium text-fg">
                                  Group name
                                  <Input
                                    className="mt-1"
                                    maxLength={40}
                                    value={draft.groupName}
                                    disabled={saving}
                                    onChange={(e) =>
                                      updateGroupDraft(group._id, { ...draft, groupName: e.target.value })
                                    }
                                  />
                                </label>
                                <label className="block text-sm font-medium text-fg">
                                  Display order
                                  <Input
                                    className="mt-1"
                                    type="number"
                                    min="0"
                                    max="1000"
                                    step="1"
                                    value={draft.displayOrder}
                                    disabled={saving}
                                    onChange={(e) =>
                                      updateGroupDraft(group._id, { ...draft, displayOrder: Number(e.target.value) })
                                    }
                                  />
                                </label>
                                <div className="flex gap-2 sm:col-span-2">
                                  <Button
                                    size="sm"
                                    disabled={saving}
                                    onClick={() => void saveGroup(group)}
                                  >
                                    {saving ? "Saving…" : "Save"}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="surface"
                                    disabled={saving}
                                    onClick={() => cancelGroupEdit(group._id)}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="space-y-4 p-4">
                            {deleteBlocker ? (
                              <p
                                className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-muted"
                                role="note"
                              >
                                {deleteBlocker}
                              </p>
                            ) : null}
                            <div>
                              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-fg">
                                <Users className="h-3.5 w-3.5 text-accent" />{" "}
                                Teams in this group
                              </p>
                              {assigned.length ? (
                                <ul className="grid gap-2 sm:grid-cols-2">
                                  {assigned.map((team) => {
                                    const withdrawn =
                                      team.status === "withdrawn";
                                    return (
                                      <li
                                        key={team._id}
                                        className="flex items-center gap-2 rounded-xl border border-line bg-surface/50 px-2.5 py-2 backdrop-blur-md"
                                      >
                                        <SeasonTeamAvatar
                                          name={team.displayName}
                                          muted={withdrawn}
                                        />
                                        <div className="min-w-0 flex-1">
                                          <p
                                            className={
                                              "truncate text-sm font-medium " +
                                              (withdrawn
                                                ? "text-muted"
                                                : "text-fg")
                                            }
                                          >
                                            {team.displayName}
                                          </p>
                                          {!["registered", "active"].includes(
                                            team.status,
                                          ) ? (
                                            <p className="text-xs capitalize text-faint">
                                              {team.status}
                                            </p>
                                          ) : null}
                                        </div>
                                        {!groupsLocked && !withdrawn ? (
                                          <button
                                            type="button"
                                            aria-label={
                                              "Remove " +
                                              team.displayName +
                                              " from " +
                                              group.groupName
                                            }
                                            title="Remove from group"
                                            disabled={saving}
                                            onClick={() =>
                                              void changeGroupAssignment(
                                                team,
                                                "",
                                              )
                                            }
                                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line text-muted transition hover:border-danger hover:bg-danger/10 hover:text-danger disabled:opacity-50"
                                          >
                                            <X className="h-3.5 w-3.5" />
                                          </button>
                                        ) : null}
                                      </li>
                                    );
                                  })}
                                </ul>
                              ) : (
                                <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
                                  No teams in this group yet.
                                  {!groupsLocked && unassignedTeams.length
                                    ? " Add teams from the list below."
                                    : ""}
                                </p>
                              )}
                              {historicalCount > 0 ? (
                                <p className="mt-2 text-xs text-faint">
                                  {historicalCount} historical (withdrawn,
                                  eliminated or completed)
                                </p>
                              ) : null}
                            </div>

                            {!groupsLocked ? (
                              <div className="border-t border-line pt-3">
                                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-fg">
                                  <UserPlus className="h-3.5 w-3.5 text-accent" />{" "}
                                  Add teams
                                  <span className="font-normal text-muted">
                                    · {unassignedTeams.length} available
                                  </span>
                                </p>
                                {unassignedTeams.length ? (
                                  <div className="flex flex-wrap gap-1.5">
                                    {unassignedTeams.map((team) => (
                                      <button
                                        key={team._id}
                                        type="button"
                                        disabled={saving}
                                        aria-label={
                                          "Add " +
                                          team.displayName +
                                          " to " +
                                          group.groupName
                                        }
                                        onClick={() =>
                                          void changeGroupAssignment(
                                            team,
                                            group._id,
                                          )
                                        }
                                        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/50 py-1 pl-1.5 pr-3 text-xs font-medium text-muted backdrop-blur-md transition hover:border-accent hover:bg-accent/10 hover:text-fg disabled:opacity-50"
                                      >
                                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/30 text-accent">
                                          <Plus className="h-3 w-3" />
                                        </span>
                                        {team.displayName}
                                      </button>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-xs text-muted">
                                    {registeredTeams.length
                                      ? "All teams are assigned. Remove a team from a group to make it available again."
                                      : "Register teams to add them here."}
                                  </p>
                                )}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                    {!seasonGroups.length ? (
                      <p className="text-sm text-muted">
                        No groups created for this season.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </GlassCard>

              <GlassCard className="p-5 sm:p-6 lg:col-span-2">
                <SeasonDetailsSectionHeader
                  icon={Lock}
                  title="Setup status & locks"
                  hint="Live dependency counts and lock rules."
                />
                <div className="grid grid-cols-2 gap-3">
                  {[
                    ["Season teams", registeredTeams.length],
                    ["Groups", seasonGroups.length],
                    ["Auction lots", auctionLotCount],
                    ["Fixtures", fixtureCount],
                  ].map(([label, value]) => (
                    <div key={label} className={panel + " px-3 py-2"}>
                      <p className="text-xs text-muted">{label}</p>
                      <p className="font-display text-lg tabular text-fg">
                        {value}
                      </p>
                    </div>
                  ))}
                </div>
                <ul className="mt-4 space-y-1.5 text-xs text-muted">
                  <li className="flex gap-2">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0 text-accent" />
                    Auction rules lock on the first auction lot.
                  </li>
                  <li className="flex gap-2">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0 text-accent" />
                    Points, tiebreakers, match rules and group format lock on
                    the first fixture.
                  </li>
                  <li className="flex gap-2">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0 text-accent" />
                    Completed and Archived seasons are read-only. Archived
                    seasons can never be deleted.
                  </li>
                </ul>
              </GlassCard>
            </div>
  );
}
