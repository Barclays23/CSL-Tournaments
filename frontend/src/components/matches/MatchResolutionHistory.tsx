import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { ICONS, TONES } from "@/components/ui/Tones";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import { formatDate } from "@/utils/formatDate";




export function MatchResolutionHistory({ match }: { match: SeasonMatch }) {
  const history = match.resolutionHistory ?? [];
  if (history.length === 0) return null;

  return (
    <CollapsibleSection
      title="Fixture Resolution History"
      description="Recorded postponement, cancellation and abandonment decisions."
      icon={ICONS.list}
      tone="gold"
      className="mt-4"
      meta={
        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES.gold.pill}`}>
          {history.length} {history.length === 1 ? "record" : "records"}
        </span>
      }
    >
      <ul className="space-y-2">
        {history.map((entry, index) => (
          <li
            key={entry.decidedAt + entry.status + index}
            className={`rounded-control border p-3 text-sm backdrop-blur-md ${TONES.gold.cardOff}`}
          >
            <p className="font-medium text-fg">
              {entry.status === "cancelled" ? "Cancelled" : "Abandoned"} · {formatDate(entry.decidedAt)}
            </p>
            <p className="mt-1 text-muted">{entry.reason}</p>
          </li>
        ))}
      </ul>
    </CollapsibleSection>
  );
}