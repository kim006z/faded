## Inspiration

I write notes I never read again. The note is technically still there, but it has stopped doing anything for me — and nothing in the app tells me that. Flashcards solve this with a rigid daily queue that I abandon in a week. I wanted the *consequence* of neglect to be visible instead of a reminder: the text itself should fade.

## What it does

Every note starts with a one-day half-life, and its ink follows `100 × 0.5^(days since review / half-life)`.

- **I remembered** → the half-life doubles (capped at 120 days), ink returns to 100%.
- **I had to peek** → the text resolves, the half-life halves (floored at 6 hours), the streak resets.

The fade is rendered literally: a card body loses contrast and gains blur as its ink drops, and below 12% the text is replaced by blurred bars — the note has "gone quiet". The selected note sits behind a 7px veil with only those two honest buttons.

Two features turn the metaphor into a tool:

- **Time machine** — a 0–90 day slider previews the collection in the future (today / +7d / +30d / +90d), so you can see what neglect will do before it happens. Reviews are paused while previewing, so a preview can never rewrite your history.
- **What fades next** — solves `0.5^(t/h) = 0.12` for every note and prints dates: "3d — Hangul goes quiet". A vague intention to review becomes a deadline.

Also included: tags, a memory-health score, a review queue ordered weakest-first, export/import of JSON (sanitised on the way in), keyboard shortcuts (`N`, `R`, `1`, `2`, `Esc`), `prefers-reduced-motion` support, and a seeded demo collection so the page is useful the first time it opens. Everything is local: no account, no server, no network calls; notes live in `localStorage`.

## How we built it

One self-contained HTML file, no framework, no runtime dependencies:

- `src/faded-core.js` — pure functions over an injected `now`: strength, review outcome, due time, forecast, and an import sanitiser. Keeping the clock outside the core is what makes the time machine and the tests possible.
- `src/index.template.html` — the entire UI in plain HTML/CSS/JS.
- `build.py` — a 30-line inliner that produces `dist/index.html` (39 KB).
- `tests/test_core.js` — 25 assertions executed through QuickJS from `tests/run_tests.py`, so the exact JavaScript that ships is the JavaScript under test, with no Node.js required.

## Challenges we ran into

The first render got dead notes wrong: at 0% ink the body kept its space but turned invisible, so a faded note looked like a layout bug. Replacing the body with blurred ghost bars below the threshold made "gone quiet" read as a state rather than a mistake.

The cards were also built from `<button>` elements containing headings and paragraphs. They became `role="button"` cards with explicit `Enter`/`Space` handling so the accessibility tree and the validator agree.

The decay maths needed scenarios, not opinions: a note reviewed six times has to survive a month of neglect, and a note that has been gone for 100 days must not be rescued by one late review. Both are tests now.

## Accomplishments that we're proud of

- The product argument is visible in a single glance: a neglected note looks like a note you can no longer read.
- The whole thing is one 39 KB file with zero dependencies, and it still has a 25-assertion suite on the logic that matters.
- The time machine makes the consequence of neglect testable before you live it — and refuses to let a preview rewrite history.

## What we learned

Making decay *visible* changes behaviour in a way a badge does not: a percentage is easy to ignore, a note you can no longer read is not. The honest answer ("I remembered" / "I had to peek") is exactly the data a scheduler needs — the friction is the feature.

## What's next for Faded

- An ease factor per note (SM-2 style) instead of a fixed doubling, while keeping the model legible at a glance.
- Optional sync through a file the user owns — the export format is already versioned.
- A "quiet shelf" view for notes that have gone silent, so they can be retired deliberately instead of lingering at 0%.

## What I tested

25 assertions on the shipped core: the decay curve (50% after one interval, 25% after two, clamped at both ends), interval growth and shrink with their caps and floors, due time landing at 60%, queue ordering, forecast crossings, JSON sanitising against `null`, string and out-of-range rows, and two long-run scenarios. Then a manual pass through every screen in the deployed build — create, review both ways, time machine, export/import, keyboard — and the screenshots in the gallery are from that pass.

## Tools

Built with an AI coding assistant (pair-programming the UI and the test suite). No third-party libraries, fonts, or assets are bundled; all code is original and MIT licensed.
