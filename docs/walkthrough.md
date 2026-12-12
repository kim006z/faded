# Walkthrough — the 60-second demo path

Everything here was performed on the deployed build (`index.html`) and captured in `screenshots/`.

| # | Step | What it shows | Screenshot |
| --- | --- | --- | --- |
| 1 | Open the app | Seven seeded notes at different ages. Header: *memory health*, seven notes, six links, two due. Each card is its own index, title, tag, words and ink bar. | `01-today.png` |
| 2 | Switch to **Constellation** | The same collection as a map: two language notes and two kitchen notes form clusters, systems and craft are linked to each other, money is an island. Node size is half-life, glow is ink left. | `02-constellation.png` |
| 3 | Click the bread note | The panel shows the note behind a veil, its half-life (3d), its connected note (*Pickling salt*) with that note's ink, and the two honest buttons. | `03-veiled.png` |
| 4 | Press **I had to peek** | The body resolves word by word. The half-life halves to 1.5d, the streak breaks, and the connected note is re-inked slightly (a peek lends less than a recall). | `04-peeked.png` |
| 5 | Click the microkernel note, press **I remembered** | A green **+13 borrowed ink** block appears under the body: the linked note *The 20-minute rule* just received activation, and the panel says it fades within 17h. In the map, that neighbour pulses. | `05-remembered.png` |
| 6 | Press **+30d** | The time machine renders the collection thirty days later: every card has lost words, the header collapses, and a "preview — locked" badge explains why nothing can be reviewed from here. | `06-time-machine-30d.png` |
| 7 | Back to **today**, press **New note** | Composer: title, body, tag, and a link field that appends `[[Title]]` to the note. | `07-composer.png` |
| 8 | **Export → Markdown** | Writes `faded-notes-YYYY-MM-DD.md`: the same seven notes with their metadata, readable and re-importable. `examples/demo-notes.md` is that file. | `08-markdown-export.png` |

## Things worth pointing at in a demo

- The fade is not a badge or a percentage: the **words themselves** lose ink, grammar first. A note
  at 12% still shows `Pickling salt: 3%` while the rest has become bars — the shape of the sentence
  survives its meaning.
- The **two buttons** are the only inputs. There is no "mark as reviewed" hiding in a menu, because
  the honest answer ("I remembered" / "I had to peek") is the data the scheduler needs.
- **Linked notes lend ink.** Recalling one note lifts its neighbours up to 45 points for about a day.
  The panel shows the borrowed ink explicitly, and the map shows it as a pulse — so the model is
  visible instead of implied.
- The **time machine** makes the consequence of neglect testable *before* it happens, and refuses to
  let a preview rewrite history (enforced in the core).
- **Tests** (`tests/test_core.js`, 60 assertions) pin the maths: 50% ink after one interval, 25%
  after two, interval doubling and capping, due time landing at 60% but ignoring borrowed ink, word
  importance order, ghost placement, link resolution and unresolved links, activation half-life and
  ceiling, the preview lock, Markdown round-trip, deterministic layout, and three long-run scenarios
  (six good recalls survive a month; one late review cannot rescue a gone note; a note recalled every
  day keeps its linked neighbour readable after its own ink is gone).

## Reproduce

```bash
git clone https://github.com/kim006z/faded && cd faded
python3 tests/run_tests.py     # 60/60
python3 build.py               # rebuild index.html
open index.html
```
