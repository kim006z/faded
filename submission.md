# Silicon Valley Buildathon — submission copy

Everything below is ready to paste into the Devpost form.

## Project name

Faded — notes that fade unless you use them

## Elevator pitch (short)

A notes app whose ink fades when you stop revisiting it: recall a note and its half-life doubles, peek and it halves — so the notes you actually use are the ones that survive.

## Category / tags

Open Ended · Low/No Code · Beginner Friendly
Built with: HTML, CSS, JavaScript, localStorage, QuickJS (headless tests), Python (build + test harness)

---

## About the project

### Inspiration

I write notes I never read again. The note is technically still there, but it has stopped doing
anything for me — and nothing in the app tells me that. Flashcards solve this with a rigid daily
queue I abandon in a week. I wanted the *consequence* of neglect to be visible instead of a
reminder: the text itself should fade.

### What it does

Every note starts with a one-day half-life. Its ink follows `100 × 0.5^(days since review / half-life)`.

- **I remembered** → half-life doubles (capped at 120 days), ink back to 100%.
- **I had to peek** → text resolves, half-life halves (floored at 6 hours), streak resets.

The fade is rendered literally: the card body loses contrast and gains blur as the ink drops, and
below 12% it is replaced by blurred bars — the note has "gone quiet". The selected note sits behind
a 7px veil with only those two honest buttons.

Two features turn the metaphor into a tool:

- **Time machine** — a 0–90 day slider previews the collection in the future (today / +7d / +30d /
  +90d), so you can see what neglect will do before it happens. Reviews are paused while previewing,
  so a preview can never rewrite history.
- **What fades next** — solves `0.5^(t/h) = 0.12` per note and prints dates: "3d — Hangul goes
  quiet". A vague intention to review becomes a deadline.

Also: tags, memory-health score, a review queue ordered weakest-first, export/import JSON
(sanitised on the way in), keyboard shortcuts, `prefers-reduced-motion`, and a seeded demo
collection so the page is useful on first load. Everything is local: no account, no server, no
network calls, notes stay in `localStorage`.

### How we built it

A single self-contained HTML file, no framework and no runtime dependencies:

- `src/faded-core.js` — pure functions over an injected `now` (strength, review outcome, due time,
  forecast, import sanitiser). Being clock-free is what makes the time machine and the tests possible.
- `src/index.template.html` — the whole UI in plain HTML/CSS/JS.
- `build.py` — a 30-line inliner that produces `dist/index.html` (39 KB).
- `tests/test_core.js` — 25 assertions run through QuickJS from `tests/run_tests.py`, so the exact
  JavaScript that ships is the JavaScript under test, with no Node.js needed.

### Challenges

The first render got "dead" notes wrong: at 0% ink the body kept its space but turned invisible, so a
faded note looked like a layout bug. Replacing the body with blurred ghost bars below the threshold
made "gone quiet" read as a state. The cards were also built from `<button>` elements containing
headings and paragraphs; they became `role="button"` cards with explicit `Enter`/`Space` handling so
the accessibility tree and the validator agree. The decay maths needed scenarios, not opinions: a
note reviewed six times has to survive a month of neglect, and a note that has been gone for 100 days
must not be rescued by one late review — both are tests now.

### What we learned

Making decay *visible* changes behaviour in a way a badge does not: the percentage is easy to ignore,
a note you can no longer read is not. Also, the honest answer ("I remembered" / "I had to peek") is
the data a scheduler actually needs — the friction is the feature.

### What's next

- An ease factor per note (SM-2 style) instead of a fixed doubling, while keeping the model legible.
- Optional sync through a file the user owns (the export format is already versioned).
- A "quiet shelf" view for notes that have gone silent, so they can be retired deliberately instead of
  lingering at 0%.

### What I tested

25 assertions on the shipped core (decay curve, interval growth/shrink with caps and floors, due
time at 60%, queue ordering, forecast crossing, JSON sanitising against `null` / string / out-of-range
rows, and two long-run scenarios), plus a manual pass through every screen in the deployed build
(create, review both ways, time machine, export/import, keyboard) — the screenshots in the gallery
are from that pass.

---

## Links

- Source: (GitHub — pending repository creation on the account)
- Live demo: (pending the same)

## Image gallery (in order)

1. `01-today.png` — five seeded notes at different ages; note the third card has faded and the last has gone quiet.
2. `02-time-machine-30d.png` — the same collection thirty days later, preview only.
3. `03-veiled.png` — the selected note behind the veil, ink 0%, half-life 2d.
4. `04-peeked.png` — after "I had to peek": half-life halved.
5. `05-remembered.png` — after "I remembered": half-life doubled, streak restarted, quiet date pushed from 3d to 6d.
6. `06-forecast.png` — "What fades next" turning decay into dates.
7. `07-composer.png` — adding a note.
8. `08-after-add.png` — the new note at 100% and in the forecast at 3d.

## Tool disclosure

Built with an AI coding assistant (pair-programming the UI and test suite). No third-party
libraries, fonts, or assets are bundled; all code is original and MIT licensed.
