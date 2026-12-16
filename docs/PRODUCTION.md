# Production operations

Neon provides Postgres and Managed Better Auth. The Python/LangGraph API runs in Docker, and Next.js proxies authentication on the same origin as the app. Native Neon Functions use Node.js; the existing Python agent is not deployed as a Neon Function.

## Provisioned infrastructure

Project **AI Trip Planner** (`cold-brook-60939572`) is on the free organization plan in Singapore (`aws-ap-southeast-1`). Public IDs are in `deploy/neon-project.json`.

- Development branch: `br-fancy-fog-aoewivcp`; used by local `.env` and `frontend/.env.local`.
- Production branch: `br-dry-union-ao9oh7om`; credentials are separate in `.env.production` and `frontend/.env.production.local`.
- Both branches have Managed Auth, the versioned SQL schema, RLS policies, shared quotas, and restricted runtime roles. No existing Neon or Supabase project was modified.
- The application connects through pooled URLs as `trip_runtime`, which inherits the limited `trip_app` role. It has no superuser/RLS-bypass privileges, no access to managed password/session tables, and no direct application table writes.
- Migration-owner URLs are stored only in ignored `.env.neon-admin` and `.env.neon-production-admin` files. Do not inject these files into app containers.

`db/migrations/001_initial.sql` is the authoritative schema. `scripts/provision_neon.py` reads an administrator connection and branch Auth URL from JSON on stdin, applies/checks the migration checksum, registers only the backend capability's SHA-256 digest, and configures a restricted runtime login. It never prints credentials or rotates an existing role implicitly. Use the development branch for forward migrations first; test them before applying to production. Never edit an already-applied migration.

## Authentication and authorization

Next.js uses the pinned `@neondatabase/auth` SDK with same-origin `/api/auth/*` endpoints. Cookie secrets are server-only. The proxy requires an exact same-origin `Origin` header for mutations and limits auth bodies to 16 KiB. Browser sessions use HTTP-only cookies; app code does not store chat bodies, credentials or JWTs in localStorage. A JWT is retrieved in memory for the separate FastAPI API.

FastAPI verifies Ed25519 signatures against the configured branch's cached JWKS, with fixed issuer/audience, required expiry/subject claims and a bounded key-refresh policy. It rejects unsigned, expired, forged, unverified and banned claims. Postgres additionally rechecks the current user's existence, email verification and ban status on every operation, so a stale signed claim cannot bypass an account restriction.

Each database transaction sets `app.user_id` with transaction-local scope, then uses bound parameters. RLS filters reads by ownership. Mutations go through narrow private functions that verify the user and backend capability. External providers run outside transactions. The application does not expose a Data API to browsers.

The development branch uses shared SMTP and allows localhost access. On November 23, 2026, the production branch was checked live: localhost access is disabled, but trusted origins are empty and the email provider is still shared SMTP. Password signup is enabled; OTP verification mail is now sent on signup and sign-in, and password reset revokes sessions. The provider still permits an unverified session, while the API and UI require verified email before planning. The UI supplies email verification codes, password signup/sign-in, recovery with an emailed code, session restoration and sign-out. Before public launch:

- Add the exact production HTTPS origin to the production branch's trusted domains and set `APP_ORIGIN` accordingly.
- Configure your custom SMTP sender in Neon and test actual verification/reset delivery. Managed verification codes work on shared SMTP; production mail should use your domain.
- Review managed password policy, signup/verification settings and rate limits. The app requests passwords of at least 12 characters.
- Confirm signup, email verification, sign-in, recovery, token refresh and logout through the real deployed origin. Browser mocks do not verify email delivery.
- Already-issued JWTs can remain valid for up to 15 minutes after logout. Account deletion/ban checks remain enforced by the database.

Neon Auth 0.6.0-beta has a session-shaped cache on `/token`. The API helper forces token requests through the SDK fetch path, and verification forces a fresh session before opening the planner. Browser tests cover both cases. Patched Better Auth/Zod/HTML-to-text dependency versions are pinned via overrides; run the suite and audit when updating the SDK.

## Request limits

| Limit | Value |
| --- | --- |
| Per-user attempts | 3 per minute, 30 per UTC day |
| Global attempts | 500 per UTC day, per branch |
| Concurrent requests | 1 per user, 8 per branch, 2 per API worker |
| Stored conversations | 100 per user |
| Completed turns | 50 per conversation |
| Question/body | 4,000 characters / 16 KiB |
| Model history | Recent complete pairs, at most 30,000 characters |
| Agent execution | Hard termination after 90 seconds |
| Model output | 2,048 tokens per call |
| Tools | At most 4 per model response, 12 per request |
| Database pool | At most 5 connections per API worker |
| SQL execution / lock wait | 10 seconds / 5 seconds |

Failed attempts count toward quotas. Quotas and token/tool limits bound usage, not a guaranteed dollar amount; set provider billing alerts/caps too. Development and production quotas are separate and may use the same model-provider account.

Each message has a UUID request ID. The database reserves an attempt for 150 seconds, commits user/assistant messages together, and returns the canonical saved answer on completed retries. Attempt IDs fence out stale workers. A killed worker can leave a lease until expiry; retrying recovers it. Model context comes only from committed database messages.

Deleting a trip removes its messages and requests; active requests block deletion. Auth user deletion cascades to app data. Prototype unauthenticated localStorage chats are ignored, not imported or deleted automatically.

## Deployment

Use Node.js 24 with npm 11.13.0 and Python 3.11. Dockerfiles and CI use the pinned npm version to keep dependency resolution consistent across Windows and Linux.

The Compose stack has non-root API and web containers and a Caddy HTTPS gateway. Only the gateway publishes ports. Caddy routes `/api/auth/*` to Next.js and other `/api/*` routes to FastAPI; do not reverse this order.

Set the real `APP_DOMAIN` and `ACME_EMAIL` in `.env.production`, replace the `your-domain.example` origin in production runtime files, and register that origin with Neon Auth. Then run:

```sh
uv run python scripts/preflight_production.py
docker compose --env-file .env.production config --quiet
docker compose --env-file .env.production build
docker compose --env-file .env.production up -d
```

The preflight reads the local production files but never prints their values. It checks required secrets, HTTPS origins, matching Auth endpoints, and pooled TLS database settings. It does not prove that provider credentials work or that Neon Auth email delivery succeeds.

The production branch is currently unprotected because the Neon plan has reached its protected-branch limit. Branch protection requires a plan change or freeing an existing protected-branch slot; do not upgrade the plan without review. The development branch is currently archived, so restore or replace it before relying on it for staging.

`.env.production` sets `RUNTIME_ENV_FILE=.env.production` and `FRONTEND_ENV_FILE=frontend/.env.production.local`; the frontend cookie secret stays out of the backend and all Docker build contexts. `NEXT_PUBLIC_API_URL` is embedded at build time; rebuild when it changes. Managed Auth URLs/cookie secrets are runtime server settings.

Allow at least 1 GiB RAM for the API at default concurrency. Worker processes are terminated on execution timeouts. Test expected traffic before raising concurrency. Higher sustained traffic may require background jobs rather than synchronous planning.

## Monitoring, retention and recovery

`/health` is liveness. `/ready` checks the real Auth JWKS and database schema/capability. It does not spend model credits or promise that all travel providers are currently healthy. Monitor readiness, error rates, latency, quota/capacity errors, database size and provider spending. Logs use request IDs/status/durations, not chat bodies or tokens.

The free project's current restore-history window is six hours. This is not an independently tested backup guarantee. Select retention/backup/PITR settings appropriate to your requirements and perform a restore drill into an isolated branch before launch; do not upgrade a paid plan without review.

A private administrator-only `trip_private.purge_expired()` function removes conversations inactive for 90 days and usage events older than two days. Scheduling it remains a release configuration task: run it daily from a trusted operations scheduler using a narrowly scoped maintenance role. Do not grant it to browser/runtime roles or put migration credentials in a public Function. Publish the chosen retention policy to users and monitor storage usage.

Rotate a backend capability by registering the new digest, deploying its original secret to all replicas, verifying readiness, and removing the old digest after the rolling deployment window. Cookie-secret changes invalidate the app's signed session cache. Rotate a database password through an explicit reviewed procedure; the provisioning helper does not reset passwords silently.

Rollback application images to the last verified release on regressions. Use forward migrations for schema changes; do not delete live tables to roll back.

## Verification

```sh
uv sync --locked --python 3.11
uv run ruff check .
uv run python -m unittest discover -s tests -v
uv run pip-audit --disable-pip --no-deps -r requirements.txt
```

Set `WIKIMEDIA_CONTACT` to the public site address to turn on place photos; the browser then loads images from `upload.wikimedia.org`, which the content security policy allows. Deploy the backend before the frontend: the older API rejects the new travel profile fields.

The audit lists four `orjson` advisories that have no fixed release yet. CI ignores exactly those four; the reason is in the workflow file. Keep LangSmith tracing off until they are fixed.

Database integration tests require a fresh disposable container and use managed-Auth schema stubs:

```sh
docker run -d --rm --name trip-planner-neon-test --network none -e POSTGRES_PASSWORD=test-only postgres:17.11-bookworm
# Wait for pg_isready; set TEST_POSTGRES_CONTAINER=trip-planner-neon-test.
uv run python -m unittest discover -s tests -p test_database.py -v
docker stop trip-planner-neon-test
```

```sh
cd frontend
npm ci
npm run lint
npm run typecheck
npm run build
npm audit --audit-level=low
npx playwright test
```

Browser tests mock auth/API responses and do not send emails. `uv run python scripts/smoke_agent.py --live` explicitly consumes provider credits. Complete real-user staging tests and load checks on the intended host before public launch.
