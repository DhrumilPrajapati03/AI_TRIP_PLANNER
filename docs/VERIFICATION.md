# Verification record

Initial verification was completed October 29, 2026. A local and live-configuration follow-up was completed November 23, 2026. No public website/API deployment has been published.

## Provisioned and connected

- Created a dedicated **AI Trip Planner** project (`cold-brook-60939572`) on the existing free Neon organization, in Singapore.
- Created separate development (`br-fancy-fog-aoewivcp`) and production (`br-dry-union-ao9oh7om`) branches.
- Enabled Managed Better Auth and applied the same checksummed migration to both branches, after development/local verification.
- Configured separate restricted runtime roles, backend capabilities and frontend cookie secrets. Credentials are in ignored local environment files; admin migration URLs are kept out of app runtime files.
- Confirmed the development runtime role is not a superuser, cannot bypass RLS, and cannot create objects in public/private schemas.
- Confirmed live backend readiness against Neon is HTTP 200 and unauthenticated conversation access is HTTP 401.
- Existing Neon projects and Supabase projects were not modified.

## Passed checks

- **35 non-database Python tests**: API validation/auth rejection, signed JWT validation and key caching, provider failures, bounded history, safe retries, canonical saved answers, configuration guards, and termination of timed-out/cancelled worker processes. Discovery reports 45 tests with ten database tests skipped unless the integration environment is enabled.
- **10 PostgreSQL 17 integration tests** against the actual Neon migration with managed-Auth schema stubs: ownership/RLS, blocked direct writes and wrong capabilities, simultaneous duplicate reservation, idempotency, leases, failed/stale retries, per-user/global quotas, readiness and cascading deletion.
- **8 Chromium browser tests** with mocked auth/API traffic: auth forms, sign-in/sign-out, authenticated message/retry IDs, saved-history loading/deletion, email verification session refresh, CSP nonces, CSRF and oversized auth input. The three affected verification/proxy tests were rerun after the final session-cache fix.
- Frontend lint, TypeScript checking, and production compilation passed.
- Clean `npm ci` passed with pinned npm 11.13.0. Linux initially exposed an npm 10/11 peer-resolution mismatch; Docker and CI now use Node.js 24/npm 11.13.0 consistently.
- npm audit reported zero vulnerabilities after patched transitive dependency overrides; pip-audit reported no known vulnerabilities in the locked Python runtime dependencies.
- Both API and standalone web Docker images built. The API ran as UID 10001, the web container as UID 1000.
- The built API container returned `/health` 200, `/ready` 200 against Neon, and `/conversations` 401 without auth.
- The built web container served the app, proxied a real anonymous Neon session lookup (200), rejected unauthenticated token access (401), rejected invalid credentials through Neon (401), and rejected cross-origin auth mutations (403). No accounts were created or emails sent by these smoke checks.
- A previous live model/tool smoke request successfully generated a 3,032-character Ahmedabad itinerary; the Python agent and Geoapify/Tavily integrations remain in place.

The real container checks found a session-cache TTL configuration error missed by mocks; it was corrected to a supported positive TTL and the live proxy checks then passed. Browser tests also found the SDK token-cache response-shape issue, which is covered by the forced fetch path.

## Pending public-launch gates

Choose the real HTTPS host/domain, configure its Neon trusted origin and app origin, configure production SMTP, and verify real signup/email-code/recovery delivery and successful verified-user sessions through that origin. Staging tests must include real two-user JWT isolation and expected traffic/load.

The free project's current restore window is six hours. Define backup/recovery requirements, perform a restore drill, schedule the private retention function with suitable maintenance credentials, and connect monitoring/billing alerts. No paid hosting/plan upgrade has been authorized or provisioned.

The migration and local container stack are verified. These external launch gates remain explicit; this report does not claim that a public production service is live.

## November 23 follow-up

- The Neon production branch is active and default. The development branch is archived.
- Production Neon Auth had localhost allowed, no trusted origins, and shared SMTP. Localhost access was disabled. Neon now sends verification OTPs on signup and sign-in and revokes sessions after password reset. It still allows an unverified session; the API rejects unverified users. No email was sent.
- Protecting the production branch was attempted but the current Neon plan has reached its protected-branch limit. Do not upgrade the plan without review.
- The local `.env.production` has no `APP_DOMAIN` or `ACME_EMAIL`. `scripts/preflight_production.py` now checks the local deployment files without printing values; it reports those two missing launch inputs.
- Backend Ruff passed. Python discovery ran 45 tests: 35 passed and ten database integration tests were skipped because no isolated Postgres test container was configured.
- Frontend lint, TypeScript checking, and the optimized production build passed. All nine Chromium test cases passed, including the new missing-Origin and `Origin: null` checks. The Playwright process did not exit cleanly after reporting all cases, so its overall command status is not recorded as a clean pass.
- Docker Compose configuration passed with temporary example-only domain and email values. It fails against the real production env file until the domain and ACME email are supplied.
- npm and Python vulnerability audits could not reach their package registry services from this environment. The last recorded successful audits remain the October 29 checks above; rerun them in CI or another network-enabled environment.
- The production Neon Auth trusted origin, custom SMTP, real signup/verification/recovery flow, restore drill, retention schedule, monitoring/billing alerts, branch protection, and staging/load checks remain open release gates.
