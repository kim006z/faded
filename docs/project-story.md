## Inspiration

I write notes I never read again. The note is technically still there, but it has stopped doing anything for me — and nothing in the app tells me that. Flashcards solve this with a rigid daily queue that I abandon in a week. I wanted the *consequence* of neglect to be visible instead of a reminder: the text itself should fade.

## What it does

Every note starts with a one-day half-life, and its own ink follows `100 × 0.5^(days since review / half-life)`.

- **I remembered** → the half-life doubles (capped at 120 days), ink returns to 100%.
- **I had to peek** → the text resolves, the half-life halves (floored at 6 hours), the streak resets.

**The fade is per word, not per card.** A note does not go grey as a block: it loses its grammar first. Numbers, acronyms and long nouns keep their ink while articles, prepositions and Korean particles drop out and are drawn as ghost bars of the same width, so the shape of the sentence survives its meaning. The importance of a word is a small, testable model (digits 0.98, acronyms 0.95, a long noun 0.86, `the` 0.20, a Korean particle stripped from its stem), and it sharpens the decay exponent rather than adding an arbitrary offset: `tokenInk = 100 × (ink/100)^(1/(0.4+0.6·weight))`.

**Linked notes lend each other ink.** Writing `[[Another note]]` links two notes, and recalling one gives its neighbours up to **45 points of borrowed ink** that decays with a 0.7-day half-life. This is the part that makes it a memory model instead of a decay animation: memories are retrieved through their neighbours, so the note you keep using keeps the ones beside it alive for a day or two — and lets them go quiet if you stop.

**Memory constellation.** A deterministic SVG map (one cluster per tag, node size = half-life, glow = ink left, solid edge = mutual link, dashed = one-way) makes the collection legible at a glance: which clusters are alive, which notes are carried by a neighbour, and which have gone quiet. No physics simulation, so the same notes always draw the same map.

Two more features turn the metaphor into a tool:

- **Time machine** — a 0–90 day slider previews the collection in the future (today / +7d / +30d / +90d). Reviews are paused while previewing, and that is enforced in the core (`reviewNote` refuses to mutate when `offsetDays > 0`), so a preview can never rewrite your history.
- **What fades next** — solves `0.5^(t/h) = 0.12` for every note and prints dates: "3d — Hangul goes quiet". A vague intention to review becomes a deadline.

Also included: tags, a memory-health score, a review queue ordered weakest-first, JSON export/import (sanitised on the way in), **Markdown export/import** that round-trips losslessly, a "link to a note" field in the composer, keyboard shortcuts (`N`, `R`, `G`, `1`, `2`, `Esc`), `prefers-reduced-motion` support, and a seeded demo collection of seven linked notes so the map is worth looking at the first time it opens. Everything is local: no account, no server, no network calls; notes live in `localStorage`.

## How we built it

One self-contained HTML file, no framework, no runtime dependencies:

- `src/faded-core.js` — pure functions over an injected `now`: ink and borrowed ink, the review outcome, due time, forecast, per-word ink, the link graph, the review transaction, the Markdown parser, and a JSON sanitiser. Keeping the clock outside the core is what makes the time machine and the tests possible.
- `src/index.template.html` — the entire UI in plain HTML/CSS/JS: the words are rendered as spans whose opacity comes from the core, the constellation is an SVG built from `constellationLayout()`, and the review buttons call one pure function.
- `build.py` — a 30-line inliner that produces `index.html` (81 KB).
- `tests/test_core.js` — **60 assertions** executed through QuickJS from `tests/run_tests.py`, so the exact JavaScript that ships is the JavaScript under test, with no Node.js required.

## Challenges we ran into

The first render got dead notes wrong: at 0% ink the body kept its space but turned invisible, so a faded note looked like a layout bug. Replacing the body with blurred ghost bars below the threshold made "gone quiet" read as a state rather than a mistake.

Word-level fading broke the same way at a smaller scale: at low ink the ghost bars collapsed the line and the card jumped. Each ghost is an inline block whose width is the word's length in `ch`, so the line keeps its rhythm while the meaning leaves.

The cards were also built from `<button>` elements containing headings and paragraphs. They became `role="button"` cards with explicit `Enter`/`Space` handling so the accessibility tree and the validator agree.

The decay maths needed scenarios, not opinions: a note reviewed six times has to survive a month of neglect, a note that has been gone for 100 days must not be rescued by one late review, and a note whose neighbour is recalled every day must stay readable *even though its own ink is gone* — that last one is the test that proves the association model does what the UI claims.

Borrowed ink almost broke the review schedule: a neighbour boost lifted a note's displayed ink without moving its due date, which looked like a bug until I wrote it down as a decision (`dueAt` uses own ink only). A note cannot be kept alive forever by a note next door; it can only be kept readable for a day or two.

## Accomplishments that we're proud of

- **The product argument is visible in a single glance**: a neglected note looks like a note you can no longer read — and now you can watch the grammar go before the nouns do.
- **A memory model with three interacting parts** (decay, word importance, association) that is still small enough to hold in your head and is covered by 60 assertions.
- **The whole thing is one 81 KB file with zero dependencies**, and the JavaScript under test is the JavaScript that ships.
- **The time machine cannot corrupt history**, and that is a core-level guarantee rather than a disabled button.
- **The map is deterministic**, so a screenshot in the README is reproducible and a diff of two maps means something changed.

## What we learned

Making decay visible changes behaviour in a way a badge does not: a percentage is easy to ignore, a note you can no longer read is not. The honest answer ("I remembered" / "I had to peek") is exactly the data a scheduler needs — the friction is the feature.

The second lesson was about granularity: a fading block says "this note is old", but a fading sentence says *which part* of it you have lost. Once the words go one at a time, the app stops being a visualisation and starts being a reading aid.

## What's next for Faded

- An ease factor per note (SM-2 style) instead of a fixed doubling, while keeping the model legible at a glance.
- Optional sync through a file the user owns — the export format is versioned, and the Markdown export already round-trips.
- A "quiet shelf" view for notes that have gone silent, so they can be retired deliberately instead of lingering at 0%.
- A link suggestion pass: two notes that share rare words could be proposed as a link, which is exactly the association the model rewards.

## What I tested

60 assertions on the shipped core: the decay curve (50% after one interval, 25% after two, clamped at both ends), interval growth and shrink with their caps and floors, due time landing at 60% but ignoring borrowed ink, queue ordering, forecast crossings, the word-importance model (numbers > nouns > function words, a Korean particle lighter than its stem), ghost placement at low ink, link parsing and resolution (case-insensitive, unresolved targets reported), the activation half-life, the ceiling on repeated boosts, the preview lock, JSON and Markdown sanitising against null/string/out-of-range rows, Markdown round-trip, deterministic layout and bounds, and three long-run scenarios including the linked pair above.

Then a manual pass through every screen in the deployed build — create, review both ways, link chips, constellation, time machine, both exports, import, keyboard — and the screenshots and demo video are from that pass.
