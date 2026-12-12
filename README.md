# Faded.

**Notes that fade unless you use them.**

Most note apps are write-only. You capture something in the moment, feel productive, and never
open it again — so six weeks later the note is technically still there and practically gone.

Faded makes that decay visible. Every note starts with a one-day half-life, and its ink fades a
little every day you don't revisit it. Recall a note without peeking and its half-life doubles;
peek, and it halves. The notes you actually use stay sharp. The rest go quiet — visibly, while
there is still time to do something about it.

A single self-contained HTML file. No account, no server, no dependencies, no build step for the
deployed artefact. Your notes never leave the browser (localStorage).

---

## The mechanic

| Event | Effect on the note |
| --- | --- |
| Created | `half-life = 1 day`, ink = 100% |
| `t` days pass | `ink = 100 × 0.5^(t / half-life)` |
| **I remembered** | `half-life × 2` (capped at 120 days), ink = 100% |
| **I had to peek** | `half-life ÷ 2` (floored at 6 hours), ink = 100% |
| Due | when ink falls to 60% |

Fading is rendered literally: the card body loses opacity and gains blur as ink drops, and under
12% the text is replaced by blurred bars (the note has "gone quiet"). The side panel keeps the
body behind a 7px veil with two honest buttons — *I remembered* or *I had to peek*.

**Time machine.** A 0–90 day slider (plus today / +7d / +30d / +90d chips) previews the
collection in the future, so the argument is visible before you have lived it. Reviews are paused
while previewing, so the preview can never rewrite your history.

**What fades next.** A forecast list solving `0.5^(t/h) = 0.12` per note: "3d — Hangul goes
quiet". It turns a vague intention to review into a date.

**Also included:** create / delete notes, tags, export & import JSON (sanitised on the way in),
memory-health score, review queue ordered weakest-first, keyboard shortcuts (`N`, `R`, `1`, `2`,
`Esc`), `prefers-reduced-motion` support, and a seeded demo collection so the page is useful the
first time it opens.

## Run it

```bash
open dist/index.html          # or: python3 -m http.server -d dist 8000
```

Live: **https://kim006z.github.io/faded/**

## Build and test

```bash
python3 build.py              # src/* -> dist/index.html (inlines the core, 39 KB)
python3 tests/run_tests.py    # 25 tests, runs the shipped JS in QuickJS (no Node needed)
```

`src/faded-core.js` is pure functions over an injected `now`, so the exact JavaScript that ships
is the JavaScript under test. `tests/test_core.js` also runs in any browser console.

```
$ python3 tests/run_tests.py
...
25/25 passed, 0 failed
```

## Layout

```
src/faded-core.js        decay engine: strength, review, due dates, forecast, import sanitiser
src/index.template.html  the UI (one file, no framework)
dist/index.html          built, self-contained, deployable
tests/test_core.js       25 assertions
tests/run_tests.py       QuickJS runner
screenshots/             states captured from the running app
docs/walkthrough.md      the demo path, step by step
```

## What I tested, and what changed

Everything below is from actually running the app, not from planning it.

1. **First render was wrong for dead notes.** At 0% ink the card body kept its space but became
   invisible — a large empty box that looked like a layout bug rather than a faded note. Fixed by
   swapping the body for three blurred "ghost" bars below 12%, so "gone quiet" reads as a state
   (screenshot `01-today.png`).
2. **`<button>` could not legally contain a heading and a paragraph.** Cards were rewritten as
   `role="button"` elements with explicit `Enter`/`Space` handling, so the accessibility tree and
   the validator both agree.
3. **The decay curve needed a sanity check, not a vibe.** A note reviewed six times at half its
   interval must survive a month of neglect (asserted), and a note that has decayed for 100 days
   must not be rescued by a single review (asserted). Both are tests, not comments.
4. **Edge cases that used to break a naive implementation** — a future `lastReviewAt`, a note with
   `intervalDays: 0`, a `null` row in imported JSON, `intervalDays: "abc"` — are now clamped or
   dropped by `sanitizeNotes()` and covered by tests.
5. **The composer** originally required a title, which contradicted `makeNote()`'s body-as-title
   fallback. The requirement was removed in favour of one clear toast.

## Honest limitations

- Storage is per browser (localStorage). Export/import is the escape hatch; there is no sync and
  no account, on purpose.
- Decay is wall-clock, not usage-aware: opening the app does not count as a review, only pressing
  one of the two buttons does.
- The two-button scheme is a coarse grade. A real scheduler (SM-2 style ease factors) would adapt
  faster; the deliberate constraint here is that the model must be legible at a glance.

## Built with

Vanilla HTML/CSS/JavaScript (no framework, no build tooling beyond a 30-line Python inliner),
QuickJS for headless unit tests, and an AI coding assistant for pair-programming the UI and the
test suite. All product decisions, the decay model, and the final code were reviewed line by line;
no third-party assets, fonts, or libraries are bundled.

## License

MIT — see [LICENSE](LICENSE).
