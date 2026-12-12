/*!
 * Faded — core memory-decay engine
 * Pure functions only: no DOM, no storage, no clock of its own.
 * Every function takes "now" in epoch milliseconds so the same code can be
 * unit-tested and time-travelled in the UI.
 *
 * Three ideas live here:
 *   1. decay        — a note's ink halves every half-life it is not reviewed;
 *   2. granularity  — words do not vanish together: filler goes first, the
 *                     nouns and numbers a note exists for hold on longest;
 *   3. association  — recalling a note briefly re-inks the notes linked to it,
 *                     because memories are retrieved through their neighbours.
 *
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

  // Association: a recalled note lends ink to its neighbours, briefly.
  var ACTIVATION_HALF_LIFE = 0.7;   // days — borrowed ink is gone within a day or two
  var ACTIVATION_CAP = 45;          // points a note can borrow at most
  var LINK_BOOST = 0.3;             // activation lent by one review of a neighbour (0..1)
  var LINK_BOOST_BACK = 0.15;       // a mutual link lends a little less in return
  var TOKEN_GHOST_INK = 7;          // a word below this much ink is drawn as a ghost bar

  function clamp(value, lo, hi) {
    return Math.min(hi, Math.max(lo, value));
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function hash(text) {
    var h = 2166137267;
    var s = String(text);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function normalizeTitle(text) {
    return String(text == null ? '' : text).toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function intervalOf(note) {
    var raw = note && isFiniteNumber(note.intervalDays) ? note.intervalDays : BASE_INTERVAL;
    return clamp(raw, MIN_INTERVAL, MAX_INTERVAL);
  }

  function daysSince(lastReviewAt, nowMs) {
    if (!isFiniteNumber(lastReviewAt) || !isFiniteNumber(nowMs)) return 0;
    return Math.max(0, (nowMs - lastReviewAt) / DAY_MS);
  }

  /* ------------------------------------------------------------------ *
   * 1. decay
   * ------------------------------------------------------------------ */

  /** Base ink of a note from its own half-life, 0..100. */
  function baseStrength(note, nowMs) {
    if (!note) return 0;
    var halfLife = intervalOf(note);
    var days = daysSince(note.lastReviewAt, nowMs);
    return clamp(100 * Math.pow(0.5, days / halfLife), 0, 100);
  }

  /** Ink borrowed from a neighbour's recall, 0..ACTIVATION_CAP. */
  function activationOf(note, nowMs) {
    if (!note) return 0;
    var level = isFiniteNumber(note.activation) ? clamp(note.activation, 0, 1) : 0;
    if (level <= 0) return 0;
    var days = daysSince(note.activatedAt, nowMs);
    var decayed = level * Math.pow(0.5, days / ACTIVATION_HALF_LIFE);
    return clamp(decayed * ACTIVATION_CAP, 0, ACTIVATION_CAP);
  }

  /**
   * Remaining "ink" of a note, 0..100.
   * Own ink halves every interval of not being reviewed; borrowed ink decays
   * over ACTIVATION_HALF_LIFE and never lifts a note above 100.
   */
  function strength(note, nowMs) {
    if (!note) return 0;
    return clamp(baseStrength(note, nowMs) + activationOf(note, nowMs), 0, 100);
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
   * Only own ink counts: borrowed ink cannot postpone a review indefinitely.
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
      streak: note.streak || 0,
      activation: isFiniteNumber(note.activation) ? note.activation : 0,
      activatedAt: isFiniteNumber(note.activatedAt) ? note.activatedAt : 0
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

  /** The numbers the header and the report footer show. */
  function stats(notes, nowMs) {
    var list = notes || [];
    var due = 0;
    var quiet = 0;
    var links = 0;
    var weakest = null;
    list.forEach(function (note) {
      var s = strength(note, nowMs);
      if (dueAt(note) <= nowMs) due++;
      if (s < THRESHOLDS.faint) quiet++;
      if (weakest === null || s < weakest.strength) weakest = { id: note.id, title: note.title, strength: s };
    });
    var graph = linkGraph(list);
    links = graph.edges.length;
    var intervals = list.map(intervalOf);
    var avg = intervals.length ? intervals.reduce(function (a, b) { return a + b; }, 0) / intervals.length : 0;
    return {
      count: list.length,
      health: collectionHealth(list, nowMs),
      due: due,
      quiet: quiet,
      links: links,
      averageInterval: avg,
      weakest: weakest
    };
  }

  /* ------------------------------------------------------------------ *
   * 2. granularity — which words hold on longest
   * ------------------------------------------------------------------ */

  // Function words fade first; they carry grammar, not the memory.
  var FUNCTION_WORDS = {
    a: 1, an: 1, the: 1, and: 1, or: 1, but: 1, if: 1, then: 1, than: 1, that: 1,
    this: 1, these: 1, those: 1, of: 1, to: 1, in: 1, on: 1, at: 1, by: 1, for: 1,
    with: 1, from: 1, into: 1, over: 1, under: 1, as: 1, is: 1, are: 1, was: 1,
    were: 1, be: 1, been: 1, being: 1, it: 1, its: 1, you: 1, your: 1, we: 1,
    our: 1, they: 1, their: 1, he: 1, she: 1, his: 1, her: 1, i: 1, my: 1,
    me: 1, us: 1, them: 1, so: 1, not: 1, no: 1, do: 1, does: 1, did: 1,
    has: 1, have: 1, had: 1, will: 1, would: 1, can: 1, could: 1, should: 1,
    may: 1, might: 1, must: 1, just: 1, only: 1, also: 1, very: 1, more: 1,
    most: 1, some: 1, any: 1, all: 1, each: 1, every: 1, there: 1, here: 1,
    when: 1, what: 1, which: 1, who: 1, how: 1, why: 1, because: 1, about: 1,
    up: 1, down: 1, out: 1, still: 1, again: 1, one: 1
  };

  // Korean particles and endings: the part of a word a speaker drops first.
  var KOREAN_PARTICLES = [
    '으로서', '으로써', '에서는', '에게서', '이라고', '라고는', '에서도', '으로는',
    '에서', '에게', '으로', '라고', '하고', '부터', '까지', '보다', '처럼', '마다',
    '조차', '밖에', '이나', '라도', '은', '는', '이', '가', '을', '를', '의', '에',
    '도', '로', '와', '과', '만', '요', '죠', '다', '고', '서'
  ];

  function hasDigit(word) {
    return /[0-9]/.test(word);
  }

  function isPunctuation(word) {
    return /^[^\w\uac00-\ud7a3]+$/.test(word);
  }

  function stripEdgePunctuation(word) {
    return word.replace(/^[^\w\uac00-\ud7a3]+/, '').replace(/[^\w\uac00-\ud7a3]+$/, '');
  }

  /** 0..1 — how strongly a word resists fading. */
  function tokenWeight(rawToken) {
    var word = stripEdgePunctuation(rawToken);
    if (!word) return 0.12;
    if (hasDigit(word)) return 0.98;
    if (/^[A-Z]{2,}$/.test(word)) return 0.95;            // acronyms: QNX, RAM
    if (/^[\uac00-\ud7a3]+$/.test(word)) {
      var stem = word;
      for (var i = 0; i < KOREAN_PARTICLES.length; i++) {
        var particle = KOREAN_PARTICLES[i];
        if (word.length > particle.length + 1 && word.slice(-particle.length) === particle) {
          stem = word.slice(0, -particle.length);
          return clamp(0.42 + 0.08 * Math.min(4, stem.length - 1), 0, 0.7);
        }
      }
      return clamp(0.45 + 0.09 * Math.min(5, word.length - 1), 0, 0.9);
    }
    if (FUNCTION_WORDS[word.toLowerCase()]) return 0.2;
    if (word.length >= 8) return 0.86;
    if (word.length >= 6) return 0.72;
    if (word.length >= 4) return 0.55;
    return 0.36;
  }

  /**
   * Per-word ink. Importance sharpens the decay exponent, so a function word
   * drops away long before a number does, at the same note ink.
   */
  function tokenInk(noteInk, weight) {
    var ink = clamp(noteInk, 0, 100) / 100;
    var w = clamp(isFiniteNumber(weight) ? weight : 0.5, 0, 1);
    var exponent = 1 / (0.4 + 0.6 * w);
    return 100 * Math.pow(ink, exponent);
  }

  /** Split text into words and the whitespace between them, keeping both. */
  function tokenize(text) {
    var source = String(text == null ? '' : text);
    var parts = source.split(/(\s+)/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (!part) continue;
      var space = /^\s+$/.test(part);
      out.push({
        text: part,
        space: space,
        weight: space ? 0 : tokenWeight(part),
        kind: space ? 'space' : (isPunctuation(part) ? 'punct' : 'word')
      });
    }
    return out;
  }

  /**
   * What a note looks like word by word at `nowMs`.
   * `ghost` marks a word with too little ink left to draw: the UI shows a bar
   * of the same width, so the shape of the sentence survives its meaning.
   */
  function tokenSpans(note, nowMs) {
    if (!note) return [];
    var ink = strength(note, nowMs);
    return tokenize(note.body).map(function (token) {
      if (token.space) {
        return { text: token.text, space: true, kind: 'space', weight: 0, ink: 100, ghost: false };
      }
      var value = tokenInk(ink, token.weight);
      var ghost = token.kind === 'word' && value < TOKEN_GHOST_INK && token.text.length > 1;
      return { text: token.text, space: false, kind: token.kind, weight: token.weight, ink: value, ghost: ghost };
    });
  }

  /** Words in order of what survives longest — used by docs and tests. */
  function survivalOrder(text) {
    var seen = {};
    return tokenize(text)
      .filter(function (t) { return !t.space && t.kind === 'word'; })
      .map(function (t) { return { word: stripEdgePunctuation(t.text), weight: t.weight }; })
      .filter(function (row) {
        if (!row.word || seen[row.word]) return false;
        seen[row.word] = true;
        return true;
      })
      .sort(function (a, b) { return b.weight - a.weight; });
  }

  /* ------------------------------------------------------------------ *
   * 3. association — links between notes
   * ------------------------------------------------------------------ */

  var LINK_PATTERN = /\[\[([^\[\]\n]{1,120})\]\]/g;

  /** Titles a note points at, in the order they appear. */
  function linksIn(text) {
    var source = String(text == null ? '' : text);
    var out = [];
    var seen = {};
    var match;
    LINK_PATTERN.lastIndex = 0;
    while ((match = LINK_PATTERN.exec(source)) !== null) {
      var title = match[1].trim();
      var key = normalizeTitle(title);
      if (!key || seen[key]) continue;
      seen[key] = true;
      out.push(title);
    }
    return out;
  }

  /** Body text with the [[ ]] syntax removed, for reading. */
  function plainBody(note) {
    return String((note && note.body) || '').replace(/\[\[([^\[\]\n]{1,120})\]\]/g, '$1');
  }

  /**
   * Resolve every [[Title]] to note ids.
   * Returns edges (both directions are kept, so an edge can be mutual) plus an
   * unresolved list for titles no note answers to.
   */
  function linkGraph(notes) {
    var list = notes || [];
    var byTitle = {};
    list.forEach(function (note) {
      var key = normalizeTitle(note.title);
      if (!key) return;
      if (!byTitle[key]) byTitle[key] = [];
      byTitle[key].push(note.id);
    });
    var edges = [];
    var unresolved = [];
    var neighbours = {};
    var pairs = {};
    list.forEach(function (note) {
      neighbours[note.id] = neighbours[note.id] || [];
      linksIn(note.body).forEach(function (title) {
        var targets = byTitle[normalizeTitle(title)] || [];
        if (targets.length === 0) {
          unresolved.push({ from: note.id, title: title });
          return;
        }
        targets.forEach(function (targetId) {
          if (targetId === note.id) return;
          if (neighbours[note.id].indexOf(targetId) === -1) neighbours[note.id].push(targetId);
          var key = note.id + '\u0000' + targetId;
          if (pairs[key]) return;
          pairs[key] = true;
          edges.push({ from: note.id, to: targetId, strength: 0.6 });
        });
      });
    });
    // A mutual link is a stronger association than a one-way mention.
    edges.forEach(function (edge) {
      if (pairs[edge.to + '\u0000' + edge.from]) edge.strength = 1;
    });
    return { edges: edges, neighbours: neighbours, unresolved: unresolved };
  }

  /** How many distinct notes a note is connected to, in either direction. */
  function degreeOf(notes, id) {
    var graph = linkGraph(notes);
    var seen = {};
    graph.edges.forEach(function (edge) {
      if (edge.from === id) seen[edge.to] = true;
      if (edge.to === id) seen[edge.from] = true;
    });
    return Object.keys(seen).length;
  }

  /**
   * Lend ink to a note's neighbours. Pure: returns a new array.
   * `factor` is the activation added to each neighbour, capped at 1.
   */
  function associate(notes, sourceId, nowMs, factor) {
    var boost = isFiniteNumber(factor) ? factor : LINK_BOOST;
    var graph = linkGraph(notes);
    var targets = graph.neighbours[sourceId] || [];
    if (targets.length === 0) return { notes: (notes || []).slice(), changed: [] };
    var changed = [];
    var next = (notes || []).map(function (note) {
      if (targets.indexOf(note.id) === -1) return note;
      var before = strength(note, nowMs);
      var clone = cloneNote(note);
      var back = false;
      linksIn(note.body).forEach(function (title) {
        var source = null;
        for (var i = 0; i < notes.length; i++) if (notes[i].id === sourceId) source = notes[i];
        if (source && normalizeTitle(source.title) === normalizeTitle(title)) back = true;
      });
      var added = back ? boost * (LINK_BOOST_BACK / LINK_BOOST) : boost;
      clone.activation = clamp((isFiniteNumber(note.activation) ? note.activation : 0) + added, 0, 1);
      clone.activatedAt = nowMs;
      var after = strength(clone, nowMs);
      changed.push({ id: note.id, title: note.title, before: before, after: after, gain: after - before });
      return clone;
    });
    return { notes: next, changed: changed };
  }

  /**
   * The one place a review is applied. A preview (time machine) can never
   * rewrite history: with offsetDays > 0 this returns the input untouched.
   */
  function reviewNote(notes, id, remembered, nowMs, options) {
    var opts = options || {};
    var guard = mutationGuard(opts.offsetDays);
    var list = notes || [];
    if (!guard.allowed) return { notes: list.slice(), changed: [], blocked: guard.reason };
    var index = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) index = i;
    if (index === -1) return { notes: list.slice(), changed: [], blocked: 'missing' };

    var before = strength(list[index], nowMs);
    var updated = remembered ? reviewSuccess(list[index], nowMs) : reviewReveal(list[index], nowMs);
    var next = list.slice();
    next[index] = updated;

    var spread = associate(next, id, nowMs, remembered ? LINK_BOOST : LINK_BOOST * 0.35);
    return {
      notes: spread.notes,
      changed: spread.changed,
      reviewed: { id: id, before: before, after: strength(updated, nowMs), remembered: !!remembered },
      blocked: ''
    };
  }

  /** Can the UI change note state at this preview offset? */
  function mutationGuard(offsetDays) {
    var days = isFiniteNumber(offsetDays) ? offsetDays : 0;
    if (days > 0) return { allowed: false, reason: 'preview' };
    return { allowed: true, reason: '' };
  }

  /* ------------------------------------------------------------------ *
   * 4. the map — positions for the constellation view
   * ------------------------------------------------------------------ */

  /**
   * Deterministic layout: one cluster per tag around a ring, notes orbiting
   * their cluster. No simulation, so the same notes always draw the same map
   * (and the screenshot in the README is reproducible).
   */
  function constellationLayout(notes, nowMs, options) {
    var opts = options || {};
    var width = opts.width || 1000;
    var height = opts.height || 620;
    var list = (notes || []).slice();
    var tags = [];
    var byTag = {};
    list.forEach(function (note) {
      var tag = note.tag || 'untagged';
      if (!byTag[tag]) { byTag[tag] = []; tags.push(tag); }
      byTag[tag].push(note);
    });
    tags.sort();

    var pad = 70;
    var centreX = width / 2;
    var centreY = height / 2;
    var ringX = width / 2 - pad - 40;
    var ringY = height / 2 - pad + 10;

    var positions = {};
    tags.forEach(function (tag, tagIndex) {
      var members = byTag[tag];
      var angle = tags.length === 1 ? -Math.PI / 2 : (2 * Math.PI * tagIndex) / tags.length - Math.PI / 2;
      var cx = tags.length === 1 ? centreX : centreX + Math.cos(angle) * ringX * 0.66;
      var cy = tags.length === 1 ? centreY : centreY + Math.sin(angle) * ringY * 0.66;
      var orbit = members.length <= 1 ? 0 : Math.min(120, 46 + members.length * 22);
      members.forEach(function (note, index) {
        var a = members.length === 1 ? 0 : (2 * Math.PI * index) / members.length - Math.PI / 2;
        var wobble = (hash(note.id) % 100) / 100 - 0.5;
        var x = cx + Math.cos(a) * orbit + wobble * 14;
        var y = cy + Math.sin(a) * orbit + wobble * 10;
        positions[note.id] = {
          x: clamp(x, pad, width - pad),
          y: clamp(y, pad, height - pad)
        };
      });
    });

    var graph = linkGraph(list);
    var degrees = {};
    graph.edges.forEach(function (edge) {
      degrees[edge.from] = degrees[edge.from] || {};
      degrees[edge.to] = degrees[edge.to] || {};
      degrees[edge.from][edge.to] = true;
      degrees[edge.to][edge.from] = true;
    });
    var nodes = list.map(function (note) {
      var s = strength(note, nowMs);
      var interval = intervalOf(note);
      var pos = positions[note.id];
      return {
        id: note.id,
        title: note.title,
        tag: note.tag || 'untagged',
        x: Math.round(pos.x * 10) / 10,
        y: Math.round(pos.y * 10) / 10,
        radius: Math.round((7 + 4.2 * Math.log(1 + interval) / Math.LN2) * 10) / 10,
        ink: Math.round(s * 10) / 10,
        state: fadeState(s),
        intervalDays: interval,
        degree: Object.keys(degrees[note.id] || {}).length,
        quiet: s < THRESHOLDS.faint
      };
    });
    var edges = graph.edges.map(function (edge) {
      return {
        from: edge.from,
        to: edge.to,
        strength: edge.strength,
        mutual: edge.strength >= 1,
        x1: positions[edge.from] ? positions[edge.from].x : 0,
        y1: positions[edge.from] ? positions[edge.from].y : 0,
        x2: positions[edge.to] ? positions[edge.to].x : 0,
        y2: positions[edge.to] ? positions[edge.to].y : 0
      };
    });
    return {
      width: width,
      height: height,
      nodes: nodes,
      edges: edges,
      unresolved: graph.unresolved,
      tags: tags
    };
  }

  /* ------------------------------------------------------------------ *
   * 5. import / export
   * ------------------------------------------------------------------ */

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
      streak: (input && input.streak) || 0,
      activation: isFiniteNumber(input && input.activation) ? clamp(input.activation, 0, 1) : 0,
      activatedAt: isFiniteNumber(input && input.activatedAt) ? input.activatedAt : 0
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
        streak: isFiniteNumber(item.streak) ? Math.max(0, Math.floor(item.streak)) : 0,
        activation: isFiniteNumber(item.activation) ? clamp(item.activation, 0, 1) : 0,
        activatedAt: isFiniteNumber(item.activatedAt) ? item.activatedAt : 0
      });
    });
    return { notes: notes, dropped: dropped };
  }

  /**
   * Markdown export — a file a person can read and keep.
   * One `## Title` section per note, metadata in a small bracket block so the
   * round trip is lossless without making the file look like a data dump.
   */
  function toMarkdown(notes, nowMs) {
    var stamp = isFiniteNumber(nowMs) ? new Date(nowMs).toISOString() : new Date().toISOString();
    var lines = [
      '# Faded — notes that fade unless you use them',
      '',
      '<!-- faded:export v2 · ' + stamp + ' · ' + (notes || []).length + ' notes -->',
      '',
      'Link a note to another by writing its title in double brackets: [[Like this]].',
      ''
    ];
    (notes || []).forEach(function (note) {
      lines.push('## ' + String(note.title).replace(/\n/g, ' '));
      lines.push('[id: ' + note.id + ']  [tag: ' + (note.tag || '') + ']  [interval: ' + intervalOf(note) + ']  [reviews: ' + (note.reviews || 0) + ']  [streak: ' + (note.streak || 0) + ']');
      lines.push('[last-review: ' + new Date(note.lastReviewAt || 0).toISOString() + ']  [created: ' + new Date(note.createdAt || 0).toISOString() + ']');
      if (note.activation) {
        lines.push('[activation: ' + Number(note.activation).toFixed(3) + ']  [activated: ' + new Date(note.activatedAt || 0).toISOString() + ']');
      }
      lines.push('');
      lines.push(String(note.body || '').trim());
      lines.push('');
    });
    return lines.join('\n');
  }

  function parseMeta(line, into) {
    var pattern = /\[([a-z-]+):\s*([^\]]*)\]/g;
    var match;
    while ((match = pattern.exec(line)) !== null) {
      into[match[1]] = match[2].trim();
    }
  }

  function parseDate(value) {
    if (!value) return null;
    var time = Date.parse(value);
    return isFiniteNumber(time) ? time : null;
  }

  /** Parse a Markdown export back into notes. Lenient: bad rows are dropped. */
  function fromMarkdown(text, nowMs) {
    var source = String(text == null ? '' : text);
    if (!/^##[ \t]+/m.test(source)) return { notes: [], dropped: 0, error: 'no note headings found' };
    var chunks = source.split(/^##[ \t]+/m).slice(1);
    var notes = [];
    var dropped = 0;
    var fallback = isFiniteNumber(nowMs) ? nowMs : Date.now();
    chunks.forEach(function (chunk) {
      var rows = chunk.split('\n');
      var title = rows.shift().trim();
      var meta = {};
      var body = [];
      var inBody = false;
      rows.forEach(function (row) {
        if (!inBody && /^\[[a-z-]+:/.test(row.trim())) { parseMeta(row, meta); return; }
        if (!inBody && row.trim() === '') { inBody = true; return; }
        if (inBody) body.push(row);
      });
      var bodyText = body.join('\n').trim();
      if (!title && !bodyText) { dropped++; return; }
      var lastReview = parseDate(meta['last-review']);
      var created = parseDate(meta['created']);
      notes.push(makeNote({
        id: meta.id || undefined,
        title: title,
        body: bodyText,
        tag: meta.tag || '',
        intervalDays: Number(meta.interval),
        reviews: Number(meta.reviews),
        streak: Number(meta.streak),
        activation: Number(meta.activation) || 0,
        activatedAt: parseDate(meta.activated) || 0,
        lastReviewAt: lastReview === null ? fallback : lastReview,
        createdAt: created === null ? fallback : created
      }, fallback));
    });
    return { notes: notes, dropped: dropped, error: '' };
  }

  /** Seed notes describe themselves; offsets are in days from "now". */
  function demoNotes(nowMs) {
    var seeds = [
      {
        title: 'Why the microkernel survives a driver crash',
        body: 'A driver talks to the kernel through message passing, so a fault stays inside the driver process. The kernel restarts it and the system keeps running. That is the whole argument for a microkernel in one sentence. When a board dies at boot, walk the same trace: [[The 20-minute rule for stuck debugging]].',
        tag: 'systems', age: 0.2, interval: 9, reviews: 6, streak: 4
      },
      {
        title: 'The 20-minute rule for stuck debugging',
        body: 'If twenty minutes pass without a new fact, stop guessing and write down what you know, what you assumed, and the next experiment. Most stuck sessions are an unexamined assumption. A driver crash that will not reproduce is usually this, not [[Why the microkernel survives a driver crash]].',
        tag: 'craft', age: 1, interval: 5, reviews: 3, streak: 2
      },
      {
        title: 'Pickling salt: 3% by weight, not by volume',
        body: 'Weigh the vegetables, then take 3% of that weight in salt. Volume measurements drift with the cut size, and that is how a batch goes soft. The same arithmetic, at 2%, is what makes [[Bread: 2% salt, 70% water]] work.',
        tag: 'kitchen', age: 2, interval: 5, reviews: 3, streak: 2
      },
      {
        title: 'Bread: 2% salt, 70% water',
        body: 'Baker\u2019s percentages always refer to the flour weight, never the total. 2% salt, 70% water, 1% instant yeast, and the dough tells you the rest. Salt timing is the part people get wrong; see [[Pickling salt: 3% by weight, not by volume]] for why weighing beats measuring.',
        tag: 'kitchen', age: 9, interval: 3, reviews: 2, streak: 1
      },
      {
        title: 'Hangul: \u3145 is shaped like a tooth',
        body: 'The letter \u3145 was drawn from the shape of a tooth, and \u3148 from a bite. Shape-based mnemonics for the consonant block still work after a decade. The mouth shapes are in [[Hangul: \u3141 is a mouth]].',
        tag: 'language', age: 20, interval: 2, reviews: 2, streak: 0
      },
      {
        title: 'Hangul: \u3141 is a mouth',
        body: '\u3141 is a square drawn around the mouth you make for the sound — the outline survives even when the rest of the word does not. It pairs with [[Hangul: \u3145 is shaped like a tooth]] in the mnemonic set.',
        tag: 'language', age: 34, interval: 1.5, reviews: 1, streak: 0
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
    ACTIVATION_HALF_LIFE: ACTIVATION_HALF_LIFE,
    ACTIVATION_CAP: ACTIVATION_CAP,
    LINK_BOOST: LINK_BOOST,
    TOKEN_GHOST_INK: TOKEN_GHOST_INK,
    strength: strength,
    baseStrength: baseStrength,
    activationOf: activationOf,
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
    stats: stats,
    tokenize: tokenize,
    tokenWeight: tokenWeight,
    tokenInk: tokenInk,
    tokenSpans: tokenSpans,
    survivalOrder: survivalOrder,
    linksIn: linksIn,
    plainBody: plainBody,
    linkGraph: linkGraph,
    degreeOf: degreeOf,
    associate: associate,
    reviewNote: reviewNote,
    mutationGuard: mutationGuard,
    constellationLayout: constellationLayout,
    formatDays: formatDays,
    formatInterval: formatInterval,
    makeNote: makeNote,
    sanitizeNotes: sanitizeNotes,
    toMarkdown: toMarkdown,
    fromMarkdown: fromMarkdown,
    demoNotes: demoNotes
  };
});
