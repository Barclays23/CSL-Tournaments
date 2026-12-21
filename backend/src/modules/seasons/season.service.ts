import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { isAllowedSeasonTransition, isSeasonIdentityEditable, normalizeSeasonName, normalizeSeasonTieBreakers } from "./season.rules.js";
import { DEFAULT_KNOCKOUT_STAGES, DEFAULT_THIRD_PLACE_MATCH_ENABLED, getKnockoutFormatIssues } from "./season.knockoutRules.js";
import type { ITeamRepository } from "../teams/team.interfaces.js";
import { SeasonTeamRepository } from "../seasonTeams/seasonTeam.repository.js";
import type { SeasonTeamEntity } from "../seasonTeams/seasonTeam.types.js";
import type { ISeasonRepository, ISeasonService } from "./season.interfaces.js";
import type { CreateSeasonDto, UpdateSeasonDto, SeasonQueryDto, SeasonResponseDto, RegisterSeasonTeamsDto, SeasonLifecycleDto, SeasonOrganizersUpdateDto, SeasonOrganizerManagementResponseDto } from "./season.dto.js";
import { getSeasonFixtureFormats } from "./season.types.js";
import type { SeasonEntity, SeasonFields, SeasonStatus } from "./season.types.js";

const dateOnly = (value: Date | null | undefined): string | null => value ? value.toISOString().slice(0, 10) : null;

export class SeasonService implements ISeasonService {
  constructor(
    private readonly repo: ISeasonRepository,
    private readonly teams: ITeamRepository,
    private readonly seasonTeams: SeasonTeamRepository,
  ) {}

  async list(query: SeasonQueryDto): Promise<SeasonResponseDto[]> {
    return (await this.repo.findSeasons(query)).map((season) => this.map(season));
  }

  async get(id: string): Promise<SeasonResponseDto> {
    this.ensureId(id);
    const season = await this.repo.findById(id);
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    return this.map(season);
  }

  async getOrganizerManagement(id: string): Promise<SeasonOrganizerManagementResponseDto> {
    this.ensureId(id);
    const data = await this.repo.getOrganizerManagement(id);
    if (!data) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");

    const usersById = new Map(data.users.map((user) => [String(user._id), user]));
    const adminUser = (userRef: string) => {
      const user = usersById.get(userRef);
      return user ? {
        _id: String(user._id),
        name: user.name,
        email: user.email,
        mobile: user.mobile ?? null,
        profilePic: user.profilePic ?? null,
      } : null;
    };
    const season = this.map(data.season, true);

    return {
      season: { _id: season._id, name: season.name, status: season.status },
      organizerAuditHistory: (data.season.organizerAuditHistory ?? []).map((entry) => ({
        actorRef: String(entry.actorRef),
        actorName: usersById.get(String(entry.actorRef))?.name ?? null,
        reason: entry.reason,
        changedAt: entry.changedAt.toISOString(),
        changes: entry.changes.map((change) => ({
          organizerType: change.organizerType,
          organizerRef: String(change.organizerRef),
          labelSnapshot: change.labelSnapshot,
          previousIsSelected: change.previousIsSelected,
          nextIsSelected: change.nextIsSelected,
        })),
      })),
      organizingClubs: season.organizingClubs,
      organizingCommittee: season.organizingCommittee.map((member) => ({
        ...member,
        user: adminUser(member.userRef),
      })),
      availableOrganizingClubs: data.availableClubs.map((club) => ({
        _id: String(club._id),
        name: club.name,
        logo: club.logo ? { url: club.logo.url, publicId: club.logo.publicId } : null,
        displayOrder: club.displayOrder,
      })),
      availableOrganizingCommittee: data.availableCommittee.map((member) => ({
        committeeMemberRef: String(member._id),
        userRef: String(member.userRef),
        designation: member.designation,
        displayOrder: member.displayOrder,
        user: adminUser(String(member.userRef)),
      })),
    };
  }

  async updateOrganizers(
    id: string,
    input: SeasonOrganizersUpdateDto,
    actorId: string,
  ): Promise<SeasonOrganizerManagementResponseDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (current.status === "completed" || current.status === "archived") {
      throw new AppError("Completed and archived seasons are permanently read-only", 409, "SEASON_READ_ONLY");
    }
    if (current.status === "active") {
      const hasRestrictedChanges =
        (input.addOrganizingClubRefs?.length ?? 0) > 0
        || (input.addOrganizingCommitteeRefs?.length ?? 0) > 0
        || (input.organizingCommittee ?? []).some((change) => change.designation !== undefined);
      if (hasRestrictedChanges) {
        throw new AppError(
          "Active seasons allow organizer selection changes only. Adding organizers and changing season designations are locked.",
          409,
          "ACTIVE_SEASON_ORGANIZERS_RESTRICTED",
        );
      }
      const clubsByRef = new Map((current.organizingClubs ?? []).map((item) => [String(item.organizingClubRef), item]));
      const committeeByRef = new Map((current.organizingCommittee ?? []).map((item) => [String(item.committeeMemberRef), item]));
      const clubSelectionChanged = (input.organizingClubs ?? []).some((change) => {
        const currentSelected = clubsByRef.get(change.organizingClubRef)?.isSelected !== false;
        return currentSelected !== change.isSelected;
      });
      const committeeSelectionChanged = (input.organizingCommittee ?? []).some((change) => {
        if (change.isSelected === undefined) return false;
        const currentSelected = committeeByRef.get(change.committeeMemberRef)?.isSelected !== false;
        return currentSelected !== change.isSelected;
      });
      const hasSelectionChanges = clubSelectionChanged || committeeSelectionChanged;
      if (hasSelectionChanges && (!input.reason || input.reason.trim().length < 3)) {
        throw new AppError("A reason is required for active-season organizer changes", 422, "ACTIVE_SEASON_AUDIT_REQUIRED");
      }
      if (hasSelectionChanges && !Types.ObjectId.isValid(actorId)) {
        throw new AppError("A valid administrator identity is required to audit this change", 401, "ACTIVE_SEASON_AUDIT_ACTOR_REQUIRED");
      }
    }
    const updated = await this.repo.updateOrganizers(id, input, actorId);
    if (!updated) throw new AppError("Season state changed while updating organizers. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
    return this.getOrganizerManagement(id);
  }

  async create(input: CreateSeasonDto): Promise<SeasonResponseDto> {
    const name = normalizeSeasonName(input.name);
    const createIssues = getKnockoutFormatIssues(input.knockoutStages ?? DEFAULT_KNOCKOUT_STAGES, input.thirdPlaceMatchEnabled ?? DEFAULT_THIRD_PLACE_MATCH_ENABLED);
    const fixtureFormats = getSeasonFixtureFormats(input.fixtureFormats, input.homeAndAwayFixtures ?? false);
    const enabledStages = input.knockoutStages ?? DEFAULT_KNOCKOUT_STAGES;
    fixtureFormats.knockoutStages = Object.fromEntries(
      Object.entries(fixtureFormats.knockoutStages).filter(([stage]) => enabledStages.includes(stage as (typeof enabledStages)[number])),
    ) as typeof fixtureFormats.knockoutStages;
    if (createIssues.length) throw new AppError("Invalid knockout format: " + createIssues.join(" "), 422, "INVALID_KNOCKOUT_FORMAT", { knockoutStages: createIssues.join(" ") });
    if (await this.repo.findByNumber(input.seasonNumber)) {
      throw new AppError("Season number already exists", 409, "DUPLICATE_SEASON_NUMBER", { seasonNumber: "Choose a unique edition number" });
    }
    if (await this.repo.findByNormalizedName(name)) {
      throw new AppError("A season with this name already exists", 409, "DUPLICATE_SEASON_NAME", { name: "Season name must be unique" });
    }
    try {
      return this.map(await this.repo.createSeason({ ...input, standingsTieBreakers: normalizeSeasonTieBreakers(input.standingsTieBreakers, input.groupStageEnabled ?? true), homeAndAwayFixtures: fixtureFormats.groupStage === "two_leg", fixtureFormats }, name));
    } catch (error) {
      if ((error as { code?: number }).code === 11000) this.throwDuplicateKey(error);
      throw error;
    }
  }

  async update(id: string, input: UpdateSeasonDto): Promise<SeasonResponseDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (current.status === "completed" || current.status === "archived") {
      throw new AppError("Completed and archived seasons are permanently read-only", 409, "SEASON_READ_ONLY");
    }
    if (current.status === "active") {
      throw new AppError("Active-season configuration requires a separate audited correction operation", 409, "ACTIVE_SEASON_CONFIG_LOCKED");
    }

    const [teamCount, groupCount, lotCount, matchCount, maxSquad] = await Promise.all([
      this.repo.countSeasonTeams(id),
      this.repo.countGroups(id),
      this.repo.countLots(id),
      this.repo.countMatches(id),
      this.repo.getMaxSoldSquadSize(id),
    ]);
    const hasIdentityDependencies = teamCount + groupCount + lotCount + matchCount > 0;
    const editionFields = ["seasonNumber", "year"] as const;
    const requestedEditionFields = editionFields.filter((field) => input[field] !== undefined && input[field] !== current[field]);
    if (requestedEditionFields.length && !isSeasonIdentityEditable(current.status, hasIdentityDependencies)) {
      const reason = "Season number and year can only be changed on an empty Draft season";
      throw new AppError(reason, 409, "SEASON_IDENTITY_LOCKED",
        Object.fromEntries(requestedEditionFields.map((field) => [
          field,
          "This field is locked because the season has registered teams, groups, auction lots or fixtures, or is not in Draft",
        ])));
    }
    if (input.auctionSettings && (lotCount > 0 || current.auctionLifecycleStatus === "completed")) {
      throw new AppError("Auction settings are locked after auction activity or auction closure", 409, "SEASON_AUCTION_LOCKED", {
        auctionSettings: "Auction history already exists for this season",
      });
    }
    if (input.auctionSettings) {
      const currentAuctionSettings = current.auctionSettings;
      if (!currentAuctionSettings) {
        throw new AppError("Auction settings are unavailable for this historical season", 409, "SEASON_CONFIG_REQUIRED");
      }
      const merged: NonNullable<SeasonEntity["auctionSettings"]> = {
        currency: input.auctionSettings.currency ?? currentAuctionSettings.currency,
        budgetPerTeam: input.auctionSettings.budgetPerTeam ?? currentAuctionSettings.budgetPerTeam,
        playersCount: input.auctionSettings.playersCount ?? currentAuctionSettings.playersCount,
        seasonTeamCount: input.auctionSettings.seasonTeamCount ?? currentAuctionSettings.seasonTeamCount,
        teamSquadSize: input.auctionSettings.teamSquadSize ?? currentAuctionSettings.teamSquadSize,
        iconPlayerLimit: input.auctionSettings.iconPlayerLimit ?? currentAuctionSettings.iconPlayerLimit,
        goalkeeperLimit: input.auctionSettings.goalkeeperLimit ?? currentAuctionSettings.goalkeeperLimit,
      };
      if (merged.seasonTeamCount < teamCount) throw new AppError("Team limit cannot be lower than current registrations", 409, "SEASON_TEAM_LIMIT_LOCKED", {
        auctionSettings: "The new team limit is below the number of registered SeasonTeams",
      });
      if (merged.playersCount < lotCount) throw new AppError("Nomination limit cannot be lower than existing auction lots", 409, "SEASON_PLAYER_LIMIT_LOCKED", {
        auctionSettings: "The new nomination limit is below the number of existing AuctionLots",
      });
      if (merged.teamSquadSize < maxSquad) throw new AppError("Squad size cannot be lower than an existing sold roster", 409, "SEASON_SQUAD_SIZE_LOCKED", {
        auctionSettings: "The new squad size is below an existing sold roster",
      });
      if (merged.iconPlayerLimit > merged.teamSquadSize) throw new AppError("Icon Player limit cannot exceed the team squad size", 422, "INVALID_AUCTION_SETTINGS", {
        "auctionSettings.iconPlayerLimit": "Reduce the Icon Player limit or increase the squad size",
      });
      if (merged.goalkeeperLimit > merged.teamSquadSize) throw new AppError("Goalkeeper limit cannot exceed the team squad size", 422, "INVALID_AUCTION_SETTINGS", {
        "auctionSettings.goalkeeperLimit": "Reduce the Goalkeeper limit or increase the squad size",
      });
    }
    const effectiveStages = input.knockoutStages ?? current.knockoutStages ?? DEFAULT_KNOCKOUT_STAGES;
    const effectiveThirdPlace = input.thirdPlaceMatchEnabled ?? current.thirdPlaceMatchEnabled ?? DEFAULT_THIRD_PLACE_MATCH_ENABLED;
    const formatIssues = getKnockoutFormatIssues(effectiveStages, effectiveThirdPlace);
    if (formatIssues.length) throw new AppError("Invalid knockout format: " + formatIssues.join(" "), 422, "INVALID_KNOCKOUT_FORMAT", { knockoutStages: formatIssues.join(" "), thirdPlaceMatchEnabled: formatIssues.join(" ") });
    const knockoutFormatChanged = (input.knockoutStages !== undefined && input.knockoutStages.join("|") !== (current.knockoutStages ?? DEFAULT_KNOCKOUT_STAGES).join("|")) || (input.thirdPlaceMatchEnabled !== undefined && input.thirdPlaceMatchEnabled !== (current.thirdPlaceMatchEnabled ?? DEFAULT_THIRD_PLACE_MATCH_ENABLED));
    if ((input.pointsRules || input.standingsTieBreakers || input.matchRules || input.groupStageEnabled !== undefined || input.knockoutQualifiersPerGroup !== undefined || input.homeAndAwayFixtures !== undefined || input.fixtureFormats !== undefined) && matchCount > 0) {
      throw new AppError("Points, tiebreaker, match and group-stage rules are locked after the first fixture is created", 409, "SEASON_MATCH_RULES_LOCKED", {
        pointsRules: "Fixtures already exist",
        standingsTieBreakers: "Fixtures already exist",
        matchRules: "Fixtures already exist",
        groupStageEnabled: "Fixtures already exist",
        knockoutQualifiersPerGroup: "Fixtures already exist",
        homeAndAwayFixtures: "Fixtures already exist",
        fixtureFormats: "Fixtures already exist",
      });
    }

    const effectiveTimeZone = input.timeZone ?? current.timeZone;
    if (input.timeZone !== undefined && input.timeZone !== current.timeZone && matchCount > 0) {
      throw new AppError("Season timezone cannot change after fixtures exist", 409, "SEASON_TIMEZONE_LOCKED", {
        timeZone: "Existing fixture timestamps already use the season timezone",
      });
    }
    const nextStart = input.startDate === undefined ? current.startDate : input.startDate;
    const nextEnd = input.endDate === undefined ? current.endDate : input.endDate;
    if (nextStart && nextEnd && nextEnd < nextStart) {
      throw new AppError("End date must be on or after start date", 422, "INVALID_SEASON_DATES", { endDate: "End date must be on or after start date" });
    }
    if (input.startDate !== undefined || input.endDate !== undefined) {
      const fixtures = await this.repo.getMatches(id);
      const startDay = dateOnly(nextStart);
      const endDay = dateOnly(nextEnd);
      const outOfRange = fixtures.filter((fixture) => {
        const fixtureDay = new Intl.DateTimeFormat("en-CA", { timeZone: effectiveTimeZone }).format(fixture.kickoffAt);
        return (startDay !== null && fixtureDay < startDay) || (endDay !== null && fixtureDay > endDay);
      });
      if (outOfRange.length) {
        throw new AppError("Season dates cannot exclude existing fixtures", 409, "SEASON_DATE_RANGE_LOCKED", {
          fixtures: outOfRange.map((fixture) => "Match " + fixture.matchNumber + " is outside the proposed season date range").join("; "),
        });
      }
    }
    const nextName = input.name === undefined ? current.name : input.name.trim();
    const normalizedName = normalizeSeasonName(nextName);
    if (input.name !== undefined && await this.repo.findByNormalizedName(normalizedName, id)) {
      throw new AppError("A season with this name already exists", 409, "DUPLICATE_SEASON_NAME", { name: "Season name must be unique" });
    }
    if (input.seasonNumber !== undefined && await this.repo.findByNumber(input.seasonNumber, id)) {
      throw new AppError("Season number already exists", 409, "DUPLICATE_SEASON_NUMBER", { seasonNumber: "Choose a unique edition number" });
    }

    const update: Partial<SeasonFields> = {};
    if (input.seasonNumber !== undefined) update.seasonNumber = input.seasonNumber;
    if (input.name !== undefined) {
      update.name = nextName;
      update.normalizedName = normalizedName;
    }
    if (input.year !== undefined) update.year = input.year;
    if (input.startDate !== undefined) update.startDate = input.startDate;
    if (input.endDate !== undefined) update.endDate = input.endDate;
    if (input.timeZone !== undefined) update.timeZone = input.timeZone;
    if (input.groupStageEnabled !== undefined) update.groupStageEnabled = input.groupStageEnabled;
    if (input.knockoutQualifiersPerGroup !== undefined) update.knockoutQualifiersPerGroup = input.knockoutQualifiersPerGroup;
    if (input.knockoutStages !== undefined) update.knockoutStages = input.knockoutStages;
    if (input.thirdPlaceMatchEnabled !== undefined) update.thirdPlaceMatchEnabled = input.thirdPlaceMatchEnabled;
    if (input.homeAndAwayFixtures !== undefined) update.homeAndAwayFixtures = input.homeAndAwayFixtures;
    if (input.fixtureFormats !== undefined) {
      const formats = getSeasonFixtureFormats(input.fixtureFormats, input.homeAndAwayFixtures ?? current.homeAndAwayFixtures ?? false);
      const enabled = input.knockoutStages ?? current.knockoutStages ?? DEFAULT_KNOCKOUT_STAGES;
      formats.knockoutStages = Object.fromEntries(
        Object.entries(formats.knockoutStages).filter(([stage]) => enabled.includes(stage as (typeof enabled)[number])),
      ) as typeof formats.knockoutStages;
      update.fixtureFormats = formats;
      update.homeAndAwayFixtures = formats.groupStage === "two_leg";
    } else if (input.homeAndAwayFixtures !== undefined) {
      const formats = getSeasonFixtureFormats(current.fixtureFormats, current.homeAndAwayFixtures ?? false);
      update.fixtureFormats = { ...formats, groupStage: input.homeAndAwayFixtures ? "two_leg" : "single_leg" };
    }
    if (input.auctionSettings) update.auctionSettings = { ...current.auctionSettings!, ...input.auctionSettings };
    if (input.pointsRules) update.pointsRules = { ...current.pointsRules!, ...input.pointsRules };
    if (input.standingsTieBreakers !== undefined || input.groupStageEnabled !== undefined) update.standingsTieBreakers = normalizeSeasonTieBreakers(input.standingsTieBreakers ?? current.standingsTieBreakers, input.groupStageEnabled ?? current.groupStageEnabled ?? true);
    if (input.matchRules) {
      const currentRules = current.matchRules;
      if (!currentRules) throw new AppError("Match rules are unavailable for this historical season", 409, "SEASON_RULES_UNAVAILABLE");
      update.matchRules = {
        ...currentRules,
        ...input.matchRules,
        extraTime: { ...currentRules.extraTime, ...input.matchRules.extraTime },
        penaltyShootout: { ...currentRules.penaltyShootout, ...input.matchRules.penaltyShootout },
      };
    }
    try {
      const updated = await this.repo.update(id, update, {
        requireNoFixturesForMatchRules: Boolean(
          input.pointsRules
          || input.standingsTieBreakers
          || input.matchRules
          || input.groupStageEnabled !== undefined
          || input.knockoutQualifiersPerGroup !== undefined
          || input.homeAndAwayFixtures !== undefined
          || input.fixtureFormats !== undefined,
        ),
        requireNoKnockoutFixtures: knockoutFormatChanged,
      });
      if (!updated) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
      return this.map(updated);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) this.throwDuplicateKey(error);
      throw error;
    }
  }

  async transition(id: string, input: SeasonLifecycleDto): Promise<SeasonResponseDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    const next = input.status;
    const allowed = isAllowedSeasonTransition(current.status, next);
    if (!allowed) throw new AppError("This season lifecycle transition is not allowed", 409, "INVALID_SEASON_TRANSITION", {
      status: current.status + " cannot transition to " + next,
    });

    if (current.status === "active" && (next === "draft" || next === "upcoming")) {
      if (next === "upcoming") await this.validateReadiness(current, false);
      const rollback = await this.repo.reopenActiveSeason(id, next);
      if (rollback.blockers.length) {
        throw new AppError(
          "This season cannot return to setup until its remaining historical records are cleared: " + rollback.blockers.join(" "),
          409,
          "SEASON_ROLLBACK_BLOCKED",
          { blockers: rollback.blockers.join("; ") },
        );
      }
      if (!rollback.season) {
        throw new AppError("Season state changed while returning it to setup. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
      }
      return this.map(rollback.season);
    }

    if (next === "draft") {
      const [lots, matches] = await Promise.all([this.repo.countLots(id), this.repo.countMatches(id)]);
      if (lots || matches) throw new AppError("Remove all auction lots and ensure no fixtures exist before returning this season to Draft. Sold player assignments and fixture history cannot be discarded.", 409, "SEASON_REOPEN_BLOCKED");
    } else {
      await this.validateReadiness(current, next === "active");
    }
    try {
      const updated = await this.repo.updateStatus(id, current.status, next);
      if (!updated) throw new AppError("Season state changed concurrently. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
      return this.map(updated);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new AppError("Another season is already Active", 409, "ACTIVE_SEASON_EXISTS", { status: "Only one Active season is allowed globally" });
      }
      throw error;
    }
  }

  async finalizeGroupStage(id: string): Promise<SeasonResponseDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (current.status !== "active") throw new AppError("Only an Active season can finalize its group stage.", 409, "SEASON_NOT_ACTIVE");
    if (current.groupStageEnabled === false) throw new AppError("Group stage is disabled for this season. No group-stage finalization is required.", 409, "GROUP_STAGE_DISABLED");
    if (current.isGroupStageCompleted) throw new AppError("The group stage is already finalized. Reopen it first if corrections are required.", 409, "GROUP_STAGE_ALREADY_COMPLETED");
    const result = await this.repo.finalizeGroupStage(id);
    if (result.blockers.length) throw new AppError("Cannot finalize the group stage: " + result.blockers.join("; "), 409, "GROUP_STAGE_FINALIZATION_BLOCKED", Object.fromEntries(result.blockers.map((message, index) => ["blocker." + (index + 1), message])));
    if (!result.season) throw new AppError("Season state changed while finalizing the group stage. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
    return this.map(result.season);
  }

  async reopenGroupStage(id: string): Promise<SeasonResponseDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (current.status !== "active") throw new AppError("Only an Active season can reopen its group stage.", 409, "SEASON_NOT_ACTIVE");
    if (current.groupStageEnabled === false) throw new AppError("Group stage is disabled for this season.", 409, "GROUP_STAGE_DISABLED");
    if (!current.isGroupStageCompleted) throw new AppError("The group stage is not finalized.", 409, "GROUP_STAGE_NOT_COMPLETED");
    const result = await this.repo.reopenGroupStage(id);
    if (result.blockers.length) throw new AppError("Cannot reopen the group stage: " + result.blockers.join("; "), 409, "GROUP_STAGE_REOPEN_BLOCKED", Object.fromEntries(result.blockers.map((message, index) => ["blocker." + (index + 1), message])));
    if (!result.season) throw new AppError("Season state changed while reopening the group stage. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
    return this.map(result.season);
  }

  async complete(id: string): Promise<SeasonResponseDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (current.status === "completed") return this.map(current);
    if (current.status !== "active") throw new AppError("Only the Active season can be completed", 409, "SEASON_NOT_ACTIVE");
    if (current.auctionLifecycleStatus !== "completed") throw new AppError("The auction must be completed before completing the season", 409, "AUCTION_NOT_COMPLETED");
    const result = await this.repo.completeIfReady(id);
    if (result.blockers.length) {
      throw new AppError("Season completion is blocked: " + result.blockers.join("; "), 422, "SEASON_COMPLETION_BLOCKED",
        Object.fromEntries(result.blockers.map((message, index) => ["blocker." + (index + 1), message])));
    }
    if (!result.season) throw new AppError("Season state changed concurrently. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
    return this.map(result.season);
  }

  async startAuction(id: string): Promise<SeasonResponseDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (!["upcoming", "active"].includes(current.status)) throw new AppError("Auction can only start in Upcoming or Active seasons", 409, "AUCTION_START_NOT_ALLOWED");
    if (current.auctionLifecycleStatus !== "not_started") throw new AppError("Auction has already started or completed", 409, "AUCTION_ALREADY_STARTED");
    const result = await this.repo.startAuctionIfReady(id);
    if (result.blockers.length) throw new AppError("Cannot start auction for this season: " + result.blockers.join("; "), 422, "AUCTION_START_BLOCKED",
      Object.fromEntries(result.blockers.map((message, index) => ["blocker." + (index + 1), message])));
    if (!result.season) throw new AppError("Season state changed while starting the auction. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
    return this.map(result.season);
  }

  async completeAuction(id: string): Promise<SeasonResponseDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (!["upcoming", "active"].includes(current.status)) throw new AppError("Auction can only be completed in Upcoming or Active seasons", 409, "AUCTION_COMPLETE_NOT_ALLOWED");
    if (current.auctionLifecycleStatus === "completed") throw new AppError("The auction is already completed", 409, "AUCTION_ALREADY_COMPLETED");
    if (current.auctionLifecycleStatus !== "in_progress") throw new AppError("Start the auction before completing it", 409, "AUCTION_NOT_STARTED");
    const result = await this.repo.completeAuctionIfReady(id);
    if (result.blockers.length) {
      throw new AppError("Auction completion is blocked: " + result.blockers.join("; "), 422, "AUCTION_COMPLETION_BLOCKED",
        Object.fromEntries(result.blockers.map((message, index) => ["blocker." + (index + 1), message])));
    }
    if (!result.season) throw new AppError("Season state changed while completing the auction. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
    return this.map(result.season);
  }

  async reopenAuction(id: string): Promise<SeasonResponseDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (!["upcoming", "active"].includes(current.status)) throw new AppError("Auction cannot be reopened after the season is Completed or Archived", 409, "AUCTION_REOPEN_NOT_ALLOWED");
    if (current.auctionLifecycleStatus !== "completed") throw new AppError("Only a completed auction can be reopened", 409, "AUCTION_NOT_COMPLETED");
    const result = await this.repo.reopenAuction(id);
    if (!result.season) throw new AppError("Season state changed while reopening the auction. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
    return this.map(result.season);
  }

  async archive(id: string): Promise<SeasonResponseDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (current.status !== "completed") throw new AppError("Only a Completed season can be archived", 409, "SEASON_ARCHIVE_BLOCKED");
    const archived = await this.repo.updateStatus(id, "completed", "archived");
    if (!archived) throw new AppError("Season state changed concurrently. Refresh and try again.", 409, "SEASON_STATE_CONFLICT");
    return this.map(archived);
  }

  async delete(id: string): Promise<void> {
    this.ensureId(id);
    try {
      const deleted = await this.repo.deleteIfEmptyDraft(id);
      if (!deleted) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    } catch (error) {
      if (error instanceof Error && error.message === "SEASON_NOT_FOUND") {
        throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
      }
      if (error instanceof Error && error.message === "SEASON_NOT_EMPTY_DRAFT") {
        throw new AppError("Only an empty Draft season can be deleted", 409, "SEASON_DELETE_BLOCKED");
      }
      if (error instanceof Error && error.message === "SEASON_DELETE_CONFLICT") {
        throw new AppError("Season changed while deletion was in progress. Refresh and try again.", 409, "SEASON_DELETE_CONFLICT");
      }
      if (error instanceof Error && error.message === "SEASON_HAS_DEPENDENCIES") {
        throw new AppError("This season has registrations, groups, auction lots or fixtures. Remove only unused setup records first; historical dependencies are never cascade-deleted.", 409, "SEASON_HAS_DEPENDENCIES");
      }
      throw error;
    }
  }

  async registerTeams(id: string, input: RegisterSeasonTeamsDto): Promise<SeasonTeamEntity[]> {
    this.ensureId(id);
    const season = await this.repo.findById(id);
    if (!season) throw new AppError("Season not found", 404, "SEASON_NOT_FOUND");
    if (!["draft", "upcoming"].includes(season.status)) throw new AppError("Team registration is frozen after the season becomes Active", 409, "SEASON_REGISTRATION_FROZEN");
    if (!season.auctionSettings) throw new AppError("Auction settings must be configured before registering teams", 422, "SEASON_CONFIG_REQUIRED");
    if (new Set(input.teamIds).size !== input.teamIds.length) throw new AppError("A team can only be registered once in a season", 422, "DUPLICATE_SEASON_TEAM");
    const existing = await this.seasonTeams.findBySeason(id);
    const known = new Set(existing.map((team) => String(team.teamRef)));
    if (input.teamIds.some((teamId) => known.has(teamId))) throw new AppError("One or more teams are already registered", 409, "DUPLICATE_SEASON_TEAM");
    if (existing.length + input.teamIds.length > season.auctionSettings.seasonTeamCount) throw new AppError("Season team limit exceeded", 422, "SEASON_TEAM_LIMIT");
    const records = await Promise.all(input.teamIds.map(async (teamId) => {
      if (!Types.ObjectId.isValid(teamId)) throw new AppError("Invalid team ID", 400, "INVALID_TEAM_ID");
      const team = await this.teams.findTeamById(teamId);
      if (!team || team.status !== "active") throw new AppError("Selected team is not an active permanent Team", 422, "INVALID_SEASON_TEAM");
      return {
        seasonRef: new Types.ObjectId(id),
        teamRef: new Types.ObjectId(teamId),
        displayName: team.name,
        logoSnapshot: team.logo,
        groupRef: null,
        managerRefs: [],
        status: "registered" as const,
      };
    }));
    try {
      return await this.repo.registerTeamsAtomically(id, records, season.auctionSettings.seasonTeamCount);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw new AppError("One or more teams are already registered in this season", 409, "DUPLICATE_SEASON_TEAM");
      if (error instanceof Error && error.message === "SEASON_TEAM_LIMIT") throw new AppError("Season team limit exceeded", 422, "SEASON_TEAM_LIMIT");
      if (error instanceof Error && error.message === "SEASON_TEAM_INACTIVE") throw new AppError("A selected permanent Team is no longer active", 409, "INVALID_SEASON_TEAM");
      if (error instanceof Error && error.message === "SEASON_REGISTRATION_FROZEN") throw new AppError("Team registration is frozen after the season becomes Active", 409, "SEASON_REGISTRATION_FROZEN");
      throw error;
    }
  }

  private async validateReadiness(season: SeasonEntity, requireAuctionCompleted = false): Promise<void> {
    if (requireAuctionCompleted && season.auctionLifecycleStatus !== "completed") {
      throw new AppError("Complete the auction before activating this season", 409, "AUCTION_NOT_COMPLETED", {
        auction: "Open the Auctions page, resolve every Pending lot, check all team roster limits, and complete the auction",
      });
    }
    if (!season.auctionSettings || !season.pointsRules || !season.standingsTieBreakers?.length || !season.matchRules) {
      throw new AppError("Complete the Season rules before moving it to Upcoming or Active", 422, "SEASON_CONFIG_INCOMPLETE");
    }
    const eligibleTeamCount = await this.repo.countEligibleSeasonTeams(String(season._id));
    if (eligibleTeamCount < 2) {
      throw new AppError("At least two eligible participating teams are required", 422, "SEASON_TEAMS_REQUIRED", {
        teams: "Register at least two teams that are not withdrawn, eliminated or completed",
      });
    }
    if (requireAuctionCompleted && eligibleTeamCount !== season.auctionSettings.seasonTeamCount) {
      throw new AppError("Registered participating teams must exactly match the configured season team count", 422, "SEASON_TEAM_COUNT_MISMATCH");
    }
    if (eligibleTeamCount > season.auctionSettings.seasonTeamCount) {
      throw new AppError("Registered participating teams exceed the configured team limit", 422, "SEASON_TEAM_LIMIT");
    }
    if (season.groupStageEnabled !== false) {
      const readiness = await this.repo.getGroupReadiness(String(season._id));
      const errors: Record<string, string> = {};
      if (readiness.groupCount === 0) errors.groups = "Create at least one season-scoped Group";
      if (readiness.unassignedTeamCount > 0) errors.unassignedTeams = readiness.unassignedTeamCount + " participating team(s) need a Group";
      if (readiness.undersizedGroups.length > 0) errors.groupSizes = "Every Group must contain at least two eligible teams: " + readiness.undersizedGroups.join(", ");
      if (requireAuctionCompleted && readiness.emptyGroups.length > 0) {
        errors.emptyGroups = "Remove unused groups before activating the season: " + readiness.emptyGroups.join(", ");
      }
      if (Object.keys(errors).length) throw new AppError("Season Groups-stage setup is incomplete", 422, "SEASON_GROUPS_INCOMPLETE", errors);
    }
  }

  private map(season: SeasonEntity, includeUnselectedOrganizers = false): SeasonResponseDto {
    return {
      _id: String(season._id),
      seasonNumber: season.seasonNumber,
      name: season.name,
      year: season.year,
      startDate: dateOnly(season.startDate),
      endDate: dateOnly(season.endDate),
      timeZone: season.timeZone,
      groupStageEnabled: season.groupStageEnabled ?? true,
      isGroupStageCompleted: season.isGroupStageCompleted ?? false,
      knockoutQualifiersPerGroup: season.knockoutQualifiersPerGroup ?? 1,
      knockoutStages: season.knockoutStages ?? DEFAULT_KNOCKOUT_STAGES,
      thirdPlaceMatchEnabled: season.thirdPlaceMatchEnabled ?? DEFAULT_THIRD_PLACE_MATCH_ENABLED,
      homeAndAwayFixtures: season.homeAndAwayFixtures ?? false,
      fixtureFormats: getSeasonFixtureFormats(season.fixtureFormats, season.homeAndAwayFixtures ?? false),
      organizingClubs: (season.organizingClubs ?? []).filter((item) => includeUnselectedOrganizers || item.isSelected !== false).map((item) => ({
        organizingClubRef: String(item.organizingClubRef),
        clubNameSnapshot: item.clubNameSnapshot,
        clubLogoSnapshot: item.clubLogoSnapshot ? { url: item.clubLogoSnapshot.url, publicId: item.clubLogoSnapshot.publicId } : null,
        isSelected: item.isSelected,
        displayOrder: item.displayOrder,
      })),
      organizingCommittee: (season.organizingCommittee ?? []).filter((item) => includeUnselectedOrganizers || item.isSelected !== false).map((item) => ({
        committeeMemberRef: String(item.committeeMemberRef),
        userRef: String(item.userRef),
        designation: item.designation,
        isSelected: item.isSelected,
        displayOrder: item.displayOrder,
        user: item.user ? {
          _id: String(item.user._id),
          name: item.user.name,
          profilePic: item.user.profilePic ?? null,
        } : null,
      })),
      status: season.status,
      historyCompleteness: season.historyCompleteness ?? "not_applicable",
      auctionSettings: season.auctionSettings,
      auctionLifecycleStatus: season.auctionLifecycleStatus,
      pointsRules: season.pointsRules,
      standingsTieBreakers: normalizeSeasonTieBreakers(season.standingsTieBreakers, season.groupStageEnabled ?? true),
      matchRules: season.matchRules ? {
        defaultMatchDurationMinutes: season.matchRules.defaultMatchDurationMinutes ?? 30,
        extraTime: season.matchRules.extraTime ?? { isAllowedByDefault: false, defaultDurationMinutes: 10 },
        penaltyShootout: season.matchRules.penaltyShootout ?? { isAllowedByDefault: true },
        shootoutCountsForMatchScore: false,
        shootoutCountsForPlayerGoals: false,
      } : null,
      createdAt: season.createdAt.toISOString(),
      updatedAt: season.updatedAt.toISOString(),
    };
  }

  private throwDuplicateKey(error: unknown): never {
    const key = (error as { keyPattern?: Record<string, number> }).keyPattern ?? {};
    if (key.seasonNumber) throw new AppError("Season number already exists", 409, "DUPLICATE_SEASON_NUMBER", { seasonNumber: "Choose a unique edition number" });
    throw new AppError("A season with this name already exists", 409, "DUPLICATE_SEASON_NAME", { name: "Season name must be unique" });
  }

  private ensureId(id: string): void {
    if (!Types.ObjectId.isValid(id)) throw new AppError("Invalid season ID", 400, "INVALID_ID");
  }
}
