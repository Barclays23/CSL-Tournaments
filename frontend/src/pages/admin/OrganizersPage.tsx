import { useState } from "react";
import { Check, Phone } from "lucide-react";
import { toast } from "sonner";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type Resolver } from "react-hook-form";
import { AdminPageBanner } from "@/components/admin/AdminPageBanner";
import { FormField } from "@/components/forms/FormField";
import { SearchBar } from "@/components/forms/SearchBar";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { GlassCard } from "@/components/ui/GlassCard";
import { ImageUploader } from "@/components/ui/ImageUploader";
import { Input } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { Textarea } from "@/components/ui/Textarea";
import { useConfirm } from "@/contexts/ConfirmContext";
import { useDebounce } from "@/hooks/useDebounce";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import {
  organizingClubFormSchema,
  organizingCommitteeFormSchema,
  type OrganizingClubFormValues,
  type OrganizingCommitteeFormValues,
} from "@/schemas/organizing.schema";
import {
  createOrganizingClub,
  createOrganizingCommittee,
  deleteOrganizingClub,
  deleteOrganizingCommittee,
  getOrganizingClubs,
  getOrganizingCommittee,
  updateOrganizingClub,
  updateOrganizingCommittee,
} from "@/services/organizingService";
import { getUsers } from "@/services/userService";
import type { Asset } from "@/types/api.types";
import type { AdminOrganizingClub, AdminOrganizingCommittee, OrganizingClubWrite, OrganizingCommitteeWrite } from "@/types/organizing.types";
import type { User } from "@/types/user.types";
import { errorMessage } from "@/utils/errorHandler";
import { applyFieldErrors } from "@/utils/forms";

type StatusFilter = "active" | "inactive" | "";

export function OrganizersPage() {
  return <OrganizersBody />;
}

function OrganizersBody() {
  const confirm = useConfirm();
  const [tab, setTab] = useState("clubs");
  const [clubSearch, setClubSearch] = useState("");
  const [committeeSearch, setCommitteeSearch] = useState("");
  const [clubStatus, setClubStatus] = useState<StatusFilter>("");
  const [committeeStatus, setCommitteeStatus] = useState<StatusFilter>("");
  const [clubPage, setClubPage] = useState(1);
  const [committeePage, setCommitteePage] = useState(1);
  const [editingClub, setEditingClub] = useState<AdminOrganizingClub | null | undefined>(undefined);
  const [editingCommittee, setEditingCommittee] = useState<AdminOrganizingCommittee | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [userPage, setUserPage] = useState(1);

  const clubNeedle = useDebounce(clubSearch);
  const committeeNeedle = useDebounce(committeeSearch);
  const userNeedle = useDebounce(userSearch);
  const clubs = useServiceQuery(
    () => getOrganizingClubs({ page: clubPage, limit: 12, search: clubNeedle, ...(clubStatus ? { status: clubStatus } : {}) }),
    [clubPage, clubNeedle, clubStatus],
  );
  const committee = useServiceQuery(
    () => getOrganizingCommittee({ page: committeePage, limit: 12, search: committeeNeedle, ...(committeeStatus ? { status: committeeStatus } : {}) }),
    [committeePage, committeeNeedle, committeeStatus],
  );
  const users = useServiceQuery(
    () => getUsers({ page: userPage, limit: 10, search: userNeedle, status: "active", availableForCommittee: true }),
    [userPage, userNeedle],
    editingCommittee !== undefined,
  );

  const saveClub = async (values: OrganizingClubFormValues, logo: Asset | null) => {
    setSaving(true);
    try {
      const payload: OrganizingClubWrite = { ...values, logo };
      if (editingClub) {
        await updateOrganizingClub(editingClub._id, payload);
        toast.success("Organizing club updated");
      } else {
        await createOrganizingClub(payload);
        toast.success("Organizing club created");
      }
      setEditingClub(undefined);
      clubs.reload();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    } finally {
      setSaving(false);
    }
  };

  const saveCommittee = async (values: OrganizingCommitteeFormValues) => {
    setSaving(true);
    try {
      const payload: OrganizingCommitteeWrite = values;
      if (editingCommittee) {
        await updateOrganizingCommittee(editingCommittee._id, payload);
        toast.success("Committee member updated");
      } else {
        await createOrganizingCommittee(payload);
        toast.success("Committee member added");
      }
      setEditingCommittee(undefined);
      committee.reload();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    } finally {
      setSaving(false);
    }
  };

  const changeClubStatus = async (record: AdminOrganizingClub) => {
    const next = record.status === "active" ? "inactive" : "active";
    try {
      await updateOrganizingClub(record._id, { status: next });
      toast.success(next === "active" ? "Organizing club activated" : "Organizing club deactivated");
      clubs.reload();
    } catch (error) { toast.error(errorMessage(error)); }
  };

  const changeCommitteeStatus = async (record: AdminOrganizingCommittee) => {
    const next = record.status === "active" ? "inactive" : "active";
    try {
      await updateOrganizingCommittee(record._id, { status: next });
      toast.success(next === "active" ? "Committee member activated" : "Committee member deactivated");
      committee.reload();
    } catch (error) { toast.error(errorMessage(error)); }
  };

  const removeClub = async (record: AdminOrganizingClub) => {
    const accepted = await confirm({
      title: `Delete ${record.name}?`,
      description: "Only inactive clubs can be permanently deleted. Any club referenced by a season is protected.",
      confirmLabel: "Delete club",
      danger: true,
    });
    if (!accepted) return;
    try {
      await deleteOrganizingClub(record._id);
      toast.success("Organizing club deleted");
      clubs.reload();
    } catch (error) { toast.error(errorMessage(error)); }
  };

  const removeCommitteeMember = async (record: AdminOrganizingCommittee) => {
    const accepted = await confirm({
      title: `Remove ${record.user.name} from the committee?`,
      description: "Only inactive and unreferenced committee records can be permanently deleted. The linked User account will not be deleted.",
      confirmLabel: "Delete committee record",
      danger: true,
    });
    if (!accepted) return;
    try {
      await deleteOrganizingCommittee(record._id);
      toast.success("Committee record deleted");
      committee.reload();
    } catch (error) { toast.error(errorMessage(error)); }
  };

  return (
    <section>
      <AdminPageBanner
        breadcrumb="Admin / Master data"
        title="Organizing Clubs & Committee"
        description="Manage the clubs supporting CSL and assign existing user accounts to committee positions."
        actions={tab === "clubs"
          ? <Button onClick={() => setEditingClub(null)}>Add organizing club</Button>
          : <Button onClick={() => setEditingCommittee(null)}>Add committee member</Button>}
      />
      <Tabs
        ariaLabel="Organizing master data"
        variant="switcher"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "clubs", label: "Organizing Clubs" },
          { value: "committee", label: "Organizing Committee" },
        ]}
      />

      {tab === "clubs" ? (
        <div className="mt-5">
          <div className="mb-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_190px]">
            <SearchBar value={clubSearch} onChange={(value) => { setClubSearch(value); setClubPage(1); }} placeholder="Search clubs, description or address" />
            <Select value={clubStatus} onChange={(event) => { setClubStatus(event.target.value as StatusFilter); setClubPage(1); }} aria-label="Filter organizing club status">
              <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
            </Select>
          </div>
          {clubs.loading ? <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-36" /><Skeleton className="h-36" /></div> : null}
          {clubs.error ? <ErrorState message={clubs.error} onRetry={clubs.reload} /> : null}
          {clubs.data && clubs.data.data.length === 0 ? <EmptyState title="No organizing clubs found" description="Add a club to maintain the tournament's organizing-club directory." /> : null}
          <div className="grid gap-3 md:grid-cols-2">
            {clubs.data?.data.map((record) => (
              <GlassCard key={record._id} className="p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface">
                    {record.logo ? <img src={record.logo.url} alt={record.name} className="h-full w-full object-contain p-1" /> : <span className="text-xs text-muted">No logo</span>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-2xl text-fg">{record.name}</h2>
                      <Badge tone={record.status === "active" ? "accent" : "danger"}>{record.status}</Badge>
                    </div>
                    {record.description ? <p className="mt-1 line-clamp-2 text-sm text-muted">{record.description}</p> : null}
                    <p className="mt-2 break-all text-xs text-muted">{record.website ?? "No website"} · {record.email ?? "No email"}</p>
                    <p className="mt-1 text-xs text-muted">{record.mobile ?? "No mobile"} · {record.address ?? "No address"}</p>
                    <p className="mt-1 text-xs text-muted">Display order: {record.displayOrder}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                  <Button size="sm" variant="surface" onClick={() => setEditingClub(record)}>Edit</Button>
                  <Button size="sm" variant="surface" onClick={() => void changeClubStatus(record)}>{record.status === "active" ? "Deactivate" : "Activate"}</Button>
                  <Button size="sm" variant="danger" disabled={record.status !== "inactive"} onClick={() => void removeClub(record)}>Delete</Button>
                </div>
              </GlassCard>
            ))}
          </div>
          <Pagination pagination={clubs.data?.pagination} onPage={setClubPage} />
        </div>
      ) : (
        <div className="mt-5">
          <div className="mb-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_190px]">
            <SearchBar value={committeeSearch} onChange={(value) => { setCommitteeSearch(value); setCommitteePage(1); }} placeholder="Search user, email, mobile or designation" />
            <Select value={committeeStatus} onChange={(event) => { setCommitteeStatus(event.target.value as StatusFilter); setCommitteePage(1); }} aria-label="Filter committee status">
              <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
            </Select>
          </div>
          {committee.loading ? <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-32" /><Skeleton className="h-32" /></div> : null}
          {committee.error ? <ErrorState message={committee.error} onRetry={committee.reload} /> : null}
          {committee.data && committee.data.data.length === 0 ? <EmptyState title="No committee members found" description="Add a member by selecting an existing account from Users. No separate person profile is created." /> : null}
          <div className="grid gap-3 md:grid-cols-2">
            {committee.data?.data.map((record) => (
              <GlassCard key={record._id} className="p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <Avatar name={record.user.name} asset={record.user.profilePic} className="h-16 w-16" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-2xl text-fg">{record.user.name}</h2>
                      <Badge tone={record.status === "active" ? "accent" : "danger"}>{record.status}</Badge>
                    </div>
                    <p className="mt-1 text-sm font-medium text-accent">{record.designation}</p>
                    <p className="mt-2 break-all text-xs text-muted">{record.user.email}</p>
                    <p className="mt-1 text-xs text-muted">{record.user.mobile ?? "No mobile number"}</p>
                    <p className="mt-1 text-xs text-muted">Display order: {record.displayOrder}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                  <Button size="sm" variant="surface" onClick={() => setEditingCommittee(record)}>Edit</Button>
                  <Button size="sm" variant="surface" onClick={() => void changeCommitteeStatus(record)}>{record.status === "active" ? "Deactivate" : "Activate"}</Button>
                  <Button size="sm" variant="danger" disabled={record.status !== "inactive"} onClick={() => void removeCommitteeMember(record)}>Delete</Button>
                </div>
              </GlassCard>
            ))}
          </div>
          <Pagination pagination={committee.data?.pagination} onPage={setCommitteePage} />
        </div>
      )}

      <Drawer open={editingClub !== undefined} title={editingClub ? "Edit organizing club" : "Add organizing club"} onClose={() => setEditingClub(undefined)} loading={saving}>
        <OrganizingClubForm key={editingClub?._id ?? "new-organizing-club"} club={editingClub} submitting={saving} onSubmit={saveClub} />
      </Drawer>
      <Drawer open={editingCommittee !== undefined} title={editingCommittee ? "Edit committee member" : "Add committee member"} description="Choose an existing User account. Name, photo and contact details are always read from that account." onClose={() => setEditingCommittee(undefined)} loading={saving}>
        {users.error ? <ErrorState message={users.error} onRetry={users.reload} /> : null}
        {users.loading ? <Skeleton className="h-24" /> : (
          <OrganizingCommitteeForm
            key={editingCommittee?._id ?? "new-organizing-committee"}
            committee={editingCommittee}
            members={committee.data?.data ?? []}
            users={users.data?.data ?? []}
            userPagination={users.data?.pagination}
            userSearch={userSearch}
            onUserSearch={(value) => { setUserSearch(value); setUserPage(1); }}
            onUserPage={setUserPage}
            submitting={saving}
            onSubmit={saveCommittee}
          />
        )}
      </Drawer>
    </section>
  );
}

function OrganizingClubForm({ club, submitting, onSubmit }: {
  club?: AdminOrganizingClub | null;
  submitting: boolean;
  onSubmit: (values: OrganizingClubFormValues, logo: Asset | null) => Promise<void>;
}) {
  const [logo, setLogo] = useState<Asset | null>(club?.logo ?? null);
  const form = useForm<OrganizingClubFormValues>({
    resolver: zodResolver(organizingClubFormSchema) as Resolver<OrganizingClubFormValues>,
    defaultValues: {
      name: club?.name ?? "", description: club?.description ?? "",
      website: club?.website ?? "", email: club?.email ?? "", mobile: club?.mobile ?? "",
      address: club?.address ?? "", displayOrder: club?.displayOrder ?? 0,
      status: club?.status ?? "active", notes: club?.notes ?? "",
    },
  });
  return (
    <form className="grid gap-3" onSubmit={form.handleSubmit(async (values) => {
      try { await onSubmit(values, logo); }
      catch (error) { applyFieldErrors(error, form.setError); throw error; }
    })}>
      <FormField label="Club name" required error={form.formState.errors.name?.message}><Input {...form.register("name")} /></FormField>
      <FormField label="Description" error={form.formState.errors.description?.message}><Textarea rows={3} {...form.register("description")} /></FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Website" error={form.formState.errors.website?.message}><Input {...form.register("website")} placeholder="https://" /></FormField>
        <FormField label="Email" error={form.formState.errors.email?.message}><Input type="email" {...form.register("email")} /></FormField>
        <FormField label="Mobile" error={form.formState.errors.mobile?.message}><Input inputMode="tel" {...form.register("mobile")} /></FormField>
        <FormField label="Display order" error={form.formState.errors.displayOrder?.message}><Input type="number" min="0" max="10000" {...form.register("displayOrder", { valueAsNumber: true })} /></FormField>
      </div>
      <FormField label="Address" error={form.formState.errors.address?.message}><Textarea rows={2} {...form.register("address")} /></FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Status"><Select {...form.register("status")}><option value="active">Active</option><option value="inactive">Inactive</option></Select></FormField>
        <FormField label="Internal notes"><Textarea rows={2} {...form.register("notes")} /></FormField>
      </div>
      <ImageUploader label="Club logo" purpose="organizing-club-logo" value={logo} onChange={setLogo} />
      <Button type="submit" disabled={submitting}>{submitting ? "Saving…" : "Save organizing club"}</Button>
    </form>
  );
}

function OrganizingCommitteeForm({ committee, members, users, userPagination, userSearch, onUserSearch, onUserPage, submitting, onSubmit }: {
  committee?: AdminOrganizingCommittee | null;
  members: AdminOrganizingCommittee[];
  users: User[];
  userPagination?: import("@/types/api.types").IPagination;
  userSearch: string;
  onUserSearch: (value: string) => void;
  onUserPage: (page: number) => void;
  submitting: boolean;
  onSubmit: (values: OrganizingCommitteeFormValues) => Promise<void>;
}) {
  const form = useForm<OrganizingCommitteeFormValues>({
    resolver: zodResolver(organizingCommitteeFormSchema) as Resolver<OrganizingCommitteeFormValues>,
    defaultValues: {
      userRef: committee?.userRef ?? "",
      designation: committee?.designation ?? "Committee Member",
      displayOrder: committee?.displayOrder ?? 0,
      status: committee?.status ?? "active",
      notes: committee?.notes ?? "",
    },
  });
  const selectedRef = form.watch("userRef");
  const currentUser = users.find((user) => user._id === selectedRef);
  const availableUsers = users.filter((user) =>
    (user.status === "active" || user._id === committee?.userRef)
    && !members.some((member) => member.userRef === user._id && member._id !== committee?._id),
  );
  const selectedName = currentUser?.name ?? (selectedRef === committee?.userRef ? committee.user.name : "");
  const selectedPhoto = currentUser?.profilePic ?? (selectedRef === committee?.userRef ? committee.user.profilePic : null);
  const selectedEmail = currentUser?.email ?? (selectedRef === committee?.userRef ? committee.user.email : "");
  const selectedMobile = currentUser?.mobile ?? (selectedRef === committee?.userRef ? committee.user.mobile : null);

  return (
    <form className="grid gap-3" onSubmit={form.handleSubmit(async (values) => {
      try { await onSubmit(values); }
      catch (error) { applyFieldErrors(error, form.setError); throw error; }
    })}>
      <FormField label="Choose a User" required error={form.formState.errors.userRef?.message}>
        <div className="space-y-3">
          <SearchBar
            value={userSearch}
            onChange={onUserSearch}
            placeholder="Search by name, email or mobile number"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">Select an active account to assign to this committee position.</p>
            <Badge tone="neutral">{availableUsers.length} available on this page</Badge>
          </div>

          {availableUsers.length ? (
            <div
              role="group"
              aria-label="Available Users"
              className="max-h-80 space-y-2 overflow-y-auto overscroll-contain pr-1"
            >
              {availableUsers.map((user) => {
                const isSelected = selectedRef === user._id;
                return (
                  <button
                    key={user._id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => form.setValue("userRef", user._id, {
                      shouldDirty: true,
                      shouldTouch: true,
                      shouldValidate: true,
                    })}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                      isSelected
                        ? "border-accent bg-accent/10 shadow-glass"
                        : "border-line bg-glass-strong hover:border-accent/60 hover:bg-surface"
                    }`}
                  >
                    <Avatar
                      name={user.name}
                      asset={user.profilePic}
                      className="h-12 w-12 shrink-0 ring-2 ring-line"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-fg">{user.name}</span>
                      <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted">
                        <Phone className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{user.mobile ?? "Mobile number not added"}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted/80">{user.email}</span>
                    </span>
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition ${
                        isSelected
                          ? "border-accent bg-accent text-accent-fg"
                          : "border-line bg-surface text-transparent"
                      }`}
                      aria-hidden="true"
                    >
                      <Check className="h-4 w-4" />
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-line bg-surface/60 px-4 py-6 text-center">
              <p className="text-sm font-semibold text-fg">
                {userSearch.trim() ? "No matching Users found" : "No available Users"}
              </p>
              <p className="mt-1 text-xs text-muted">
                {userSearch.trim()
                  ? "Try another name, email or mobile number."
                  : "All active Users may already be assigned to the organizing committee."}
              </p>
            </div>
          )}
          <Pagination pagination={userPagination} onPage={onUserPage} />
        </div>
      </FormField>

      {selectedName ? (
        <div className="flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent/5 p-3">
          <Avatar name={selectedName} asset={selectedPhoto} className="h-12 w-12 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">Selected User</p>
            <p className="truncate text-sm font-semibold text-fg">{selectedName}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
              <Phone className="h-3.5 w-3.5 shrink-0" />
              {selectedMobile ?? "Mobile number not added"}
            </p>
          </div>
          <Badge tone="accent">Selected</Badge>
        </div>
      ) : (
        <p className="text-xs text-muted">Choose a User above. Their profile photo, name and mobile number will be shown here.</p>
      )}
      <FormField label="Committee designation" required error={form.formState.errors.designation?.message}><Input {...form.register("designation")} placeholder="General Secretary" /></FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Display order"><Input type="number" min="0" max="10000" {...form.register("displayOrder", { valueAsNumber: true })} /></FormField>
        <FormField label="Status"><Select {...form.register("status")}><option value="active">Active</option><option value="inactive">Inactive</option></Select></FormField>
      </div>
      <FormField label="Internal notes"><Textarea rows={3} {...form.register("notes")} /></FormField>
      <p className="text-xs text-muted">A user can be assigned to the organizing committee only once. Committee designation does not change the account's User/Admin permission.</p>
      <Button type="submit" disabled={submitting}>{submitting ? "Saving…" : "Save committee member"}</Button>
    </form>
  );
}
