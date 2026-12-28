# Backend deployment — 2026-12-28

Supabase project: `uhlgypisfnvqehunyekc` (CapyCash, Singapore).
Frontend version 5 is now deployed owner-only. See
[private release verification](private-release-verification.md) for live test
evidence and the PWA upgrade blocker. The checklist below records preparation;
the private verification report supersedes its earlier pending-test status.

## Deployed

- `20261228075531_account_deletion.sql`
- `20261228075537_account_rate_limits.sql`
- `delete-account` Edge Function, version 1, status `ACTIVE`.
- Server-only `APP_ORIGIN=https://talabuddy-personal-bills.choiceisle256.chatgpt.site`.
- Supabase Site URL and production redirect allowlist entry:
  `https://talabuddy-personal-bills.choiceisle256.chatgpt.site/`.
  The exact `http://localhost:5173/` development redirect remains allowed.

Supabase MCP assigned the migration timestamps above. Local filenames now match
hosted history; SQL contents are unchanged. Do not reapply the migrations under
their former local timestamps (`20261228020159` and `20261228022016`).
Gateway JWT verification is disabled as specified in `supabase/config.toml`;
the handler verifies Auth users and SQL verifies live sessions and reauthentication.

## Verification

- Hosted migration history confirms all four migrations, in order.
- Live function checks: approved-origin OPTIONS returns 204 with the exact CORS
  origin; unauthenticated POST returns 401 `AUTH_REQUIRED`; wrong-origin POST
  returns 403 `ORIGIN_NOT_ALLOWED`. These confirm required runtime configuration
  is present without exposing keys.
- A rolled-back hosted transaction with two synthetic accounts checks read quota,
  HTTP status/header settings, window reset, owner isolation, bill write, rejection
  of the original deletion session, fresh OAuth-session preparation, access freeze,
  denied direct/private access, deletion cascades, and completion verification.
  SQL claims/sessions are synthetic; this does not verify Google or GoTrue transport.
- Before and after verification: 1 existing Auth user, 0 bills, 0 payments.
  After rollback: 0 deletion challenges and 0 rate-limit rows. No real account
  was deleted or frozen.
- Security advisor: four informational RLS-without-policy notices on intentionally
  inaccessible private tables; one warning for disabled leaked-password protection.
  Email/password authentication is enabled even though the UI uses Google.
- Local checks immediately before deployment: 113 tests passed, production build
  passed, runtime dependency audit reported zero vulnerabilities.

## Before frontend publication

1. Supabase Google provider is enabled and production redirects are configured.
   Google Web client callback matches
   `https://uhlgypisfnvqehunyekc.supabase.co/auth/v1/callback`.
2. Google branding is saved: CapyCash, approved support/developer email, homepage,
   `/privacy.html`, and `/terms.html` on the configured production origin. Google
   required `choiceisle256.chatgpt.site` in Authorized domains; it is saved alongside
   the Supabase domain. This does not prove domain ownership or Google verification.
   Audience remains External/Testing with two configured test users. Publish app
   is now enabled, but was not clicked. Make the legal URLs publicly accessible
   before switching Google to production; resolve any domain-verification requirements.
3. Local Vite production values point to the intended project, use an accepted
   `sb_publishable_` key (Auth settings HTTP 200), and contain only the two expected
   public `VITE_*` variables. A fresh production build passed; its JS contains
   the expected URL and key. Both public values are saved and verified in Sites
   production environment revision 1. Publish the verified prebuilt assets or
   provide both values to any separate build environment; Vite embeds them at
   build time, so runtime configuration alone does not rewrite a static bundle.
   The current Sites deployment is private (`custom`, owner only); public access
   would require a separate sharing decision. Keep the same origin as `APP_ORIGIN`,
   or update the function configuration and OAuth redirects together.
4. Privacy and terms pages are prepared at `public/privacy.html` and
   `public/terms.html`, with matching editable publication copies in
   `docs/privacy-policy.md` and `docs/terms-of-use.md`. Historical `.draft.md` files
   remain review history. Pages identify the project as CapyCash and use the approved email,
   effective on first public launch. The operator explicitly adopted weekly mailbox
   checks, 7-day acknowledgement, 30-day verified-deletion target, 90-day request
   record removal, and 6-month retention review. Settings links both standalone
   pages; neither page loads the account app or requires app sign-in. Sites-level
   owner-only access still gates the hosted origin. Pages are not deployed yet.
   Confirm provider-held log/backup retention and test the manual deletion fallback;
   the policy deliberately does not invent fixed provider erasure deadlines.
5. Review the leaked-password warning: disable unused password sign-in or configure
   appropriate password protection if password sign-in is intended.
6. Verify real Google login/cancel/refresh/logout and deletion with two disposable
   accounts: wrong account, expired challenge, old-token denial, another open tab,
   failed requests, other-account isolation, and preservation of guest records.
   Verify actual hosted HTTP 429/Retry-After behavior and recovery after expiry.

Frontend-origin/PWA checks need a controlled frontend deployment before public
release: cross-device use, installed-PWA OAuth callback, offline recovery, and
upgrade from the old cached build. No frontend deployment was authorized in this step.

Latest preparation checks: all 113 tests and production build passed. Static-page
checks verified headings, project details, navigation, and absence of unresolved
placeholders. Local browser review confirmed privacy content, styling, and terms
navigation. No Google verification submission, public audience change, or frontend
deployment was performed. Optional Google logo was omitted.


The operator later requested that their personal name be removed from the privacy
and terms pages. Publication copies and static pages now identify CapyCash as a
personal project; the support email remains visible. No public anonymity or legal
identity-disclosure compliance is established by this wording change.
