# CapyCash Supabase setup and verification

## Provisioned project

- Organization: Jose (Free plan).
- Project: [CapyCash](https://supabase.com/dashboard/project/uhlgypisfnvqehunyekc).
- Project reference: `uhlgypisfnvqehunyekc`.
- Region: Singapore (`ap-southeast-1`).
- API URL: `https://uhlgypisfnvqehunyekc.supabase.co`.
- Creation quote: $0/month, subject to Free-plan limits; no plan upgrade enabled.

## Database applied

The self-service deletion and database-backed rate-limit migrations, deletion
function, and `APP_ORIGIN` were deployed on 2026-12-28. See
[deployment evidence and remaining frontend checks](backend-deployment.md), the
[account deletion runbook](account-deletion-runbook.md), and
[database-backed rate limits](rate-limiting.md).

Versioned migrations are in `supabase/migrations/`. All four versions match
the remote migration history. The second migration fixes a parameter-name ambiguity
found by the first rolled-back verification run.

`public.bills` and `public.payments` use composite owner/record keys, ownership
foreign keys, read policies, and revoked direct writes. Direct reads are revoked by the deployed rate-limit
migration too. Authenticated clients
call `capycash_snapshot()` and `capycash_mutate(action,payload,expected_revision)`.
Private helpers use fixed search paths, explicit verified owner predicates, and
account transaction locks. Private revision and operation-receipt tables have no
direct client grants or policies: denying direct access is intentional.

Mutations support bill saves, payment saves/deletion, Demo, additive import, and
replacement restore. They validate money/date fields and complete atomically.
Account revisions reject stale writes. Stable operation IDs reconcile lost
responses; stable payment IDs prevent duplicate payment retries. Import rejects
conflicting IDs instead of silently overwriting records. All device source
records remain unchanged. Cloud data is not persisted in the shared guest DB.

When a save outcome is uncertain, use **Check last save** before another mutation
or sign-out. This repeats the original operation with its original ID. Ordinary
validation failures and stale-record rejections refresh data for review. Do not
reload or switch accounts as a way to determine whether a timed-out write saved;
review the account records after reauthentication if the page was already closed.

The hosted schema has been applied through MCP. Future CLI migration work needs
separate CLI authorization, project initialization/linking, and network access.
Do not reapply the already-recorded migrations manually in the SQL editor.

## App configuration

The working environment has an ignored `.env.local` containing only the project
URL and its publishable key. `.env.example` contains placeholders. In each build
environment set:

```text
VITE_SUPABASE_URL=https://uhlgypisfnvqehunyekc.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key from the project's API settings>
```

These are public browser values. Never use a service/admin key, database password,
Google client secret, or CLI access token in a `VITE_*` variable. Build and deploy
only after setting the intended environment values. Existing live Sites content
does not receive this checkout's changes automatically.

## Remaining Google OAuth setup

The connected MCP tool inventory does not expose a Google provider configuration
operation. The Cloud environment has no Google credentials or Management API
token, and its published network configuration blocks direct Supabase API
requests. Do not attempt to configure provider secrets through database SQL.

1. In Google Cloud, configure OAuth branding/consent and the audience. Use the
   External audience for public Google accounts; if still in Testing, explicitly
   add test users. Configure/publish according to Google's requirements before
   promising unrestricted public sign-in.
2. Create a Web application OAuth client. Its authorized redirect URI must be:

   ```text
   https://uhlgypisfnvqehunyekc.supabase.co/auth/v1/callback
   ```

3. In [Supabase Google provider settings](https://supabase.com/dashboard/project/uhlgypisfnvqehunyekc/auth/providers),
   enable Google and enter the Google client ID and client secret there. Do not
   paste the secret into chat, source files, or frontend environment variables.
   Leave nonce/identity checks enabled. The app requests only basic identity.
4. In [Supabase URL Configuration](https://supabase.com/dashboard/project/uhlgypisfnvqehunyekc/auth/url-configuration),
   set the Site URL and exact redirect allowlist for the intended app deployment.
   The currently recorded live app origin is
   `https://talabuddy-personal-bills.choiceisle256.chatgpt.site/`. Use this exact
   root URL only if that remains the deployment target. Add
   `http://localhost:5173/` for local development when needed; avoid broad
   production redirect wildcards.
5. Deploy the app with the public Supabase configuration, then verify Google
   login in the same browser where it starts. The app uses PKCE, handles the code
   before routing, removes callback parameters, and returns to Settings.

Automating these settings later requires a supported provider-config tool or
secure Management API authorization plus the required network access. MCP OAuth
authorization alone does not create Google Cloud credentials.

## Verification evidence

- Existing guest workflow and new cloud/UI/session tests pass through `npm test`.
- TypeScript and the production PWA build pass through `npm run build`.
- Headless Chromium checks passed at 360/768/1280px without horizontal overflow;
  guest records persisted after reload, an offline guest payment updated the
  balance, and failed OAuth callback parameters were removed from the URL.
- An additional browser check used the real SDK with fully intercepted synthetic
  API responses: session restoration, cloud full-payment RPC, sign-out, and
  returning to a guest workspace without cloud records passed. This does not
  establish real hosted transport or Google OAuth behavior.
- Runtime dependency audit (`npm audit --omit=dev`) reported zero known
  vulnerabilities. A credential-pattern scan found no private-key, Supabase
  admin-token, or Google client-secret patterns in tracked/candidate source.
  The local public configuration and CLI temporary files are ignored by Git.
- `supabase/tests/account_workspace.sql` ran on the hosted database: owner A/B
  isolation, anonymous/direct-write denial, ownership forgery, balance checks,
  stale revisions, operation receipts, stable IDs, import collisions/retry,
  atomic restore rollback, and exact JavaScript-safe centavo limits passed.
  The fixture rolls back its synthetic users and records.
- Two concurrent hosted SQL requests tried to pay the same synthetic bill in
  full from the same revision. One succeeded, the other returned
  `CAPYCASH_BALANCE_CHANGED`; exactly one payment of 10,000 centavos remained.
  The synthetic account and all cascading test data were deleted afterward.
- Hosted row-count checks confirmed zero users/bills/payments after testing.
- Supabase performance advisor returned no findings. Security advisor returned
  only informational **RLS Enabled No Policy** notices on the two private
  bookkeeping tables, which intentionally have no direct client access:
  [advisor explanation](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).

Remaining release checks: real Google sign-in/cancellation/refresh/logout on the
deployed origin, two real-account cross-device use, installed-PWA callback and
upgrade behavior, provider outage/session-expiry recovery, and production network
access. SDK/browser transport to the hosted API was not verified from this Cloud
environment because its domain policy blocks that connection.

## Recovery and deletion

Export backups from the active workspace before destructive restore. An invalid
restore rolls back without deleting existing records. Keep exports private.
For account deletion, revoke/sign out sessions first and delete the Auth user
through authorized Supabase administration; owner foreign keys cascade bills,
payments, revision state, and receipts. The pending frontend includes an account-delete button; its backend is deployed,
but real Google reauthentication/deletion verification remains open. Guest records remain separate and require separate browser data removal
after exporting anything needed.

An app rollback must preserve both the guest DB named `talabuddy` and cloud rows.
Disable cloud mutations or return to a compatible build; do not drop tables to
roll back the UI. Keep the RPC contract compatible for old installed PWA clients.

## Record timestamps and sorting

`20261228153107_record_timestamps.sql` adds `created_at` and `updated_at` to
all six app-owned tables. Existing rows retain NULL for unknown historical times;
new normal writes receive database-controlled UTC timestamps. Update triggers
preserve creation time. The migration preserves account guards, rate limits,
revision checks, and operation receipts. The migration was applied to the hosted project on 2026-12-28 before the
frontend deployment. Its local filename matches the recorded remote version.

Bills and payment snapshots expose `createdAt` and `updatedAt` as UTC ISO strings.
Guest IndexedDB version 2 adds the same fields, with NULL for old records.
Backup version 1 remains supported: omitted or NULL timestamps mean unknown;
valid timestamps are preserved through export, restore, and guest import.
Importing matching existing IDs leaves their existing timestamps intact.
Older installed clients can still save through the same RPC contract. Their old
backup parsers may strip timestamps, so use an updated client for backup transfers
when timestamp preservation matters. These fields are record metadata, not an
immutable audit log: restored backups can supply historical timestamps.

Bills & payments lists unpaid and partially paid bills by earliest due date,
then fully paid bills by their latest recorded payment creation time. Paid uses
the same payment order. Payment history also uses creation time, so recording a
backdated payment places it first. Editing a payment does not make it newly
recorded; deleting one recalculates balance and ordering. Unknown recorded times
fall back to actual payment date at midnight UTC, then record ID for ties.
Overview retains its existing due-date ordering.

Local verification: load `supabase/tests/local-bootstrap.sql`, all migrations in
filename order, and all other `supabase/tests/*.sql` with `psql -v ON_ERROR_STOP=1`
on an empty disposable PostgreSQL database. Never run the bootstrap on hosted data.
