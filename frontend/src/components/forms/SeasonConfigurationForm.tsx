import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { ArrowDown, ArrowUp, CalendarDays, Coins, Flag, ShieldCheck, Trophy, type LucideIcon } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import type { SeasonTieBreaker } from "@/types/season.types";
import { normalizeSeasonTieBreakers } from "@/utils/fairPlayScoring";

export type SeasonFormState = {
  seasonNumber: number;
  name: string;
  year: number;
  startDate: string;
  endDate: string;
  groupStageEnabled: boolean;
  knockoutQualifiersPerGroup: number;
  knockoutStages: Array<"round_of_16" | "quarter_final" | "semi_final" | "final">;
  thirdPlaceMatchEnabled: boolean;
  homeAndAwayFixtures: boolean;
  fixtureFormats: import("@/types/season.types").SeasonFixtureFormats;
  budgetPerTeam: number;
  playersCount: number;
  seasonTeamCount: number;
  teamSquadSize: number;
  iconPlayerLimit: number;
  goalkeeperLimit: number;
  win: number;
  draw: number;
  loss: number;
  defaultMatchDurationMinutes:number;
  extraTimeAllowedByDefault:boolean;
  extraTimeDurationMinutes:number;
  penaltyShootoutAllowedByDefault:boolean;
  standingsTieBreakers: SeasonTieBreaker[];
};

type Props = {
  value: SeasonFormState;
  onChange: <K extends keyof SeasonFormState>(key: K, value: SeasonFormState[K]) => void;
  mode: "create" | "edit";
  disabled?: boolean;
  identityLocked?: boolean;
  auctionLocked?: boolean;
  matchRulesLocked?: boolean;
  matchRulesLockReason?: string;
};

const tieBreakers = [
  ["points", "Points", "Total points earned"],
  ["goalDifference", "Goal difference", "Goals scored minus goals conceded"],
  ["goalsScored", "Goals scored", "Total goals scored"],
  ["fairPlayScore", "Fair Play Score", "Lower Group Stage card score ranks higher"],
  ["teamNameAsc", "Team name (A–Z)", "Alphabetical order as the final tie-breaker"],
] as const;

function Section({ icon: Icon, title, description, children }: {
  icon: LucideIcon;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-surface/60 p-4 sm:p-5">
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-accent">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-lg text-fg">{title}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function NumberField({ label, value, min = 0, max, disabled, required, step, error, onChange }: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  required?: boolean;
  step?: number;
  error?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block min-w-0 text-sm text-fg">
      {label}
      <Input className="mt-1.5" type="number" min={min} max={max} step={step} required={required} disabled={disabled}
        value={value} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(Number(event.target.value))} />
      {error ? <span className="mt-1 block text-xs text-danger" role="alert">{error}</span> : null}
    </label>
  );
}

function ToggleField({ label, description, checked, disabled, onChange }: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 ${disabled ? "opacity-60" : "hover:bg-surface"}`}>
      <input className="mt-0.5 h-4 w-4 shrink-0 accent-accent" type="checkbox" checked={checked} disabled={disabled}
        onChange={(event) => onChange(event.target.checked)} />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-fg">{label}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{description}</span>
      </span>
    </label>
  );
}

export function SeasonConfigurationFields({
  value,
  onChange,
  mode,
  disabled = false,
  identityLocked = false,
  auctionLocked = false,
  matchRulesLocked = false,
  matchRulesLockReason,
}: Props) {
  const editionDisabled = disabled || (mode === "edit" && identityLocked);
  const auctionDisabled = disabled || (mode === "edit" && auctionLocked);
  const matchDisabled = disabled || (mode === "edit" && matchRulesLocked);
  const regularDurationError = Number.isSafeInteger(value.defaultMatchDurationMinutes)
    && value.defaultMatchDurationMinutes >= 10 && value.defaultMatchDurationMinutes <= 120 && value.defaultMatchDurationMinutes % 2 === 0
    ? undefined : "Regular Match duration must be an even whole number from 10 to 120 minutes.";
  const extraTimeDurationError = Number.isSafeInteger(value.extraTimeDurationMinutes)
    && value.extraTimeDurationMinutes > 0 && value.extraTimeDurationMinutes % 2 === 0
    ? undefined : "Extra Time duration must be a positive even whole number of minutes.";

  return (
    <div className="grid gap-4">
      <Section icon={CalendarDays} title="Season details" description="The identity and schedule of this season edition.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <NumberField label="Edition number" value={value.seasonNumber} min={1} required disabled={editionDisabled}
            onChange={(next) => onChange("seasonNumber", next)} />
          <NumberField label="Season year" value={value.year} min={2000} max={2200} required disabled={editionDisabled}
            onChange={(next) => onChange("year", next)} />
          <label className="block min-w-0 text-sm text-fg sm:col-span-2 lg:col-span-1">
            Season name
            <Input className="mt-1.5" required minLength={2} maxLength={100} disabled={disabled}
              value={value.name} onChange={(event) => onChange("name", event.target.value)} />
          </label>
          <label className="block min-w-0 text-sm text-fg">
            Start date
            <Input className="mt-1.5" type="date" disabled={disabled} value={value.startDate}
              onChange={(event) => onChange("startDate", event.target.value)} />
          </label>
          <label className="block min-w-0 text-sm text-fg">
            End date
            <Input className="mt-1.5" type="date" disabled={disabled} value={value.endDate}
              onChange={(event) => onChange("endDate", event.target.value)} />
          </label>
        </div>
        {mode === "edit" && identityLocked ? <p className="mt-3 rounded-lg bg-surface px-3 py-2 text-xs text-muted">Edition number and year are locked because this season has left Draft or has registered teams, groups, auction lots or fixtures. The season name remains editable until activation.</p> : null}
      </Section>

      <Section icon={Flag} title="Competition format" description="Choose how the competition is structured and how often teams can meet.">
        <div className="grid gap-3 sm:grid-cols-2">
          <ToggleField label="Group stage enabled" description="Organise participating teams into groups before knockout rounds." checked={value.groupStageEnabled} disabled={matchDisabled}
            onChange={(next) => {
              onChange("groupStageEnabled", next);
              onChange("standingsTieBreakers", normalizeSeasonTieBreakers(value.standingsTieBreakers, next));
            }} />
          {value.groupStageEnabled ? <NumberField label="Teams qualifying from each group" value={value.knockoutQualifiersPerGroup} min={1} max={64} step={1} required disabled={matchDisabled} onChange={(next) => onChange("knockoutQualifiersPerGroup", next)} /> : null}
          <div className="sm:col-span-2 rounded-xl border border-line p-3">
            <p className="text-sm font-semibold text-fg">Knockout stages (in progression order)</p>
            <p className="mt-1 text-xs text-muted">Select the rounds this season will use. Final is required and must be last. Round of 16, Quarter-Final and Semi-Final are optional.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {([
                ["round_of_16", "Round of 16"],
                ["quarter_final", "Quarter-Final"],
                ["semi_final", "Semi-Final"],
                ["final", "Final"],
              ] as const).map(([stage, label]) => (
                <label key={stage} className="flex items-center gap-2 text-sm text-fg">
                  <input type="checkbox" className="h-4 w-4 accent-accent" checked={value.knockoutStages.includes(stage)}
                    disabled={matchDisabled || stage === "final"}
                    onChange={(event) => {
                      const next = [...value.knockoutStages.filter((item) => item !== stage), ...(event.target.checked ? [stage] : [])];
                      if (stage === "semi_final" && !event.target.checked) onChange("thirdPlaceMatchEnabled", false);
                      const order = ["round_of_16", "quarter_final", "semi_final", "final"] as const;
                      onChange("knockoutStages", order.filter((item) => next.includes(item)));
                    }} />
                  {label}{stage === "final" ? " (required)" : ""}
                </label>
              ))}
            </div>
            <ToggleField label="Enable third-place match" description="Uses the two losing teams from the semi-finals. Available only when Semi-Final is selected." checked={value.thirdPlaceMatchEnabled}
              disabled={matchDisabled || !value.knockoutStages.includes("semi_final")}
              onChange={(next) => onChange("thirdPlaceMatchEnabled", next)} />
            {(!value.knockoutStages.includes("final") || (value.thirdPlaceMatchEnabled && !value.knockoutStages.includes("semi_final"))) ?
              <p className="mt-2 text-xs text-danger">Final must be selected. Third-place match requires Semi-Final.</p> : null}
          </div>
          <div className="sm:col-span-2 rounded-xl border border-line p-3">
            <p className="text-sm font-semibold text-fg">Fixture format by stage</p>
            <p className="mt-1 text-xs text-muted">Choose one fixture or a two-legged tie independently for each enabled stage. Round Number remains the matchday/round grouping value, not the number of rounds configured for the season.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {([
                ["groupStage", "Group Stage", value.groupStageEnabled],
                ["knockoutStages.round_of_16", "Round of 16", value.knockoutStages.includes("round_of_16")],
                ["knockoutStages.quarter_final", "Quarter-Final", value.knockoutStages.includes("quarter_final")],
                ["knockoutStages.semi_final", "Semi-Final", value.knockoutStages.includes("semi_final")],
                ["knockoutStages.final", "Final", value.knockoutStages.includes("final")],
                ["thirdPlace", "Third-Place Playoff", value.thirdPlaceMatchEnabled && value.knockoutStages.includes("semi_final")],
              ] as const).filter(([, , enabled]) => enabled).map(([key, label]) => {
                const current = key === "groupStage" ? value.fixtureFormats.groupStage
                  : key === "thirdPlace" ? value.fixtureFormats.thirdPlace
                  : value.fixtureFormats.knockoutStages[key.split(".")[1] as keyof typeof value.fixtureFormats.knockoutStages] ?? "single_leg";
                return (
                  <label key={key} className="block text-sm text-fg">
                    {label}
                    <Select className="mt-1.5" value={current} disabled={matchDisabled}
                      onChange={(event) => {
                        const next = { ...value.fixtureFormats, knockoutStages: { ...value.fixtureFormats.knockoutStages } };
                        if (key === "groupStage") next.groupStage = event.target.value as "single_leg" | "two_leg";
                        else if (key === "thirdPlace") next.thirdPlace = event.target.value as "single_leg" | "two_leg";
                        else next.knockoutStages[key.split(".")[1] as keyof typeof next.knockoutStages] = event.target.value as "single_leg" | "two_leg";
                        onChange("fixtureFormats", next);
                        if (key === "groupStage") onChange("homeAndAwayFixtures", next.groupStage === "two_leg");
                      }}>
                      <option value="single_leg">Single-leg</option>
                      <option value="two_leg">Two-legged (1st Leg / 2nd Leg)</option>
                    </Select>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
        {mode === "edit" && matchRulesLocked ? <p className="mt-3 text-xs text-muted">Competition format is locked because fixtures already exist.</p> : null}
      </Section>

      <Section icon={Coins} title="Auction settings" description="Set the auction budget, player pool and squad composition limits.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <NumberField label="Budget per team (INR)" value={value.budgetPerTeam} min={0} max={100000000} required disabled={auctionDisabled} onChange={(next) => onChange("budgetPerTeam", next)} />
          <NumberField label="Player nominations" value={value.playersCount} min={1} max={500} required disabled={auctionDisabled} onChange={(next) => onChange("playersCount", next)} />
          <NumberField label="Participating team limit" value={value.seasonTeamCount} min={2} max={64} required disabled={auctionDisabled} onChange={(next) => onChange("seasonTeamCount", next)} />
          <NumberField label="Squad size per team" value={value.teamSquadSize} min={1} max={40} required disabled={auctionDisabled} onChange={(next) => onChange("teamSquadSize", next)} />
          <NumberField label="Icon player limit" value={value.iconPlayerLimit} min={0} max={40} required disabled={auctionDisabled} onChange={(next) => onChange("iconPlayerLimit", next)} />
          <NumberField label="Goalkeeper limit" value={value.goalkeeperLimit} min={0} max={40} required disabled={auctionDisabled} onChange={(next) => onChange("goalkeeperLimit", next)} />
        </div>
        {value.iconPlayerLimit > value.teamSquadSize || value.goalkeeperLimit > value.teamSquadSize
          ? <p className="mt-3 text-xs text-danger-fg">Icon player and goalkeeper limits cannot exceed the squad size.</p> : null}
        {mode === "edit" && auctionLocked ? <p className="mt-3 text-xs text-muted">Auction settings are locked because auction lots already exist for this season.</p> : null}
      </Section>

      <Section icon={Trophy} title="Points system" description="Define the points awarded for each match result.">
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField label="Win points" value={value.win} min={0} required disabled={matchDisabled} onChange={(next) => onChange("win", next)} />
          <NumberField label="Draw points" value={value.draw} min={0} required disabled={matchDisabled} onChange={(next) => onChange("draw", next)} />
          <NumberField label="Loss points" value={value.loss} min={0} required disabled={matchDisabled} onChange={(next) => onChange("loss", next)} />
        </div>
      </Section>

      <Section icon={ShieldCheck} title="Match and standings rules" description="Group Stage draws are always allowed. Knockout tie-breaking rules are configured independently on each fixture.">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Match Timing & Tie-Breaking Defaults</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <NumberField label="Default regular match duration (minutes)" value={value.defaultMatchDurationMinutes} min={10} max={120} step={2} required disabled={matchDisabled} error={regularDurationError}
              onChange={(next) => onChange("defaultMatchDurationMinutes", next)} />
            <ToggleField label="Allow Extra Time by default" description="New knockout fixtures inherit this setting. Group-stage fixtures always disable Extra Time." checked={value.extraTimeAllowedByDefault} disabled={matchDisabled}
              onChange={(next) => onChange("extraTimeAllowedByDefault", next)} />
            <NumberField label="Default Extra Time duration (minutes)" value={value.extraTimeDurationMinutes} min={2} step={2} required disabled={matchDisabled} error={extraTimeDurationError}
              onChange={(next) => onChange("extraTimeDurationMinutes", next)} />
            <ToggleField label="Allow Penalty Shootout by default" description="This is independent of Extra Time. New knockout fixtures inherit this setting." checked={value.penaltyShootoutAllowedByDefault} disabled={matchDisabled}
              onChange={(next) => onChange("penaltyShootoutAllowedByDefault", next)} />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">Regular duration must be an even whole number from 10 to 120. Extra Time duration must be a positive even whole number; no additional minimum or maximum is enforced yet.</p>
        </div>

        <div className="mt-4 border-t border-line pt-4">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-fg">Standings tiebreaker priority</h4>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">Selected criteria are applied from top to bottom. Team name (A–Z) is always applied last.</p>
            </div>
            <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-muted">
              {value.standingsTieBreakers.length} selected
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {tieBreakers.filter(([key]) => key !== "fairPlayScore" || value.groupStageEnabled).map(([key, label, description]) => {
              const isFixedFinalTieBreaker = key === "teamNameAsc";
              const movableTieBreakers = value.standingsTieBreakers.filter((item) => item !== "teamNameAsc");
              const selectedIndex = key === "teamNameAsc" ? -1 : movableTieBreakers.indexOf(key);
              const selected = isFixedFinalTieBreaker || selectedIndex >= 0;
              const priorityNumber = isFixedFinalTieBreaker ? value.standingsTieBreakers.length : selectedIndex + 1;
              const movePriority = (direction: -1 | 1) => {
                if (isFixedFinalTieBreaker || selectedIndex < 0) return;
                const targetIndex = selectedIndex + direction;
                if (targetIndex < 0 || targetIndex >= movableTieBreakers.length) return;
                const next = [...movableTieBreakers];
                [next[selectedIndex], next[targetIndex]] = [next[targetIndex], next[selectedIndex]];
                onChange("standingsTieBreakers", normalizeSeasonTieBreakers(next, value.groupStageEnabled));
              };

              return (
                <div key={key} className={`flex min-w-0 items-center gap-2 rounded-xl border p-3 transition-colors ${selected ? "border-accent/40 bg-primary/5" : "border-line hover:bg-surface"}`}>
                  <label className={`flex min-w-0 flex-1 items-start gap-3 ${isFixedFinalTieBreaker ? "cursor-default" : "cursor-pointer"}`}>
                    <input className="mt-1 h-4 w-4 shrink-0 accent-accent" type="checkbox" checked={selected}
                      disabled={isFixedFinalTieBreaker || matchDisabled}
                      onChange={(event) => {
                        if (isFixedFinalTieBreaker) return;
                        const next = event.target.checked
                          ? [...movableTieBreakers, key]
                          : movableTieBreakers.filter((item) => item !== key);
                        onChange("standingsTieBreakers", normalizeSeasonTieBreakers(next, value.groupStageEnabled));
                      }} />
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold tabular-nums ${selected ? "bg-primary/15 text-accent" : "bg-surface text-muted"}`}>
                      {selected ? priorityNumber : "–"}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-fg">{label}</span>
                      <span className="mt-0.5 block text-xs text-muted">{description}</span>
                    </span>
                  </label>
                  {selected && !isFixedFinalTieBreaker ? (
                    <div className="flex shrink-0 flex-col gap-1">
                      <button type="button" aria-label={`Move ${label} up`} title="Move up"
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-muted transition hover:bg-surface hover:text-fg disabled:cursor-not-allowed disabled:opacity-35"
                        disabled={matchDisabled || selectedIndex === 0} onClick={() => movePriority(-1)}>
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" aria-label={`Move ${label} down`} title="Move down"
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-muted transition hover:bg-surface hover:text-fg disabled:cursor-not-allowed disabled:opacity-35"
                        disabled={matchDisabled || selectedIndex === movableTieBreakers.length - 1} onClick={() => movePriority(1)}>
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          {!value.standingsTieBreakers.length ? <p className="mt-2 text-xs text-danger">Select at least one tiebreaker.</p> : null}
        </div>
        {mode === "edit" && matchRulesLocked ? <p className="mt-3 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs leading-relaxed text-muted" role="status">{matchRulesLockReason ?? "Match and standings rules are locked because this season can no longer change its competition rules."} Existing fixtures and historical results are not recalculated.</p> : null}
      </Section>
    </div>
  );
}

type SeasonConfigurationFormProps = Props & {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  submitLabel: string;
  submitDisabled?: boolean;
};

export function SeasonConfigurationForm({
  onSubmit,
  submitLabel,
  submitDisabled = false,
  ...fields
}: SeasonConfigurationFormProps) {
  return (
    <form className="grid gap-4" onSubmit={onSubmit}>
      <div className="space-y-4">
        <SeasonConfigurationFields {...fields} />
      </div>
      <div className="flex justify-end border-t border-line pt-3">
        <Button type="submit" disabled={fields.disabled || submitDisabled}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
