# CSL 2026 Backend

Express 5 + TypeScript + MongoDB/Mongoose API for the single-current-tournament CSL application.

## Requirements
- Node.js LTS
- MongoDB Atlas URI or local MongoDB
- Cloudinary account for image uploads (optional until uploads are used)

## Setup
1. Open a terminal in `backend/`.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and configure MongoDB, JWT and admin credentials.
4. Run `npm run seed:admin` once to create the administrator. Existing accounts are not overwritten.
5. Run `npm run dev`.

Health check: http://localhost:5000/api/health

## Commands
- `npm run dev` - development server with reload
- `npm run typecheck` - TypeScript check
- `npm run build` - compile to dist/
- `npm start` - run compiled server
- `npm run seed:admin` - create initial administrator
- `npm test` - run Node's test runner

## Environment
See `.env.example`. Never commit `.env`. JWT_SECRET must be at least 32 characters. Configure CLIENT_URL=http://localhost:5173 for local frontend integration. The API uses an HTTP-only csl_token cookie and credentialed CORS.

Cloudinary values are optional in development. Uploads return a configuration error until all three Cloudinary values are supplied.

## Architecture
- modules/*/*.model.ts - Mongoose schemas and inferred record types
- *.dto.ts - Zod request validation
- *.repository.ts - database reads, writes and aggregations
- *.service.ts - tournament rules and orchestration
- *.controller.ts - HTTP handling
- *.routes.ts - route registration and middleware
- container/index.ts - dependency composition
- shared/ - errors, response helpers, common DTOs and types

## API
Base URL: http://localhost:5000/api

- GET /health
- POST /auth/login, POST /auth/logout, GET /auth/me
- GET /settings, PATCH /settings
- GET/POST /players, GET/PATCH/DELETE /players/:id
- GET /teams, GET /teams/auction-summary, GET /teams/:id, GET /teams/:id/statistics, team CRUD
- GET /managers, GET /managers/:id, manager CRUD
- GET /sponsors, GET /sponsors/:id, sponsor CRUD
- GET/POST /matches, GET/PATCH/DELETE /matches/:id
- POST /seasons/:seasonId/matches/:matchId/reopen-completed (admin-only; audited completed-match reopening)
- POST /matches/:id/goals, PATCH/DELETE /matches/:id/goals/:goalId
- POST /auction/start, POST /auction/complete, POST /auction/reopen
- GET /standings, GET /top-scorers, GET /dashboard/summary
- POST /uploads

All write routes require an authenticated admin, except login/logout. Public GET routes return sanitized information. List responses use pagination, not meta.

## Rules
- One Settings singleton.
- Player status: active/inactive. Auction status: pending/sold/unsold.
- Jersey numbers are optional and unique within each team.
- Team auction totals are calculated from Player records.
- Goals are embedded in Match. Own goals count for the credited team but not personal top scorer totals.
- Shootouts are separate and excluded from normal goal statistics.
- A normally completed season match can be reopened only through the audited admin operation. It restores the verified pre-completion phase and stopped clock snapshot; event and penalty-kick records remain in place. Toss and Official Result decisions require their separate withdrawal workflows.
- Group standings use completed group matches only.
- Top scorers and overall dashboard statistics include all completed stages.


## Season Prediction Competition

The prediction competition reuses the existing User, Season and SeasonMatch collections. It adds a season-scoped Prediction collection, enforces one prediction per user and fixture, validates the 15-minute kickoff deadline in the backend, and scores only authoritative completed match results. Penalty shootout scores are excluded. See [Prediction Competition](../docs/prediction-competition.md) for scoring, privacy, standings, endpoints and database indexes.

Prediction API endpoints are public for fixtures, standings, and match prediction results after the match deadline. Submission, bulk submission, editing and personal prediction history require an authenticated and email-verified account.

## Production email delivery (Render)

Render Free web services cannot open outbound SMTP ports 25, 465 or 587. For production deployments, the backend defaults to the Resend HTTPS API when `NODE_ENV=production`; local development continues to default to SMTP. Configure these Render environment variables:

- `NODE_ENV=production`
- `EMAIL_PROVIDER=resend` (recommended explicitly, even though production now defaults to it)
- `RESEND_API_KEY` - Resend API key
- `EMAIL_FROM_ADDRESS` - sender address on a domain verified with Resend

Do not set `EMAIL_PROVIDER=smtp` on a Render Free service. SMTP remains available only on hosting that permits outbound SMTP connections. The API intentionally fails user creation if the invitation cannot be delivered, and removes the newly created account so it does not leave an unusable account without its password-setup link.

After deploying, verify the Render service is running the latest `main` commit and check its startup/runtime logs. If logs still show the `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` validation, the deployed process is not running the current rate-limit middleware: the current implementation uses a custom key generator and does not trust the forwarded-for chain.
