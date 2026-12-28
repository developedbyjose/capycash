# Private release verification — 2026-12-28

Historical private test results. The same saved build was subsequently made
public at the user's request; see [public deployment](public-deployment.md).

Private URL: https://talabuddy-personal-bills.choiceisle256.chatgpt.site

## Published source and scope

- Latest Sites source commit: `0a413285517069495e046909a8403e0f75e1d64a`,
  on the Site's existing `main` branch.
- Latest deployment: `appgdep_6b321f6f00c88191bf5f11d2110e536a`, succeeded,
  with environment revision 1 and owner-only access preserved.
- Isolated source checkout: `/Users/jglumbao/project/capycash-sites-deploy/.sites-checkout`.
  The GitHub branch, its staging, and unrelated working changes were not published.
- Exact staged/outgoing scans passed: 36 blobs in the frontend update and two
  in the callback fix, with no findings or exceptions. Scope/privacy review covered
  the public support address, fictional fixtures, and static assets. The helper
  verified each pushed Site branch SHA. No secret or private financial export was added.

## Passed

- Real Google sign-in on the deployed origin using the user-designated test account.
- Canceled sign-in returns safely, cleans callback parameters, and leaves guest
  records unchanged. Session restoration, cloud refresh, and sign-out work.
- A synthetic cloud bill/payment survives reload. Signing out returns to the
  separate guest workspace, without copying cloud records into guest storage.
- Chrome desktop PWA installation and launch on macOS, with a running service worker.
- Installed-PWA Google login returns to the app and loads the correct cloud account.
- Simulated offline PWA reload and a synthetic guest payment succeed; the updated
  balance survives another offline reload. Online recovery removes the offline state.
- Delete dialog identifies the correct account, explains permanent scope, offers
  optional export, and cancels without deletion. Fresh Google reauthentication
  reaches a separate final deletion confirmation; reauthentication alone does not delete.
- After the user confirmed the final irreversible action, the deployed Edge
  function returned HTTP 200 and the UI confirmed deletion. Administrative
  `capycash_deletion_complete` returned true; the test Auth user, bill, payment,
  sessions, and owned operational rows were gone. The existing other Auth user
  remained. Guest records still showed the offline test bill and its two payments.
- OAuth callback route mismatch found during testing was fixed: preserve history
  state and notify the mounted router after cleaning callback parameters. Tests
  now assert the rendered HashRouter route for success, wrong-account, and canceled
  callbacks. Latest deployed build reaches Settings and the deletion confirmation.
- All 113 repository tests and production build pass after the fix. The isolated
  frontend checkout passed its 101 tests; the remaining 12 are Edge handler tests
  outside the frontend deployment scope.

## Release blocker found

During upgrade from the first private build to the callback fix, the installed
PWA served cached HTML pointing to `assets/index-BOeCmAT0.js`. That file returned
404 after the new deployment, leaving an empty page. The expected current bundle
is `assets/index-mI5DQP3V.js`. Current root, `/index.html`, revision-query HTML,
and `sw.js` responses were checked separately and refer to the current build.
DevTools confirms the stale navigation document comes from the service worker.

Temporarily bypassing the service worker loads the current app and permits
independent account-flow testing. This is a diagnostic workaround, not a passing
upgrade test or a public-release fix. Resolve stale shell/cache activation and
retest consecutive deployments before public release. Do not clear IndexedDB,
authentication storage, or user records to work around an app-shell issue.

The private-origin manifest also returned HTTP 401 when fetched directly during
OAuth callbacks/worker bypass. Review credentialed manifest loading for private
hosting. Initial installation succeeded while the worker served its cached
manifest; that alone does not verify a clean uncached private install.
Offline simulation, worker bypass, and disabled HTTP cache were restored after
testing. The installed PWA remains available; stale-cache recovery is unresolved.

## Pending

- Test actual HTTP quota rejection/recovery, stale-token access, another active
  tab, and two-account/cross-device use. Database-only coverage is not real transport evidence.
- Mobile installed PWA behavior (Android/iOS) and full provider outage/session
  expiry recovery remain unverified.
- Confirm provider-held retention, exercise manual deletion support, and review
  the existing password-protection warning.
- Legal pages remain behind the Site's private audience. Before public launch,
  make them accessible without Site sign-in, resolve Google domain verification
  if requested, and separately switch Google publishing status and Site access.
  Neither audience was changed by this deployment.

