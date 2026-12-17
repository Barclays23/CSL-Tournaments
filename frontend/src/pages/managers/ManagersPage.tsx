import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ManagerForm } from "@/components/forms/ManagerForm";
import { SearchBar } from "@/components/forms/SearchBar";
import { PageContainer } from "@/components/layout/PageContainer";
import { AdminPageBanner } from "@/components/admin/AdminPageBanner";
import { ManagerCard } from "@/components/managers/ManagerCard";
import { ManagerDetailsModal } from "@/components/managers/ManagerDetailsModal";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Pagination } from "@/components/ui/Pagination";
import { CardSkeletonGrid } from "@/components/ui/Skeleton";
import { Select } from "@/components/ui/Select";
import { useConfirm } from "@/contexts/ConfirmContext";
import { useDebounce } from "@/hooks/useDebounce";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import type { ManagerFormValues } from "@/schemas/manager.schema";
import { createManager, deleteManager, getManagementRoles, getManagers, updateManager } from "@/services/managerService";
import { getTeams } from "@/services/teamService";
import type { Asset } from "@/types/api.types";
import type { ManagerResponse, PublicManager } from "@/types/manager.types";
import { errorMessage } from "@/utils/errorHandler";

const PAGE_SIZE = 12;

export function ManagersPage() {
  const confirm = useConfirm();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [teamFilter, setTeamFilter] = useState("all");
  const [positionFilter, setPositionFilter] = useState("all");
  const [editing, setEditing] = useState<ManagerResponse | null | undefined>(undefined);
  const [viewing, setViewing] = useState<ManagerResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const debounced = useDebounce(search);
  const teams = useServiceQuery(() => getTeams(), []);
  const roles = useServiceQuery(() => getManagementRoles(), []);
  const managers = useServiceQuery(
    () => getManagers({
      page,
      limit: PAGE_SIZE,
      search: debounced.trim() || undefined,
      status: statusFilter === "all" ? undefined : statusFilter as "active" | "inactive",
      defaultTeamRef: teamFilter === "all" ? undefined : teamFilter,
      role: positionFilter === "all" ? undefined : positionFilter,
    }),
    [page, debounced, statusFilter, teamFilter, positionFilter],
  );

  const save = async (values: ManagerFormValues, photo: Asset | null) => {
    setSaving(true);
    try {
      const preserveExistingRole = Boolean(editing && (values.role ?? "") === (editing.role ?? ""));
      const payload = {
        ...values,
        role: preserveExistingRole ? undefined : values.role,
        defaultTeamRef: values.defaultTeamRef || null,
        profilePic: photo,
      };
      if (editing) await updateManager(editing._id, payload);
      else await createManager(payload);
      toast.success(editing ? "Personnel profile updated" : "Personnel profile created");
      setEditing(undefined);
      managers.reload();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    } finally {
      setSaving(false);
    }
  };

  const remove = async (manager: PublicManager) => {
    const yes = await confirm({
      title: "Delete " + manager.name + "?",
      description: "A person with season assignments cannot be deleted. Deactivate the profile to preserve tournament history.",
      confirmLabel: "Delete personnel",
      danger: true,
    });
    if (!yes) return;

    setDeletingId(manager._id);
    try {
      await deleteManager(manager._id);
      toast.success("Personnel profile deleted");
      if (viewing?._id === manager._id) setViewing(null);
      managers.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeletingId(null);
    }
  };

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setTeamFilter("all");
    setPositionFilter("all");
    setPage(1);
  };

  const hasFilters = Boolean(search.trim()) || statusFilter !== "all" || teamFilter !== "all" || positionFilter !== "all";
  const pagination = managers.data?.pagination;
  const showingFrom = pagination && pagination.total > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const showingTo = pagination ? Math.min(pagination.page * pagination.limit, pagination.total) : 0;

  useEffect(() => {
    const totalPages = managers.data?.pagination?.totalPages;
    if (totalPages && page > totalPages) setPage(totalPages);
  }, [managers.data?.pagination?.totalPages, page]);

  return (
    <PageContainer>
      <AdminPageBanner
        breadcrumb="Admin / Team directory"
        title="Management Personnel"
        description="Manage team management, coaching, administration and support personnel."
        actions={<Button onClick={() => setEditing(null)}>Add Personnel</Button>}
      />

      <section className="mb-5 grid gap-3 rounded-3xl border border-line bg-glass p-3 shadow-glass backdrop-blur-xl sm:grid-cols-2 sm:p-4 xl:grid-cols-4">
        <div className="sm:col-span-2 xl:col-span-1">
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="personnel-search">Search by name or mobile</label>
          <SearchBar
            value={search}
            onChange={(value) => { setSearch(value); setPage(1); }}
            placeholder="Name or mobile number"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="personnel-team-filter">Default team</label>
          <Select
            id="personnel-team-filter"
            value={teamFilter}
            onChange={(event) => { setTeamFilter(event.target.value); setPage(1); }}
            disabled={teams.loading}
          >
            <option value="all">All teams</option>
            <option value="none">No default team</option>
            {(teams.data?.data ?? []).map((team) => (
              <option key={team._id} value={team._id}>{team.name}</option>
            ))}
          </Select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="personnel-position-filter">Management position</label>
          <Select
            id="personnel-position-filter"
            value={positionFilter}
            onChange={(event) => { setPositionFilter(event.target.value); setPage(1); }}
            disabled={roles.loading}
          >
            <option value="all">All positions</option>
            <option value="none">No position</option>
            {(roles.data?.data ?? []).map((group) => (
              <optgroup key={group.category} label={group.category}>
                {group.roles.map((role) => <option key={role} value={role}>{role}</option>)}
              </optgroup>
            ))}
          </Select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-muted" htmlFor="personnel-status-filter">Status</label>
          <Select
            id="personnel-status-filter"
            value={statusFilter}
            onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 xl:col-span-4">
          <div className="text-xs text-muted" aria-live="polite">
            {pagination ? (
              <span>
                Showing <strong className="text-fg">{showingFrom}–{showingTo}</strong> of{" "}
                <strong className="text-fg">{pagination.total}</strong> personnel
              </span>
            ) : (
              <span>Search and filter the Management Personnel directory.</span>
            )}
          </div>
          {hasFilters ? (
            <Button size="sm" variant="surface" onClick={clearFilters}>Clear filters</Button>
          ) : null}
        </div>
      </section>

      {managers.loading ? <CardSkeletonGrid /> : null}
      {managers.error ? <ErrorState message={managers.error} onRetry={managers.reload} /> : null}
      {managers.data?.data.length === 0 ? (
        <EmptyState
          title="No personnel found"
          description={hasFilters ? "Try changing your search or filters." : "Management Personnel profiles will appear here."}
        />
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {managers.data?.data.map((manager) => (
          <ManagerCard
            key={manager._id}
            manager={manager}
            onView={(person) => setViewing(person as ManagerResponse)}
            onEdit={(person) => setEditing(person as ManagerResponse)}
            onDelete={remove}
            deleting={deletingId === manager._id}
          />
        ))}
      </div>

      <Pagination pagination={pagination} onPage={setPage} />

      <ManagerDetailsModal
        manager={viewing}
        open={viewing !== null}
        onClose={() => setViewing(null)}
        onEdit={(person) => {
          setViewing(null);
          setEditing(person);
        }}
      />

      <Drawer
        open={editing !== undefined}
        title={editing ? "Edit Personnel Profile" : "Add Personnel"}
        onClose={() => setEditing(undefined)}
      >
        <ManagerForm manager={editing} submitting={saving} onSubmit={save} />
      </Drawer>
    </PageContainer>
  );
}
