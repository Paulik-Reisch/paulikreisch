# Games account transport

Games accounts are opt-in and use a **separate Firebase project and named app**. The account transport neither accesses nor modifies the default site Firebase app, admin data, or on-demand anonymous feedback auth. There is no Firebase project alias or production change in this branch.

## Local setup

Install a current Firebase CLI supporting the Auth and Firestore emulators, then run:

```sh
firebase emulators:start --only auth,firestore --config firebase.games.json --project demo-paulikreisch-games
```

With a development server bound to localhost, set only:

```dotenv
NEXT_PUBLIC_GAMES_FIREBASE_ENABLED=1
NEXT_PUBLIC_GAMES_FIREBASE_EMULATOR=1
```

Leave all real Firebase settings unset. The client always uses the demo project and localhost Auth port 9098 / Firestore port 8088 in this mode. It intentionally refuses emulator mode from another host or from a production build, and never falls back to a real project on connection errors. The rules can be tested independently:

```sh
GAMES_TEST_FIRESTORE_EMULATOR=1 node --import tsx --test tests/unit/games-firestore-emulator.test.ts
```

The integrated transport test signs in two synthetic Google users supplied by the **local** Auth emulator, verifies two simultaneous saves can't both succeed, checks stale deletion/recreation, and confirms account isolation. With both emulators running, use:

```sh
NODE_ENV=development NEXT_PUBLIC_GAMES_FIREBASE_ENABLED=1 NEXT_PUBLIC_GAMES_FIREBASE_EMULATOR=1 GAMES_TEST_CLOUD_TRANSPORT_EMULATOR=1 node --import tsx --test tests/unit/games-cloud-transport-emulator.test.ts
```

Without the explicit flags, the emulator tests are skipped by the normal unit suite. [Firebase Emulator setup](https://firebase.google.com/docs/emulator-suite/install_and_configure) · [Firestore Rules emulator tests](https://firebase.google.com/docs/firestore/security/test-rules-emulator)

## Separate staging project

After the owner provides or approves a dedicated Games project, confirm the verified Games/staging origin in Firebase Authentication’s authorized domains and use that project's Google popup provider. Configure rules for **that** project before enabling the app. Do not deploy the isolated rules into the main site's project.

Set the public build-time `NEXT_PUBLIC_GAMES_FIREBASE_API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID`, `APP_ID`, and `MESSAGING_SENDER_ID` variables (each with prefix `NEXT_PUBLIC_GAMES_FIREBASE_`), plus `NEXT_PUBLIC_GAMES_FIREBASE_ENABLED=1`. The real auth domain must be the dedicated project's normal *.firebaseapp.com helper for the popup flow. The browser host defaults to games.paulikreisch.de; `NEXT_PUBLIC_GAMES_FIREBASE_ALLOWED_HOST` can set one explicit staging-only host. Do not set emulator mode or use administrator credentials as frontend configuration. [Popup-based Google sign-in](https://firebase.google.com/docs/auth/web/google-signin)

## Save boundaries

Each `players/{uid}/saves/{game}` document has an exact game name, payload, monotonic revision, and server timestamp. The four IDs are known and are read individually; there are no collection queries or cross-user writes. The rules require a verified non-anonymous caller matching the UID, bound payload and revision, existing-game immutability and server timestamps. The payload is a game adapter's opaque JSON snapshot, not an arbitrary upload: adapters must validate before applying it to local progress, and must not encode credentials, raw cookie collections, analytics or user email. No cloud data is shared across origins implicitly.

Updates compare an expected revision from the explicit current preview. Two diverging writes on the same revision cannot both succeed. A cloud save can be erased to an empty payload that retains the revision (tombstone), never hard-deleted by a client. `readCloudSave` returns the tombstone while an untouched slot is `null`; use the tombstone's revision when making a new deliberate upload, rather than resetting to zero. A complete account/retention purge needs a separate trusted cascade and recent login; this transport does not claim that deleting the Auth user cascades to Firestore. [Security Rules request fields](https://firebase.google.com/docs/reference/rules/rules.firestore.Request) · [Transactions](https://firebase.google.com/docs/firestore/manage-data/transactions) · [Deleting documents and subcollections](https://firebase.google.com/docs/firestore/manage-data/delete-data)

## What the preview actually transfers

A guest is never automatically registered and the account page does not upload data on sign-in or focus. After explicit sign-in, four cards show the local and cloud state. Upload or restore requires selecting a direction and confirming a fresh preview. No background synchronization or complete account deletion is implemented in this draft.


This preview stores one size-bounded cloud copy per title, so a failed oversized snapshot remains on the device. Before general release, use per-round records for longer histories, expose clear limits and conflicts, implement a complete account-delete/export flow, and decide exactly how to support active Worthaft rounds with a safe puzzle identity. Then add verified background sync under explicit opt-in, retaining revision checks and allowing a visible disable switch. Do not silently redirect old-origin guest saves during the host cutover.

## Current dated guest saves

The manual preview remains off unless its separate account flag and host configuration are supplied. On the current Games build, its account UI is embedded in the same header and footer as the guest account page.

- Sudoku keeps original v1 daily rounds and recognizes Hyper/Anti-Springer v2 only on their scheduled Berlin dates. Key, puzzle bank version, and givens must agree. Legacy difficulty preferences can be carried without replacing an existing preference.
- Wikiland transfers the canonical dated localStorage format and pins its article revision. The game's existing origin-local cookie migration still handles older browser data; the account preview does not edit or seek out cookies on another origin. Prior preview-format daily snapshots may be safely converted. Legacy free rounds never become dated daily records or get erased.
- Bits transfers deterministic dated rounds. Its wire form stores progress and puzzle identity, but omits the clue/solution grids; these are rebuilt from the published daily seed. Old free-round cookies and their earlier preview payloads are not daily saves and remain untouched.
- Worthaft still transfers historical dated results, compatible totals, and optional settings, but no current word, guesses, row timer, or board.

On upload or restore, disjoint dated records are added. Conflicting records retain the destination copy (including completed or unreadable local copies); neither source is wiped. The updated preview continues to use one bounded cloud snapshot per title, so a failed oversized union leaves the source and destination intact. It does not silently truncate longer histories, run in the background, or implement an account purge. Two-device user acceptance and a separately verified Games project are still required before public launch.

## Owner-only two-device pilot on the same origin

The regular `/konto` stays in guest mode on production. For the limited pilot, set the runtime pilot flag `GAMES_ACCOUNT_PILOT=1` and provide the isolated browser configuration described above, then share only the direct `/konto?test=1` link. This uses the same browser origin as the games, so the owner can test without migrating storage to a preview domain. The query switches the interface; it is **not** a credential or an access control.

Deploy `firestore.games-pilot.rules` to the separate Games project only, **not** the general emulator/manual rules. Create the approved tester's `playtestMembers/{Google email}` document with only `enabled: true` through the console. The verified Google email must match exactly. Other visitors are not granted access to anyone's game records, even to their own, and cannot read or enumerate the invite list or create a membership. Client code verifies membership against the server before reading any saves; direct calls are still checked by the rules. Remove or disable the membership and unset the runtime flag to end the pilot. Do not ship publicly or automatically synchronize as part of this test.
## Candidate public manual transfer release

The current private pilot continues to use its original rules. This public
candidate deliberately retains the tested **manual** transfer for all four
daily games; background synchronization and the separate round transport are
not part of this rollout. Keep login optional and never transfer data simply
because a user signed in.

- The new owner-only rules are `firestore.games-release.rules`. They preserve
  the pilot invitation during migration and otherwise require server-provisioned
  active accounts. The default deny still applies to every unrelated path.
- The named Admin app targets `paulik-reisch-games` only. Do not assign new
  rights on the publisher project or use a permanent key. Deploy with
  `GAMES_ACCOUNT_RELEASE=1` at build/runtime and
  `GAMES_SERVER_PROJECT_ID=paulik-reisch-games` at runtime only after release
  verification. Spark remains unchanged.
- Delete freezes writes before removing saves and the verified Auth user,
  then removes the fence. If removal fails before Auth deletion, repeat
  after recent login. If post-Auth fence cleanup fails, the fence protects
  against old tokens; an operator must verify the user and saves are gone
  before removing that orphaned fence. Do not equate step failure with
  successful deletion.
- The browser provides a JSON export of the four possible cloud copies. The
  download and deletion do not touch the user's device-local saves or Google
  account. The separate experimental per-round feature is not included.
- Loopback integration test: run Firebase Auth and Firestore via
  `firebase.games-release.emulator.json` for `demo-paulikreisch-games`; set
  `GAMES_ACCOUNT_RELEASE=1 GAMES_RELEASE_TEST_MODE=1 GAMES_SERVER_PROJECT_ID=demo-paulikreisch-games NODE_ENV=development` and run
  `node --conditions react-server --import tsx --test tests/unit/games-release-account-emulator.test.ts`
  within the emulator's environment.

### Timer-only daily placeholders

Opening Wikiland or Bits may persist an untouched timer. The manual transfer
ignores these placeholders locally and can replace one with an actual played
round. Older placeholder-only cloud slots can similarly accept progress. A new
move from another tab, unreadable data, or a divergent played round is not
overwritten. If a local storage write fails, any earlier placeholder replaced
by that transfer is restored if it has not changed in the meantime.

An open Sudoku tab re-reads its daily key when storage changes. Before committing
a move or timer tick, it also compares the stored value with the one it last
observed. It adopts a valid newer save instead of writing a stale board over it,
including when an unfinished round was just restored in the account tab.
