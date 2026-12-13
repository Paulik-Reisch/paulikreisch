# Worthaft player statistics

By default the result dialog is a full-width desktop banner and a bottom sheet on small screens. In Settings → Game, each screen size can independently use a popup instead. The desktop popup stays centered; the mobile popup floats above the bottom edge with safe-area spacing on the sides and bottom. The brief result view omits duration; timing details are available in the Speed card. Game sharing still uses its word grid without the solution. The expanded banner has six drill-down cards, switchable line/bar charts, game ranges, a game selector and a readable data table. The image is rendered in the browser as a PNG. It contains aggregate statistics, not guessed words, solutions, IDs or individual play dates. The browser shares the file where supported and downloads it otherwise.

Completed games are stored in browser-local `worthaft-history-v1`, one record per Berlin calendar day: date, outcome, attempts and recorded row durations. No telemetry, identifiers or cross-device sync are added. Existing lifetime counters and best streak are retained, but do not manufacture historical datapoints. When available, the previous saved game adds one historical record. The current streak requires contiguous dated wins; a loss or a missed Berlin day breaks it. Yesterday's streak remains active until today's game is lost or today's Berlin date elapses without a win.

The loss rate counts failed six-attempt games out of completed games, not mistyped or invalid words. Average attempts and the share of wins in at most three attempts are calculated using recorded wins only. The game-time average uses only fully timed games, and the per-row average gives equal weight to all measured rows. Timings use existing foreground play durations; no missing value is counted as zero.

## Device-to-device save backup

In **Einstellungen → Spiel → Spielstand sichern**, a player can download a versioned JSON file and open it in a different browser. The file is not sent to any server. It contains only the latest submitted daily board and its use of the in-game hint, completed dated results and recorded row timings, lifetime counters, and the player's Worthaft preferences. It does not collect identifiers, cookies, feedback, unsent letters, or the timer for the unfinished row. A restored active board starts a fresh timer for that row.

Import is previewed before writing anything. Dates present on only one device are combined; where records conflict, the receiving device wins. The current puzzle board is restored only if it matches the local puzzle and preserves any attempts already made. A finished game from the file is not added as today's result if its board cannot be restored. Legacy counters without dates cannot be deduplicated precisely, so imports use the larger remaining number of untracked wins and losses rather than adding both devices' counters. Settings are opt-in. The import rejects invalid, future-dated, unrecognized or oversized (more than 2 MiB) files, verifies local data is unchanged since preview, and rolls back if writing fails.

A win plays the letter dance and a short confetti burst together. The next dialog
opens about half a second before the final dance movement, while the effects
continue. With animations turned off
or reduced motion enabled, this happens immediately. Word feedback comes before
the result if the player has not already made a feedback decision. Closing the
result returns focus to the replay button without scrolling the page. Optional
word feedback remains accessible from the expanded statistics view.

## Moving to the Games origin

The game uses `https://games.paulikreisch.de/worthaft`. The old publisher URL
redirects permanently. The former origin offers a non-indexable, read-only
`/worthaft/spielstand-uebertragen` utility that downloads the existing local
JSON backup. The player explicitly imports this on Games using the existing
preview and confirmation; no data is sent across origins or removed from the
old browser store.
