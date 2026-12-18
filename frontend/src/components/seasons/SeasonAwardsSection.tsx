import { useState, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/contexts/ConfirmContext";
import { Award, Medal, ShieldCheck, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { GlassCard } from "@/components/ui/GlassCard";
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
import { createSeasonAward, deleteSeasonAward, updateSeasonAward } from "@/services/seasonAwardService";
import { errorMessage } from "@/utils/errorHandler";
import type { AuctionLot, Season, SeasonTeam } from "@/types/season.types";
import type { SeasonAward, SeasonAwardType } from "@/types/seasonAward.types";
import type { SeasonDisciplineRankings } from "@/types/seasonStatistics.types";

interface AwardsQueryState {
  loading: boolean;
  error: string | null;
  data: boolean;
  reload: () => void;
}

interface SeasonAwardsSectionProps {
  selected: Season;
  saving: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  awardsQuery: AwardsQueryState;
  seasonAwards: SeasonAward[];
  disciplineRankings: SeasonDisciplineRankings | null;
  disciplineRankingsLoading: boolean;
  awardsEditable: boolean;
  registeredTeams: SeasonTeam[];
  seasonLots: AuctionLot[];
  awardReadinessBlockers: string[];
  completionBlockers: string[];
  onClearCompletionBlockers: () => void;
}

export function SeasonAwardsSection({
  selected,
  saving,
  setSaving,
  awardsQuery,
  seasonAwards,
  disciplineRankings,
  disciplineRankingsLoading,
  awardsEditable,
  registeredTeams,
  seasonLots,
  awardReadinessBlockers,
  completionBlockers,
  onClearCompletionBlockers,
}: SeasonAwardsSectionProps) {
  const confirm = useConfirm();
  const [optionalAwardType, setOptionalAwardType] = useState<OptionalAwardType>("golden_boot");
  const [optionalAwardLotIds, setOptionalAwardLotIds] = useState<string[]>([]);
  const soldLots = seasonLots.filter(
    (lot) =>
      lot.auctionStatus === "sold" &&
      typeof lot.playerRef === "object" &&
      typeof lot.seasonTeamRef === "object",
  );
  const teamHonoursComplete =
    seasonAwards.some((award) => award.awardType === "champions") &&
    seasonAwards.some((award) => award.awardType === "runner_up");
  const bestDisciplineAward = seasonAwards.find(
    (award) => award.awardType === "best_discipline_team",
  );
  const lowestDisciplineScore = disciplineRankings?.summary.lowestDisciplineScore ?? null;
  const currentDisciplineLeaders = lowestDisciplineScore === null
    ? []
    : disciplineRankings?.groups.flatMap((group) => group.rows)
        .filter((row) => row.seasonDisciplineScore === lowestDisciplineScore) ?? [];

  const toggleOptionalAwardLot = (lotId: string) =>
    setOptionalAwardLotIds((current) =>
      current.includes(lotId)
        ? current.filter((id) => id !== lotId)
        : [...current, lotId],
    );

  const assignOptionalAward = async () => {
    if (!optionalAwardLotIds.length) return;
    const selectedLots = seasonLots.filter((lot) => optionalAwardLotIds.includes(lot._id));
    if (
      !selectedLots.length ||
      selectedLots.some(
        (lot) =>
          typeof lot.playerRef !== "object" ||
          !lot.seasonTeamRef ||
          typeof lot.seasonTeamRef !== "object",
      )
    ) {
      toast.error("Select sold player lots");
      return;
    }
    const existing = seasonAwards.find((award) => award.awardType === optionalAwardType);
    const recipients = selectedLots.map((lot) => ({
      seasonTeamId: (lot.seasonTeamRef as { _id: string })._id,
      playerId: (lot.playerRef as { _id: string })._id,
    }));
    setSaving(true);
    try {
      if (existing) {
        await updateSeasonAward(selected._id, existing._id, { recipients });
      } else {
        await createSeasonAward(selected._id, { awardType: optionalAwardType, recipients });
      }
      toast.success("Optional award saved");
      setOptionalAwardLotIds([]);
      awardsQuery.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const assignTeamAward = async (
    awardType: Extract<SeasonAwardType, "champions" | "runner_up">,
    seasonTeamId: string,
  ) => {
    if (!seasonTeamId) return;
    setSaving(true);
    try {
      const existing = seasonAwards.find((award) => award.awardType === awardType);
      const body = { awardType, recipients: [{ seasonTeamId }] };
      if (existing) {
        await updateSeasonAward(selected._id, existing._id, { recipients: body.recipients });
      } else {
        await createSeasonAward(selected._id, body);
      }
      toast.success(awardType === "champions" ? "Champion saved" : "Runner-up saved");
      onClearCompletionBlockers();
      awardsQuery.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const assignBestDisciplineAward = async () => {
    if (!currentDisciplineLeaders.length) return;
    const recipients = currentDisciplineLeaders.map((row) => ({
      seasonTeamId: row.team._id,
    }));
    const body = {
      awardType: "best_discipline_team" as const,
      title: "Best Discipline Team",
      description: "Awarded to the team with the lowest Season Discipline Score across the entire tournament season.",
      recipients,
    };
    setSaving(true);
    try {
      if (bestDisciplineAward) {
        await updateSeasonAward(selected._id, bestDisciplineAward._id, body);
      } else {
        await createSeasonAward(selected._id, body);
      }
      toast.success("Best Discipline Team award saved");
      awardsQuery.reload();
    } catch (error) {
      toast.error(errorMessage(error));
      awardsQuery.reload();
    } finally {
      setSaving(false);
    }
  };

  const removeAward = async (awardId: string) => {
    const yes = await confirm({
      title: "Remove optional award?",
      description: "This removes the optional award record for this active season.",
      confirmLabel: "Remove award",
      danger: true,
    });
    if (!yes) return;
    setSaving(true);
    try {
      await deleteSeasonAward(selected._id, awardId);
      awardsQuery.reload();
      toast.success("Award removed");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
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

                <section className={SEASON_PANEL_CLASS + " mb-5 p-4 sm:p-5"}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-5 w-5 text-accent" />
                        <h4 className="font-display text-lg text-fg">Best Discipline Team</h4>
                      </div>
                      <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
                        Awarded to every team tied for the lowest Season Discipline Score across the entire tournament season, including knockout matches.
                      </p>
                    </div>
                    {bestDisciplineAward?.isOutdated ? (
                      <Badge tone="danger">Winner outdated</Badge>
                    ) : bestDisciplineAward ? (
                      <Badge tone="gold">Award recorded</Badge>
                    ) : (
                      <Badge tone="neutral">Optional award</Badge>
                    )}
                  </div>
                  {disciplineRankingsLoading ? (
                    <Skeleton className="mt-4 h-20" />
                  ) : currentDisciplineLeaders.length ? (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {currentDisciplineLeaders.map((leader) => (
                        <div key={leader.team._id} className="flex min-w-0 items-center gap-2 rounded-xl border border-line bg-surface/60 px-3 py-2">
                          <Trophy className="h-4 w-4 shrink-0 text-gold" />
                          <span className="max-w-48 truncate text-sm font-semibold text-fg">{leader.team.displayName}</span>
                          <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold tabular text-accent">
                            {leader.seasonDisciplineScore} FP
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-sm text-muted">No eligible participating teams are available for this discipline award yet.</p>
                  )}
                  {bestDisciplineAward?.isOutdated ? (
                    <SeasonDetailsNote tone="warning">
                      Card events have changed since this award was saved. Confirm the current overall leader or joint leaders to update the recorded award.
                    </SeasonDetailsNote>
                  ) : null}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted">
                      {currentDisciplineLeaders.length > 1
                        ? "All teams tied at the lowest score are joint winners."
                        : currentDisciplineLeaders.length === 1
                          ? "The lowest score is compared across every group."
                          : "The award will be available when participating teams are present."}
                    </p>
                    <Button
                      size="sm"
                      disabled={saving || !awardsEditable || disciplineRankingsLoading || !currentDisciplineLeaders.length}
                      onClick={() => void assignBestDisciplineAward()}
                    >
                      {bestDisciplineAward ? "Confirm / update winner(s)" : "Confirm winner(s)"}
                    </Button>
                  </div>
                </section>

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
                                  void assignTeamAward(type, event.target.value)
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
                                setOptionalAwardType(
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
                                    toggleOptionalAwardLot(lot._id)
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
                                </SeasonSelectionChip>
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
                            onClick={() => void assignOptionalAward()}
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
                                    onClick={() => void removeAward(award._id)}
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
                        </SeasonDetailsNote>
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
                    </SeasonDetailsNote>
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
                    </SeasonDetailsNote>
                  </div>
                ) : null}
                <p className="mt-4 text-xs text-faint">
                  Awards are saved against this season. Completed and archived
                  seasons stay available as read-only history.
                </p>
              </div>
            </GlassCard>
    </>
  );
}
