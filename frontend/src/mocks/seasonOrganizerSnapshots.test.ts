import assert from "node:assert/strict";
import test from "node:test";
import { buildMockSeasonOrganizerSnapshots } from "./seasonOrganizerSnapshots.js";
import type { MockOrganizingClub, MockOrganizingCommittee } from "@/mocks/seasonSeed";

const timestamp = "2026-12-01T00:00:00.000Z";
const club = (id: string, name: string, status: "active" | "inactive", displayOrder: number): MockOrganizingClub => ({
  _id: id, name, logo: null, description: null, website: null, email: null, mobile: null,
  address: null, displayOrder, status, notes: null, createdAt: timestamp, updatedAt: timestamp,
});
const member = (id: string, userRef: string, designation: string, status: "active" | "inactive", displayOrder: number): MockOrganizingCommittee => ({
  _id: id, userRef, designation, displayOrder, status, notes: null, createdAt: timestamp, updatedAt: timestamp,
});

test("mock season organizer snapshots include only active clubs and committee members", () => {
  const result = buildMockSeasonOrganizerSnapshots([
    club("club-b", "Club B", "active", 20),
    club("club-off", "Club Off", "inactive", 1),
    club("club-a", "Club A", "active", 5),
  ], [
    member("member-b", "user-b", "Treasurer", "active", 20),
    member("member-off", "user-off", "Inactive", "inactive", 1),
    member("member-a", "user-a", "General Secretary", "active", 5),
  ]);
  assert.deepEqual(result.organizingClubs.map((item) => item.organizingClubRef), ["club-a", "club-b"]);
  assert.deepEqual(result.organizingCommittee.map((item) => item.committeeMemberRef), ["member-a", "member-b"]);
  assert.equal(result.organizingClubs.every((item) => item.isSelected), true);
  assert.equal(result.organizingCommittee.every((item) => item.isSelected), true);
});

test("mock season copies current committee designation and keeps snapshots independent", () => {
  const sourceClub = club("club-a", "Original Club", "active", 2);
  sourceClub.logo = { url: "https://example.com/club.png", publicId: "clubs/a" };
  const sourceMember = member("member-a", "user-a", "General Secretary", "active", 3);
  const result = buildMockSeasonOrganizerSnapshots([sourceClub], [sourceMember]);
  sourceClub.name = "Updated Club";
  sourceClub.logo.url = "https://example.com/updated.png";
  sourceMember.designation = "President";
  assert.equal(result.organizingClubs[0]?.clubNameSnapshot, "Original Club");
  assert.deepEqual(result.organizingClubs[0]?.clubLogoSnapshot, { url: "https://example.com/club.png", publicId: "clubs/a" });
  assert.equal(result.organizingCommittee[0]?.designation, "General Secretary");
});

test("mock season organizer snapshots reject duplicate references", () => {
  assert.throws(() => buildMockSeasonOrganizerSnapshots([
    club("club-a", "Club A", "active", 0), club("club-a", "Club A", "active", 0),
  ], []), /Duplicate organizing club/);
  assert.throws(() => buildMockSeasonOrganizerSnapshots([], [
    member("member-a", "user-a", "Member A", "active", 0),
    member("member-b", "user-a", "Member B", "active", 1),
  ]), /Duplicate organizing club/);
});
