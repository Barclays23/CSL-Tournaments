# Reopen a completed match for corrections

## Administrator workflow

1. Open the completed fixture's Match Operations and select **Reopen Completed Match**.
2. Enter a reason of 3–200 characters and confirm.
3. The API validates the completion history and returns the match to its recorded pre-completion Live phase. The clock is stopped.
4. Use the existing Live Match tools to edit or add goals and cards, correct event minutes, adjust the clock or phase, and manage a penalty shootout.
5. Complete the match again through the normal Complete Match action. The normal completion rules calculate the score, winner, aggregate and elimination outcomes from the corrected records.

This does not create a second event editor. Existing live-match validations remain authoritative.

## API and audit

POST /api/seasons/:seasonId/matches/:matchId/reopen-completed

Request body:

```json
{ "reason": "Explain why the completed match needs correction" }
```

The route requires authentication and administrator authorization. It creates the completed_match_reopened audit action and a completed-to-live status-history entry. The audit captures the original completed snapshot and the restored phase/clock state. Each subsequent completion is recorded as a new normal completion operation.

No match events, cards, penalty kicks, correction records, event-audit records, resolution history or prior completion entries are deleted.

## Safe-reopen restrictions

- The season must be Active. A finalized group stage must first be rolled back through the existing group-stage rollback workflow.
- The latest verified normal completion snapshot must identify a valid pre-completion phase, actual kickoff and stopped clock. Missing or inconsistent history is rejected; no phase or clock state is guessed.
- A Toss decision must first be withdrawn using Withdraw Toss Decision.
- An Official Match Decision/Official Result must be withdrawn using the dedicated Official Result workflow. Other committee resolutions also remain separate.
- A team already involved in another Live match blocks reopening.
- Group results cannot be reopened while configured knockout fixtures already exist.
- A knockout result cannot be reopened when a later configured fixture already depends on either participant.
- A first leg cannot be reopened after its deciding second leg has started or progressed.
- Final awards must be reassigned through award management before reopening a Final.
- If a knockout completion eliminated a team, the latest participation-history entry must prove that this exact match completion caused the elimination. Only then is the prior registered/active status restored.
- Match and participation changes are saved transactionally with optimistic concurrency checks. A concurrent update causes the operation to fail rather than overwrite it.

## Penalty shootouts

Reopening the whole match preserves the shootout and its kicks. The administrator then uses the existing Reopen Penalty Shootout action and the existing kick editor. Kick order, alternating-team, minimum-kick, completion and winner rules remain unchanged.

## Database compatibility

No migration is required. The workflow uses the existing match audit history and status history. Older completed matches without a sufficiently complete completion snapshot are deliberately not eligible for this automated rollback; they must remain protected rather than have their phase or clock guessed.
