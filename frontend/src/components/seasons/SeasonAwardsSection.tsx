import { Award, Medal, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  SEASON_NATIVE_FIELD_CLASS,
  SEASON_OPTIONAL_AWARDS,
  SEASON_PANEL_CLASS,
  SeasonDetailsNote,
  SeasonDetailsSectionHeader,
  SeasonSelectionChip,
  type OptionalAwardType,
} from "@/components/seasons/SeasonDetailsPrimitives";
import type { AuctionLot, Season, SeasonTeam } from "@/types/season.types";
import type { SeasonAward, SeasonAwardType } from "@/types/seasonAward.types";

interface AwardsQueryState {
  loading: boolean;
  error: string | null;
  data: boolean;
  reload: () => void;
}

interface SeasonAwardsSectionProps {
  selected: Season;
  teamHonoursComplete: boolean;
  awardsQuery: AwardsQueryState;
  seasonAwards: SeasonAward[];
  awardsEditable: boolean;
  registeredTeams: SeasonTeam[];
  saving: boolean;
  optionalAwardType: OptionalAwardType;
  onOptionalAwardTypeChange: (value: OptionalAwardType) => void;
  soldLots: AuctionLot[];
  optionalAwardLotIds: string[];
  onToggleOptionalAwardLot: (lotId: string) => void;
  onAssignTeamAward: (awardType: Extract<SeasonAwardType, "champions" | "runner_up">, seasonTeamId: string) => void;
  onAssignOptionalAward: () => void;
  onRemoveAward: (awardId: string) => void;
  awardReadinessBlockers: string[];
  completionBlockers: string[];
}

export function SeasonAwardsSection({
  selected,
  teamHonoursComplete,
  awardsQuery,
  seasonAwards,
  awardsEditable,
  registeredTeams,
  saving,
  optionalAwardType,
  onOptionalAwardTypeChange,
  soldLots,
  optionalAwardLotIds,
  onToggleOptionalAwardLot,
  onAssignTeamAward,
  onAssignOptionalAward,
  onRemoveAward,
  awardReadinessBlockers,
  completionBlockers,
}: SeasonAwardsSectionProps) {
  return (
            {/* ───── Awards ───── */}
            <GlassCard className="relative overflow-hidden p-5 sm:p-6">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gold/15 blur-3xl"
              />
              <div className="relative">
                <SeasonDetailsSectionHeader
                  icon={Medal}
                  title="Achievements & awards"
                  hint="Champion and Runner-up are required to complete the season. Individual awards are optional."
                  aside={
                    <Badge tone={teamHonoursComplete ? "gold" : "danger"}>
                      {teamHonoursComplete
                        ? "Team honours complete"
                        : "Team honours pending"}
                    </Badge>
                  }
                />

                {awardsQuery.loading ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Skeleton className="h-24" />
                    <Skeleton className="h-24" />
                  </div>
                ) : null}
                {awardsQuery.error ? (
                  <ErrorState
                    message={awardsQuery.error}
                    onRetry={awardsQuery.reload}
                  />
                ) : null}

                {!awardsQuery.loading &&
                !awardsQuery.error &&
                awardsQuery.data ? (
                  <div className="space-y-5">
                    <div className="grid gap-3 sm:grid-cols-2">
                      {(["champions", "runner_up"] as const).map((type) => {
                        const award = seasonAwards.find(
                          (item) => item.awardType === type,
                        );
                        const chosen =
                          award?.recipients?.[0]?.seasonTeamRef ?? "";
                        return (
                          <div key={type} className={SEASON_PANEL_CLASS + " p-4"}>
                            <p className="flex items-center gap-2 text-sm font-semibold text-fg">
                              {type === "champions" ? (
                                <Trophy className="h-4 w-4 text-gold" />
                              ) : (
                                <Medal className="h-4 w-4 text-info" />
                              )}
                              {type === "champions"
                                ? "Season champions"
                                : "Runner-up"}
                            </p>
                            {award ? (
                              <div className="mt-3 flex items-center gap-3">
                                <img
                                  src={
                                    award.recipients[0]?.teamLogoSnapshot
                                      ?.url ??
                                    "https://placehold.co/96x96?text=CSL"
                                  }
                                  alt=""
                                  className="h-12 w-12 rounded-xl border border-line object-cover"
                                />
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-fg">
                                    {award.recipients[0]?.displayNameSnapshot ??
                                      "Team not available"}
                                  </p>
                                  <p className="text-xs text-muted">
                                    {award.title}
                                  </p>
                                </div>
                              </div>
                            ) : (
                              <p className="mt-3 text-sm text-muted">
                                Not assigned yet
                              </p>
                            )}
                            {awardsEditable ? (
                              <select
                                aria-label={
                                  type === "champions"
                                    ? "Select champion"
                                    : "Select runner-up"
                                }
                                className={SEASON_NATIVE_FIELD_CLASS + " mt-3"}
                                value={chosen}
                                disabled={saving}
                                onChange={(event) =>
                                  void onAssignTeamAward(type, event.target.value)
                                }
                              >
                                <option value="">
                                  Select participating team
                                </option>
                                {registeredTeams
                                  .filter((team) =>
                                    ["registered", "active"].includes(
                                      team.status,
                                    ),
                                  )
                                  .map((team) => (
                                    <option key={team._id} value={team._id}>
                                      {team.displayName}
                                    </option>
                                  ))}
                              </select>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>

                    {awardsEditable ? (
                      <div className={SEASON_PANEL_CLASS + " p-4"}>
                        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
                          <label className="text-sm font-medium text-fg">
                            Individual award
                            <select
                              className={SEASON_NATIVE_FIELD_CLASS + " mt-1"}
                              value={optionalAwardType}
                              onChange={(event) =>
                                onOptionalAwardTypeChange(
                                  event.target.value as OptionalAwardType,
                                )
                              }
                            >
                              {SEASON_OPTIONAL_AWARDS.map((item) => (
                                <option key={item.value} value={item.value}>
                                  {item.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <div>
                            <p className="text-sm font-medium text-fg">
                              Winner(s){" "}
                              <span className="font-normal text-muted">
                                · select several for a tie
                              </span>
                            </p>
                            <div className="mt-1 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-line bg-surface/40 p-2">
                              {soldLots.map((lot) => (
                                <SeasonSelectionChip
                                  key={lot._id}
                                  selected={optionalAwardLotIds.includes(
                                    lot._id,
                                  )}
                                  onClick={() =>
                                    onToggleOptionalAwardLot(lot._id)
                                  }
                                >
                                  {(lot.playerRef as { name: string }).name} ·{" "}
                                  {
                                    (
                                      lot.seasonTeamRef as {
                                        displayName: string;
                                      }
                                    ).displayName
                                  }
                                </Chip>
                              ))}
                              {!soldLots.length ? (
                                <span className="text-xs text-muted">
                                  No sold players are available yet.
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-muted">
                            Only players sold to a team in this season are
                            eligible.
                          </p>
                          <Button
                            size="sm"
                            disabled={saving || !optionalAwardLotIds.length}
                            onClick={() => void onAssignOptionalAward()}
                          >
                            {seasonAwards.some(
                              (award) => award.awardType === optionalAwardType,
                            )
                              ? "Replace winner(s)"
                              : "Save award"}
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <h4 className="font-semibold text-fg">
                          Recorded honours
                        </h4>
                        <span className="text-xs text-muted">
                          {seasonAwards.length} award(s)
                        </span>
                      </div>
                      {seasonAwards.length ? (
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                          {seasonAwards.map((award) => (
                            <div key={award._id} className={SEASON_PANEL_CLASS + " p-3"}>
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2">
                                  <Award className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                                  <div>
                                    <p className="font-semibold text-fg">
                                      {award.title}
                                    </p>
                                    <p className="text-xs text-muted">
                                      {award.awardType.replaceAll("_", " ")}
                                    </p>
                                  </div>
                                </div>
                                {selected.status === "active" &&
                                !["champions", "runner_up"].includes(
                                  award.awardType,
                                ) ? (
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={saving}
                                    onClick={() => void onRemoveAward(award._id)}
                                  >
                                    Remove
                                  </Button>
                                ) : null}
                              </div>
                              <div className="mt-3 flex flex-wrap gap-2">
                                {award.recipients.map((recipient) => (
                                  <div
                                    key={recipient._id}
                                    className="flex min-w-0 items-center gap-2 rounded-xl border border-line bg-surface/50 px-2 py-1.5"
                                  >
                                    <img
                                      src={
                                        recipient.profileImageSnapshot?.url ??
                                        recipient.teamLogoSnapshot?.url ??
                                        "https://placehold.co/64x64?text=CSL"
                                      }
                                      alt=""
                                      className="h-8 w-8 rounded-full object-cover"
                                    />
                                    <div className="min-w-0">
                                      <p className="max-w-40 truncate text-sm font-medium text-fg">
                                        {recipient.displayNameSnapshot}
                                      </p>
                                      <p className="max-w-40 truncate text-xs text-muted">
                                        {recipient.teamNameSnapshot}
                                      </p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <SeasonDetailsNote>
                          No achievements recorded yet. Assign the Champion and
                          Runner-up to prepare this season for completion.
                        </Note>
                      )}
                    </div>
                  </div>
                ) : null}

                {awardReadinessBlockers.length > 0 &&
                selected.status === "active" ? (
                  <div role="status" className="mt-4">
                    <SeasonDetailsNote tone="warning">
                      <p className="text-sm font-semibold">
                        Awards unlock once the competition is finalized
                      </p>
                      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-muted">
                        {awardReadinessBlockers.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    </Note>
                  </div>
                ) : null}
                {completionBlockers.length > 0 ? (
                  <div role="alert" className="mt-4">
                    <SeasonDetailsNote tone="danger">
                      <p className="text-sm font-semibold">
                        This season can't be completed yet
                      </p>
                      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-muted">
                        {completionBlockers.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    </Note>
                  </div>
                ) : null}
                <p className="mt-4 text-xs text-faint">
                  Awards are saved against this season. Completed and archived
                  seasons stay available as read-only history.
                </p>
              </div>
            </GlassCard>
  );
}
