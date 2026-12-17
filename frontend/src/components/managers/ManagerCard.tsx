import { ChevronRight, Pencil, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { GlassCard } from "@/components/ui/GlassCard";
import { IconButton } from "@/components/ui/IconButton";
import type { PublicManager } from "@/types/manager.types";

export function ManagerCard({
  manager,
  onView,
  onEdit,
  onDelete,
  deleting = false,
}: {
  manager: PublicManager;
  onView: (manager: PublicManager) => void;
  onEdit: (manager: PublicManager) => void;
  onDelete: (manager: PublicManager) => void | Promise<void>;
  deleting?: boolean;
}) {
  return (
    <GlassCard className="group flex min-w-0 items-center gap-2 p-3 transition duration-200 hover:border-accent hover:bg-glass-strong">
      <button
        type="button"
        onClick={() => onView(manager)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"
        aria-label={"View details for " + manager.name}
      >
        <Avatar name={manager.name} asset={manager.profilePic} className="h-14 w-14 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold text-fg">{manager.name}</span>
            <Badge tone={manager.status === "active" ? "accent" : "neutral"}>{manager.status}</Badge>
          </span>
          <span className="mt-1 block truncate text-sm text-muted">
            Default team: {manager.defaultTeam?.name ?? "No default team"}
          </span>
          {manager.role ? (
            <span className="mt-2 inline-flex max-w-full truncate rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-muted">
              {manager.role}
            </span>
          ) : (
            <span className="mt-2 block text-xs text-faint">No position assigned</span>
          )}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" />
      </button>

      <div className="flex shrink-0 items-center gap-1 border-l border-line pl-2">
        <IconButton
          aria-label={"Edit " + manager.name}
          title="Edit personnel"
          className="h-9 w-9 text-muted hover:text-accent"
          onClick={() => onEdit(manager)}
        >
          <Pencil className="h-4 w-4" />
        </IconButton>
        <IconButton
          aria-label={"Delete " + manager.name}
          title="Delete personnel"
          className="h-9 w-9 text-muted hover:border-danger hover:text-danger"
          disabled={deleting}
          onClick={() => void onDelete(manager)}
        >
          <Trash2 className="h-4 w-4" />
        </IconButton>
      </div>
    </GlassCard>
  );
}
