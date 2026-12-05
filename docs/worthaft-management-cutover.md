# Worthaft administration move to the manager host

This route change does not copy, move, list or delete data. The existing editor,
word/anti-word lists, moderation (feedback and suggestions), consistency checks,
audit writes and game-cache refresh remain against the same data. The public
Worthaft game remains at `games.paulikreisch.de/worthaft`.

| Release value | New address | Legacy Worthaft |
| --- | --- | --- |
| Unset, invalid, or Marketing Studio disabled | Hidden | Unchanged |
| `WORTHAFT_MANAGEMENT_RELEASE=studio-v1-staged` | `https://m.paulikreisch.de/worthaft` | Unchanged |
| `WORTHAFT_MANAGEMENT_RELEASE=studio-v1-live` | Same | Exact bookmarks permanently redirect |

Both opt-in values require `MARKETING_STUDIO_RELEASE=structured-v1-accepted`.
The manager uses the existing verified Studio account/session; login is on its
homepage. The editor rechecks that cookie's host audience, expiration, verified
email, revocation and allowlist, and audits under the verified Firebase UID. It
does not trust an old admin, LP, Ads or static session. Writes and direct server
actions enforce the exact same-origin header. Responses are private, no-store,
noindex and frame-denied. Only the exact manager editor and its static Next chunks
are carved out of the studio route. There is no host or route-wide auth expansion.

## Route inventory and review boundary

Public `/admin` and `/admin/worthaft`, and the old admin host's `/`, `/admin`,
`/worthaft` and `/admin/worthaft` aliases are eligible for the scoped cutover.
GET and HEAD return 301, preserving search parameters; other methods are denied.
No other path is retired or redirected by this change. In particular, keep the old
admin sign-in while any old pages still use it.

| Old admin routes | Confirmed alternative or remaining question |
| --- | --- |
| `/analytics` and `/upload`, `/upload/acceptance` | Dedicated analytics/static hosts already implement the functions. The Studio's files and short-links sections reuse the same audited file and short-link records, not the entire analytics dashboard. No routing change here. |
| `/lp`, `/seo` | Studio has a landing-page editor and draft SEO checks. This is not a migration of older Firestore landing-page/legal metadata and is not a one-to-one deep-link replacement. |
| `/marketing`, `/marketing/editor`, `/marketing/leads`, `/marketing/nl` | Old route files already call `notFound()`. Studio contains its own newsletters/LPs/ads; check any workflow that depends on a separate recipient or lead manager before a host-wide cutover. |
| `/database`, `/genkit`, `/logs`, `/chistes`, `/excerpts`, `/storage` | Old route files already call `notFound()`. No replacement claimed. |
| `/authors`, `/authors/editor/*`, `/feedback`, `/nle/*`, `/exzerpt/*` | Old author, historical newsletter feedback, legacy newsletter/excerpt records or links are not migrated here. Verify actual use before retiring paths. Public author and book pages are outside this change. |

Admin data cleanup is a separate, explicitly approved plan; route retirement
alone never deletes information.

## Staging and promotion

1. Deploy with the new release unset. Compare live Studio, its private login and
   existing LP/Ads, analytics, static, admin and public Games URLs.
2. Stage `studio-v1-staged`. First verify signed-out `m./worthaft` renders only
   the sign-in entry, unauthorized origins cannot reach the action handler and
   the old admin still serves Worthaft. Sign in through the Studio usual flow.
   Verify the existing list snapshot and moderation panes read-only, navigate
   away/back from the Studio and test release-safe mutations against
   disposable development data (not a live daily-word change).
3. Only after owner acceptance, promote the **Worthaft bookmarks** to
   `studio-v1-live`. Verify HTTPS, queries, no chain for the known apex aliases,
   no redirect for a legacy POST, and no effect on other previously supported
   admin pages. A blanket redirect of the old host is not covered yet.
4. Before permanent redirects, rollback by unsetting the Worthaft release.
   After a 301 may be cached, keep the manager route staged and working even
   if rolling back the source redirect. Do not remove the old DNS host during
   this cutover.

Targeted local regression:
`node --import tsx --test tests/unit/worthaft-management-*.test.ts tests/unit/marketing-middleware.test.ts tests/marketing/auth.test.mjs tests/marketing/http.test.mjs`.
