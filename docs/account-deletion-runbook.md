# Account deletion

Status: implemented in this checkout, not deployed. Do not advertise the feature
as available until the migration, function, and real Google sign-in checks pass
on the approved deployment. Operator: [OPERATOR NAME]. Contact:
developedbyjose@gmail.com.

## Self-service flow

Settings offers an optional backup, identifies the account, then starts a new
Google sign-in. The user must return with the same account and explicitly choose
**Permanently delete my account and cloud records** within 10 minutes. Returning
from Google alone never deletes anything. Cancel discards the browser intent;
the unused server challenge expires and is replaced on the next attempt.

The function verifies the caller with Auth. The database requires a live OAuth
session created after the challenge, distinct from the original session. A
refreshed token alone cannot satisfy this check. It serializes preparation with
account writes, freezes access, then the function hard-deletes the verified Auth
user. Foreign keys remove bills, payments, revision state, mutation receipts,
deletion challenges, and rate-limit counters. It verifies all of these plus Auth sessions before
reporting completion. Already-issued JWTs cannot read or recreate records after
the freeze/deletion, including through older app RPCs.

Guest IndexedDB records, downloaded files, calendar events, the Google account,
and provider-managed logs/backups are outside this operation. Signing in after
confirmed deletion can create a new empty CapyCash account. To remove guest
records, use the browser's site settings → CapyCash → clear site data; this
removes **all local records and sign-in information for that site/browser**.

No paid dependency or plan upgrade is added. The function uses the existing
Supabase Free allowance; exhausted quotas or outages can prevent completion.

## Manual email fallback

1. Check developedbyjose@gmail.com at least weekly. Acknowledge within 7 calendar
   days of receipt. Target completion within 30 calendar days after verified
   ownership and confirmed account-and-cloud-records scope. Explain delays and
   the next update before a target is missed. These are operating targets and
   do not extend shorter applicable legal deadlines.
2. Find the exact registered account through authorized Supabase administration.
   Send a confirmation to its **registered email**, asking the user to reply and
   confirm permanent deletion of the CapyCash account and all cloud records.
   Do not rely on the original sender address, request passwords, access tokens,
   or identity documents by default. Escalate unresolved ownership; do not delete
   another account or claim the request is complete.
3. After confirmation, use a trusted administrative SQL connection to freeze the
   verified UUID under the same account lock. Substitute the verified UUID only:

   ```sql
   begin;
   select pg_advisory_xact_lock(hashtextextended('<verified UUID>'::uuid::text,0));
   insert into private.account_deletions(owner_id,original_session,deleting)
   values('<verified UUID>',gen_random_uuid(),true)
   on conflict(owner_id) do update set deleting=true;
   commit;
   ```

   If the account is already absent, skip the insert and verify removal below.
   Never run this against an email-derived guess or a browser-supplied UUID.
4. Hard-delete that Auth user using authorized Supabase user administration
   (`auth.admin.deleteUser(verifiedId)` from trusted server administration, never
   a browser). If deletion fails, keep the freeze and investigate. Do not remove
   the freeze merely to let the user sign in again.
5. With authorized administration verify
   `select public.capycash_deletion_complete('<verified UUID>');` returns `true`.
   It checks Auth, sessions, and every owned application table. A missing login,
   timeout, or failed sign-in is not proof of deletion. If false, inspect the
   remaining owner rows and retry authorized cleanup; report no success yet.
6. Notify the verified email only after completion is verified. For an uncertain
   self-service response, use the same verification; the deletion may already
   have completed. Do not ask the user to sign in again to test it. Keep only
   minimal confirmation information, never a copy of financial records.
7. Remove request emails and minimal confirmation records, including Trash,
   within 90 days after closure unless a documented legal requirement applies.
   Review retained account data necessity every 6 months. Closure and provider
   retention commitments remain in the draft policy/plan. No mailbox automation,
   scheduler, or automatic retention purge is implemented.

## Before a separately approved deployment

- Apply `20261228020159_account_deletion.sql` after the two existing migrations.
  Then apply `20261228022016_account_rate_limits.sql`; see
  [server-side limits](rate-limiting.md) for quotas and retry behavior.
  The new schema must precede the new UI/function; the earlier setup document's
  hosted migration history does not include this new migration yet.
- Deploy `supabase/functions/delete-account`. Its pinned Deno import is
  `@supabase/supabase-js@2.121.0`. `supabase/config.toml` disables gateway JWT
  verification because the handler verifies the user itself and SQL checks the
  live session. Do not remove those application checks.
- Configure server-only `APP_ORIGIN` to the exact approved frontend origin
  (scheme/host/optional port, no path or trailing slash). No wildcard. The handler
  fails closed if missing. Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  and `SUPABASE_SERVICE_ROLE_KEY` to the function; keep the admin key out of
  frontend variables, Git, logs, and chat. Choose one approved origin for this
  minimal version; preview origins are not automatically accepted.
- Verify Google OAuth on that origin with two disposable accounts. Test cancel,
  wrong-account sign-in, expired challenge, full deletion, old-token denial,
  offline/failed requests, another open tab, and preservation of the other
  account and guest records. Confirm mailbox ownership verification works.
  Do not test deletion against a personal account containing wanted records.

## Local checks

`npm test`, `npm run build`, and
`npx deno check --config supabase/functions/delete-account/deno.json supabase/functions/delete-account/index.ts`
cover the application, mocked Auth/HTTP failures, and Edge runtime types.

For SQL checks, use an **empty disposable local PostgreSQL cluster** with an
administrative connection: load `supabase/tests/local-bootstrap.sql`, then all
four migrations in filename order, then `account_workspace.sql`,
`account_deletion.sql`, and `account_rate_limits.sql` under `supabase/tests/`,
with `psql -v ON_ERROR_STOP=1`.
The bootstrap approximates Auth tables/claims; it must never run on hosted
Supabase. The SQL suites roll back their synthetic accounts. This does not
replace testing real GoTrue sessions and Google OAuth before release.

Implementation verification passed: the Vitest suite, the production build,
Deno type checking, and both SQL suites. A separate two-connection local check
held the account lock during a save: deletion waited for its commit, the next
write was denied, and the subsequent hard-delete passed the completion check.
