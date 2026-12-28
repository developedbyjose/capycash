# Cloudflare authentication cutover — 2026-12-28

Current application URL: https://capycash.developedbyjose.workers.dev/

The existing Cloudflare Worker `capycash` is the production frontend. Its
repository-backed build uses `npm run build` and `npx wrangler deploy`.
The earlier uncompleted Pages upload is not the production application.

## Configuration corrected

- Supabase Site URL: `https://capycash.developedbyjose.workers.dev/`.
- Supabase exact redirect allowlist: the Cloudflare root and
  `http://localhost:5173/` for development. The old ChatGPT Sites URL was removed.
- Deletion function `APP_ORIGIN`:
  `https://capycash.developedbyjose.workers.dev` (no trailing slash).
- Google branding homepage, privacy, and terms URLs now use the Cloudflare host.
  Its authorized branding domain is `developedbyjose.workers.dev`, replacing the
  old Sites domain. Google still requires branding verification before showing
  the custom branding; this is separate from successful login.
- Google's provider callback remains
  `https://uhlgypisfnvqehunyekc.supabase.co/auth/v1/callback`, because Supabase
  handles authentication before returning the browser to Cloudflare.
- The old ChatGPT Site was returned to owner-only access and redeployed privately;
  an unauthenticated request now returns HTTP 401.

## Verification

Real Google login started from the Cloudflare frontend and returned to
`https://capycash.developedbyjose.workers.dev/#/settings`, with the selected account
signed in and callback parameters removed. No application records were changed.

Public homepage, legal pages, manifest, and application JavaScript returned HTTP
200. The HTML and app bundle contain no old Sites origin or Sites dispatch assets.
The bundle uses the intended Supabase project. Deletion-function OPTIONS returns
204 for Cloudflare and 403 for the old Sites origin, with the exact new CORS header.

This frontend has no ChatGPT runtime or hosting dependency. Google and Supabase
remain the identity and account-data providers; no database migration to
Cloudflare was performed. No paid plan or domain was added.

Guest data belongs to its browser origin. To move guest records from the old
address, export there and restore at the new address after reviewing the target
workspace. Cloud account records remain in the same Supabase project.

No destructive deletion test, PWA upgrade retest, or frontend code deployment was
performed during this configuration-only fix. The known PWA issue remains deferred.
