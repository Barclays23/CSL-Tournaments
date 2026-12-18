import { normalizeSeasonTieBreakers } from "@/utils/fairPlayScoring";
import { useState, type Dispatch, type SetStateAction, type FormEvent } from "react";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import { useConfirm } from "@/contexts/ConfirmContext";
import { CalendarDays, Layers3, Settings2, ShieldCheck, Trophy, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { Modal } from "@/components/ui/Modal";
import { SeasonConfigurationForm, type SeasonFormState } from "@/components/forms/SeasonConfigurationForm";
import type { Season, SeasonPatch, SeasonWrite } from "@/types/season.types";
import type { SeasonMatch, SeasonMatchStage } from "@/types/seasonMatch.types";
import { archiveSeason, completeSeason, completeSeasonAuction, deleteSeason, reopenSeasonAuction, transitionSeason, updateSeason } from "@/services/seasonService";
import { errorMessage } from "@/utils/errorHandler";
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
  setSaving: Dispatch<SetStateAction<boolean>>;
  identityLocked: boolean;
  auctionRulesLocked: boolean;
  matchRulesLocked: boolean;
  hasAuctionHistory: boolean;
  hasFixtures: boolean;
  dependenciesExist: boolean;
  activationReadinessBlockers: string[];
  upcomingReadinessBlockers: string[];
  completionReadinessBlockers: string[];
  onCompletionBlockersChange: (blockers: string[]) => void;
  fixtureCount: number;
  seasonFixtures: SeasonMatch[];
  registeredTeamCount: number;
  seasonGroupCount: number;
  auctionLotCount: number;
  onRefresh: () => void;
}

const defaultSeasonForm = (seasonNumber = 1): SeasonFormState => ({
  seasonNumber, name: "", year: new Date().getFullYear(), startDate: "", endDate: "",
  groupStageEnabled: true, knockoutQualifiersPerGroup: 1,
  knockoutStages: ["round_of_16", "quarter_final", "semi_final", "final"],
  thirdPlaceMatchEnabled: true, homeAndAwayFixtures: false,
  fixtureFormats: {
    groupStage: "single_leg",
    knockoutStages: { round_of_16: "single_leg", quarter_final: "single_leg", semi_final: "single_leg", final: "single_leg" },
    thirdPlace: "single_leg",
  },
  budgetPerTeam: 10000, playersCount: 54, seasonTeamCount: 6, teamSquadSize: 9,
  iconPlayerLimit: 1, goalkeeperLimit: 1, win: 3, draw: 1, loss: 0,
  defaultMatchDurationMinutes: 30, extraTimeAllowedByDefault: false,
  extraTimeDurationMinutes: 10, penaltyShootoutAllowedByDefault: true,
  standingsTieBreakers: ["points", "goalDifference", "goalsScored", "fairPlayScore", "teamNameAsc"],
});

const toDateInput = (value: string | null | undefined) => value ? value.slice(0, 10) : "";

const mapSeasonToForm = (season: Season): SeasonFormState => ({
  ...defaultSeasonForm(season.seasonNumber),
  name: season.name, year: season.year,
  startDate: toDateInput(season.startDate), endDate: toDateInput(season.endDate),
  groupStageEnabled: season.groupStageEnabled ?? true,
  knockoutQualifiersPerGroup: season.knockoutQualifiersPerGroup ?? 1,
  knockoutStages: season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"],
  thirdPlaceMatchEnabled: season.thirdPlaceMatchEnabled ?? true,
  homeAndAwayFixtures: season.homeAndAwayFixtures ?? false,
  fixtureFormats: season.fixtureFormats ?? {
    groupStage: season.homeAndAwayFixtures ? "two_leg" : "single_leg",
    knockoutStages: {}, thirdPlace: "single_leg",
  },
  budgetPerTeam: season.auctionSettings?.budgetPerTeam ?? 10000,
  playersCount: season.auctionSettings?.playersCount ?? 54,
  seasonTeamCount: season.auctionSettings?.seasonTeamCount ?? 6,
  teamSquadSize: season.auctionSettings?.teamSquadSize ?? 9,
  iconPlayerLimit: season.auctionSettings?.iconPlayerLimit ?? 1,
  goalkeeperLimit: season.auctionSettings?.goalkeeperLimit ?? 1,
  win: season.pointsRules?.win ?? 3, draw: season.pointsRules?.draw ?? 1,
  loss: season.pointsRules?.loss ?? 0,
  defaultMatchDurationMinutes: season.matchRules?.defaultMatchDurationMinutes ?? 30,
  extraTimeAllowedByDefault: season.matchRules?.extraTime.isAllowedByDefault ?? false,
  extraTimeDurationMinutes: season.matchRules?.extraTime.defaultDurationMinutes ?? 10,
  penaltyShootoutAllowedByDefault: season.matchRules?.penaltyShootout.isAllowedByDefault ?? true,
  standingsTieBreakers: normalizeSeasonTieBreakers(season.standingsTieBreakers, season.groupStageEnabled !== false),
});

const toSeasonWritePayload = (form: SeasonFormState): SeasonWrite => ({
  seasonNumber: form.seasonNumber, name: form.name.trim(), year: form.year,
  startDate: form.startDate || null, endDate: form.endDate || null, timeZone: "Asia/Kolkata",
  groupStageEnabled: form.groupStageEnabled, knockoutQualifiersPerGroup: form.knockoutQualifiersPerGroup,
  knockoutStages: form.knockoutStages, thirdPlaceMatchEnabled: form.thirdPlaceMatchEnabled,
  homeAndAwayFixtures: form.fixtureFormats.groupStage === "two_leg", fixtureFormats: form.fixtureFormats,
  auctionSettings: {
    currency: "INR", budgetPerTeam: form.budgetPerTeam, playersCount: form.playersCount,
    seasonTeamCount: form.seasonTeamCount, teamSquadSize: form.teamSquadSize,
    iconPlayerLimit: form.iconPlayerLimit, goalkeeperLimit: form.goalkeeperLimit,
  },
  pointsRules: { win: form.win, draw: form.draw, loss: form.loss },
  standingsTieBreakers: form.standingsTieBreakers,
  matchRules: {
    defaultMatchDurationMinutes: form.defaultMatchDurationMinutes,
    extraTime: { isAllowedByDefault: form.extraTimeAllowedByDefault, defaultDurationMinutes: form.extraTimeDurationMinutes },
    penaltyShootout: { isAllowedByDefault: form.penaltyShootoutAllowedByDefault },
    shootoutCountsForMatchScore: false, shootoutCountsForPlayerGoals: false,
  },
});

export function SeasonOverviewSection({
  selected, editable, saving, setSaving, identityLocked, auctionRulesLocked, matchRulesLocked,
  hasAuctionHistory, hasFixtures, dependenciesExist, activationReadinessBlockers,
  upcomingReadinessBlockers, completionReadinessBlockers,
  onCompletionBlockersChange, fixtureCount, registeredTeamCount, seasonGroupCount,
  auctionLotCount, seasonFixtures, onRefresh,
}: SeasonOverviewSectionProps) {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<SeasonFormState>(() => defaultSeasonForm(selected.seasonNumber));

  const handleEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editForm.knockoutStages.includes("final") ||
      (editForm.thirdPlaceMatchEnabled && !editForm.knockoutStages.includes("semi_final"))) {
      toast.error("Final is required and third-place match requires Semi-Final."); return;
    }
    if (editForm.endDate && editForm.startDate && editForm.endDate < editForm.startDate) {
      toast.error("End date must be on or after start date"); return;
    }
    if (editForm.iconPlayerLimit > editForm.teamSquadSize || editForm.goalkeeperLimit > editForm.teamSquadSize) {
      toast.error("Player limits cannot exceed the team squad size"); return;
    }
    if (!matchRulesLocked && (!Number.isSafeInteger(editForm.defaultMatchDurationMinutes) ||
      editForm.defaultMatchDurationMinutes < 10 || editForm.defaultMatchDurationMinutes > 120 ||
      editForm.defaultMatchDurationMinutes % 2 !== 0)) {
      toast.error("Regular Match duration must be an even whole number from 10 to 120 minutes."); return;
    }
    if (!matchRulesLocked && (!Number.isSafeInteger(editForm.extraTimeDurationMinutes) ||
      editForm.extraTimeDurationMinutes <= 0 || editForm.extraTimeDurationMinutes % 2 !== 0)) {
      toast.error("Default Extra Time duration must be a positive even whole number of minutes."); return;
    }

    setSaving(true);
    const formPayload = toSeasonWritePayload(editForm);
    const patch: SeasonPatch = {
      ...(editForm.name.trim() !== selected.name ? { name: editForm.name.trim() } : {}),
      startDate: editForm.startDate || null, endDate: editForm.endDate || null,
      ...(identityLocked ? {} : {
        ...(editForm.seasonNumber !== selected.seasonNumber ? { seasonNumber: editForm.seasonNumber } : {}),
        ...(editForm.year !== selected.year ? { year: editForm.year } : {}),
      }),
      ...(!matchRulesLocked ? {
        groupStageEnabled: editForm.groupStageEnabled,
        knockoutQualifiersPerGroup: editForm.knockoutQualifiersPerGroup,
        knockoutStages: editForm.knockoutStages,
        thirdPlaceMatchEnabled: editForm.thirdPlaceMatchEnabled,
        homeAndAwayFixtures: editForm.fixtureFormats.groupStage === "two_leg",
        fixtureFormats: editForm.fixtureFormats,
      } : {}),
      ...(!auctionRulesLocked ? { auctionSettings: formPayload.auctionSettings } : {}),
      ...(!matchRulesLocked ? {
        pointsRules: { win: editForm.win, draw: editForm.draw, loss: editForm.loss },
        standingsTieBreakers: editForm.standingsTieBreakers,
        matchRules: formPayload.matchRules,
      } : {}),
    };
    try {
      await updateSeason(selected._id, patch);
      toast.success("Season configuration saved");
      setEditOpen(false);
      onRefresh();
    } catch (error) { toast.error(errorMessage(error)); }
    finally { setSaving(false); }
  };

  const stageLabels: Record<SeasonMatchStage, string> = {
    group: "Group Stage", round_of_16: "Round of 16", quarter_final: "Quarter-Final",
    semi_final: "Semi-Final", third_place: "Third-Place Playoff", final: "Final",
  };
  const stageLegFormat = (stage: SeasonMatchStage): "single_leg" | "two_leg" => {
    const saved = stage === "group" ? selected.fixtureFormats?.groupStage
      : stage === "third_place" ? selected.fixtureFormats?.thirdPlace
      : selected.fixtureFormats?.knockoutStages?.[stage as Exclude<SeasonMatchStage, "group" | "third_place">];
    if (saved) return saved;
    const hasSecondLeg = seasonFixtures.some(fixture => fixture.stage === stage && (fixture.legNumber === 2 || Boolean(fixture.tieRef)));
    if (hasSecondLeg) return "two_leg";
    return stage === "group" && selected.homeAndAwayFixtures ? "two_leg" : "single_leg";
  };
  const legFormatLabel = (stage: SeasonMatchStage) =>
    stageLegFormat(stage) === "two_leg" ? "Two-legged (1st Leg / 2nd Leg)" : "Single-leg (one fixture)";

  const runLifecycle = async (action: SeasonLifecycleAction) => {
    const labels: Record<SeasonLifecycleAction, string> = {
      upcoming: "Move to Upcoming", draft: "Return to Draft", active: "Activate Season",
      complete: "Complete Season", archive: "Archive Season",
    };
    const messages: Record<SeasonLifecycleAction, string> = {
      upcoming: "The backend will validate the registered teams, groups and season rules before moving this Draft season to Upcoming.",
      draft: "Return this Upcoming season to Draft? This is only allowed before auction or fixture activity.",
      active: "Activate this season? Team registration and ordinary group changes will be frozen.",
      complete: "Complete this season? The backend will verify all matches, knockout winners, auction closure, Champion and Runner-up. A Final fixture is not required.",
      archive: "Archive this completed season? It will remain available for historical viewing and become permanently read-only.",
    };
    const yes = await confirm({ title: labels[action], description: messages[action], confirmLabel: labels[action], danger: action === "complete" || action === "archive" });
    if (!yes) return;
    setSaving(true);
    try {
      if (action === "complete") await completeSeason(selected._id);
      else if (action === "archive") await archiveSeason(selected._id);
      else await transitionSeason(selected._id, action);
      toast.success(labels[action] + " successful");
      onCompletionBlockersChange([]);
      onRefresh();
    } catch (error) {
      toast.error(errorMessage(error));
      const fieldErrors = (error as { fieldErrors?: Record<string, string> }).fieldErrors;
      const blockers = Object.values(fieldErrors ?? {}).filter((value): value is string => typeof value === "string");
      if (blockers.length) onCompletionBlockersChange(blockers);
      else if (action === "complete") onCompletionBlockersChange([errorMessage(error)]);
    } finally { setSaving(false); }
  };

  const completeAuction = async () => {
    const yes = await confirm({
      title: "Complete season auction?",
      description: "The server will validate pending lots, team assignments, player rosters, squad size, budget, Icon Player and Goalkeeper limits. The auction will remain in progress if any validation fails.",
      confirmLabel: "Validate and complete auction",
    });
    if (!yes) return;
    setSaving(true);
    try {
      await completeSeasonAuction(selected._id);
      toast.success("Season auction completed");
      onCompletionBlockersChange([]);
      onRefresh();
    } catch (error) {
      toast.error(errorMessage(error));
      const fieldErrors = (error as { fieldErrors?: Record<string, string> }).fieldErrors;
      const blockers = Object.values(fieldErrors ?? {}).filter((value): value is string => typeof value === "string");
      onCompletionBlockersChange(blockers.length ? blockers : [errorMessage(error)]);
    } finally { setSaving(false); }
  };

  const reopenAuction = async () => {
    const yes = await confirm({
      title: "Resume season auction?",
      description: "The existing sold, unsold and withdrawn lot data will be preserved. Auction reopening is allowed only before fixtures have been created.",
      confirmLabel: "Resume auction",
    });
    if (!yes) return;
    setSaving(true);
    try {
      await reopenSeasonAuction(selected._id);
      toast.success("Season auction resumed");
      onRefresh();
    } catch (error) { toast.error(errorMessage(error)); }
    finally { setSaving(false); }
  };

  const removeSelectedSeason = async () => {
    const yes = await confirm({
      title: "Delete empty Draft season?",
      description: "Only a Draft season with no registered teams, groups, auction lots, fixtures or other linked records can be permanently deleted. No dependent or historical data will be removed.",
      confirmLabel: "Delete season", danger: true,
    });
    if (!yes) return;
    setSaving(true);
    try {
      await deleteSeason(selected._id);
      toast.success("Empty Draft season deleted");
      await navigate({ to: "/admin/seasons" });
    } catch (error) { toast.error(errorMessage(error)); }
    finally { setSaving(false); }
  };

  const handleEditConfigurationClick = () => {
    setEditForm(mapSeasonToForm(selected));
    setEditOpen(true);
  };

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
                  onClick={handleEditConfigurationClick}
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
{selected.groupStageEnabled !== false ? (
                      <SeasonConfigurationRow label="Group Stage legs" value={legFormatLabel("group")} />
                    ) : null}
                    {(selected.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"]).map(stage => (
                      <SeasonConfigurationRow key={stage} label={stageLabels[stage] + " legs"} value={legFormatLabel(stage)} />
                    ))}
                    {selected.thirdPlaceMatchEnabled ? (
                      <SeasonConfigurationRow label="Third-Place legs" value={legFormatLabel("third_place")} />
                    ) : null}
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
      <Modal
        open={editOpen && Boolean(selected)}
        title="Edit season configuration"
        description={
          "Update " +
          selected.name +
          ". Locked settings are explained in their respective sections."
        }
        onClose={() => setEditOpen(false)}
      >
        <SeasonConfigurationForm
          value={editForm}
          mode="edit"
          disabled={!editable || saving}
          identityLocked={identityLocked}
          auctionLocked={auctionRulesLocked}
          matchRulesLocked={matchRulesLocked}
          matchRulesLockReason={
            hasFixtures
              ? `Match and standings defaults are locked because this season already has ${fixtureCount} fixture(s). Existing match records will not be recalculated under changed rules.`
              : "Match and standings defaults are unavailable for editing in this Season lifecycle state."
          }
          onChange={(key, value) =>
            setEditForm((current) => ({ ...current, [key]: value }))
          }
          onSubmit={handleEdit}
          submitLabel="Save configuration"
          submitDisabled={
            !editForm.standingsTieBreakers.length ||
            editForm.iconPlayerLimit > editForm.teamSquadSize ||
            editForm.goalkeeperLimit > editForm.teamSquadSize ||
            (!matchRulesLocked &&
              (!Number.isSafeInteger(editForm.defaultMatchDurationMinutes) ||
                editForm.defaultMatchDurationMinutes < 10 ||
                editForm.defaultMatchDurationMinutes > 120 ||
                editForm.defaultMatchDurationMinutes % 2 !== 0 ||
                !Number.isSafeInteger(editForm.extraTimeDurationMinutes) ||
                editForm.extraTimeDurationMinutes <= 0 ||
                editForm.extraTimeDurationMinutes % 2 !== 0))
          }
        />
      </Modal>
    </>
  );
}
