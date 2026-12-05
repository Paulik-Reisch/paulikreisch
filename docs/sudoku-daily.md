# Sudoku daily schedule and save identity

The Sudoku route accepts a single Berlin calendar day. The UI shows the one
scheduled board and explains the current rules; neither the difficulty nor the
variant can be changed. A solved board is read-only and restored on reload.
Until the first variant epoch, the scheduled puzzle is the legacy Medium
board. Existing per-mode progress is retained unchanged for statistics.

The v2 calendar starts on 2026-12-06 (Europe/Berlin). The immutable seven-day
cycle is Hyper, Medium, Diagonal, Easy, Anti-Knight, Hard, Medium. Hyper
adds four overlapping 3×3 boxes; Anti-Knight excludes matching digits in
chess-knight positions. Both rules supplement the classic row, column and
box constraints. The banks and permutations are deterministic. Do not edit
published rotations or template order; schedule future changes under a new
epoch and version.

Classic and Diagonal saves continue using
`paulik-reisch:sudoku:v1:<date>:<mode>`. Hyper and Anti-Knight first appear as
`paulik-reisch:sudoku:v2:<date>:<mode>`, with modes `hyper` and `knight`.
The saved givens string validates the board identity, and malformed saves
are not silently overwritten. Local storage is scoped to the current
browser profile and origin; this is not server-side enforcement of a
single attempt. A separate account implementation can consume the same
deterministic puzzle identity.
