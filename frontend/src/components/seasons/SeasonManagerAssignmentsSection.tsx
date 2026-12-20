import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Search,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";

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
import {
  getAllManagers,
  getManagementRoles,
  updateManager,
} from "@/services/managerService";
import {
  transferSeasonTeamManager,
  updateSeasonTeam,
} from "@/services/seasonService";

import { canEditSeasonTeamManagers } from "@/utils/seasonTeamPermissions";
import { errorMessage } from "@/utils/errorHandler";

import type { Season, SeasonTeam } from "@/types/season.types";
import type { ManagerResponse } from "@/types/manager.types";

/* -------------------------------------------------------------------------- */
/* Shared styles and types                                                    */
/* -------------------------------------------------------------------------- */

const info = TONES.info;
const accent = TONES.accent;

const DROPDOWN_PANEL =
  "absolute z-50 w-full overflow-hidden rounded-xl border border-info/40 bg-glass-strong shadow-glass backdrop-blur-2xl";

interface RoleGroup {
  category: string;
  roles: string[];
}

function getPersonnelMobile(person: ManagerResponse): string {
  return "mobile" in person ? person.mobile : "";
}

/* -------------------------------------------------------------------------- */
/* Team selector card                                                         */
/* -------------------------------------------------------------------------- */

interface TeamSelectorCardProps {
  team: SeasonTeam;
  selected: boolean;
  onSelect: () => void;
}

function TeamSelectorCard({
  team,
  selected,
  onSelect,
}: TeamSelectorCardProps) {
  const count = team.managerRefs.length;

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`
        group relative flex min-w-0 items-center gap-2.5 overflow-hidden
        rounded-xl border p-2.5 text-left
        transition-all duration-200 ease-out
        hover:-translate-y-0.5 hover:shadow-md
        active:scale-[0.98]
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/50
        motion-reduce:transform-none motion-reduce:transition-none
        ${
          selected
            ? `${info.cardOn} ring-1 ring-info/20 shadow-md shadow-info/10`
            : `${info.cardOff} hover:shadow-info/10`
        }
      `}
    >
      <Avatar
        name={team.displayName}
        asset={team.team?.logo ?? team.logoSnapshot}
        className={`
          h-10 w-10 shrink-0 rounded-lg
          transition-transform duration-200
          group-hover:scale-105
          ${selected ? "ring-2 ring-info/30" : ""}
        `}
      />

      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-bold text-fg sm:text-sm">
          {team.displayName}
        </p>

        <p className="mt-0.5 text-[10px] text-muted sm:text-[11px]">
          {count} {count === 1 ? "person" : "personnel"}
        </p>
      </div>

      <div className="shrink-0">
        {selected ? (
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-info/20 text-info">
            <Check className="h-3.5 w-3.5" />
          </span>
        ) : (
          <span
            className={`
              block h-2 w-2 rounded-full
              ${count ? "bg-success" : "bg-muted/50"}
            `}
          />
        )}
      </div>

      {selected ? (
        <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-info" />
      ) : null}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Personnel picker                                                           */
/* -------------------------------------------------------------------------- */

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

    return (
      !needle ||
      person.name.toLowerCase().includes(needle) ||
      Boolean(digits && mobile.replace(/\D/g, "").includes(digits))
    );
  });

  return (
    <div className="relative min-w-0">
      <button
        type="button"
        aria-label="Select active unassigned personnel"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          setOpen((current) => !current);
          setSearch("");
        }}
        className={fieldClass(
          "info",
          "flex min-h-9 w-full items-center gap-2 !px-2.5 !py-1.5 text-left text-xs disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        {selected ? (
          <>
            <Avatar
              name={selected.name}
              asset={selected.profilePic}
              className="h-7 w-7 shrink-0"
            />

            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">
                {selected.name}
              </span>

              <span className="block truncate text-[10px] text-muted">
                {getPersonnelMobile(selected) || "Mobile unavailable"}
              </span>
            </span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-muted">
            Select personnel...
          </span>
        )}

        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-info" />
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close personnel options"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setOpen(false)}
          />

          <div className={DROPDOWN_PANEL + " left-0 top-full mt-2"}>
            <div className={"border-b p-2 " + info.divider}>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-info" />

                <Input
                  autoFocus
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search name or mobile"
                  className="!h-8 !min-h-8 pl-8 text-xs"
                />
              </div>
            </div>

            <div
              role="listbox"
              aria-label="Available personnel"
              className="max-h-56 overflow-y-auto p-1"
            >
              {filtered.length ? (
                filtered.map((person) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={person._id === value}
                    key={person._id}
                    onClick={() => {
                      onChange(person._id);
                      setOpen(false);
                      setSearch("");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-info/15 focus-visible:bg-info/15 focus-visible:outline-none aria-selected:bg-info/20"
                  >
                    <Avatar
                      name={person.name}
                      asset={person.profilePic}
                      className="h-8 w-8 shrink-0"
                    />

                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-fg">
                        {person.name}
                      </span>

                      <span className="block truncate text-[10px] text-muted">
                        {getPersonnelMobile(person) || "Mobile unavailable"}
                      </span>

                      {person.role ? (
                        <span className="block truncate text-[10px] text-faint">
                          {person.role}
                        </span>
                      ) : null}
                    </span>
                  </button>
                ))
              ) : (
                <p className="px-3 py-4 text-center text-xs text-muted">
                  No matching personnel found.
                </p>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Transfer destination picker                                                */
/* -------------------------------------------------------------------------- */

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

  const filtered = teams.filter(
    (team) =>
      !needle || team.displayName.toLowerCase().includes(needle),
  );

  return (
    <div className="relative min-w-0 flex-1">
      <button
        type="button"
        aria-label={`Transfer ${personName} to another team`}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled || teams.length === 0}
        onClick={() => {
          setOpen((current) => !current);
          setSearch("");
        }}
        className={fieldClass(
          "info",
          "flex min-h-8 w-full items-center gap-1.5 !px-2 !py-1 text-left text-[11px] disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        {selected ? (
          <>
            <Avatar
              name={selected.displayName}
              asset={selected.team?.logo ?? selected.logoSnapshot}
              className="h-6 w-6 shrink-0 rounded-md"
            />

            <span className="min-w-0 flex-1 truncate font-medium">
              {selected.displayName}
            </span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-muted">
            Transfer to...
          </span>
        )}

        <ChevronDown className="h-3 w-3 shrink-0 text-info" />
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close team options"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setOpen(false)}
          />

          <div className={DROPDOWN_PANEL + " bottom-full left-0 mb-2"}>
            <div className={"border-b p-2 " + info.divider}>
              <Input
                autoFocus
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search teams"
                className="!h-8 !min-h-8 text-xs"
              />
            </div>

            <div
              role="listbox"
              aria-label="Destination teams"
              className="max-h-52 overflow-y-auto p-1"
            >
              {filtered.length ? (
                filtered.map((team) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={team._id === value}
                    key={team._id}
                    onClick={() => {
                      onChange(team._id);
                      setOpen(false);
                      setSearch("");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-info/15 focus-visible:bg-info/15 focus-visible:outline-none aria-selected:bg-info/20"
                  >
                    <Avatar
                      name={team.displayName}
                      asset={team.team?.logo ?? team.logoSnapshot}
                      className="h-7 w-7 shrink-0 rounded-md"
                    />

                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-fg">
                      {team.displayName}
                    </span>

                    {team.group ? (
                      <span className="shrink-0 text-[10px] text-muted">
                        {team.group.groupName}
                      </span>
                    ) : null}
                  </button>
                ))
              ) : (
                <p className="px-3 py-4 text-center text-xs text-muted">
                  No matching teams found.
                </p>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Assigned personnel row                                                     */
/* -------------------------------------------------------------------------- */

interface AssignedPersonnelRowProps {
  team: SeasonTeam;
  person: ManagerResponse;
  registeredTeams: SeasonTeam[];
  roleGroups: RoleGroup[];
  roleOptions: string[];
  transferDestination: string;
  onTransferDestinationChange: (value: string) => void;
  assignmentsEditable: boolean;
  saving: boolean;
  onChangeRole: (person: ManagerResponse, role: string) => void;
  onRemove: (team: SeasonTeam, person: ManagerResponse) => void;
  onTransfer: (team: SeasonTeam, person: ManagerResponse) => void;
}

function AssignedPersonnelRow({
  team,
  person,
  registeredTeams,
  roleGroups,
  roleOptions,
  transferDestination,
  onTransferDestinationChange,
  assignmentsEditable,
  saving,
  onChangeRole,
  onRemove,
  onTransfer,
}: AssignedPersonnelRowProps) {
  const otherTeams = registeredTeams.filter(
    (candidate) => candidate._id !== team._id,
  );

  const currentRoleIsLegacy = Boolean(
    person.role && !roleOptions.includes(person.role),
  );

  const canTransfer =
    assignmentsEditable && person.status === "active";

  return (
    <div
      className={
        "grid min-w-0 gap-2 rounded-lg border p-2.5 " +
        "transition-colors duration-200 " +
        "sm:grid-cols-[minmax(140px,0.8fr)_minmax(160px,0.9fr)] " +
        "xl:grid-cols-[minmax(150px,0.8fr)_minmax(150px,0.9fr)_minmax(180px,1.2fr)] " +
        info.cardOff
      }
    >
      {/* Person details */}

      <div className="flex min-w-0 items-center gap-2">
        <Avatar
          name={person.name}
          asset={person.profilePic}
          className="h-9 w-9 shrink-0"
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-xs font-semibold text-fg">
              {person.name}
            </p>

            {person.status === "inactive" ? (
              <Badge tone="danger">Inactive</Badge>
            ) : null}
          </div>

          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1">
            <Badge tone="info">
              {person.role || "Position not set"}
            </Badge>

            <span className="truncate text-[10px] text-muted">
              Default: {person.defaultTeam?.name ?? "None"}
            </span>
          </div>
        </div>
      </div>

      {/* Global management position */}

      <div className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-[10px] font-medium text-muted">
          Position
        </span>

        <div className="min-w-0 flex-1">
          <Select
            className={info.input + " !h-8 !min-h-8 !px-2 !py-1 text-xs"}
            value={currentRoleIsLegacy ? "" : person.role ?? ""}
            onChange={(event) =>
              onChangeRole(person, event.currentTarget.value)
            }
            disabled={saving}
          >
            <option value="">Select position</option>

            {roleGroups.map((group) => (
              <optgroup key={group.category} label={group.category}>
                {group.roles.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </div>
      </div>

      {/* Assignment actions */}

      <div className="flex min-w-0 items-center gap-1.5 sm:col-span-2 xl:col-span-1">
        {canTransfer ? (
          <>
            <div className="min-w-0 flex-1">
              <TeamDestinationPicker
                teams={otherTeams}
                value={transferDestination}
                onChange={onTransferDestinationChange}
                disabled={saving}
                personName={person.name}
              />
            </div>

            <Button
              size="sm"
              variant="surface"
              disabled={saving || !transferDestination}
              onClick={() => onTransfer(team, person)}
              className="shrink-0"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Transfer</span>
            </Button>
          </>
        ) : null}

        {/* Remove assignment */}

        <button
          type="button"
          title="Remove from team"
          aria-label={`Remove ${person.name} from ${team.displayName}`}
          disabled={!assignmentsEditable || saving}
          onClick={() => onRemove(team, person)}
          className="
            ml-auto flex h-8 w-8 shrink-0 items-center justify-center
            rounded-lg text-muted
            transition-colors duration-150
            hover:bg-danger/10 hover:text-danger
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40
            disabled:cursor-not-allowed disabled:opacity-40
          "
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {currentRoleIsLegacy ? (
        <p className="text-[10px] text-muted sm:col-span-2 xl:col-span-3">
          Current saved position: {person.role}. Select a supported
          position to change it.
        </p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main section                                                               */
/* -------------------------------------------------------------------------- */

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

  const [activeTeamId, setActiveTeamId] = useState(
    () => registeredTeams[0]?._id ?? "",
  );

  const [selectedPersonnelByTeam, setSelectedPersonnelByTeam] = useState<
    Record<string, string>
  >({});

  const [transferDestinations, setTransferDestinations] = useState<
    Record<string, string>
  >({});

  const [showUnassignedPersonnel, setShowUnassignedPersonnel] =
    useState(false);

  const panelRef = useRef<HTMLDivElement>(null);

  const managersQuery = useServiceQuery(
    () => getAllManagers(),
    [selected._id],
  );

  const rolesQuery = useServiceQuery(
    () => getManagementRoles(),
    [],
  );

  const personnel = managersQuery.data?.data ?? [];
  const roleGroups = rolesQuery.data?.data ?? [];

  const assignmentsEditable = canEditSeasonTeamManagers(
    selected.status,
  );

  /* Keep the active team valid if registrations change. */

  useEffect(() => {
    if (!registeredTeams.length) {
      setActiveTeamId("");
      return;
    }

    const activeTeamStillExists = registeredTeams.some(
      (team) => team._id === activeTeamId,
    );

    if (!activeTeamStillExists) {
      setActiveTeamId(registeredTeams[0]._id);
    }
  }, [registeredTeams, activeTeamId]);

  const activeTeam =
    registeredTeams.find((team) => team._id === activeTeamId) ??
    registeredTeams[0];

  const activeTeamKey = activeTeam?._id ?? "";

  /* Animate the selected team's panel when switching teams. */

  useEffect(() => {
    const element = panelRef.current;

    if (!element || !activeTeamKey) return;
    if (typeof element.animate !== "function") return;

    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduceMotion) return;

    const animation = element.animate(
      [
        {
          opacity: 0,
          transform: "translateY(8px)",
        },
        {
          opacity: 1,
          transform: "translateY(0)",
        },
      ],
      {
        duration: 220,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    );

    return () => animation.cancel();
  }, [activeTeamKey]);

  /* Personnel assignment lookup. */

  const assignedIds = useMemo(
    () =>
      new Set(
        registeredTeams.flatMap((team) => team.managerRefs),
      ),
    [registeredTeams],
  );

  const unassignedPersonnel = personnel.filter(
    (person) =>
      person.status === "active" && !assignedIds.has(person._id),
  );

  const roleOptions = roleGroups.flatMap((group) => group.roles);

  const activeAssignedPersonnel = activeTeam
    ? activeTeam.managerRefs
        .map((managerId) =>
          personnel.find((person) => person._id === managerId),
        )
        .filter(
          (person): person is ManagerResponse => Boolean(person),
        )
    : [];

  /* ------------------------------------------------------------------------ */
  /* Assign personnel                                                         */
  /* ------------------------------------------------------------------------ */

  const assignPersonnel = async (team: SeasonTeam) => {
    const managerId = selectedPersonnelByTeam[team._id];

    if (!managerId) return;

    setSaving(true);

    try {
      await updateSeasonTeam(selected._id, team._id, {
        managerIds: [...team.managerRefs, managerId],
      });

      setSelectedPersonnelByTeam((current) => ({
        ...current,
        [team._id]: "",
      }));

      toast.success(
        "Management Personnel assigned. Their default team affiliation was updated.",
      );

      onRefresh();
      managersQuery.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  /* ------------------------------------------------------------------------ */
  /* Remove personnel                                                         */
  /* ------------------------------------------------------------------------ */

  const removePersonnel = async (
    team: SeasonTeam,
    person: ManagerResponse,
  ) => {
    const yes = await confirm({
      title: `Remove ${person.name} from ${team.displayName}?`,
      description:
        "This removes only this season assignment. The person's default team affiliation and other seasons remain unchanged.",
      confirmLabel: "Remove personnel",
      danger: true,
    });

    if (!yes) return;

    setSaving(true);

    try {
      await updateSeasonTeam(selected._id, team._id, {
        managerIds: team.managerRefs.filter(
          (managerId) => managerId !== person._id,
        ),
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

  /* ------------------------------------------------------------------------ */
  /* Transfer personnel                                                       */
  /* ------------------------------------------------------------------------ */

  const transferPersonnel = async (
    source: SeasonTeam,
    person: ManagerResponse,
  ) => {
    const destinationId = transferDestinations[person._id];

    const destination = registeredTeams.find(
      (team) => team._id === destinationId,
    );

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
      await transferSeasonTeamManager(
        selected._id,
        destination._id,
        person._id,
        source._id,
      );

      setTransferDestinations((current) => ({
        ...current,
        [person._id]: "",
      }));

      toast.success("Management Personnel transferred");

      onRefresh();
      managersQuery.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  /* ------------------------------------------------------------------------ */
  /* Change global master profile role                                        */
  /* ------------------------------------------------------------------------ */

  const changeGlobalRole = async (
    person: ManagerResponse,
    role: string,
  ) => {
    if (!role || role === person.role) return;

    const yes = await confirm({
      title: `Change ${person.name}'s management position?`,
      description:
        "This updates the master Management Personnel profile. The new position will appear in every season where this person is assigned.",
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

  /* ------------------------------------------------------------------------ */
  /* Render                                                                   */
  /* ------------------------------------------------------------------------ */

  return (
    <section
      className={
        "relative overflow-hidden rounded-xl border p-3 sm:p-4 " +
        info.glass +
        " " +
        info.labels
      }
    >
      <div
        aria-hidden="true"
        className={
          "pointer-events-none absolute inset-0 " + info.glow
        }
      />

      <div className="relative">
        {/* Section heading */}

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <ToneHeader
            tone="info"
            as="h2"
            icon={<Users className="h-4 w-4" />}
            title="Management Personnel"
            description="Select a team to manage its personnel."
          />

          <Link
            to="/admin/managers"
            className="text-[11px] font-semibold text-info underline underline-offset-4"
          >
            Personnel directory
          </Link>
        </div>

        {/* Loading and errors */}

        {managersQuery.loading || rolesQuery.loading ? (
          <Skeleton className="mb-3 h-16 rounded-lg" />
        ) : null}

        {managersQuery.error ? (
          <ErrorState
            message={managersQuery.error}
            onRetry={managersQuery.reload}
          />
        ) : null}

        {rolesQuery.error ? (
          <ErrorState
            message={rolesQuery.error}
            onRetry={rolesQuery.reload}
          />
        ) : null}

        {/* Lifecycle notice */}

        {!assignmentsEditable ? (
          <p className={"mb-3 rounded-lg border p-2.5 text-xs " + info.note}>
            Team assignments are read-only because this season is{" "}
            {selected.status}. Master profile positions can still be
            maintained.
          </p>
        ) : null}

        {/* ---------------------------------------------------------------- */}
        {/* Team selector                                                     */}
        {/* ---------------------------------------------------------------- */}

        <div className="mb-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Select team
            </h3>

            <span className="text-[10px] text-muted">
              {registeredTeams.length} teams
            </span>
          </div>

          {registeredTeams.length ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {registeredTeams.map((team) => (
                <TeamSelectorCard
                  key={team._id}
                  team={team}
                  selected={team._id === activeTeamKey}
                  onSelect={() => setActiveTeamId(team._id)}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-info/30 px-4 py-8 text-center">
              <Users className="mx-auto mb-2 h-7 w-7 text-muted" />

              <p className="text-sm font-semibold text-fg">
                No participating teams
              </p>

              <p className="mt-1 text-xs text-muted">
                Register teams in the Participating Teams section first.
              </p>
            </div>
          )}
        </div>

        {/* ---------------------------------------------------------------- */}
        {/* Selected team content                                             */}
        {/* ---------------------------------------------------------------- */}

        {activeTeam ? (
          <div
            key={activeTeam._id}
            ref={panelRef}
            className={
              "grid grid-cols-1 overflow-visible rounded-xl border " +
              "border-info/20 " +
              "lg:grid-cols-[180px_minmax(0,1fr)] " +
              info.section
            }
          >
            {/* Team information - left side */}

            <div className="flex flex-row items-center gap-3 border-b border-info/15 p-3 lg:flex-col lg:items-start lg:justify-between lg:border-b-0 lg:border-r">
              <Avatar
                name={activeTeam.displayName}
                asset={
                  activeTeam.team?.logo ?? activeTeam.logoSnapshot
                }
                className="h-12 w-12 shrink-0 rounded-xl"
              />

              <div className="min-w-0 flex-1 lg:flex-none">
                <h3 className="truncate text-sm font-bold text-fg">
                  {activeTeam.displayName}
                </h3>

                <p className="mt-1 text-[11px] text-muted">
                  {activeAssignedPersonnel.length} assigned{" "}
                  {activeAssignedPersonnel.length === 1
                    ? "person"
                    : "personnel"}
                </p>

                <div className="mt-2">
                  <Badge
                    tone={
                      activeAssignedPersonnel.length ? "accent" : "info"
                    }
                  >
                    {activeAssignedPersonnel.length
                      ? "Assigned"
                      : "Unassigned"}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Personnel - right side */}

            <div className="min-w-0 p-3">
              {activeAssignedPersonnel.length ? (
                <div className="grid gap-2">
                  {activeAssignedPersonnel.map((person) => (
                    <AssignedPersonnelRow
                      key={person._id}
                      team={activeTeam}
                      person={person}
                      registeredTeams={registeredTeams}
                      roleGroups={roleGroups}
                      roleOptions={roleOptions}
                      transferDestination={
                        transferDestinations[person._id] ?? ""
                      }
                      onTransferDestinationChange={(value) =>
                        setTransferDestinations((current) => ({
                          ...current,
                          [person._id]: value,
                        }))
                      }
                      assignmentsEditable={assignmentsEditable}
                      saving={saving}
                      onChangeRole={changeGlobalRole}
                      onRemove={removePersonnel}
                      onTransfer={transferPersonnel}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex min-h-20 items-center justify-center gap-2 text-xs text-muted">
                  <Users className="h-4 w-4" />
                  No Management Personnel assigned to this team.
                </div>
              )}
            </div>

            {/* Add personnel - full width bottom */}

            <div className="col-span-1 flex min-w-0 flex-col gap-2 border-t border-info/15 p-3 sm:flex-row sm:items-center lg:col-span-2">
              <div className="flex shrink-0 items-center gap-2 text-xs font-semibold text-muted">
                <UserPlus className="h-4 w-4 text-info" />
                Add personnel
              </div>

              <div className="flex min-w-0 flex-1 gap-2 sm:ml-auto sm:max-w-xl">
                <div className="min-w-0 flex-1">
                  <PersonnelPicker
                    personnel={unassignedPersonnel}
                    value={selectedPersonnelByTeam[activeTeam._id] ?? ""}
                    onChange={(value) =>
                      setSelectedPersonnelByTeam((current) => ({
                        ...current,
                        [activeTeam._id]: value,
                      }))
                    }
                    disabled={
                      !assignmentsEditable ||
                      saving ||
                      unassignedPersonnel.length === 0
                    }
                  />
                </div>

                <Button
                  size="sm"
                  variant="surface"
                  disabled={
                    !assignmentsEditable ||
                    saving ||
                    !selectedPersonnelByTeam[activeTeam._id]
                  }
                  onClick={() => void assignPersonnel(activeTeam)}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Assign
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {/* ---------------------------------------------------------------- */}
        {/* Unassigned personnel                                              */}
        {/* ---------------------------------------------------------------- */}

        <section
          className={
            "mt-3 rounded-xl border p-3 " +
            accent.section +
            " " +
            accent.labels
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className={"text-sm font-semibold " + accent.text}>
                Unassigned Personnel
              </h3>

              <p className="text-[10px] text-muted">
                Active people not assigned to any team in this season.
              </p>
            </div>

            <Button
              size="sm"
              variant="surface"
              aria-expanded={showUnassignedPersonnel}
              onClick={() =>
                setShowUnassignedPersonnel((current) => !current)
              }
            >
              {showUnassignedPersonnel ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}

              {showUnassignedPersonnel ? "Hide" : "Show"}

              <Badge tone="accent">
                {unassignedPersonnel.length}
              </Badge>
            </Button>
          </div>

          {showUnassignedPersonnel ? (
            unassignedPersonnel.length ? (
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {unassignedPersonnel.map((person) => (
                  <div
                    key={person._id}
                    className={
                      "flex min-w-0 items-center gap-2 rounded-lg border p-2 " +
                      accent.cardOff
                    }
                  >
                    <Avatar
                      name={person.name}
                      asset={person.profilePic}
                      className="h-8 w-8 shrink-0"
                    />

                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-fg">
                        {person.name}
                      </p>

                      <p className="truncate text-[10px] text-muted">
                        {person.role ?? "Position not set"} · Default team:{" "}
                        {person.defaultTeam?.name ?? "None"}
                      </p>

                      <p className="truncate text-[10px] text-faint">
                        {getPersonnelMobile(person) || "Mobile unavailable"}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted">
                Every active person is currently assigned, or there
                are no active personnel profiles.
              </p>
            )
          ) : null}
        </section>
      </div>
    </section>
  );
}