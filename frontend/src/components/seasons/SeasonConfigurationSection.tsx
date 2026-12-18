import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { CalendarDays, Layers3, Settings2, ShieldCheck, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { TONES, ToneHeader, type Tone } from "@/components/ui/Tones";
import { formatSeasonCurrency, SEASON_TIE_BREAKER_LABELS } from "@/components/seasons/SeasonDetailsPrimitives";
import type { Season } from "@/types/season.types";
import type { SeasonMatch, SeasonMatchStage } from "@/types/seasonMatch.types";
import { normalizeSeasonTieBreakers } from "@/utils/fairPlayScoring";

/** Save as: src/components/seasons/SeasonConfigurationSection.tsx */
interface SeasonConfigurationSectionProps {
  selected: Season;
  seasonFixtures: SeasonMatch[];
}

const STAGE_LABELS: Record<SeasonMatchStage, string> = {
  group: "Group Stage",
  round_of_16: "Round of 16",
  quarter_final: "Quarter-Final",
  semi_final: "Semi-Final",
  third_place: "Third-Place Playoff",
  final: "Final",
};

const DEFAULT_KNOCKOUT: Exclude<SeasonMatchStage, "group" | "third_place">[] = [
  "round_of_16",
  "quarter_final",
  "semi_final",
  "final",
];

function ConfigCard({ tone, icon: Icon, title, children }: { tone: Tone; icon: LucideIcon; title: string; children: ReactNode }) {
  const t = TONES[tone];
  return (
    <section className={"rounded-2xl border p-3.5 " + t.section + " " + t.labels}>
      <ToneHeader tone={tone} icon={<Icon className="h-4 w-4" />} title={title} className="mb-2" />
      <div className="grid">{children}</div>
    </section>
  );
}

function ConfigRow({ tone, label, value }: { tone: Tone; label: string; value: string }) {
  return (
    <div className={"flex items-start justify-between gap-3 border-b py-1.5 last:border-b-0 " + TONES[tone].divider}>
      <span className="text-xs text-muted">{label}</span>
      <span className="text-right text-xs font-semibold text-fg">{value}</span>
    </div>
  );
}

function EmptyText({ children }: { children: ReactNode }) {
  return <p className="py-2 text-xs text-muted">{children}</p>;
}

export function SeasonConfigurationSection({ selected, seasonFixtures }: SeasonConfigurationSectionProps) {
  const stageLegFormat = (stage: SeasonMatchStage): "single_leg" | "two_leg" => {
    const saved =
      stage === "group"
        ? selected.fixtureFormats?.groupStage
        : stage === "third_place"
          ? selected.fixtureFormats?.thirdPlace
          : selected.fixtureFormats?.knockoutStages?.[stage as Exclude<SeasonMatchStage, "group" | "third_place">];
    if (saved) return saved;
    const hasSecondLeg = seasonFixtures.some(
      (fixture) => fixture.stage === stage && (fixture.legNumber === 2 || Boolean(fixture.tieRef)),
    );
    if (hasSecondLeg) return "two_leg";
    return stage === "group" && selected.homeAndAwayFixtures ? "two_leg" : "single_leg";
  };
  const legFormatLabel = (stage: SeasonMatchStage) =>
    stageLegFormat(stage) === "two_leg" ? "Two-legged (1st Leg / 2nd Leg)" : "Single-leg (one fixture)";

  const a = selected.auctionSettings;
  const m = selected.matchRules;
  const standingsTieBreakers = normalizeSeasonTieBreakers(
    selected.standingsTieBreakers,
    selected.groupStageEnabled !== false,
  );
  const t = TONES.accent;

  return (
    <section className={"relative overflow-hidden rounded-2xl border p-5 sm:p-6 " + t.glass}>
      <div aria-hidden="true" className={"pointer-events-none absolute inset-0 " + t.glow} />
      <div className="relative">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <ToneHeader
            tone="accent"
            as="h2"
            icon={<Settings2 className="h-5 w-5" />}
            title="Current configuration"
            description="Saved rules and limits applied to this season."
          />
          <Badge tone="info">Saved settings</Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <ConfigCard tone="primary" icon={Layers3} title="Competition format">
            <ConfigRow tone="primary" label="Group Stage" value={selected.groupStageEnabled === false ? "Disabled" : "Enabled"} />
            {selected.groupStageEnabled !== false ? (
              <ConfigRow tone="primary" label="Group Stage legs" value={legFormatLabel("group")} />
            ) : null}
            {(selected.knockoutStages ?? DEFAULT_KNOCKOUT).map((stage) => (
              <ConfigRow key={stage} tone="primary" label={STAGE_LABELS[stage] + " legs"} value={legFormatLabel(stage)} />
            ))}
            {selected.thirdPlaceMatchEnabled ? (
              <ConfigRow tone="primary" label="Third-Place legs" value={legFormatLabel("third_place")} />
            ) : null}
          </ConfigCard>

          <ConfigCard tone="gold" icon={ShieldCheck} title="Auction settings">
            {a ? (
              <>
                <ConfigRow tone="gold" label="Budget per team" value={formatSeasonCurrency(a.budgetPerTeam)} />
                <ConfigRow tone="gold" label="Player nominations" value={String(a.playersCount)} />
                <ConfigRow tone="gold" label="Team limit" value={String(a.seasonTeamCount)} />
                <ConfigRow tone="gold" label="Squad size per team" value={String(a.teamSquadSize)} />
                <ConfigRow tone="gold" label="Icon player limit" value={String(a.iconPlayerLimit)} />
                <ConfigRow tone="gold" label="Goalkeeper limit" value={String(a.goalkeeperLimit)} />
              </>
            ) : (
              <EmptyText>Auction settings are not configured for this season.</EmptyText>
            )}
          </ConfigCard>

          <ConfigCard tone="success" icon={Trophy} title="Points system">
            {selected.pointsRules ? (
              <>
                <ConfigRow tone="success" label="Win" value={`${selected.pointsRules.win} points`} />
                <ConfigRow tone="success" label="Draw" value={`${selected.pointsRules.draw} points`} />
                <ConfigRow tone="success" label="Loss" value={`${selected.pointsRules.loss} points`} />
              </>
            ) : (
              <EmptyText>Points rules are not configured for this season.</EmptyText>
            )}
          </ConfigCard>

          <ConfigCard tone="info" icon={CalendarDays} title="Match and standings rules">
            {m ? (
              <>
                <ConfigRow tone="info" label="Group-stage draws" value="Always allowed" />
                <ConfigRow
                  tone="info"
                  label="Default Extra Time"
                  value={m.extraTime.isAllowedByDefault ? `Allowed · ${m.extraTime.defaultDurationMinutes} min` : "Disabled"}
                />
                <ConfigRow
                  tone="info"
                  label="Default Penalty Shootout"
                  value={m.penaltyShootout.isAllowedByDefault ? "Allowed" : "Disabled"}
                />
                <ConfigRow tone="info" label="Regular match duration" value={`${m.defaultMatchDurationMinutes} min`} />
                <ConfigRow
                  tone="info"
                  label="Shootout in match score"
                  value={m.shootoutCountsForMatchScore ? "Included" : "Not included"}
                />
                <ConfigRow
                  tone="info"
                  label="Shootout in player goals"
                  value={m.shootoutCountsForPlayerGoals ? "Included" : "Not included"}
                />
              </>
            ) : (
              <EmptyText>Match rules are not configured for this season.</EmptyText>
            )}
            <div className={"mt-3 border-t pt-3 " + TONES.info.divider}>
              <p className="mb-2 text-xs font-semibold text-info">Standings tiebreaker order</p>
              {standingsTieBreakers.length ? (
                <ol className="space-y-1.5">
                  {standingsTieBreakers.map((rule, index) => (
                    <li key={rule} className="flex items-center gap-2 text-xs text-muted">
                      <span className={"flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-semibold tabular " + TONES.info.chipOn}>
                        {index + 1}
                      </span>
                      {SEASON_TIE_BREAKER_LABELS[rule]}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-muted">No tiebreaker order configured.</p>
              )}
            </div>
          </ConfigCard>
        </div>
      </div>
    </section>
  );
}