# Wikiland

`/wikiland` is a German Wikipedia word-guessing game: guess words to reveal every matching occurrence and find the meaningful title words. The original URL `/game-labs/wikiland` also serves the game.

## Content, structure and daily schedule

The catalogue contains 32 curated article IDs and pinned Wikipedia revision IDs, not text excerpts. On opening or resuming a game the browser requests the complete parsed revision from the German Wikipedia MediaWiki API (`action=parse`, `oldid`, `prop=text|revid`, `origin=*`). The displayed title comes from the API, including disambiguation. The daily puzzle rotates through the fixed catalogue using the Berlin calendar date. There is one shared puzzle per day and no restart or free-play selector; a tab left open advances at Berlin midnight. Pinned IDs keep the chosen article revision stable, but MediaWiki may re-expand transcluded templates with newer template content. Changing revision IDs may change puzzles and invalidate hints; do not refresh them without a save-migration plan.

The complete returned text is indexed for guesses and hints even when not yet displayed. To keep large pages usable, the UI initially renders 30 top-level blocks and offers additional blocks on demand. Only the running article text is kept: headings, paragraphs and lists. Image captions, tables, infoboxes, edit links, footnote markers and everything from the Literatur/Weblinks/Einzelnachweise sections on are dropped before indexing. To make the start easier, the six most frequent non-title words of long articles are open from the start. In newly started daily rounds, about 10% of previously masked body-word occurrences are additionally visible, selected reproducibly by puzzle/date. Neither the title nor its word families are selected, and these extra occurrences do not count as hints or guesses. Existing saves preserve their starter layout. The article's topic is shown above the title. Remote markup is parsed in an inert template and rebuilt with an allowlist of element names: remote attributes, links, scripts and executable elements are never rendered. Images are not loaded; their text alternatives and mathematical alternatives are shown as text when available. Consequently the presentation is an adaptation and does not reproduce Wikipedia's styling, interactive features, images, or every non-text detail.

If Wikipedia cannot be reached, the game pauses and offers retry. It does not silently substitute a shortened excerpt or overwrite the saved game. Wikipedia receives the browser request and the user's IP address under its own privacy policy. There is no guarantee of offline play.

See [wikiland-sources.md](wikiland-sources.md) for attribution, license, version history and the limitations of the adaptation. Source and license are available during play with a spoiler warning.

## Behavior and persistence

Matching ignores case and equates ä/ae, ö/oe, ü/ue and ß/ss. Inflected forms count as one word: each article has a static table `public/wikiland-lemmas/<id>.json` (form to base form, e.g. Autos to auto, kennst to kennen, Häuser to haus), loaded next to the article. Guesses are stored and shown in the base form; old saves with a plain form still work. If the table cannot be loaded, only exact forms match. Base forms that are common words are ignored, so hidden words can never collapse into always-visible ones. Rebuild the tables with `python3 scripts/build-wikiland-lemmas.py` (needs network, see the licence in wikiland-sources.md); each file is 35-165 KiB, about a third of that compressed, and only the current article's file is requested. Common German words, numbers and punctuation start visible. Each hidden word visibly shows its letter count and exposes an accessible label without the word. The full title can be guessed at once, or its meaningful words individually; hits reveal every matching occurrence in the entire article. Hints, misses, give-up and solved states retain their previous rules. The article text is available to anyone inspecting the API response; this is not an anti-cheat boundary.

Select a word in the guess history to jump to its first occurrence. Selecting it again cycles through its matches in article order, expanding any blocks needed to reach the next match.

Progress is saved on the current origin in localStorage under `pr_wikiland_v2:day:<YYYY-MM-DD>`. The original route and short route on that origin share progress. Each date has its own record, so advancing to tomorrow does not overwrite yesterday. Legacy cookie reads are best effort and do not block local saving. The old scoped cookie can be recovered through a same-origin, read-only endpoint; free rounds and competing older snapshots are archived under `pr_wikiland_v2:legacy:…` and do not count as daily attempts. Cookies are not rewritten or deleted. No account is needed for these local saves; they do not sync across origins/devices and clearing site data removes them. The article itself is not stored in the save. A completed legacy game remains completed if a newly displayed disambiguation suffix changes its title. Hints are checked against the fetched revision before accepting the saved state; if they no longer match, the UI reports this rather than overwriting it. The timer pauses while loading, in dialogs, when hidden and after completion. Storage writes are read back before being considered saved, and blocked/failed saves are reported.

## Verification

```sh
python3 scripts/update-wikiland-data.py
npm run check
npm run build
npx playwright test tests/e2e/wikiland.spec.ts
```

Unit tests cover parsing of API responses, revision mismatches, word matching, letter counts and cookie compatibility. Playwright mocks Wikipedia for repeatability and covers full-article indexing, later sections, markup safety, API failure/retry, restored state, mobile layout and accessibility. Run a separate live API smoke test when network access is available: mocks cannot validate Wikipedia's current response or availability.
