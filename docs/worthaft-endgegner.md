# Worthaft Endgegner

Direct-link-only experiment on the Games host. The path is not a sitemap or
navigation entry and sends noindex/nofollow headers and page metadata. It adds
no admin, database, account-sync or regular Worthaft state changes.

The independent five-letter answer list is a curated subset of the shipped
Worthaft dictionary, not a live copy of the Firebase editorial list. It cycles
deterministically by Berlin date; don't reorder entries during a playtest.
Guesses use the shipped dictionary minus the existing anti-word list. Six
minutes run from explicit start without pausing, and 12 valid distinct guesses
are allowed. A browser-local record restores the same round and its original
deadline; this is a casual experiment, not a server-enforced competition.

WebGL is decorative; a static ember glow remains if unavailable or if reduced
motion is requested. Keyboard feedback uses gray, red and white; tile marks
and accessible labels also distinguish the three states. The board shows six
rows at a time and scrolls to the newly active row when necessary. Only newly
submitted exact matches flare, and the flare respects reduced motion. The header
uses the original Worthaft vector geometry recolored for this route.

The result opens automatically as a modal after the round ends or an ended
round is restored. It is centered on desktop and bottom-aligned on mobile.
Closing it leaves the board visible and keeps the result available to reopen.

Targeted check: `npx tsx --test tests/unit/worthaft-endgegner.test.ts`.
