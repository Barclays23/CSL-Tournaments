import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { TeamService } from "./team.service.js";
import type { ITeamRepository } from "./team.interfaces.js";
import type { TeamEntity, TeamReferenceCounts } from "./team.types.js";

function fixture(defaultManagers: number) {
  const teamId = new Types.ObjectId();
  const team: TeamEntity = {
    _id: teamId, name: "Referenced Team", shortName: null, description: null, logo: null, poster: null,
    status: "active", createdAt: new Date("2026-01-01T00:00:00.000Z"), updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
  const references: TeamReferenceCounts = {
    players: 0, managers: 0, defaultManagers, matches: 0, seasonTeams: 0,
  };
  const repository = {
    findTeams: async () => ({ items: [team], total: 1 }),
    findTeamById: async () => team,
    findTeamByName: async () => null,
    countActiveTeams: async () => 1,
    findTeamReferenceCounts: async () => references,
    createTeam: async () => team,
    updateTeam: async () => ({ ...team, status: "inactive" as const }),
    deleteTeam: async () => true,
  } as unknown as ITeamRepository;
  return { service: new TeamService(repository), teamId: String(teamId) };
}

test("a permanent Team cannot be deactivated while Manager default affiliations reference it", async () => {
  const { service, teamId } = fixture(2);
  await assert.rejects(
    service.updateTeam(teamId, { status: "inactive" }),
    (error: unknown) => error instanceof Error && "errorCode" in error && error.errorCode === "TEAM_REFERENCED",
  );
});

test("a permanent Team cannot be deleted while Manager default affiliations reference it", async () => {
  const { service, teamId } = fixture(1);
  await assert.rejects(
    service.deleteTeam(teamId),
    (error: unknown) => error instanceof Error && "errorCode" in error && error.errorCode === "TEAM_REFERENCED",
  );
});

test("clearing all default affiliations allows existing Team lifecycle checks to continue", async () => {
  const { service, teamId } = fixture(0);
  const updated = await service.updateTeam(teamId, { status: "inactive" });
  assert.equal(updated.status, "inactive");
  await service.deleteTeam(teamId);
});
