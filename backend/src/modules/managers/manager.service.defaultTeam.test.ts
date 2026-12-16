import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { ManagerService } from "./manager.service.js";
import type { IManagerRepository } from "./manager.interfaces.js";
import type { ManagerEntity, ManagerFields } from "./manager.types.js";
import type { ITeamRepository } from "../teams/team.interfaces.js";
import type { TeamEntity } from "../teams/team.types.js";

function fixture() {
  const firstTeamId = new Types.ObjectId();
  const secondTeamId = new Types.ObjectId();
  const inactiveTeamId = new Types.ObjectId();
  const teams = new Map<string, TeamEntity>();
  const createTeam = (id: Types.ObjectId, name: string, status: "active" | "inactive"): TeamEntity => ({
    _id: id, name, shortName: null, description: null, logo: null, poster: null, status,
    createdAt: new Date("2026-01-01T00:00:00.000Z"), updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  });
  teams.set(String(firstTeamId), createTeam(firstTeamId, "Active Team", "active"));
  teams.set(String(secondTeamId), createTeam(secondTeamId, "Second Active Team", "active"));
  teams.set(String(inactiveTeamId), createTeam(inactiveTeamId, "Inactive Team", "inactive"));

  const managers = new Map<string, ManagerEntity>();
  const repository: IManagerRepository = {
    findManagers: async () => ({ items: [...managers.values()], total: managers.size }),
    findManagerById: async (id) => managers.get(id) ?? null,
    findManagerByMobile: async (mobile) => [...managers.values()].find((manager) => manager.mobile === mobile) ?? null,
    findManagerByEmail: async (email) => [...managers.values()].find((manager) => manager.email === email) ?? null,
    createManager: async (data: ManagerFields) => {
      const createdAt = new Date();
      const manager: ManagerEntity = {
        ...data, _id: new Types.ObjectId(), createdAt, updatedAt: createdAt,
      };
      managers.set(String(manager._id), manager);
      return manager;
    },
    updateManager: async (id, data) => {
      const existing = managers.get(id);
      if (!existing) return null;
      const updated = { ...existing, ...data, updatedAt: new Date() };
      managers.set(id, updated);
      return updated;
    },
    countSeasonTeamAssignments: async () => 0,
    deleteManager: async (id) => managers.delete(id),
  };
  const teamRepository = {
    findTeamById: async (id: string) => teams.get(id) ?? null,
  } as unknown as ITeamRepository;
  return {
    service: new ManagerService(repository, teamRepository),
    firstTeamId: String(firstTeamId),
    secondTeamId: String(secondTeamId),
    inactiveTeamId: String(inactiveTeamId),
  };
}

test("Manager profiles accept no default Team and valid active permanent Teams", async () => {
  const { service, firstTeamId } = fixture();
  const withoutDefault = await service.createManager({
    name: "No Default Team", mobile: "9847012345", role: "Mentor", defaultTeamRef: null,
  });
  assert.equal(withoutDefault.defaultTeamRef, null);
  const withDefault = await service.createManager({
    name: "Assigned Team", mobile: "9847012346", role: "Team Manager", defaultTeamRef: firstTeamId,
  });
  assert.equal(withDefault.defaultTeamRef, firstTeamId);
});

test("Manager default Team validation rejects malformed, missing and inactive references", async () => {
  const { service, inactiveTeamId } = fixture();
  await assert.rejects(
    service.createManager({ name: "Invalid ID", mobile: "9847012345", role: "Mentor", defaultTeamRef: "not-an-object-id" }),
    (error: unknown) => error instanceof Error && "errorCode" in error && error.errorCode === "INVALID_DEFAULT_TEAM",
  );
  await assert.rejects(
    service.createManager({ name: "Missing Team", mobile: "9847012346", role: "Mentor", defaultTeamRef: new Types.ObjectId().toString() }),
    (error: unknown) => error instanceof Error && "errorCode" in error && error.errorCode === "INVALID_DEFAULT_TEAM",
  );
  await assert.rejects(
    service.createManager({ name: "Inactive Team", mobile: "9847012347", role: "Mentor", defaultTeamRef: inactiveTeamId }),
    (error: unknown) => error instanceof Error && "errorCode" in error && error.errorCode === "INVALID_DEFAULT_TEAM",
  );
});

test("Changing or clearing a profile default Team updates only that master profile", async () => {
  const { service, firstTeamId, secondTeamId } = fixture();
  const created = await service.createManager({
    name: "Transfer Profile", mobile: "9847012345", role: "Team Manager", defaultTeamRef: firstTeamId,
  });
  const changed = await service.updateManager(created._id, { defaultTeamRef: secondTeamId });
  assert.equal(changed.defaultTeamRef, secondTeamId);
  const cleared = await service.updateManager(created._id, { defaultTeamRef: null });
  assert.equal(cleared.defaultTeamRef, null);
});
