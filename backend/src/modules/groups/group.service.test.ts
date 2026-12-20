import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import { GroupService } from "./group.service.js";

const seasonId = "507f1f77bcf86cd799439011";
const groupId = "507f1f77bcf86cd799439012";

function createService(overrides: Record<string, unknown> = {}) {
  const group = {
    _id: new Types.ObjectId(groupId),
    seasonRef: new Types.ObjectId(seasonId),
    groupName: "Group A",
    displayOrder: 1,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
  };
  let deleteCalls = 0;
  const repository = {
    getSeasonState: async () => ({ status: "draft", groupStageEnabled: false }),
    findInSeason: async () => group,
    countMatchReferences: async () => 0,
    deleteInSeason: async () => { deleteCalls += 1; return true; },
    ...overrides,
  };
  return {
    service: new GroupService(repository as never),
    getDeleteCalls: () => deleteCalls,
  };
}

test("deletes an unused group even when group stage is disabled and registrations may be assigned", async () => {
  const instance = createService();
  await assert.doesNotReject(() => instance.service.delete(seasonId, groupId));
  assert.equal(instance.getDeleteCalls(), 1);
});

test("blocks group deletion while a fixture references the group or its assigned teams", async () => {
  const instance = createService({
    countMatchReferences: async () => 2,
  });
  await assert.rejects(
    () => instance.service.delete(seasonId, groupId),
    (error: unknown) => error instanceof AppError
      && error.statusCode === 409
      && error.errorCode === "GROUP_REFERENCED",
  );
  assert.equal(instance.getDeleteCalls(), 0);
});

test("does not delete a group belonging to another season or a missing group", async () => {
  const instance = createService({ findInSeason: async () => null });
  await assert.rejects(
    () => instance.service.delete(seasonId, groupId),
    (error: unknown) => error instanceof AppError
      && error.statusCode === 404
      && error.errorCode === "GROUP_NOT_FOUND",
  );
  assert.equal(instance.getDeleteCalls(), 0);
});
