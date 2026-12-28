# CapyCash Privacy and Deletion Implementation Plan

Status: deletion implementation authorized separately and completed locally; deployment remains on hold. Privacy/Terms publication and real-user deletion are not authorized by this plan.

**Goal:** Publish understandable Privacy and Terms pages and provide a workable way to exercise account/data rights before inviting other users.

**Architecture:** Reuse the current app routes, Settings, export, and Supabase ownership rules. Proposed first release: self-service Delete account backed by one authenticated Supabase Edge Function within the Free-plan allowance, with verified manual email handling as a fallback. The action deletes the account and all associated records in the active cloud application database; there is no separate keep-account/clear-records feature in this release.

**Tech stack:** Existing React/Vite app, IndexedDB, Supabase Auth/Postgres, one proposed Supabase Edge Function, and planned Cloudflare Pages hosting.

**Spec:** The scope and proposed behavior below. Operator decisions remain proposals until approved.

## Global constraints

- Keep it simple and match actual app behavior.
- Implement only the separately approved self-service deletion scope. Do not deploy yet; legal pages and retention automation remain out of scope.
- No new dependency, paid service, or extra Google permission.
- Keep the Supabase organization on Free; do not enable paid upgrades or add-ons. Verify the current function allowance and resource limits before implementation; handle quota/service failures without claiming deletion succeeded.
- Do not claim certification, complete legal compliance, end-to-end encryption, or absolute security.
- Policies must describe working practices, including manual processes and their limits.

## Verified current behavior

- Google scopes are `openid email profile`. Authentication is handled by Supabase; the app does not receive the user's Google password or request Gmail, Drive, or Google Calendar access.
- Supabase may retain Google identity/profile metadata even when the UI only displays email. Confirm the exact stored fields with a synthetic account before finalizing the notice.
- Guest bills/payments remain in IndexedDB for that browser and site address. Importing them into an account requires confirmation and keeps the guest copy.
- Account bills/payments are stored in Supabase; the recorded project region is Singapore. Account records are shown in memory, while the SDK persists authentication session information in browser storage.
- Export downloads a JSON copy of bills/payments, not a complete copy of authentication metadata or provider logs. Restore replaces the active workspace after confirmation.
- Current sign-out ends the current session; it does not delete records or sign out every device.
- Calendar export creates a separate file/event. The app does not transfer money, connect banks, or deliver background push reminders.
- Account deletion is implemented locally, pending deployment and hosted end-to-end checks. The schema cascades an Auth-user deletion to bills, payments, account state, and mutation receipts. Receipts contain mutation payloads and must be included in erasure checks.

## Local implementation record

Settings, fresh same-account Google sign-in, explicit confirmation, the server-only
Edge Function, live-session/freeze migration, completion checks, and the email
fallback are implemented. See [operator runbook](../../account-deletion-runbook.md).
Application/handler tests, production build, Deno type checks, and disposable
PostgreSQL tests cover the local implementation. The bootstrap is not GoTrue;
the release checklist below remains open until verified on the approved site
with disposable Google accounts. No hosted migration, function deployment,
policy publication, automatic retention task, or real-user deletion occurred.

The separately approved [server-side rate limits](../../rate-limiting.md) are
also implemented locally for reads, writes, and deletion. Their private counters
are included in account deletion and completion verification. They do not
replace provider-level DDoS protection. Deployment remains on hold.

## Proposed release tasks

### 1. Confirm the facts and operating commitments

- [ ] Finalize [OPERATOR NAME] and confirm developedbyjose@gmail.com is monitored. The operator handles access, correction, export, deletion fallback, and complaints.
- [ ] Inventory actual Google metadata, hosting/auth logs, service providers, storage locations, and any administrative access. No analytics integration was found in app source; verify deployment settings before making a tracking claim.
- [ ] Establish a weekly check of developedbyjose@gmail.com. Target manual-fallback acknowledgement within 7 calendar days of receipt and verified deletion within 30 calendar days after ownership verification and deletion-scope confirmation. Explain delays and the next expected update before the target is missed. These are operating targets, not statutory deadlines or extensions of any shorter legal requirement.
- [ ] Put the proposed retention schedule below into the operator runbook and verify it is practical before publication. Self-service attempts deletion after authentication and final confirmation; the 30-day manual target is not an intentional waiting period for self-service. Do not claim completion during an outage or before verification.

#### Proposed retention schedule

| Information or event | Proposed period or action |
| --- | --- |
| Account, bills/payments, and necessary save-retry records | Keep only while needed to provide the service; manually review necessity every 6 months and remove information no longer needed. No automatic inactivity purge or promise of indefinite retention. |
| Manual deletion fallback | Acknowledge within 7 calendar days of receipt; target completion within 30 calendar days after ownership verification and scope confirmation. |
| Support/privacy emails and minimal deletion-confirmation records | Remove within 90 days after request closure, including mailbox Trash. Keep no financial backup or unnecessary record contents in the confirmation log. |
| Guest records | Browser/user-controlled; remain until the browser or user clears site data. No remote deletion or operator-controlled expiry. |
| User-downloaded backups and calendar events | User-controlled; no operator deletion deadline for copies outside the service. |
| Provider logs/backups | Follow verified provider-managed retention. Supabase currently lists 1-day Free-plan API/database log retention; confirm other log/backup periods before publication. This is not a 1-day erasure guarantee for every provider-held copy. |
| Planned service closure | Where practicable, provide 30 days' advance notice for export, then remove active cloud account data within 30 days after closure. Explain any urgent security/legal exception. |

If a specific law or unresolved legal claim requires retention beyond a proposed period, document the reason, minimum necessary data, and applicable period; restrict access and explain the exception when applicable. Do not silently retain whole accounts or financial backups as evidence. This draft does not create reminders, scheduled jobs, purges, or mailbox access.

### 2. Add the Privacy Policy and Terms of Use

Future touchpoints: `src/App.tsx`, `src/features/settings/SettingsPanel.tsx`, a small legal-content component, and `docs/supabase-setup.md` for the public OAuth links.

- [ ] Privacy: identify the operator; explain collected identity, session, bill/payment and technical data, purpose and lawful basis, providers and overseas processing, retention, safeguards, rights, and contact procedure.
- [ ] Explain guest versus cloud storage, browser session storage, privileged operator/provider access, and the limits of export and deletion. Avoid promising that nobody except the user can technically access data.
- [ ] Terms: explain that CapyCash records user-entered information, does not pay bills or provide financial advice, and depends on accurate entries, connectivity, and third-party availability. Cover backups, acceptable use, service changes/closure, and contact. Preserve rights that law does not allow the operator to waive.
- [ ] Make both pages readable without signing in, reachable near Google sign-in and in Settings, with effective dates. Use the public links in Google OAuth configuration.
- [ ] Treat acknowledging a notice and accepting Terms separately from any consent needed for a particular processing purpose. Do not add blanket consent for unrelated uses.

### 3. Add self-service Delete account and a manual fallback

Future touchpoints: `src/features/settings/SettingsPanel.tsx`, `src/workspace/workspace.tsx`, `src/workspace/supabase.ts`, their account/session tests, `src/App.test.tsx`, a proposed `supabase/functions/delete-account/index.ts`, database tests in `supabase/tests/`, legal pages, and an operator runbook alongside `docs/supabase-setup.md`. Add a migration only if the existing ownership/session checks need changes; keep it compatible with existing clients.

- [ ] Add Settings → Delete account for signed-in users, without a user deletion fee. Show the account email, irreversible scope, Export backup option, and exclusions before confirmation. Do not require users to download a backup to exercise deletion.
- [ ] Require fresh Google authentication and the final explicit action “Permanently delete my account and cloud records.” Returning from sign-in must reopen confirmation rather than delete automatically. Cancel or an account change must abort the pending deletion.
- [ ] The Edge Function must verify the authenticated user and recent authentication on the server. Token refresh alone is not proof of fresh authentication. Derive the deletion target from the verified identity, reject a mismatched confirmation identity, and never trust an arbitrary user ID/email from the browser.
- [ ] Keep the admin credential server-side. Check pending/uncertain saves, prevent concurrent mutation from restoring erased records, hard-delete the verified Supabase Auth user, and verify removal of bills, payments, account state, and payload-bearing mutation receipts. Use supported session/refresh-token revocation and deletion behavior.
- [ ] Account for already-issued access tokens: revoking refresh tokens or deleting the user does not instantly invalidate every access token. Test read/write behavior with an existing token; resolve any continued access or recreation before release.
- [ ] Show completion and clear the current account session/view only after verified deletion; keep guest records untouched. Handle double clicks, retries, expired authentication, quota errors, and network loss without a false success message. Never treat an authentication error alone as proof of deletion.
- [ ] Provide developedbyjose@gmail.com as a manual fallback for users who cannot sign in, cannot use the feature, or have an uncertain result. Verify ownership using confirmation sent to the registered email, confirm account-and-cloud-data deletion, and use the same scope and verification checks through authorized administration. Do not trust the sender address alone or request passwords or identity documents by default.
- [ ] Explain that local guest copies, downloaded JSON backups, and imported calendar events remain under the user's control. Provide browser site-data removal instructions, warning that they affect all local CapyCash records on that browser/site. Do not erase them as a side effect of cloud deletion.
- [ ] Explain that deleting CapyCash does not delete the Google account, and signing in again can create a fresh, empty CapyCash account.
- [ ] Apply the schedule above to provider-held copies and necessary privacy-request records. “All cloud records” refers to the active application account and owned records, not an unsupported promise to instantly purge every provider-held copy. Other applicable privacy rights remain available through the contact route.

## Review focus and release checks

- [ ] A forged request cannot delete another user's account; verify with two synthetic accounts, unauthenticated/expired sessions, stale authentication, and an account switch during Google reauthentication.
- [ ] Cancellation and returning from Google without final confirmation erase nothing. Confirmed deletion removes Auth identity and all four owned table types without affecting the other account or guest records.
- [ ] Existing tokens, open tabs, concurrent writes, failed operations, and repeated requests cannot expose erased data or produce a false success confirmation.
- [ ] Export, sign-out, local guest copies, files, and calendar events behave exactly as the notice says; verify on the final site address.
- [ ] The manual fallback verifies ownership and completion without requiring a working app login. Verify that the weekly mailbox check, 7-day acknowledgement, 30-day completion target, 6-month retention review, 90-day request-record removal, and planned-closure timings can be followed. Public policy links work on mobile and without login, Google OAuth links point to them, provider retention facts are confirmed, and `npm test` plus `npm run build` pass after implementation.

Deployment remains on hold until the agreed behavior is implemented and verified. These tasks support privacy obligations; completing them alone is not a legal compliance certification.

## Sources

- [NPC: information a privacy notice must provide](https://privacy.gov.ph/the-right-to-be-informed/)
- [NPC: data subject rights](https://privacy.gov.ph/data-subject-rights/)
- [Data Privacy Act of 2012, including retention principles](https://privacy.gov.ph/data-privacy-act/)
- [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy)
- [Supabase user deletion and token limitations](https://supabase.com/docs/guides/auth/managing-user-data)
- [Supabase sign-out scopes](https://supabase.com/docs/reference/javascript/auth-signout)
- [Supabase server-side user deletion](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser)
- [Supabase Free-plan function allowance](https://supabase.com/pricing)
- [Supabase API/database log retention](https://supabase.com/docs/guides/observability/logs)
