# Faded.

**Notes that fade unless you use them.**

Most note apps are write-only. You capture something in the moment, feel productive, and never
open it again — so six weeks later the note is technically still there and practically gone.

Faded makes that decay visible, word by word. Every note starts with a one-day half-life, and its ink
fades a little every day you don't revisit it. Recall a note without peeking and its half-life
doubles; peek, and it halves. The notes you actually use stay sharp. The rest go quiet — visibly,
while there is still time to do something about it.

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

Three things happen at once, and they are the whole product:

### 1. A note fades word by word

A card does not go grey as a block: it loses its grammar first. Numbers, acronyms and long nouns hold
their ink while articles, prepositions and Korean particles drop out and are drawn as ghost bars of
the same width, so the shape of the sentence survives its meaning.

```
note ink 100%   Pickling salt: 3% by weight, not by volume
note ink  35%   Pickling salt: 3% ▁▁ ▁▁▁▁▁, ▁▁▁ ▁▁ ▁▁▁▁▁▁
```

The weight of a word is a small model you can read in `faded-core.js` (digits 0.98, acronyms 0.95,
an 8+ letter noun 0.86, `the` 0.20, a Korean stem 0.63 against 0.58 for stem+particle), and it
sharpens the decay exponent instead of adding an arbitrary offset:

```
tokenInk = 100 × (ink/100) ^ (1 / (0.4 + 0.6 × weight))
```

### 2. Linked notes lend each other ink

Write `[[Another note]]` and the two are connected. Recalling a note gives each neighbour up to
**45 points of borrowed ink** that decays with a **0.7-day half-life** — a mutual link lends a little
less in return. Memories are retrieved through their neighbours, so the note you keep using keeps the
ones beside it readable for a day or two, and lets them go quiet when you stop.

Borrowed ink is real ink (it shows on the card and in the map) but it is **not** schedule: `dueAt()`
counts only a note's own half-life, so a note can never be postponed forever by the one next door.
That distinction has its own test.

### 3. The collection has a shape

The **Memory Constellation** is a deterministic SVG map: one cluster per tag, node size = half-life,
glow = ink left, solid edge = mutual link, dashed = one-way. No physics simulation — the same notes
always draw the same map, so a screenshot is reproducible and a change in the map means something
changed.

**Time machine.** A 0–90 day slider (plus today / +7d / +30d / +90d chips) previews the collection in
the future, so the argument is visible before you have lived it. Reviews are paused while previewing
— enforced in the core, not just by a disabled button: `reviewNote()` returns the input untouched
when `offsetDays > 0`.

**What fades next.** A forecast list solving `0.5^(t/h) = 0.12` per note: "3d — Hangul goes quiet".
It turns a vague intention to review into a date.

**Also included:** create / delete notes, tags, a link field in the composer, connected-note chips in
the panel (click to jump), a borrowed-ink meter, memory-health score, review queue ordered
weakest-first, keyboard shortcuts (`N`, `R`, `G`, `1`, `2`, `Esc`), `prefers-reduced-motion` support,
and a seeded demo collection of seven linked notes so the page is useful the first time it opens.

**Export / import:** JSON (sanitised on the way in) and **Markdown** (a file you can read and keep,
which round-trips losslessly). `examples/demo-notes.md` is a real export of the demo collection —
import it to reset the app to the demo state.

## Run it

```bash
open index.html          # or: python3 -m http.server 8000
```

Live: **https://kim006z.github.io/faded/**

## Build and test

```bash
python3 build.py              # src/* -> index.html (inlines the core, 82 KB)
python3 tests/run_tests.py    # 60 assertions, runs the shipped JS in QuickJS (no Node needed)
```

`src/faded-core.js` is pure functions over an injected `now`, so the exact JavaScript that ships is
the JavaScript under test. `tests/test_core.js` also runs in any browser console.

```
$ python3 tests/run_tests.py
...
60/60 passed, 0 failed
```

## Layout

```
src/faded-core.js        decay + word importance + link graph + review transaction + Markdown
src/index.template.html  the UI (one file, no framework)
index.html               built, self-contained, deployable
tests/test_core.js       60 assertions
tests/run_tests.py       QuickJS runner
examples/demo-notes.md   the demo collection as a Markdown export
screenshots/             states captured from the running app
docs/walkthrough.md      the demo path, step by step
```

## What I tested, and what changed

Everything below is from actually running the app, not from planning it.

1. **First render was wrong for dead notes.** At 0% ink the card body kept its space but became
   invisible — a large empty box that looked like a layout bug rather than a faded note. Fixed by
   swapping the body for three blurred "ghost" bars below 12%, and later by making every word its
   own ghost.
2. **Word ghosts collapsed the line.** At low ink the inline bars had no width and the card jumped.
   Each ghost is an inline block sized in `ch` for its word, so the line keeps its rhythm while the
   meaning leaves.
3. **Borrowed ink nearly broke the schedule.** A neighbour boost lifted a note's ink without moving
   its due date, which looked like a bug. It is now a documented decision and a test: borrowed ink
   is display and reading, never scheduling.
4. **A `waitfor`-style mistake in the model:** my first `associate()` also registered the *source*
   note's own activation, so a single recall seemed to lift unrelated notes. The test that pins it:
   `associate inks only the neighbours of a reviewed note`, including "unlinked note must not change".
5. **Edge cases that used to break a naive implementation** — a future `lastReviewAt`, a note with
   `intervalDays: 0`, a `null` row in imported JSON, `intervalDays: "abc"`, a `[[link]]` to a title
   that no longer exists — are clamped, dropped, or reported instead of throwing.
6. **The composer** originally required a title, which contradicted `makeNote()`'s body-as-title
   fallback. The requirement was removed in favour of one clear toast.
7. **The import box** now sniffs Markdown vs JSON by content as well as by extension, because a file
   renamed to `.md` should not be a crash.

## Honest limitations

- Storage is per browser (localStorage). Export/import is the escape hatch; there is no sync and no
  account, on purpose.
- Decay is wall-clock, not usage-aware: opening the app does not count as a review, only pressing one
  of the two buttons does.
- The two-button scheme is a coarse grade. A real scheduler (SM-2 style ease factors) would adapt
  faster; the deliberate constraint here is that the model must be legible at a glance.
- Word importance is a heuristic, not a parser: it knows digits, acronyms, length, English function
  words and Korean particles. It does not know that "QNX" matters more than "driver" in a given note.
- Borrowed ink is capped at 45 points and a 0.7-day half-life. Both are design choices, not findings
  from a study.

## Built with

Vanilla HTML/CSS/JavaScript (no framework, no build tooling beyond a 30-line Python inliner),
QuickJS for headless unit tests, and an AI coding assistant for pair-programming the UI and the test
suite. All product decisions, the decay model, and the final code were reviewed line by line; no
third-party assets, fonts, or libraries are bundled.

## License

MIT — see [LICENSE](LICENSE).
