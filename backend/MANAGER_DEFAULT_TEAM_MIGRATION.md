# Management Personnel default-team backfill

The backfill is a manual, idempotent migration. It never runs during application startup and it never changes historical `SeasonTeam.managerRefs`.

Run commands from the `backend` directory with the same `.env` / `MONGODB_URI` used by the application.

1. Run a dry report first:

   ```bash
   npm run migrate:manager-default-teams
   ```

2. Review the terminal report. The script lists proposed `Manager.defaultTeamRef` values, profiles with no season assignment history, and managers with conflicting assignments in their latest applicable season. Conflicting records are deliberately left unchanged. Affiliations pointing to inactive or missing permanent Teams are reported and left unchanged.

3. After reviewing the report and taking the normal database backup, apply only unambiguous values:

   ```bash
   npm run migrate:manager-default-teams -- --apply
   ```

4. Run the dry report again. The previously backfilled profiles should no longer appear among the null/missing default-team profiles. Confirm the profile references against the referenced permanent `Team` records before using new-season registration.

Chronology is determined from the season start date when present, otherwise the season year; equal chronology is resolved using season lifecycle status and season number. Existing non-null default-team values are never overwritten. Ambiguous assignments are reported for an administrator to resolve manually.

The migration connects to MongoDB, reads existing season assignment history, and updates only the Manager master documents whose default team is null or missing. It is safe to rerun: completed values are excluded from subsequent runs.
