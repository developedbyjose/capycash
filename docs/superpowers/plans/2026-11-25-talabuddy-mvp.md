# TalaBuddy MVP Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans inline. Steps use checkbox syntax.

**Goal:** Deliver the mobile-first Bills & Payments module with no login.
**Architecture:** A static React app with Dexie transactions for browser-local data, pure domain functions for balances/dates/backup validation, and accessible modal forms.
**Tech Stack:** React, TypeScript, Vite, Tailwind, shadcn-style Radix Button, Dexie, React Hook Form, Zod, React Router, vite-plugin-pwa, Vitest.
**Spec:** ../../mvp-plan.md

## Global Constraints

PHP integer centavos; date-only dates; browser-local data; no authentication,
cloud sync, bank integration, or automatic push. Empty initial state.

## Review Focus

- Overpayments and editing a bill below its paid amount must be rejected.
- Imports with duplicate IDs, orphan payments, or invalid dates must not mutate data.
- Calendar text must be escaped and dates must not shift with timezone.
- Payment edits/deletions and bill duplication must keep balances accurate.
- Storage failures must be visible and must not dismiss unsaved forms.

### Task 1: Domain and persistence

Files: src/domain.ts, src/db.ts, src/domain.test.ts, src/db.test.ts.
Interfaces: Bill, Payment, Backup; remaining(bill,payments), dueStatus(bill,payments,today), parseBackup(input), calendarEvent(bill), transactional saveBill/savePayment/removePayment/restoreBackup.
- [x] Write tests for Demo remaining 1100000 centavos, payoff, overpayment rejection, duplicate/orphan imports, leap-year dates, calendar escaping and date boundaries.
- [x] Run npm test; observe missing module failure before writing production functions.
- [x] Implement domain functions and transactional Dexie persistence; run tests until green.

### Task 2: Mobile app and forms

Files: src/App.tsx, src/components/ui/button.tsx, src/index.css, src/main.tsx.
Interfaces: hash routes /, /bills, /settings; bill details and dialogs use Task 1 persistence.
- [x] Implement overview summaries, filtered/sorted bills, search, bill details, payment history, add/edit/duplicate bills, record/edit/delete payments, calendar downloads, backup restore, optional demo form.
- [x] Use accessible labels, native dialogs, responsive single-column mobile layout, visible errors and guarded destructive actions.
- [x] Run npm run build for type checks and production bundling.

### Task 3: Offline, verification, delivery

Files: vite.config.ts, public/icon.svg, README.md.
- [x] Configure offline asset precaching and install manifest.
- [x] Run complete tests and production build; inspect UI in a browser if available.
- [x] Review all data-changing call sites; document deployment and verification limits.

## Execution notes

Ruling: implement in the existing dedicated project directory; it has no Git checkout or existing app edits to isolate.
Ruling: retain Vite and the agreed stack; hosting is a separate adapter, no backend needed.

## Verification ledger

- Task 1 complete: initial missing-module RED, then domain/storage tests GREEN.
- Task 2 complete: TypeScript build GREEN; UI integration covers bill creation,
  partial payment, payment editing, and clean duplication.
- Task 3 complete: manifest and Workbox generated; 19 tests GREEN; production build GREEN.
- Ruling: existing dedicated project directory is the work area (no prior Git repo).
- Ruling: removed import-only record/file caps so valid local exports remain restorable;
  validation now aggregates payments in one pass.
- Ruling: use integer-derived decimal strings/Intl parts to preserve all accepted cents.
- Final review: independent reviewer identified backup asymmetry, money edit precision,
  missing grouped reminders/calendar actions, unspecified demo date, modal errors, contrast.
  Added failing reproductions, fixed them, and ran the green suite.
- Deferred minor: duplicate Paid badges in details; December 31, 9999 calendar end date.
- Verification limit: preview relay timed out; actual browser/mobile/offline QA unverified.
- Hosting note: bundled Sites helper scripts are absent from this environment;
  native Site identity is retained in .openai/hosting.json.
