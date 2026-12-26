import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import test from "node:test";
import { AppError } from "../../shared/errors/appError.js";
import { SeasonRepository } from "./season.repository.js";
import { SeasonService } from "./season.service.js";
import { SeasonModel } from "./season.model.js";
import { OrganizingClubModel } from "../organizingClubs/organizingClub.model.js";
import { OrganizingClubRepository } from "../organizingClubs/organizingClub.repository.js";
import { OrganizingClubService } from "../organizingClubs/organizingClub.service.js";
import { OrganizingCommitteeModel } from "../organizingCommittee/organizingCommittee.model.js";
import { OrganizingCommitteeRepository } from "../organizingCommittee/organizingCommittee.repository.js";
import { OrganizingCommitteeService } from "../organizingCommittee/organizingCommittee.service.js";
import { UserModel } from "../users/user.model.js";
import type { CreateSeasonDto } from "./season.dto.js";

const uri = process.env.TEST_MONGODB_URI;
const skipReason = uri ? false : "TEST_MONGODB_URI is not configured (requires a MongoDB replica set)";
const databaseName = "csl_season_organizer_management_test";

const seasonInput: CreateSeasonDto = {
  seasonNumber: 1,
  name: "Organizer Management Season",
  year: 2026,
  auctionSettings: {
    currency: "INR",
    budgetPerTeam: 10000,
    playersCount: 24,
    seasonTeamCount: 6,
    teamSquadSize: 10,
    iconPlayerLimit: 1,
    goalkeeperLimit: 1,
  },
};

test("season organizer management preserves snapshots, keeps User details private publicly and respects lifecycle", { skip: skipReason }, async (t) => {
  await mongoose.connect(uri!, { dbName: databaseName });
  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  await Promise.all([
    SeasonModel.init(),
    OrganizingClubModel.init(),
    OrganizingCommitteeModel.init(),
    UserModel.init(),
  ]);
  await Promise.all([
    SeasonModel.deleteMany({}).exec(),
    OrganizingClubModel.deleteMany({}).exec(),
    OrganizingCommitteeModel.deleteMany({}).exec(),
    UserModel.deleteMany({}).exec(),
  ]);

  const repository = new SeasonRepository();
  const service = new SeasonService(repository, {} as never, {} as never);
  const club = await OrganizingClubModel.create({
    name: "Original Season Club",
    logo: { url: "https://example.com/original-club.png", publicId: "clubs/original" },
    description: null,
    website: null,
    email: null,
    mobile: null,
    address: null,
    displayOrder: 1,
    status: "active",
    notes: null,
  });
  const user = await UserModel.create({
    name: "Committee User",
    email: "season-organizer-management@example.com",
    mobile: "9847000011",
    passwordHash: "not-used-in-tests",
    role: "user",
    profilePic: { url: "https://example.com/user.png", publicId: "users/committee" },
    status: "active",
  });
  const committeeMember = await OrganizingCommitteeModel.create({
    userRef: user._id,
    designation: "General Secretary",
    displayOrder: 1,
    status: "active",
    notes: null,
  });

  const blockedUser = await UserModel.create({
    name: "Blocked Committee User",
    email: "blocked-season-committee@example.com",
    passwordHash: "not-used-in-tests",
    role: "user",
    profilePic: null,
    status: "blocked",
  });
  const blockedCommittee = await OrganizingCommitteeModel.create({
    userRef: blockedUser._id,
    designation: "Blocked Secretary",
    displayOrder: 2,
    status: "active",
    notes: null,
  });

  const season = await repository.createSeason(seasonInput, "organizer-management-season");
  const seasonId = String(season._id);
  const clubId = String(club._id);
  const committeeId = String(committeeMember._id);

  assert.equal(season.organizingClubs?.length, 1);
  assert.equal(season.organizingCommittee?.length, 1);
  assert.equal(season.organizingCommittee?.[0]?.designation, "General Secretary");
  assert.equal(season.organizingCommittee?.some((item) => String(item.committeeMemberRef) === String(blockedCommittee._id)), false);

  let updated = await repository.updateOrganizers(seasonId, {
    organizingClubs: [{ organizingClubRef: clubId, isSelected: false }],
    organizingCommittee: [{ committeeMemberRef: committeeId, isSelected: false }],
  });
  assert.equal(updated?.organizingClubs?.[0]?.isSelected, false);
  assert.equal(updated?.organizingCommittee?.[0]?.isSelected, false);

  updated = await repository.updateOrganizers(seasonId, {
    organizingClubs: [{ organizingClubRef: clubId, isSelected: true }],
    organizingCommittee: [{ committeeMemberRef: committeeId, isSelected: true, designation: "Season Chairperson" }],
  });
  assert.equal(updated?.organizingClubs?.[0]?.isSelected, true);
  assert.equal(updated?.organizingCommittee?.[0]?.designation, "Season Chairperson");

  const unchangedMaster = await OrganizingCommitteeModel.findById(committeeMember._id).lean().exec();
  assert.equal(unchangedMaster?.designation, "General Secretary");

  await OrganizingClubModel.updateOne(
    { _id: club._id },
    { $set: { name: "Renamed Master Club", logo: { url: "https://example.com/new.png", publicId: "clubs/new" }, status: "inactive" } },
  ).exec();
  await OrganizingCommitteeModel.updateOne(
    { _id: committeeMember._id },
    { $set: { designation: "Master President", status: "inactive" } },
  ).exec();

  const publicSeason = await service.get(seasonId);
  const publicCommittee = publicSeason.organizingCommittee[0];
  assert.equal(publicSeason.organizingClubs[0]?.clubNameSnapshot, "Original Season Club");
  assert.equal(publicSeason.organizingClubs[0]?.clubLogoSnapshot?.url, "https://example.com/original-club.png");
  assert.equal(publicCommittee?.designation, "Season Chairperson");
  assert.equal(publicCommittee?.user?.name, "Committee User");
  assert.equal(publicCommittee?.user?.profilePic?.url, "https://example.com/user.png");
  assert.equal(Object.hasOwn(publicCommittee?.user ?? {}, "email"), false);
  assert.equal(Object.hasOwn(publicCommittee?.user ?? {}, "mobile"), false);

  const adminView = await service.getOrganizerManagement(seasonId);
  assert.equal(adminView.organizingCommittee[0]?.user?.email, "season-organizer-management@example.com");
  assert.equal(adminView.organizingCommittee[0]?.user?.mobile, "9847000011");
  assert.equal(adminView.organizingClubs.length, 1);
  assert.equal(adminView.organizingCommittee.length, 1);
  assert.equal(adminView.availableOrganizingCommittee.some((item) => item.committeeMemberRef === String(blockedCommittee._id)), false);

  await repository.updateOrganizers(seasonId, {
    organizingClubs: [{ organizingClubRef: clubId, isSelected: false }],
    organizingCommittee: [{ committeeMemberRef: committeeId, isSelected: false }],
  });
  const hiddenPublicSeason = await service.get(seasonId);
  assert.equal(hiddenPublicSeason.organizingClubs.length, 0);
  assert.equal(hiddenPublicSeason.organizingCommittee.length, 0);
  const hiddenAdminView = await service.getOrganizerManagement(seasonId);
  assert.equal(hiddenAdminView.organizingClubs.length, 1);
  assert.equal(hiddenAdminView.organizingCommittee.length, 1);

  const clubService = new OrganizingClubService(new OrganizingClubRepository());
  const committeeService = new OrganizingCommitteeService(new OrganizingCommitteeRepository());
  await assert.rejects(
    () => clubService.delete(clubId),
    (error: unknown) => error instanceof AppError && error.errorCode === "MASTER_RECORD_IN_USE",
  );
  await assert.rejects(
    () => committeeService.delete(committeeId),
    (error: unknown) => error instanceof AppError && error.errorCode === "MASTER_RECORD_IN_USE",
  );
  await assert.rejects(
    () => service.updateOrganizers(seasonId, { addOrganizingCommitteeRefs: [String(blockedCommittee._id)] }, String(user._id)),
    (error: unknown) => error instanceof AppError && error.errorCode === "SEASON_ORGANIZER_USER_BLOCKED",
  );

  const additionalClub = await OrganizingClubModel.create({
    name: "Added Active Club", logo: null, description: null, website: null, email: null,
    mobile: null, address: null, displayOrder: 5, status: "active", notes: null,
  });
  const additionalUser = await UserModel.create({
    name: "Added Committee User",
    email: "added-season-committee@example.com",
    mobile: "9847000012",
    passwordHash: "not-used-in-tests",
    role: "user",
    profilePic: null,
    status: "active",
  });
  const additionalCommittee = await OrganizingCommitteeModel.create({
    userRef: additionalUser._id,
    designation: "Treasurer",
    displayOrder: 5,
    status: "active",
    notes: null,
  });

  await repository.updateOrganizers(seasonId, {
    addOrganizingClubRefs: [String(additionalClub._id)],
    addOrganizingCommitteeRefs: [String(additionalCommittee._id)],
  });
  await repository.updateOrganizers(seasonId, {
    addOrganizingClubRefs: [String(additionalClub._id)],
    addOrganizingCommitteeRefs: [String(additionalCommittee._id)],
  });

  const withAdditions = await repository.findById(seasonId);
  assert.equal(withAdditions?.organizingClubs?.length, 2);
  assert.equal(withAdditions?.organizingCommittee?.length, 2);
  assert.equal(withAdditions?.organizingClubs?.filter((item) => String(item.organizingClubRef) === String(additionalClub._id)).length, 1);
  assert.equal(withAdditions?.organizingCommittee?.filter((item) => String(item.committeeMemberRef) === String(additionalCommittee._id)).length, 1);

  const administrator = await UserModel.create({
    name: "Audit Administrator",
    email: "organizer-audit-admin@example.com",
    passwordHash: "not-used-in-tests",
    role: "admin",
    profilePic: null,
    status: "active",
  });
  await SeasonModel.updateOne({ _id: new Types.ObjectId(seasonId) }, { $set: { status: "active" } }).exec();

  await assert.rejects(
    () => service.updateOrganizers(seasonId, {
      organizingClubs: [{ organizingClubRef: clubId, isSelected: true }],
    }, String(administrator._id)),
    (error: unknown) => error instanceof AppError && error.errorCode === "ACTIVE_SEASON_AUDIT_REQUIRED",
  );
  await assert.rejects(
    () => service.updateOrganizers(seasonId, {
      organizingCommittee: [{ committeeMemberRef: committeeId, designation: "Active Season Chair" }],
    }, String(administrator._id)),
    (error: unknown) => error instanceof AppError && error.errorCode === "ACTIVE_SEASON_ORGANIZERS_RESTRICTED",
  );

  await service.updateOrganizers(seasonId, {
    organizingClubs: [{ organizingClubRef: clubId, isSelected: true }],
    organizingCommittee: [{ committeeMemberRef: committeeId, isSelected: true }],
    reason: "Approved organizer selection correction",
  }, String(administrator._id));
  const auditedManagement = await service.getOrganizerManagement(seasonId);
  assert.equal(auditedManagement.organizerAuditHistory.length, 1);
  assert.equal(auditedManagement.organizerAuditHistory[0]?.actorName, "Audit Administrator");
  assert.equal(auditedManagement.organizerAuditHistory[0]?.reason, "Approved organizer selection correction");
  assert.equal(auditedManagement.organizerAuditHistory[0]?.changes.length, 2);

  // Master records created after activation can be opted into the active season.
  const lateClub = await OrganizingClubModel.create({
    name: "Late Active Season Club", logo: null, description: null, website: null, email: null,
    mobile: null, address: null, displayOrder: 8, status: "active", notes: null,
  });
  const lateUser = await UserModel.create({
    name: "Late Committee User",
    email: "late-season-committee@example.com",
    passwordHash: "not-used-in-tests",
    role: "user",
    profilePic: null,
    status: "active",
  });
  const lateCommittee = await OrganizingCommitteeModel.create({
    userRef: lateUser._id,
    designation: "Media Coordinator",
    displayOrder: 8,
    status: "active",
    notes: null,
  });

  await assert.rejects(
    () => service.updateOrganizers(seasonId, {
      addOrganizingClubRefs: [String(lateClub._id)],
      addOrganizingCommitteeRefs: [String(lateCommittee._id)],
    }, String(administrator._id)),
    (error: unknown) => error instanceof AppError && error.errorCode === "ACTIVE_SEASON_AUDIT_REQUIRED",
  );

  await service.updateOrganizers(seasonId, {
    addOrganizingClubRefs: [String(lateClub._id)],
    addOrganizingCommitteeRefs: [String(lateCommittee._id)],
    reason: "Opt in newly created organizer records",
  }, String(administrator._id));

  const activeSeasonPublic = await service.get(seasonId);
  assert.equal(activeSeasonPublic.organizingClubs.some((item) => item.organizingClubRef === String(lateClub._id)), true);
  const latePublicMember = activeSeasonPublic.organizingCommittee.find(
    (item) => item.committeeMemberRef === String(lateCommittee._id),
  );
  assert.equal(latePublicMember?.isSelected, true);
  assert.equal(latePublicMember?.user?.name, "Late Committee User");

  const afterActiveAdditions = await service.getOrganizerManagement(seasonId);
  assert.equal(afterActiveAdditions.organizerAuditHistory.length, 2);
  assert.equal(afterActiveAdditions.organizerAuditHistory[1]?.reason, "Opt in newly created organizer records");
  assert.equal(afterActiveAdditions.organizerAuditHistory[1]?.changes.length, 2);
  assert.equal(afterActiveAdditions.organizerAuditHistory[1]?.changes.every(
    (change) => change.previousIsSelected === false && change.nextIsSelected === true,
  ), true);

  await SeasonModel.updateOne({ _id: new Types.ObjectId(seasonId) }, { $set: { status: "completed" } }).exec();
  await assert.rejects(
    () => repository.updateOrganizers(seasonId, { organizingClubs: [{ organizingClubRef: clubId, isSelected: false }] }),
    (error: unknown) => error instanceof AppError && error.errorCode === "SEASON_READ_ONLY",
  );
});
