# Walkthrough — the 90-second demo path

Everything here was performed on the deployed build (`dist/index.html`) and is captured in
`screenshots/`.

| # | Step | What it shows | Screenshot |
| --- | --- | --- | --- |
| 1 | Open the app | Five seeded notes at different ages: one sharp, one worn, one faint, one gone quiet (blurred bars instead of text). Header reads *memory health 38*. | `01-today.png` |
| 2 | Press **+30d** | The time machine renders the same collection thirty days later: every card has faded, the header drops to *2*, and a "preview — reviews are paused" badge explains why nothing can be reviewed from here. | `02-time-machine-30d.png` |
| 3 | Back to **today**, click the Hangul note | The side panel shows the note behind a 7px veil with the two honest buttons. Ink 0%, half-life 2d, one recall, no streak. | `03-veiled.png` |
| 4 | Press **I had to peek** | The body resolves. Half-life halves to 1d and the streak breaks — the cost of looking is on screen, not in a settings page. | `04-peeked.png` |
| 5 | Press **I remembered** | Half-life doubles to 2d, the streak starts again (one green dot), and "What fades next" pushes this note's quiet date from 3d out to 6d. | `05-remembered.png` |
| 6 | Scroll to **What fades next** | The forecast converts decay maths into dates: 3d, 6d, 12d — the note that just got reviewed moved down the list. | `06-forecast.png` |
| 7 | Press **New note** | Composer: title, body, optional tag. | `07-composer.png` |
| 8 | Press **Keep it** | The new note lands at 100% with an 18h due time and immediately appears in the forecast at 3d; the collection is now 6 notes, health 65. | `08-after-add.png` |

## Things worth pointing at in a demo

- The fade is not a badge or a percentage only — the **text itself** loses contrast and sharpness,
  and past the threshold it is replaced by bars, so a neglected note looks like a note you can no
  longer read. That is the whole product argument in one glance.
- The **two buttons** are the only inputs. There is no "mark as reviewed" hiding in a menu, because
  the honest answer ("I remembered" / "I had to peek") is the data the scheduler needs.
- The **time machine** makes the consequence of neglect testable *before* it happens, and refuses to
  let a preview rewrite history.
- **Tests** (`tests/test_core.js`, 25 assertions) pin the maths: 50% ink after one interval, 25%
  after two, interval doubling and capping, due time landing at 60%, sanitising imported JSON, and
  the two long-run scenarios (six good recalls survive a month; one late review cannot rescue a
  note that has been gone for 100 days).

## Reproduce

```bash
git clone https://github.com/kim006z/faded && cd faded
python3 tests/run_tests.py     # 25/25
python3 build.py               # rebuild dist/index.html
open dist/index.html
```
