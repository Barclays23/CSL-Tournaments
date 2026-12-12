import { CalendarDays, Layers3, Settings2, ShieldCheck, Trophy, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import type { Season } from "@/types/season.types";
import {
  formatSeasonCurrency,
  getSeasonStatusLabel,
  getSeasonStatusTone,
  SEASON_TIE_BREAKER_LABELS,
  SeasonConfigurationCard,
  SeasonConfigurationRow,
  SeasonDetailsNote,
  SeasonLifecycleStepper,
  SeasonStatsTile,
} from "@/components/seasons/SeasonDetailsPrimitives";

type SeasonLifecycleAction = "upcoming" | "draft" | "active" | "complete" | "archive";

interface SeasonOverviewSectionProps {
  selected: Season;
  editable: boolean;
  saving: boolean;
  hasAuctionHistory: boolean;
  hasFixtures: boolean;
  dependenciesExist: boolean;
  activationReadinessBlockers: string[];
  upcomingReadinessBlockers: string[];
  completionReadinessBlockers: string[];
  fixtureCount: number;
  registeredTeamCount: number;
  seasonGroupCount: number;
  auctionLotCount: number;
  onEditConfiguration: () => void;
  onLifecycleAction: (action: SeasonLifecycleAction) => void;
  onCompleteAuction: () => void;
  onReopenAuction: () => void;
  onDeleteSeason: () => void;
}

export function SeasonOverviewSection({
  selected,
  editable,
  saving,
  hasAuctionHistory,
  hasFixtures,
  dependenciesExist,
  activationReadinessBlockers,
  upcomingReadinessBlockers,
  completionReadinessBlockers,
  fixtureCount,
  registeredTeamCount,
  seasonGroupCount,
  auctionLotCount,
  onEditConfiguration,
  onLifecycleAction: runLifecycle,
  onCompleteAuction: completeAuction,
  onReopenAuction: reopenAuction,
  onDeleteSeason: removeSelectedSeason,
}: SeasonOverviewSectionProps) {
  const toDateInput = (value: string | null | undefined) =>
    value ? value.slice(0, 10) : "";

  return (
    <>
            {/* Hero */}
            <GlassCard className="relative overflow-hidden p-5 sm:p-6">
              <div
                aria-hidden
                className="pitch-stripes pointer-events-none absolute inset-x-0 top-0 h-28 opacity-20 mask-[linear-gradient(to_bottom,black,transparent)]"
              />
              <div
                aria-hidden
                className="pitch-lines pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full"
              />
              <div className="relative flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-4">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-line bg-primary/25 text-accent backdrop-blur-md">
                    <Trophy className="h-7 w-7" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-3xl text-fg sm:text-4xl">
                        {selected.name}
                      </h2>
                      <Badge tone={getSeasonStatusTone(selected.status)}>
                        {getSeasonStatusLabel(selected.status)}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted">
                      Edition {selected.seasonNumber} · {selected.year}
                    </p>
                    <p className="mt-0.5 text-xs text-faint">
                      {selected.startDate
                        ? toDateInput(selected.startDate)
                        : "Start date not set"}{" "}
                      –{" "}
                      {selected.endDate
                        ? toDateInput(selected.endDate)
                        : "End date not set"}
                    </p>
                  </div>
                </div>
                <Button
                  variant="surface"
                  size="sm"
                  disabled={!editable}
                  onClick={() => {
                    setEditForm(fromSeason(selected));
                    setEditOpen(true);
                  }}
                >
                  <Settings2 className="h-4 w-4" /> Edit configuration
                </Button>
              </div>

              <div className="relative mt-6">
                <SeasonLifecycleStepper current={selected.status} />
              </div>

              <div className="relative mt-4 flex flex-wrap gap-2">
                {selected.status === "draft" ? (
                  <Button
                    size="sm"
                    disabled={saving}
                    onClick={() => void runLifecycle("upcoming")}
                  >
                    Move to Upcoming
                  </Button>
                ) : null}
                {selected.status === "upcoming" ? (
                  <>
                    <Button
                      size="sm"
                      disabled={saving || hasAuctionHistory || hasFixtures}
                      onClick={() => void runLifecycle("draft")}
                      variant="surface"
                    >
                      Return to Draft
                    </Button>
                    {selected.auctionLifecycleStatus === "in_progress" ? (
                      <Button
                        size="sm"
                        disabled={saving}
                        onClick={() => void completeAuction()}
                      >
                        Complete Auction
                      </Button>
                    ) : null}
                    {selected.auctionLifecycleStatus === "completed" ? (
                      <>
                        <Badge tone="gold">Auction completed</Badge>
                        <Button
                          size="sm"
                          variant="surface"
                          disabled={saving || hasFixtures}
                          onClick={() => void reopenAuction()}
                        >
                          Reopen Auction
                        </Button>
                      </>
                    ) : null}
                    <Button
                      size="sm"
                      disabled={
                        saving || activationReadinessBlockers.length > 0
                      }
                      onClick={() => void runLifecycle("active")}
                    >
                      Activate Season
                    </Button>
                  </>
                ) : null}
                {selected.status === "active" ? (
                  <Button
                    size="sm"
                    disabled={saving}
                    variant="danger"
                    onClick={() => void runLifecycle("complete")}
                  >
                    Complete Season
                  </Button>
                ) : null}
                {selected.status === "completed" ? (
                  <Button
                    size="sm"
                    disabled={saving}
                    onClick={() => void runLifecycle("archive")}
                  >
                    Archive Season
                  </Button>
                ) : null}
                {selected.status === "draft" ? (
                  <Button
                    size="sm"
                    disabled={saving || dependenciesExist}
                    variant="danger"
                    onClick={() => void removeSelectedSeason()}
                  >
                    Delete empty Draft
                  </Button>
                ) : null}
              </div>
              {selected.status === "draft" && dependenciesExist ? (
                <p className="relative mt-3 text-xs text-muted">
                  Delete is unavailable because this Draft has linked teams,
                  groups, auction lots or fixtures. Remove the unused setup
                  records first.
                </p>
              ) : null}
              {selected.status === "draft" ? (
                <div className="relative mt-3">
                  <SeasonDetailsNote
                    tone={
                      upcomingReadinessBlockers.length ? "warning" : "muted"
                    }
                  >
                    <p className="font-semibold text-fg">
                      To move this season to Upcoming
                    </p>
                    <p className="mt-1">
                      Complete the season rules, register at least two teams
                      within the configured team limit, and finish all required
                      group assignments.
                    </p>
                    {upcomingReadinessBlockers.length ? (
                      <ul className="mt-2 list-disc space-y-0.5 pl-5">
                        {upcomingReadinessBlockers.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2">
                        The visible setup checks are complete.
                      </p>
                    )}
                  </SeasonDetailsNote>
                </div>
              ) : null}
              {selected.status === "upcoming" ? (
                <div className="relative mt-3">
                  <SeasonDetailsNote
                    tone={
                      activationReadinessBlockers.length ? "warning" : "muted"
                    }
                  >
                    <p className="font-semibold text-fg">
                      To activate this season
                    </p>
                    <p className="mt-1">
                      The auction must be completed, the exact configured number
                      of teams must be eligible, and every participating team
                      must belong to a valid group.
                    </p>
                    {activationReadinessBlockers.length ? (
                      <ul className="mt-2 list-disc space-y-0.5 pl-5">
                        {activationReadinessBlockers.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2">
                        The visible activation checks are complete.
                      </p>
                    )}
                  </SeasonDetailsNote>
                </div>
              ) : null}
              {selected.status === "active" ? (
                <div className="relative mt-3">
                  <SeasonDetailsNote
                    tone={
                      completionReadinessBlockers.length ? "warning" : "muted"
                    }
                  >
                    <p className="font-semibold text-fg">
                      To complete this season
                    </p>
                    <p className="mt-1">
                      Resolve all fixtures and required audit details, close
                      pending auction work, and assign both Champions and
                      Runner-up honours.
                    </p>
                    {completionReadinessBlockers.length ? (
                      <ul className="mt-2 list-disc space-y-0.5 pl-5">
                        {completionReadinessBlockers.map((item, index) => (
                          <li key={item + index}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2">
                        The visible completion checks are complete.
                      </p>
                    )}
                  </SeasonDetailsNote>
                </div>
              ) : null}
              {selected.status === "completed" ? (
                <div className="relative mt-3">
                  <SeasonDetailsNote>
                    Archive this season after its final review. Archived seasons
                    remain available as historical records and are permanently
                    read-only.
                  </SeasonDetailsNote>
                </div>
              ) : null}

              {/* Configuration */}
              <div className="relative mt-6 border-t border-line pt-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-xl text-fg">
                      Current configuration
                    </h3>
                    <p className="mt-0.5 text-xs text-muted">
                      Saved rules and limits applied to this season.
                    </p>
                  </div>
                  <Badge tone="info">Saved settings</Badge>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <SeasonConfigurationCard icon={Layers3} title="Competition format">
                    <SeasonConfigurationRow
                      label="Group Stage"
                      value={
                        selected.groupStageEnabled === false
                          ? "Disabled"
                          : "Enabled"
                      }
                    />
                    <SeasonConfigurationRow
                      label="Fixture pairing"
                      value={
                        selected.homeAndAwayFixtures
                          ? "Home and away"
                          : "One fixture per pair"
                      }
                    />
                    <SeasonConfigurationRow
                      label="Maximum meetings per pair"
                      value={
                        selected.homeAndAwayFixtures
                          ? "2 (reverse home/away)"
                          : "1"
                      }
                    />
                  </SeasonConfigurationCard>

                  <SeasonConfigurationCard icon={ShieldCheck} title="Auction settings">
                    {selected.auctionSettings ? (
                      <>
                        <SeasonConfigurationRow
                          label="Budget per team"
                          value={formatSeasonCurrency(
                            selected.auctionSettings.budgetPerTeam,
                          )}
                        />
                        <SeasonConfigurationRow
                          label="Player nominations"
                          value={String(selected.auctionSettings.playersCount)}
                        />
                        <SeasonConfigurationRow
                          label="Team limit"
                          value={String(
                            selected.auctionSettings.seasonTeamCount,
                          )}
                        />
                        <SeasonConfigurationRow
                          label="Squad size per team"
                          value={String(selected.auctionSettings.teamSquadSize)}
                        />
                        <SeasonConfigurationRow
                          label="Icon player limit"
                          value={String(
                            selected.auctionSettings.iconPlayerLimit,
                          )}
                        />
                        <SeasonConfigurationRow
                          label="Goalkeeper limit"
                          value={String(
                            selected.auctionSettings.goalkeeperLimit,
                          )}
                        />
                      </>
                    ) : (
                      <p className="py-2 text-xs text-muted">
                        Auction settings are not configured for this season.
                      </p>
                    )}
                  </SeasonConfigurationCard>

                  <SeasonConfigurationCard icon={Trophy} title="Points system">
                    {selected.pointsRules ? (
                      <>
                        <SeasonConfigurationRow
                          label="Win"
                          value={`${selected.pointsRules.win} points`}
                        />
                        <SeasonConfigurationRow
                          label="Draw"
                          value={`${selected.pointsRules.draw} points`}
                        />
                        <SeasonConfigurationRow
                          label="Loss"
                          value={`${selected.pointsRules.loss} points`}
                        />
                      </>
                    ) : (
                      <p className="py-2 text-xs text-muted">
                        Points rules are not configured for this season.
                      </p>
                    )}
                  </SeasonConfigurationCard>

                  <SeasonConfigurationCard
                    icon={CalendarDays}
                    title="Match and standings rules"
                  >
                    {selected.matchRules ? (
                      <>
                        <SeasonConfigurationRow
                          label="Group-stage draws"
                          value="Always allowed"
                        />
                        <SeasonConfigurationRow
                          label="Default Extra Time"
                          value={
                            selected.matchRules.extraTime.isAllowedByDefault
                              ? `Allowed · ${selected.matchRules.extraTime.defaultDurationMinutes} min`
                              : "Disabled"
                          }
                        />
                        <SeasonConfigurationRow
                          label="Default Penalty Shootout"
                          value={
                            selected.matchRules.penaltyShootout
                              .isAllowedByDefault
                              ? "Allowed"
                              : "Disabled"
                          }
                        />
                        <SeasonConfigurationRow
                          label="Regular match duration"
                          value={`${selected.matchRules.defaultMatchDurationMinutes} min`}
                        />
                        <SeasonConfigurationRow
                          label="Shootout in match score"
                          value={
                            selected.matchRules.shootoutCountsForMatchScore
                              ? "Included"
                              : "Not included"
                          }
                        />
                        <SeasonConfigurationRow
                          label="Shootout in player goals"
                          value={
                            selected.matchRules.shootoutCountsForPlayerGoals
                              ? "Included"
                              : "Not included"
                          }
                        />
                      </>
                    ) : (
                      <p className="py-2 text-xs text-muted">
                        Match rules are not configured for this season.
                      </p>
                    )}
                    <div className="mt-3 border-t border-line pt-3">
                      <p className="mb-2 text-xs font-semibold text-fg">
                        Standings tiebreaker order
                      </p>
                      {selected.standingsTieBreakers?.length ? (
                        <ol className="space-y-1.5">
                          {selected.standingsTieBreakers.map((rule, index) => (
                            <li
                              key={rule}
                              className="flex items-center gap-2 text-xs text-muted"
                            >
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-primary/20 font-semibold tabular text-fg">
                                {index + 1}
                              </span>
                              {SEASON_TIE_BREAKER_LABELS[rule]}
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-xs text-muted">
                          No tiebreaker order configured.
                        </p>
                      )}
                    </div>
                  </SeasonConfigurationCard>
                </div>
              </div>
            </GlassCard>

            {/* Stats */}
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <SeasonStatsTile
                label="Participating teams"
                value={registeredTeamCount}
                icon={Users}
              />
              <SeasonStatsTile
                label="Season groups"
                value={seasonGroupCount}
                icon={Layers3}
              />
              <SeasonStatsTile
                label="Auction lots"
                value={auctionLotCount}
                icon={ShieldCheck}
              />
              <SeasonStatsTile
                label="Fixtures"
                value={fixtureCount}
                icon={CalendarDays}
              />
            </div>
    </>
  );
}
