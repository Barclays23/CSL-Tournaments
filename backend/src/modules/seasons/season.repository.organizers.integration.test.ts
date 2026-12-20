import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import test from "node:test";
import { SeasonRepository } from "./season.repository.js";
import { SeasonModel } from "./season.model.js";
import { OrganizingClubModel } from "../organizingClubs/organizingClub.model.js";
import { OrganizingCommitteeModel } from "../organizingCommittee/organizingCommittee.model.js";
import type { OrganizingCommitteeFields } from "../organizingCommittee/organizingCommittee.types.js";
import { UserModel } from "../users/user.model.js";
import type { CreateSeasonDto } from "./season.dto.js";

const uri = process.env.TEST_MONGODB_URI;
const skipReason = uri ? false : "TEST_MONGODB_URI is not configured (requires a MongoDB replica set)";

const seasonInput = (seasonNumber: number, name: string): CreateSeasonDto => ({
  seasonNumber,
  name,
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
});

async function clearMasterAndSeasonData(): Promise<void> {
  await Promise.all([
    SeasonModel.deleteMany({}).exec(),
    OrganizingClubModel.deleteMany({}).exec(),
    OrganizingCommitteeModel.deleteMany({}).exec(),
    UserModel.deleteMany({}).exec(),
  ]);
}

test("Season creation snapshots active organizing masters atomically", { skip: skipReason }, async (t) => {
  await mongoose.connect(uri!, { dbName: "csl_season_organizers_test" });
  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  await Promise.all([
    SeasonModel.init(),
    OrganizingClubModel.init(),
    OrganizingCommitteeModel.init(),
  ]);
  const repository = new SeasonRepository();

  await t.test("copies only active clubs and committee members in master display order", async () => {
    await clearMasterAndSeasonData();
    const activeClubLater = await OrganizingClubModel.create({
      name: "Active Club Later", logo: { url: "https://example.com/later.png", publicId: "clubs/later" },
      description: null, website: null, email: null, mobile: null, address: null,
      displayOrder: 20, status: "active", notes: null,
    });
    const activeClubFirst = await OrganizingClubModel.create({
      name: "Active Club First", logo: { url: "https://example.com/first.png", publicId: "clubs/first" },
      description: null, website: null, email: null, mobile: null, address: null,
      displayOrder: 5, status: "active", notes: null,
    });
    await OrganizingClubModel.create({
      name: "Inactive Club", logo: null, description: null, website: null, email: null,
      mobile: null, address: null, displayOrder: 1, status: "inactive", notes: null,
    });

    const laterUserRef = new Types.ObjectId();
    const firstUserRef = new Types.ObjectId();
    const defaultDesignationUserRef = new Types.ObjectId();
    await UserModel.collection.insertMany([
      { _id: laterUserRef, name: "Treasurer User", email: "treasurer-season-test@example.com", mobile: "9847000001", username: "treasurer-season-test", role: "user", profilePic: null, status: "active", createdAt: new Date(), updatedAt: new Date() },
      { _id: firstUserRef, name: "Secretary User", email: "secretary-season-test@example.com", mobile: "9847000002", username: "secretary-season-test", role: "admin", profilePic: null, status: "active", createdAt: new Date(), updatedAt: new Date() },
      { _id: defaultDesignationUserRef, name: "Default Committee User", email: "default-season-test@example.com", mobile: "9847000003", username: "default-season-test", role: "user", profilePic: null, status: "active", createdAt: new Date(), updatedAt: new Date() },
    ]);
    const activeCommitteeLater = await OrganizingCommitteeModel.create({
      userRef: laterUserRef, designation: "Treasurer", displayOrder: 20, status: "active", notes: null,
    });
    const activeCommitteeFirst = await OrganizingCommitteeModel.create({
      userRef: firstUserRef, designation: "General Secretary", displayOrder: 5, status: "active", notes: null,
    });
    await OrganizingCommitteeModel.create({
      userRef: new Types.ObjectId(), designation: "Inactive Member", displayOrder: 1, status: "inactive", notes: null,
    });
    const defaultDesignationMember = new OrganizingCommitteeModel({
      userRef: defaultDesignationUserRef, displayOrder: 10, status: "active", notes: null,
    } as OrganizingCommitteeFields);
    assert.equal(defaultDesignationMember.designation, "Committee Member");
    await defaultDesignationMember.save();

    const created = await repository.createSeason(seasonInput(9901, "Season Organizer Snapshot Test"), "season-organizer-snapshot-test");

    assert.deepEqual(
      created.organizingClubs?.map((item) => String(item.organizingClubRef)),
      [String(activeClubFirst._id), String(activeClubLater._id)],
    );
    assert.deepEqual(
      created.organizingCommittee?.map((item) => String(item.committeeMemberRef)),
      [String(activeCommitteeFirst._id), String(defaultDesignationMember._id), String(activeCommitteeLater._id)],
    );
    assert.equal(created.organizingClubs?.every((item) => item.isSelected), true);
    assert.equal(created.organizingCommittee?.every((item) => item.isSelected), true);
    assert.equal(created.organizingClubs?.[0]?.clubNameSnapshot, "Active Club First");
    assert.deepEqual(created.organizingClubs?.[0]?.clubLogoSnapshot, {
      url: "https://example.com/first.png",
      publicId: "clubs/first",
    });
    assert.equal(created.organizingCommittee?.[0]?.designation, "General Secretary");
    assert.equal(created.organizingCommittee?.[1]?.designation, "Committee Member");
    assert.equal(String(created.organizingCommittee?.[1]?.userRef), String(defaultDesignationUserRef));

    const committeeSnapshot = created.organizingCommittee?.[0] as unknown as Record<string, unknown>;
    assert.equal(Object.hasOwn(committeeSnapshot, "name"), false);
    assert.equal(Object.hasOwn(committeeSnapshot, "profilePic"), false);
    assert.equal(Object.hasOwn(committeeSnapshot, "email"), false);
    assert.equal(Object.hasOwn(committeeSnapshot, "mobile"), false);

    await OrganizingClubModel.updateOne(
      { _id: activeClubFirst._id },
      { $set: { name: "Renamed Master Club", logo: { url: "https://example.com/changed.png", publicId: "clubs/changed" } } },
    ).exec();
    await OrganizingCommitteeModel.updateOne(
      { _id: activeCommitteeFirst._id },
      { $set: { designation: "President" } },
    ).exec();

    const savedSeason = await SeasonModel.findById(created._id).lean().exec();
    assert.equal(savedSeason?.organizingClubs?.[0]?.clubNameSnapshot, "Active Club First");
    assert.deepEqual(savedSeason?.organizingClubs?.[0]?.clubLogoSnapshot, {
      url: "https://example.com/first.png",
      publicId: "clubs/first",
    });
    assert.equal(savedSeason?.organizingCommittee?.[0]?.designation, "General Secretary");
  });

  await t.test("an organizer assignment validation failure rolls back Season creation", async () => {
    await clearMasterAndSeasonData();
    await OrganizingClubModel.create({
      name: "Valid Active Club", logo: null, description: null, website: null, email: null,
      mobile: null, address: null, displayOrder: 0, status: "active", notes: null,
    });

    // Insert malformed legacy/master data below Mongoose validation to force the
    // embedded Season committee snapshot validation to fail inside the transaction.
    const invalidUserRef = new Types.ObjectId();
    await UserModel.collection.insertOne({
      _id: invalidUserRef,
      name: "Invalid Snapshot User",
      email: "invalid-snapshot-season-test@example.com",
      username: "invalid-snapshot-season-test",
      role: "user",
      profilePic: null,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await OrganizingCommitteeModel.collection.insertOne({
      _id: new Types.ObjectId(),
      userRef: invalidUserRef,
      designation: "X".repeat(81),
      displayOrder: 0,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await assert.rejects(
      () => repository.createSeason(seasonInput(9902, "Season Organizer Atomicity Test"), "season-organizer-atomicity-test"),
    );
    assert.equal(await SeasonModel.countDocuments({ seasonNumber: 9902 }).exec(), 0);
  });
});
