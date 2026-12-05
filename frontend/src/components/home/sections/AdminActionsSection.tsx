import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";

export function AdminActionsSection() {
  return <GlassCard className="mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
    <p className="text-sm text-fg">You are managing this tournament.</p>
    <div className="flex flex-wrap gap-2">
      <Link to="/admin/dashboard"><Button size="sm">Dashboard</Button></Link>
      <Link to="/admin/news"><Button size="sm" variant="surface">Manage news</Button></Link>
      <Link to="/admin/seasons"><Button size="sm" variant="surface">Manage seasons</Button></Link>
    </div>
  </GlassCard>;
}
