/*!
 * Faded — core memory-decay engine
 * Pure functions only: no DOM, no storage, no clock of its own.
 * Every function takes "now" in epoch milliseconds so the same code can be
 * unit-tested and time-travelled in the UI.
 * MIT License.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FadedCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DAY_MS = 86400000;
  var MIN_INTERVAL = 0.25; // days
  var MAX_INTERVAL = 120;  // days
  var BASE_INTERVAL = 1;   // days
  var GROWTH = 2;          // interval doubles on a successful recall
  var SHRINK = 2;          // interval halves when a note had to be revealed

  // Where a note stops being readable at a glance.
  var THRESHOLDS = { sharp: 70, worn: 40, faint: 12 };

  function clamp(value, lo, hi) {
    return Math.min(hi, Math.max(lo, value));
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function intervalOf(note) {
    var raw = note && isFiniteNumber(note.intervalDays) ? note.intervalDays : BASE_INTERVAL;
    return clamp(raw, MIN_INTERVAL, MAX_INTERVAL);
  }

  function daysSince(lastReviewAt, nowMs) {
    if (!isFiniteNumber(lastReviewAt) || !isFiniteNumber(nowMs)) return 0;
    return Math.max(0, (nowMs - lastReviewAt) / DAY_MS);
  }

  /**
   * Remaining "ink" of a note, 0..100.
   * A note loses half of its strength every interval of not being reviewed.
   */
  function strength(note, nowMs) {
    if (!note) return 0;
    var halfLife = intervalOf(note);
    var days = daysSince(note.lastReviewAt, nowMs);
    var s = 100 * Math.pow(0.5, days / halfLife);
    return clamp(s, 0, 100);
  }

  function fadeState(value) {
    if (value >= THRESHOLDS.sharp) return 'sharp';
    if (value >= THRESHOLDS.worn) return 'worn';
    if (value >= THRESHOLDS.faint) return 'faint';
    return 'gone';
  }

  /** Opacity used for the note body, 0.18..1 */
  function opacityFor(value) {
    return 0.18 + 0.82 * clamp(value, 0, 100) / 100;
  }

  /** Blur in px, 0 at full strength, up to 3px when nearly gone. */
  function blurFor(value) {
    var missing = 1 - clamp(value, 0, 100) / 100;
    return Math.round(missing * missing * 30) / 10;
  }

  /**
   * The moment a note falls to 60% strength — the point the app asks for a review.
   * 0.5^(t/halfLife) = 0.6  ->  t = halfLife * log2(1/0.6)
   */
  var DUE_STRENGTH = 60;
  function dueAt(note) {
    var halfLife = intervalOf(note);
    var t = halfLife * (Math.log(1 / (DUE_STRENGTH / 100)) / Math.log(2));
    return (note && isFiniteNumber(note.lastReviewAt) ? note.lastReviewAt : 0) + t * DAY_MS;
  }

  function isDue(note, nowMs) {
    return dueAt(note) <= nowMs;
  }

  function cloneNote(note) {
    return {
      id: note.id,
      title: note.title,
      body: note.body,
      tag: note.tag || '',
      createdAt: note.createdAt,
      lastReviewAt: note.lastReviewAt,
      intervalDays: intervalOf(note),
      reviews: note.reviews || 0,
      streak: note.streak || 0
    };
  }

  /** Successful recall: the note now survives twice as long. */
  function reviewSuccess(note, nowMs) {
    var next = cloneNote(note);
    next.intervalDays = clamp(intervalOf(note) * GROWTH, MIN_INTERVAL, MAX_INTERVAL);
    next.lastReviewAt = nowMs;
    next.reviews = (note.reviews || 0) + 1;
    next.streak = (note.streak || 0) + 1;
    return next;
  }

  /** "I had to look": the note lost its hold, so its interval is halved. */
  function reviewReveal(note, nowMs) {
    var next = cloneNote(note);
    next.intervalDays = clamp(intervalOf(note) / SHRINK, MIN_INTERVAL, MAX_INTERVAL);
    next.lastReviewAt = nowMs;
    next.reviews = (note.reviews || 0) + 1;
    next.streak = 0;
    return next;
  }

  /** Strength a note will have after `days` more days without review. */
  function projectedStrength(note, days) {
    var halfLife = intervalOf(note);
    return clamp(100 * Math.pow(0.5, Math.max(0, days) / halfLife), 0, 100);
  }

  /** Notes that will fall under `threshold` within `days`. */
  function fadingWithin(notes, days, threshold) {
    var limit = isFiniteNumber(threshold) ? threshold : THRESHOLDS.faint;
    return (notes || [])
      .map(function (note) {
        var current = projectedStrength(note, 0);
        var target = projectedStrength(note, days);
        var crossing = null;
        if (current > limit && target <= limit) {
          // solve 100*0.5^(t/h) = limit for t
          var halfLife = intervalOf(note);
          crossing = halfLife * (Math.log(100 / limit) / Math.log(2));
        }
        return { id: note.id, title: note.title, strengthNow: current, strengthThen: target, crossingDay: crossing };
      })
      .filter(function (row) { return row.crossingDay !== null; })
      .sort(function (a, b) { return a.crossingDay - b.crossingDay; });
  }

  /** Weakest first — the order a review session should walk through. */
  function reviewQueue(notes, nowMs) {
    return (notes || [])
      .map(function (note) {
        return { note: note, strength: strength(note, nowMs) };
      })
      .sort(function (a, b) {
        if (b.strength !== a.strength) return a.strength - b.strength;
        return String(a.note.title).localeCompare(String(b.note.title));
      });
  }

  /** 0..100 health score across the collection (mean strength, weighted by nothing). */
  function collectionHealth(notes, nowMs) {
    if (!notes || notes.length === 0) return 100;
    var total = notes.reduce(function (sum, note) { return sum + strength(note, nowMs); }, 0);
    return Math.round(total / notes.length);
  }

  function formatDays(days) {
    if (!isFiniteNumber(days)) return '—';
    if (days < 1) {
      var hours = Math.max(1, Math.round(days * 24));
      return hours + 'h';
    }
    if (days < 60) return Math.round(days) + 'd';
    return Math.round(days / 30) + 'mo';
  }

  function formatInterval(note) {
    return formatDays(intervalOf(note));
  }

  function makeNote(input, nowMs) {
    var title = String((input && input.title) || '').trim();
    var body = String((input && input.body) || '').trim();
    if (!title && !body) throw new Error('A note needs a title or a body');
    return {
      id: (input && input.id) || 'n_' + Math.random().toString(36).slice(2, 10),
      title: title || body.split('\n')[0].slice(0, 60),
      body: body,
      tag: String((input && input.tag) || '').trim().slice(0, 24),
      createdAt: isFiniteNumber(input && input.createdAt) ? input.createdAt : nowMs,
      lastReviewAt: isFiniteNumber(input && input.lastReviewAt) ? input.lastReviewAt : nowMs,
      intervalDays: clamp(isFiniteNumber(input && input.intervalDays) ? input.intervalDays : BASE_INTERVAL, MIN_INTERVAL, MAX_INTERVAL),
      reviews: (input && input.reviews) || 0,
      streak: (input && input.streak) || 0
    };
  }

  /**
   * Validate untrusted JSON (import / localStorage) into notes.
   * Returns { notes, dropped } — never throws.
   */
  function sanitizeNotes(raw) {
    var list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.notes) ? raw.notes : []);
    var notes = [];
    var dropped = 0;
    list.forEach(function (item) {
      if (!item || typeof item !== 'object') { dropped++; return; }
      var title = typeof item.title === 'string' ? item.title.slice(0, 200) : '';
      var body = typeof item.body === 'string' ? item.body.slice(0, 20000) : '';
      if (!title && !body) { dropped++; return; }
      notes.push({
        id: typeof item.id === 'string' && item.id ? item.id.slice(0, 64) : 'n_' + Math.random().toString(36).slice(2, 10),
        title: title,
        body: body,
        tag: typeof item.tag === 'string' ? item.tag.slice(0, 24) : '',
        createdAt: isFiniteNumber(item.createdAt) ? item.createdAt : Date.now(),
        lastReviewAt: isFiniteNumber(item.lastReviewAt) ? item.lastReviewAt : Date.now(),
        intervalDays: clamp(isFiniteNumber(item.intervalDays) ? item.intervalDays : BASE_INTERVAL, MIN_INTERVAL, MAX_INTERVAL),
        reviews: isFiniteNumber(item.reviews) ? Math.max(0, Math.floor(item.reviews)) : 0,
        streak: isFiniteNumber(item.streak) ? Math.max(0, Math.floor(item.streak)) : 0
      });
    });
    return { notes: notes, dropped: dropped };
  }

  /** Seed notes describe themselves; offsets are in days from "now". */
  function demoNotes(nowMs) {
    var seeds = [
      {
        title: 'Why the microkernel survives a driver crash',
        body: 'A driver talks to the kernel through message passing, so a fault stays inside the driver process. The kernel restarts it and the system keeps running. That is the whole argument for a microkernel in one sentence.',
        tag: 'systems', age: 0.2, interval: 9, reviews: 6, streak: 4
      },
      {
        title: 'Pickling salt: 3% by weight, not by volume',
        body: 'Weigh the vegetables, then take 3% of that weight in salt. Volume measurements drift with the cut size, and that is how a batch goes soft.',
        tag: 'kitchen', age: 2, interval: 5, reviews: 3, streak: 2
      },
      {
        title: 'The 20-minute rule for stuck debugging',
        body: 'If twenty minutes pass without a new fact, stop guessing and write down what you know, what you assumed, and the next experiment. Most stuck sessions are an unexamined assumption.',
        tag: 'craft', age: 11, interval: 4, reviews: 2, streak: 0
      },
      {
        title: 'Hangul: ㅅ is shaped like a tooth',
        body: 'The letter ㅅ was drawn from the shape of a tooth (and ㅈ from a bite). Shape-based mnemonics for the consonant block still work after a decade.',
        tag: 'language', age: 34, interval: 2, reviews: 1, streak: 0
      },
      {
        title: 'What a 4.4% withholding tax actually is',
        body: 'Prize money in Korea is withheld at 4.4%: 22% income tax on 80% of the prize, plus 2.2% local tax on that. The receipt you keep should show the gross amount.',
        tag: 'money', age: 70, interval: 1, reviews: 0, streak: 0
      }
    ];
    return seeds.map(function (seed) {
      return makeNote({
        title: seed.title,
        body: seed.body,
        tag: seed.tag,
        createdAt: nowMs - seed.age * DAY_MS,
        lastReviewAt: nowMs - seed.age * DAY_MS,
        intervalDays: seed.interval,
        reviews: seed.reviews,
        streak: seed.streak
      }, nowMs);
    });
  }

  return {
    DAY_MS: DAY_MS,
    MIN_INTERVAL: MIN_INTERVAL,
    MAX_INTERVAL: MAX_INTERVAL,
    BASE_INTERVAL: BASE_INTERVAL,
    GROWTH: GROWTH,
    SHRINK: SHRINK,
    THRESHOLDS: THRESHOLDS,
    DUE_STRENGTH: DUE_STRENGTH,
    strength: strength,
    fadeState: fadeState,
    opacityFor: opacityFor,
    blurFor: blurFor,
    intervalOf: intervalOf,
    daysSince: daysSince,
    dueAt: dueAt,
    isDue: isDue,
    reviewSuccess: reviewSuccess,
    reviewReveal: reviewReveal,
    projectedStrength: projectedStrength,
    fadingWithin: fadingWithin,
    reviewQueue: reviewQueue,
    collectionHealth: collectionHealth,
    formatDays: formatDays,
    formatInterval: formatInterval,
    makeNote: makeNote,
    sanitizeNotes: sanitizeNotes,
    demoNotes: demoNotes
  };
});
