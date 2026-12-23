# CapyCash — Mobile-First MVP Plan

## Goal

Build a personal tools website with Bills & Payments as its first module.
Help the user see what needs payment, when it is due, and how much remains.
No login required. Future personal tools can be separate modules.

## Confirmed decisions

- Browser-local storage with manual export/import backup; no cloud sync.
- In-app reminders plus calendar export, not automatic push notifications.
- The Demo sample payment of PHP 7,000 is already paid.
- Mobile-first experience; PHP currency and device-local dates.

## Stack

- React, TypeScript, and Vite.
- Tailwind CSS and shadcn/ui.
- IndexedDB through Dexie.
- React Hook Form and Zod for forms and validation.
- React Router for navigation.
- Vercel static hosting is the proposed deployment target.
- Web app manifest and service worker for installation on supported devices
  and offline reopening after the first successful load.

## Features

### Dashboard

Show total unpaid balance, overdue bills, and bills due within seven days.
Sort upcoming bills by due date. Quick actions: Add Bill, Record Payment,
and Add to Calendar.

### Bills and payments

Add and edit bills with name, category, amount due, full due date, and notes.
Categories: credit card, utilities, loans, subscriptions, and other.
Record multiple payments with amount and actual payment date.
Support corrections and payment deletion with confirmation.
Calculate remaining balance from actual payments.

Display Unpaid, Partially Paid, or Paid independently of due status.
A bill is overdue only after its due date and while it has an unpaid balance.
Each bill represents one billing cycle. Duplicate Bill creates a new cycle
with a new amount and due date, without copying payments.

### Reminders

Group unpaid bills as upcoming, due today, or overdue.
Export a bill as an .ics calendar event with requested reminders one day
before and on the due date. Calendar apps control notification delivery.
Exports are snapshots: changes and payments do not update imported events.

### Storage and backup

Persist records in IndexedDB. Export and import versioned JSON backups.
Validate the whole import before writing; replace existing data only after
confirmation. Invalid imports leave saved data unchanged.
Explain that clearing browser data can remove records, and devices do not sync.

## Mobile experience

Navigation: Overview, Bills, Settings. Bill details contain payment history
and payment actions. Single-column layouts, large touch targets, readable
amounts, labeled statuses, accessible forms, and English interface labels.
Support a 360px-wide viewport without horizontal scrolling.

## Data model

- Bill: ID, name, category, amount due, due date, optional notes.
- Payment: ID, bill ID, amount, payment date.

Use integer centavos for money. Derive balances and statuses.
Reject zero/negative amounts and payments exceeding the remaining balance.
Use date-only values for billing dates to avoid UTC date shifts.

## Optional demo

Fresh installations start empty. Provide an optional demo action:

| Field | Value |
| --- | --- |
| Bill | Demo Credit Card |
| Due date | November 26; year selected in the form |
| Amount due | PHP 18,000.00 |
| Actual payment | PHP 7,000.00 |
| Remaining | PHP 11,000.00 |
| Status | Partially Paid |

The actual payment date is entered separately; do not infer it from the due date.

## Delivery order

1. Mobile app shell, local database, bill management.
2. Payments, calculated balances, dashboard, due alerts.
3. Calendar export, backup/restore, offline support, verification.

## Acceptance checks

- Demo sample produces PHP 11,000.00 remaining.
- Full payment clears the balance and overdue alert.
- Editing/deleting payments recalculates balances correctly.
- Dates behave across midnight and month/year boundaries.
- Refresh and offline reopening preserve records.
- Backup restore preserves bill/payment relationships.
- Invalid imports leave existing records untouched.
- Calendar export contains the correct due date and reminders.
- Main flows work at 360px width and with keyboard navigation.

## Deferred

Login, cloud sync, automatic push/email/SMS reminders, bank integration,
income and expense tracking, budget limits, automatic recurring bills.

## Name

CapyCash combines a friendly capybara mascot with “cash.” Domain and trademark availability are unverified.
