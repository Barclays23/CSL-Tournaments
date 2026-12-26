import assert from "node:assert/strict";
import test from "node:test";
import { seasonOrganizersUpdateSchema } from "./season.schema.js";

const clubId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const committeeMemberId = "bbbbbbbbbbbbbbbbbbbbbbbb";

test("season organizer update schema accepts and trims an audit reason", () => {
  const parsed = seasonOrganizersUpdateSchema.parse({
    addOrganizingClubRefs: [clubId],
    addOrganizingCommitteeRefs: [committeeMemberId],
    reason: "  Approved active-season organizer additions  ",
  });

  assert.equal(parsed.reason, "Approved active-season organizer additions");
});

test("season organizer update schema still allows updates without a reason outside active-season rules", () => {
  const parsed = seasonOrganizersUpdateSchema.parse({
    organizingClubs: [{ organizingClubRef: clubId, isSelected: false }],
  });

  assert.equal(parsed.reason, undefined);
});

test("season organizer update schema rejects blank or overlong audit reasons", () => {
  assert.throws(() => seasonOrganizersUpdateSchema.parse({
    addOrganizingClubRefs: [clubId],
    reason: "  ",
  }));

  assert.throws(() => seasonOrganizersUpdateSchema.parse({
    addOrganizingClubRefs: [clubId],
    reason: "x".repeat(501),
  }));
});
