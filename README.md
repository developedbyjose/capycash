# CapyCash

A mobile-first personal tools web app, starting with bills and payment tracking.

Name combines a friendly capybara mascot with “cash.” Domain and trademark availability have not been checked.

## Project status

MVP implemented: bills, partial payments, grouped reminders, calendar export,
local persistence, backup/restore, and optional Demo sample.

Optional cloud-account integration is implemented, with owner-isolated Supabase
tables, transactional RPCs, account deletion, and rate limits deployed to the
CapyCash project. Google is enabled and production redirects are configured;
Google audience is External/In production.
The frontend is publicly deployed with the known PWA upgrade issue deferred
at the operator's request. Current URL:
https://capycash.developedbyjose.workers.dev/.
See [Cloudflare auth cutover](docs/cloudflare-auth-cutover.md),
[earlier public deployment status](docs/public-deployment.md),
[private release verification](docs/private-release-verification.md), and
[backend deployment status](docs/backend-deployment.md). See [the setup and verification notes](docs/supabase-setup.md).

## Run locally

Requires Node.js 22.12+ (or Node 24).

```sh
npm ci
npm run dev
```

For account features, copy `.env.example` to `.env.local` and set the Supabase
project URL and publishable key. With no configuration, guest mode still works.
Only these public values belong in `VITE_*`; never add an admin/service key or
Google client secret. Restart Vite after changing environment values.

```sh
npm test
npm run build
npm run preview
```

Production output is `dist/`. For Vercel, select Vite, build with `npm run build`,
and publish `dist/`. Routing uses URL hashes so no server rewrite is required.

## Supabase tooling

Supabase CLI 3.8.0 is pinned as a development dependency. After `npm ci`, run
`npx --no-install supabase --version` or `npx --no-install supabase --help`.
This installs tooling only; it does not create or link a hosted project.

The Management API is an HTTPS service, not a separate install. CLI/API access
requires authorization and network access to `api.supabase.com`. Store any
`SUPABASE_ACCESS_TOKEN` in the Cloud environment secret settings, never in
source control or a `VITE_*` variable. An MCP connection authorizes the plugin
separately; it does not automatically log the local CLI in.

The current Cloud configuration blocks that API domain and rejected a runtime
network grant. An environment editor must allow `api.supabase.com` in its
network settings before CLI/API account operations can be verified. The official
Supabase plugin is connected and was used to deploy and verify the database;
it does not transfer its authorization to the local CLI.

See [the authentication, database, and debugging plan](docs/auth-database-observability-plan.md).

## Data and reminders

Guest records are stored in IndexedDB on the current browser and origin. Signed-in
records are stored separately in the account's cloud database, with online writes
and a temporary in-memory view. No account records are copied to guest storage.
Adding guest records to an account requires explicit confirmation and keeps the
original device copy. Signing out returns to those guest records, which remain
accessible to anyone using that browser. Export JSON backups from Settings before
clearing browser data or switching devices/URLs. Restoring a valid backup replaces
only the active workspace after confirmation.
Calendar events are one-time snapshots; calendar apps control reminder delivery.
The app does not make payments, connect banks, or send background push alerts.

## Verification

Automated tests cover centavo arithmetic, validation, date boundaries,
transactional payments and restores, persistence across reopen, and rendered
React flows for adding/editing/duplicating bills and payment error handling. Full-payment confirmations recheck the current balance
inside the transaction, block duplicate submissions, and keep the dialog open while saving.
Manual payment forms validate the maximum remaining amount as you type.
TypeScript checks and the production build pass. Offline assets are generated
with Workbox. Additional account tests cover session transitions, safe retries,
source-record import consent, and stale cloud responses. Database checks cover
owner isolation, atomic writes, imports and restores; a concurrent full-payment
check records only one payment. Real Google OAuth and installed-PWA return flows
still require provider setup and staging verification. Detailed evidence and
remaining checks are in the setup notes.

Known minor limits: paid details show duplicate Paid badges; calendar export
for the extreme supported date December 31, 9999 has an invalid end date.
These do not affect ordinary billing dates.

See [the MVP plan](docs/mvp-plan.md).

## Project-local Ponytail

Ponytail guidance is in `AGENTS.md`; its six skills are in `.agents/skills/`.
Installed from https://github.com/dietrichgebert/ponytail at commit
`ebd8654c2c627f721eb8f9c0d1bd4090a29f9e10`.

This uses Ponytail’s documented rules-and-skills installation, not the global
Codex marketplace installation. Lifecycle hooks and automatic mode switching
are not installed. No user-wide Codex configuration was changed.
A new session opened in this folder may be needed for skill discovery.

## Safe Git delivery skill

The project skill is in `.agents/skills/safe-git-delivery/SKILL.md`; invoke it as
`$safe-git-delivery` or ask to prepare a safe commit/push. It chooses `feat/` for
new capabilities and `fix/` for bugs, scans exact staged files and outgoing commit
history, and requires a separate privacy review. The helper never commits or pushes.

Use an isolated Python environment outside the repository and install the pinned
scanner with `python -m pip install -r .agents/skills/safe-git-delivery/requirements.txt`.
Run its tests with that interpreter:

```sh
python -B -m unittest discover -s .agents/skills/safe-git-delivery/tests -v
```

No Git hooks or CI enforcement are installed. Missing scanner, incomplete history,
or unresolved findings stop the skill's delivery workflow. False-positive exceptions
must identify an exact file/blob/rule/line and a reviewed reason; real credentials
must be removed and rotated rather than excepted.


## CapyCash balance mascot

The balance card uses custom generated artwork based on the supplied capybara reference,
with transparent 128px/256px PNG derivatives and a separate responsive layout column.
The featured card spans the grid on tablet widths so the mascot does not crowd balances.


## Public repository and sample data

Demo bills, amounts, and test fixtures are fictional. Personal financial records
are stored in the visitor's browser or their isolated cloud account and are not
part of this repository.
Do not commit exported backups, credentials, environment secrets, or private keys.
The ignore rules exclude these files and the local Sites configuration.

This repository starts from a sanitized source snapshot. The earlier deployment
repository's Git history is intentionally not imported because it contained a
personal bill example. All current application source, assets, tests, and project
Ponytail skills are included.
