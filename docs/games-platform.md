# Paulik & Reisch Games

## Branch preview and public routes

- The collection is at `/games`. Legacy catalog entry points `/game-labs` and `/gamelabs` redirect there on the main website. They do not redirect gameplay routes or move saved progress to another origin.
- `/worthaft`, `/wikiland`, `/sudoku`, and the existing Bits route `/game-labs/bits` remain playable on the main website. Old-style Sudoku links under either spelling of Game Labs redirect to `/sudoku`.
- The Games host's `/` rewrites internally to the same catalog. Short `/bits` goes to the existing game path because the Bits cookie is path-scoped. The host route table deliberately excludes site admin/login, unrelated web services, and arbitrary write methods. Worthaft's definition request is the only web API allowed there today, using exact same-origin POST.
- On the staged Games host, mirrored public pages send `X-Robots-Tag: noindex, follow`; the main site's canonical URLs and XML sitemap remain the source of truth. No live DNS or Firebase configuration was changed by this branch.

## Daily Sudoku

A Berlin calendar date selects one shared Sudoku from a fixed rotation. Classic easy, medium and hard, Sudoku X, Hyper and Anti-Knight retain their own rule sets and each scheduled board has a single valid solution. The legacy four-mode board identities and keys remain stable for existing saves; Hyper and Anti-Knight use versioned keys. The difficulty model measures the techniques needed by the supported singles solver; it does not claim a human solve-time prediction. Keep an existing puzzle identity stable after publication so a saved board continues to match its givens.

The client stores the current board, pencil marks and playing time on the device. Notes, undo, keyboard controls, mistake checking and a solved state are part of the local game. Solved time stops. Selection is per puzzle mode, and a new Berlin day presents a new challenge. No leaderboard, account, or cloud transfer is enabled.

### Roadmap

1. **Daily collection:** shared account-ready slot for the four games, quick play and clear per-game rules.
2. **More Sudoku modes:** use the constraint engine and independently certify unique puzzles for each variant. Proposed order: thermometer (increasing digits along lines), Killer cages (sums and no repeats), then renban or other line types. Each needs its own tutorial, visual and screen-reader labels, difficulty review and browser QA. No phantom menu entries for unimplemented modes.
3. **History and learning:** separate optional practice and archive so they do not change streaks or the daily challenge state; explain hints instead of relying on only revealing digits.
4. **Account sync:** one optional Games account across the collection, released only after the staging and privacy gates below.

## Games host rollout checklist

1. Review and merge separately when authorized. Add the custom domain to the chosen existing Firebase App Hosting backend and apply **only the records the Firebase wizard shows** for `games.paulikreisch.de`. Wait for verified HTTPS; do not infer DNS targets from the main site. [Firebase App Hosting custom domain](https://firebase.google.com/docs/app-hosting/custom-domain?hl=en)
2. Verify root, navigation, all four games, the Wikiland data request, local saving, mobile keyboard flows, canonicals, asset loading and same-origin word-definition requests. Spot-check that mail, existing hosts and the admin/marketing surfaces are unchanged. Keep mirrored pages noindex until the final canonical plan is approved.
3. Keep the old origin playable until user-directed migration is proved. Browser localStorage, Firebase web auth state and legacy game cookies do not automatically move to a sibling host. Worthaft players can already export and import a JSON save. Introduce similar explicit migrations for Bits and Wikiland before redirecting any existing player or changing their cookie path. [Firebase Auth persistence](https://firebase.google.com/docs/auth/web/auth-state-persistence)
4. If the subdomain rollout has to be paused, keep the same-origin `/games` catalog and main game URLs operational; do not delete browser-stored data or blindly roll the whole main site back.

## One account, all games

Use one canonical Games origin and `/konto` for player access, not `/login` (which the main site reserves for administration). Start with one login method, for example Google in a dedicated Games Firebase project. Add the Games origin as an authorized Auth domain, test desktop/mobile login with tracking protection, and do not assume a blanket parent-domain cookie solves cross-origin identity. Current anonymous feedback auth and existing admin services stay independent. The repository's existing Firestore rules have an additive admin wildcard; do not put consumer saves behind that rule set and assume they are isolated. Prefer a dedicated Games Auth/database project. [Google authentication](https://firebase.google.com/docs/auth/web/google-signin) · [Redirect best practices](https://firebase.google.com/docs/auth/web/redirect-best-practices) · [Rule matching](https://firebase.google.com/docs/firestore/security/rules-structure)

### Save model and conflict rules

- A guest game continues to work without signing in. On first login, explicitly preview which local games will be migrated. Never upload local guest history on a different account automatically.
- Use small, versioned per-round saves keyed by UID, game, stable round identifier and variant. Worthaft uses a Berlin date, Sudoku uses date/mode/version, Wikiland needs its existing deterministic article/day identity, and Bits needs a stable puzzle ID. Do not copy entire browser storage, arbitrary file bytes, provider credentials, cookies or analytics to a player profile.
- Merge completed daily results once per puzzle key. A compatible continuation can advance received progress. A divergent board remains available on both sides until the player chooses; never silently replace the destination board, sum two devices' timers, fabricate historical dates or double-count wins. Older Worthaft totals/JSON remain available as an explicit migration option.
- Persist completed rounds and meaningful debounced changes, not timer ticks. Use a compare-and-set revision and a validated transaction. Test pending offline operations and account switches; stop listeners on sign-out, separate caches by UID, and prevent stale writes after deletion. [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions)
- Two independent signed-in test contexts and an unauthenticated/other-UID context must prove isolation, conflict handling and offline recovery before rollout. Test server-side limits and rules, old backup schema migration, data export and deleting all subcollections plus the account. Update privacy disclosures before remote syncing. [Rules and authentication](https://firebase.google.com/docs/rules/rules-and-auth) · [Firestore deletion behavior](https://firebase.google.com/docs/firestore/manage-data/delete-data)

**Engineering estimate after staging access and provider choice:** 1–2 workdays for tested account and Worthaft/Sudoku sync; 3–5 total for all four games including migration, conflicts, export/delete and browser verification. DNS, certificate provisioning, access and external review are separate. No account or cloud save code is enabled in the Sudoku/portal release.

## Playing surfaces

Sudoku, Bits and Wikiland use the compact game bar with the publisher mark,
game identity, catalog link and a keyboard-accessible settings dialog. Round
options and help live there. On viewports below 640px, the settings dialog
floats above the bottom edge with safe-area spacing and scrolls inside its own
bounds; on wider screens it stays centered. The boards, primary actions, and
result sharing remain directly accessible. Wikiland retains its attribution link beside the
game. All four games reuse the original site footer. On the staged games host,
publisher links and the newsletter form destination stay on the main website;
its read-only games boundary does not accept newsletter submissions.

The publisher site's shared desktop header, mobile menu and footer link to
`https://games.paulikreisch.de/` through a single Games CTA using the PR mark.
Links that specifically introduce or explain Worthaft still go to the game.

## Mobile player navigation

On the Games origin, mobile visitors get a bottom dock for Home, Account and
Stats. The dashboard reads supported Worthaft and Sudoku records only from
that browser and origin. It cannot see apex saves. Bits and Wikiland currently display their round metrics in each game rather than an aggregate on this dashboard. The account page is an informational guest screen
until the separate authentication and cloud sync release. The exact `/konto`
and `/stats` paths are read-only and unavailable on the publisher origin.

## Shared daily games

Each title presents a single challenge per Berlin date. The playable puzzle is
shared across visitors; completion and guest progress still belong to the
browser and origin. The catalog displays all four as daily games and uses the
standard publisher footer, with newsletter submissions remaining on the publisher
origin. Do not remove historical guest data or create artificial results during
migration.
