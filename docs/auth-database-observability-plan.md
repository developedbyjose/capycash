# CapyCash: Google sign-in, cloud data, and error insights

Planning date: December 24, 2026 (Asia/Manila).
Status: planning only; no application changes or provider resources created.

## Confirmed scope

- Anyone with a Google account can create a private CapyCash account.
- Signed-in accounts save online first. No offline write queue in this release.
- Keep the existing account-free, offline guest experience.
- Add production error insights that help identify the failing source file,
  line, component, operation, and app release.
- Prefer free services and avoid automatic paid upgrades. Free forever is
  not guaranteed; verify plan limits before provisioning.

## Recommended technologies

| Concern | Recommendation | Why it fits |
| --- | --- | --- |
| Google login | Supabase Auth, using its supported Google OAuth flow | One provider SDK handles account sessions and database identity. |
| Account database | Supabase PostgreSQL | Bills and payments are relational; transactions, constraints, and row-level security fit the existing financial rules. |
| Guest database | Existing Dexie/IndexedDB | Preserve local records and offline behavior without adding a second synchronization engine. |
| Debugging | Sentry React SDK and Vite source-map upload plugin | Production exceptions, readable source locations, React component context, release tracking, and issue grouping. |
| UI and validation | Existing React, TypeScript, Tailwind, React Hook Form, Zod | No framework rewrite or new design system. |
| Hosting | Keep the existing deployment initially | Confirm its OAuth return URL, HTTPS, environment settings, and free-plan terms. |

Alternatives considered:

- Firebase Auth + Firestore offers Google login and offline database features,
  but requires a document model and different transaction/security rules.
  It is worth reconsidering if offline account editing becomes a primary need.
- An independent auth service plus a separate database adds configuration and
  integration work without a clear benefit for this small release.
- Console logging alone cannot collect reliable production errors. GlitchTip
  may offer an alternative, but self-hosting creates maintenance and backup work.
- Firebase Crashlytics is not the React web monitoring choice here.

### Cost verification before implementation

Official pricing/documentation sites returned network-policy 403 errors during
research. Current numeric quotas and pricing have not been verified. Do not
choose a plan on the assumption that an old quota still applies.

Researcher must record the current Supabase database/storage/egress and active-user
allowances, inactive-project pausing, recovery/backup access, project limits,
Google provider requirements, and whether a payment method is required.
For Sentry, verify error events, retention, seats, source-map support, alerts,
overage behavior, and the treatment of any trial expiry. Check hosting terms too.
Start with error reporting only; replay and performance tracing are out of scope.
Keep paid overages disabled where supported and document quota-exhaustion behavior.
Review usage after launch; retain manual exports as a recovery option.

## Repository findings that affect the design

- `src/db.ts` uses one Dexie database named `talabuddy`, without account ownership.
  Preserve its name and records for guests; do not rename or clear it during login.
- `src/App.tsx` reads Dexie directly through `useLiveQuery` and writes directly
  for the Demo flow. Changing save helpers alone will not cover the full app.
- `src/components/PaymentForm.tsx` calls the local save helper and handles
  `BalanceChangedError`. Preserve its review-and-confirm behavior remotely.
- Existing local transactions enforce payment balance checks and whole-backup
  replacement. Cloud requests must retain atomicity, including across devices.
- Money uses integer centavos and JavaScript safe-integer limits. Imported IDs
  are validated strings, not necessarily UUIDs. Dates are date-only values.
- `src/main.tsx` uses `HashRouter`. Handle OAuth callback parameters explicitly
  before ordinary routing; do not assume a server callback route exists.
- `vite.config.ts` precaches static PWA assets. Keep credentials, account API
  responses, and production source maps outside service-worker caches.
- UI copy currently promises local-only storage in several places; update all
  affected claims according to the selected workspace.
- `.gitignore` already excludes environment files, keys, logs, and financial
  exports. No `.github` workflows were found in the inspected checkout.

## User experience: UI engineer work

1. Place an **Account & cloud data** card first in Settings. Guests see
   “Continue with Google” and a clear explanation that device data remains local
   until they choose to import it. Follow Google's button branding requirements.
2. Make the topbar account control link to Settings. Show an explicit mobile
   “Sign in” action: the existing small avatar is hidden on narrow screens.
   Reuse the sidebar footer for account and storage context on desktop.
3. Use truthful states: “Saved on this device,” “Checking account…,”
   “Opening Google…,” “Saved to your account,” “Saving…,” “Save failed,”
   “Offline — account changes need internet,” and “Sign in again to continue.”
   Never show saved success before server acknowledgement.
4. On first sign-in, display the cloud workspace. Offer a separate import prompt
   showing destination email, bill/payment counts, Export backup, Add to my
   account, and Not now. Never silently upload or replace records.
5. On sign-out, return to guest records with an explicit workspace label.
   Explain that retained guest records are still accessible on this browser;
   signing out is not a way to lock or remove those local records.
6. Account switching closes record dialogs and clears account-specific state.
   An in-flight save must finish or be reconciled before its outcome is described.
   Never display another account's records while checking the next session.
7. Keep backup tools, but label their target: device records or the current
   account. Cloud replacement requires explicit confirmation naming the account.
8. Unexpected render errors show a recovery fallback with reload/retry and a
   copyable reference when an event is captured. Keep ordinary form errors inline.
   Technical stacks belong in Sentry, not the user interface.

Acceptance: keyboard navigation, visible focus, focus restoration after dialogs,
announced status/errors, long emails wrapping, 44px primary touch targets,
360px layout and 200% zoom without clipping. Keep existing mobile navigation.

## Architecture: senior software engineer work

### Authentication and workspace boundaries

- Use one Supabase browser client and a small session/workspace provider.
  Workspace is either guest or the verified authenticated user.
- Use the provider's supported authorization-code/PKCE flow, minimal identity
  scopes, exact Google callback URI and app redirect allowlists. Return only to
  known internal locations. Test callback handling with the existing hash router.
- Cover startup, canceled consent, callback errors, refresh, expiration, logout,
  and cross-tab session changes. Do not infer authorization from UI state alone.
- Clear account state before switching workspaces; cancel/ignore stale requests
  using the session/workspace identity. Guard modal and form lifetimes as well.
- Keep account records in memory initially, separate from guest IndexedDB.
  A loaded account may remain readable while offline in that session, labeled
  as potentially stale. A cold start needs internet to load account records.
  No durable authenticated cache or offline mutation queue in this release.
- Guest mode keeps existing persistence. Do not copy cloud records into the
  shared guest database. Switching tabs/accounts must not repopulate stale data.

### Data access and cloud schema

Keep a small explicit data-access boundary for the operations the app already
uses; avoid a generic synchronization framework. Guest operations reuse `db.ts`.
Account operations call Supabase and refresh the current snapshot on successful
mutations and window focus. No realtime subscription is needed initially.
Refactor every read/write caller, including Demo, exports, restore, payment
deletion, details, and dashboard reads, to use the active workspace.

Proposed tables:

| Table | Minimum fields and constraints |
| --- | --- |
| `bills` | `owner_id`, text `id`, name, category, integer centavo amount, date-only due date, notes, revision; primary key `(owner_id, id)` |
| `payments` | `owner_id`, text `id`, bill ID, integer centavo amount, date-only payment date, revision; primary key `(owner_id, id)` and composite foreign key to the same owner's bill |
| `import_batches` | Owner, stable import operation ID, source identity and committed result; supports safe retry and duplicate-import detection |

Use PostgreSQL integer storage wide enough for existing safe values, with explicit
safe-integer and aggregate bounds. Validate the database API's number encoding
and round-trip the existing large-money fixtures without losing a centavo.
Keep dates within the existing supported range and enforce lengths/categories.
Use ownership indexes; profiles and file storage are unnecessary for this scope.

Enable row-level security on every user-data table for all operations. Ownership
must match the verified session. Use both row visibility and write checks;
foreign keys must reject cross-owner payment references.

### Financial integrity and concurrency

- Server transactions must enforce the same rules as `domain.ts`/`db.ts`;
  client Zod validation is for feedback, not authorization or final correctness.
- Serialize affected mutations by locking the account and bill consistently.
  Account locking also protects aggregate limits and atomic restore/import.
  Validate latest balances inside the transaction. Apply the protocol to bill
  edits, payment create/edit/delete, Demo, import, and restore.
- Stable payment IDs make a retry idempotent only when the stored payload matches;
  conflicting reuse must fail. Never convert an ambiguous timeout into a second
  payment with a new ID. Reconcile the committed result first.
- Full payment carries the expected balance; reject stale confirmation and ask
  the user to review the updated balance. Two devices cannot both pay it in full.
- Use revisions to reject stale bill/payment edits rather than silently overwrite
  another device's changes. Refresh and ask the user to review the latest record.
- Scope RPC authorization to the session; restrict function grants and direct
  writes that could bypass financial invariants. If privileged functions are
  needed, review ownership checks, fixed search paths, and minimum privileges.

### Existing records, import, export, and restore

- Export a guest backup before migration is encouraged and always available.
- Validate the entire import server-side. Import bills/payments atomically and
  preserve text IDs and relationships. Compare existing IDs and payloads:
  identical records may be skipped; conflicting content aborts with a review
  message. Do not overwrite existing account records during additive import.
- A stable owner-bound batch ID and server result make retries safe after a
  commit whose response was lost. Repeated imports must not duplicate payments.
- Never delete guest source records automatically, including after success.
  Keep guest import available later in Settings.
- Export only the active workspace. Cloud exports use a consistent snapshot.
  Restore remains replacement, scoped only to the current owner and transactional
  across both tables. Validate first and confirm the destructive scope clearly.
- Specify tested export/recovery and account-data deletion procedures before
  release. User deletion must remove related application data with no orphans.

## Sentry assessment and debugging design

Recommendation: use Sentry for this project. It fits React render exceptions and
explicitly captured asynchronous auth/database failures. It should help answer
“saang component/file nangyari?” through component stacks and matching source
maps. The failing location is evidence, not a guarantee of the underlying cause.

Focused compatibility check: npm reports `@sentry/react` and
`@sentry/vite-plugin` version 11.29.0. The React SDK's peer dependencies include
React 19 and Router 7. The plugin Node requirements accommodate the project's
documented Node 22.12+/24 setup. Official SDK/plugin source was reviewed for
capabilities; no packages were installed and no instrumented Vite 7 build ran.
Resolve and pin compatible versions again at implementation time.

Version-specific details: the reviewed SDK exposes `dataCollection` category
controls, `beforeSend`, and `beforeBreadcrumb`; do not copy obsolete privacy
configuration examples. React 19 root hooks can use `reactErrorHandler()`.
Choose one reporting owner for caught render failures to avoid duplicate
boundary/root-hook events. Error capture needs no router tracing integration.
The Vite plugin offers `sourcemaps.filesToDeleteAfterUpload`; hidden source maps
alone still leave deployable files, so assert their removal from final output.

- Initialize monitoring before rendering in `main.tsx`. Add an application
  boundary and targeted boundaries where the rest of the app can recover.
- Capture unexpected handled failures at persistence/auth operation boundaries.
  Render boundaries do not catch every event-handler or asynchronous failure.
  Do not report routine validation, canceled login, or expected stale-balance
  conflicts as unexpected crashes.
- Include release/commit ID, environment, sanitized route, static operation and
  component tags, component stack when available, and event reference.
  Deduplicate reports so a boundary and explicit capture do not report twice.
- Default to no personal data, no session replay, no request bodies, and no
  performance tracing. Review default integrations and breadcrumbs explicitly.
  Allow only safe diagnostic context; sanitize messages, stack URLs, query/hash
  fragments, headers, and automatic breadcrumbs before transmission.
- Exclude emails, names, bill details, amounts, dates tied to records, notes,
  backup contents, form values, session tokens, OAuth codes, and auth headers.
  Avoid attaching users unless a justified privacy-reviewed need appears.
- Upload source maps privately from CI with a matching release/artifact identity.
  Delete maps from deployable output after upload and verify PWA precaching does
  not include them. A source-map upload token is a CI secret.
- Sentry failure, blocking, or quota exhaustion must not block saving or rendering.
  Show no claim that an event arrived when only local capture is known.
  An event ID is not proof of delivery; offline use, browser shutdown, or blocked
  telemetry can prevent delivery. Do not promise every error appears instantly.
- A controlled staging render error and asynchronous save failure must produce
  actionable component/file/line reports from the exact deployed release. Inspect
  payloads with distinctive fictional values to prove private data is excluded.

The Sentry browser DSN is public configuration, not an administrative secret.
Its visibility does not authorize exposing upload tokens. Verify available alert
features and event budgets on the selected free plan before relying on alerts.

## Security specialist release requirements

- Review authentication, row-level policies, composite ownership constraints,
  RPC grants, concurrency behavior, and account transitions independently.
- Browser configuration may contain the Supabase URL/publishable key and Sentry
  DSN. It must never contain a Supabase service/admin key, Google client secret,
  database password, or Sentry upload token. All `VITE_*` values are public.
- Keep real credentials in provider/deployment/CI secret stores. Commit only
  placeholder configuration examples. Never send secrets in screenshots/logs.
- Scan staged changes, tracked files/history as appropriate, and production
  output for secrets and private financial data before GitHub publication.
  Ignore rules do not protect already-tracked files; rotate exposed credentials.
- Add required test/build and secret-scan CI checks, minimal workflow permissions,
  reviewed/pinned action versions, and dependency checks suited to the repository.
  Use GitHub secret scanning/push protection where available; verify availability
  rather than assuming the repository's plan includes every feature.
- Restrict deployment headers and content security policy to necessary app/auth/
  monitoring destinations; test redirects and PWA behavior with the final policy.
- Configure auth abuse/rate protections supported by the provider. Basic Google
  identity scopes only; this feature needs no Gmail/Drive/bank permissions.
- Publish accurate storage/telemetry disclosures and document export/deletion.
  Choose a suitable service region; financial records remain sensitive even on
  a free plan. No claim of a completed security audit during planning.

## QA matrix and definition of done

| Area | Required evidence |
| --- | --- |
| Authentication | Real staging Google login; cancellation; bad callback; refresh/expiry; logout; two accounts; mobile browser and installed PWA callback return. |
| Authorization | Database integration tests prove anonymous and account B cannot read/change account A records, forge ownership, or attach payments across owners. |
| Race conditions | Concurrent full payments, partial/full race, bill edit/payment race, edit/delete race, stale revisions, and timeout retries preserve balances and avoid duplicates. |
| Account transitions | Switching/logout during query/save/modal and across tabs shows no old account data or stale response; guest records remain separate. |
| Migration | Empty/local/existing cloud data, arbitrary text IDs, repeated import, collisions, invalid backup, network loss before/after commit; original guest records survive. |
| Backup recovery | Active-workspace export only; cloud snapshot consistency; confirmation names target; invalid/failed restore changes nothing; tested rollback and deletion procedures. |
| Offline/outages | Existing guest use survives offline; account writes fail honestly and retain safe form input; cold start and paused/quota-limited providers show recoverable states. |
| Diagnostics | Render and async failure show useful source-mapped reports for matching release; no sensitive synthetic values in payload; blocked monitoring does not break app. |
| PWA and upgrade | Existing `talabuddy` data survives deployment; old worker updates safely; callback works; no account API data or source maps in caches. |
| Existing features | Bills, duplicate cycle, Demo, partial/full payments, edit/delete, reminders, calendar export, money/date rules, and local backups still work. |
| Accessibility | Keyboard/focus/status/error behavior and narrow/zoomed layouts meet the UI criteria above. |
| GitHub release | Existing `npm test` and `npm run build`, new meaningful DB/browser checks, secret scan, and deployment artifact inspection pass. |

Do not use mocked browser tests as the only evidence for database policies or
concurrency. Use a disposable database with real authenticated test identities
and synthetic records. Use staging for the final real Google sign-in smoke test;
never automate entry of real credentials into a test fixture.

Release blockers: cross-account exposure, data loss, duplicate/overpaid payment,
unsafe migration/restore, leaked secrets/private telemetry, or unmapped production
errors that prevent the promised debugging workflow. QA signs off after fixes;
the security specialist reviews the final configuration and diff before release.

## Work packages and handoffs

| Order | Owner | Deliverable and exit check |
| --- | --- | --- |
| 1 | Researcher | Current plan/quotas, pricing risks, Google setup checklist, chosen service region, compatible dependency versions; confirm accounts/config needed. |
| 2 | UI engineer | State-based Settings/topbar/migration/error design using existing components; mobile and accessibility review. |
| 3 | Senior engineer + security review | Versioned SQL migrations, policies, transactions/RPCs, and integration tests prove isolation and financial correctness. |
| 4 | Senior engineer | Auth/session/workspace boundary and all data-access callers integrated; guest data preserved; OAuth callback verified. |
| 5 | Senior engineer + UI engineer | Migration/export/restore, honest offline behavior, revised storage copy, recovery/deletion procedures. |
| 6 | Senior engineer | Sentry SDK, boundaries, safe capture, private source maps and CI configuration; staging events inspected. |
| 7 | QA + security specialist | Execute matrix, review final diff/artifacts/settings, resolve release blockers, record results and rollback instructions. |
| 8 | Release | Staged review, configuration checks, then deployment and post-deploy login/payment/error-report smoke checks. |

Planning used separate technology researcher, UI engineer, and security/QA
reviews, with senior engineering synthesis. During implementation keep QA and
security sign-off distinct from the implementing engineer's self-checks.

### Files expected to change

- `src/main.tsx`: session setup, callback handling, monitoring and error boundary.
- `src/App.tsx`: active-workspace reads/writes, Demo, settings, migration, restore,
  account controls, loading/errors and privacy claims.
- `src/components/PaymentForm.tsx`: workspace save operation and remote conflict
  handling while preserving existing confirmation behavior.
- `src/db.ts`: keep guest behavior; share only small operation contracts needed.
- `src/domain.ts`: reuse validation; adjust only if the remote contract needs it.
- `src/index.css`: responsive account/status and migration/error presentation.
- New small auth/cloud/monitoring modules and SQL migration/integration fixtures;
  colocate meaningful tests. Do not split unrelated existing UI just for cleanup.
- `package.json` and lockfile: Supabase and Sentry dependencies, minimal browser/
  database test tooling if needed; verify Node/React/Vite compatibility.
- `vite.config.ts`: private source-map upload/removal, release and PWA exclusions.
- `.env.example`, `.github/workflows/*`, deployment configuration, README and
  operations notes: public-vs-secret config, checks, callback URLs, recovery.
- Existing App/DB/domain tests: retain assertions and extend affected callers.

### Rollback

Keep the original guest database intact. Prepare an app rollback that disables
new cloud mutations without presenting cloud records as guest records. Never
delete cloud data as rollback. Export an account snapshot before destructive
schema changes; define how committed writes remain recoverable. Verify older
PWA assets cannot send unsafe writes after a server migration; prefer additive
schema changes and reject unsupported clients when necessary.

### Deliberately deferred

Offline account edits/sync conflicts, shared accounts, email/password login,
bank connections, automatic payments, push notifications, session replay,
performance monitoring, and an in-app developer dashboard. Sentry provides the
developer issue view; the app needs only safe recovery messages and references.

## Official references

These are implementation references, not a claim that current pricing pages
were accessible or their quotas verified during this planning session.

- https://supabase.com/pricing
- https://supabase.com/docs/guides/auth/social-login/auth-google
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://firebase.google.com/pricing
- https://firebase.google.com/docs/firestore/manage-data/enable-offline
- https://sentry.io/pricing/
- https://docs.sentry.io/platforms/javascript/guides/react/
- https://docs.sentry.io/platforms/javascript/guides/react/sourcemaps/uploading/vite/
- Verified Sentry source references:
  https://github.com/getsentry/sentry-javascript/blob/11.29.0/packages/vite-plugin/README.md
  and https://github.com/getsentry/sentry-javascript/blob/11.29.0/packages/react/src/error.ts
  and https://github.com/getsentry/sentry-javascript/blob/11.29.0/packages/core/src/types/options.ts

Verification performed: repository/code/config/test inventory inspection and
specialist planning reviews, plus Sentry npm metadata and official source checks.
No application tests, provider configuration,
real OAuth flow, migration, live telemetry, or runtime security verification
were performed for this documentation-only task.
