import assert from "node:assert/strict";
import test from "node:test";
import { seasonOrganizersUpdateSchema } from "./season.schema.js";

const clubId = "507f1f77bcf86cd799439011";
const committeeId = "507f1f77bcf86cd799439012";

test("season organizer update schema accepts selection, designation and active-master additions", () => {
  const parsed = seasonOrganizersUpdateSchema.parse({
    organizingClubs: [{ organizingClubRef: clubId, isSelected: false }],
    organizingCommittee: [{ committeeMemberRef: committeeId, designation: "Season Chair" }],
    addOrganizingClubRefs: ["507f1f77bcf86cd799439013"],
    addOrganizingCommitteeRefs: ["507f1f77bcf86cd799439014"],
  });
  assert.equal(parsed.organizingCommittee?.[0]?.designation, "Season Chair");
});

test("season organizer update schema rejects duplicate references and empty updates", () => {
  assert.throws(() => seasonOrganizersUpdateSchema.parse({}));
  assert.throws(() => seasonOrganizersUpdateSchema.parse({
    addOrganizingClubRefs: [clubId, clubId],
  }));
  assert.throws(() => seasonOrganizersUpdateSchema.parse({
    organizingClubs: [
      { organizingClubRef: clubId, isSelected: true },
      { organizingClubRef: clubId, isSelected: false },
    ],
  }));
});

test("season organizer update schema rejects malformed IDs and invalid season designations", () => {
  assert.throws(() => seasonOrganizersUpdateSchema.parse({
    addOrganizingCommitteeRefs: ["not-an-object-id"],
  }));
  assert.throws(() => seasonOrganizersUpdateSchema.parse({
    organizingCommittee: [{ committeeMemberRef: committeeId, designation: "x" }],
  }));
  assert.throws(() => seasonOrganizersUpdateSchema.parse({
    organizingCommittee: [{ committeeMemberRef: committeeId, isSelected: true, designation: "x".repeat(81) }],
  }));
});
