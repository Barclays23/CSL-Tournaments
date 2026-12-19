# Season Football Prediction Competition

## Rules and scoring

The competition is season-scoped and uses the existing `User`, `Season`, and `SeasonMatch` collections. Each prediction stores references to the user, season, and fixture, the predicted home/away scores, calculated points, a detailed score breakdown, the score source, a result fingerprint, and timestamps. The unique `userRef + matchRef` index prevents duplicate entries for one user and fixture.

A fixture's deadline is always calculated from its current scheduled `kickoffAt`: 15 minutes before kickoff. Submissions and edits are accepted only strictly before the deadline. At the deadline timestamp itself, the fixture is closed. The deadline is not stored on the prediction or fixture, so a rescheduled kickoff automatically recalculates the deadline. Fixture timestamps are stored as UTC instants and returned as ISO 8601 values; the application season timezone remains `Asia/Kolkata`.

| Category | Points |
| --- | ---: |
| Exact score | 5 |
| Exactly one team score | 2 |
| Correct match result (home win, away win, draw) | 3 |
| Correct signed goal difference from the home team's perspective | 2 |
| Maximum | 10 |

Exact score and one-team score points are mutually exclusive. Result and signed goal-difference points are independent of score accuracy. Equal overall points share a competition rank (1, 1, 3). Secondary scoring categories and user name provide a stable display order but do not split an overall-points tie.

## Authoritative match result

Points are calculated only after the existing match lifecycle has persisted `status: completed` and `phase: full_time`.

- Regular Full Time and After Extra Time results are derived from the existing match goal events. Extra Time goals are included because they are stored in the same event collection with their period.
- Penalty shootout kicks and shootout totals are ignored. They are in the separate `penaltyShootout` field and never participate in the prediction score.
- An interrupted match contributes points only after the existing Official Match Decision workflow declares a score. The saved `resolution.officialResult` is used.
- A pending interruption, live fixture, missing official score, or Void decision has no final prediction points.

No parallel match-result mechanism is introduced. The existing match engine triggers prediction recalculation after match operations that can change the authoritative result, including completion, completed-match correction, Official Result withdrawal, and Toss withdrawal. A SHA-256 result fingerprint makes repeated settlement idempotent. A failed synchronous settlement can be repaired when standings or match prediction results are read.

## Eligibility and privacy

Prediction submission and editing require an authenticated, active account with `emailVerified: true`. The email verification check is repeated in the prediction service; it does not rely solely on the session middleware.

The current project has no season-specific prediction registration collection. Accordingly, prediction standings include all active, email-verified accounts, including eligible participants who have not yet submitted a prediction (zero points and zero submissions).

Public match prediction results are unavailable until the fixture's current 15-minute deadline has passed. This prevents another participant's scores from being exposed while predictions can still be submitted or edited. Users can always retrieve their own predictions through authenticated personal endpoints.

## API

All paths are relative to `/api`.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/predictions/seasons/:seasonId/fixtures` | Public | Season fixtures, deadline and whether each fixture is open |
| GET | `/predictions/seasons/:seasonId/standings` | Public | Paginated season leaderboard |
| GET | `/predictions/matches/:matchId/results` | Public, after deadline | Actual result and paginated participant predictions / score breakdowns |
| GET | `/predictions/me` | Authenticated, verified | Current user's predictions; optional `seasonId` filter |
| GET | `/predictions/:predictionId` | Authenticated, verified | One of the current user's predictions |
| POST | `/predictions` | Authenticated, verified | Submit a single prediction |
| POST | `/predictions/bulk` | Authenticated, verified | Submit or update up to 100 independent fixture predictions |
| PATCH | `/predictions/:predictionId` | Authenticated, verified | Edit an existing prediction before its fixture deadline |

Single submission body:

```json
{
  "matchRef": "507f1f77bcf86cd799439011",
  "predictedHomeScore": 2,
  "predictedAwayScore": 1
}
```

Bulk submission body:

```json
{
  "predictions": [
    {
      "matchRef": "507f1f77bcf86cd799439011",
      "predictedHomeScore": 2,
      "predictedAwayScore": 1
    },
    {
      "matchRef": "507f1f77bcf86cd799439012",
      "predictedHomeScore": 0,
      "predictedAwayScore": 0
    }
  ]
}
```

Bulk results are reported separately per fixture. A rejected/expired fixture does not stop other valid submissions in the same request. Repeating a fixture ID within one bulk payload rejects those duplicate payload entries.

## Database indexes

At backend startup, the prediction collection is created if required and the following indexes are explicitly ensured:

- Unique `{ userRef: 1, matchRef: 1 }` — duplicate prevention.
- `{ seasonRef: 1, userRef: 1, createdAt: -1 }` — personal season history.
- `{ seasonRef: 1, matchRef: 1 }` — season and fixture lookups.
- `{ matchRef: 1, points: -1, createdAt: 1 }` — match result listing.

The Mongoose schema also declares the same indexes.
