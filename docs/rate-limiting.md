# Server-side rate limits

Deployed to Supabase on 2026-12-28; frontend pending. See
[deployment evidence and remaining checks](backend-deployment.md). Uses the existing Supabase PostgreSQL database
with no new service, dependency, scheduled job, or paid plan.

| Operation | Shared allowance per account |
| --- | --- |
| Cloud snapshot, refresh, and backup export | 60 requests per 60 seconds |
| Cloud save, import, restore, and save-result reconciliation | 30 requests per 60 seconds |
| Start Delete account / obtain a Google reauthentication challenge | 3 requests per 600 seconds |
| Confirm Delete account | 5 requests per 600 seconds |

Each bucket has a fixed window beginning at its first request. Tabs and devices
share the account allowance; changing sessions does not reset it. Windows reset
on the next request after expiry. This intentionally allows a burst around a
window boundary; use a stronger edge traffic control if this becomes a problem.

The migration adds at most four private counter rows per account: owner ID,
bucket, window start, and count. No IP addresses or financial request payloads
are stored in these counters. Rows are overwritten in place and cascade away
when the Auth account is deleted. The deletion completion check includes them.

The database verifies a live session, serializes requests with the account lock,
then consumes quota before executing the existing billing/deletion rules.
Rejected business requests also consume quota: their changes roll back inside
a savepoint while the counter commits. Successful writes still keep the same
revision, validation, operation-ID, and lost-response safeguards. Calls rejected
before a valid live account/session is identified are not assigned an account
counter. Timeouts or other failures that abort the entire database transaction
cannot persist its counter update.

All browser cloud reads/writes use the existing public RPC endpoints. Direct
table reads and calls to the old private entry points are denied to clients,
closing those bypasses. The public RPCs retain their signatures and successful
snapshot shapes. The deletion preparation RPC now returns `{prepared:true}`;
the function requires this explicit result before administrative deletion.

Rate rejections return HTTP 429, `CAPYCASH_RATE_LIMITED`, a bounded retry duration,
and `Retry-After`. PostgreSQL returns a normal JSON result with a custom HTTP
status rather than throwing, so the request count can commit. Business failures
similarly return their original SQL error code/message with HTTP 400/403, keeping
the SDK error contract while rolling back only the attempted operation.

The app displays **Too many requests. Try again in N seconds.** It does not
automatically retry. A newly throttled save/deletion has not started; an earlier
unconfirmed attempt remains unconfirmed and keeps its original retry identity.
Only the function's explicit `deletionNotStarted` response permits clearing the
current attempt's uncertainty. An arbitrary upstream 429 does not prove that
deletion failed or never started. Contact fallback stays available.

## Deployment order and verification

The deletion migration, `20261228075537_account_rate_limits.sql`, and updated
deletion function are deployed in that order. Frontend deployment is still pending. The function fails closed against the earlier void preparation
RPC. Do not deploy a frontend-only counter as a replacement for these checks.

Local checks: `npm test`, `npm run build`, the Edge Deno type check, and all three
SQL suites in `supabase/tests/` using the disposable Auth bootstrap and all four
migrations. The rate-limit suite covers boundaries, failed-attempt counting,
window reset, account isolation, grants, and deletion cleanup. A separate local
concurrency check sends ten readers/writers against their last available slots:
each bucket allows one and rejects nine; only one bill and receipt are saved.

Before release, verify real hosted HTTP 429/status/header behavior, window
expiry, and Google deletion with disposable accounts. Hosted database smoke checks passed; real HTTP quota behavior remains unverified.

## Scope

These limits reduce authenticated application abuse and expensive work. Requests
still reach Supabase and consume gateway/database resources; anonymous floods,
many-account abuse, and volumetric DDoS require provider/edge protection. Hosting
the frontend on Cloudflare alone does not proxy the direct Supabase API URL.
Free-plan quotas still apply; this change does not promise unlimited availability
or enable paid upgrades.
