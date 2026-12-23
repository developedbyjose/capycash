# CapyCash

A mobile-first personal tools web app, starting with bills and payment tracking.

Name combines a friendly capybara mascot with “cash.” Domain and trademark availability have not been checked.

## Project status

MVP implemented: bills, partial payments, grouped reminders, calendar export,
local persistence, backup/restore, and optional Demo sample.

## Run locally

Requires Node.js 22.12+ (or Node 24).

```sh
npm ci
npm run dev
```

```sh
npm test
npm run build
npm run preview
```

Production output is `dist/`. For Vercel, select Vite, build with `npm run build`,
and publish `dist/`. Routing uses URL hashes so no server rewrite is required.

## Data and reminders

Records are stored in IndexedDB on the current browser and origin. Export JSON
backups from Settings before clearing browser data or switching devices/URLs.
Restoring a valid backup replaces existing records after confirmation.
Calendar events are one-time snapshots; calendar apps control reminder delivery.
The app does not make payments, connect banks, or send background push alerts.

## Verification

29 automated tests cover centavo arithmetic, validation, date boundaries,
transactional payments and restores, persistence across reopen, and rendered
React flows for adding/editing/duplicating bills and payment error handling. Full-payment confirmations recheck the current balance
inside the transaction, block duplicate submissions, and keep the dialog open while saving.
Manual payment forms validate the maximum remaining amount as you type.
TypeScript checks and the production build pass. Offline assets are generated
with Workbox. Actual 360px rendering, device installation, calendar notification
delivery, and offline navigation have not been browser-verified because the
managed preview relay timed out.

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


## CapyCash balance mascot

The balance card uses custom generated artwork based on the supplied capybara reference,
with transparent 128px/256px PNG derivatives and a separate responsive layout column.
The featured card spans the grid on tablet widths so the mascot does not crowd balances.


## Public repository and sample data

Demo bills, amounts, and test fixtures are fictional. Personal financial records
are stored in the visitor's browser and are not part of this repository.
Do not commit exported backups, credentials, environment secrets, or private keys.
The ignore rules exclude these files and the local Sites configuration.

This repository starts from a sanitized source snapshot. The earlier deployment
repository's Git history is intentionally not imported because it contained a
personal bill example. All current application source, assets, tests, and project
Ponytail skills are included.
