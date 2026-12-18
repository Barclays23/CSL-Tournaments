import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowLeftRight, ChevronDown, ChevronUp, Search, UserMinus, UserPlus, Users } from "lucide-react";
import { useConfirm } from "@/contexts/ConfirmContext";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { TONES, ToneHeader, fieldClass } from "@/components/ui/Tones";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getAllManagers, getManagementRoles, updateManager } from "@/services/managerService";
import { transferSeasonTeamManager, updateSeasonTeam } from "@/services/seasonService";
import { canEditSeasonTeamManagers } from "@/utils/seasonTeamPermissions";
import { errorMessage } from "@/utils/errorHandler";
import type { Season, SeasonTeam } from "@/types/season.types";
import type { ManagerResponse } from "@/types/manager.types";

/** Section tone: info (blue). Unassigned list uses accent for variation. */
const info = TONES.info;
const accent = TONES.accent;

const DROPDOWN_PANEL =
  "absolute z-50 w-full overflow-hidden rounded-xl border border-info/40 bg-glass-strong shadow-glass backdrop-blur-2xl";

function getPersonnelMobile(person: ManagerResponse): string {
  return "mobile" in person ? person.mobile : "";
}

function PersonnelPicker({
  personnel,
  value,
  onChange,
  disabled,
}: {
  personnel: ManagerResponse[];
  value: string;
  onChange: (personId: string) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = personnel.find((person) => person._id === value);
  const needle = search.trim().toLowerCase();
  const digits = search.replace(/\D/g, "");
  const filtered = personnel.filter((person) => {
    const mobile = getPersonnelMobile(person);
    return !needle || person.name.toLowerCase().includes(needle) || Boolean(digits && mobile.replace(/\D/g, "").includes(digits));
  });

  return (
    <div className="relative min-w-0">
      <button
        type="button"
        aria-label="Select active unassigned personnel"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => { setOpen((current) => !current); setSearch(""); }}
        className={fieldClass("info", "flex min-h-11 w-full items-center gap-3 text-left disabled:cursor-not-allowed disabled:opacity-50")}
      >
        {selected ? (
          <>
            <Avatar name={selected.name} asset={selected.profilePic} className="h-9 w-9 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{selected.name}</span>
              <span className="block truncate text-xs text-muted">{getPersonnelMobile(selected) || "Mobile unavailable"}</span>
            </span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-muted">Select active unassigned personnel</span>
        )}
        <ChevronDown className="h-4 w-4 shrink-0 text-info" />
      </button>

      {open ? (
        <>
          <button type="button" aria-label="Close personnel options" className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div className={DROPDOWN_PANEL + " left-0 top-full mt-2"}>
            <div className={"border-b p-2 " + info.divider}>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-info" />
                <Input
                  autoFocus
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search name or mobile"
                  className="pl-9"
                />
              </div>
            </div>
            <div role="listbox" aria-label="Available personnel" className="max-h-64 overflow-y-auto p-1">
              {filtered.length ? filtered.map((person) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={person._id === value}
                  key={person._id}
                  onClick={() => { onChange(person._id); setOpen(false); setSearch(""); }}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-info/15 focus-visible:bg-info/15 focus-visible:outline-none aria-selected:bg-info/20"
                >
                  <Avatar name={person.name} asset={person.profilePic} className="h-10 w-10 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-fg">{person.name}</span>
                    <span className="block truncate text-xs text-muted">{getPersonnelMobile(person) || "Mobile unavailable"}</span>
                    {person.role ? <span className="block truncate text-[11px] text-faint">{person.role}</span> : null}
                  </span>
                </button>
              )) : (
                <p className="px-3 py-5 text-center text-xs text-muted">No matching personnel found.</p>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

function TeamDestinationPicker({
  teams,
  value,
  onChange,
  disabled,
  personName,
}: {
  teams: SeasonTeam[];
  value: string;
  onChange: (teamId: string) => void;
  disabled: boolean;
  personName: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = teams.find((team) => team._id === value);
  const needle = search.trim().toLowerCase();
  const filtered = teams.filter((team) => !needle || team.displayName.toLowerCase().includes(needle));

  return (
    <div className="relative min-w-0 flex-1">
      <button
        type="button"
        aria-label={`Transfer ${personName} to another team`}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => { setOpen((current) => !current); setSearch(""); }}
        className={fieldClass("info", "flex min-h-9 w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs disabled:cursor-not-allowed disabled:opacity-50")}
      >
        {selected ? (
          <>
            <Avatar name={selected.displayName} asset={selected.team?.logo ?? selected.logoSnapshot} className="h-7 w-7 shrink-0 rounded-lg" />
            <span className="min-w-0 flex-1 truncate font-semibold">{selected.displayName}</span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-muted">Transfer to…</span>
        )}
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-info" />
      </button>

      {open ? (
        <>
          <button type="button" aria-label="Close team options" className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div className={DROPDOWN_PANEL + " bottom-full left-0 mb-2"}>
            <div className={"border-b p-2 " + info.divider}>
              <Input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search teams" className="h-9" />
            </div>
            <div role="listbox" aria-label="Destination teams" className="max-h-56 overflow-y-auto p-1">
              {filtered.length ? filtered.map((team) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={team._id === value}
                  key={team._id}
                  onClick={() => { onChange(team._id); setOpen(false); setSearch(""); }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition hover:bg-info/15 focus-visible:bg-info/15 focus-visible:outline-none aria-selected:bg-info/20"
                >
                  <Avatar name={team.displayName} asset={team.team?.logo ?? team.logoSnapshot} className="h-8 w-8 shrink-0 rounded-lg" />
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-fg">{team.displayName}</span>
                  {team.group ? <span className="shrink-0 text-[10px] text-muted">{team.group.groupName}</span> : null}
                </button>
              )) : (
                <p className="px-3 py-5 text-center text-xs text-muted">No matching teams found.</p>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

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
  const [showUnassignedPersonnel, setShowUnassignedPersonnel] = useState(false);
  const managersQuery = useServiceQuery(() => getAllManagers(), [selected._id]);
  const rolesQuery = useServiceQuery(() => getManagementRoles(), []);
  const personnel = managersQuery.data?.data ?? [];
  const roleGroups = rolesQuery.data?.data ?? [];
  const assignmentsEditable = canEditSeasonTeamManagers(selected.status);
  const assignedIds = useMemo(() => new Set(registeredTeams.flatMap((team) => team.managerRefs)), [registeredTeams]);
  const unassignedPersonnel = personnel.filter((person) => person.status === "active" && !assignedIds.has(person._id));
  const roleOptions = roleGroups.flatMap((group) => group.roles);

  const assignPersonnel = async (team: SeasonTeam) => {
    const managerId = selectedPersonnelByTeam[team._id];
    if (!managerId) return;
    setSaving(true);
    try {
      await updateSeasonTeam(selected._id, team._id, { managerIds: [...team.managerRefs, managerId] });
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
      <div
        key={person._id}
        className={"grid gap-3 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,0.8fr)] " + info.cardOff}
      >
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={person.name} asset={person.profilePic} className="h-11 w-11 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-fg">{person.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge tone="info">{person.role || "Position not set"}</Badge>
              {person.status === "inactive" ? <Badge tone="danger">Inactive</Badge> : null}
              <span className="text-[11px] text-muted">Default team: {person.defaultTeam?.name ?? "None"}</span>
            </div>
          </div>
        </div>
        <div className="grid gap-2">
          <label className="grid gap-1 text-[11px]">
            Management position (master profile)
            <Select
              className={info.input}
              value={currentRoleIsLegacy ? "" : person.role ?? ""}
              onChange={(event) => void changeGlobalRole(person, event.currentTarget.value)}
              disabled={saving || rolesQuery.loading}
            >
              <option value="">Select a position</option>
              {roleGroups.map((group) => (
                <optgroup key={group.category} label={group.category}>
                  {group.roles.map((role) => <option key={role} value={role}>{role}</option>)}
                </optgroup>
              ))}
            </Select>
            {currentRoleIsLegacy ? (
              <span className="font-normal text-muted">Current saved position: {person.role}. Select a supported position to change it.</span>
            ) : null}
          </label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="danger" disabled={!assignmentsEditable || saving} onClick={() => void removePersonnel(team, person)}>
              <UserMinus className="h-3.5 w-3.5" /> Remove
            </Button>
            {canTransfer ? (
              <div className="flex min-w-0 flex-1 gap-2">
                <TeamDestinationPicker
                  teams={otherTeams}
                  value={transferDestinations[person._id] ?? ""}
                  onChange={(value) => setTransferDestinations((current) => ({ ...current, [person._id]: value }))}
                  disabled={saving}
                  personName={person.name}
                />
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
    <section className={"relative overflow-hidden rounded-2xl border p-5 sm:p-6 " + info.glass + " " + info.labels}>
      <div aria-hidden="true" className={"pointer-events-none absolute inset-0 " + info.glow} />
      <div className="relative">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <ToneHeader
            tone="info"
            as="h2"
            icon={<Users className="h-5 w-5" />}
            title="Management Personnel"
            description="Manage season assignments, personnel transfers and global management positions."
          />
          <Link to="/admin/managers" className="text-xs font-semibold text-info underline underline-offset-4">
            Management Personnel directory
          </Link>
        </div>

        {!assignmentsEditable ? (
          <p className={"mb-4 rounded-xl border px-3 py-2 text-xs text-muted " + info.note.split(" ").slice(0, 2).join(" ")}>
            Assignments are read-only because this season is {selected.status}. Master profile positions can still be maintained.
          </p>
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
              <section key={team._id} className={"rounded-2xl border p-4 " + info.section}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={team.displayName} asset={team.team?.logo ?? team.logoSnapshot} className="h-12 w-12 rounded-xl" />
                    <div>
                      <h3 className="font-semibold text-fg">{team.displayName}</h3>
                      <p className="text-xs text-muted">{assignedPersonnel.length} assigned personnel</p>
                    </div>
                  </div>
                  <Badge tone={assignedPersonnel.length ? "accent" : "info"}>
                    {assignedPersonnel.length ? "Staff assigned" : "No personnel assigned"}
                  </Badge>
                </div>
                <div className="grid gap-2">
                  {assignedPersonnel.length ? assignedPersonnel.map((person) => renderPerson(team, person)) : (
                    <p className={"rounded-xl border border-dashed px-3 py-4 text-center text-xs text-muted " + info.divider}>
                      No Management Personnel assigned to this team.
                    </p>
                  )}
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <PersonnelPicker
                    personnel={unassignedPersonnel}
                    value={selectedPersonnelByTeam[team._id] ?? ""}
                    onChange={(value) => setSelectedPersonnelByTeam((current) => ({ ...current, [team._id]: value }))}
                    disabled={!assignmentsEditable || saving || unassignedPersonnel.length === 0}
                  />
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

        {/* Unassigned personnel – accent tone for contrast */}
        <section className={"mt-6 rounded-2xl border p-4 " + accent.section + " " + accent.labels}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className={"font-semibold " + accent.text}>Unassigned Personnel</h3>
              <p className="text-xs text-muted">Active people who are not assigned to a team in this season.</p>
            </div>
            <Button
              size="sm"
              variant="surface"
              aria-expanded={showUnassignedPersonnel}
              onClick={() => setShowUnassignedPersonnel((current) => !current)}
            >
              {showUnassignedPersonnel ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              {showUnassignedPersonnel ? "Hide unassigned" : "Show unassigned"}
              <Badge tone="accent">{unassignedPersonnel.length}</Badge>
            </Button>
          </div>
          {showUnassignedPersonnel ? (
            unassignedPersonnel.length ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {unassignedPersonnel.map((person) => (
                  <div key={person._id} className={"flex items-center gap-3 rounded-xl border p-3 " + accent.cardOff}>
                    <Avatar name={person.name} asset={person.profilePic} className="h-10 w-10" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-fg">{person.name}</p>
                      <p className="truncate text-xs text-muted">
                        {person.role ?? "Position not set"} · Default team: {person.defaultTeam?.name ?? "None"}
                      </p>
                      <p className="truncate text-xs text-faint">{getPersonnelMobile(person) || "Mobile unavailable"}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-muted">Every active person is currently assigned, or there are no active personnel profiles.</p>
            )
          ) : null}
        </section>
      </div>
    </section>
  );
}