import assert from "node:assert/strict";
import test from "node:test";
import { OrganizingClubService } from "./organizingClubs/organizingClub.service.js";
import { OrganizingCommitteeService } from "./organizingCommittee/organizingCommittee.service.js";
import { organizingClubQuerySchema } from "./organizingClubs/organizingClub.schema.js";
import { organizingCommitteeQuerySchema } from "./organizingCommittee/organizingCommittee.schema.js";

test("organizing club list applies All, Active and Inactive filters", async () => {
  for (const [status, expected] of [
    ["", undefined],
    ["active", "active"],
    ["inactive", "inactive"],
  ] as const) {
    let received: Record<string, unknown> | undefined;
    const service = new OrganizingClubService({
      findMany: async (filter: Record<string, unknown>) => {
        received = filter;
        return { items: [], total: 0 };
      },
    } as never);
    const query = organizingClubQuerySchema.parse({ page: "1", limit: "10", status });
    await service.list(query);
    assert.deepEqual(received, expected ? { status: expected } : {});
  }
});

test("organizing committee list applies All, Active and Inactive filters", async () => {
  for (const [status, expected] of [
    ["", undefined],
    ["active", "active"],
    ["inactive", "inactive"],
  ] as const) {
    let received: Record<string, unknown> | undefined;
    const service = new OrganizingCommitteeService({
      findMany: async (filter: Record<string, unknown>) => {
        received = filter;
        return { items: [], total: 0 };
      },
    } as never);
    const query = organizingCommitteeQuerySchema.parse({ page: "1", limit: "10", status });
    await service.list(query);
    assert.deepEqual(received, expected ? { status: expected } : {});
  }
});
