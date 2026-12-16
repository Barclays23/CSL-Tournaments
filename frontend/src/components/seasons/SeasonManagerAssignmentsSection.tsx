import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowLeftRight, UserMinus, UserPlus, Users } from "lucide-react";
import { useConfirm } from "@/contexts/ConfirmContext";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { GlassCard } from "@/components/ui/GlassCard";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getAllManagers, getManagementRoles, updateManager } from "@/services/managerService";
import { transferSeasonTeamManager, updateSeasonTeam } from "@/services/seasonService";
import { canEditSeasonTeamManagers } from "@/utils/seasonTeamPermissions";
import { errorMessage } from "@/utils/errorHandler";
import type { Season, SeasonTeam } from "@/types/season.types";
import type { ManagerResponse } from "@/types/manager.types";

interface SeasonManagerAssignmentsSectionProps {
  selected: Season;
  registeredTeams: SeasonTeam[];
  saving: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  onRefresh: () => void;
}

export function SeasonManagerAssignmentsSection({
  selected,
  registeredTeams,
  saving,
  setSaving,
  onRefresh,
}: SeasonManagerAssignmentsSectionProps) {
  const confirm = useConfirm();
  const [selectedPersonnelByTeam, setSelectedPersonnelByTeam] = useState<Record<string, string>>({});
  const [transferDestinations, setTransferDestinations] = useState<Record<string, string>>({});
  const managersQuery = useServiceQuery(() => getAllManagers(), [selected._id]);
  const rolesQuery = useServiceQuery(() => getManagementRoles(), []);
  const personnel = managersQuery.data?.data ?? [];
  const roleGroups = rolesQuery.data?.data ?? [];
  const assignmentsEditable = canEditSeasonTeamManagers(selected.status);
  const assignedIds = useMemo(
    () => new Set(registeredTeams.flatMap((team) => team.managerRefs)),
    [registeredTeams],
  );
  const unassignedPersonnel = personnel.filter(
    (person) => person.status === "active" && !assignedIds.has(person._id),
  );
  const roleOptions = roleGroups.flatMap((group) => group.roles);

  const assignPersonnel = async (team: SeasonTeam) => {
    const managerId = selectedPersonnelByTeam[team._id];
    if (!managerId) return;
    setSaving(true);
    try {
      await updateSeasonTeam(selected._id, team._id, {
        managerIds: [...team.managerRefs, managerId],
      });
      setSelectedPersonnelByTeam((current) => ({ ...current, [team._id]: "" }));
      toast.success("Management Personnel assigned. Their default team affiliation was updated.");
      onRefresh();
      managersQuery.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const removePersonnel = async (team: SeasonTeam, person: ManagerResponse) => {
    const yes = await confirm({
      title: `Remove ${person.name} from ${team.displayName}?`,
      description: "This removes only this season assignment. The person's default team affiliation and other seasons remain unchanged.",
      confirmLabel: "Remove personnel",
      danger: true,
    });
    if (!yes) return;
    setSaving(true);
    try {
      await updateSeasonTeam(selected._id, team._id, {
        managerIds: team.managerRefs.filter((managerId) => managerId !== person._id),
      });
      toast.success("Season assignment removed");
      onRefresh();
      managersQuery.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const transferPersonnel = async (source: SeasonTeam, person: ManagerResponse) => {
    const destinationId = transferDestinations[person._id];
    const destination = registeredTeams.find((team) => team._id === destinationId);
    if (!destination) {
      toast.error("Select a destination team");
      return;
    }
    const yes = await confirm({
      title: `Transfer ${person.name}?`,
      description: `Move this person from ${source.displayName} to ${destination.displayName}? Both season assignments and the default team affiliation will be updated together.`,
      confirmLabel: "Transfer personnel",
    });
    if (!yes) return;
    setSaving(true);
    try {
      await transferSeasonTeamManager(selected._id, destination._id, person._id, source._id);
      setTransferDestinations((current) => ({ ...current, [person._id]: "" }));
      toast.success("Management Personnel transferred");
      onRefresh();
      managersQuery.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const changeGlobalRole = async (person: ManagerResponse, role: string) => {
    if (!role || role === person.role) return;
    const yes = await confirm({
      title: `Change ${person.name}'s management position?`,
      description: "This updates the master Management Personnel profile. The new position will appear in every season where this person is assigned.",
      confirmLabel: "Update master profile",
    });
    if (!yes) return;
    setSaving(true);
    try {
      await updateManager(person._id, { role });
      toast.success("Master profile position updated across seasons");
      managersQuery.reload();
      onRefresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const renderPerson = (team: SeasonTeam, person: ManagerResponse) => {
    const canTransfer = assignmentsEditable && person.status === "active";
    const otherTeams = registeredTeams.filter((candidate) => candidate._id !== team._id);
    const currentRoleIsLegacy = Boolean(person.role && !roleOptions.includes(person.role));
    return (
      <div key={person._id} className="grid gap-3 rounded-xl border border-line bg-surface/40 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,0.8fr)]">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={person.name} asset={person.profilePic} className="h-11 w-11 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-fg">{person.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge>{person.role || "Position not set"}</Badge>
              {person.status === "inactive" ? <Badge tone="danger">Inactive</Badge> : null}
              <span className="text-[11px] text-muted">Default team: {person.defaultTeam?.name ?? "None"}</span>
            </div>
          </div>
        </div>
        <div className="grid gap-2">
          <label className="grid gap-1 text-[11px] font-medium text-muted">
            Management position (master profile)
            <Select
              value={person.role ?? ""}
              onChange={(event) => void changeGlobalRole(person, event.currentTarget.value)}
              disabled={saving || rolesQuery.loading}
            >
              <option value="">Select a position</option>
              {currentRoleIsLegacy ? <option value={person.role ?? ""}>Legacy: {person.role}</option> : null}
              {roleGroups.map((group) => (
                <optgroup key={group.category} label={group.category}>
                  {group.roles.map((role) => <option key={role} value={role}>{role}</option>)}
                </optgroup>
              ))}
            </Select>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="danger"
              disabled={!assignmentsEditable || saving}
              onClick={() => void removePersonnel(team, person)}
            >
              <UserMinus className="h-3.5 w-3.5" /> Remove
            </Button>
            {canTransfer ? (
              <div className="flex min-w-0 flex-1 gap-2">
                <Select
                  value={transferDestinations[person._id] ?? ""}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setTransferDestinations((current) => ({ ...current, [person._id]: value }));
                  }}
                  disabled={saving}
                  aria-label={`Transfer ${person.name} to another team`}
                >
                  <option value="">Transfer to…</option>
                  {otherTeams.map((candidate) => <option key={candidate._id} value={candidate._id}>{candidate.displayName}</option>)}
                </Select>
                <Button size="sm" variant="surface" disabled={saving || !transferDestinations[person._id]} onClick={() => void transferPersonnel(team, person)}>
                  <ArrowLeftRight className="h-3.5 w-3.5" /> Transfer
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface/60 text-accent">
            <Users className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-xl text-fg">Management Personnel</h3>
            <p className="mt-0.5 text-xs text-muted">Manage season assignments, personnel transfers and global management positions.</p>
          </div>
        </div>
        <Link to="/admin/managers" className="text-xs font-semibold text-accent underline underline-offset-4">Management Personnel directory</Link>
      </div>

      {!assignmentsEditable ? (
        <p className="mb-4 rounded-xl border border-line bg-surface/40 px-3 py-2 text-xs text-muted">Assignments are read-only because this season is {selected.status}. Master profile positions can still be maintained.</p>
      ) : null}
      {managersQuery.loading || rolesQuery.loading ? <Skeleton className="h-24 rounded-xl" /> : null}
      {managersQuery.error ? <ErrorState message={managersQuery.error} onRetry={managersQuery.reload} /> : null}
      {rolesQuery.error ? <ErrorState message={rolesQuery.error} onRetry={rolesQuery.reload} /> : null}

      <div className="grid gap-4">
        {registeredTeams.map((team) => {
          const assignedPersonnel = team.managerRefs
            .map((managerId) => personnel.find((person) => person._id === managerId))
            .filter((person): person is ManagerResponse => Boolean(person));
          return (
            <section key={team._id} className="rounded-2xl border border-line bg-surface/30 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar name={team.displayName} asset={team.team?.logo ?? team.logoSnapshot} className="h-12 w-12 rounded-xl" />
                  <div>
                    <h4 className="font-semibold text-fg">{team.displayName}</h4>
                    <p className="text-xs text-muted">{assignedPersonnel.length} assigned personnel</p>
                  </div>
                </div>
                <Badge tone={assignedPersonnel.length ? "accent" : "info"}>{assignedPersonnel.length ? "Staff assigned" : "No personnel assigned"}</Badge>
              </div>
              <div className="grid gap-2">
                {assignedPersonnel.length ? assignedPersonnel.map((person) => renderPerson(team, person)) : (
                  <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs text-muted">No Management Personnel assigned to this team.</p>
                )}
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Select
                  value={selectedPersonnelByTeam[team._id] ?? ""}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setSelectedPersonnelByTeam((current) => ({ ...current, [team._id]: value }));
                  }}
                  disabled={!assignmentsEditable || saving || unassignedPersonnel.length === 0}
                >
                  <option value="">Select active unassigned personnel</option>
                  {unassignedPersonnel.map((person) => (
                    <option key={person._id} value={person._id}>{person.name} · {person.role ?? "Position not set"}</option>
                  ))}
                </Select>
                <Button
                  variant="surface"
                  disabled={!assignmentsEditable || saving || !selectedPersonnelByTeam[team._id]}
                  onClick={() => void assignPersonnel(team)}
                >
                  <UserPlus className="h-4 w-4" /> Assign personnel
                </Button>
              </div>
            </section>
          );
        })}
      </div>

      <section className="mt-6 border-t border-line pt-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h4 className="font-semibold text-fg">Unassigned Personnel</h4>
            <p className="text-xs text-muted">Active people who are not assigned to a team in this season.</p>
          </div>
          <Badge>{unassignedPersonnel.length}</Badge>
        </div>
        {unassignedPersonnel.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {unassignedPersonnel.map((person) => (
              <div key={person._id} className="flex items-center gap-3 rounded-xl border border-line bg-surface/40 p-3">
                <Avatar name={person.name} asset={person.profilePic} className="h-10 w-10" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-fg">{person.name}</p>
                  <p className="truncate text-xs text-muted">{person.role ?? "Position not set"} · Default team: {person.defaultTeam?.name ?? "None"}</p>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="text-xs text-muted">Every active person is currently assigned, or there are no active personnel profiles.</p>}
      </section>
    </GlassCard>
  );
}
