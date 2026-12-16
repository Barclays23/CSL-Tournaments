import { GlassCard } from "@/components/ui/GlassCard";
import { Button } from "@/components/ui/Button";
import { ICONS, TONES, ToneHeader, ToneIcon } from "@/components/ui/Tones";

export function CompletedMatchReopenSection({
  onReopen,
  saving,
  className = "",
}: {
  onReopen: () => void;
  saving: boolean;
  className?: string;
}) {
  return (
    <GlassCard className={`grid gap-3 border p-4 ${TONES.gold.glass} ${className}`}>
      <ToneHeader
        as="h2"
        tone="gold"
        icon={<ToneIcon d={ICONS.shield} />}
        title="Reopen Completed Match"
        description="Return this fixture to its last verified Live Match phase and continue corrections through the existing match-management tools."
      />
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
        <li>The original goals, cards, penalty kicks and audit records are preserved.</li>
        <li>The restored clock remains stopped so the administrator can review the match before continuing.</li>
        <li>Toss decisions and Official Match Decisions must be withdrawn through their separate audited workflows.</li>
      </ul>
      <div>
        <Button size="sm" variant="accent" disabled={saving} onClick={onReopen}>
          {saving ? "Reopening Match…" : "Reopen Completed Match"}
        </Button>
      </div>
    </GlassCard>
  );
}
