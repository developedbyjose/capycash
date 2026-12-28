# Public deployment — 2026-12-28

URL: https://talabuddy-personal-bills.choiceisle256.chatgpt.site

The user explicitly authorized public release with the known PWA issue deferred.

- Site audience: public, access policy revision 2.
- Saved version: 5, source commit `0a413285517069495e046909a8403e0f75e1d64a`.
- Public deployment: `appgdep_6b32216eece08191a1db814e40b24204`, succeeded,
  environment revision 1. The existing saved build was deployed unchanged.
- Google OAuth audience: External, publishing status verified as In production.
- Unauthenticated HTTP checks passed for homepage, privacy, terms, and manifest.
  Legal `.html` URLs redirect to `/privacy` and `/terms` and return the expected
  policy content without the operator's personal name.
- No backend schema, permissions, account records, or GitHub branches were changed
  by this public rollout.

The PWA cached-shell upgrade failure remains unresolved. The private-origin
manifest 401 is no longer reproduced by an unauthenticated public HTTP request;
this is not a new clean-install or upgrade verification. See
[private release verification](private-release-verification.md) for test evidence
and unverified mobile, cross-device, and security flows. These fixes/checks were
not performed during the public rollout.
