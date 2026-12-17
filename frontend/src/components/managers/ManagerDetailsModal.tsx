import type { ReactNode } from "react";
import { CalendarDays, Mail, Phone } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { Modal } from "@/components/ui/Modal";
import type { ManagerResponse } from "@/types/manager.types";

function displayDate(value: string | null): string {
  if (!value) return "Not provided";
  const parts = value.slice(0, 10).split("-");
  if (parts.length !== 3) return value;
  return parts[2] + "/" + parts[1] + "/" + parts[0];
}

function DetailItem({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-2xl border border-line bg-surface/70 p-3">
      <span className="mt-0.5 text-accent">{icon}</span>
      <span className="min-w-0">
        <span className="block text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
        <span className="mt-1 block break-words text-sm font-semibold text-fg">{value}</span>
      </span>
    </div>
  );
}

export function ManagerDetailsModal({
  manager,
  open,
  onClose,
  onEdit,
}: {
  manager: ManagerResponse | null;
  open: boolean;
  onClose: () => void;
  onEdit: (manager: ManagerResponse) => void;
}) {
  const admin = manager && "mobile" in manager ? manager : null;

  return (
    <Modal
      open={open}
      title="Personnel details"
      description="Profile information and permanent team affiliation."
      onClose={onClose}
    >
      {manager ? (
        <div className="grid gap-5">
          <GlassCard className="relative overflow-hidden p-4 sm:p-5">
            <div className="pointer-events-none absolute inset-0 bg-linear-to-br from-primary/10 via-transparent to-accent/10" />
            <div className="relative flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
              <Avatar name={manager.name} asset={manager.profilePic} className="h-24 w-24 border-4 border-glass-strong shadow-glass" />
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-3xl leading-tight text-fg">{manager.name}</h3>
                <p className="mt-1 text-sm text-muted">{manager.role ?? "No management position assigned"}</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                  <Badge tone={manager.status === "active" ? "accent" : "neutral"}>{manager.status}</Badge>
                  {manager.defaultTeam ? <Badge tone="info">Default team assigned</Badge> : null}
                </div>
              </div>
            </div>
          </GlassCard>

          <section className="grid gap-2">
            <h4 className="text-sm font-semibold uppercase tracking-wide text-muted">Permanent team affiliation</h4>
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface/70 p-4">
              {manager.defaultTeam ? (
                <>
                  <Avatar name={manager.defaultTeam.name} asset={manager.defaultTeam.logo} className="h-12 w-12 rounded-xl" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-fg">{manager.defaultTeam.name}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {manager.defaultTeam.shortName ?? "Permanent default team"}
                    </p>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted">
                  {manager.defaultTeamRef ? "The referenced team is unavailable." : "No default team assigned."}
                </p>
              )}
            </div>
          </section>

          <section className="grid gap-2">
            <h4 className="text-sm font-semibold uppercase tracking-wide text-muted">Contact and personal information</h4>
            {admin ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <DetailItem icon={<Phone className="h-4 w-4" />} label="Mobile" value={admin.mobile || "Not provided"} />
                <DetailItem icon={<Mail className="h-4 w-4" />} label="Email" value={admin.email || "Not provided"} />
                <DetailItem icon={<CalendarDays className="h-4 w-4" />} label="Date of birth" value={displayDate(admin.dateOfBirth)} />
              </div>
            ) : (
              <p className="rounded-2xl border border-line bg-surface/70 p-4 text-sm text-muted">
                Contact details are available to administrators.
              </p>
            )}
          </section>

          <div className="flex justify-end border-t border-line pt-4">
            <Button onClick={() => onEdit(manager)}>Edit personnel profile</Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
