# Bits

Route: `/game-labs/bits`, discoverable from Game Labs. Original implementation of the Takuzu rules described by [0h h1 / Q42](https://0hh1.com/): equal counts of both bits in every row and column, no three adjacent identical bits, no duplicate completed rows or columns. No source code or assets from 0h h1 are used.

## Architecture

- `src/lib/bits-engine.ts`: dependency-free deterministic seeded generator and bounded-solution-count solver. Generates a valid board from legal row patterns, then removes clues only when exactly one solution remains. Supports 4×4, 6×6 and 8×8. Completion checks the rules, rather than comparing against a hidden answer. Hints explain direct rule exclusions or a forced value in the unique solution; incorrect moves receive a correction hint.
- `src/lib/bits-daily.ts`: derives a single 6×6 puzzle from the Europe/Berlin calendar date and the stable `daily-v1` seed namespace. Puzzle choice does not depend on device locale, identity or local progress. Stores a validated board, timer, hint count and up to 20 undo states under its own per-day browser key, separate from the legacy free-play cookie. Completion is final for that day in this browser profile; a stale tab cannot replace it. A new day does not delete old progress.
- `src/lib/bits-storage.ts`: the reusable snapshot codec and unchanged legacy `pr_bits_v1` cookie API. The daily page neither reads nor overwrites the free-play cookie. Invalid daily snapshots cannot select a different board. Blocked storage leaves the game playable in memory and shows a notice.
- `src/app/game-labs/bits/page.tsx`: responsive board, keyboard navigation and entry, hints, rule checks, undo, and a rules popup. Reload resumes the same daily round. A visible tab updates at Berlin midnight; a background tab checks the day as soon as it regains focus. There is no size picker, reset, replay, or archive route. The timer pauses while the tab is hidden or settings are open.
- `src/components/site-providers.tsx`: preserves the site's providers on other routes and omits Firebase authentication, global tracking, theme storage and consent UI on Bits. The game makes no network requests for persistence. Progress is scoped to the current browser profile and origin, not shared between accounts, devices, or separate origins.

Game Labs currently inherits `noindex`; Bits follows that convention. Revisit discovery metadata deliberately if moving the game out of the laboratory.

## Verification

```sh
npm ci
npm run check
npm run build
npx playwright test tests/e2e/bits.spec.ts
```

Focused tests cover unique generation and Berlin midnight, validation, hints, untouched legacy cookies, date-keyed resume, undo, completion lock, blocked storage, mouse/keyboard controls, rules-popup keyboard/focus behavior, route-provider transitions, layout at 320/375/414/768/1440px and an automated WCAG A/AA scan. Browser tests can reuse the production server on port 9002 (`node node_modules/next/dist/bin/next start -p 9002`) so authentication isolation is also checked without the local-preview flag.

Additional one-off generator review checked 100 seeds for each size (300 unique puzzles) and independently enumerated the 72 legal 4×4 solutions to cross-check sampled puzzle uniqueness.

## Existing repository findings

No dependencies were added or upgraded. The 2026-11-01 audit reports 18 existing dependency findings (17 moderate, one high); the production-only audit reports `qs` (moderate) and `re2js` (high). Dependency remediation is separate from this game. Production build also reports the existing React 18/middleware deprecations and dynamic filesystem tracing in `src/lib/rag.ts`; the build completes successfully.

## Visual alignment with Worthaft

Bits uses Worthaft’s original palette (`#0067d9` blue and `#e8be3c` yellow), Inter/Poppins typography, a compact centered board, 10px tile/control rounding, and its sunshine asset. Rules and keyboard instructions live in an accessible dialog. Public provenance, storage boilerplate and in-game cookie deletion controls have been removed from the game screen; this technical document retains implementation provenance.

Follow-up: the lockfile now resolves re2js 2.9.1 and qs 6.17.1 within existing dependency ranges. The production-only npm audit is clean; 16 moderate development-tool findings remain. No direct dependency ranges changed.
