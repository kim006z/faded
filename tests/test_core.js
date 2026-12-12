/* Faded — core test suite (plain JS, no framework).
 * Runs in QuickJS via tests/run_tests.py, or in any browser console.
 *
 * The suite is organised the way the engine is: decay, granularity,
 * association, the map, and import/export. Every assertion runs against the
 * exact file that ships (src/faded-core.js), not a port of it.
 */
(function () {
  var C = typeof FadedCore !== 'undefined' ? FadedCore : null;
  if (!C) throw new Error('FadedCore not loaded');

  var results = [];
  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); }
    catch (err) { results.push({ name: name, ok: false, error: String(err && err.message || err) }); }
  }
  function eq(actual, expected, msg) {
    if (actual !== expected) throw new Error((msg || 'expected') + ' ' + expected + ', got ' + actual);
  }
  function close(actual, expected, tolerance, msg) {
    if (Math.abs(actual - expected) > tolerance) {
      throw new Error((msg || 'expected') + ' ~' + expected + ' (±' + tolerance + '), got ' + actual);
    }
  }
  function ok(value, msg) { if (!value) throw new Error(msg || 'expected truthy'); }

  var D = C.DAY_MS;
  var T0 = 1700000000000;

  function note(overrides) {
    var base = { id: 'n1', title: 'Note one', body: 'Body', tag: 'test', createdAt: T0,
                 lastReviewAt: T0, intervalDays: 4, reviews: 0, streak: 0 };
    for (var key in overrides) if (Object.prototype.hasOwnProperty.call(overrides, key)) base[key] = overrides[key];
    return base;
  }

  /* ---------------- decay ---------------- */

  test('strength is 100 at the moment of review', function () {
    eq(C.strength({ lastReviewAt: T0, intervalDays: 4 }, T0), 100);
  });

  test('strength halves after one interval', function () {
    close(C.strength({ lastReviewAt: T0, intervalDays: 4 }, T0 + 4 * D), 50, 1e-9);
  });

  test('strength is 25 after two intervals', function () {
    close(C.strength({ lastReviewAt: T0, intervalDays: 2 }, T0 + 4 * D), 25, 1e-9);
  });

  test('strength never goes negative for very old notes', function () {
    var s = C.strength({ lastReviewAt: T0, intervalDays: 1 }, T0 + 3650 * D);
    ok(s >= 0 && s < 0.001, 'old note should approach 0, got ' + s);
  });

  test('future timestamps do not exceed 100', function () {
    eq(C.strength({ lastReviewAt: T0 + 5 * D, intervalDays: 3 }, T0), 100);
  });

  test('missing or broken interval falls back to 1 day', function () {
    eq(C.intervalOf({ intervalDays: 0 }), C.MIN_INTERVAL);
    eq(C.intervalOf({ intervalDays: -3 }), C.MIN_INTERVAL);
    eq(C.intervalOf({ intervalDays: 1e6 }), C.MAX_INTERVAL);
    eq(C.intervalOf({}), 1);
    eq(C.intervalOf(null), 1);
  });

  test('fade states map at the documented thresholds', function () {
    eq(C.fadeState(100), 'sharp');
    eq(C.fadeState(70), 'sharp');
    eq(C.fadeState(69.9), 'worn');
    eq(C.fadeState(40), 'worn');
    eq(C.fadeState(39.9), 'faint');
    eq(C.fadeState(12), 'faint');
    eq(C.fadeState(11.9), 'gone');
    eq(C.fadeState(0), 'gone');
  });

  test('opacity and blur stay inside their ranges', function () {
    close(C.opacityFor(100), 1, 1e-9);
    close(C.opacityFor(0), 0.18, 1e-9);
    eq(C.blurFor(100), 0);
    ok(C.blurFor(0) > 2 && C.blurFor(0) <= 3, 'blur at zero strength should be near 3px');
    ok(C.blurFor(50) < C.blurFor(20), 'weaker notes must blur more');
  });

  test('a successful recall doubles the interval and caps it', function () {
    var n = { lastReviewAt: T0, intervalDays: 4, reviews: 1, streak: 1, id: 'x', title: 't', body: 'b' };
    var next = C.reviewSuccess(n, T0 + D);
    eq(next.intervalDays, 8);
    eq(next.lastReviewAt, T0 + D);
    eq(next.reviews, 2);
    eq(next.streak, 2);
    eq(n.intervalDays, 4, 'the original note must not mutate');
    var capped = C.reviewSuccess({ lastReviewAt: T0, intervalDays: 100 }, T0);
    eq(capped.intervalDays, C.MAX_INTERVAL);
  });

  test('revealing a note halves the interval and breaks the streak', function () {
    var next = C.reviewReveal({ lastReviewAt: T0, intervalDays: 4, reviews: 3, streak: 3 }, T0 + D);
    eq(next.intervalDays, 2);
    eq(next.streak, 0);
    eq(next.reviews, 4);
    var floored = C.reviewReveal({ lastReviewAt: T0, intervalDays: 0.3 }, T0);
    eq(floored.intervalDays, C.MIN_INTERVAL);
  });

  test('a review resets strength to 100', function () {
    var n = { lastReviewAt: T0, intervalDays: 2 };
    var later = T0 + 30 * D;
    ok(C.strength(n, later) < 1);
    eq(C.strength(C.reviewSuccess(n, later), later), 100);
  });

  test('dueAt lands on 60% strength', function () {
    var n = { lastReviewAt: T0, intervalDays: 10 };
    var due = C.dueAt(n);
    close(C.strength(n, due), 60, 1e-6);
    ok(due > T0 + 7 * D && due < T0 + 8 * D, '10-day interval should be due between day 7 and 8');
  });

  test('isDue is false before the due moment and true after', function () {
    var n = { lastReviewAt: T0, intervalDays: 10 };
    eq(C.isDue(n, T0 + 5 * D), false);
    eq(C.isDue(n, T0 + 9 * D), true);
  });

  test('borrowed ink does not postpone the review date', function () {
    var n = note({ intervalDays: 10, activation: 1, activatedAt: T0 });
    var p = note({ intervalDays: 10 });
    eq(C.dueAt(n), C.dueAt(p));
    ok(C.strength(n, T0 + 8 * D) > C.strength(p, T0 + 8 * D), 'activation still shows in the ink');
  });

  test('review queue puts the weakest note first', function () {
    var weak = { id: 'a', title: 'weak', lastReviewAt: T0, intervalDays: 1 };
    var strong = { id: 'b', title: 'strong', lastReviewAt: T0, intervalDays: 30 };
    var mid = { id: 'c', title: 'mid', lastReviewAt: T0, intervalDays: 5 };
    var queue = C.reviewQueue([strong, weak, mid], T0 + 2 * D);
    eq(queue[0].note.id, 'a');
    eq(queue[2].note.id, 'b');
  });

  test('collection health is the mean strength', function () {
    var a = { lastReviewAt: T0, intervalDays: 4 };
    var b = { lastReviewAt: T0 + 4 * D, intervalDays: 4 };
    eq(C.collectionHealth([a, b], T0 + 4 * D), 75);
    eq(C.collectionHealth([], T0), 100);
  });

  test('fadingWithin finds only notes that cross the line in the window', function () {
    var soon = { id: 's', title: 'soon', lastReviewAt: T0, intervalDays: 2 };
    var later = { id: 'l', title: 'later', lastReviewAt: T0, intervalDays: 40 };
    var rows = C.fadingWithin([soon, later], 7, 12);
    eq(rows.length, 1);
    eq(rows[0].id, 's');
    ok(rows[0].crossingDay !== null && rows[0].crossingDay > 0);
    eq(C.fadingWithin([], 7, 12).length, 0);
  });

  test('projectedStrength never exceeds 100 and trends down', function () {
    var n = { lastReviewAt: T0, intervalDays: 6 };
    eq(C.projectedStrength(n, 0), 100);
    ok(C.projectedStrength(n, 30) < C.projectedStrength(n, 10));
    ok(C.projectedStrength(n, -5) <= 100);
  });

  test('stats counts what is due, what is quiet, and what is linked', function () {
    var notes = [
      note({ id: 'a', title: 'A', lastReviewAt: T0, intervalDays: 1 }),
      note({ id: 'b', title: 'B', lastReviewAt: T0, intervalDays: 30, body: 'see [[A]]' }),
      note({ id: 'c', title: 'C', lastReviewAt: T0, intervalDays: 2, body: 'no links' })
    ];
    var s = C.stats(notes, T0 + 5 * D);
    eq(s.count, 3);
    eq(s.due, 2);
    eq(s.quiet, 1);
    eq(s.links, 1);
    eq(s.weakest.id, 'a');
    eq(C.stats([], T0).health, 100);
  });

  /* ---------------- granularity ---------------- */

  test('tokenWeight ranks numbers, names and function words', function () {
    ok(C.tokenWeight('42') > C.tokenWeight('microkernel'), 'a number outlasts a noun');
    ok(C.tokenWeight('microkernel') > C.tokenWeight('the'), 'a noun outlasts a function word');
    ok(C.tokenWeight('the') < 0.3, 'function words are nearly weightless');
    ok(C.tokenWeight('QNX') > 0.9, 'acronyms are kept');
    ok(C.tokenWeight('—') < 0.2, 'punctuation carries nothing');
  });

  test('a Korean particle weighs less than its stem', function () {
    ok(C.tokenWeight('가중치는') < C.tokenWeight('가중치'), 'the ending fades before the stem');
    ok(C.tokenWeight('가중치') > C.tokenWeight('그리고'), 'a content word outlasts a conjunction');
  });

  test('tokenInk is 100 at full ink, 0 at none, and monotonic between', function () {
    eq(C.tokenInk(100, 0.2), 100);
    eq(C.tokenInk(0, 0.9), 0);
    ok(C.tokenInk(70, 0.5) > C.tokenInk(40, 0.5));
    ok(C.tokenInk(40, 0.5) > C.tokenInk(20, 0.5));
  });

  test('important words keep more ink than filler at the same note ink', function () {
    ok(C.tokenInk(45, 0.95) > C.tokenInk(45, 0.2) * 2, 'the gap should be visible, not cosmetic');
    close(C.tokenInk(50, 1), 50, 1e-9);
  });

  test('tokenSpans keeps whitespace and marks faded filler as ghosts', function () {
    var n = note({ body: 'The answer is 42', intervalDays: 1, lastReviewAt: T0 });
    var spans = C.tokenSpans(n, T0 + 2.32 * D);   // ~20% note ink
    var words = spans.filter(function (s) { return !s.space; });
    var ghosts = words.filter(function (s) { return s.ghost; });
    eq(ghosts.length, 2, 'the two function words should be ghosts here');
    eq(ghosts[0].text, 'The');
    eq(ghosts[1].text, 'is');
    ok(spans.some(function (s) { return s.space; }), 'spaces are preserved so the sentence keeps its shape');
  });

  test('more words ghost as ink drops, none at full ink', function () {
    var n = note({ body: 'Pickling salt is 3% of the vegetable weight', intervalDays: 2, lastReviewAt: T0 });
    function ghosts(now) {
      return C.tokenSpans(n, now).filter(function (s) { return s.ghost; }).length;
    }
    eq(ghosts(T0), 0);
    ok(ghosts(T0 + 5 * D) > 0);
    ok(ghosts(T0 + 9 * D) >= ghosts(T0 + 5 * D));
  });

  test('survivalOrder puts the numbers and nouns first', function () {
    var order = C.survivalOrder('Pickling salt: 3% by weight of the vegetables');
    eq(order[0].word, '3%'.replace('%', ''), 'the digit token should survive longest');
    ok(order[0].weight > order[order.length - 1].weight);
    eq(C.survivalOrder('   ').length, 0);
  });

  /* ---------------- association ---------------- */

  test('linksIn finds titles, trims them, and drops duplicates', function () {
    var titles = C.linksIn('Read [[Alpha note]] then [[ Beta ]] and [[Alpha note]].');
    eq(titles.length, 2);
    eq(titles[0], 'Alpha note');
    eq(titles[1], 'Beta');
    eq(C.linksIn('no links here').length, 0);
    eq(C.linksIn(null).length, 0);
  });

  test('plainBody removes the bracket syntax for reading', function () {
    eq(C.plainBody({ body: 'see [[Alpha note]] for more' }), 'see Alpha note for more');
  });

  test('linkGraph resolves titles case-insensitively', function () {
    var notes = [note({ id: 'a', title: 'Alpha note' }), note({ id: 'b', title: 'Beta', body: 'x [[alpha NOTE]]' })];
    var graph = C.linkGraph(notes);
    eq(graph.edges.length, 1);
    eq(graph.edges[0].from, 'b');
    eq(graph.edges[0].to, 'a');
    eq(graph.neighbours.b[0], 'a');
  });

  test('linkGraph reports titles no note answers to', function () {
    var notes = [note({ id: 'a', title: 'Alpha', body: '[[Ghost note]]' })];
    var graph = C.linkGraph(notes);
    eq(graph.edges.length, 0);
    eq(graph.unresolved.length, 1);
    eq(graph.unresolved[0].title, 'Ghost note');
  });

  test('a mutual link is stronger than a one-way mention', function () {
    var notes = [
      note({ id: 'a', title: 'A', body: '[[B]]' }),
      note({ id: 'b', title: 'B', body: '[[A]]' }),
      note({ id: 'c', title: 'C', body: '[[A]]' })
    ];
    var graph = C.linkGraph(notes);
    var ab = graph.edges.filter(function (e) { return e.from === 'a' && e.to === 'b'; })[0];
    var ca = graph.edges.filter(function (e) { return e.from === 'c' && e.to === 'a'; })[0];
    eq(ab.strength, 1);
    eq(ca.strength, 0.6);
    eq(C.degreeOf(notes, 'a'), 2);
  });

  test('activationOf is zero without a recall and decays in about a day', function () {
    eq(C.activationOf(note({ activation: 0 }), T0), 0);
    var boosted = note({ activation: 1, activatedAt: T0 });
    close(C.activationOf(boosted, T0), C.ACTIVATION_CAP, 1e-9);
    close(C.activationOf(boosted, T0 + C.ACTIVATION_HALF_LIFE * D), C.ACTIVATION_CAP / 2, 1e-9);
    ok(C.activationOf(boosted, T0 + 3 * D) < 5, 'borrowed ink should be gone in days, not weeks');
  });

  test('strength adds borrowed ink but never exceeds 100', function () {
    var n = note({ lastReviewAt: T0, intervalDays: 1, activation: 1, activatedAt: T0 });
    close(C.strength(n, T0), 100, 1e-9);
    close(C.baseStrength(n, T0), 100, 1e-9);
    var dead = note({ lastReviewAt: T0, intervalDays: 1, activation: 1, activatedAt: T0 });
    close(C.strength(dead, T0 + 10 * D) - C.baseStrength(dead, T0 + 10 * D), C.activationOf(dead, T0 + 10 * D), 1e-9);
  });

  test('associate inks only the neighbours of a reviewed note', function () {
    var notes = [
      note({ id: 'a', title: 'A', body: '[[B]]' }),
      note({ id: 'b', title: 'B', body: 'plain', lastReviewAt: T0, intervalDays: 1 }),
      note({ id: 'c', title: 'C', body: 'plain', lastReviewAt: T0, intervalDays: 1 })
    ];
    var now = T0 + 20 * D;
    var before = C.strength(notes[1], now);
    var out = C.associate(notes, 'a', now, 0.3);
    ok(out.changed.length === 1);
    eq(out.changed[0].id, 'b');
    ok(C.strength(out.notes[1], now) > before + 10, 'neighbour should gain ink');
    eq(C.strength(out.notes[2], now), C.strength(notes[2], now), 'unlinked note must not change');
    eq(C.strength(notes[1], now), before, 'the input array must not mutate');
  });

  test('associate on an isolated note changes nothing', function () {
    var notes = [note({ id: 'a', title: 'A', body: 'alone' })];
    eq(C.associate(notes, 'a', T0, 0.3).changed.length, 0);
    eq(C.associate(notes, 'missing', T0, 0.3).changed.length, 0);
  });

  test('repeated boosts stop at the activation ceiling', function () {
    var notes = [
      note({ id: 'a', title: 'A', body: '[[B]]' }),
      note({ id: 'b', title: 'B', body: '[[A]]' })
    ];
    var out = notes;
    for (var i = 0; i < 10; i++) out = C.associate(out, 'a', T0, 0.3).notes;
    var b = out[1];
    ok(b.activation <= 1, 'activation is a 0..1 level, got ' + b.activation);
    ok(C.strength(b, T0) <= 100);
  });

  test('a mutual neighbour borrows a little less than a one-way one', function () {
    var notes = [
      note({ id: 'a', title: 'A', body: '[[B]] [[C]]' }),
      note({ id: 'b', title: 'B', body: '[[A]]' }),
      note({ id: 'c', title: 'C', body: 'plain' })
    ];
    var out = C.associate(notes, 'a', T0 + 30 * D, 0.3);
    var b = out.notes.filter(function (n) { return n.id === 'b'; })[0];
    var c = out.notes.filter(function (n) { return n.id === 'c'; })[0];
    ok(b.activation < c.activation, 'returning a link promises less ink');
  });

  /* ---------------- review plumbing ---------------- */

  test('the time machine cannot rewrite history', function () {
    var notes = [note({ id: 'a' }), note({ id: 'b', body: '[[Note one]]' })];
    var out = C.reviewNote(notes, 'a', true, T0, { offsetDays: 30 });
    eq(out.blocked, 'preview');
    eq(out.notes[0], notes[0], 'the same note objects come back untouched');
    eq(C.mutationGuard(30).allowed, false);
    eq(C.mutationGuard(0).allowed, true);
    eq(C.mutationGuard(undefined).allowed, true);
  });

  test('a review applies, and remembering spreads ink to neighbours', function () {
    var notes = [
      note({ id: 'a', title: 'A', body: '[[B]]' }),
      note({ id: 'b', title: 'B', body: 'plain', lastReviewAt: T0, intervalDays: 1 })
    ];
    var now = T0 + 20 * D;
    var out = C.reviewNote(notes, 'a', true, now, { offsetDays: 0 });
    eq(out.blocked, '');
    eq(out.reviewed.id, 'a');
    eq(out.reviewed.remembered, true);
    ok(out.changed.length === 1 && out.changed[0].id === 'b');
    var a = out.notes[0];
    eq(a.intervalDays, 8);
    eq(a.reviews, 1);
    ok(C.strength(a, now) > 99);
  });

  test('a peek spreads less than a recall', function () {
    function boostFor(remembered) {
      var notes = [
        note({ id: 'a', title: 'A', body: '[[B]]' }),
        note({ id: 'b', title: 'B', body: 'plain', lastReviewAt: T0, intervalDays: 1 })
      ];
      var out = C.reviewNote(notes, 'a', remembered, T0 + 20 * D, { offsetDays: 0 });
      return out.notes[1].activation;
    }
    ok(boostFor(true) > boostFor(false));
  });

  test('reviewing a missing id is refused, not invented', function () {
    var notes = [note({ id: 'a' })];
    var out = C.reviewNote(notes, 'nope', true, T0, { offsetDays: 0 });
    eq(out.blocked, 'missing');
    eq(out.notes.length, 1);
    eq(out.changed.length, 0);
  });

  test('a preview review with no offset flag defaults to real', function () {
    var out = C.reviewNote([note({ id: 'a' })], 'a', false, T0, {});
    eq(out.blocked, '');
    eq(out.notes[0].intervalDays, 2);
  });

  /* ---------------- the map ---------------- */

  test('constellationLayout is deterministic', function () {
    var notes = C.demoNotes(T0);
    var a = JSON.stringify(C.constellationLayout(notes, T0));
    var b = JSON.stringify(C.constellationLayout(notes, T0));
    eq(a, b);
  });

  test('every node sits inside the canvas', function () {
    var layout = C.constellationLayout(C.demoNotes(T0), T0);
    layout.nodes.forEach(function (node) {
      ok(node.x >= 60 && node.x <= layout.width - 60, node.title + ' x out of range: ' + node.x);
      ok(node.y >= 60 && node.y <= layout.height - 60, node.title + ' y out of range: ' + node.y);
      ok(node.radius > 0 && node.radius < 40);
    });
  });

  test('the map draws exactly the links that exist', function () {
    var notes = C.demoNotes(T0);
    var layout = C.constellationLayout(notes, T0);
    var graph = C.linkGraph(notes);
    eq(layout.edges.length, graph.edges.length);
    layout.edges.forEach(function (edge) {
      ok(layout.nodes.some(function (n) { return n.id === edge.from; }));
      ok(layout.nodes.some(function (n) { return n.id === edge.to; }));
      ok(isFinite(edge.x1) && isFinite(edge.y2));
    });
    var byId = {};
    layout.nodes.forEach(function (n) { byId[n.id] = n; });
    eq(byId[layout.edges[0].from].degree >= 1, true);
  });

  test('the map handles one note, no notes, and untagged notes', function () {
    var one = C.constellationLayout([note({ id: 'a', title: 'Solo' })], T0);
    eq(one.nodes.length, 1);
    eq(one.edges.length, 0);
    var none = C.constellationLayout([], T0);
    eq(none.nodes.length, 0);
    eq(none.tags.length, 0);
    var untagged = C.constellationLayout([note({ id: 'a', tag: '' }), note({ id: 'b', tag: '' })], T0);
    eq(untagged.tags[0], 'untagged');
    eq(untagged.nodes[0].x === untagged.nodes[1].x && untagged.nodes[0].y === untagged.nodes[1].y, false);
  });

  test('demo notes contain a real link structure', function () {
    var demo = C.demoNotes(T0);
    eq(demo.length, 7);
    var graph = C.linkGraph(demo);
    ok(graph.edges.length >= 6, 'the demo should show a constellation, got ' + graph.edges.length + ' edges');
    eq(graph.unresolved.length, 0);
    var values = demo.map(function (n) { return C.strength(n, T0); });
    ok(values[0] > 90, 'first demo note should be sharp');
    ok(values[6] < 5, 'last demo note should be nearly gone');
  });

  /* ---------------- import / export ---------------- */

  test('makeNote trims input and refuses empty notes', function () {
    var n = C.makeNote({ title: '  hi  ', body: '  body  ', tag: ' x ' }, T0);
    eq(n.title, 'hi');
    eq(n.body, 'body');
    eq(n.tag, 'x');
    eq(n.lastReviewAt, T0);
    eq(n.activation, 0);
    var threw = false;
    try { C.makeNote({ title: '   ' }, T0); } catch (e) { threw = true; }
    ok(threw, 'empty note should throw');
  });

  test('makeNote uses the body as a fallback title', function () {
    var n = C.makeNote({ body: 'A long first line that becomes the title\nsecond line' }, T0);
    eq(n.title, 'A long first line that becomes the title');
  });

  test('sanitizeNotes keeps good rows and drops junk', function () {
    var out = C.sanitizeNotes([
      { title: 'good', body: 'b', intervalDays: 3, createdAt: 1, lastReviewAt: 2 },
      { title: '', body: '' },
      null,
      'nope',
      { title: 'clamped', intervalDays: 99999 },
      { body: '만료 없는 노트', intervalDays: 'abc' }
    ]);
    eq(out.notes.length, 3);
    eq(out.dropped, 3);
    eq(out.notes[1].intervalDays, C.MAX_INTERVAL);
    eq(out.notes[2].intervalDays, 1);
  });

  test('sanitizeNotes accepts an export envelope and clamps activation', function () {
    var out = C.sanitizeNotes({ version: 1, notes: [{ title: 'x', activation: 9 }] });
    eq(out.notes.length, 1);
    eq(out.notes[0].activation, 1);
    eq(C.sanitizeNotes(null).notes.length, 0);
    eq(C.sanitizeNotes('garbage').notes.length, 0);
  });

  test('a Markdown export round-trips through the parser', function () {
    var notes = C.demoNotes(T0);
    var markdown = C.toMarkdown(notes, T0);
    var parsed = C.fromMarkdown(markdown, T0);
    eq(parsed.error, '');
    eq(parsed.notes.length, notes.length);
    eq(parsed.notes[0].title, notes[0].title);
    eq(parsed.notes[0].intervalDays, notes[0].intervalDays);
    eq(parsed.notes[0].lastReviewAt, notes[0].lastReviewAt);
    eq(parsed.notes[0].tag, notes[0].tag);
    ok(parsed.notes[0].body.indexOf('[[The 20-minute rule') >= 0, 'links survive the round trip');
  });

  test('a Markdown export is readable text, not a data dump', function () {
    var markdown = C.toMarkdown([note({ title: 'Salt', body: 'Weigh it.' })], T0);
    ok(markdown.indexOf('# Faded') === 0);
    ok(markdown.indexOf('## Salt') > 0);
    ok(markdown.indexOf('Weigh it.') > 0);
    ok(markdown.indexOf('[interval: 4]') > 0);
  });

  test('fromMarkdown refuses a file that is not a Faded export', function () {
    eq(C.fromMarkdown('just some text', T0).error, 'no note headings found');
    eq(C.fromMarkdown('', T0).notes.length, 0);
  });

  test('fromMarkdown drops an empty section instead of creating a blank note', function () {
    var text = '# Faded\n\n## \n[tag: x]\n\n\n## Real\n[interval: 3]\n\nbody\n';
    var out = C.fromMarkdown(text, T0);
    eq(out.notes.length, 1);
    eq(out.notes[0].title, 'Real');
    eq(out.notes[0].intervalDays, 3);
  });

  test('an empty export still round-trips to an empty list', function () {
    var markdown = C.toMarkdown([], T0);
    ok(markdown.indexOf('0 notes') > 0);
  });

  test('formatDays is readable at every scale', function () {
    eq(C.formatDays(0.2), '5h');
    eq(C.formatDays(3), '3d');
    eq(C.formatDays(90), '3mo');
    eq(C.formatDays(undefined), '—');
  });

  /* ---------------- long-run scenarios ---------------- */

  test('a full review cycle keeps a well-known note alive for months', function () {
    var n = C.makeNote({ title: 'kept', body: 'b' }, T0);
    var now = T0;
    for (var i = 0; i < 6; i++) {
      now += C.intervalOf(n) * 0.5 * D;     // review at half its interval
      n = C.reviewSuccess(n, now);
    }
    ok(n.intervalDays >= 60, 'six good recalls should reach a long interval, got ' + n.intervalDays);
    ok(C.strength(n, now + 30 * D) > 50, 'should still be readable a month later');
  });

  test('a neglected note cannot be rescued by one late review alone', function () {
    var n = C.makeNote({ title: 'old', body: 'b', intervalDays: 8 }, T0);
    var revived = C.reviewReveal(n, T0 + 100 * D);
    eq(revived.intervalDays, 4, 'a failure should halve, not reset upward');
  });

  test('reviewing one note every day keeps a linked pair readable', function () {
    var notes = [
      C.makeNote({ id: 'a', title: 'A', body: '[[B]]', intervalDays: 1 }, T0),
      C.makeNote({ id: 'b', title: 'B', body: '[[A]]', intervalDays: 1 }, T0)
    ];
    var now = T0;
    for (var day = 1; day <= 20; day++) {
      now = T0 + day * D;
      notes = C.reviewNote(notes, 'a', true, now, { offsetDays: 0 }).notes;
    }
    var b = notes[1];
    ok(C.strength(b, now) > 20, 'the neighbour should be carried by the daily recall, got ' + C.strength(b, now));
    ok(C.baseStrength(b, now) < 1, 'even though its own ink is gone');
  });

  var passed = results.filter(function (r) { return r.ok; }).length;
  var failed = results.length - passed;
  results.forEach(function (r) {
    if (!r.ok) console.log('FAIL ' + r.name + ' — ' + r.error);
  });
  console.log('Faded core tests: ' + passed + '/' + results.length + ' passed' + (failed ? ' (' + failed + ' failed)' : ''));
  if (typeof globalThis !== 'undefined') {
    globalThis.__fadedResults = { passed: passed, failed: failed, total: results.length, results: results };
  }
})();
