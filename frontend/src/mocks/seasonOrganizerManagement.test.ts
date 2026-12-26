import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createMockObjectId } from "./objectId.js";
import { resetMockSeasonRepositoryState } from "./matchEngineTestUtils.js";
import { commitSeasonDb, readSeasonDb } from "./seasonStore.js";
import type { MockOrganizingClub, MockOrganizingCommittee, MockUser } from "./seasonSeed.js";
import { seasonPreviewRepository } from "./seasonRepository.js";

const timestamp = "2026-12-21T00:00:00.000Z";

function addMockUser(name: string, email: string): MockUser {
  const db = readSeasonDb();
  const source = db.users[0];
  if (!source) throw new Error("The preview database must contain a User to copy");
  const user: MockUser = {
    ...source,
    _id: createMockObjectId(),
    name,
    email,
    mobile: "9847000099",
    profilePic: { url: "https://example.com/mock-user.png", publicId: "users/mock-organizer" },
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  db.users.push(user);
  commitSeasonDb(db);
  return user;
}

function addMockMasters() {
  const db = readSeasonDb();
  const source = db.users[0];
  if (!source) throw new Error("The preview database must contain a User to copy");
  const user: MockUser = {
    ...source,
    _id: createMockObjectId(),
    name: "Season Committee User",
    email: "season-committee@example.com",
    mobile: "9847000088",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  db.users.push(user);
  const club: MockOrganizingClub = {
    _id: createMockObjectId(), name: "Season Club Snapshot", logo: { url: "https://example.com/club-snapshot.png", publicId: "clubs/snapshot" },
    description: null, website: null, email: null, mobile: null, address: null, displayOrder: 1,
    status: "active", notes: null, createdAt: timestamp, updatedAt: timestamp,
  };
  const committee: MockOrganizingCommittee = {
    _id: createMockObjectId(), userRef: user._id, designation: "General Secretary",
    displayOrder: 1, status: "active", notes: null, createdAt: timestamp, updatedAt: timestamp,
  };
  const inactiveClub: MockOrganizingClub = {
    ...club, _id: createMockObjectId(), name: "Inactive Club", status: "inactive", displayOrder: 2,
  };
  db.organizingClubs.push(club, inactiveClub);
  db.organizingCommittee.push(committee);
  commitSeasonDb(db);
  return { club, committee, user };
}

function nextSeasonInput() {
  const db = readSeasonDb();
  const seasonNumber = Math.max(0, ...db.seasons.map((season) => season.seasonNumber)) + 10;
  return {
    seasonNumber,
    name: `Organizer Workflow Season ${seasonNumber}`,
    year: 2026,
    auctionSettings: {
      currency: "INR" as const,
      budgetPerTeam: 10000,
      playersCount: 24,
      seasonTeamCount: 6,
      teamSquadSize: 10,
      iconPlayerLimit: 1,
      goalkeeperLimit: 1,
    },
  };
}

beforeEach(() => resetMockSeasonRepositoryState());

test("mock season organizer workflow preserves snapshots, private data boundaries and duplicate protection", async () => {
  const { club, committee, user } = addMockMasters();
  const created = await seasonPreviewRepository.createSeason(nextSeasonInput());
  const seasonId = created.data._id;

  assert.equal(created.data.organizingClubs?.length, 1);
  assert.equal(created.data.organizingCommittee?.length, 1);
  assert.equal(created.data.organizingClubs?.[0]?.clubNameSnapshot, "Season Club Snapshot");

  await seasonPreviewRepository.updateSeasonOrganizers(seasonId, {
    organizingClubs: [{ organizingClubRef: club._id, isSelected: false }],
    organizingCommittee: [{ committeeMemberRef: committee._id, isSelected: false }],
  });
  let management = (await seasonPreviewRepository.getSeasonOrganizerManagement(seasonId)).data;
  assert.equal(management.organizingClubs[0]?.isSelected, false);
  assert.equal(management.organizingCommittee[0]?.isSelected, false);

  await seasonPreviewRepository.updateSeasonOrganizers(seasonId, {
    organizingClubs: [{ organizingClubRef: club._id, isSelected: true }],
    organizingCommittee: [{ committeeMemberRef: committee._id, isSelected: true, designation: "Season Chairperson" }],
  });
  let db = readSeasonDb();
  assert.equal(db.organizingCommittee.find((item) => item._id === committee._id)?.designation, "General Secretary");
  assert.equal(db.seasons.find((item) => item._id === seasonId)?.organizingCommittee?.[0]?.designation, "Season Chairperson");

  const additionalUser = addMockUser("New Committee User", "new-season-committee@example.com");
  db = readSeasonDb();
  const additionalClub: MockOrganizingClub = {
    _id: createMockObjectId(), name: "Added Club", logo: null, description: null, website: null,
    email: null, mobile: null, address: null, displayOrder: 5, status: "active",
    notes: null, createdAt: timestamp, updatedAt: timestamp,
  };
  const additionalCommittee: MockOrganizingCommittee = {
    _id: createMockObjectId(), userRef: additionalUser._id, designation: "Treasurer",
    displayOrder: 5, status: "active", notes: null, createdAt: timestamp, updatedAt: timestamp,
  };
  db.organizingClubs.push(additionalClub);
  db.organizingCommittee.push(additionalCommittee);
  commitSeasonDb(db);

  await seasonPreviewRepository.updateSeasonOrganizers(seasonId, {
    addOrganizingClubRefs: [additionalClub._id],
    addOrganizingCommitteeRefs: [additionalCommittee._id],
  });
  await seasonPreviewRepository.updateSeasonOrganizers(seasonId, {
    addOrganizingClubRefs: [additionalClub._id],
    addOrganizingCommitteeRefs: [additionalCommittee._id],
  });
  management = (await seasonPreviewRepository.getSeasonOrganizerManagement(seasonId)).data;
  assert.equal(management.organizingClubs.length, 2);
  assert.equal(management.organizingCommittee.length, 2);

  db = readSeasonDb();
  const clubMaster = db.organizingClubs.find((item) => item._id === club._id);
  const committeeMaster = db.organizingCommittee.find((item) => item._id === committee._id);
  assert.ok(clubMaster);
  assert.ok(committeeMaster);
  clubMaster.name = "Master Club Renamed";
  clubMaster.status = "inactive";
  committeeMaster.designation = "Master President";
  committeeMaster.status = "inactive";
  commitSeasonDb(db);

  const season = (await seasonPreviewRepository.getSeasons()).data.find((item) => item._id === seasonId);
  assert.equal(season?.organizingClubs?.[0]?.clubNameSnapshot, "Season Club Snapshot");
  assert.equal(season?.organizingCommittee?.[0]?.designation, "Season Chairperson");
  assert.equal(season?.organizingCommittee?.[0]?.user?.name, user.name);

  const publicMember = season?.organizingCommittee?.[0]?.user;
  assert.ok(publicMember);
  assert.equal(Object.hasOwn(publicMember, "email"), false);
  assert.equal(Object.hasOwn(publicMember, "mobile"), false);
  const adminMember = management.organizingCommittee.find((item) => item.committeeMemberRef === committee._id);
  assert.equal(adminMember?.user?.email, "season-committee@example.com");
  assert.equal(adminMember?.user?.mobile, "9847000088");
});

test("mock organizer management preserves read-only rules for completed and archived seasons", async () => {
  const { club } = addMockMasters();
  const created = await seasonPreviewRepository.createSeason(nextSeasonInput());
  const db = readSeasonDb();
  const season = db.seasons.find((item) => item._id === created.data._id);
  assert.ok(season);
  season.status = "completed";
  commitSeasonDb(db);

  await assert.rejects(
    () => seasonPreviewRepository.updateSeasonOrganizers(created.data._id, {
      organizingClubs: [{ organizingClubRef: club._id, isSelected: false }],
    }),
  );
});


test("mock active-season organizer changes require an audit reason and preserve public selection filtering", async () => {
  const { club, committee } = addMockMasters();
  const created = await seasonPreviewRepository.createSeason(nextSeasonInput());
  const seasonId = created.data._id;

  await seasonPreviewRepository.updateSeasonOrganizers(seasonId, {
    organizingClubs: [{ organizingClubRef: club._id, isSelected: false }],
    organizingCommittee: [{ committeeMemberRef: committee._id, isSelected: false }],
  });
  const db = readSeasonDb();
  const seasonRecord = db.seasons.find((item) => item._id === seasonId);
  assert.ok(seasonRecord);
  const hiddenPublic = (await seasonPreviewRepository.getSeasons()).data.find((item) => item._id === seasonId);
  assert.equal(hiddenPublic?.organizingClubs?.length, 0);
  assert.equal(hiddenPublic?.organizingCommittee?.length, 0);
  const hiddenAdmin = (await seasonPreviewRepository.getSeasonOrganizerManagement(seasonId)).data;
  assert.equal(hiddenAdmin.organizingClubs.length, 1);
  assert.equal(hiddenAdmin.organizingCommittee.length, 1);
  seasonRecord.status = "active";
  commitSeasonDb(db);

  await assert.rejects(() => seasonPreviewRepository.updateSeasonOrganizers(seasonId, {
    organizingClubs: [{ organizingClubRef: club._id, isSelected: true }],
  }));

  await assert.rejects(() => seasonPreviewRepository.updateSeasonOrganizers(seasonId, {
    organizingCommittee: [{ committeeMemberRef: committee._id, designation: "Active Chair" }],
  }));

  const addClub = {
    _id: createMockObjectId(), name: "Active-season new club", logo: null, description: null,
    website: null, email: null, mobile: null, address: null, displayOrder: 9, status: "active" as const,
    notes: null, createdAt: timestamp, updatedAt: timestamp,
  };
  const addUser = addMockUser("Active-season committee user", "active-season-committee@example.com");
  const addCommittee: MockOrganizingCommittee = {
    _id: createMockObjectId(), userRef: addUser._id, designation: "Media Coordinator",
    displayOrder: 9, status: "active", notes: null, createdAt: timestamp, updatedAt: timestamp,
  };
  const updatedDb = readSeasonDb();
  updatedDb.organizingClubs.push(addClub);
  updatedDb.organizingCommittee.push(addCommittee);
  commitSeasonDb(updatedDb);
  await assert.rejects(() => seasonPreviewRepository.updateSeasonOrganizers(seasonId, {
    addOrganizingClubRefs: [addClub._id],
    addOrganizingCommitteeRefs: [addCommittee._id],
  }));

  await seasonPreviewRepository.updateSeasonOrganizers(seasonId, {
    addOrganizingClubRefs: [addClub._id],
    addOrganizingCommitteeRefs: [addCommittee._id],
    reason: "Opt in newly created active-season organizers",
  });

  await seasonPreviewRepository.updateSeasonOrganizers(seasonId, {
    organizingClubs: [{ organizingClubRef: club._id, isSelected: true }],
    organizingCommittee: [{ committeeMemberRef: committee._id, isSelected: true }],
    reason: "Approved active-season selection correction",
  });

  const management = (await seasonPreviewRepository.getSeasonOrganizerManagement(seasonId)).data;
  assert.equal(management.organizingClubs.length, 2);
  assert.equal(management.organizingCommittee.length, 2);
  assert.equal(management.organizerAuditHistory.length, 2);
  assert.equal(management.organizerAuditHistory[0]?.reason, "Opt in newly created active-season organizers");
  assert.equal(management.organizerAuditHistory[0]?.changes.length, 2);
  assert.equal(management.organizerAuditHistory[1]?.reason, "Approved active-season selection correction");
  assert.equal(management.organizerAuditHistory[1]?.changes.length, 2);
});

test("mock season organizer snapshots and additions reject blocked committee Users", async () => {
  const blockedUser = addMockUser("Blocked Committee User", "blocked-committee@example.com");
  const db = readSeasonDb();
  const blocked = db.users.find((item) => item._id === blockedUser._id);
  assert.ok(blocked);
  blocked.status = "blocked";
  const blockedCommittee: MockOrganizingCommittee = {
    _id: createMockObjectId(), userRef: blockedUser._id, designation: "Blocked Secretary",
    displayOrder: 9, status: "active", notes: null, createdAt: timestamp, updatedAt: timestamp,
  };
  db.organizingCommittee.push(blockedCommittee);
  commitSeasonDb(db);

  const created = await seasonPreviewRepository.createSeason(nextSeasonInput());
  assert.equal(created.data.organizingCommittee?.some((item) => item.committeeMemberRef === blockedCommittee._id), false);
  await assert.rejects(() => seasonPreviewRepository.updateSeasonOrganizers(created.data._id, {
    addOrganizingCommitteeRefs: [blockedCommittee._id],
  }));
  const management = (await seasonPreviewRepository.getSeasonOrganizerManagement(created.data._id)).data;
  assert.equal(management.availableOrganizingCommittee.some((item) => item.committeeMemberRef === blockedCommittee._id), false);
});
