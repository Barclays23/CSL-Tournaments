import type { LucideIcon } from "lucide-react";
import { CalendarDays, Layers3, ShieldCheck, Users } from "lucide-react";
import { TONES, type Tone } from "@/components/ui/Tones";

/** Save as: src/components/seasons/SeasonStatsSection.tsx */
interface SeasonStatsSectionProps {
  registeredTeamCount: number;
  seasonGroupCount: number;
  auctionLotCount: number;
  fixtureCount: number;
}

function StatTile({ label, value, icon: Icon, tone }: { label: string; value: number; icon: LucideIcon; tone: Tone }) {
  const t = TONES[tone];
  return (
    <div className={"relative overflow-hidden rounded-2xl border p-4 " + t.glass}>
      <div aria-hidden="true" className={"pointer-events-none absolute inset-0 " + t.glow} />
      <div className="relative flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className={"truncate text-xs font-semibold " + t.text}>{label}</p>
          <p className="mt-1 font-display text-3xl text-fg tabular">{value}</p>
        </div>
        <span className={"flex h-11 w-11 shrink-0 items-center justify-center rounded-xl " + t.chip}>
          <Icon className="h-5 w-5" />
        </span>
      </div>
      <span aria-hidden="true" className={"absolute bottom-0 left-4 right-4 h-0.5 rounded-full opacity-60 " + t.dot} />
    </div>
  );
}

export function SeasonStatsSection({
  registeredTeamCount,
  seasonGroupCount,
  auctionLotCount,
  fixtureCount,
}: SeasonStatsSectionProps) {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <StatTile label="Participating teams" value={registeredTeamCount} icon={Users} tone="primary" />
      <StatTile label="Season groups" value={seasonGroupCount} icon={Layers3} tone="info" />
      <StatTile label="Auction lots" value={auctionLotCount} icon={ShieldCheck} tone="gold" />
      <StatTile label="Fixtures" value={fixtureCount} icon={CalendarDays} tone="accent" />
    </div>
  );
}