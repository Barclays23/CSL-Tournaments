import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Link, useNavigate } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { useConfirm } from "@/contexts/ConfirmContext";
import { PageContainer } from "@/components/layout/PageContainer";
import { AdminPageBanner } from "@/components/admin/AdminPageBanner";
import { GlassCard } from "@/components/ui/GlassCard";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/ErrorState";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getTeams } from "@/services/teamService";
import { getManagers } from "@/services/managerService";
import {
  getSeasonAwards,
  createSeasonAward,
  updateSeasonAward,
  deleteSeasonAward,
} from "@/services/seasonAwardService";
import {
  archiveSeason,
  completeSeasonAuction,
  reopenSeasonAuction,
  completeSeason,
  deleteSeason,
  getAllAuctionLots,
  getSeasonById,
  getSeasonTeams,
  registerSeasonTeams,
  removeSeasonTeam,
  transitionSeason,
  updateSeason,
  updateSeasonTeam,
  withdrawSeasonTeam,
  recallSeasonTeam,
} from "@/services/seasonService";
import {
  createSeasonGroup,
  deleteSeasonGroup,
  getSeasonGroups,
  getSeasonMatches,
  updateSeasonGroup,
} from "@/services/seasonMatchService";
import { errorMessage } from "@/utils/errorHandler";
import type {
  Season,
  SeasonPatch,
  SeasonWrite,
  SeasonTeam,
} from "@/types/season.types";
import type { SeasonGroup } from "@/types/seasonMatch.types";
import type { SeasonFormState } from "@/components/forms/SeasonConfigurationForm";
import type { OptionalAwardType } from "@/components/seasons/SeasonDetailsPrimitives";
import { SeasonDetailsIconTile } from "@/components/seasons/SeasonDetailsPrimitives";
import { SeasonOverviewSection } from "@/components/seasons/SeasonOverviewSection";
import { SeasonTeamsSection } from "@/components/seasons/SeasonTeamsSection";
import { SeasonGroupManagementSection } from "@/components/seasons/SeasonGroupManagementSection";
import { SeasonAwardsSection } from "@/components/seasons/SeasonAwardsSection";
import { SeasonDetailsModals } from "@/components/seasons/SeasonDetailsModals";

/* Season form mapping helpers stay with page state and submission logic. */

const defaultForm = (seasonNumber = 1): SeasonFormState => ({
  seasonNumber,
  name: "",
  year: new Date().getFullYear(),
  startDate: "",
  endDate: "",
  groupStageEnabled: true,
  knockoutQualifiersPerGroup: 1,
  knockoutStages: ["round_of_16", "quarter_final", "semi_final", "final"],
  thirdPlaceMatchEnabled: true,
  homeAndAwayFixtures: false,
  fixtureFormats: {
    groupStage: "single_leg",
    knockoutStages: {
      round_of_16: "single_leg",
      quarter_final: "single_leg",
      semi_final: "single_leg",
      final: "single_leg",
    },
    thirdPlace: "single_leg",
  },
  budgetPerTeam: 10000,
  playersCount: 54,
  seasonTeamCount: 6,
  teamSquadSize: 9,
  iconPlayerLimit: 1,
  goalkeeperLimit: 1,
  win: 3,
  draw: 1,
  loss: 0,
  defaultMatchDurationMinutes: 30,
  extraTimeAllowedByDefault: false,
  extraTimeDurationMinutes: 10,
  penaltyShootoutAllowedByDefault: true,
  standingsTieBreakers: [
    "points",
    "goalDifference",
    "goalsScored",
    "teamNameAsc",
  ],
});
const toDateInput = (value: string | null | undefined) =>
  value ? value.slice(0, 10) : "";
const fromSeason = (season: Season): SeasonFormState => ({
  ...defaultForm(season.seasonNumber),
  name: season.name,
  year: season.year,
  startDate: toDateInput(season.startDate),
  endDate: toDateInput(season.endDate),
  groupStageEnabled: season.groupStageEnabled ?? true,
  knockoutQualifiersPerGroup: season.knockoutQualifiersPerGroup ?? 1,
  knockoutStages: season.knockoutStages ?? [
    "round_of_16",
    "quarter_final",
    "semi_final",
    "final",
  ],
  thirdPlaceMatchEnabled: season.thirdPlaceMatchEnabled ?? true,
  homeAndAwayFixtures: season.homeAndAwayFixtures ?? false,
  fixtureFormats: season.fixtureFormats ?? {
    groupStage: season.homeAndAwayFixtures ? "two_leg" : "single_leg",
    knockoutStages: {},
    thirdPlace: "single_leg",
  },
  budgetPerTeam: season.auctionSettings?.budgetPerTeam ?? 10000,
  playersCount: season.auctionSettings?.playersCount ?? 54,
  seasonTeamCount: season.auctionSettings?.seasonTeamCount ?? 6,
  teamSquadSize: season.auctionSettings?.teamSquadSize ?? 9,
  iconPlayerLimit: season.auctionSettings?.iconPlayerLimit ?? 1,
  goalkeeperLimit: season.auctionSettings?.goalkeeperLimit ?? 1,
  win: season.pointsRules?.win ?? 3,
  draw: season.pointsRules?.draw ?? 1,
  loss: season.pointsRules?.loss ?? 0,
  defaultMatchDurationMinutes:
    season.matchRules?.defaultMatchDurationMinutes ?? 30,
  extraTimeAllowedByDefault:
    season.matchRules?.extraTime.isAllowedByDefault ?? false,
  extraTimeDurationMinutes:
    season.matchRules?.extraTime.defaultDurationMinutes ?? 10,
  penaltyShootoutAllowedByDefault:
    season.matchRules?.penaltyShootout.isAllowedByDefault ?? true,
  standingsTieBreakers: season.standingsTieBreakers
    ? [...season.standingsTieBreakers]
    : ["points", "goalDifference", "goalsScored", "teamNameAsc"],
});
/* ───────────────────────── page ───────────────────────── */

export function SeasonDetailsPage({ seasonId }: { seasonId: string }) {
  return <SeasonDetailsBody seasonId={seasonId} />;
}

function SeasonDetailsBody({ seasonId }: { seasonId: string }) {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const selectedSeasonQuery = useServiceQuery(
    () => getSeasonById(seasonId),
    [seasonId],
  );
  const permanentTeams = useServiceQuery(() => getTeams(), []);
  const managersQuery = useServiceQuery(
    () => getManagers({ page: 1, limit: 100 }),
    [],
  );
  const selectedSeasonId = seasonId;
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<SeasonFormState>(() =>
    defaultForm(),
  );
  const [registrationIds, setRegistrationIds] = useState<string[]>([]);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupOrder, setNewGroupOrder] = useState(1);
  const [groupDrafts, setGroupDrafts] = useState<
    Record<string, { groupName: string; displayOrder: number }>
  >({});
  const [saving, setSaving] = useState(false);
  const [optionalAwardType, setOptionalAwardType] =
    useState<OptionalAwardType>("golden_boot");
  const [optionalAwardLotIds, setOptionalAwardLotIds] = useState<string[]>([]);
  const [completionBlockers, setCompletionBlockers] = useState<string[]>([]);
  const [teamsTab, setTeamsTab] = useState<"registered" | "add">("registered");
  const [teamSearch, setTeamSearch] = useState("");
  const [recallTarget, setRecallTarget] = useState<SeasonTeam | null>(null);
  const [recallReason, setRecallReason] = useState(
    "Recalled by tournament administrator after review",
  );

  const selected = selectedSeasonQuery.data?.data ?? null;
  useEffect(() => {
    // Group edit drafts and form values belong to one selected season only.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGroupDrafts({});
    setNewGroupName("");
    setNewGroupOrder(1);
    setRegistrationIds([]);
    setTeamSearch("");
    setTeamsTab("registered");
  }, [selectedSeasonId]);
  useEffect(() => {
    // Reset the edit draft when the server record changes or another season is selected.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (selected) setEditForm(fromSeason(selected));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?._id, selected?.updatedAt]);

  const seasonTeams = useServiceQuery(
    () =>
      selectedSeasonId
        ? getSeasonTeams(selectedSeasonId)
        : Promise.resolve({ success: true, message: "", data: [] } as Awaited<
            ReturnType<typeof getSeasonTeams>
          >),
    [selectedSeasonId],
  );
  const groups = useServiceQuery(
    () =>
      selectedSeasonId
        ? getSeasonGroups(selectedSeasonId)
        : Promise.resolve({ success: true, message: "", data: [] } as Awaited<
            ReturnType<typeof getSeasonGroups>
          >),
    [selectedSeasonId],
  );
  const fixtures = useServiceQuery(
    () =>
      selectedSeasonId
        ? getSeasonMatches(selectedSeasonId, { page: 1, limit: 100 })
        : Promise.resolve({
            success: true,
            message: "No season selected",
            data: [],
            pagination: { page: 1, limit: 100, total: 0, totalPages: 0 },
          } as Awaited<ReturnType<typeof getSeasonMatches>>),
    [selectedSeasonId],
  );
  const awardsQuery = useServiceQuery(
    () =>
      selectedSeasonId
        ? getSeasonAwards(selectedSeasonId)
        : Promise.resolve({ success: true, message: "", data: [] } as Awaited<
            ReturnType<typeof getSeasonAwards>
          >),
    [selectedSeasonId],
  );
  const lots = useServiceQuery(
    () =>
      selectedSeasonId
        ? getAllAuctionLots(selectedSeasonId)
        : Promise.resolve({
            success: true,
            message: "",
            data: [],
            pagination: { page: 1, limit: 100, total: 0, totalPages: 0 },
          } as Awaited<ReturnType<typeof getAllAuctionLots>>),
    [selectedSeasonId],
  );

  const registeredTeams = (seasonTeams.data?.data ?? []).filter(
    (team) => team.seasonRef === selectedSeasonId,
  );
  const seasonGroups = useMemo(() => {
    const currentSeasonGroups = (groups.data?.data ?? []).filter(
      (group) => group.seasonRef === selectedSeasonId,
    );
    return Array.from(
      new Map(currentSeasonGroups.map((group) => [group._id, group])).values(),
    ).sort(
      (a, b) =>
        a.displayOrder - b.displayOrder ||
        a.groupName.localeCompare(b.groupName) ||
        a._id.localeCompare(b._id),
    );
  }, [groups.data, selectedSeasonId]);
  useEffect(() => {
    if (groups.loading || groups.error || !groups.data) return;
    const maxOrder = seasonGroups.reduce(
      (max, group) => Math.max(max, group.displayOrder),
      0,
    );
    // Suggest a useful next value without making the user choose it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNewGroupOrder((current) => Math.max(current, maxOrder + 1));
  }, [groups.loading, groups.error, groups.data, seasonGroups]);
  const seasonFixtures = fixtures.data?.data ?? [];
  const seasonLots = lots.data?.data ?? [];
  const seasonAwards = Array.isArray(awardsQuery.data?.data)
    ? awardsQuery.data.data.filter(
        (award) => award && Array.isArray(award.recipients),
      )
    : [];
  const registeredTeamIds = useMemo(
    () => new Set(registeredTeams.map((item) => item.teamRef)),
    [registeredTeams],
  );
  const awardReadinessBlockers = useMemo(() => {
    const blockers: string[] = [];
    if (seasonFixtures.length === 0)
      blockers.push("Create fixtures before assigning honours");
    for (const match of seasonFixtures) {
      if (
        ["live", "scheduled", "postponed", "abandoned"].includes(match.status)
      )
        blockers.push("Match " + match.matchNumber + " is " + match.status);
      if (
        match.status === "cancelled" &&
        !match.resolutionHistory?.some(
          (entry) =>
            entry.status === "cancelled" &&
            entry.reason.trim().length >= 3 &&
            Boolean(entry.decidedAt),
        )
      )
        blockers.push(
          "Match " +
            match.matchNumber +
            " needs an audited cancellation reason",
        );
      if (match.status === "completed" && match.stage !== "group") {
        const home =
          typeof match.homeSeasonTeamRef === "object"
            ? match.homeSeasonTeamRef._id
            : match.homeSeasonTeamRef;
        const away =
          typeof match.awaySeasonTeamRef === "object"
            ? match.awaySeasonTeamRef._id
            : match.awaySeasonTeamRef;
        const winner =
          typeof match.winnerSeasonTeamRef === "object"
            ? match.winnerSeasonTeamRef?._id
            : match.winnerSeasonTeamRef;
        if (!winner || (winner !== home && winner !== away))
          blockers.push(
            "Knockout match " + match.matchNumber + " has no valid winner",
          );
      }
    }
    const pendingLots = seasonLots.filter(
      (lot) => lot.auctionStatus === "pending",
    ).length;
    if (pendingLots)
      blockers.push(pendingLots + " pending auction lot(s) remain");
    return blockers;
  }, [seasonFixtures, seasonLots]);
  const awardsEditable =
    selected?.status === "active" && awardReadinessBlockers.length === 0;

  const eligibleSeasonTeams = registeredTeams.filter(
    (team) => team.status === "registered" || team.status === "active",
  );
  const expectedSeasonTeams = selected?.auctionSettings?.seasonTeamCount ?? 0;
  const groupTeamCounts = seasonGroups.map((group) => ({
    groupName: group.groupName,
    count: eligibleSeasonTeams.filter((team) => team.groupRef === group._id)
      .length,
  }));
  const groupReadinessBlockers =
    selected?.groupStageEnabled === false
      ? []
      : [
          ...(seasonGroups.length === 0 ? ["Create at least one group."] : []),
          ...(eligibleSeasonTeams.filter((team) => !team.groupRef).length > 0
            ? [
                `${eligibleSeasonTeams.filter((team) => !team.groupRef).length} participating team(s) still need a group assignment.`,
              ]
            : []),
          ...groupTeamCounts
            .filter((group) => group.count > 0 && group.count < 2)
            .map(
              (group) =>
                `${group.groupName} needs at least two participating teams.`,
            ),
        ];
  const upcomingReadinessBlockers = [
    ...(!selected?.auctionSettings ||
    !selected.pointsRules ||
    !selected.standingsTieBreakers?.length ||
    !selected.matchRules
      ? ["Complete all season rules and auction settings."]
      : []),
    ...(eligibleSeasonTeams.length < 2
      ? ["Register at least two eligible teams."]
      : []),
    ...(expectedSeasonTeams > 0 &&
    eligibleSeasonTeams.length > expectedSeasonTeams
      ? [
          `Reduce registrations to the configured limit of ${expectedSeasonTeams} teams.`,
        ]
      : []),
    ...groupReadinessBlockers,
  ];
  const activationReadinessBlockers = [
    ...(selected?.auctionLifecycleStatus !== "completed"
      ? ["Complete the auction and validate every team roster."]
      : []),
    ...(expectedSeasonTeams > 0 &&
    eligibleSeasonTeams.length !== expectedSeasonTeams
      ? [
          `Register exactly ${expectedSeasonTeams} eligible teams (currently ${eligibleSeasonTeams.length}).`,
        ]
      : []),
    ...groupReadinessBlockers,
    ...(selected?.auctionLifecycleStatus === "completed" &&
    selected.groupStageEnabled !== false
      ? groupTeamCounts
          .filter((group) => group.count === 0)
          .map(
            (group) =>
              `${group.groupName} is empty. Remove the unused group or assign a team before activation.`,
          )
      : []),
  ];
  const fixtureCount =
    fixtures.data?.pagination?.total ?? seasonFixtures.length;
  const dependenciesExist =
    registeredTeams.length +
      seasonGroups.length +
      seasonLots.length +
      fixtureCount >
    0;
  const hasAuctionHistory = seasonLots.length > 0;
  const hasFixtures = fixtureCount > 0;
  const preActivation = selected
    ? ["draft", "upcoming"].includes(selected.status)
    : false;
  const editable =
    preActivation &&
    selected?.status !== "completed" &&
    selected?.status !== "archived";
  const identityLocked =
    !selected || selected.status !== "draft" || dependenciesExist;
  const matchRulesLocked = hasFixtures || !editable;
  const auctionRulesLocked = hasAuctionHistory || !editable;
  const refreshSelected = () => {
    selectedSeasonQuery.reload();
    seasonTeams.reload();
    groups.reload();
    fixtures.reload();
    lots.reload();
    awardsQuery.reload();
  };
  const toggleTeam = (
    id: string,
    current: string[],
    setter: (next: string[]) => void,
  ) =>
    setter(
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );

  const hasChampion = seasonAwards.some(
    (award) => award.awardType === "champions",
  );
  const hasRunnerUp = seasonAwards.some(
    (award) => award.awardType === "runner_up",
  );
  const teamHonoursComplete = hasChampion && hasRunnerUp;
  const completionReadinessBlockers = [
    ...(selected?.auctionLifecycleStatus !== "completed"
      ? ["Complete the season auction before completing the season."]
      : []),
    ...awardReadinessBlockers,
    ...(!hasChampion ? ["Assign the Season Champions award."] : []),
    ...(!hasRunnerUp ? ["Assign the Runner-up award."] : []),
  ];

  const payload = (form: SeasonFormState): SeasonWrite => ({
    seasonNumber: form.seasonNumber,
    name: form.name.trim(),
    year: form.year,
    startDate: form.startDate || null,
    endDate: form.endDate || null,
    timeZone: "Asia/Kolkata",
    groupStageEnabled: form.groupStageEnabled,
    knockoutQualifiersPerGroup: form.knockoutQualifiersPerGroup,
    knockoutStages: form.knockoutStages,
    thirdPlaceMatchEnabled: form.thirdPlaceMatchEnabled,
    homeAndAwayFixtures: form.fixtureFormats.groupStage === "two_leg",
    fixtureFormats: form.fixtureFormats,
    auctionSettings: {
      currency: "INR",
      budgetPerTeam: form.budgetPerTeam,
      playersCount: form.playersCount,
      seasonTeamCount: form.seasonTeamCount,
      teamSquadSize: form.teamSquadSize,
      iconPlayerLimit: form.iconPlayerLimit,
      goalkeeperLimit: form.goalkeeperLimit,
    },
    pointsRules: { win: form.win, draw: form.draw, loss: form.loss },
    standingsTieBreakers: form.standingsTieBreakers,
    matchRules: {
      defaultMatchDurationMinutes: form.defaultMatchDurationMinutes,
      extraTime: {
        isAllowedByDefault: form.extraTimeAllowedByDefault,
        defaultDurationMinutes: form.extraTimeDurationMinutes,
      },
      penaltyShootout: {
        isAllowedByDefault: form.penaltyShootoutAllowedByDefault,
      },
      shootoutCountsForMatchScore: false,
      shootoutCountsForPlayerGoals: false,
    },
  });

  /* ── handlers (logic unchanged) ── */

  const handleEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    if (
      !editForm.knockoutStages.includes("final") ||
      (editForm.thirdPlaceMatchEnabled &&
        !editForm.knockoutStages.includes("semi_final"))
    ) {
      toast.error(
        "Final is required and third-place match requires Semi-Final.",
      );
      return;
    }
    if (
      editForm.endDate &&
      editForm.startDate &&
      editForm.endDate < editForm.startDate
    ) {
      toast.error("End date must be on or after start date");
      return;
    }
    if (
      editForm.iconPlayerLimit > editForm.teamSquadSize ||
      editForm.goalkeeperLimit > editForm.teamSquadSize
    ) {
      toast.error("Player limits cannot exceed the team squad size");
      return;
    }
    if (
      !matchRulesLocked &&
      (!Number.isSafeInteger(editForm.defaultMatchDurationMinutes) ||
        editForm.defaultMatchDurationMinutes < 10 ||
        editForm.defaultMatchDurationMinutes > 120 ||
        editForm.defaultMatchDurationMinutes % 2 !== 0)
    ) {
      toast.error(
        "Regular Match duration must be an even whole number from 10 to 120 minutes.",
      );
      return;
    }
    if (
      !matchRulesLocked &&
      (!Number.isSafeInteger(editForm.extraTimeDurationMinutes) ||
        editForm.extraTimeDurationMinutes <= 0 ||
        editForm.extraTimeDurationMinutes % 2 !== 0)
    ) {
      toast.error(
        "Default Extra Time duration must be a positive even whole number of minutes.",
      );
      return;
    }
    setSaving(true);
    const patch: SeasonPatch = {
      ...(editForm.name.trim() !== selected.name
        ? { name: editForm.name.trim() }
        : {}),
      startDate: editForm.startDate || null,
      endDate: editForm.endDate || null,
      ...(identityLocked
        ? {}
        : {
            ...(editForm.seasonNumber !== selected.seasonNumber
              ? { seasonNumber: editForm.seasonNumber }
              : {}),
            ...(editForm.year !== selected.year ? { year: editForm.year } : {}),
          }),
      ...(!matchRulesLocked
        ? {
            groupStageEnabled: editForm.groupStageEnabled,
            knockoutQualifiersPerGroup: editForm.knockoutQualifiersPerGroup,
            knockoutStages: editForm.knockoutStages,
            thirdPlaceMatchEnabled: editForm.thirdPlaceMatchEnabled,
            homeAndAwayFixtures: editForm.homeAndAwayFixtures,
          }
        : {}),
      ...(!auctionRulesLocked
        ? { auctionSettings: payload(editForm).auctionSettings }
        : {}),
      ...(!matchRulesLocked
        ? {
            pointsRules: {
              win: editForm.win,
              draw: editForm.draw,
              loss: editForm.loss,
            },
            standingsTieBreakers: editForm.standingsTieBreakers,
            matchRules: {
              defaultMatchDurationMinutes: editForm.defaultMatchDurationMinutes,
              extraTime: {
                isAllowedByDefault: editForm.extraTimeAllowedByDefault,
                defaultDurationMinutes: editForm.extraTimeDurationMinutes,
              },
              penaltyShootout: {
                isAllowedByDefault: editForm.penaltyShootoutAllowedByDefault,
              },
              shootoutCountsForMatchScore: false,
              shootoutCountsForPlayerGoals: false,
            },
          }
        : {}),
    };
    try {
      await updateSeason(selected._id, patch);
      toast.success("Season configuration saved");
      setEditOpen(false);
      refreshSelected();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const runLifecycle = async (
    action: "upcoming" | "draft" | "active" | "complete" | "archive",
  ) => {
    if (!selected) return;
    const labels = {
      upcoming: "Move to Upcoming",
      draft: "Return to Draft",
      active: "Activate Season",
      complete: "Complete Season",
      archive: "Archive Season",
    };
    const messages = {
      upcoming:
        "The backend will validate the registered teams, groups and season rules before moving this Draft season to Upcoming.",
      draft:
        "Return this Upcoming season to Draft? This is only allowed before auction or fixture activity.",
      active:
        "Activate this season? Team registration and ordinary group changes will be frozen.",
      complete:
        "Complete this season? The backend will verify all matches, knockout winners, auction closure, Champion and Runner-up. A Final fixture is not required.",
      archive:
        "Archive this completed season? It will remain available for historical viewing and become permanently read-only.",
    };
    const yes = await confirm({
      title: labels[action],
      description: messages[action],
      confirmLabel: labels[action],
      danger: action === "complete" || action === "archive",
    });
    if (!yes) return;
    setSaving(true);
    try {
      if (action === "complete") await completeSeason(selected._id);
      else if (action === "archive") await archiveSeason(selected._id);
      else await transitionSeason(selected._id, action);
      toast.success(labels[action] + " successful");
      refreshSelected();
    } catch (error) {
      toast.error(errorMessage(error));
      const fieldErrors = (error as { fieldErrors?: Record<string, string> })
        .fieldErrors;
      const blockers = Object.values(fieldErrors ?? {}).filter(
        (value): value is string => typeof value === "string",
      );
      if (blockers.length) setCompletionBlockers(blockers);
      else if (action === "complete")
        setCompletionBlockers([errorMessage(error)]);
    } finally {
      setSaving(false);
    }
  };

  const completeAuction = async () => {
    if (!selected) return;
    const yes = await confirm({
      title: "Complete season auction?",
      description:
        "The server will validate pending lots, team assignments, player rosters, squad size, budget, Icon Player and Goalkeeper limits. The auction will remain in progress if any validation fails.",
      confirmLabel: "Validate and complete auction",
    });
    if (!yes) return;
    setSaving(true);
    try {
      await completeSeasonAuction(selected._id);
      toast.success("Season auction completed");
      refreshSelected();
    } catch (error) {
      toast.error(errorMessage(error));
      const fieldErrors = (error as { fieldErrors?: Record<string, string> })
        .fieldErrors;
      const blockers = Object.values(fieldErrors ?? {}).filter(
        (value): value is string => typeof value === "string",
      );
      if (blockers.length) setCompletionBlockers(blockers);
      else setCompletionBlockers([errorMessage(error)]);
    } finally {
      setSaving(false);
    }
  };

  const reopenAuction = async () => {
    if (!selected) return;
    const yes = await confirm({
      title: "Resume season auction?",
      description:
        "The existing sold, unsold and withdrawn lot data will be preserved. Auction reopening is allowed only before fixtures have been created.",
      confirmLabel: "Resume auction",
    });
    if (!yes) return;
    setSaving(true);
    try {
      await reopenSeasonAuction(selected._id);
      toast.success("Season auction resumed");
      refreshSelected();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const removeSelectedSeason = async () => {
    if (!selected) return;
    const yes = await confirm({
      title: "Delete empty Draft season?",
      description:
        "Only a Draft season with no registered teams, groups, auction lots, fixtures or other linked records can be permanently deleted. No dependent or historical data will be removed.",
      confirmLabel: "Delete season",
      danger: true,
    });
    if (!yes) return;
    setSaving(true);
    try {
      await deleteSeason(selected._id);
      toast.success("Empty Draft season deleted");
      await navigate({ to: "/admin/seasons" });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const registerTeams = async () => {
    if (!selected || !registrationIds.length) return;
    setSaving(true);
    try {
      await registerSeasonTeams(selected._id, registrationIds);
      toast.success("Teams registered");
      setRegistrationIds([]);
      setTeamsTab("registered");
      refreshSelected();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const changeGroupAssignment = async (team: SeasonTeam, groupId: string) => {
    if (!selected) return;
    setSaving(true);
    try {
      await updateSeasonTeam(selected._id, team._id, {
        groupId: groupId || null,
      });
      toast.success("Group assignment updated");
      refreshSelected();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const assignManagers = async (team: SeasonTeam, managerIds: string[]) => {
    if (!selected) return;
    setSaving(true);
    try {
      await updateSeasonTeam(selected._id, team._id, { managerIds });
      toast.success("Managers updated");
      seasonTeams.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const assignOptionalAward = async () => {
    if (!selected || !optionalAwardLotIds.length) return;
    const selectedLots = seasonLots.filter((lot) =>
      optionalAwardLotIds.includes(lot._id),
    );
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
    const existing = seasonAwards.find(
      (award) => award.awardType === optionalAwardType,
    );
    const recipients = selectedLots.map((lot) => ({
      seasonTeamId: (lot.seasonTeamRef as { _id: string })._id,
      playerId: (lot.playerRef as { _id: string })._id,
    }));
    setSaving(true);
    try {
      if (existing)
        await updateSeasonAward(selected._id, existing._id, { recipients });
      else
        await createSeasonAward(selected._id, {
          awardType: optionalAwardType,
          recipients,
        });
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
    awardType: "champions" | "runner_up",
    seasonTeamId: string,
  ) => {
    if (!selected || !seasonTeamId) return;
    setSaving(true);
    try {
      const existing = seasonAwards.find(
        (award) => award.awardType === awardType,
      );
      const body = { awardType, recipients: [{ seasonTeamId }] };
      if (existing)
        await updateSeasonAward(selected._id, existing._id, {
          recipients: body.recipients,
        });
      else await createSeasonAward(selected._id, body);
      toast.success(
        awardType === "champions" ? "Champion saved" : "Runner-up saved",
      );
      setCompletionBlockers([]);
      awardsQuery.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const removeAward = async (awardId: string) => {
    if (!selected) return;
    const yes = await confirm({
      title: "Remove optional award?",
      description:
        "This removes the optional award record for this active season.",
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

  const createGroup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const groupName = newGroupName.trim().replace(/\s+/g, " ");
    if (!groupName) {
      toast.error("Enter a group name");
      return;
    }
    if (groupName.length > 40) {
      toast.error("Group name must be 40 characters or fewer");
      return;
    }
    if (
      !Number.isInteger(newGroupOrder) ||
      newGroupOrder < 0 ||
      newGroupOrder > 1000
    ) {
      toast.error("Display order must be a whole number between 0 and 1000");
      return;
    }
    if (!registeredTeams.length) {
      toast.error("Register participating teams before creating groups");
      return;
    }
    if (selected.groupStageEnabled === false) {
      toast.error("Groups are disabled for this season");
      return;
    }
    setSaving(true);
    try {
      await createSeasonGroup(selected._id, {
        groupName,
        displayOrder: newGroupOrder,
      });
      toast.success("Group created");
      setNewGroupName("");
      setNewGroupOrder(
        Math.max(
          newGroupOrder,
          ...seasonGroups.map((group) => group.displayOrder),
          0,
        ) + 1,
      );
      groups.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const editGroup = (group: SeasonGroup) => {
    setGroupDrafts((current) => ({
      ...current,
      [group._id]: {
        groupName: group.groupName,
        displayOrder: group.displayOrder,
      },
    }));
  };

  const cancelGroupEdit = (groupId: string) => {
    setGroupDrafts((current) => {
      const next = { ...current };
      delete next[groupId];
      return next;
    });
  };

  const saveGroup = async (group: SeasonGroup) => {
    if (!selected) return;
    const draft = groupDrafts[group._id];
    if (!draft) return;
    const groupName = draft.groupName.trim().replace(/\s+/g, " ");
    if (!groupName) {
      toast.error("Group name cannot be empty");
      return;
    }
    if (groupName.length > 40) {
      toast.error("Group name must be 40 characters or fewer");
      return;
    }
    if (
      !Number.isInteger(draft.displayOrder) ||
      draft.displayOrder < 0 ||
      draft.displayOrder > 1000
    ) {
      toast.error("Display order must be a whole number between 0 and 1000");
      return;
    }
    const patch: { groupName?: string; displayOrder?: number } = {};
    if (groupName !== group.groupName) patch.groupName = groupName;
    if (draft.displayOrder !== group.displayOrder)
      patch.displayOrder = draft.displayOrder;
    if (!Object.keys(patch).length) {
      toast.info("There are no changes to save");
      return;
    }
    setSaving(true);
    try {
      await updateSeasonGroup(selected._id, group._id, patch);
      toast.success("Group updated");
      cancelGroupEdit(group._id);
      groups.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const removeGroup = async (group: SeasonGroup) => {
    if (!selected) return;
    const yes = await confirm({
      title: "Delete unused group?",
      description:
        "A group can be deleted only when no SeasonTeam or fixture references it. No team or match history will be deleted.",
      confirmLabel: "Delete group",
      danger: true,
    });
    if (!yes) return;
    setSaving(true);
    try {
      await deleteSeasonGroup(selected._id, group._id);
      toast.success("Group deleted");
      refreshSelected();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const manageSeasonTeam = async (
    team: SeasonTeam,
    action: "remove" | "withdraw" | "recall",
  ) => {
    if (!selected) return;
    const yes = await confirm({
      title:
        action === "remove"
          ? "Remove unused registration?"
          : action === "withdraw"
            ? "Withdraw this team?"
            : "Recall this team?",
      description:
        action === "remove"
          ? "This permanently removes only the unused SeasonTeam registration. Teams with auction or fixture history cannot be deleted."
          : action === "withdraw"
            ? "Withdrawal is not permanent removal. The SeasonTeam record, auction history and completed match history are preserved. This team cannot participate in future auction sales or fixtures. Finish live matches, reschedule or cancel scheduled/postponed fixtures, and record a reason for every cancelled or abandoned fixture before withdrawing."
            : "Reinstate this withdrawn team. Its historical auction and completed match records remain unchanged. A recall reason is required, and unresolved fixtures prevent reinstatement.",
      confirmLabel:
        action === "remove"
          ? "Remove registration"
          : action === "withdraw"
            ? "Withdraw team"
            : "Recall team",
      danger: action !== "recall",
    });
    if (!yes) return;
    setSaving(true);
    try {
      if (action === "remove") await removeSeasonTeam(selected._id, team._id);
      else if (action === "withdraw")
        await withdrawSeasonTeam(selected._id, team._id);
      else {
        setRecallTarget(team);
        setRecallReason("Recalled by tournament administrator after review");
        return;
      }
      toast.success(
        action === "remove"
          ? "Registration removed"
          : action === "withdraw"
            ? "Team withdrawn"
            : "Team recalled",
      );
      refreshSelected();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const submitRecall = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected || !recallTarget) return;
    if (recallReason.trim().length < 3) {
      toast.error("A recall reason of at least 3 characters is required.");
      return;
    }
    setSaving(true);
    try {
      await recallSeasonTeam(
        selected._id,
        recallTarget._id,
        recallReason.trim(),
      );
      toast.success("Team recalled");
      setRecallTarget(null);
      setRecallReason("Recalled by tournament administrator after review");
      refreshSelected();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const managerDirectory = managersQuery.data?.data ?? [];
  const groupsLocked =
    !preActivation || hasFixtures || selected?.groupStageEnabled === false;
  const assignableTeams = registeredTeams.filter(
    (team) => team.status !== "withdrawn",
  );
  const unassignedTeams = assignableTeams.filter((team) => !team.groupRef);
  const assignedTeamCount = assignableTeams.length - unassignedTeams.length;
  const teamCap = selected?.auctionSettings?.seasonTeamCount ?? 0;
  const slotsLeft = Math.max(teamCap - registeredTeams.length, 0);
  const activeTeamsTab = preActivation ? teamsTab : "registered";
  const allCandidates = (permanentTeams.data?.data ?? []).filter(
    (team) => team.status === "active" && !registeredTeamIds.has(team._id),
  );
  const candidateTeams = allCandidates.filter(
    (team) =>
      !teamSearch.trim() ||
      team.name.toLowerCase().includes(teamSearch.trim().toLowerCase()),
  );
  const soldLots = seasonLots.filter(
    (lot) =>
      lot.auctionStatus === "sold" &&
      typeof lot.playerRef === "object" &&
      typeof lot.seasonTeamRef === "object",
  );

  /* ── render ── */

  return (
    <PageContainer>
      {/* ambient glass backdrop */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -left-24 top-20 h-96 w-96 rounded-full bg-primary/25 blur-3xl" />
        <div className="absolute -right-20 top-1/3 h-80 w-80 rounded-full bg-accent/10 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-info/10 blur-3xl" />
      </div>

      <AdminPageBanner
        breadcrumb="Seasons / Workspace"
        title={selected?.name ?? "Season Details"}
        description="Manage this season's configuration, registered teams, groups, auction and competition lifecycle."
      />
      {selectedSeasonQuery.loading ? <Skeleton className="h-32" /> : null}
      {selectedSeasonQuery.error ? (
        <ErrorState
          message={selectedSeasonQuery.error}
          onRetry={selectedSeasonQuery.reload}
        />
      ) : null}

      {/* ───── Workspace ───── */}
      <div className="space-y-5">
        {selected ? (
          <>
            <SeasonOverviewSection
              selected={selected}
              editable={editable}
              saving={saving}
              hasAuctionHistory={hasAuctionHistory}
              hasFixtures={hasFixtures}
              dependenciesExist={dependenciesExist}
              activationReadinessBlockers={activationReadinessBlockers}
              upcomingReadinessBlockers={upcomingReadinessBlockers}
              completionReadinessBlockers={completionReadinessBlockers}
              fixtureCount={fixtureCount}
              registeredTeamCount={registeredTeams.length}
              seasonGroupCount={seasonGroups.length}
              auctionLotCount={seasonLots.length}
              onEditConfiguration={() => {
                setEditForm(fromSeason(selected));
                setEditOpen(true);
              }}
              onLifecycleAction={(action) => void runLifecycle(action)}
              onCompleteAuction={() => void completeAuction()}
              onReopenAuction={() => void reopenAuction()}
              onDeleteSeason={() => void removeSelectedSeason()}
            />

            {/* ───── Teams ───── */}
            <SeasonTeamsSection
              selected={selected}
              preActivation={preActivation}
              saving={saving}
              teamCap={teamCap}
              slotsLeft={slotsLeft}
              registeredTeams={registeredTeams}
              allCandidates={allCandidates}
              candidateTeams={candidateTeams}
              seasonLots={seasonLots}
              seasonFixtures={seasonFixtures}
              managerDirectory={managerDirectory}
              managersQuery={{
                loading: managersQuery.loading,
                error: managersQuery.error,
                reload: managersQuery.reload,
              }}
              seasonTeamsQuery={{
                loading: seasonTeams.loading,
                error: seasonTeams.error,
                reload: seasonTeams.reload,
              }}
              activeTeamsTab={activeTeamsTab}
              onTeamsTabChange={setTeamsTab}
              registrationIds={registrationIds}
              onToggleRegistrationTeam={(teamId) =>
                toggleTeam(teamId, registrationIds, setRegistrationIds)
              }
              onClearRegistrationSelection={() => setRegistrationIds([])}
              teamSearch={teamSearch}
              onTeamSearchChange={setTeamSearch}
              onManageSeasonTeam={(team, action) => void manageSeasonTeam(team, action)}
              onAssignManagers={(team, managerIds) => void assignManagers(team, managerIds)}
              onRegisterTeams={() => void registerTeams()}
            />

            <SeasonGroupManagementSection
              selected={selected}
              hasFixtures={hasFixtures}
              preActivation={preActivation}
              seasonGroups={seasonGroups}
              registeredTeams={registeredTeams}
              assignableTeams={assignableTeams}
              unassignedTeams={unassignedTeams}
              assignedTeamCount={assignedTeamCount}
              seasonFixtures={seasonFixtures}
              groups={{
                loading: groups.loading,
                error: groups.error,
                hasData: Boolean(groups.data),
                reload: groups.reload,
              }}
              newGroupName={newGroupName}
              newGroupOrder={newGroupOrder}
              onNewGroupNameChange={setNewGroupName}
              onNewGroupOrderChange={setNewGroupOrder}
              onCreateGroup={(event) => void createGroup(event)}
              groupDrafts={groupDrafts}
              onGroupDraftChange={(groupId, draft) =>
                setGroupDrafts((current) => ({ ...current, [groupId]: draft }))
              }
              groupsLocked={groupsLocked}
              saving={saving}
              onEditGroup={editGroup}
              onRemoveGroup={(group) => void removeGroup(group)}
              onSaveGroup={(group) => void saveGroup(group)}
              onCancelGroupEdit={cancelGroupEdit}
              onChangeGroupAssignment={(team, groupId) =>
                void changeGroupAssignment(team, groupId)
              }
              auctionLotCount={seasonLots.length}
              fixtureCount={fixtureCount}
            />

            <SeasonAwardsSection
              selected={selected}
              teamHonoursComplete={teamHonoursComplete}
              awardsQuery={{
                loading: awardsQuery.loading,
                error: awardsQuery.error,
                data: Boolean(awardsQuery.data),
                reload: awardsQuery.reload,
              }}
              seasonAwards={seasonAwards}
              awardsEditable={awardsEditable}
              registeredTeams={registeredTeams}
              saving={saving}
              optionalAwardType={optionalAwardType}
              onOptionalAwardTypeChange={setOptionalAwardType}
              soldLots={soldLots}
              optionalAwardLotIds={optionalAwardLotIds}
              onToggleOptionalAwardLot={(lotId) =>
                toggleTeam(lotId, optionalAwardLotIds, setOptionalAwardLotIds)
              }
              onAssignTeamAward={(awardType, seasonTeamId) =>
                void assignTeamAward(awardType, seasonTeamId)
              }
              onAssignOptionalAward={() => void assignOptionalAward()}
              onRemoveAward={(awardId) => void removeAward(awardId)}
              awardReadinessBlockers={awardReadinessBlockers}
              completionBlockers={completionBlockers}
            />
          </>
        ) : (
          <GlassCard className="p-8 text-center">
            <div className="mx-auto mb-3 flex w-fit">
              <SeasonDetailsIconTile icon={Trophy} tone="primary" />
            </div>
            <h2 className="font-display text-2xl text-fg">Season not found</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              This season could not be loaded. Return to the Season Library and
              choose an available season.
            </p>
            <Link to="/admin/seasons" className="mt-4 inline-flex">
              <Button variant="surface">Back to Season Library</Button>
            </Link>
          </GlassCard>
        )}
      </div>

      <SeasonDetailsModals
        selected={selected}
        editOpen={editOpen}
        setEditOpen={setEditOpen}
        editForm={editForm}
        setEditForm={setEditForm}
        editable={editable}
        saving={saving}
        identityLocked={identityLocked}
        auctionRulesLocked={auctionRulesLocked}
        matchRulesLocked={matchRulesLocked}
        hasFixtures={hasFixtures}
        fixtureCount={fixtureCount}
        handleEdit={handleEdit}
        recallTarget={recallTarget}
        setRecallTarget={setRecallTarget}
        recallReason={recallReason}
        setRecallReason={setRecallReason}
        submitRecall={submitRecall}
      />
    </PageContainer>
  );
}
