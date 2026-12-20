import { normalizeSeasonTieBreakers } from "@/utils/fairPlayScoring";
import { useState, type Dispatch, type SetStateAction, type FormEvent } from "react";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import { useConfirm } from "@/contexts/ConfirmContext";
import { Modal } from "@/components/ui/Modal";
import { SeasonConfigurationForm, type SeasonFormState } from "@/components/forms/SeasonConfigurationForm";
import { SeasonHeroSection, type SeasonLifecycleAction } from "@/components/seasons/SeasonHeroSection";
import type { Season, SeasonPatch, SeasonWrite } from "@/types/season.types";
import {
  archiveSeason,
  completeSeason,
  completeSeasonAuction,
  deleteSeason,
  reopenSeasonAuction,
  transitionSeason,
  updateSeason,
} from "@/services/seasonService";
import { errorMessage } from "@/utils/errorHandler";

/**
 * Owns the lifecycle actions + edit modal and renders <SeasonHeroSection />.
 * The Configuration and Stats sections are now separate components rendered by the page.
 */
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
  canReturnToPreActivation: boolean;
  activationReadinessBlockers: string[];
  upcomingReadinessBlockers: string[];
  completionReadinessBlockers: string[];
  onCompletionBlockersChange: (blockers: string[]) => void;
  fixtureCount: number;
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

const toDateInput = (value: string | null | undefined) => (value ? value.slice(0, 10) : "");

const mapSeasonToForm = (season: Season): SeasonFormState => ({
  ...defaultSeasonForm(season.seasonNumber),
  name: season.name, year: season.year,
  startDate: toDateInput(season.startDate), endDate: toDateInput(season.endDate),
  groupStageEnabled: season.groupStageEnabled ?? true,
  knockoutQualifiersPerGroup: season.knockoutQualifiersPerGroup ?? 1,
  knockoutStages: season.knockoutStages ?? ["round_of_16", "quarter_final", "semi_final", "final"],
  thirdPlaceMatchEnabled: season.thirdPlaceMatchEnabled ?? true,
  homeAndAwayFixtures: season.homeAndAwayFixtures ?? false,
  fixtureFormats: {
    groupStage:
      season.fixtureFormats?.groupStage ??
      (season.homeAndAwayFixtures ? "two_leg" : "single_leg"),

    knockoutStages: {
      ...(season.fixtureFormats?.knockoutStages ?? {}),
    },

    thirdPlace: season.fixtureFormats?.thirdPlace ?? "single_leg",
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
  hasAuctionHistory, hasFixtures, dependenciesExist, canReturnToPreActivation, activationReadinessBlockers,
  upcomingReadinessBlockers, completionReadinessBlockers,
  onCompletionBlockersChange, fixtureCount, onRefresh,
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

  const runLifecycle = async (action: SeasonLifecycleAction) => {
    const labels: Record<SeasonLifecycleAction, string> = {
      upcoming: selected.status === "active" ? "Return to Upcoming" : "Move to Upcoming",
      draft: "Return to Draft",
      active: "Activate Season",
      complete: "Complete Season",
      archive: "Archive Season",
    };
    const messages: Record<SeasonLifecycleAction, string> = {
      upcoming: selected.status === "active"
        ? "Return this Active season to Upcoming? This permanently clears all auction lots, including sold, unsold and withdrawn lots, and resets the auction. Fixtures and their event history, awards, and completed or eliminated team records must already be cleared. The group-stage completion flag is reset automatically when no fixture history remains. The server will also validate that the season is ready for Upcoming."
        : "The backend will validate the registered teams, groups and season rules before moving this Draft season to Upcoming.",
      draft: selected.status === "active"
        ? "Return this Active season to Draft? This permanently clears all auction lots, including sold, unsold and withdrawn lots, and resets the auction. Fixtures and their event history, awards, and completed or eliminated team records must already be cleared. The group-stage completion flag is reset automatically when no fixture history remains. Existing team registrations and unused groups will be kept for cleanup."
        : "Return this Upcoming season to Draft? This is only allowed before auction or fixture activity.",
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
      if (action === "complete") {
        const fieldErrors = (error as { fieldErrors?: Record<string, string> }).fieldErrors;
        const blockers = Object.values(fieldErrors ?? {}).filter((value): value is string => typeof value === "string");
        onCompletionBlockersChange(blockers.length ? blockers : [errorMessage(error)]);
      }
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

  const openEditModal = () => {
    setEditForm(mapSeasonToForm(selected));
    setEditOpen(true);
  };

  return (
    <>
      <SeasonHeroSection
        selected={selected}
        editable={editable}
        saving={saving}
        hasAuctionHistory={hasAuctionHistory}
        hasFixtures={hasFixtures}
        dependenciesExist={dependenciesExist}
        canReturnToPreActivation={canReturnToPreActivation}
        activationReadinessBlockers={activationReadinessBlockers}
        upcomingReadinessBlockers={upcomingReadinessBlockers}
        completionReadinessBlockers={completionReadinessBlockers}
        onEdit={openEditModal}
        onLifecycle={(action) => void runLifecycle(action)}
        onCompleteAuction={() => void completeAuction()}
        onReopenAuction={() => void reopenAuction()}
        onDelete={() => void removeSelectedSeason()}
      />

      <Modal
        open={editOpen}
        title="Edit season configuration"
        description={"Update " + selected.name + ". Locked settings are explained in their respective sections."}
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
          onChange={(key, value) => setEditForm((current) => ({ ...current, [key]: value }))}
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