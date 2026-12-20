import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { buildSeasonOrganizerSnapshots } from "./season.organizers.js";
import { SeasonModel } from "./season.model.js";

test("season organizer snapshots include only active records in master display order", () => {
  const firstClubId = new Types.ObjectId();
  const secondClubId = new Types.ObjectId();
  const inactiveClubId = new Types.ObjectId();
  const firstMemberId = new Types.ObjectId();
  const secondMemberId = new Types.ObjectId();
  const inactiveMemberId = new Types.ObjectId();
  const firstUserId = new Types.ObjectId();
  const secondUserId = new Types.ObjectId();

  const snapshots = buildSeasonOrganizerSnapshots([
    { _id: secondClubId, name: "Second Club", logo: null, displayOrder: 20, status: "active" },
    { _id: inactiveClubId, name: "Inactive Club", logo: null, displayOrder: 1, status: "inactive" },
    { _id: firstClubId, name: "First Club", logo: { url: "https://example.com/logo.png", publicId: "clubs/first" }, displayOrder: 5, status: "active" },
  ], [
    { _id: secondMemberId, userRef: secondUserId, designation: "Treasurer", displayOrder: 20, status: "active" },
    { _id: inactiveMemberId, userRef: new Types.ObjectId(), designation: "Inactive", displayOrder: 1, status: "inactive" },
    { _id: firstMemberId, userRef: firstUserId, designation: "General Secretary", displayOrder: 5, status: "active" },
  ]);

  assert.deepEqual(snapshots.organizingClubs.map((item) => item.organizingClubRef), [firstClubId, secondClubId]);
  assert.deepEqual(snapshots.organizingCommittee.map((item) => item.committeeMemberRef), [firstMemberId, secondMemberId]);
  assert.equal(snapshots.organizingClubs.every((item) => item.isSelected), true);
  assert.equal(snapshots.organizingCommittee.every((item) => item.isSelected), true);
  assert.equal(snapshots.organizingClubs[0]?.clubNameSnapshot, "First Club");
  assert.deepEqual(snapshots.organizingClubs[0]?.clubLogoSnapshot, { url: "https://example.com/logo.png", publicId: "clubs/first" });
});

test("season committee designation is copied from the active master record", () => {
  const userRef = new Types.ObjectId();
  const snapshots = buildSeasonOrganizerSnapshots([], [{
    _id: new Types.ObjectId(),
    userRef,
    designation: "General Secretary",
    displayOrder: 7,
    status: "active",
  }]);

  assert.equal(snapshots.organizingCommittee[0]?.designation, "General Secretary");
  assert.equal(snapshots.organizingCommittee[0]?.userRef, userRef);
});

test("season organizer snapshots reject duplicate master and User references", () => {
  const clubId = new Types.ObjectId();
  const duplicateClub = { _id: clubId, name: "Club", logo: null, displayOrder: 0, status: "active" as const };
  assert.throws(
    () => buildSeasonOrganizerSnapshots([duplicateClub, duplicateClub], []),
    (error: unknown) => error instanceof AppError && error.errorCode === "DUPLICATE_SEASON_ORGANIZER_REFERENCE",
  );

  const userRef = new Types.ObjectId();
  const committeeMember = (id: Types.ObjectId) => ({
    _id: id, userRef, designation: "Committee Member", displayOrder: 0, status: "active" as const,
  });
  assert.throws(
    () => buildSeasonOrganizerSnapshots([], [committeeMember(new Types.ObjectId()), committeeMember(new Types.ObjectId())]),
    (error: unknown) => error instanceof AppError && error.errorCode === "DUPLICATE_SEASON_ORGANIZER_REFERENCE",
  );
});

test("season organizer snapshots do not change when master source objects change", () => {
  const club = {
    _id: new Types.ObjectId(), name: "Original Club",
    logo: { url: "https://example.com/original.png", publicId: "clubs/original" },
    displayOrder: 3, status: "active" as const,
  };
  const committee = {
    _id: new Types.ObjectId(), userRef: new Types.ObjectId(),
    designation: "Original Designation", displayOrder: 4, status: "active" as const,
  };
  const snapshots = buildSeasonOrganizerSnapshots([club], [committee]);

  club.name = "Updated Club";
  club.logo.url = "https://example.com/updated.png";
  club.logo.publicId = "clubs/updated";
  committee.designation = "Updated Designation";

  assert.equal(snapshots.organizingClubs[0]?.clubNameSnapshot, "Original Club");
  assert.deepEqual(snapshots.organizingClubs[0]?.clubLogoSnapshot, {
    url: "https://example.com/original.png",
    publicId: "clubs/original",
  });
  assert.equal(snapshots.organizingCommittee[0]?.designation, "Original Designation");
});

test("Season schema rejects duplicate embedded club, committee and User references", async () => {
  const clubRef = new Types.ObjectId();
  const committeeRef = new Types.ObjectId();
  const userRef = new Types.ObjectId();
  const season = new SeasonModel({
    seasonNumber: 9988,
    name: "Duplicate Organizer Test",
    normalizedName: "duplicate-organizer-test",
    year: 2026,
    organizingClubs: [
      { organizingClubRef: clubRef, clubNameSnapshot: "Club A", clubLogoSnapshot: null, isSelected: true, displayOrder: 0 },
      { organizingClubRef: clubRef, clubNameSnapshot: "Club A", clubLogoSnapshot: null, isSelected: true, displayOrder: 1 },
    ],
  });
  await assert.rejects(season.validate(), /same organizing club/);

  const duplicateCommittee = new SeasonModel({
    seasonNumber: 9989,
    name: "Duplicate Committee Test",
    normalizedName: "duplicate-committee-test",
    year: 2026,
    organizingCommittee: [
      { committeeMemberRef: committeeRef, userRef, designation: "Member", isSelected: true, displayOrder: 0 },
      { committeeMemberRef: new Types.ObjectId(), userRef, designation: "Treasurer", isSelected: true, displayOrder: 1 },
    ],
  });
  await assert.rejects(duplicateCommittee.validate(), /duplicate organizing committee members or Users/);
});
