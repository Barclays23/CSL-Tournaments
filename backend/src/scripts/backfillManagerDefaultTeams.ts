import "dotenv/config";
import mongoose, { Types } from "mongoose";
import { appConfig } from "../config/env.config.js";
interface SeasonRow { _id: Types.ObjectId; year: number; seasonNumber: number; startDate?: Date | null; status?: string; }
interface AssignmentRow { managerRefs: Types.ObjectId[]; teamRef: Types.ObjectId; seasonRef: Types.ObjectId; }
function chronology(season: SeasonRow): number {
  return season.startDate
    ? new Date(season.startDate).getTime()
    : new Date(Date.UTC(season.year, 0, 1)).getTime();
}
function statusPriority(status: string | undefined): number {
  return ({ active: 5, upcoming: 4, completed: 3, archived: 2, draft: 1 } as Record<string, number>)[status ?? ""] ?? 0;
}
async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  await mongoose.connect(appConfig.MONGODB_URI);
  try {
    const managersCollection = mongoose.connection.collection("managers");
    const seasonTeamsCollection = mongoose.connection.collection("seasonteams");
    const seasonsCollection = mongoose.connection.collection("seasons");
    const teamsCollection = mongoose.connection.collection("teams");
    const [managers, assignments, seasons, activeTeams] = await Promise.all([
      managersCollection.find({ $or: [{ defaultTeamRef: null }, { defaultTeamRef: { $exists: false } }] }).toArray(),
      seasonTeamsCollection.find({ managerRefs: { $exists: true, $ne: [] } }).project({ managerRefs: 1, teamRef: 1, seasonRef: 1 }).toArray(),
      seasonsCollection.find({}).project({ year: 1, seasonNumber: 1, startDate: 1, status: 1 }).toArray(),
      teamsCollection.find({ status: "active" }).project({ _id: 1 }).toArray(),
    ]);
    const seasonById = new Map(seasons.map((season) => [String(season._id), season as unknown as SeasonRow]));
    const activeTeamIds = new Set(activeTeams.map((team) => String(team._id)));
    const proposed: Array<{ managerId: string; defaultTeamRef: string; seasonId: string }> = [];
    const ambiguous: Array<{ managerId: string; seasonId: string; teamIds: string[] }> = [];
    const inactiveOrMissingTeams: Array<{ managerId: string; seasonId: string; teamId: string }> = [];
    let withoutHistory = 0;
    let profilesUpdated = 0;
    for (const manager of managers) {
      const history = (assignments as unknown as AssignmentRow[])
        .filter((row) => row.managerRefs.some((id) => String(id) === String(manager._id)))
        .map((row) => ({ row, season: seasonById.get(String(row.seasonRef)) }))
        .filter((item): item is { row: AssignmentRow; season: SeasonRow } => Boolean(item.season))
        .sort((a, b) => chronology(b.season) - chronology(a.season) || statusPriority(b.season.status) - statusPriority(a.season.status) || b.season.seasonNumber - a.season.seasonNumber);
      if (!history.length) { withoutHistory += 1; continue; }
      const latestSeasonId = String(history[0].row.seasonRef);
      const latestRows = history.filter((item) => String(item.row.seasonRef) === latestSeasonId);
      const teamIds = [...new Set(latestRows.map((item) => String(item.row.teamRef)))];
      if (teamIds.length !== 1) { ambiguous.push({ managerId: String(manager._id), seasonId: latestSeasonId, teamIds }); continue; }
      if (!activeTeamIds.has(teamIds[0])) {
        inactiveOrMissingTeams.push({ managerId: String(manager._id), seasonId: latestSeasonId, teamId: teamIds[0] });
        continue;
      }
      proposed.push({ managerId: String(manager._id), defaultTeamRef: teamIds[0], seasonId: latestSeasonId });
      if (apply) {
        const result = await managersCollection.updateOne(
          { _id: manager._id, $or: [{ defaultTeamRef: null }, { defaultTeamRef: { $exists: false } }] },
          { $set: { defaultTeamRef: new Types.ObjectId(teamIds[0]) } },
        );
        profilesUpdated += result.modifiedCount;
      }
    }
    console.log(JSON.stringify({
      mode: apply ? "apply" : "dry-run", managersScanned: managers.length,
      profilesProposed: proposed.length, profilesUpdated: apply ? proposed.length : 0,
      withoutSeasonHistory: withoutHistory, ambiguousLatestSeasonAssignments: ambiguous,
      inactiveOrMissingTeamAffiliations: inactiveOrMissingTeams,
      proposedAssignments: proposed,
    }, null, 2));
    if (!apply) console.log("Dry run only. Re-run with --apply to persist unambiguous affiliations.");
  } finally { await mongoose.disconnect(); }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
