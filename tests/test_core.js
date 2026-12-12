/* Faded — core test suite (plain JS, no framework).
 * Runs in QuickJS via tests/run_tests.py, or in any browser console.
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

  test('makeNote trims input and refuses empty notes', function () {
    var n = C.makeNote({ title: '  hi  ', body: '  body  ', tag: ' x ' }, T0);
    eq(n.title, 'hi');
    eq(n.body, 'body');
    eq(n.tag, 'x');
    eq(n.lastReviewAt, T0);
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

  test('sanitizeNotes accepts an export envelope', function () {
    var out = C.sanitizeNotes({ version: 1, notes: [{ title: 'x' }] });
    eq(out.notes.length, 1);
    eq(C.sanitizeNotes(null).notes.length, 0);
    eq(C.sanitizeNotes('garbage').notes.length, 0);
  });

  test('demo notes load with a spread of strengths', function () {
    var demo = C.demoNotes(T0);
    eq(demo.length, 5);
    var values = demo.map(function (n) { return C.strength(n, T0); });
    ok(values[0] > 90, 'first demo note should be sharp');
    ok(values[4] < 5, 'last demo note should be nearly gone');
  });

  test('formatDays is readable at every scale', function () {
    eq(C.formatDays(0.2), '5h');
    eq(C.formatDays(3), '3d');
    eq(C.formatDays(90), '3mo');
  });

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
