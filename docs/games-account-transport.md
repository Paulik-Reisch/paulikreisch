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

| Game | Preview coverage |
| --- | --- |
| Worthaft | Completed dated history through yesterday, compatible lifetime counts and optional local settings. It does not send the active board, current answer, or guesses. JSON export/import is still available for the latest local board. |
| Sudoku | Dated board, mode, pencil notes and elapsed time. Existing different boards are protected and disjoint days can be brought together. |
| Wikiland | The validated current round on the same origin. A queued restore is checked against the real scoped cookie when the game is opened; a conflicting cookie stays untouched. |
| Bits | The validated current round using its puzzle seed and positions rather than the solution. A queued restore uses the same original-cookie protection. |

This preview stores one size-bounded cloud copy per title, so a failed oversized snapshot remains on the device. Before general release, use per-round records for longer histories, expose clear limits and conflicts, implement a complete account-delete/export flow, and decide exactly how to support active Worthaft rounds with a safe puzzle identity. Then add verified background sync under explicit opt-in, retaining revision checks and allowing a visible disable switch. Do not silently redirect old-origin guest saves during the host cutover.
