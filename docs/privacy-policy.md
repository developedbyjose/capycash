# CapyCash Privacy Policy

Project: **CapyCash**

Privacy contact: **developedbyjose@gmail.com**

Effective date: **On the first public launch of CapyCash**

## Who handles your information

CapyCash is maintained as a personal project. This notice explains how the project handles your personal information. Contact developedbyjose@gmail.com for privacy questions or requests.

This notice explains how CapyCash handles information when you visit the app, use it on your device, or sign in with Google to save records online.

## Information we handle

- **Bill and payment records:** bill names, categories, amounts, due dates, notes, payment amounts and dates, and record identifiers that you enter or import.
- **Account information:** when you sign in, Google provides identity information to Supabase, our authentication provider. This can include your Google account identifier, email address, name, profile picture URL, and related identity metadata. The app displays your email to identify the signed-in account. CapyCash does not receive your Google password.
- **Session and operational information:** authentication session information, account identifiers, and technical records used to load your workspace, prevent conflicting updates, and safely retry saves. Some save-retry records contain copies of submitted bill or payment information.
- **Abuse-prevention counters:** up to four counters per account record request categories, window start times, and counts to limit excessive cloud and deletion requests. These counters contain no bill/payment contents or IP addresses and are removed with the cloud account.
- **Technical information:** hosting and authentication providers may process IP addresses, browser/device information, request times, and error or security logs when serving and protecting the app.
- **Messages you send us:** your contact details and the information needed to answer a support or privacy request. Please avoid sending financial backups or other unnecessary sensitive information.

Google sign-in requests basic identity permissions (`openid`, `email`, and `profile`). It does not request access to your Gmail messages, Drive files, or Google Calendar. Calendar export is a separate download that you choose to import into a calendar app.

Please do not enter bank passwords, payment-card security codes, government identification numbers, or another person's information unless you have a lawful reason to provide it.

## How and why we use information

We use information to authenticate you, display and store your records, calculate balances, support export/import, resolve save conflicts, protect the service, and answer requests. We do not transfer money, connect to your bank, make lending decisions, or perform advertising profiling.

We use your information only for the purposes described in the Privacy Policy. We will ask for separate consent where required before using it for a new purpose.

For information needed to provide the service you request, we rely on performance of that service agreement. Security and abuse-prevention processing may rely on legitimate interests where permitted, subject to assessing its necessity and effects on your rights. Processing required by law relies on the applicable legal obligation. If a particular use requires consent, we will ask separately and explain how to withdraw it. Reading this notice or signing in does not authorize unrelated uses.

We do not sell your personal information or use your Google identity or financial records for targeted advertising.

## Device records and account records

**Without signing in:** bills and payments are stored in this browser's IndexedDB for this site address. The app does not upload these guest records merely because you sign in. Changing browsers, devices, or site addresses creates separate local storage. Clearing site data or using private browsing may remove your records.

**When signed in:** account records are stored in Supabase and require an internet connection. The app keeps a temporary in-memory view of account records; it does not automatically copy them into the guest database. Supabase authentication session information is persisted in browser storage so you can remain signed in.

Adding device records to an account requires confirmation and keeps the original device copy. Signing out returns you to separate device records; it does not delete cloud records. The current sign-out action ends the current session, rather than every session on other devices.

**Exports and restore:** an exported JSON backup contains bills and payments from the selected workspace. It is not a complete export of authentication metadata or provider logs. Restoring a backup replaces the active workspace after confirmation. Downloaded backups and calendar exports are outside our control; keep them private.

## Service providers and access

Google supplies sign-in identity information. Supabase provides authentication, database services, and the function that processes account deletion. Cloudflare Pages hosts the app and serves its static files. No ChatGPT sign-in is required to open this deployment. These providers process information needed to deliver, secure, and support their services under their applicable terms and privacy notices. See the [Google Privacy Policy](https://policies.google.com/privacy), [Supabase Privacy Policy](https://supabase.com/privacy), and [Cloudflare Privacy Policy](https://www.cloudflare.com/privacypolicy/).

The configured Supabase project is in Singapore. Hosting, authentication support, and provider operations may involve processing in other countries.

Account access rules are designed to keep one user's cloud records separate from another user's records. Authorized operator and provider personnel may still have administrative access when needed to operate, support, or protect the service. We may also disclose information where legally required. We do not promise that only you can technically access server-stored data.

## Retention and security

We retain identifiable information only as long as necessary for the purposes described here or an applicable legal obligation. Signing out alone does not start deletion. Our retention schedule is:

| Information | Retention |
| --- | --- |
| Account information, bills/payments, and necessary save-retry records | While needed to provide the service. We will manually review whether retention remains necessary every 6 months and remove information no longer needed. This is not a fixed 6-month expiry or an automatic inactivity purge. |
| Support/privacy emails and minimal deletion-confirmation records | Removed within 90 days after the request is closed, including mailbox Trash. Confirmation records will not contain financial backups or unnecessary bill/payment details. |
| Guest records | Remain in the browser until removed by you or the browser. We cannot remotely erase these copies or set a guaranteed lifetime for them. |
| Downloaded backups and calendar events | Remain under your control outside the service until you remove them. |
| Provider logs/backups | Provider-managed security logs and backups may outlast deletion from the active database, under each provider's backup, security, and legal retention policies. Their lifetimes depend on the service and configuration. Contact us for applicable details; immediate erasure of every provider-held copy is not guaranteed. |

For a planned service closure, we will give reasonable advance notice and an opportunity to export where practicable, and remove active cloud account data when it is no longer needed. Urgent security or legal circumstances may require a different timetable, which we will explain where possible.

If a specific legal obligation or unresolved legal claim justifies retaining information beyond this schedule, we will limit retention to the necessary information and period, restrict access, and explain relevant exceptions when applicable.

Deletion from the active account database does not mean every provider log or backup is immediately erased. Any retained copy must have a justified purpose, restricted access, and an applicable retention period. We will explain relevant exceptions when responding to your request.

CapyCash uses authentication, account ownership checks, and restricted database access to protect cloud records. These measures do not guarantee absolute security. Someone with access to your browser or device may be able to view local records or an active session. Export a backup before clearing storage or changing devices.

## Your choices and rights

Subject to applicable law and its conditions, you may request information about processing, access to your data, correction, portability, objection, or erasure/blocking. Where processing relies on consent, you may withdraw that consent without changing the lawfulness of earlier processing. You may complain to the Philippine National Privacy Commission and seek remedies available under applicable law.

You can edit supported bill/payment fields and export bills/payments in the app. For other requests or help using your rights, contact developedbyjose@gmail.com. Manual requests require ownership verification using the account's registered email and only information reasonably necessary to handle the request. Never send your Google password.

**Self-service Delete account:** in Settings, choose Delete account. The app will identify the signed-in account, explain that deletion is permanent, and offer Export backup. After fresh Google authentication, you must explicitly choose “Permanently delete my account and cloud records.” Signing in again or opening the confirmation screen alone will not delete anything. This action is available without a deletion fee and removes your CapyCash account and all associated records in the active cloud application database, including bills, payments, and operational save-retry records. It does not offer a separate option to clear records while keeping the account.

Deletion is processed after identity verification and final confirmation. The app will report completion only after the result is verified. If the service is unavailable or the outcome cannot be confirmed, it will explain the issue and provide a retry or contact route; an error message is not proof that deletion did or did not occur.

**Manual email fallback:** if you cannot sign in, cannot use Delete account, or need help confirming its outcome, contact developedbyjose@gmail.com. We will verify ownership, confirm deletion of your account and associated cloud records, and notify you after verification. Sending an email does not immediately delete the account. You do not have to download a backup to request deletion.

We check the contact mailbox at least weekly and acknowledge manual fallback requests within 7 calendar days of receipt. Our target is to complete verified deletion within 30 calendar days after ownership verification and confirmation of the deletion scope. These are operating targets, not statutory deadlines, and do not extend any shorter deadline required by applicable law. We will explain a delay and provide the next expected update before the target is missed; any lawful refusal will include an explanation.

The 30-day manual target does not impose a waiting period on self-service deletion, which is attempted after authentication and final confirmation. Completion remains subject to verification rather than a guarantee of instant erasure during a service failure.

Cloud deletion does not erase separate guest records in your browser, downloaded backups, or events already imported into your calendar. Provider logs/backups and any justified privacy-request records follow the retention rules described above; we do not promise immediate removal of every provider-held copy. You can remove local records through your browser's site-data controls; this also affects other CapyCash local records and sessions stored for that site on the same browser. Export anything you need first.

Deleting your CapyCash account does not delete your Google account. Signing in again after completed account deletion may create a new, empty CapyCash account. Revoking Google access alone does not delete records already stored in CapyCash.

## Changes and contact

We will update this notice when our practices change and show the new effective date. We will notify users of material changes and obtain fresh consent where required before using information for a new purpose.

Privacy questions and requests: **developedbyjose@gmail.com**, addressed to **CapyCash**.
