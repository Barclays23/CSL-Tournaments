import { useEffect, useState } from "react";
import { useConfirm } from "@/contexts/ConfirmContext";
import { Plus, Users } from "lucide-react";
import { toast } from "sonner";

import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { GlassCard } from "@/components/ui/GlassCard";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getSeasonOrganizerManagement, updateSeasonOrganizers } from "@/services/seasonService";
import { errorMessage } from "@/utils/errorHandler";
import type { Season } from "@/types/season.types";

export function SeasonOrganizerManagementSection({ selected }: { selected: Season }) {
  const confirm = useConfirm();
  const query = useServiceQuery(
    () => getSeasonOrganizerManagement(selected._id),
    [selected._id],
  );
  const management = query.data?.data;
  const [saving, setSaving] = useState(false);
  const [designationDrafts, setDesignationDrafts] = useState<Record<string, string>>({});
  const [clubToAdd, setClubToAdd] = useState("");
  const [committeeToAdd, setCommitteeToAdd] = useState("");
  const readOnly = selected.status === "completed" || selected.status === "archived";

  useEffect(() => {
    if (!management) return;
    // Reset editable drafts whenever the server-owned organizer snapshot changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDesignationDrafts(Object.fromEntries(
      management.organizingCommittee.map((member) => [member.committeeMemberRef, member.designation]),
    ));
  }, [management]);

  const save = async (payload: Parameters<typeof updateSeasonOrganizers>[1], successMessage: string): Promise<boolean> => {
    setSaving(true);
    try {
      let requestPayload = payload;
      if (selected.status === "active") {
        const reason = await confirm.withInput({
          title: "Audit active-season organizer change",
          description: "Opting organizers in or out, including adding existing active master records to this season, requires a reason and is recorded in the audit history. Season-level committee designation edits remain locked.",
          inputLabel: "Reason for this change",
          inputPlaceholder: "Explain the correction or decision",
          minLength: 3,
          maxLength: 500,
          confirmLabel: "Save with audit",
        });
        if (!reason) return false;
        requestPayload = { ...payload, reason };
      }
      await updateSeasonOrganizers(selected._id, requestPayload);
      toast.success(successMessage);
      query.reload();
      return true;
    } catch (error) {
      toast.error(errorMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const selectedClubCount = management?.organizingClubs.filter((club) => club.isSelected).length ?? 0;
  const selectedCommitteeCount = management?.organizingCommittee.filter((member) => member.isSelected).length ?? 0;

  return (
    <GlassCard className="overflow-hidden p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-info">Season workspace</p>
          <h2 className="mt-1 text-lg font-bold text-fg">Organizing Clubs &amp; Committee</h2>
          <p className="mt-1 max-w-2xl text-xs text-muted">
            Manage this season's organizer selections and committee designations. Changes here do not update master records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="info">{selectedClubCount} clubs selected</Badge>
          <Badge tone="info">{selectedCommitteeCount} members selected</Badge>
        </div>
      </div>

      {readOnly ? (
        <p className="mb-3 rounded-lg border border-line bg-surface/60 p-2.5 text-xs text-muted">
          This {selected.status} season is read-only. Its historical organizer information is preserved.
        </p>
      ) : null}
      {selected.status === "active" ? (
        <p className="mb-3 rounded-lg border border-line bg-surface/60 p-2.5 text-xs text-muted">
          You can opt assigned organizers in or out, or opt in additional active master records created after this season started. Every change requires a reason and is recorded in the audit history. Season-level committee designation edits remain locked.
        </p>
      ) : null}

      {query.loading ? <Skeleton className="h-40" /> : null}
      {query.error ? <ErrorState message={query.error} onRetry={query.reload} /> : null}

      {management ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <section className="min-w-0 rounded-xl border border-line/70 bg-surface/35 p-3">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-fg">Organizing Clubs</h3>
                <p className="text-[11px] text-muted">Club name and logo are stored as season snapshots.</p>
              </div>
              <Badge>{management.organizingClubs.length}</Badge>
            </div>

            {management.organizingClubs.length ? (
              <div className="space-y-2">
                {management.organizingClubs.map((club) => (
                  <div key={club.organizingClubRef} className="flex min-w-0 items-center gap-2.5 rounded-lg border border-line/60 bg-glass/60 p-2.5">
                    <Avatar name={club.clubNameSnapshot} asset={club.clubLogoSnapshot} className="h-10 w-10 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-fg">{club.clubNameSnapshot}</p>
                      <p className="text-[10px] text-muted">Display order {club.displayOrder}</p>
                    </div>
                    <Badge tone={club.isSelected ? "info" : "neutral"}>{club.isSelected ? "Selected" : "Hidden"}</Badge>
                    <Button
                      size="sm"
                      variant="surface"
                      disabled={readOnly || saving}
                      onClick={() => void save({
                        organizingClubs: [{ organizingClubRef: club.organizingClubRef, isSelected: !club.isSelected }],
                      }, club.isSelected ? "Club hidden for this season" : "Club selected for this season")}
                    >
                      {club.isSelected ? "Opt out" : "Opt in"}
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-muted">No organizing clubs assigned to this season.</p>
            )}

            {!readOnly ? (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <select
                aria-label="Add an active organizing club"
                className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-fg"
                value={clubToAdd}
                onChange={(event) => setClubToAdd(event.target.value)}
                disabled={readOnly || saving || management.availableOrganizingClubs.length === 0}
              >
                <option value="">{selected.status === "active" ? "Opt in an active club…" : "Add an active club…"}</option>
                {management.availableOrganizingClubs.map((club) => (
                  <option key={club._id} value={club._id}>{club.name}</option>
                ))}
              </select>
              <Button
                size="sm"
                variant="surface"
                disabled={readOnly || saving || !clubToAdd}
                onClick={() => void save({ addOrganizingClubRefs: [clubToAdd] }, selected.status === "active" ? "Organizing club opted in" : "Organizing club added").then((success) => { if (success) setClubToAdd(""); })}
              >
                <Plus className="h-3.5 w-3.5" /> {selected.status === "active" ? "Opt in club" : "Add club"}
              </Button>
            </div>
            ) : null}
          </section>

          <section className="min-w-0 rounded-xl border border-line/70 bg-surface/35 p-3">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-fg">Organizing Committee</h3>
                <p className="text-[11px] text-muted">Personal details are read-only and loaded from Users.</p>
              </div>
              <Badge>{management.organizingCommittee.length}</Badge>
            </div>

            {management.organizingCommittee.length ? (
              <div className="space-y-2">
                {management.organizingCommittee.map((member) => (
                  <div key={member.committeeMemberRef} className="min-w-0 rounded-lg border border-line/60 bg-glass/60 p-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={member.user?.name ?? "Committee Member"} asset={member.user?.profilePic ?? null} className="h-10 w-10 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-fg">{member.user?.name ?? "User details unavailable"}</p>
                        <p className="truncate text-[10px] text-muted">{member.user?.email ?? "Email unavailable"}</p>
                        <p className="truncate text-[10px] text-muted">{member.user?.mobile ?? "Mobile unavailable"}</p>
                      </div>
                      <Badge tone={member.isSelected ? "info" : "neutral"}>{member.isSelected ? "Selected" : "Hidden"}</Badge>
                      <Button
                        size="sm"
                        variant="surface"
                        disabled={readOnly || saving}
                        onClick={() => void save({
                          organizingCommittee: [{ committeeMemberRef: member.committeeMemberRef, isSelected: !member.isSelected }],
                        }, member.isSelected ? "Committee member hidden for this season" : "Committee member selected for this season")}
                      >
                        {member.isSelected ? "Opt out" : "Opt in"}
                      </Button>
                    </div>
                    {selected.status === "active" ? (
                      <p className="mt-2 text-xs text-muted">Season designation: {member.designation}</p>
                    ) : (
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
                      <label className="min-w-0 flex-1">
                        <span className="mb-1 block text-[10px] font-medium text-muted">Season designation</span>
                        <input
                          aria-label={`Season designation for ${member.user?.name ?? "committee member"}`}
                          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-fg outline-none focus:border-info"
                          value={designationDrafts[member.committeeMemberRef] ?? member.designation}
                          maxLength={80}
                          disabled={readOnly || saving}
                          onChange={(event) => setDesignationDrafts((current) => ({
                            ...current,
                            [member.committeeMemberRef]: event.target.value,
                          }))}
                        />
                      </label>
                      <Button
                        size="sm"
                        variant="surface"
                        disabled={readOnly || saving || (designationDrafts[member.committeeMemberRef] ?? member.designation).trim().length < 2 || (designationDrafts[member.committeeMemberRef] ?? member.designation).trim() === member.designation}
                        onClick={() => void save({
                          organizingCommittee: [{
                            committeeMemberRef: member.committeeMemberRef,
                            designation: (designationDrafts[member.committeeMemberRef] ?? member.designation).trim(),
                          }],
                        }, "Season designation updated")}
                      >
                        Save designation
                      </Button>
                    </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-line p-4 text-center">
                <Users className="mx-auto mb-2 h-5 w-5 text-muted" />
                <p className="text-xs text-muted">No committee members assigned to this season.</p>
              </div>
            )}

            {!readOnly ? (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <select
                aria-label="Add an active committee member"
                className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-fg"
                value={committeeToAdd}
                onChange={(event) => setCommitteeToAdd(event.target.value)}
                disabled={readOnly || saving || management.availableOrganizingCommittee.length === 0}
              >
                <option value="">{selected.status === "active" ? "Opt in an active committee member…" : "Add an active committee member…"}</option>
                {management.availableOrganizingCommittee.map((member) => (
                  <option key={member.committeeMemberRef} value={member.committeeMemberRef}>
                    {member.user?.name ?? "Unknown User"} · {member.designation}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="surface"
                disabled={readOnly || saving || !committeeToAdd}
                onClick={() => void save({ addOrganizingCommitteeRefs: [committeeToAdd] }, selected.status === "active" ? "Committee member opted in" : "Committee member added").then((success) => { if (success) setCommitteeToAdd(""); })}
              >
                <Plus className="h-3.5 w-3.5" /> {selected.status === "active" ? "Opt in member" : "Add member"}
              </Button>
            </div>
            ) : null}
          </section>
        </div>
      ) : null}
      {management && management.organizerAuditHistory.length ? (
        <section className="mt-4 rounded-xl border border-line/70 bg-surface/35 p-3">
          <h3 className="text-sm font-semibold text-fg">Active-season organizer audit history</h3>
          <div className="mt-3 space-y-2">
            {management.organizerAuditHistory.slice().reverse().map((entry, index) => (
              <div key={`${entry.changedAt}-${index}`} className="rounded-lg border border-line/60 bg-glass/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-fg">{entry.actorName ?? "Administrator"}</p>
                  <p className="text-[10px] text-muted">{new Date(entry.changedAt).toLocaleString()}</p>
                </div>
                <p className="mt-1 text-xs text-muted">{entry.reason}</p>
                <ul className="mt-2 space-y-1 text-xs text-muted">
                  {entry.changes.map((change, changeIndex) => (
                    <li key={`${change.organizerRef}-${changeIndex}`}>
                      {change.labelSnapshot}: {change.previousIsSelected ? "Selected" : "Hidden"} → {change.nextIsSelected ? "Selected" : "Hidden"}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </GlassCard>
  );
}
