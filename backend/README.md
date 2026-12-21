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

## Production email delivery (Nodemailer / Gmail)

The backend supports both explicit SMTP connection settings and Nodemailer's well-known service presets. To use the same Gmail configuration pattern as another Nodemailer application, set:

- `EMAIL_PROVIDER=nodemailer`
- `SMTP_SERVICE=gmail`
- `SMTP_USER=<your Gmail address>`
- `SMTP_PASS=<your Google App Password>`

With `SMTP_SERVICE=gmail`, Nodemailer supplies Gmail's SMTP host, port and TLS settings. You do not need to set `SMTP_HOST`, `SMTP_PORT` or `SMTP_SECURE`. `SMTP_PASS` is accepted as an alias for the existing `SMTP_PASSWORD`. The sender address defaults to `SMTP_USER`, unless `EMAIL_FROM_ADDRESS` is explicitly provided.

For providers without a Nodemailer service preset, keep using `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER` and `SMTP_PASS` (or `SMTP_PASSWORD`). The existing Resend HTTPS option remains available with `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` and `EMAIL_FROM_ADDRESS`.

**Render networking matters:** Nodemailer's Gmail preset is still SMTP; it selects Gmail's SMTP endpoint and TLS settings rather than switching to an HTTPS API. Render Free web services block outbound SMTP ports 465 and 587, so this preset cannot bypass that restriction. Gmail SMTP requires a Render paid compute instance that permits port 465, or use an HTTPS email API such as Resend on a Free instance. Workspace plan upgrades alone do not remove a Free service's compute restrictions.

For Gmail accounts, use a Google App Password where eligible (with 2-Step Verification enabled), not the normal Google account password. Gmail is intended primarily for individual use and may restrict automated production traffic; OAuth 2.0 or a transactional email provider is preferable for a high-volume production system.

The API intentionally fails admin user creation if the invitation cannot be delivered, and removes the newly created account so it does not leave an unusable account without its password-setup link.

If `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` still appears after deploying the latest backend, verify the Render service is running the latest `main` commit. The current user-creation route does not attach a rate limiter, and the current authentication limiters use a custom key generator rather than Express's default forwarded-for handling.
