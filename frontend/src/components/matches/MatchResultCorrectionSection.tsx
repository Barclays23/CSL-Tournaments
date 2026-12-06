import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { ICONS, TONES, ToneHeader, ToneIcon } from "@/components/ui/Tones";



export function MatchResultCorrectionSection({
  onCorrect,
  className = "",
}: {
  onCorrect: () => void;
  className?: string;
}) {
  return (
    <GlassCard
      className={`flex flex-wrap items-center justify-between gap-3 border p-4 ${TONES.gold.glass} ${className}`}
    >
      <ToneHeader
        as="h2"
        tone="gold"
        icon={<ToneIcon d={ICONS.alert} />}
        title="Completed Result Correction"
        description="Use the audited correction workflow to amend the official result. Ordinary goal editing is disabled."
      />
      <Button size="sm" variant="surface" onClick={onCorrect}>
        Correct Completed Result
      </Button>
    </GlassCard>
  );
}