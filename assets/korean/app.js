/* Korean revision: spaced-repetition flashcards.
 * Lessons come from content/korean/lessons/*.yaml (injected as window.KOREAN_LESSONS).
 * Progress lives in this browser's localStorage. */
(function () {
  'use strict';

  var STORE_KEY = 'korean-srs-v1';
  var DAY = 86400000;
  var root = document.getElementById('korean-app');
  var lessons = window.KOREAN_LESSONS || [];
  var insights = window.KOREAN_INSIGHTS || [];

  // ---------- Hangul data ----------
  var HANGUL = [
    ['Consonants', [['ㄱ', 'g / k'], ['ㄴ', 'n'], ['ㄷ', 'd / t'], ['ㄹ', 'r / l'], ['ㅁ', 'm'], ['ㅂ', 'b / p'], ['ㅅ', 's'],
      ['ㅇ', 'silent / ng', 'silent at the start of a syllable, "ng" at the end'], ['ㅈ', 'j'], ['ㅊ', 'ch'], ['ㅋ', 'k'], ['ㅌ', 't'], ['ㅍ', 'p'], ['ㅎ', 'h']]],
    ['Vowels', [['ㅏ', 'a'], ['ㅑ', 'ya'], ['ㅓ', 'eo'], ['ㅕ', 'yeo'], ['ㅗ', 'o'], ['ㅛ', 'yo'], ['ㅜ', 'u'], ['ㅠ', 'yu'], ['ㅡ', 'eu'], ['ㅣ', 'i']]],
    ['Double consonants', [['ㄲ', 'kk'], ['ㄸ', 'tt'], ['ㅃ', 'pp'], ['ㅆ', 'ss'], ['ㅉ', 'jj']]],
    ['Compound vowels', [['ㅐ', 'ae'], ['ㅒ', 'yae'], ['ㅔ', 'e'], ['ㅖ', 'ye'], ['ㅘ', 'wa'], ['ㅙ', 'wae'], ['ㅚ', 'oe'], ['ㅝ', 'wo'], ['ㅞ', 'we'], ['ㅟ', 'wi'], ['ㅢ', 'ui']]]
  ];
  // Unicode syllable block = 0xAC00 + (initial * 21 + vowel) * 28 + final
  var ROM_INITIAL = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
  var ROM_VOWEL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
  var SIMPLE_FINALS = [[1, 'k'], [4, 'n'], [8, 'l'], [16, 'm'], [17, 'p'], [21, 'ng']];
  var BASIC_INITIALS = [0, 2, 3, 5, 6, 7, 9, 11, 12, 14, 15, 16, 17, 18];
  var BASIC_VOWELS = [0, 2, 4, 6, 8, 12, 13, 17, 18, 20];

  // ---------- State ----------
  var state = load();
  function load() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { /* start fresh */ }
    s.cards = s.cards || {};
    s.settings = Object.assign({ newPerDay: 10, hangul: true, hangulPerDay: 5, shuffle: true, vocabDir: 'ko' }, s.settings);
    s.newLog = s.newLog || {};
    s.qfMiss = s.qfMiss || {};   // quick-fire misses: word -> { en, group, n, row }
    s.picked = s.picked || {};   // card ids Jalyn chose for "My list"
    return s;
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }
  function today() {
    var d = new Date(); d.setHours(0, 0, 0, 0); return d;
  }
  function dayKey() {
    var d = today(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function newLog() {
    if (state.newLog.day !== dayKey()) state.newLog = { day: dayKey(), lesson: 0, hangul: 0 };
    return state.newLog;
  }

  // A lesson is upcoming (kept out of new cards) if flagged, or if its date is in the future.
  function isoToday() {
    var d = today();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function isScheduled(L) {
    if (L.upcoming) return false;
    if (!L.date) return true;
    // `date` may carry a time ("2026-12-11 14:00"): the unit then starts at that time on this device's clock.
    var d = String(L.date).replace('T', ' '), n = new Date();
    if (d.length <= 10) return d <= isoToday();
    return d.slice(0, 16) <= isoToday() + ' ' + ('0' + n.getHours()).slice(-2) + ':' + ('0' + n.getMinutes()).slice(-2);
  }
  // "Start this unit now" on an upcoming unit unlocks it on this device.
  function isActive(L) {
    return isScheduled(L) || !!(state.settings.unlocked || {})[L.id];
  }

  function unitActive(n) {
    var prefix = ('0' + n).slice(-2) + '-';
    return lessons.some(function (L) { return L.id.indexOf(prefix) === 0 && isActive(L); });
  }

  // ---------- Cards ----------
  // Verbs are met in class as 먹어요, not 먹다. A grammar point flagged `meaning_cards`
  // lends its forms to the vocabulary: dictionary form -> 요 form, once that unit is active.
  function yoForms() {
    var map = {};
    // Unit 7's own past and -(으)ㄹ까요 forms, once that unit is active.
    var past = {}, kka = {}, seyo = {}, pastOn = false, kkaOn = false, seyoOn = false;
    lessons.forEach(function (L) {
      if (!isActive(L)) return;
      (L.grammar || []).forEach(function (g) {
        var isPast = /았어요/.test(g.pattern), isKka = /ㄹ까요/.test(g.pattern), isSeyo = /\(으\)세요/.test(g.pattern);
        if (isPast) pastOn = true;
        if (isKka) kkaOn = true;
        if (isSeyo) seyoOn = true;
        (g.forms || []).forEach(function (f) { if (isPast) past[f.from] = f.to; else if (isKka) kka[f.from] = f.to; else if (isSeyo) seyo[f.from] = f.to; });
      });
    });
    lessons.forEach(function (L) {
      if (!isActive(L)) return;
      (L.grammar || []).forEach(function (g) {
        if (g.meaning_cards) (g.forms || []).forEach(function (f) { map[f.from] = f.to; });
      });
    });
    return map;
  }
  // How a word is said when its batchim changes the sound: 먹어요 -> 머거요.
  var soundOf = {};
  lessons.forEach(function (L) {
    (L.vocab || []).concat(L.chunks || []).forEach(function (v) { if (v.sound) soundOf[v.ko] = v.sound; });
    (L.grammar || []).forEach(function (g) {
      (g.forms || []).forEach(function (f) {
        if (f.sound) soundOf[f.to] = f.sound;
        if (f.from_sound) soundOf[f.from] = f.from_sound;
      });
    });
  });
  function soundLine(text) {
    return soundOf[text] ? h('div', { class: 'k-sound' }, 'sounds like ', ko('b', null, soundOf[text])) : null;
  }
  function isVerbWord(ko) { return ko.length > 1 && ko.slice(-1) === '다'; }
  function buildCards() {
    var cards = [], yo = yoForms(), meaningOf = {};
    lessons.forEach(function (L) {
      (L.vocab || []).forEach(function (v) { if (!(v.ko in meaningOf)) meaningOf[v.ko] = v.en; });
    });
    function vnote(v) {
      return [v.note, yo[v.ko] ? '요 form: ' + yo[v.ko] + (soundOf[yo[v.ko]] ? ' (sounds like ' + soundOf[yo[v.ko]] + ')' : '') : null].filter(Boolean).join(' · ') || undefined;
    }
    lessons.forEach(function (L) {
      var base = { deck: 'lesson', lessonId: L.id, lessonTitle: L.title || L.id, active: isActive(L) };
      var vocab = L.vocab || [], grammar = L.grammar || [];
      function add(c) { cards.push(Object.assign({}, base, c)); }
      // Two words spelled the same in one unit (이 "this" / 이 "2") need distinct card ids.
      var firstEn = {};
      function vid(v) {
        if (!(v.ko in firstEn)) firstEn[v.ko] = v.en;
        return L.id + '|v|' + v.ko + (firstEn[v.ko] === v.en ? '' : '#' + v.en);
      }
      // One card per word by default (settings.vocabDir: 'ko' Korean first, 'en' English first, 'both').
      var dir = state.settings.vocabDir, said = {};
      (L.dialogues || []).forEach(function (d) { said[d.q] = said[d.a] = true; });
      if (dir !== 'en') vocab.forEach(function (v) {
        add({ id: vid(v) + '|r', tag: 'Vocab', verb: isVerbWord(v.ko), front: v.ko, frontKo: true, back: v.en, note: vnote(v), say: v.ko });
      });
      // Conversations: see or hear the line, answer aloud, then check against the model reply.
      (L.dialogues || []).forEach(function (d) {
        add({ id: L.id + '|d|' + d.q + '|' + d.cue, tag: 'Reply', front: d.q, frontKo: true, sub: 'Answer: ' + d.cue,
          prompt: 'Say it aloud.', back: d.a, backKo: true, note: d.en, say: d.q, sayBack: d.a,
          built: [{ label: 'Question', ko: d.q, parts: d.q_parts, lit: d.q_lit }, { label: 'Answer', ko: d.a, parts: d.a_parts, lit: d.a_lit }] });
      });
      // Verb chunks: a verb with a noun it goes with. English first, say the Korean. Sets of six.
      (L.chunks || []).forEach(function (c, i) {
        add({ id: L.id + '|k|' + c.ko, tag: 'Chunk', set: Math.floor(i / 6) + 1, front: c.en, prompt: 'Say it in Korean.',
          back: c.ko, backKo: true, say: c.ko, built: [c] });
      });
      // Joining drill: two sentences on the front, the one-sentence version on the back.
      (L.joins || []).forEach(function (j) {
        add({ id: L.id + '|j|' + j.from, tag: 'Join', front: j.from, frontKo: true, long: true, sub: 'Make it ' + (j.cue || 'one sentence'),
          prompt: 'Say it aloud.', back: j.to, backKo: true, note: j.en, say: j.from, sayBack: j.to,
          built: [{ label: 'Two sentences', ko: j.from, parts: j.from_parts, lit: j.from_lit }, { label: 'Joined', ko: j.to, parts: j.to_parts, lit: j.to_lit }] });
      });
      // Conjugated form -> meaning, so verbs are recognised the way they are heard.
      grammar.forEach(function (g) {
        if (!g.meaning_cards) return;
        (g.forms || []).forEach(function (f) {
          if (!meaningOf[f.from]) return;
          // Only where the 요 form no longer looks like the dictionary form (마셔요, 봐요, 해요):
          // otherwise the word's own vocabulary card already covers it.
          if (f.to.indexOf(f.from.slice(0, -1)) === 0) return;
          add({ id: L.id + '|y|' + f.from, tag: 'Verb', verb: true, front: f.to, frontKo: true, back: meaningOf[f.from],
            note: 'dictionary form: ' + f.from, say: f.to });
        });
      });
      grammar.forEach(function (g) {
        add({ id: L.id + '|g|' + g.pattern, tag: 'Grammar', front: g.meaning, prompt: 'Which pattern?', back: g.pattern, backKo: true, note: g.note, examples: g.examples });
        (g.examples || []).forEach(function (ex) {
          // Not when the same sentence is already a fill-in card or a line of a conversation.
          if ((ex.blank && ex.ko.indexOf(ex.blank) >= 0) || said[ex.ko]) return;
          add({ id: L.id + '|e|' + ex.ko, tag: 'Sentence', front: ex.ko, frontKo: true, back: ex.en, note: g.pattern, say: ex.ko, built: [ex] });
        });
      });
      // Conjugation / attachment drills: `forms: [{ from: 가다, to: 가요 }]`.
      grammar.forEach(function (g) {
        (g.forms || []).forEach(function (f) {
          add({ id: L.id + '|f|' + g.pattern + '|' + f.from, tag: 'Form', verb: !!g.meaning_cards, front: f.from, frontKo: true, sayAfter: true,
            sub: '→ ' + (g.forms_prompt || g.pattern), back: f.to, backKo: true, gloss: meaningOf[f.from], note: g.note, say: f.to });
        });
      });
      // Fill-in-the-blank: an example with `blank: 는` hides that part of the sentence.
      grammar.forEach(function (g) {
        (g.examples || []).forEach(function (ex) {
          if (!ex.blank || ex.ko.indexOf(ex.blank) < 0) return;
          add({ id: L.id + '|c|' + ex.ko, tag: 'Fill in', front: ex.ko.replace(ex.blank, '＿＿'), frontKo: true, sub: ex.en,
            back: ex.ko, backKo: true, note: g.pattern + (g.note ? ' — ' + g.note : ''), say: ex.ko, sayAfter: true, built: [ex] });
        });
      });
      if (dir !== 'ko') vocab.forEach(function (v) {
        add({ id: vid(v) + '|p', tag: 'Vocab', kind: 'recall', pairId: dir === 'both' ? vid(v) + '|r' : null, verb: isVerbWord(v.ko), front: v.en, prompt: 'In Korean?', back: v.ko, backKo: true, note: vnote(v), say: v.ko });
      });
    });
    // "Rule" cards from the Big ideas: apply a cross-unit rule and say why.
    insights.forEach(function (I) {
      (I.checks || []).forEach(function (c) {
        cards.push({ id: 'idea|' + I.id + '|' + c.q, deck: 'lesson', tag: 'Rule', ideaId: I.id, active: unitActive(c.unit), paused: !!I.paused,
          front: c.q, back: c.a, backKo: true, note: c.why + ' (' + I.title + ')' });
      });
    });
    if (state.settings.hangul) {
      HANGUL.forEach(function (group) {
        group[1].forEach(function (j) {
          cards.push({ id: 'hangul|' + j[0], deck: 'hangul', tag: 'Hangul', front: j[0], frontKo: true, glyph: true, back: j[1], note: j[2], say: j[0] });
        });
      });
    }
    return cards;
  }

  function isDue(c) { var s = state.cards[c.id]; return s && s.due <= Date.now(); }
  function isNew(c) { return !state.cards[c.id]; }

  // New cards are dealt one kind at a time (vocab, grammar, sentence, form, fill-in, recall,
  // rule) so a day's batch is a mix. Within a kind, earlier units still come first.
  function mixKinds(cards) {
    var groups = {}, order = [], out = [];
    cards.forEach(function (c) {
      var k = c.kind || c.tag;
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(c);
    });
    for (var i = 0; out.length < cards.length; i++) {
      order.forEach(function (k) { if (groups[k][i]) out.push(groups[k][i]); });
    }
    return out;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function reviewQueue() {
    var cards = buildCards(), log = newLog();
    cards = cards.filter(function (c) { return c.deck !== 'lesson' || c.active || !isNew(c); });
    var due = cards.filter(isDue).sort(function (a, b) { return state.cards[a.id].due - state.cards[b.id].due; });
    var fresh = cards.filter(isNew);
    var started = cards.length - fresh.length;
    // A word's English-to-Korean card waits until its Korean-to-English card has been seen.
    var waiting = mixKinds(fresh.filter(function (c) {
      return c.deck === 'lesson' && c.active && !c.paused && (!c.pairId || state.cards[c.pairId]);
    }));
    var newLesson = waiting.slice(0, Math.max(0, state.settings.newPerDay + (log.extra || 0) - log.lesson));
    var newHangul = fresh.filter(function (c) { return c.deck === 'hangul'; })
      .slice(0, Math.max(0, state.settings.hangulPerDay - log.hangul));
    return { due: due, fresh: newLesson.concat(newHangul), total: cards.length, unseen: fresh.length, started: started,
      more: waiting.length - newLesson.length };
  }

  // Simplified SM-2. Grades: 0 again, 1 hard, 2 good, 3 easy. Returns next interval in days.
  function nextInterval(s, grade) {
    if (!s || !s.interval) return [0, 1, 1, 4][grade];
    if (grade === 0) return 0;
    if (grade === 1) return Math.max(1, Math.round(s.interval * 1.2));
    if (grade === 2) return Math.max(s.interval + 1, Math.round(s.interval * s.ease));
    return Math.max(s.interval + 2, Math.round(s.interval * s.ease * 1.3));
  }
  function grade(card, g) {
    var s = state.cards[card.id];
    if (!s) {
      s = state.cards[card.id] = { ease: 2.5, interval: 0, reps: 0, lapses: 0 };
      newLog()[card.deck]++;
    }
    var interval = nextInterval(s, g);
    if (g === 0) { s.lapses++; s.ease = Math.max(1.3, s.ease - 0.2); }
    if (g === 1) s.ease = Math.max(1.3, s.ease - 0.15);
    if (g === 3) s.ease += 0.15;
    s.interval = interval;
    s.reps++;
    if (interval === 0) s.due = Date.now();
    else { var d = today(); d.setDate(d.getDate() + interval); s.due = d.getTime(); }
    save();
  }
  function fmtInterval(days) {
    if (days === 0) return 'again soon';
    if (days < 30) return days + 'd';
    if (days < 365) return Math.round(days / 30) + 'mo';
    return (days / 365).toFixed(1) + 'y';
  }

  // ---------- DOM helpers ----------
  function h(tag, attrs) {
    var el = document.createElement(tag);
    for (var k in attrs || {}) {
      var v = attrs[k];
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, child) {
    if (child == null || child === false) return;
    if (Array.isArray(child)) child.forEach(function (c) { append(el, c); });
    else el.appendChild(child.nodeType ? child : document.createTextNode(String(child)));
  }
  function ko(tag, cls, text) { return h(tag, { class: cls, lang: 'ko' }, text); }

  // ---------- Sentence breakdowns ----------
  // `parts` splits a sentence into segments ({ w, role, gloss }); the roles pick the chip colour.
  var ROLES = ['noun', 'topic', 'subject', 'object', 'place', 'stem', 'ending', 'negation', 'time', 'adverb', 'linker', 'question', 'other'];
  function lettersOnly(t) { return String(t == null ? '' : t).replace(/[^\p{L}\p{N}]/gu, ''); }
  function isLetter(ch) { return /[\p{L}\p{N}]/u.test(ch); }
  function partsFit(sentence, parts) {
    return lettersOnly(sentence) === lettersOnly((parts || []).map(function (p) { return p.w; }).join(''));
  }
  // Chips for one sentence. Segments of the same written word sit together; a new line starts
  // after each full stop or question mark. All text goes in as text nodes.
  function breakdown(sentence, parts, lit) {
    if (!parts || !parts.length) return null;
    var box = h('div', { class: 'k-parts' }), word = null, pos = 0, text = String(sentence || ''), aligned = partsFit(text, parts);
    parts.forEach(function (p) {
      var gap = !word, stop = false;
      if (aligned) {
        while (pos < text.length && !isLetter(text[pos])) { gap = true; if (/[.?!]/.test(text[pos])) stop = true; pos++; }
        pos += lettersOnly(p.w).length;
      } else gap = true;
      if (stop && word) box.appendChild(h('span', { class: 'k-parts-brk' }));
      if (gap) { word = h('span', { class: 'k-word' }); box.appendChild(word); }
      var role = ROLES.indexOf(p.role) >= 0 ? p.role : 'other';
      word.appendChild(h('span', { class: 'k-chip r-' + role, title: role },
        ko('b', null, p.w), h('small', null, p.gloss || '\u00a0')));
    });
    return h('div', { class: 'k-built-one' }, box, lit ? h('div', { class: 'k-lit' }, lit) : null);
  }
  function builtToggle(list) {
    var items = (list || []).filter(function (b) { return b.parts && b.parts.length; });
    if (!items.length) return null;
    return h('details', { class: 'k-built', onclick: function (e) { e.stopPropagation(); } },
      h('summary', null, 'How it\'s built'),
      items.map(function (b) {
        return [b.label && items.length > 1 ? h('div', { class: 'k-built-label' }, b.label) : null, breakdown(b.ko, b.parts, b.lit)];
      }));
  }
  // Warn (in the console) about breakdowns that no longer spell out their sentence.
  (function checkParts() {
    function check(where, sentence, parts) {
      if (!parts) return;
      if (!partsFit(sentence, parts)) console.warn('[korean] parts do not match the sentence in ' + where + ': "' + sentence + '"');
      parts.forEach(function (p) {
        if (ROLES.indexOf(p.role) < 0) console.warn('[korean] unknown role "' + p.role + '" in ' + where + ': "' + sentence + '"');
      });
    }
    lessons.forEach(function (L) {
      (L.dialogues || []).forEach(function (d) { check(L.id, d.q, d.q_parts); check(L.id, d.a, d.a_parts); });
      (L.chunks || []).forEach(function (c) { check(L.id, c.ko, c.parts); });
      (L.joins || []).forEach(function (j) { check(L.id, j.from, j.from_parts); check(L.id, j.to, j.to_parts); });
      (L.grammar || []).forEach(function (g) { (g.examples || []).forEach(function (ex) { check(L.id, ex.ko, ex.parts); }); });
    });
    var tb = window.KOREAN_TRAVEL_BUILT || {};
    Object.keys(tb).forEach(function (k) { check('travel-built', k, tb[k]); });
  })();

  var canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  // Some phones drop an utterance when cancel() comes right before speak(), when no voice is
  // named, or when the utterance is garbage-collected, so: cancel only if something is playing,
  // name the Korean voice once the list has loaded, and keep a reference until it ends.
  var koVoice = null, speechFail = false, lastUtterance = null;
  function findVoice() {
    var vs = canSpeak ? speechSynthesis.getVoices() : [];
    koVoice = vs.filter(function (v) { return /^ko\b/i.test(v.lang.replace('_', '-')); })[0] || null;
  }
  if (canSpeak) {
    findVoice();
    if (speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', findVoice);
  }
  var spokenQueue = [];
  function speakWords(text, rate) {
    var words = String(text).split(/\s+/).filter(Boolean);
    speak(words[0], rate, words.slice(1));
  }
  function speak(text, rate, rest) {
    if (!canSpeak) return;
    if (!koVoice) findVoice();
    var u = new SpeechSynthesisUtterance(text), started = false;
    u.lang = 'ko-KR'; u.rate = rate || 0.85;
    if (koVoice) u.voice = koVoice;
    function failed(yes) { if (speechFail !== yes) { speechFail = yes; if (view === 'numbers' && drillView === 'listen') render(); } }
    u.onstart = function () { started = true; failed(false); };
    u.onend = function () { started = true; };
    u.onerror = function (e) { started = true; if (e.error !== 'canceled' && e.error !== 'interrupted') failed(true); };
    lastUtterance = u; spokenQueue = [u];
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    if (speechSynthesis.paused) speechSynthesis.resume();
    speechSynthesis.speak(u);
    // Word by word: the rest of the sentence is queued behind the first word, one utterance each.
    (rest || []).forEach(function (w) {
      var n = new SpeechSynthesisUtterance(w);
      n.lang = 'ko-KR'; n.rate = u.rate; if (koVoice) n.voice = koVoice;
      spokenQueue.push(n); speechSynthesis.speak(n);
    });
    setTimeout(function () { if (!started && lastUtterance === u) failed(true); }, 2500);
  }
  function speakBtn(text, cls) {
    if (!canSpeak || !text) return null;
    return h('button', { class: cls || 'k-speak', title: 'Listen', 'aria-label': 'Listen',
      onclick: function (e) { e.stopPropagation(); speak(text); } }, '🔊');
  }

  // ---------- App shell ----------
  var view = 'review';
  var session = null; // { queue, done, total, label }
  var drill = { finals: false, syllable: null, revealed: false };

  // The open tab lives in the address (#drills/quick, #grammar/units, #lessons), so a refresh or a
  // bookmark comes back to it and the back button steps through tabs.
  var DRILL_VIEWS = ['verbs', 'vlist', 'listen', 'markers', 'questions', 'numbers', 'dirs', 'quick', 'read', 'sbuild', 'test'];
  var travel = { view: 'phrases', hide: false, open: {} };
  function routeOf() {
    var tab = view === 'numbers' ? 'drills' : view;
    return view === 'review' ? '' : '#' + tab + (view === 'numbers' ? '/' + drillView : view === 'grammar' && grammarView !== 'ideas' ? '/' + grammarView : view === 'travel' && travel.view !== 'phrases' ? '/' + travel.view : '');
  }
  function readRoute() {
    var m = String(location.hash || '').replace(/^#/, '').split('/');
    if (m[0] === 'drills' && m[1] === 'endings') m[0] = 'travel';   // the drill's address before it moved to Travel
    var tab = m[0] === 'drills' ? 'numbers' : m[0];
    if (['lessons', 'grammar', 'numbers', 'hangul', 'travel'].indexOf(tab) < 0) { view = 'review'; return; }
    view = tab;
    if (tab === 'numbers' && DRILL_VIEWS.indexOf(m[1]) >= 0) drillView = m[1];
    if (tab === 'grammar') grammarView = m[1] === 'units' ? 'units' : 'ideas';
    if (tab === 'travel') travel.view = ['verbs', 'till', 'transit', 'signs', 'labels', 'endings', 'addr', 'drill'].indexOf(m[1]) >= 0 ? m[1] : 'phrases';
  }
  window.addEventListener('hashchange', function () {
    if (session || (location.hash || '') === routeOf()) return;
    readRoute(); render(); window.scrollTo(0, 0);
  });
  function render() {
    root.textContent = '';
    if (session) return append(root, renderSession());
    if ((location.hash || '') !== routeOf()) {
      try { if (routeOf()) location.hash = routeOf(); else history.pushState(null, '', location.pathname + location.search); } catch (e) {}
    }
    var tabs = [['review', 'Review'], ['lessons', 'Lessons'], ['grammar', 'Grammar'], ['numbers', 'Drills'], ['hangul', 'Hangul'], ['travel', 'Travel']];
    append(root, h('div', { class: 'k-tabs', role: 'tablist' }, tabs.map(function (t) {
      return h('button', { class: 'k-tab', role: 'tab', 'aria-selected': String(view === t[0]),
        onclick: function () { view = t[0]; render(); } }, t[1]);
    })));
    append(root, { review: renderHome, lessons: renderLessons, grammar: renderGrammarTab, numbers: renderDrills, hangul: renderHangul, travel: renderTravel }[view]());
  }

  function startSession(cards, label) {
    if (!cards.length) return;
    var queue = state.settings.shuffle ? shuffle(cards.slice()) : cards.slice();
    session = { queue: queue, done: 0, total: cards.length, label: label, flipped: false };
    render();
  }

  // ---------- Review home ----------
  // "My list": cards picked by hand, practised on demand. Grades still feed the normal schedule.
  function togglePick(id) { if (state.picked[id]) delete state.picked[id]; else state.picked[id] = 1; save(); }
  var pick = { q: '', lesson: '' };
  function renderMyList() {
    var all = buildCards(), list = h('div', { class: 'k-picks' }), go = h('button', { class: 'k-btn primary' }), clear = h('button', { class: 'k-btn small' }, 'Clear list');
    function mine() { return all.filter(function (c) { return state.picked[c.id]; }); }
    function head() {
      var n = mine().length;
      go.textContent = 'Practise my list (' + n + ')'; go.disabled = !n; clear.hidden = !n;
    }
    go.onclick = function () { startSession(mine(), 'My list'); };
    clear.onclick = function () { if (confirm('Remove every card from My list? Review progress is kept.')) { state.picked = {}; save(); head(); fill(); } };
    function fill() {
      var q = lettersOnly(pick.q).toLowerCase(), found;
      if (!q && !pick.lesson) found = mine();
      else found = all.filter(function (c) {
        return (!pick.lesson || c.lessonId === pick.lesson) &&
          (!q || lettersOnly(c.front + ' ' + c.back + ' ' + c.tag).toLowerCase().indexOf(q) >= 0);
      });
      list.textContent = '';
      if (!found.length) return append(list, h('p', { class: 'k-muted' }, q || pick.lesson ? 'No cards match.' : 'Nothing picked yet. Search or choose a unit, then tap ☆.'));
      found.forEach(function (c) {
        var star = h('button', { class: 'k-btn small k-star' + (state.picked[c.id] ? ' on' : ''), 'aria-label': 'Add to or remove from My list' }, state.picked[c.id] ? '★' : '☆');
        star.onclick = function () {
          togglePick(c.id); star.textContent = state.picked[c.id] ? '★' : '☆'; star.classList.toggle('on', !!state.picked[c.id]); head();
        };
        append(list, h('div', { class: 'k-pick' }, star,
          h('div', null, h('span', { lang: c.frontKo ? 'ko' : null }, c.front), h('span', { class: 'k-muted' }, ' → '), h('span', { lang: c.backKo ? 'ko' : null }, c.back),
            h('small', { class: 'k-muted' }, ' · ' + c.tag))));
      });
      if (q || pick.lesson) append(list, h('p', { class: 'k-muted' }, found.length + ' cards'));
    }
    head(); fill();
    return h('div', { class: 'k-section' },
      h('h2', null, 'My list'),
      h('p', { class: 'k-muted' }, 'Pick your own cards to practise. You can also tap ☆ on any card during a session.'),
      h('div', { class: 'k-row', style: 'margin-bottom:10px' }, go, clear),
      h('input', { class: 'k-search', type: 'search', placeholder: 'Search cards (Korean or English)', value: pick.q, autocomplete: 'off',
        oninput: function (e) { pick.q = e.target.value; fill(); } }),
      h('select', { class: 'k-search', style: 'margin-top:8px', 'aria-label': 'Unit', onchange: function (e) { pick.lesson = e.target.value; fill(); } },
        [h('option', { value: '' }, pick.q ? 'All units' : 'Show: my picked cards')].concat(lessons.map(function (L) {
          return h('option', { value: L.id, selected: pick.lesson === L.id }, L.title);
        }))),
      list);
  }
  function renderHome() {
    var q = reviewQueue();
    var count = q.due.length + q.fresh.length;
    var msg;
    if (count) msg = null;
    else if (q.unseen) msg = 'All done for today. More new cards unlock tomorrow.';
    else if (!q.total) msg = 'No cards yet. Add a lesson file to get started.';
    else msg = 'All caught up. Come back tomorrow.';
    return h('div', null,
      h('div', { class: 'k-stats' },
        h('div', { class: 'k-stat' }, h('b', null, q.due.length), h('span', null, 'due')),
        h('div', { class: 'k-stat' }, h('b', null, q.fresh.length), h('span', null, 'new today')),
        h('div', { class: 'k-stat' }, h('b', null, q.started), h('span', null, 'of ' + q.total + ' started'))),
      count
        ? h('button', { class: 'k-btn primary', onclick: function () { startSession(q.due.concat(q.fresh), 'Review'); } },
          'Start review (' + count + ')')
        : h('p', { class: 'k-muted' }, msg),
      q.more ? h('p', null, h('button', { class: 'k-btn small', onclick: function () {
        var log = newLog(); log.extra = (log.extra || 0) + 10; save(); render();
      } }, 'Add ' + Math.min(10, q.more) + ' more new cards today'),
        h('span', { class: 'k-muted' }, '  ' + q.more + ' waiting')) : null,
      renderMyList(),
      renderSettings());
  }

  function renderSettings() {
    function num(key, label) {
      return h('label', null, label + ' ', h('input', { type: 'number', min: '0', max: '100', value: state.settings[key],
        onchange: function (e) { state.settings[key] = Math.max(0, parseInt(e.target.value, 10) || 0); save(); render(); } }));
    }
    var file = h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var data = JSON.parse(r.result);
          if (!data || typeof data.cards !== 'object') throw new Error('bad file');
          localStorage.setItem(STORE_KEY, JSON.stringify(data)); state = load(); render();
        } catch (err) { alert('That file is not a Korean progress backup.'); }
      };
      r.readAsText(f);
    } });
    return h('details', { class: 'k-section k-settings' },
      h('summary', { class: 'k-muted' }, 'Settings & backup'),
      num('newPerDay', 'New lesson cards per day'),
      h('label', null, 'Vocabulary cards ', h('select', { onchange: function (e) { state.settings.vocabDir = e.target.value; save(); render(); } },
        [['ko', 'Korean → English (one card a word)'], ['en', 'English → Korean (one card a word)'], ['both', 'Both directions (two cards a word)']].map(function (o) {
          return h('option', { value: o[0], selected: state.settings.vocabDir === o[0] }, o[1]);
        }))),
      h('label', null, h('input', { type: 'checkbox', checked: state.settings.shuffle,
        onchange: function (e) { state.settings.shuffle = e.target.checked; save(); } }), ' Shuffle cards in each session'),
      h('label', null, h('input', { type: 'checkbox', checked: state.settings.hangul,
        onchange: function (e) { state.settings.hangul = e.target.checked; save(); render(); } }), ' Include Hangul letters in review'),
      state.settings.hangul ? num('hangulPerDay', 'New Hangul letters per day') : null,
      h('p', { class: 'k-muted' }, 'Progress is saved in this browser only. Export a backup to move it to another device.'),
      h('div', { class: 'k-row' },
        h('button', { class: 'k-btn small', onclick: function () {
          var a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' })),
            download: 'korean-progress-' + dayKey() + '.json' });
          document.body.appendChild(a); a.click(); a.remove();
        } }, 'Export progress'),
        h('button', { class: 'k-btn small', onclick: function () { file.click(); } }, 'Import progress'), file,
        h('button', { class: 'k-btn small', onclick: function () {
          if (confirm('Erase all review progress on this device?')) { localStorage.removeItem(STORE_KEY); state = load(); render(); }
        } }, 'Reset')));
  }

  // ---------- Session ----------
  function renderSession() {
    var s = session, card = s.queue[0];
    var top = h('div', { class: 'k-session-top' },
      h('span', { class: 'k-muted' }, s.label + ' · ' + s.queue.length + ' left'),
      h('span', null,
        card ? h('button', { class: 'k-btn small k-star' + (state.picked[card.id] ? ' on' : ''), title: 'Add to or remove from My list',
          onclick: function () { togglePick(card.id); render(); } }, state.picked[card.id] ? '★ My list' : '☆ My list') : null,
        ' ', h('button', { class: 'k-btn small', onclick: endSession }, 'End')));
    if (!card) {
      return h('div', null, top, h('div', { class: 'k-card', onclick: endSession },
        h('div', { class: 'k-front' }, '잘했어요! 🎉'), h('div', { class: 'k-hint' }, 'Session complete. Tap to finish.')));
    }
    var st = state.cards[card.id];
    var box = h('div', { class: 'k-card', onclick: flip },
      h('span', { class: 'k-card-tag' }, card.tag + (st ? '' : ' · new')),
      speakBtn(s.flipped && card.sayBack ? card.sayBack : card.say && ((card.frontKo && !card.sayAfter) || s.flipped) ? card.say : null),
      h('div', { class: 'k-front' + (card.glyph ? ' glyph' : '') + (card.long ? ' long' : ''), lang: card.frontKo ? 'ko' : null }, card.front),
      card.frontKo ? soundLine(card.front) : null,
      card.sub ? h('div', { class: 'k-note' }, card.sub) : null,
      !s.flipped ? h('div', { class: 'k-hint' }, (card.prompt ? card.prompt + ' ' : '') + 'Tap to reveal') : null,
      s.flipped ? h('div', { class: 'k-back' },
        h('div', { class: 'k-answer', lang: card.backKo ? 'ko' : null }, card.back),
        card.backKo ? soundLine(card.back) : null,
        card.gloss ? h('div', { class: 'k-gloss' }, card.gloss) : null,
        card.note ? h('div', { class: 'k-note' }, card.note) : null,
        builtToggle(card.built),
        card.examples && card.examples.length ? h('div', { class: 'k-examples' }, card.examples.map(function (ex) {
          return [ko('div', null, ex.ko), h('small', null, ex.en)];
        })) : null) : null);
    var names = ['Again', 'Hard', 'Good', 'Easy'], cls = ['again', 'hard', 'good', 'easy'];
    var grades = s.flipped ? h('div', { class: 'k-grades' }, names.map(function (n, g) {
      return h('button', { class: 'k-grade ' + cls[g], onclick: function () { answer(g); } },
        n, h('small', null, fmtInterval(nextInterval(st, g))));
    })) : null;
    return h('div', null, top,
      h('div', { class: 'k-progress' }, h('div', { style: 'width:' + Math.round(100 * s.done / s.total) + '%' })),
      box, grades,
      h('p', { class: 'k-muted', style: 'margin-top:12px' }, 'Keys: space to flip, 1–4 to grade.'));
  }
  function flip() { if (session && session.queue[0] && !session.flipped) { session.flipped = true; render(); } }
  function answer(g) {
    var s = session, card = s.queue.shift();
    grade(card, g);
    if (g === 0) s.queue.splice(Math.min(3, s.queue.length), 0, card); // see it again shortly
    else s.done++;
    s.flipped = false;
    render();
  }
  function endSession() { session = null; render(); }
  document.addEventListener('keydown', function (e) {
    if (!session || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); session.queue[0] ? flip() : endSession(); }
    else if (session.flipped && e.key >= '1' && e.key <= '4') answer(+e.key - 1);
  });

  // ---------- Lessons ----------
  // A grammar point as a card (Jalyn asked for the Lessons content to be easier to take in): number,
  // pattern, meaning, rule, forms as pills, then two examples with the point's own piece (`blank`)
  // highlighted. The other examples fold away.
  function renderGrammar(g, n) {
    function example(ex) {
      return h('div', { class: 'k-ex' },
        h('div', { class: 'k-ex-ko', lang: 'ko' }, ex.blank ? markText(ex.ko, [ex.blank]) : ex.ko, speakBtn(ex.ko, 'k-speak inline')),
        h('small', null, ex.en), breakdown(ex.ko, ex.parts, ex.lit));
    }
    var exs = g.examples || [];
    return h('div', { class: 'k-grammar k-gp' },
      h('div', { class: 'k-step-head' }, n ? h('span', { class: 'k-step-n' }, String(n)) : null, h('b', { class: 'k-gp-pat', lang: 'ko' }, g.pattern)),
      h('div', { class: 'k-gp-mean' }, g.meaning),
      g.note ? h('div', { class: 'k-gp-note' }, g.note) : null,
      (g.forms || []).length ? h('div', { class: 'k-forms', lang: 'ko' }, g.forms.map(function (f) {
        return h('span', null, f.from + ' → ', h('b', null, f.to));
      })) : null,
      exs.length ? h('div', { class: 'k-examples' }, exs.slice(0, 2).map(example),
        exs.length > 2 ? h('details', { class: 'k-more' }, h('summary', null, (exs.length - 2) + ' more example' + (exs.length > 3 ? 's' : '')), exs.slice(2).map(example)) : null) : null);
  }
  function lessonSec(title, count, open, body) {
    return h('details', { class: 'k-sec', open: open }, h('summary', null, title, h('small', null, String(count))), body);
  }
  function renderLesson(L, all, open) {
    var cards = all.filter(function (c) { return c.lessonId === L.id; });
    var seen = cards.filter(function (c) { return !isNew(c); }).length;
    var vocabCards = cards.filter(function (c) { return c.tag === 'Vocab'; });
    var verbCards = cards.filter(function (c) { return c.verb; });
    var yo = yoForms();
    var replyCards = cards.filter(function (c) { return c.tag === 'Reply'; });
    var chunkCards = cards.filter(function (c) { return c.tag === 'Chunk'; });
    var joinCards = cards.filter(function (c) { return c.tag === 'Join'; });
    var chunkSets = [];
    chunkCards.forEach(function (c) { (chunkSets[c.set - 1] = chunkSets[c.set - 1] || []).push(c); });
    var meta = isActive(L) ? seen + '/' + cards.length + ' started'
      : 'upcoming' + (L.date ? ' · starts ' + String(L.date).replace('T', ' ').slice(0, 16) : '');
    return h('details', { class: 'k-lesson', open: open },
      h('summary', null, L.title || L.id, h('small', null, meta)),
      h('div', { class: 'k-lesson-body' },
        h('button', { class: 'k-btn small primary', disabled: !cards.length,
          onclick: function () { startSession(cards, L.title || L.id); } }, 'Practise all ' + cards.length + ' cards'),
        ' ', isScheduled(L) ? null : h('button', { class: 'k-btn small', onclick: function () {
          var u = state.settings.unlocked = state.settings.unlocked || {};
          if (u[L.id]) delete u[L.id]; else u[L.id] = true;
          save(); render();
        } }, isActive(L) ? 'Hold back again' : 'Start this unit now'),
        ' ', vocabCards.length && vocabCards.length < cards.length ? h('button', { class: 'k-btn small',
          onclick: function () { startSession(vocabCards, 'Vocab · ' + (L.title || L.id)); } }, 'Vocab only (' + vocabCards.length + ')') : null,
        ' ', verbCards.length >= 6 ? h('button', { class: 'k-btn small',
          onclick: function () { startSession(verbCards, 'Verbs · ' + (L.title || L.id)); } }, 'Verbs only (' + verbCards.length + ')') : null,
        ' ', replyCards.length ? h('button', { class: 'k-btn small',
          onclick: function () { startSession(replyCards, 'Conversations · ' + (L.title || L.id)); } }, 'Conversations (' + replyCards.length + ')') : null,
        ' ', joinCards.length ? h('button', { class: 'k-btn small',
          onclick: function () { startSession(joinCards, 'Join · ' + (L.title || L.id)); } }, 'Join sentences (' + joinCards.length + ')') : null,
        chunkSets.length ? h('div', { class: 'k-row', style: 'margin-top:4px' }, h('span', { class: 'k-muted' }, 'Verb chunks:'),
          chunkSets.map(function (set, i) {
            return h('button', { class: 'k-btn small', onclick: function () { startSession(set, 'Verb chunks ' + (i + 1) + ' · ' + (L.title || L.id)); } },
              'Set ' + (i + 1) + ' (' + set.length + ')');
          })) : null,
        insights.filter(function (I) { return (I.steps || []).length && (I.units || []).length === 1 && I.units[0] === parseInt(L.id, 10); }).map(function (I) {
          return lessonSec('How the sentences fit together', I.steps.length, true, h('div', { class: 'k-steps-v' }, I.steps.map(renderIdeaStep)));
        }),
        (L.grammar || []).length ? lessonSec('Grammar', L.grammar.length, true, L.grammar.map(function (g, i) { return renderGrammar(g, i + 1); })) : null,
        (L.vocab || []).length ? lessonSec('Vocabulary', L.vocab.length, false, h('table', { class: 'k-table' }, L.vocab.map(function (v) {
          return h('tr', null, ko('td', null, v.ko), h('td', null, v.en, v.note ? h('div', { class: 'k-muted' }, v.note) : null,
              yo[v.ko] ? h('div', { class: 'k-muted', lang: 'ko' }, '→ ' + yo[v.ko] + (soundOf[yo[v.ko]] ? ' [' + soundOf[yo[v.ko]] + ']' : '')) : null),
            h('td', null, speakBtn(v.ko, 'k-btn small')));
        }))) : null,
        (L.chunks || []).length ? lessonSec('Verb chunks', L.chunks.length, false, h('table', { class: 'k-table' }, L.chunks.map(function (c) {
          return h('tr', null, ko('td', null, c.ko), h('td', null, c.en, c.sound ? h('div', { class: 'k-muted', lang: 'ko' }, '[' + c.sound + ']') : null),
            h('td', null, speakBtn(c.ko, 'k-btn small')));
        }))) : null,
        (L.joins || []).length ? lessonSec('Join sentences', L.joins.length, false, h('div', { class: 'k-examples' }, L.joins.map(function (j) {
          return h('div', { class: 'k-chat' }, ko('div', 'k-bub q', j.from), ko('div', 'k-bub a', j.to), h('small', null, j.en));
        }))) : null,
        (L.dialogues || []).length ? lessonSec('Conversations', L.dialogues.length, false, h('div', { class: 'k-examples' }, L.dialogues.map(function (d) {
          return h('div', { class: 'k-chat' }, h('div', { class: 'k-bub q', lang: 'ko' }, d.q, speakBtn(d.q, 'k-speak inline')),
            h('div', { class: 'k-bub a', lang: 'ko' }, d.a, speakBtn(d.a, 'k-speak inline')), h('small', null, d.en),
            d.q_parts || d.a_parts ? h('details', { class: 'k-more k-chat-built' }, h('summary', null, 'How it is built'), breakdown(d.q, d.q_parts, d.q_lit), breakdown(d.a, d.a_parts, d.a_lit)) : null);
        }))) : null));
  }
  function renderLessons() {
    if (!lessons.length) return h('p', { class: 'k-muted' }, 'No lessons yet. Add a YAML file to content/korean/lessons/.');
    var all = buildCards();
    var active = lessons.filter(isActive).reverse(), upcoming = lessons.filter(function (L) { return !isActive(L); });
    return h('div', null,
      active.map(function (L, i) { return renderLesson(L, all, i === 0); }),
      upcoming.length ? [h('p', { class: 'k-muted', style: 'margin:20px 0 8px' },
        'Upcoming units. Their cards stay out of review until the unit starts.'),
        upcoming.map(function (L) { return renderLesson(L, all, false); })] : null);
  }

  // ---------- Grammar: big ideas + per-unit reference ----------
  var grammarQuery = '', grammarView = 'ideas';
  function matches(obj, q) { return !q || JSON.stringify(obj).toLowerCase().indexOf(q) >= 0; }
  // An idea can carry `steps` (Jalyn asked for something easier to take in than paragraphs): numbered
  // cards with a question, its answer with the new piece marked, a one-line note and an optional
  // diagram ("pos": position words around a box, "ways": the four directions).
  function markText(text, marks) {
    var out = [], rest = String(text);
    (marks || []).forEach(function (m) {
      var i = rest.indexOf(m);
      if (i < 0) return;
      if (i) out.push(rest.slice(0, i));
      out.push(h('span', { class: 'k-new' }, m)); rest = rest.slice(i + m.length);
    });
    if (rest) out.push(rest);
    return out;
  }
  function ideaDiagram(kind) {
    function cell(cls, w, en) { return h('div', { class: 'k-pos-c ' + cls }, h('b', { lang: 'ko' }, w), h('span', null, en)); }
    if (kind === 'pos') return h('div', { class: 'k-pos' },
      cell('up', '위', 'on'), cell('back', '뒤', 'behind'), cell('side', '옆', 'beside'),
      h('div', { class: 'k-pos-box' }, h('b', { lang: 'ko' }, '안'), h('span', null, 'inside')),
      cell('front', '앞', 'in front'), cell('down', '아래', 'under'));
    if (kind === 'ways') return h('div', { class: 'k-ways' },
      cell('up', '앞으로', '↑ forward'), cell('side', '왼쪽으로', '← left'), h('div', { class: 'k-ways-me' }, '🧍'),
      cell('right', '오른쪽으로', 'right →'), cell('down', '뒤로', '↓ back'));
    function mk(role, t) { return h('span', { class: 'k-chip r-' + role }, h('b', { lang: 'ko' }, t)); }
    function ask(n, qn, eg, role, t, job) {
      return h('div', { class: 'k-dec-row' },
        h('div', { class: 'k-dec-q' }, h('b', null, n + '. ' + qn), h('span', { lang: 'ko' }, eg)),
        h('div', { class: 'k-dec-a' }, h('span', { class: 'k-dec-yes' }, 'yes →'), mk(role, t), h('small', null, job)));
    }
    if (kind === 'pick') return h('div', { class: 'k-dec' },
      ask(1, 'Does the verb do something to this noun?', '먹어요 · 마셔요 · 사요 · 읽어요 · 봐요 · 만나요 · 공부해요 · 좋아해요', 'object', '을/를', 'the thing it lands on'),
      h('div', { class: 'k-dec-no' }, 'no ↓'),
      ask(2, 'Is the verb “there is / there isn’t” or a describing word, and this is the thing?', '있어요 · 없어요 · 맛있어요 · 비싸요 · 복잡해요', 'subject', '이/가', 'the thing that exists or is like that'),
      h('div', { class: 'k-dec-no' }, 'no ↓'),
      ask(3, 'Is it who or what the sentence is about?', '저는 … · 애니 씨는 … · 이거는 …예요', 'topic', '은/는', 'as for …'));
    if (kind === 'where') return h('div', { class: 'k-dec' },
      ask(1, 'Is the verb “it is there”?', '있어요 · 없어요', 'place', '에', 'a pin: where it sits'),
      h('div', { class: 'k-dec-no' }, 'no ↓'),
      ask(2, 'Is the verb “move”, and the word a direction?', '가세요 · 오세요 + 왼쪽 · 오른쪽 · 앞 · 뒤 · 이쪽', 'place', '(으)로', 'an arrow: which way'),
      h('div', { class: 'k-dec-no' }, 'no ↓'),
      ask(3, 'Is the verb “go / come”, and the word a real place?', '가요 · 와요 + 학교 · 집 · 식당', 'place', '에', 'a pin: where you arrive'));
    if (kind === 'doors') {
      var door = function (n, name, ask, ends, eg) {
        return h('div', { class: 'k-dec-row k-door d' + n },
          h('div', { class: 'k-dec-q' }, h('b', null, 'Door ' + n + ': ' + name), h('span', null, ask)),
          h('div', { class: 'k-door-ends', lang: 'ko' }, ends.map(function (e) { return h('span', null, h('b', null, e[0]), h('small', null, e[1])); })),
          h('div', { class: 'k-door-eg', lang: 'ko' }, eg));
      };
      return h('div', { class: 'k-dec' },
        door(1, 'stick it on', 'Asks nothing.', [['-고 있어요', 'is …ing'], ['-지만', '… but'], ['-지요?', '…, right?']], '읽고 있어요 · 가고 있어요'),
        door(2, 'batchim?', 'Batchim → add 으 first.', [['-(으)세요', 'please do'], ['-(으)ㄹ까요?', 'shall we?']], '읽으세요 · 가세요'),
        door(3, '아 or 어?', 'Last vowel ㅏ / ㅗ → 아, else 어, 하다 → 해.', [['-아요/어요', 'now'], ['-았어요/었어요', 'past'], ['-아/어 주세요', 'please, for me']], '읽어요 · 가요'));
    }
    if (kind === 'shapes') return h('div', { class: 'k-shapes' },
      h('span'), h('small', null, 'after a batchim'), h('small', null, 'after a vowel'),
      h('small', null, 'as for …'), mk('topic', '볼펜은'), mk('topic', '저는'),
      h('small', null, 'exists / is like'), mk('subject', '우산이'), mk('subject', '시계가'),
      h('small', null, 'acted on'), mk('object', '밥을'), mk('object', '커피를'));
    return null;
  }
  // Word-by-word chips for a step's answer, when a lesson has that exact sentence broken down.
  var partsOf = {};
  lessons.forEach(function (L) {
    (L.dialogues || []).forEach(function (d) { if (d.q_parts) partsOf[d.q] = [d.q_parts, d.q_lit]; if (d.a_parts) partsOf[d.a] = [d.a_parts, d.a_lit]; });
    (L.grammar || []).forEach(function (g) { (g.examples || []).forEach(function (ex) { if (ex.parts) partsOf[ex.ko] = [ex.parts, ex.lit]; }); });
  });
  var openIdea = null;
  function renderIdeaStep(st, i) {
    var built = st.a && partsOf[st.a];
    return h('div', { class: 'k-step' },
      h('div', { class: 'k-step-head' }, h('span', { class: 'k-step-n' }, String(i + 1)), h('span', { class: 'k-step-t' }, st.title), speakBtn([st.q, st.a].filter(Boolean).join(' '))),
      st.q ? h('div', { class: 'k-step-q', lang: 'ko' }, markText(st.q, st.mark)) : null,
      st.a ? h('div', { class: 'k-step-a', lang: 'ko' }, markText(st.a, st.mark)) : null,
      st.en ? h('div', { class: 'k-step-en' }, st.en) : null,
      built ? h('div', { class: 'k-step-built' }, breakdown(st.a, built[0], built[1])) : null,
      st.diagram ? ideaDiagram(st.diagram) : null,
      st.new ? h('div', { class: 'k-step-new' }, h('b', null, 'New: '), st.new) : null,
      st.note ? h('div', { class: 'k-step-note' }, st.note) : null);
  }
  function renderInsight(I, all) {
    var cards = all.filter(function (c) { return c.ideaId === I.id; });
    var ready = cards.filter(function (c) { return c.active; });
    var box = h('details', { class: 'k-lesson k-idea' },
      h('summary', null, I.title, h('div', { class: 'k-idea-sum' }, I.summary)),
      h('div', { class: 'k-lesson-body' },
        (I.steps || []).length ? h('div', { class: 'k-steps-v' }, I.steps.map(renderIdeaStep)) : null,
        (I.steps || []).length && (I.why || []).length
          ? h('details', { class: 'k-more' }, h('summary', null, 'The long version'), I.why.map(function (p) { return h('p', null, p); }))
          : (I.why || []).map(function (p) { return h('p', null, p); }),
        I.table ? h('div', { class: 'k-scroll' }, h('table', { class: 'k-itable' },
          h('tr', null, I.table.head.map(function (c) { return h('th', null, c); })),
          I.table.rows.map(function (r) { return h('tr', null, r.map(function (c) { return h('td', null, c); })); }))) : null,
        (I.watch || []).length ? [h('h3', null, 'Watch out'), h('ul', null, I.watch.map(function (w) { return h('li', null, w); }))] : null,
        h('div', { class: 'k-row', style: 'margin-top:14px' },
          ready.length ? h('button', { class: 'k-btn small primary',
            onclick: function () { startSession(ready, I.title); } }, 'Test this idea (' + ready.length + ')') : null,
          I.id === 'question-words' ? h('button', { class: 'k-btn small', onclick: function () {
            view = 'numbers'; drillView = 'questions'; qDrill.mode = 'ear'; qDrill.queue = []; qDrill.q = null; qDrill.right = qDrill.total = 0; render(); window.scrollTo(0, 0);
          } }, '🔊 Drill these by ear') : null,
          h('span', { class: 'k-muted' }, 'Units ' + (I.units || []).join(', ') +
            (I.paused ? ' · on hold: not in daily review yet' : '') +
            (ready.length < cards.length ? ' · ' + (cards.length - ready.length) + ' more cards unlock with later units' : '')))));    if (openIdea === I.id) { box.open = true; openIdea = null; }
    return box;
  }
  function renderGrammarTab() {
    var list = h('div'), all = buildCards();
    function fill() {
      list.textContent = '';
      var q = grammarQuery.trim().toLowerCase(), any = false;
      if (grammarView === 'ideas') {
        insights.forEach(function (I) { if (matches(I, q)) { any = true; append(list, renderInsight(I, all)); } });
      } else {
        lessons.forEach(function (L) {
          var hits = (L.grammar || []).filter(function (g) { return matches(g, q); });
          if (!hits.length) return;
          any = true;
          append(list, h('div', { class: 'k-section' },
            h('h2', null, L.title || L.id, isActive(L) ? null : h('small', { class: 'k-muted' }, ' · upcoming')),
            hits.map(function (g) { return renderGrammar(g); })));
        });
      }
      if (!any) append(list, h('p', { class: 'k-muted' }, 'Nothing matches.'));
    }
    fill();
    function pill(id, label) {
      return h('button', { class: 'k-btn small' + (grammarView === id ? ' primary' : ''),
        onclick: function () { grammarView = id; render(); } }, label);
    }
    return h('div', null,
      h('div', { class: 'k-row', style: 'margin-bottom:10px' }, pill('ideas', 'Big ideas'), pill('units', 'By unit')),
      h('p', { class: 'k-muted', style: 'margin-bottom:10px' }, grammarView === 'ideas'
        ? 'The patterns behind the rules, across units. Tap one to see why it works.'
        : 'Each unit\'s grammar points as the textbook lists them.'),
      h('input', { class: 'k-search', type: 'search', placeholder: 'Search (Korean or English)', value: grammarQuery,
        'aria-label': 'Search grammar', oninput: function (e) { grammarQuery = e.target.value; fill(); } }),
      h('div', { style: 'margin-top:14px' }, list));
  }

  // ---------- Verb drill ----------
  // Changes each verb of the 아요/어요 list (the grammar point with `meaning_cards`) into the
  // 요 form, back to the dictionary form, the 안 form and the -지만 form, and explains each
  // step on the back. The answer always comes from the lesson file; the steps are only shown
  // when the rule worked out here reproduces that answer.
  var VOWELS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  function jamo(ch) { var c = ch.charCodeAt(0) - 0xAC00; return { i: Math.floor(c / 588), v: Math.floor(c / 28) % 21, f: c % 28 }; }
  function syll(i, v, f) { return String.fromCharCode(0xAC00 + (i * 21 + v) * 28 + f); }
  var MERGE = { 0: 0, 8: 9, 13: 14, 20: 6 };   // ㅏ+아=ㅏ, ㅗ+아=ㅘ, ㅜ+어=ㅝ, ㅣ+어=ㅕ
  function analyse(from, to) {
    var stem = from.slice(0, -1), last = stem.slice(-1), a = { stem: stem, group: 'other' };
    if (!/^[가-힣]+다$/.test(from)) return a;
    if (last === '하') { a.group = 'hada'; a.expected = stem.slice(0, -1) + '해요'; }
    else {
      var j = jamo(last);
      a.vowel = VOWELS[j.v]; a.bright = j.v === 0 || j.v === 8; a.ending = a.bright ? '아요' : '어요';
      if (j.f) { a.group = 'add'; a.expected = stem + a.ending; }
      else if (j.v in MERGE) {
        a.group = 'merge'; a.merged = syll(j.i, MERGE[j.v], 0); a.mergedVowel = VOWELS[MERGE[j.v]];
        a.expected = stem.slice(0, -1) + a.merged + '요';
      }
    }
    // No batchim and a vowel that does not squeeze together with 어 (쉬다 → 쉬어요): nothing merges.
    if (a.group === 'other' && a.ending && stem + a.ending === to) a.plain = true;
    if (a.expected !== to) a.group = 'other';
    return a;
  }
  function yoSteps(v) {
    var a = v.a, why = 'The last vowel of the stem is ' + a.vowel + (a.bright ? ', so it takes 아요.' : ', which is not ㅏ or ㅗ, so it takes 어요.');
    if (a.group === 'hada') return ['Drop 다: the stem is ' + a.stem + '.', '하 never takes 아요 or 어요. 하다 always becomes 해요, so ' + v.from + ' is ' + v.to + '.'];
    if (a.group === 'add') return ['Drop 다: the stem is ' + a.stem + '.', why, 'The stem ends in a batchim, so nothing merges: ' + a.stem + ' + ' + a.ending + ' = ' + v.to + '.'];
    if (a.group === 'merge') return ['Drop 다: the stem is ' + a.stem + '.', why,
      'No batchim, so the two vowels meet and ' + (a.vowel === 'ㅏ' ? 'the two ㅏ fold into one' : a.vowel + ' + ' + a.ending[0] + ' squeeze into ' + a.mergedVowel) +
      ': ' + a.stem + ' + ' + a.ending + ' = ' + v.to + '.'];
    if (a.plain) return ['Drop 다: the stem is ' + a.stem + '.', why, a.vowel + ' and 어 do not squeeze together, so nothing merges: ' + a.stem + ' + ' + a.ending + ' = ' + v.to + '.'];
    return ['Drop 다: the stem is ' + a.stem + '.', 'This one does not follow the simple pattern here, so learn ' + v.to + ' as it is.'];
  }
  function backSteps(v) {
    var a = v.a;
    if (a.group === 'hada') return ['해요 is always 하다 underneath.', 'So ' + v.to + ' is ' + v.from + '.'];
    if (a.group === 'add') return ['Take off ' + a.ending + ': what is left, ' + a.stem + ', is the stem.', 'Add 다: ' + v.from + '.'];
    if (a.group === 'merge') return [a.vowel === 'ㅏ' ? 'The 아 of 아요 has folded into ' + a.merged + ', so just take off 요: the stem is ' + a.stem + '.'
      : a.merged + ' is ' + a.stem.slice(-1) + ' + ' + a.ending[0] + ' squeezed together, so undo the merge: the stem is ' + a.stem + '.', 'Add 다: ' + v.from + '.'];
    if (a.plain) return ['Take off ' + a.ending + ': what is left, ' + a.stem + ', is the stem.', 'Add 다: ' + v.from + '.'];
    return ['Learn this pair as it is: ' + v.to + ' is ' + v.from + '.'];
  }
  var VERB_MODES = {
    en: ['English → 요', function (v) { return { front: '', ask: 'say it in Korean', answer: v.to, steps: yoSteps(v) }; }],
    yo: ['다 → 요', function (v) { return { front: v.from, ask: 'polite present (요 form)', answer: v.to, steps: yoSteps(v) }; }],
    back: ['요 → 다', function (v) { return { front: v.to, ask: 'dictionary form', answer: v.from, steps: backSteps(v) }; }],
    an: ['안', function (v) {
      if (v.neg === false) return null;
      var split = typeof v.neg === 'string';
      return { front: v.to, ask: 'make it negative with 안', answer: split ? v.neg : '안 ' + v.to,
        steps: split ? [v.from + ' is a noun + 하다, so it is really "do ' + v.neg.split(' ')[0] + '".', '안 goes right before the doing: ' + v.neg + '.']
          : ['안 goes directly in front of the verb: 안 ' + v.to + '.'].concat(v.a.group === 'hada' && v.from !== '하다' ? [v.from + ' is one word, not a noun + 하다, so it is not split.'] : []) };
    }],
    jiman: ['지만', function (v) {
      var out = v.a.stem + '지만', wrong = v.to.slice(0, -1) + '지만';
      return { front: v.to, ask: 'add -지만 (… but)', answer: out,
        steps: backSteps(v).slice(0, v.a.group === 'other' && !v.a.plain ? 0 : 1).concat(['지만 sticks straight onto the stem ' + v.a.stem + ': no 아/어 choice and nothing merges.'],
          v.a.group === 'merge' && wrong !== out ? ['Not ' + wrong + ': ' + v.to.slice(0, -1) + ' only exists inside ' + v.to + '.'] : []) };
    }]
  };
  // Past tense (Unit 7): the 요 form with 요 swapped for ㅆ어요. The lesson's own form wins if it differs.
  function pastOfYo(yo) {
    var body = yo.slice(0, -1), last = body.slice(-1);
    if (yo.slice(-1) !== '요' || !/[가-힣]/.test(last)) return null;
    var j = jamo(last);
    return j.f ? null : body.slice(0, -1) + syll(j.i, j.v, 20) + '어요';
  }
  VERB_MODES.past = ['Past', function (v) {
    if (!v.pastOn) return null;
    var rule = pastOfYo(v.to), out = v.past || rule, cut = v.to.slice(0, -1);
    if (!out) return null;
    return { front: v.to, ask: 'past tense (았어요 / 었어요)', answer: out,
      steps: out === rule ? ['Start from the 요 form, ' + v.to + ': the 아/어 choice and any merge are already done in it.',
        'Take off 요, tuck ㅆ under the last syllable and add 어요: ' + cut + ' → ' + out.slice(0, -2) + ' + 어요 = ' + out + '.']
        : ['Learn this one as it is: ' + v.from + ' → ' + out + '.'] };
  }];
  // "Shall we…?" (Unit 7): answers come only from the forms listed under the -(으)ㄹ까요 point.
  // "Shall we…?" (Unit 7) and "Please do" (Unit 3) go on the stem: batchim or no batchim.
  // The rule runs on every action verb of the list; a form the lesson lists wins, and a verb
  // marked `kka: false` / `seyo: false` in the lesson file is left out.
  function stemMode(key, label, ask, suffix, make) {
    VERB_MODES[key] = [label, function (v) {
      if (!v[key + 'On'] || v.kind !== 'verb' || v[key] === false) return null;
      var stem = v.a.stem, j = jamo(stem.slice(-1)), expected = make(stem, j), out = (typeof v[key] === 'string' ? v[key] : expected);
      var bare = out.replace(/\?$/, '');
      return { front: v.from, ask: ask, answer: out,
        steps: ['Drop 다: the stem is ' + stem + '.'].concat(bare !== expected.replace(/\?$/, '') ? ['Learn this one as it is: ' + out]
          : j.f ? ['The stem ends in a batchim, so 으 goes in between: ' + stem + ' + 으' + suffix + ' = ' + out]
            : [key === 'kka' ? 'The stem ends in a vowel, so ㄹ slides in under it: ' + stem + ' + ㄹ까요 = ' + out
              : 'The stem ends in a vowel, so ' + suffix + ' goes straight on: ' + stem + ' + ' + suffix + ' = ' + out],
          ['No 아/어 choice here. The only question is batchim or no batchim.']) };
    }];
  }
  stemMode('kka', 'Shall we', 'shall we…? (-(으)ㄹ까요?)', 'ㄹ까요?', function (stem, j) {
    return j.f ? stem + '을까요?' : stem.slice(0, -1) + syll(j.i, j.v, 8) + '까요?';
  });
  stemMode('seyo', 'Please do', 'please do… (-(으)세요)', '세요', function (stem, j) { return j.f ? stem + '으세요' : stem + '세요'; });
  // Unit 9: -고 있어요 sticks onto the stem; -아/어 주세요 is the 요 form with 요 swapped for 주세요.
  // A form listed under the unit's own grammar point wins.
  VERB_MODES.ing = ['-ing', function (v) {
    if (!v.u9On || v.kind !== 'verb' || v.from === '있다' || v.from === '없다') return null;
    var out = v.ing || v.a.stem + '고 있어요', wrong = v.to.slice(0, -1) + '고 있어요';
    return { front: v.from, ask: 'is doing it now (-고 있어요)', answer: out,
      steps: ['Drop 다: the stem is ' + v.a.stem + '.', 'Door 1: 고 있어요 sticks straight on, no 아/어 and no batchim check: ' + v.a.stem + ' + 고 있어요 = ' + out + '.']
        .concat(v.a.group === 'merge' && wrong !== out ? ['Not ' + wrong + ': ' + v.to.slice(0, -1) + ' only exists inside ' + v.to + '.'] : []) };
  }];
  VERB_MODES.juseyo = ['For me', function (v) {
    if (!v.u9On || v.kind !== 'verb' || ['주다', '자다', '쉬다'].indexOf(v.from) >= 0) return null;   // odd things to ask someone to do for you
    var rule = v.to.slice(0, -1) + ' 주세요', out = v.ju || (v.kka === false ? null : rule);
    if (!out) return null;
    return { front: v.to, ask: 'please do it for me (-아/어 주세요)', answer: out,
      steps: out === rule ? ['Door 3, so start from the 요 form, ' + v.to + ': the 아/어 choice is already made in it.', 'Swap 요 for 주세요: ' + out + '.']
        : ['Learn this one as it is: ' + v.from + ' → ' + out + '.'] };
  }];
  var VERB_GROUPS = [['add', 'Batchim: just add'], ['merge', 'No batchim: merge'], ['hada', '하다 → 해요']];
  var verbDrill = { mode: 'en', focus: 'all', kind: 'all', noun: true, queue: [], q: null, revealed: false, typed: '', right: 0, total: 0 };
  function drillVerbs() {
    var en = {}, list = [];
    lessons.forEach(function (L) { (L.vocab || []).forEach(function (w) { if (!(w.ko in en)) en[w.ko] = w.en; }); });
    // Unit 7's own past and -(으)ㄹ까요 forms, once that unit is active.
    var past = {}, kka = {}, seyo = {}, pastOn = false, kkaOn = false, seyoOn = false, ing = {}, ju = {}, u9On = false;
    lessons.forEach(function (L) {
      if (!isActive(L)) return;
      (L.grammar || []).forEach(function (g) {
        var isPast = /았어요/.test(g.pattern), isKka = /ㄹ까요/.test(g.pattern), isSeyo = /\(으\)세요/.test(g.pattern);
        if (isPast) pastOn = true;
        if (isKka) kkaOn = true;
        if (isSeyo) seyoOn = true;
        if (/고 있다/.test(g.pattern)) { u9On = true; (g.forms || []).forEach(function (f) { ing[f.from] = f.to; }); return; }
        if (/주세요/.test(g.pattern) && /아\/어/.test(g.pattern)) { (g.forms || []).forEach(function (f) { ju[f.from] = f.to; }); return; }
        (g.forms || []).forEach(function (f) { if (isPast) past[f.from] = f.to; else if (isKka) kka[f.from] = f.to; else if (isSeyo) seyo[f.from] = f.to; });
      });
    });
    lessons.forEach(function (L) {
      if (!isActive(L)) return;
      (L.grammar || []).forEach(function (g) {
        if (g.meaning_cards) (g.forms || []).forEach(function (f) {
          // The chunks that end in this verb's 요 form: 커피를 마셔요 -> { pre: '커피를 ', en: 'drink coffee' }.
          var chunks = [];
          lessons.forEach(function (M) {
            (M.chunks || []).forEach(function (c) {
              var cut = c.ko.length - f.to.length;
              if (c.ko.slice(cut) === f.to && (cut === 0 || c.ko[cut - 1] === ' ')) chunks.push({ pre: c.ko.slice(0, cut), ko: c.ko, en: c.en });
            });
          });
          list.push({ from: f.from, to: f.to, neg: f.neg, en: en[f.from], kind: /^(not )?to /.test(String(en[f.from] || 'to ')) ? 'verb' : 'adj', a: analyse(f.from, f.to), chunks: chunks,
            pastOn: pastOn, past: past[f.from], kkaOn: kkaOn, kka: f.kka === false ? false : kka[f.from], seyoOn: seyoOn, seyo: f.seyo === false ? false : seyo[f.from], u9On: u9On, ing: ing[f.from], ju: ju[f.from] });
        });
      });
    });
    return list;
  }
  function nextVerb(verbs) {
    var d = verbDrill;
    if (!d.queue.length) {
      var modes = d.mode === 'mix' ? Object.keys(VERB_MODES).filter(function (m) { return m !== 'en' || d.noun; }) : [d.mode];
      verbs.filter(function (v) { return (d.focus === 'all' || v.a.group === d.focus) && (d.kind === 'all' || v.kind === d.kind); }).forEach(function (v) {
        var m = modes[rand(0, modes.length - 1)], q = VERB_MODES[m][1](v);
        if (!q) return;
        q.en = v.en; q.bare = q.answer;
        var c = d.noun && v.chunks.length ? v.chunks[rand(0, v.chunks.length - 1)] : null;
        if (m === 'en') { if (!c) return; q.front = c.en; q.frontEn = true; q.en = null; q.answer = c.ko; q.bare = c.ko; }
        else if (c && c.pre) { q.front = c.pre + q.front; q.answer = c.pre + q.answer; q.en = c.en; q.noun = c.pre.trim(); }
        d.queue.push(q);
      });
      shuffle(d.queue);
    }
    d.q = d.queue.shift() || null; d.revealed = false; d.typed = '';
  }
  function sameAnswer(a, b) { return lettersOnly(a) === lettersOnly(b); }
  function renderVerbDrill() {
    var d = verbDrill, verbs = drillVerbs();
    if (!verbs.length) return h('p', { class: 'k-muted' }, 'The verb drill starts with Unit 5.');
    if (!d.q) nextVerb(verbs);
    var q = d.q, typed = d.typed.trim(), ok = typed && q && (sameAnswer(typed, q.answer) || sameAnswer(typed, q.bare));
    function reset() { d.queue = []; d.q = null; d.right = d.total = 0; render(); }
    function score(good) {
      d.total++; if (good) d.right++; else d.queue.splice(Math.min(3, d.queue.length), 0, q);   // a miss comes back soon
      nextVerb(verbs); render();
    }
    function reveal() { if (!d.revealed) { d.revealed = true; render(); } }
    var input = h('input', { class: 'k-search k-type', type: 'text', lang: 'ko', placeholder: 'Type it (optional), then Check', value: d.typed,
      autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Your answer',
      oninput: function (e) { d.typed = e.target.value; },
      onkeydown: function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); reveal(); } } });
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Verb changer'),
        h('p', { class: 'k-muted' }, 'Say or type the changed form, then check. The back shows each step. A miss comes back a few verbs later. Not part of daily review.'),
        h('p', null, h('button', { class: 'k-btn small', onclick: function () { view = 'grammar'; grammarView = 'ideas'; grammarQuery = ''; openIdea = 'three-attachments'; render(); var el = document.querySelector('details.k-idea[open]'); if (el) el.scrollIntoView(); } }, 'How verbs work: a stem and three doors →')),
        h('div', { class: 'k-row', style: 'margin-bottom:8px' }, Object.keys(VERB_MODES).filter(function (m) {
          return (m !== 'en' || d.noun) && (m !== 'past' || verbs[0].pastOn) && (m !== 'kka' || verbs[0].kkaOn) && (m !== 'seyo' || verbs[0].seyoOn) && ((m !== 'ing' && m !== 'juseyo') || verbs[0].u9On);
        }).concat(['mix']).map(function (m) {
          return h('button', { class: 'k-btn small' + (d.mode === m ? ' primary' : ''), lang: 'ko',
            onclick: function () { d.mode = m; reset(); } }, m === 'mix' ? 'Mixed' : VERB_MODES[m][0]);
        })),
        h('div', { class: 'k-row', style: 'margin-bottom:8px' }, h('span', { class: 'k-muted' }, 'Words:'),
          [['all', 'All'], ['verb', 'Verbs (to do)'], ['adj', 'Adjectives (to be)']].map(function (g) {
            return h('button', { class: 'k-btn small' + (d.kind === g[0] ? ' primary' : ''),
              onclick: function () { d.kind = g[0]; reset(); } }, g[1]);
          })),
        h('div', { class: 'k-row', style: 'margin-bottom:10px' }, h('span', { class: 'k-muted' }, 'Pattern:'),
          [['all', 'All']].concat(VERB_GROUPS).map(function (g) {
            return h('button', { class: 'k-btn small' + (d.focus === g[0] ? ' primary' : ''), lang: 'ko',
              onclick: function () { d.focus = g[0]; reset(); } }, g[1]);
          })),
        !q ? h('p', { class: 'k-muted' }, 'No verbs in this group for this exercise.') : [
          h('div', { class: 'k-card', onclick: reveal },
            h('span', { class: 'k-card-tag', lang: 'ko' }, q.ask),
            speakBtn(d.revealed ? q.answer : q.frontEn ? null : q.front),
            q.frontEn ? h('div', { class: 'k-front' }, q.front) : ko('div', 'k-front', q.front),
            q.en ? h('div', { class: 'k-note' }, q.en) : null,
            d.revealed ? h('div', { class: 'k-back' },
              typed ? h('div', { class: 'k-typed ' + (ok ? 'ok' : 'no'), lang: 'ko' }, (ok ? '✓ ' : '✗ ') + typed) : null,
              ko('div', 'k-answer', q.answer), soundLine(q.answer),
              h('ol', { class: 'k-steps', lang: 'ko' }, q.steps.map(function (t) { return h('li', null, t); })),
              q.noun ? h('div', { class: 'k-note', lang: 'ko' }, q.noun + ' stays as it is; only the verb changes.') : null)
              : h('div', { class: 'k-hint' }, 'Tap to reveal')),
          d.revealed ? (typed
            ? h('div', { class: 'k-grades', style: 'grid-template-columns:1fr' },
                h('button', { class: 'k-grade ' + (ok ? 'good' : 'again'), onclick: function () { score(ok); } }, 'Next'))
            : h('div', { class: 'k-grades', style: 'grid-template-columns:repeat(2,1fr)' },
                h('button', { class: 'k-grade again', onclick: function () { score(false); } }, 'Missed'),
                h('button', { class: 'k-grade good', onclick: function () { score(true); } }, 'Got it')))
            : h('div', { class: 'k-row', style: 'margin-top:10px;flex-wrap:nowrap' }, input,
                h('button', { class: 'k-btn', onclick: reveal }, 'Check'))],
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:space-between' },
          h('label', { class: 'k-muted' }, h('input', { type: 'checkbox', checked: d.noun,
            onchange: function (e) { d.noun = e.target.checked; if (!d.noun && d.mode === 'en') d.mode = 'yo'; reset(); } }), ' With its noun (커피를 마시다)'),
          h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))),
      h('div', { class: 'k-section' },
        verbs[0].pastOn ? h('div', { class: 'k-grammar', style: 'margin-bottom:18px' }, h('b', null, 'Past and "shall we": nothing new to decide'),
          h('div', { class: 'k-muted', lang: 'ko' }, 'Past is the 요 form with 요 swapped for ㅆ어요 (가요 → 갔어요, 먹어요 → 먹었어요, 해요 → 했어요). ',
            '"Shall we" goes on the dictionary stem instead: ㄹ까요 after a vowel (갈까요?), 을까요 after a batchim (먹을까요?).')) : null,
        h('p', null, h('button', { class: 'k-btn small', onclick: function () { drillView = 'vlist'; render(); window.scrollTo(0, 0); } }, 'See every word with all its forms →')),
        h('h2', { style: 'margin-top:24px' }, 'The three kinds of verb'),
        h('p', { class: 'k-muted' }, 'Every verb on your list changes in one of three ways. Know which kind it is and the change follows.'),
        VERB_GROUPS.map(function (g) {
          var mine = verbs.filter(function (v) { return v.a.group === g[0]; });
          return mine.length ? h('div', { class: 'k-grammar' }, ko('b', null, g[1]),
            h('div', { class: 'k-muted', lang: 'ko' }, { add: 'Pick 아요 (last vowel ㅏ or ㅗ) or 어요 (anything else) and attach it. Nothing else changes.',
              merge: 'Same choice, but the stem ends in a vowel, so the two vowels run together: ㅏ+아 → ㅏ, ㅗ+아 → ㅘ, ㅜ+어 → ㅝ, ㅣ+어 → ㅕ. To go back, pull them apart again.',
              hada: 'No choice to make. 하다 becomes 해요, whatever is in front of it.' }[g[0]]),
            h('div', { class: 'k-forms', lang: 'ko' }, mine.map(function (v) { return h('span', null, v.from + ' → ', h('b', null, v.to)); }))) : null;
        })));
  }
  // The verb list: every word of the verb changer with each form and, under it, how that form is made.
  // Forms and reasons come from VERB_MODES, so the list and the drill cannot disagree.
  var vlist = { q: '', how: true };
  function renderVerbList() {
    var keep = verbDrill.kind; verbDrill.kind = 'all';
    var verbs = drillVerbs(); verbDrill.kind = keep;
    if (!verbs.length) return h('p', { class: 'k-muted' }, 'The verb list starts with Unit 5.');
    var FORMS = [['yo', 'present'], ['past', 'past'], ['an', 'not'], ['jiman', 'but'], ['kka', 'shall we'], ['seyo', 'please do'], ['ing', '-ing'], ['juseyo', 'for me']];
    var needle = vlist.q.trim().toLowerCase();
    // One line per form: what is joined to what. The drill's cards give the longer reasoning.
    function shortHow(m, v, r) {
      var a = v.a, st = a.stem, bat = jamo(st.slice(-1)).f;
      if (r.steps.some(function (t) { return /^Learn this one|does not follow the simple pattern/.test(t); })) return 'learn it as it is';
      if (m === 'yo') return a.group === 'hada' ? '하다 → 해요' : st + ' + ' + a.ending + (a.group === 'merge' ? (a.vowel === 'ㅏ' ? ' (ㅏ + 아 → ㅏ)' : ' (' + a.vowel + ' + ' + a.ending[0] + ' → ' + a.mergedVowel + ')') : '');
      if (m === 'past') return v.to + ': 요 → ㅆ어요';
      if (m === 'an') return typeof v.neg === 'string' ? '안 goes before 해요' : '안 + ' + v.to;
      if (m === 'jiman') return st + ' + 지만';
      if (m === 'kka') return st + (bat ? ' + 을까요? (batchim)' : ' + ㄹ까요? (vowel)');
      if (m === 'seyo') return st + (bat ? ' + 으세요 (batchim)' : ' + 세요 (vowel)');
      if (m === 'ing') return st + ' + 고 있어요';
      if (m === 'juseyo') return v.to + ': 요 → 주세요';
      return '';
    }
    function block(v) {
      return h('div', { class: 'k-vblock' },
        h('div', { class: 'k-vhead' }, ko('b', null, v.from), h('span', { class: 'k-muted' }, ' ' + (v.en || '')), ko('span', 'k-vyo', 'stem ' + v.a.stem + '-')),
        FORMS.map(function (f) {
          if (!VERB_MODES[f[0]]) return null;
          var r = VERB_MODES[f[0]][1](v);
          if (!r && (f[0] === 'past' && !v.pastOn || f[0] === 'kka' && !v.kkaOn || f[0] === 'seyo' && !v.seyoOn || (f[0] === 'ing' || f[0] === 'juseyo') && !v.u9On)) return null;
          var how = r ? shortHow(f[0], v, r) : '';
          return h('div', { class: 'k-vform' }, h('span', { class: 'k-muted k-vlabel' }, f[1]), ko('b', null, r ? r.answer : '–'),
            vlist.how && how ? ko('span', 'k-muted k-vhow', how) : null);
        }));
    }
    function section(kind, title) {
      var mine = verbs.filter(function (v) { return v.kind === kind && (!needle || v.from.indexOf(needle) >= 0 || v.to.indexOf(needle) >= 0 || String(v.en || '').toLowerCase().indexOf(needle) >= 0); });
      return mine.length ? [h('h2', { style: 'margin-top:20px' }, title + ' (' + mine.length + ')'), mine.map(block)] : null;
    }
    var box = h('input', { class: 'k-search', type: 'search', placeholder: 'Find a word (Korean or English)', value: vlist.q, 'aria-label': 'Find a word',
      oninput: function () { vlist.q = this.value; var at = this.selectionStart; render(); var n = document.querySelector('.k-vlist .k-search'); if (n) { n.focus(); n.setSelectionRange(at, at); } } });
    return h('div', { class: 'k-vlist' },
      h('div', { class: 'k-grammar', style: 'margin-bottom:14px' }, h('b', null, 'Two starting points'),
        h('div', { class: 'k-muted', lang: 'ko' }, 'From the 요 form: past (요 → ㅆ어요) and 안 (put 안 in front). ',
          'From the stem (drop 다): -지만, -(으)ㄹ까요? and -(으)세요, where the only question is batchim or no batchim. A dash means that form is not used for the word.')),
      box,
      h('div', { class: 'k-row', style: 'margin:10px 0' },
        h('button', { class: 'k-btn small', onclick: function () { vlist.how = !vlist.how; render(); } }, vlist.how ? 'Hide the how' : 'Show the how')),
      section('verb', 'Verbs'), section('adj', 'Adjectives'));
  }
  // Directions drill (Unit 8), generated from the unit's own words: position words (위 아래 앞 뒤 옆 안),
  // which way (앞으로, 왼쪽으로…), and 로 or 으로. Sentences follow the book's three patterns:
  // "N이/가 N' 위에 있어요", "N(으)로 가다/오다" and -(으)세요.
  var POS = [['위', 'on / above'], ['아래', 'under'], ['앞', 'in front of'], ['뒤', 'behind'], ['옆', 'beside'], ['안', 'inside'], ['밖', 'outside']];
  var POS_THINGS = [['우산', 'umbrella'], ['가방', 'bag'], ['책', 'book'], ['모자', 'hat'], ['시계', 'watch'], ['컴퓨터', 'computer'], ['코트', 'coat']];
  var POS_REFS = [['의자', 'chair'], ['책상', 'desk'], ['침대', 'bed'], ['소파', 'sofa'], ['옷장', 'wardrobe'], ['냉장고', 'refrigerator']];
  var POS_BOXES = [['가방', 'bag'], ['옷장', 'wardrobe'], ['냉장고', 'refrigerator'], ['방', 'room']];
  var WAYS = [['앞', 'to the front'], ['뒤', 'to the back'], ['옆', 'to the side'], ['왼쪽', 'to the left'], ['오른쪽', 'to the right']];
  var RO_PLACES = [['앞', 'the front'], ['뒤', 'the back'], ['옆', 'the side'], ['왼쪽', 'the left'], ['오른쪽', 'the right'], ['교실', 'the classroom'], ['호텔', 'the hotel'],
    ['화장실', 'the rest room'], ['집', 'home'], ['학교', 'school'], ['은행', 'the bank'], ['우체국', 'the post office'], ['약국', 'the pharmacy'], ['지하철역', 'the subway station'],
    ['서울대학교', 'Seoul National University'], ['방', 'the room'], ['가게', 'the shop']];
  var RO_VERBS = [['가세요', 'Please go'], ['오세요', 'Please come'], ['가요', 'I am going'], ['갈까요?', 'Shall we go']];
  function subjMark(w) { return jamo(w.slice(-1)).f ? '이' : '가'; }
  function roMark(w) { var f = jamo(w.slice(-1)).f; return f && f !== 8 ? '으로' : '로'; }
  var dirDrill = { mode: 'build', built: [], q: null, queue: [], since: 0, picked: null, right: 0, total: 0 };
  // "Build it" (Jalyn was struggling to form direction sentences and with 근처, 14 Dec 2026): the
  // English is shown and the sentence is put together from word tiles, one of them a decoy with
  // the wrong particle. The frames are the book's own Unit 8 lines with its places swapped in.
  var NEAR_PLACES = [['세탁소', "dry cleaner's"], ['은행', 'bank'], ['우체국', 'post office'], ['약국', 'pharmacy'], ['백화점', 'department store'], ['가게', 'shop'], ['지하철역', 'subway station'], ['화장실', 'rest room']];
  var TAKES = [['오 분', '5 minutes'], ['십 분', '10 minutes'], ['삼십 분', '30 minutes'], ['한 시간', 'one hour']];
  // The supermarket of the book's Conversation 1 (p.121): its goods, and the two shops it uses as landmarks.
  var GOODS = [['생선', 'fish'], ['고기', 'meat'], ['야채', 'vegetables'], ['과일', 'fruit'], ['술', 'liquor'], ['주스', 'juice'], ['우유', 'milk'], ['콜라', 'cola'], ['치즈', 'cheese'], ['아이스크림', 'ice cream']];
  var GOOD_MARKS = GOODS.concat([['고기 가게', 'meat shop'], ['생선 가게', 'fish shop']]);
  var SHOP_WAYS = [['왼쪽', 'to the left'], ['오른쪽', 'to the right'], ['앞', 'ahead']];
  function isAre(g) { return g[1] === 'vegetables' ? ' are ' : ' is '; }
  function topMark(w) { return jamo(w.slice(-1)).f ? '은' : '는'; }
  function goodPair() { var g = pickOne(GOODS), m, n = 0; do { m = pickOne(GOOD_MARKS); } while (m[0].indexOf(g[0]) === 0 && ++n < 20); return [g, m]; }
  function makeBuild() {
    var pl = pickOne(NEAR_PLACES), sm = subjMark(pl[0]), k = rand(1, 9), o;
    if (k === 8) {
      var gp = goodPair(), sw = pickOne(SHOP_WAYS);
      return finishBuild({ en: 'Go straight ' + sw[1] + '. The ' + gp[0][1] + isAre(gp[0]) + 'next to the ' + gp[1][1] + '.',
        tiles: [sw[0] + '으로', '쭉', '가세요.', gp[0][0] + topMark(gp[0][0])].concat(gp[1][0].split(' '), ['옆에', '있어요.']), decoy: '옆으로',
        why: ['Moving: ' + sw[0] + '으로 with 가세요.', 'Being there: 옆에 with 있어요.', gp[0][0] + ' is already known from the question, so it takes 은/는.'] });
    }
    if (k === 9) {
      var gd = pickOne(GOODS);
      return finishBuild({ en: 'Where' + isAre(gd) + 'the ' + gd[1] + '? (in the supermarket)', tiles: [gd[0] + subjMark(gd[0]), '어디에', '있어요?'], decoy: '어디로', alt: [gd[0] + topMark(gd[0]) + ' 어디에 있어요?'],
        why: ['어디 keeps the 에 the answer will have.', 'The book asks with 이/가 for the first thing and 은/는 for the next one.'] });
    }
    if (k === 1) o = { en: 'Is there a ' + pl[1] + ' around here?', tiles: ['이', '근처에', pl[0] + sm, '있어요?'], decoy: '근처로', alt: [pl[0] + sm + ' 이 근처에 있어요?'],
      why: ['이 근처 is "this vicinity" (近處). It is a place, so it takes 에.', 'Then the thing with 이/가, then 있어요?'] };
    else if (k === 2) o = { en: 'Where is the ' + pl[1] + '?', tiles: [pl[0] + sm, '어디에', '있어요?'], decoy: '어디로',
      why: ['어디 sits where the place will go in the answer and keeps its 에.', '있어요 takes 에, not (으)로.'] };
    else if (k === 3) {
      var p = pickOne(POS.slice(0, 6)), ref = pickOne(p[0] === '안' ? POS_BOXES : POS_REFS), th = pickOne(POS_THINGS.filter(function (t) { return t[0] !== ref[0]; }));
      o = { en: 'The ' + th[1] + ' is ' + p[1].split(' / ')[0] + ' the ' + ref[1] + '.', tiles: [th[0] + subjMark(th[0]), ref[0], p[0] + '에', '있어요.'], decoy: p[0] + roMark(p[0]),
        alt: [ref[0] + ' ' + p[0] + '에 ' + th[0] + subjMark(th[0]) + ' 있어요.'],
        why: ['Landmark first, position word second: ' + ref[0] + ' ' + p[0] + '.', '있어요 says where something is, so the position takes 에.'] };
    } else if (k === 4) {
      var w = pickOne(WAYS.slice(3).concat([['앞', 'ahead']])), v = pickOne(RO_VERBS.slice(0, 2));
      o = { en: v[1] + ' straight ' + (w[0] === '앞' ? 'ahead' : w[1]) + '.', tiles: [w[0] + roMark(w[0]), '쭉', v[0] + '.'], decoy: w[0] + '에',
        why: ['A direction with a verb of moving takes (으)로: ' + w[0] + roMark(w[0]) + '.', '쭉 (straight on) sits right before the verb.'] };
    } else if (k === 5) {
      var side = pickOne([['오른쪽', 'right'], ['왼쪽', 'left']]);
      o = { en: 'Go straight this way. Then it is on the ' + side[1] + '.', tiles: ['이쪽으로', '쭉', '가세요.', '그럼', side[0] + '에', '있어요.'], decoy: side[0] + '으로',
        why: ['이쪽으로 with 가세요: moving, so (으)로.', side[0] + '에 with 있어요: being there, so 에.', '그럼 (then) starts the second sentence.'] };
    } else if (k === 6) o = { en: 'How long does it take to the ' + pl[1] + '?', tiles: [pl[0] + '까지', '얼마나', '걸려요?'], decoy: '얼마',
      why: ['까지 marks where the trip ends.', '얼마나 asks how long with 걸려요. 얼마 on its own asks a price.'] };
    else { var t = pickOne(TAKES), tw = t[0].split(' ');
      o = { en: 'It takes ' + t[1] + ' to the ' + pl[1] + '.', tiles: [pl[0] + '까지', tw[0], tw[1], '걸려요.'], decoy: pl[0] + '에서',
        why: ['까지 is "as far as". 에서 would be the starting point.', 'The time comes right before 걸려요.'] }; }
    return finishBuild(o);
  }
  function finishBuild(o) {
    o.tag = 'Build it'; o.ko = o.tiles.join(' '); o.answer = o.ko; o.ok = [o.ko].concat(o.alt || []);
    // Jalyn asked for the markers to be tested inside the sentence building: every marker is its own
    // tile, stuck onto the word before it, and the bank adds the markers it could be confused with.
    var bank = [], used = {}, extra = [];
    o.tiles.forEach(function (t) {
      var m = /^(.+?)(으로|로|에서|까지|에|이|가|은|는)([.?]?)$/.exec(t);
      if (!m) { bank.push({ t: t }); return; }
      bank.push({ t: m[1] }); bank.push({ t: m[2] + m[3], m: true }); used[m[2]] = true;
    });
    var RIVAL = { '이': ['가'], '가': ['이'], '은': ['는'], '는': ['은'], '로': ['으로', '에'], '으로': ['로', '에'], '에': ['으로', '에서'], '까지': ['에서'], '에서': ['까지'] };
    Object.keys(used).forEach(function (k) { RIVAL[k].forEach(function (x) { if (!used[x] && extra.indexOf(x) < 0) extra.push(x); }); });
    shuffle(extra).slice(0, 3).forEach(function (x) { bank.push({ t: x, m: true }); });
    if (o.decoy && !/(으로|로|에서|까지|에|이|가|은|는)$/.test(o.decoy)) bank.push({ t: o.decoy });
    o.bank = shuffle(bank);
    return o;
  }
  function renderBuild(modes) {
    function same(x) { var k = String(x).replace(/\s/g, ''); return q.ok.some(function (a) { return a.replace(/\s/g, '') === k; }); }
    var d = dirDrill, q = d.q, done = d.picked !== null, ok = done && same(d.picked);
    function tile(i, used) {
      return h('button', { class: 'k-tile' + (q.bank[i].m ? ' mk' : '') + (used ? ' used' : ''), lang: 'ko', disabled: done || used, onclick: function () { d.built.push(i); render(); } }, q.bank[i].t.replace(/[.?]$/, ''));
    }
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Directions drill'),
        h('p', { class: 'k-muted' }, 'Put the sentence together from the tiles, markers included: a marker sticks to the word you put before it. Some tiles are decoys. Not part of daily review.'),
        modes,
        h('div', { class: 'k-card k-listen' },
          h('span', { class: 'k-card-tag' }, q.tag),
          done ? speakBtn(q.ko) : null,
          h('div', { class: 'k-note', style: 'font-size:17px' }, q.en),
          h('div', { class: 'k-build-line' + (done ? (ok ? ' ok' : ' miss') : ''), lang: 'ko' }, d.built.length ? d.built.map(function (i, n) {
            return h('button', { class: 'k-tile' + (q.bank[i].m ? ' mk stuck' : ''), disabled: done, title: 'Take back', onclick: function () { d.built.splice(n, 1); render(); } }, q.bank[i].t.replace(/[.?]$/, ''));
          }) : h('span', { class: 'k-muted' }, 'Tap the words in order')),
          done ? h('div', { class: 'k-back' },
            ko('div', 'k-answer', q.ko),
            ok ? null : h('div', { class: 'k-note k-marker-miss' }, 'You built "' + d.picked + '".'),
            h('ul', { class: 'k-steps', lang: 'ko' }, q.why.map(function (t) { return h('li', null, t); })))
            : h('div', { class: 'k-build-bank' }, q.bank.map(function (t, i) { return tile(i, d.built.indexOf(i) >= 0); }))),
        done ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { nextDir(); render(); } }, 'Next')
          : h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', disabled: !d.built.length, onclick: function () {
            d.picked = d.built.map(function (i, n) { return (n && !q.bank[i].m ? ' ' : '') + q.bank[i].t; }).join(''); d.total++;
            if (same(d.picked)) d.right++; else { d.queue.push(q); d.since = 0; }
            render();
          } }, 'Check'),
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' }, h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))));
  }
  // "Markers" (Jalyn asked for her markers to be tested in this drill, 14 Dec 2026): one particle of a
  // Unit 8 sentence is blanked and four are offered. The English is shown, since it is what decides
  // between, say, 까지 and 에서. The frames are the same book patterns as "Build it".
  function makeDirMark() {
    var pl = pickOne(NEAR_PLACES), k = rand(1, 11), pre, key, post, en, why, ch;
    var PLACE4 = ['에', '으로', '까지', '에서'];
    if (k === 1) { pre = '이 근처'; key = '에'; post = ' ' + pl[0] + subjMark(pl[0]) + ' 있어요?'; en = 'Is there a ' + pl[1] + ' around here?'; ch = PLACE4;
      why = ['근처 is a place and the verb is 있어요, so 에.', '(으)로 would need a verb of moving.']; }
    else if (k === 2) { pre = pl[0]; key = subjMark(pl[0]); post = ' 어디에 있어요?'; en = 'Where is the ' + pl[1] + '?'; ch = ['이', '가', '에', '로'];
      why = [pl[0] + (key === '이' ? ' ends in a batchim, so 이.' : ' ends in a vowel, so 가.'), 'It is the thing being asked about, so it takes the subject marker.']; }
    else if (k === 3) { pre = pl[0] + subjMark(pl[0]) + ' 어디'; key = '에'; post = ' 있어요?'; en = 'Where is the ' + pl[1] + '?'; ch = ['에', '로', '까지', '에서'];
      why = ['어디 stands where the place will be, and 있어요 takes 에.']; }
    else if (k === 4) {
      var p = pickOne(POS.slice(0, 6)), ref = pickOne(p[0] === '안' ? POS_BOXES : POS_REFS), th = pickOne(POS_THINGS.filter(function (t) { return t[0] !== ref[0]; }));
      pre = th[0] + subjMark(th[0]) + ' ' + ref[0] + ' ' + p[0]; key = '에'; post = ' 있어요.'; en = 'The ' + th[1] + ' is ' + p[1].split(' / ')[0] + ' the ' + ref[1] + '.'; ch = ['에', roMark(p[0]), '까지', '에서'];
      why = ['있어요 says where something is, so the position word takes 에.', p[0] + roMark(p[0]) + ' would be moving that way.']; }
    else if (k === 5) {
      var w = pickOne(WAYS.slice(3).concat([['앞', 'ahead'], ['이쪽', 'this way']])), v = pickOne(RO_VERBS.slice(0, 2));
      pre = w[0]; key = roMark(w[0]); post = ' 쭉 ' + v[0] + '.'; en = v[1] + ' straight ' + w[1] + '.'; ch = ['로', '으로', '에', '에서'];
      why = ['A direction with ' + v[0] + ' takes (으)로.', w[0] + ' ends in ' + (key === '으로' ? 'a batchim, so 으로.' : 'a vowel, so 로.')]; }
    else if (k === 6) { pre = pl[0]; key = '까지'; post = ' 얼마나 걸려요?'; en = 'How long does it take to the ' + pl[1] + '?'; ch = ['까지', '에서', '에', subjMark(pl[0])];
      why = ['까지 marks where the trip ends: "as far as".', '에서 would make it "from the ' + pl[1] + '".']; }
    else if (k === 7) { var t = pickOne(TAKES); pre = '집'; key = '에서'; post = ' ' + pl[0] + '까지 ' + t[0] + ' 걸려요.'; en = 'It takes ' + t[1] + ' from home to the ' + pl[1] + '.'; ch = ['에서', '까지', '에', '으로'];
      why = ['에서 marks the starting point, 까지 the end.']; }
    else if (k === 8) { var t2 = pickOne(TAKES); pre = '집에서 ' + pl[0]; key = '까지'; post = ' ' + t2[0] + ' 걸려요.'; en = 'It takes ' + t2[1] + ' from home to the ' + pl[1] + '.'; ch = ['까지', '에서', '에', subjMark(pl[0])];
      why = ['에서 … 까지 is the from … to pair.']; }
    else if (k === 9) { var side = pickOne([['오른쪽', 'right'], ['왼쪽', 'left']]); pre = '이쪽으로 쭉 가세요. 그럼 ' + side[0]; key = '에'; post = ' 있어요.'; en = 'Go straight this way. Then it is on the ' + side[1] + '.'; ch = ['에', '으로', '까지', '에서'];
      why = ['The verb has changed to 있어요, so the particle goes back to 에.', '으로 belonged to 가세요 in the first sentence.']; }
    else { var gp = goodPair(), sw = pickOne(SHOP_WAYS), first = sw[0] + '으로 쭉 가세요. ';
      en = 'Go straight ' + sw[1] + '. The ' + gp[0][1] + isAre(gp[0]) + 'next to the ' + gp[1][1] + '.';
      if (k === 10) { pre = first + gp[0][0]; key = topMark(gp[0][0]); post = ' ' + gp[1][0] + ' 옆에 있어요.'; ch = ['은', '는', '에', '로'];
        why = [gp[0][0] + ' was just asked about, so it is the known topic: 은/는.', gp[0][0] + (key === '은' ? ' ends in a batchim, so 은.' : ' ends in a vowel, so 는.')]; }
      else { pre = first + gp[0][0] + topMark(gp[0][0]) + ' ' + gp[1][0] + ' 옆'; key = '에'; post = ' 있어요.'; ch = ['에', '으로', '까지', '에서'];
        why = ['옆 is where it is, with 있어요, so 에.', '옆으로 would be moving to the side.']; } }
    var seen = {}; ch = ch.filter(function (c) { if (seen[c]) return false; seen[c] = true; return true; });
    return { tag: 'Markers', ko: pre + key + post, pre: pre, key: key, post: post, clue: en, hint: 'Which marker fills the gap?', choices: shuffle(ch), answer: key, koChoices: true, en: en, why: why };
  }
  function makeDir(mode) {
    if (mode === 'build') return makeBuild();
    if (mode === 'mark') return makeDirMark();
    if (mode === 'pos') {
      var p = pickOne(POS), ref = pickOne(p[0] === '안' || p[0] === '밖' ? POS_BOXES : POS_REFS), th = pickOne(POS_THINGS.filter(function (t) { return t[0] !== ref[0]; }));
      var pre = th[0] + subjMark(th[0]) + ' ' + ref[0] + ' ', post = '에 있어요.', ko = pre + p[0] + post;
      var en = 'The ' + th[1] + ' is ' + p[1].split(' / ')[0] + ' the ' + ref[1] + '.';
      var why = ['The position word comes after the thing it is measured from: ' + ref[0] + ' ' + p[0] + ', never ' + p[0] + ' ' + ref[0] + '.', 'Then 에 있어요 says it is there.'];
      // Half the time read the Korean and pick the meaning; half the time fill the Korean gap from the English.
      return Math.random() < 0.5
        ? { tag: 'Where is it?', ko: ko, pre: pre, key: p[0], post: post, show: true, hint: 'Which position is it?', choices: POS.map(function (x) { return x[1]; }), answer: p[1], en: en, why: why }
        : { tag: 'Where is it?', ko: ko, pre: pre, key: p[0], post: post, clue: en, hint: 'Which word fills the gap?', choices: POS.map(function (x) { return x[0]; }), answer: p[0], en: en, why: why, koChoices: true };
    }
    if (mode === 'way') {
      // Half the time with the book's 쭉 (straight on): 왼쪽으로 쭉 가세요.
      var w = pickOne(WAYS), v = pickOne(RO_VERBS.slice(0, 2)), ro = roMark(w[0]), jjuk = Math.random() < 0.5 ? ' 쭉' : '';
      return { tag: 'Which way?', ko: w[0] + ro + jjuk + ' ' + v[0] + '.', pre: '', key: w[0] + ro, post: jjuk + ' ' + v[0] + '.', show: true, hint: 'Which way are you being sent?',
        choices: WAYS.map(function (x) { return x[1]; }), answer: w[1], en: v[1] + (jjuk ? ' straight ' : ' ') + w[1] + '.',
        why: (jjuk ? ['쭉 is "straight on, all the way". It sits right before the verb.'] : []).concat([w[0] + ' + ' + ro + ': (으)로 is "toward".', 'With a general direction only (으)로 works, not 에.']) };
    }
    var pl = pickOne(RO_PLACES), vb = pickOne(RO_VERBS), r = roMark(pl[0]), f = jamo(pl[0].slice(-1)).f;
    return { tag: '로 or 으로', ko: pl[0] + r + ' ' + vb[0] + (/\?$/.test(vb[0]) ? '' : '.'), pre: pl[0], key: r, post: ' ' + vb[0] + (/\?$/.test(vb[0]) ? '' : '.'), hint: '로 or 으로?',
      choices: ['로', '으로'], answer: r, koChoices: true, en: vb[1] + ' to ' + pl[1] + (/\?$/.test(vb[0]) ? '?' : '.'),
      why: [!f ? pl[0] + ' ends in a vowel, so 로.' : f === 8 ? pl[0] + ' ends in ㄹ. ㄹ is the one batchim that still takes 로.' : pl[0] + ' ends in a batchim, so 으 goes in between: 으로.',
        '로 after a vowel or ㄹ, 으로 after any other batchim.'] };
  }
  function nextDir() {
    var d = dirDrill;
    if (d.queue.length && d.since >= 2) { d.q = d.queue.shift(); d.since = 0; }
    else { var prev = d.q && d.q.ko, n = 0; do { d.q = makeDir(d.mode); } while (d.q.ko === prev && ++n < 5); d.since++; }
    d.picked = null; d.built = [];
  }
  function renderDirections() {
    var d = dirDrill, L8 = lessons.filter(function (L) { return /^08/.test(L.id); })[0];
    if (!unitActive(8)) return h('div', { class: 'k-section' }, h('h2', null, 'Directions drill'),
      h('p', { class: 'k-muted' }, 'This drill starts with Unit 8' + (L8 && L8.date ? ' (' + String(L8.date).replace('T', ' ').slice(0, 16) + ')' : '') + '. To use it sooner, open Unit 8 in the Lessons tab and tap "Start this unit now".'));
    if (!d.q) nextDir();
    var q = d.q, done = d.picked !== null, ok = d.picked === q.answer;
    var modes = h('div', { class: 'k-row', style: 'margin-bottom:10px' }, [['build', 'Build it'], ['mark', 'Markers'], ['pos', 'Where is it?'], ['way', 'Which way?'], ['ro', '로 or 으로']].map(function (t) {
          return h('button', { class: 'k-btn small' + (d.mode === t[0] ? ' primary' : ''), onclick: function () { d.mode = t[0]; d.q = null; d.built = []; d.queue = []; d.right = d.total = 0; render(); } }, t[1]);
        }));
    if (d.mode === 'build') return renderBuild(modes);
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Directions drill'),
        h('p', { class: 'k-muted' }, 'Where things are and which way to go, built from Unit 8 words. Not part of daily review.'),
        modes,
        h('div', { class: 'k-card k-listen' },
          h('span', { class: 'k-card-tag' }, q.tag),
          q.show || done ? speakBtn(q.ko) : null,
          q.clue ? h('div', { class: 'k-note' }, q.clue) : null,
          h('div', { class: 'k-front k-marker', lang: 'ko' }, q.pre,
            q.show ? (done ? h('span', { class: 'k-hl' }, q.key) : q.key) : h('span', { class: 'k-gap' + (q.key.length > 1 || !done ? ' wide' : '') + (done ? (ok ? ' ok' : ' miss') : '') }, done ? q.key : '\u00a0'), q.post),
          done ? h('div', { class: 'k-back' },
            h('div', { class: 'k-note' }, q.en),
            ok ? null : h('div', { class: 'k-note k-marker-miss' }, 'You picked "' + d.picked + '". It is "' + q.answer + '".'),
            h('ul', { class: 'k-steps', lang: 'ko' }, q.why.map(function (t) { return h('li', null, t); })))
            : h('div', { class: 'k-hint' }, q.hint)),
        done ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { nextDir(); render(); } }, 'Next')
          : h('div', { class: 'k-grades k-marker-choices', style: 'grid-template-columns:repeat(' + (q.choices.length > 3 ? 3 : q.choices.length) + ',1fr)' }, q.choices.map(function (c) {
            return h('button', q.koChoices ? { class: 'k-grade', lang: 'ko', onclick: pick } : { class: 'k-grade', onclick: pick }, c);
            function pick() { d.picked = c; d.total++; if (c === q.answer) d.right++; else { d.queue.push(q); d.since = 0; } render(); }
          })),
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' }, h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))),
      h('div', { class: 'k-section' },
        h('h2', null, 'The pieces'),
        h('ul', { class: 'k-numnotes', lang: 'ko' },
          h('li', null, 'Where something is: thing + 이/가, then place + position word + 에 있어요. 우산이 의자 위에 있어요.'),
          POS.map(function (x) { return h('li', null, h('b', null, x[0]), ' ' + x[1]); }),
          h('li', null, 'Which way: direction + (으)로 + 가세요 / 오세요. 앞으로 오세요. Add 쭉 for straight on: 앞으로 쭉 가세요.'),
          h('li', null, h('b', null, '왼쪽'), ' left · ', h('b', null, '오른쪽'), ' right · ', h('b', null, '앞'), ' front · ', h('b', null, '뒤'), ' back · ', h('b', null, '옆'), ' side'),
          h('li', null, '로 after a vowel or ㄹ (학교로, 교실로), 으로 after any other batchim (앞으로, 왼쪽으로).'))));
  }
  // Quick fire (Jalyn asked for speed, 11 Dec 2026): one word, seen or heard, four English choices and
  // a few seconds on the clock. Tapping an answer shows the next word at once, so it runs as fast as
  // she can go; a miss or a timeout comes back after two other words. Words and meanings come from the
  // active units' vocabulary, so nothing here is outside the lesson files.
  var QF_TIME = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일', '일월', '이월', '삼월', '사월', '오월', '유월', '칠월', '팔월', '구월', '시월', '십일월', '십이월',
    '그저께', '어제', '오늘', '내일', '모레', '아침', '낮', '저녁', '밤', '오전', '오후', '주말', '지금', '요즘', '언제', '며칠', '요일', '생일', '시간'];
  var qf = { set: 'time', dir: 'ko', input: 'see', secs: 4, q: null, last: null, queue: [], since: 0, right: 0, total: 0, streak: 0, best: 0, token: 0, out: false, timer: null };
  // The "Verb forms" set: a conjugated form (가요, 갔어요, 갈까요?, 가세요, 안 가요) and the choices are
  // the same verb's other forms, so the ear has to catch the ending. Forms come from the verb changer.
  var QF_FORMS = [['yo', 'now'], ['past', 'past'], ['kka', 'shall we?'], ['seyo', 'please do'], ['an', 'not']];
  function qfForms() {
    var keep = verbDrill.kind; verbDrill.kind = 'all';
    var verbs = drillVerbs(), out = []; verbDrill.kind = keep;
    verbs.forEach(function (v) {
      var base = String(v.en || '').replace(/^not to /, 'not ').replace(/^to /, '').split(' / ')[0];
      if (!base) return;
      QF_FORMS.forEach(function (f) {
        var r = VERB_MODES[f[0]] && VERB_MODES[f[0]][1](v);
        if (r) out.push({ ko: r.answer, en: base + ' · ' + f[1], group: v.from });
      });
    });
    return out;
  }
  function qfPool() {
    var seen = {}, all = [], yo = {};
    if (qf.set === 'missed') return Object.keys(state.qfMiss).map(function (k) { return { ko: k, en: state.qfMiss[k].en, group: state.qfMiss[k].group }; });
    if (qf.set === 'forms') return qfForms();
    // Jalyn asked (11 Dec 2026) for verbs and adjectives in the form she hears, not the 다 form:
    // each is shown as its 요 form from the 아요/어요 list. A verb with no 요 form there is left out.
    lessons.forEach(function (L) {
      (L.grammar || []).forEach(function (g) { if (g.meaning_cards) (g.forms || []).forEach(function (f) { yo[f.from] = f.to; }); });
    });
    lessons.forEach(function (L) {
      if (!isActive(L)) return;
      (L.vocab || []).forEach(function (v) {
        var k = String(v.ko), en = String(v.en || '').replace(/ · .*$/, '');
        var verb = !!yo[k] || (/[가-힣]다$/.test(k) && /^(not )?to /.test(en));
        if (!en || seen[k]) return;
        if (qf.set === 'time' ? QF_TIME.indexOf(k) < 0 : qf.set === 'verbs' ? !verb : qf.set !== 'all' && qf.set !== L.id) return;
        seen[k] = true;
        if (verb && !yo[k]) return;
        all.push({ ko: yo[k] || k, en: en });
      });
    });
    return all;
  }
  function qfOthers(q) {   // where the wrong choices come from
    if (qf.set !== 'missed') return qfPool();
    var keep = qf.set; qf.set = q.group ? 'forms' : 'all';
    var all = qfPool(); qf.set = keep; return all;
  }
  function qfNext() {
    var d = qf, pool = qfPool(), prev = d.q && d.q.ko, q, n = 0;
    clearTimeout(d.timer);
    if (pool.length < (d.set === 'missed' ? 1 : 4)) { d.q = null; return; }
    if (d.queue.length && d.since >= 2) { q = d.queue.shift(); d.since = 0; }
    else { do { q = pickOne(pool); } while (q.ko === prev && ++n < 8); d.since++; }
    var wrong = shuffle(qfOthers(q).filter(function (x) { return x.en !== q.en && x.ko !== q.ko && (!q.group || x.group === q.group); })).slice(0, 3);
    // dir 'ko': Korean in front, English choices. dir 'en': English in front, Korean choices.
    var rev = d.dir === 'en';
    d.q = { ko: q.ko, en: q.en, group: q.group, rev: rev, answer: rev ? q.ko : q.en, choices: shuffle(wrong.map(function (x) { return rev ? x.ko : x.en; }).concat([rev ? q.ko : q.en])) };
    d.out = false;
    var token = ++d.token;
    d.timer = setTimeout(function () {
      if (d.token !== token || session || view !== 'numbers' || drillView !== 'quick') return;
      d.out = true; qfScore(false); render();
    }, (d.secs + (d.input === 'hear' && !rev ? 1.5 : 0)) * 1000);
    if (d.input === 'hear' && !rev) speak(q.ko, 0.9);
  }
  function qfScore(ok) {
    var d = qf;
    d.total++;
    var rec = state.qfMiss[d.q.ko];
    if (ok) {
      d.right++; d.streak++; if (d.streak > d.best) d.best = d.streak;
      // A recorded miss is dropped once it has been right three times running.
      if (rec && ++rec.row >= 3) delete state.qfMiss[d.q.ko];
    } else {
      d.streak = 0; d.queue.push({ ko: d.q.ko, en: d.q.en, group: d.q.group }); d.since = 0;
      state.qfMiss[d.q.ko] = { en: d.q.en, group: d.q.group, n: (rec ? rec.n : 0) + 1, row: 0 };
    }
    save();
  }
  function renderQuick() {
    var d = qf, q = d.q, pool = qfPool();
    function reset() { clearTimeout(d.timer); d.token++; d.q = null; d.last = null; d.queue = []; d.right = d.total = d.streak = d.best = 0; }
    function opt(key, val, label) {
      return h('button', { class: 'k-btn small' + (d[key] === val ? ' primary' : ''), onclick: function () { d[key] = val; reset(); render(); } }, label);
    }
    var units = lessons.filter(function (L) { return isActive(L) && (L.vocab || []).length; });
    var card;
    var missed = Object.keys(state.qfMiss).sort(function (x, y) { return state.qfMiss[y].n - state.qfMiss[x].n || x.localeCompare(y, 'ko'); });
    if (pool.length < (d.set === 'missed' ? 1 : 4)) card = h('p', { class: 'k-muted' }, d.set === 'missed' ? 'No misses recorded. Nice.' : 'Not enough words in this set yet.');
    else if (!q) card = h('button', { class: 'k-btn primary', style: 'display:block;width:100%;padding:16px', onclick: function () { qfNext(); render(); } }, 'Start (' + pool.length + ' words)');
    else card = [
      h('div', { class: 'k-qf-bar' }, d.out ? null : h('i', { style: 'animation-duration:' + (d.secs + (d.input === 'hear' && !q.rev ? 1.5 : 0)) + 's' })),
      h('div', { class: 'k-card k-listen' },
        h('span', { class: 'k-card-tag' }, 'Quick fire'),
        q.rev ? [d.out ? speakBtn(q.ko) : null, h('div', { class: 'k-front k-qf-en' }, q.en)]
          : d.input === 'hear' && !d.out ? h('button', { class: 'k-btn', onclick: function () { speak(q.ko, 0.9); } }, '🔊 Again')
            : [speakBtn(q.ko), ko('div', 'k-front', q.ko)],
        d.out ? h('div', { class: 'k-back' }, q.rev ? ko('div', 'k-answer', q.ko) : h('div', { class: 'k-answer' }, q.en), h('div', { class: 'k-note k-marker-miss' }, 'Out of time. It comes back in a moment.')) : null),
      d.out ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { d.last = null; qfNext(); render(); } }, 'Next')
        : h('div', { class: 'k-grades k-qf-choices' }, q.choices.map(function (c) {
          return h('button', q.rev ? { class: 'k-grade k-qf-ko', lang: 'ko', onclick: tap } : { class: 'k-grade', onclick: tap }, c);
          function tap() {
            var ok = c === q.answer;
            qfScore(ok); d.last = { ok: ok, ko: q.ko, en: q.en, picked: c };
            qfNext(); render();
          }
        })),
      d.last ? h('div', { class: 'k-qf-last ' + (d.last.ok ? 'ok' : 'miss') }, (d.last.ok ? '✓ ' : '✗ '), ko('b', null, d.last.ko), ' = ' + d.last.en + (d.last.ok ? '' : ' (you picked "' + d.last.picked + '")')) : null];
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Quick fire'),
        h('p', { class: 'k-muted' }, 'One word, four choices, a few seconds. Tap the meaning and the next word appears at once. A miss comes back. Not part of daily review.'),
        h('div', { class: 'k-row', style: 'margin-bottom:8px' }, opt('set', 'time', 'Time words'), unitActive(5) ? opt('set', 'forms', 'Verb forms') : null, opt('set', 'verbs', 'Verbs'), opt('set', 'all', 'All words'), missed.length ? opt('set', 'missed', 'My misses (' + missed.length + ')') : null,
          units.map(function (L) { return opt('set', L.id, String(L.title).split(':')[0]); })),
        h('div', { class: 'k-row', style: 'margin-bottom:8px' }, opt('dir', 'ko', 'Korean → English'), opt('dir', 'en', 'English → Korean')),
        d.dir === 'en' ? null : h('div', { class: 'k-row', style: 'margin-bottom:8px' }, opt('input', 'see', 'See it'), canSpeak ? opt('input', 'hear', '🔊 Hear it') : null),
        h('div', { class: 'k-row', style: 'margin-bottom:12px' }, opt('secs', 6, '6 s'), opt('secs', 4, '4 s'), opt('secs', 3, '3 s'), opt('secs', 2, '2 s')),
        card,
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:space-between' },
          h('span', { class: 'k-muted' }, d.total ? 'Streak ' + d.streak + ' · best ' + d.best : ''),
          h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))),
      h('div', { class: 'k-section' },
        h('h2', null, 'What you got wrong (' + missed.length + ')'),
        h('p', { class: 'k-muted' }, missed.length ? 'Every miss and timeout is kept here, on this device, most-missed first. A word leaves the list once you get it right three times in a row. "My misses" above drills only these.'
          : 'Misses and timeouts will be listed here.'),
        missed.length ? h('table', { class: 'k-itable k-qf-miss' }, missed.map(function (k) {
          var m = state.qfMiss[k];
          return h('tr', null, ko('td', null, h('b', null, k)), h('td', null, m.en), h('td', { class: 'k-muted' }, '×' + m.n + (m.row ? ' · ' + m.row + '/3' : '')),
            h('td', null, speakBtn(k, 'k-speak inline')));
        })) : null,
        missed.length ? h('div', { class: 'k-row', style: 'margin-top:10px' }, h('button', { class: 'k-btn small', onclick: function () {
          if (confirm('Clear the list of quick-fire misses?')) { state.qfMiss = {}; save(); if (d.set === 'missed') { d.set = 'time'; reset(); } render(); }
        } }, 'Clear the list')) : null));
  }
  var drillView = 'verbs';
  // Read aloud (Jalyn asked for cold-reading practice, 14 Dec 2026): a piece of Korean to sound out
  // with nothing to lean on, then the device's voice to check against. Made-up words cannot be
  // recognised, so they force real decoding; the other sets are words and lines of the active units.
  // The time from showing the text to "Done" gives a pace in seconds per syllable block.
  // Real words Jalyn has not met (she asked for them, 14 Dec 2026, to seed vocabulary while she reads).
  // Chosen by Claude, NOT from the book: everyday nouns, [word, meaning, how it sounds if that differs].
  // Any that a lesson file teaches are dropped at run time. They never become flashcards.
  var READ_NEW = [["김치", "kimchi"],
    ["라면", "instant noodles"],
    ["과일", "fruit"],
    ["딸기", "strawberry"],
    ["포도", "grapes"],
    ["수박", "watermelon"],
    ["감자", "potato"],
    ["고구마", "sweet potato"],
    ["양파", "onion"],
    ["마늘", "garlic"],
    ["두부", "tofu"],
    ["소금", "salt"],
    ["설탕", "sugar"],
    ["국수", "noodles", "국쑤"],
    ["떡", "rice cake"],
    ["김밥", "gimbap (rice roll)", "김빱"],
    ["비빔밥", "mixed rice", "비빔빱"],
    ["불고기", "bulgogi (grilled beef)"],
    ["만두", "dumpling"],
    ["치킨", "fried chicken"],
    ["피자", "pizza"],
    ["햄버거", "hamburger"],
    ["샌드위치", "sandwich"],
    ["초콜릿", "chocolate", "초콜릳"],
    ["케이크", "cake"],
    ["녹차", "green tea"],
    ["맥주", "beer", "맥쭈"],
    ["도서관", "library"],
    ["공항", "airport"],
    ["시장", "market"],
    ["편의점", "convenience store", "펴니점"],
    ["서점", "bookstore"],
    ["미용실", "hair salon"],
    ["박물관", "museum", "방물관"],
    ["영화관", "cinema"],
    ["놀이터", "playground", "노리터"],
    ["수영장", "swimming pool"],
    ["주차장", "car park"],
    ["정류장", "bus stop", "정뉴장"],
    ["바다", "sea"],
    ["강", "river"],
    ["섬", "island"],
    ["호수", "lake"],
    ["하늘", "sky"],
    ["나무", "tree"],
    ["꽃", "flower", "꼳"],
    ["바람", "wind"],
    ["구름", "cloud"],
    ["달", "moon"],
    ["별", "star"],
    ["가족", "family"],
    ["아버지", "father"],
    ["어머니", "mother"],
    ["부모님", "parents"],
    ["동생", "younger sibling"],
    ["아기", "baby"],
    ["아이", "child"],
    ["할머니", "grandmother"],
    ["할아버지", "grandfather", "하라버지"],
    ["남자", "man"],
    ["여자", "woman"],
    ["손님", "guest / customer"],
    ["의사", "doctor"],
    ["경찰", "police"],
    ["요리사", "cook"],
    ["가수", "singer"],
    ["배우", "actor"],
    ["기자", "reporter"],
    ["머리", "head"],
    ["얼굴", "face"],
    ["코", "nose"],
    ["입", "mouth"],
    ["귀", "ear"],
    ["손", "hand"],
    ["발", "foot"],
    ["팔", "arm"],
    ["어깨", "shoulder"],
    ["목", "neck"],
    ["허리", "waist"],
    ["무릎", "knee", "무릅"],
    ["열쇠", "key", "열쐬"],
    ["지갑", "wallet"],
    ["안경", "glasses"],
    ["신발", "shoes"],
    ["양말", "socks"],
    ["바지", "trousers"],
    ["치마", "skirt"],
    ["구두", "dress shoes"],
    ["장갑", "gloves"],
    ["목도리", "scarf", "목또리"],
    ["종이", "paper"],
    ["연필", "pencil"],
    ["지우개", "eraser"],
    ["공책", "notebook"],
    ["사전", "dictionary"],
    ["신문", "newspaper"],
    ["편지", "letter"],
    ["사진", "photo"],
    ["그림", "picture"],
    ["음악", "music", "으막"],
    ["창문", "window"],
    ["문", "door"],
    ["거울", "mirror"],
    ["수건", "towel"],
    ["비누", "soap"],
    ["칫솔", "toothbrush", "칟쏠"],
    ["치약", "toothpaste"],
    ["접시", "plate", "접씨"],
    ["숟가락", "spoon", "숟까락"],
    ["젓가락", "chopsticks", "젇까락"],
    ["컵", "cup"],
    ["냄비", "pot"],
    ["칼", "knife"],
    ["고양이", "cat"],
    ["강아지", "puppy"],
    ["새", "bird"],
    ["물고기", "fish (alive)", "물꼬기"],
    ["토끼", "rabbit"],
    ["호랑이", "tiger"],
    ["곰", "bear"],
    ["돼지", "pig"],
    ["닭", "chicken (the bird)", "닥"],
    ["오리", "duck"],
    ["나비", "butterfly"],
    ["기차", "train"],
    ["비행기", "airplane"],
    ["자전거", "bicycle"],
    ["택시", "taxi", "택씨"],
    ["자동차", "car"],
    ["길", "road"],
    ["신호등", "traffic light"],
    ["빨간색", "red"],
    ["파란색", "blue"],
    ["노란색", "yellow"],
    ["하얀색", "white"],
    ["검은색", "black", "거믄색"],
    ["색깔", "colour"],
    ["봄", "spring"],
    ["여름", "summer"],
    ["가을", "autumn"],
    ["겨울", "winter"],
    ["날씨", "weather"]];
  // Reading passages (Jalyn asked for passage reading, then for it not to be static, 14 Dec 2026).
  // Each passage is generated: one or two scenes, every scene a list of sentence patterns with random
  // names, places, foods, times and things from Units 2-8, and some sentences left out at random.
  // The patterns are Claude's, built only from the grammar of the units up to the scene's `unit`;
  // nothing is quoted from the book. Particles are chosen by batchim in `pt`.
  function bat(w) { var c = w.charCodeAt(w.length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 > 0; }
  var pt = {
    top: function (w) { return w + (bat(w) ? '은' : '는'); }, sub: function (w) { return w + (bat(w) ? '이' : '가'); },
    obj: function (w) { return w + (bat(w) ? '을' : '를'); }, be: function (w) { return w + (bat(w) ? '이에요' : '예요'); },
    ro: function (w) { return w + roMark(w); }
  };
  var PG = {
    name: [['애니', 'Annie'], ['재민', 'Jaemin'], ['미사코', 'Misako'], ['토니', 'Tony'], ['마이클', 'Michael']],
    nat: [['캐나다', 'Canadian'], ['한국', 'Korean'], ['일본', 'Japanese'], ['미국', 'American'], ['영국', 'British'], ['중국', 'Chinese'], ['호주', 'Australian'], ['프랑스', 'French'], ['독일', 'German']],
    job: [['학생', 'a student'], ['회사원', 'an office worker'], ['은행원', 'a bank clerk'], ['의사', 'a doctor'], ['요리사', 'a cook'], ['기자', 'a reporter'], ['선생님', 'a teacher'], ['연구원', 'a researcher']],
    learn: [['한국어', 'Korean'], ['영어', 'English'], ['태권도', 'taekwondo']],
    food: [['불고기', 'bulgogi'], ['비빔밥', 'bibimbap'], ['김밥', 'gimbap'], ['냉면', 'cold noodles'], ['라면', 'ramyeon'], ['햄버거', 'hamburgers', 'hamburger'], ['피자', 'pizza'], ['스파게티', 'spaghetti']],
    drink: [['커피', 'coffee', '잔', 'cups'], ['녹차', 'green tea', '잔', 'cups'], ['홍차', 'black tea', '잔', 'cups'], ['주스', 'juice', '잔', 'glasses'], ['우유', 'milk', '잔', 'glasses'], ['콜라', 'cola', '병', 'bottles'], ['맥주', 'beer', '병', 'bottles']],
    place: [['학교', 'school'], ['식당', 'the restaurant'], ['공원', 'the park'], ['시장', 'the market'], ['백화점', 'the department store'], ['도서관', 'the library'], ['극장', 'the cinema'], ['커피숍', 'the coffee shop'], ['책방', 'the bookshop'], ['은행', 'the bank'], ['우체국', 'the post office'], ['병원', 'the hospital']],
    near: [['은행', 'bank'], ['우체국', 'post office'], ['약국', 'pharmacy'], ['세탁소', "dry cleaner's"], ['가게', 'shop'], ['호텔', 'hotel'], ['지하철역', 'subway station'], ['백화점', 'department store']],
    item: [['가방', 'bag'], ['모자', 'hat'], ['우산', 'umbrella'], ['시계', 'watch'], ['치마', 'skirt'], ['사전', 'dictionary'], ['카메라', 'camera'], ['코트', 'coat']],
    price: [['오천', '5,000'], ['팔천', '8,000'], ['만', '10,000'], ['만 오천', '15,000'], ['이만', '20,000'], ['삼만', '30,000'], ['오만', '50,000'], ['십만', '100,000']],
    day: [['월요일', 'Monday'], ['화요일', 'Tuesday'], ['수요일', 'Wednesday'], ['목요일', 'Thursday'], ['금요일', 'Friday'], ['토요일', 'Saturday'], ['일요일', 'Sunday']],
    hour: ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'],
    month: ['', '일월', '이월', '삼월', '사월', '오월', '유월', '칠월', '팔월', '구월', '시월', '십일월', '십이월'],
    monthEn: ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    did: [['도서관에서 공부했어요.', 'I studied at the library.'], ['공원에서 운동했어요.', 'I exercised in the park.'], ['집에서 청소했어요.', 'I cleaned at home.'], ['집에서 텔레비전을 봤어요.', 'I watched television at home.'],
      ['백화점에서 옷을 샀어요.', 'I bought clothes at the department store.'], ['책방에서 책을 샀어요.', 'I bought a book at the bookshop.'], ['집에서 숙제했어요.', 'I did homework at home.'], ['집에서 쉬었어요.', 'I rested at home.']],
    does: [['공부해요', 'study'], ['운동해요', 'exercise'], ['청소해요', 'clean'], ['빨래해요', 'do laundry'], ['친구를 만나요', 'meet a friend'], ['영화를 봐요', 'watch a film'], ['책을 읽어요', 'read a book'], ['수영해요', 'swim']],
    shall: [['영화를 볼까요', 'watch a film'], ['공부할까요', 'study'], ['운동할까요', 'exercise'], ['커피를 마실까요', 'have coffee'], ['수영할까요', 'swim']],
    take: [['오 분', 'five minutes'], ['십 분', 'ten minutes'], ['십오 분', 'fifteen minutes'], ['이십 분', 'twenty minutes'], ['삼십 분', 'thirty minutes'], ['한 시간', 'one hour']],
    floor: [['일', 'first'], ['이', 'second'], ['삼', 'third'], ['사', 'fourth'], ['오', 'fifth']]
  };
  function two(a) { var x = pickOne(a), y, n = 0; do { y = pickOne(a); } while (y === x && ++n < 20); return [x, y]; }
  // Each scene returns its lines as [Korean, English, optional?]; optional lines are dropped at random.
  var SCENES = [
    { unit: 5, title: 'About me', make: function () {
      var n = pickOne(PG.name), c = pickOne(PG.nat), j = pickOne(PG.job), l = pickOne(PG.learn), f = pickOne(PG.food);
      return [['저는 ' + pt.be(n[0]) + '.', 'I am ' + n[1] + '.'], [c[0] + ' 사람이에요.', 'I am ' + c[1] + '.'], [pt.be(j[0]) + '.', 'I am ' + j[1] + '.', 1],
        ['요즘 ' + pt.obj(l[0]) + ' 배워요.', 'These days I am learning ' + l[1] + '.'], [pt.sub(l[0]) + ' 재미있어요.', l[1].charAt(0).toUpperCase() + l[1].slice(1) + ' is fun.', 1],
        ['저는 ' + pt.obj(f[0]) + ' 좋아해요.', 'I like ' + f[1] + '.', 1], [pt.sub(f[0]) + ' 아주 맛있어요.', f[1].charAt(0).toUpperCase() + f[1].slice(1) + ' is very tasty.', 1]];
    } },
    { unit: 5, title: 'At the restaurant', make: function () {
      var f = two(PG.food), d = pickOne(PG.drink), k = rand(2, 4), nat = ['', '한', '두', '세', '네'][k];
      return [['오늘 친구를 만나요.', 'Today I am meeting a friend.', 1], ['같이 식당에 가요.', 'We go to a restaurant together.'],
        ['저는 ' + pt.obj(f[0][0]) + ' 좋아해요.', 'I like ' + f[0][1] + '.'], ['친구는 ' + pt.obj(f[1][0]) + ' 좋아해요.', 'My friend likes ' + f[1][1] + '.'],
        [f[0][0] + ' 하나하고 ' + f[1][0] + ' 하나 주세요.', 'One ' + (f[0][2] || f[0][1]) + ' and one ' + (f[1][2] || f[1][1]) + ', please.'],
        ['그리고 ' + d[0] + ' ' + nat + ' ' + d[2] + ' 주세요.', 'And ' + k + ' ' + d[3] + ' of ' + d[1] + ', please.', 1],
        ['이 식당은 싸요.', 'This restaurant is cheap.', 1], ['그리고 아주 맛있어요.', 'And it is very tasty.', 1]];
    } },
    { unit: 6, title: 'My week', make: function () {
      var up = rand(6, 8), go = rand(9, 10), back = rand(5, 7), bed = rand(10, 12), p = pickOne(PG.place), d = two(PG.day.slice(0, 5)), a = two(PG.does);
      return [['아침 ' + PG.hour[up] + ' 시에 일어나요.', 'I get up at ' + up + ' in the morning.'], ['그리고 샤워해요.', 'And I take a shower.', 1],
        ['오전 ' + PG.hour[go] + ' 시에 ' + p[0] + '에 가요.', 'I go to ' + p[1] + ' at ' + go + ' a.m.'], ['저녁 ' + PG.hour[back] + ' 시에 집에 와요.', 'I come home at ' + back + ' in the evening.'],
        [d[0][0] + '에 ' + a[0][0] + '.', 'On ' + d[0][1] + ' I ' + a[0][1] + '.'], [d[1][0] + '에 ' + a[1][0] + '.', 'On ' + d[1][1] + ' I ' + a[1][1] + '.', 1],
        ['주말에 쉬어요.', 'At the weekend I rest.', 1], ['밤 ' + PG.hour[bed] + ' 시에 자요.', 'I go to sleep at ' + bed + ' at night.']];
    } },
    { unit: 6, title: 'Shopping', make: function () {
      var d = pickOne(PG.day), sh = pickOne([['백화점', 'the department store'], ['시장', 'the market']]), it = shuffle(PG.item.slice()).slice(0, 3), pr = pickOne(PG.price);
      return [['오늘은 ' + d[0] + '이에요.', 'Today is ' + d[1] + '.', 1], ['날씨가 좋아요.', 'The weather is good.', 1], ['저는 ' + sh[0] + '에 가요.', 'I am going to ' + sh[1] + '.'],
        [pt.top(sh[0]) + ' 복잡해요.', sh[1].charAt(0).toUpperCase() + sh[1].slice(1) + ' is crowded.', 1],
        ['이 ' + pt.top(it[0][0]) + ' 좋지만 비싸요.', 'This ' + it[0][1] + ' is good but expensive.'], ['저 ' + pt.top(it[1][0]) + ' 싸지만 안 좋아요.', 'That ' + it[1][1] + ' is cheap but not good.'],
        ['그럼 ' + pt.obj(it[2][0]) + ' 사요.', 'Then I buy the ' + it[2][1] + '.'], [pt.top(it[2][0]) + ' ' + pr[0] + ' 원이에요.', 'The ' + it[2][1] + ' is ' + pr[1] + ' won.']];
    } },
    { unit: 7, title: 'Yesterday', make: function () {
      var p = two(PG.place), f = pickOne(PG.food), d = pickOne(PG.drink.slice(0, 5)), h = rand(9, 11), did = pickOne(PG.did);
      return [[did[0].replace(/^/, '어제 '), 'Yesterday ' + did[1], 1], ['그리고 친구를 만났어요.', 'And I met a friend.'],
        [p[0][0] + ' 앞에서 만났어요.', 'We met in front of ' + p[0][1] + '.'], ['같이 ' + pt.obj(f[0]) + ' 먹었어요.', 'We ate ' + f[1] + ' together.'],
        [pt.sub(f[0]) + ' 아주 맛있었어요.', 'It was very tasty.', 1], ['그리고 커피숍에서 ' + pt.obj(d[0]) + ' 마셨어요.', 'And we drank ' + d[1] + ' at a coffee shop.', 1],
        ['밤 ' + PG.hour[h] + ' 시에 집에 왔어요.', 'I came home at ' + h + ' at night.']];
    } },
    { unit: 7, title: 'Making plans', make: function () {
      var d = pickOne(PG.day), h = rand(11, 12) - (Math.random() < 0.5 ? 0 : 10), p = two(PG.place), f = pickOne(PG.food), s = pickOne(PG.shall), meal = h > 10 ? ['점심', 'lunch'] : ['저녁', 'dinner'];
      if (h < 5) h += 5;
      return [[d[0] + '에 시간이 있어요?', 'Do you have time on ' + d[1] + '?'], ['같이 ' + meal[0] + '을 먹을까요?', 'Shall we have ' + meal[1] + ' together?'],
        [PG.hour[h] + ' 시에 ' + p[0][0] + ' 앞에서 만날까요?', 'Shall we meet in front of ' + p[0][1] + ' at ' + h + '?'], [pt.obj(f[0]) + ' 먹을까요?', 'Shall we eat ' + f[1] + '?', 1],
        ['그리고 ' + p[1][0] + '에 갈까요?', 'And shall we go to ' + p[1][1] + '?', 1], ['같이 ' + s[0] + '?', 'Shall we ' + s[1] + ' together?', 1]];
    } },
    { unit: 7, title: 'My birthday', make: function () {
      var m = rand(1, 12), day = rand(1, 28), wd = pickOne(PG.day), f = two(PG.food), d = pickOne(PG.drink), h = rand(6, 7);
      return [['제 생일은 ' + PG.month[m] + ' ' + sino(day) + ' 일이에요.', 'My birthday is ' + PG.monthEn[m] + ' ' + day + '.'], [wd[0] + '이에요.', 'It is a ' + wd[1] + '.', 1],
        ['생일에 파티를 해요.', 'I have a party on my birthday.'], ['친구가 우리 집에 와요.', 'My friend comes to our house.', 1], ['저녁 ' + PG.hour[h] + ' 시에 만나요.', 'We meet at ' + h + ' in the evening.', 1],
        ['같이 ' + f[0][0] + '하고 ' + pt.obj(f[1][0]) + ' 먹어요.', 'We eat ' + f[0][1] + ' and ' + f[1][1] + ' together.'], ['그리고 ' + pt.obj(d[0]) + ' 마셔요.', 'And we drink ' + d[1] + '.', 1]];
    } },
    { unit: 8, title: 'My room', make: function () {
      var th = shuffle(POS_THINGS.slice()).slice(0, 3), out = [['여기는 제 방이에요.', 'This is my room.'], ['방에 침대하고 책상이 있어요.', 'There is a bed and a desk in the room.']];
      var none = pickOne([['소파', 'sofa'], ['텔레비전', 'television'], ['냉장고', 'refrigerator']]);
      th.forEach(function (t, i) {
        var p = pickOne(POS.slice(0, 6)), ref = pickOne((p[0] === '안' ? POS_BOXES.slice(0, 2) : POS_REFS.slice(0, 3)).filter(function (r) { return r[0] !== t[0]; }));
        out.push([(i === 1 ? pt.top(t[0]) : pt.sub(t[0])) + ' ' + ref[0] + ' ' + p[0] + '에 있어요.', 'The ' + t[1] + ' is ' + p[1].split(' / ')[0] + ' the ' + ref[1] + '.', i === 2 ? 1 : 0]);
      });
      out.push([pt.top(none[0]) + ' 없어요.', 'There is no ' + none[1] + '.', 1]);
      return out;
    } },
    { unit: 8, title: 'Asking the way', make: function () {
      var p = two(PG.near), w = pickOne([['이쪽', 'this way'], ['왼쪽', 'to the left'], ['오른쪽', 'to the right'], ['앞', 'ahead']]), pos = pickOne([['옆', 'beside'], ['앞', 'in front of'], ['뒤', 'behind']]), t = pickOne(PG.take.slice(0, 4));
      return [['이 근처에 ' + pt.sub(p[0][0]) + ' 있어요?', 'Is there a ' + p[0][1] + ' around here?'], ['네, 있어요.', 'Yes, there is.'], [pt.ro(w[0]) + ' 쭉 가세요.', 'Go straight ' + w[1] + '.'],
        ['그럼 ' + pt.sub(p[1][0]) + ' 있어요.', 'Then there is a ' + p[1][1] + '.'], [pt.top(p[0][0]) + ' ' + p[1][0] + ' ' + pos[0] + '에 있어요.', 'The ' + p[0][1] + ' is ' + pos[1] + ' the ' + p[1][1] + '.'],
        ['여기에서 ' + p[0][0] + '까지 ' + t[0] + '쯤 걸려요.', 'It takes about ' + t[1] + ' from here to the ' + p[0][1] + '.', 1], ['고맙습니다.', 'Thank you.', 1]];
    } },
    { unit: 8, title: 'At the supermarket', make: function () {
      var a = goodPair(), b, n = 0, w = two(SHOP_WAYS);
      do { b = goodPair(); } while ((b[0][0] === a[0][0] || b[1][0] === a[0][0]) && ++n < 20);
      return [[a[0][0] + subjMark(a[0][0]) + ' 어디에 있어요?', 'Where' + isAre(a[0]) + 'the ' + a[0][1] + '?'], [w[0][0] + '으로 쭉 가세요.', 'Go straight ' + w[0][1] + '.'],
        [a[0][0] + topMark(a[0][0]) + ' ' + a[1][0] + ' 옆에 있어요.', 'The ' + a[0][1] + isAre(a[0]) + 'next to the ' + a[1][1] + '.'],
        [b[0][0] + topMark(b[0][0]) + ' 어디에 있어요?', 'And where' + isAre(b[0]) + 'the ' + b[0][1] + '?'], [w[1][0] + '으로 쭉 가세요.', 'Go straight ' + w[1][1] + '.'],
        [b[1][0] + ' 옆에 있어요.', (b[0][1] === 'vegetables' ? 'They are' : 'It is') + ' next to the ' + b[1][1] + '.'], ['고맙습니다.', 'Thank you.', 1]];
    } },
    { unit: 8, title: 'Going to school', make: function () {
      var n = pickOne(PG.near), t = pickOne(PG.take), fl = pickOne(PG.floor), fl2 = pickOne(PG.floor), pos = pickOne([['옆', 'beside'], ['앞', 'in front of']]), up = rand(7, 9);
      return [['우리 집은 ' + n[0] + ' 근처에 있어요.', 'Our house is near the ' + n[1] + '.', 1], ['저는 아침 ' + PG.hour[up] + ' 시에 학교에 가요.', 'I go to school at ' + up + ' in the morning.'],
        ['집에서 학교까지 ' + t[0] + ' 걸려요.', 'It takes ' + t[1] + ' from home to school.'], ['교실은 ' + fl[0] + ' 층에 있어요.', 'The classroom is on the ' + fl[1] + ' floor.'],
        ['화장실은 교실 ' + pos[0] + '에 있어요.', 'The rest room is ' + pos[1] + ' the classroom.', 1], ['식당은 ' + fl2[0] + ' 층에 있어요.', 'The cafeteria is on the ' + fl2[1] + ' floor.'],
        ['식당에서 점심을 먹어요.', 'I eat lunch in the cafeteria.', 1]];
    } }
  ];
  function makePassage() {
    var ok = SCENES.filter(function (s) { return unitActive(s.unit); });
    if (!ok.length) return null;
    // Favour the newest units: half the time pick from the two highest active ones.
    var top = ok[ok.length - 1].unit, pool = Math.random() < 0.5 ? ok.filter(function (s) { return s.unit >= top - 1; }) : ok;
    var sc = pickOne(pool), lines = sc.make().filter(function (l) { return !l[2] || Math.random() < 0.65; });
    return { ko: lines.map(function (l) { return l[0]; }).join(' '), lines: lines, title: sc.title };
  }
  var readDrill = { set: 'pass', q: null, queue: [], since: 0, shown: false, t0: 0, secs: 0, total: 0, smooth: 0, blocks: 0, time: 0 };
  function readPool() {
    var seen = {}, out = [];
    function add(ko, en) { ko = String(ko || ''); if (ko && !seen[ko] && !/[+:=→A-Za-z]/.test(ko)) { seen[ko] = true; out.push({ ko: ko, en: en, sound: soundOf[ko] || null }); } }
    if (readDrill.set === 'new') {
      var known = {};
      lessons.forEach(function (L) { (L.vocab || []).forEach(function (v) { known[v.ko] = true; }); });
      // The next unit's own words first in the mix, then the extra list.
      lessons.forEach(function (L) { if (!isActive(L)) (L.vocab || []).forEach(function (v) { add(v.ko, String(v.en || '').replace(/ · .*$/, '')); out[out.length - 1].from = String(L.title).split(':')[0]; }); });
      READ_NEW.forEach(function (w) { if (!known[w[0]]) out.push({ ko: w[0], en: w[1], sound: w[2] || null, extra: true }); });
      return out;
    }
    lessons.forEach(function (L) {
      if (!isActive(L)) return;
      if (readDrill.set === 'words') (L.vocab || []).forEach(function (v) { add(v.ko, String(v.en || '').replace(/ · .*$/, '')); });
      if (readDrill.set === 'lines') {
        (L.dialogues || []).forEach(function (d) { add(d.q, String(d.en || '').split(' / ')[0]); add(d.a, String(d.en || '').split(' / ')[1]); });
        (L.grammar || []).forEach(function (g) { (g.examples || []).forEach(function (ex) { add(ex.ko, ex.en); }); });
      }
      if (readDrill.set === 'sound') {
        (L.vocab || []).concat(L.chunks || []).forEach(function (v) { if (v.sound) add(v.ko, v.en); });
        (L.grammar || []).forEach(function (g) { (g.forms || []).forEach(function (f) { if (f.sound) add(f.to); if (f.from_sound) add(f.from); }); });
      }
    });
    return out;
  }
  function nextRead() {
    var d = readDrill;
    if (d.queue.length && d.since >= 2) { d.q = d.queue.shift(); d.since = 0; }
    else {
      var pool = d.set === 'pass' ? null : readPool(), prev = d.q && d.q.ko, n = 0;
      do { d.q = pool ? (pool.length ? pickOne(pool) : null) : makePassage(); } while (d.q && d.q.ko === prev && ++n < 5);
      d.since++;
    }
    d.shown = false; d.t0 = Date.now();
  }
  function renderRead() {
    var d = readDrill;
    if (!d.q) nextRead();
    var q = d.q, blocks = q ? q.ko.replace(/[^가-힣]/g, '').length : 0;
    function grade(ok) {
      d.total++; if (ok) { d.smooth++; d.blocks += blocks; d.time += d.secs; } else { d.queue.push(q); d.since = 0; }
      nextRead(); render();
    }
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Read aloud'),
        h('p', { class: 'k-muted' }, 'Sound it out loud, then tap Done and check yourself against the voice. Not part of daily review.'),
        h('div', { class: 'k-row', style: 'margin-bottom:10px' }, [['pass', 'Passages'], ['lines', 'Sentences'], ['new', 'New words'], ['words', 'My words'], ['sound', 'Sound changes']].map(function (t) {
          return h('button', { class: 'k-btn small' + (d.set === t[0] ? ' primary' : ''), onclick: function () { d.set = t[0]; d.q = null; d.queue = []; d.total = d.smooth = d.blocks = d.time = 0; render(); } }, t[1]);
        })),
        !q ? h('p', { class: 'k-muted' }, 'Nothing in this set yet.') : [
          h('div', { class: 'k-card k-listen' },
            h('span', { class: 'k-card-tag' }, q.lines ? 'Passage' : q.extra ? 'New word · not in your book' : q.from ? 'New word · ' + q.from : 'Read aloud'),
            d.shown ? speakBtn(q.ko) : null,
            h('div', { class: 'k-front k-read' + (q.lines ? ' passage' : blocks > 8 ? ' long' : ''), lang: 'ko' }, q.ko),
            d.shown ? h('div', { class: 'k-back' },
              q.sound ? [h('div', { class: 'k-note' }, 'sounds like'), h('div', { class: 'k-answer', lang: 'ko' }, q.sound)] : null,
              q.en ? h('div', { class: 'k-note' }, q.en) : null,
              q.lines ? h('div', { class: 'k-note' }, q.title) : null,
              q.lines ? h('div', { class: 'k-examples k-read-lines' }, q.lines.map(function (l) {
                return h('div', { class: 'k-ex' }, h('div', { class: 'k-ex-ko', lang: 'ko' }, l[0], speakBtn(l[0], 'k-speak inline')), h('small', null, l[1]));
              })) : null,
              h('div', { class: 'k-note' }, 'You took ' + d.secs.toFixed(1) + ' s for ' + blocks + ' block' + (blocks === 1 ? '' : 's') + '.'),
              h('div', { class: 'k-row', style: 'justify-content:center;margin-top:8px' },
                h('button', { class: 'k-btn small', onclick: function () { speak(q.ko); } }, '🔊 Again'),
                h('button', { class: 'k-btn small', onclick: function () { speak(q.ko, 0.55); } }, '🐢 Slowly')))
              : h('div', { class: 'k-hint' }, 'Say it out loud before you tap.')),
          d.shown ? h('div', { class: 'k-grades', style: 'grid-template-columns:1fr 1fr' },
            h('button', { class: 'k-grade again', onclick: function () { grade(false); } }, 'Stumbled'),
            h('button', { class: 'k-grade good', onclick: function () { grade(true); } }, 'Read it right'))
            : h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () {
              d.secs = (Date.now() - d.t0) / 1000; d.shown = true; speak(q.ko); render();
            } }, 'Done, let me hear it')],
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' }, h('span', { class: 'k-muted' },
          d.total ? d.smooth + ' of ' + d.total + ' right' + (d.blocks ? ' · ' + (d.time / d.blocks).toFixed(1) + ' s per block' : '') : ''))),
      h('div', { class: 'k-section' },
        h('h2', null, 'How to use it'),
        h('ul', { class: 'k-numnotes' },
          h('li', null, 'Passages are put together fresh each time from the words and grammar of your units so far, so no two are the same. They are not from the book. After you tap Done you can hear the whole thing or one sentence at a time.'),
          h('li', null, 'New words are real words you have not learned: Unit 9 ones that are coming, and everyday words from outside your book. You cannot recall them, so you have to sound them out. They are never added to your review cards.'),
          h('li', null, 'A batchim followed by ㅇ slides over: 받아 is said 바다. The card shows "sounds like" when that happens.'),
          h('li', null, 'Watch the seconds per block. Around 1 second is sounding out; under half a second is reading.'),
          h('li', null, 'Stumbled cards come back after two others.'))));
  }
  // Sentence building for every unit (Jalyn asked for the directions drill's "Build it" on the other
  // units, 14 Dec 2026). The sentences are the book's own: every dialogue line and grammar example of
  // the active units that has `parts`. The parts say where the words and the markers are, so each
  // marker becomes its own tile, and the bank adds markers that would be wrong there (the other half
  // of the pair, or the wrong job). 은/는 and 이/가 are accepted for each other, as the book allows.
  var SB_MARK = { '은': ['는', '을'], '는': ['은', '를'], '이': ['가', '을'], '가': ['이', '를'], '을': ['를', '이'], '를': ['을', '가'],
    '에': ['에서'], '에서': ['에', '까지'], '로': ['으로', '에서'], '으로': ['로', '에서'], '까지': ['에서'], '하고': [] };
  // 에 and (으)로 are not offered against each other: 시장에 가요 and 시장으로 가요 are both right.
  var SB_ROLES = ['topic', 'subject', 'object', 'place', 'time', 'linker', 'other'];
  function sbTokens(text, parts) {
    if (!parts || !parts.length || !partsFit(text, parts)) return null;
    var words = [], pos = 0; text = String(text);
    parts.forEach(function (p) {
      var gap = !words.length;
      while (pos < text.length && !isLetter(text[pos])) { gap = true; pos++; }
      pos += lettersOnly(p.w).length;
      if (gap) words.push([]);
      words[words.length - 1].push(p);
    });
    var out = [];
    words.forEach(function (w) {
      var last = w[w.length - 1];
      if (w.length > 1 && SB_MARK[last.w] && SB_ROLES.indexOf(last.role) >= 0) {
        out.push({ t: w.slice(0, -1).map(function (p) { return p.w; }).join('') }); out.push({ t: last.w, m: true });
      } else out.push({ t: w.map(function (p) { return p.w; }).join('') });
    });
    return out;
  }
  var sbDrill = { unit: 'all', q: null, queue: [], since: 0, built: [], picked: null, right: 0, total: 0 };
  function sbPool() {
    var out = [], seen = {};
    function add(L, ko, en, parts) {
      if (!ko || !en || seen[ko] || /[+:=→]/.test(ko)) return;
      var toks = sbTokens(ko, parts);
      if (!toks || toks.length < 3 || toks.length > 11) return;
      seen[ko] = true; out.push({ ko: ko, en: en, toks: toks, unit: String(L.title).split(':')[0] });
    }
    lessons.forEach(function (L) {
      if (!isActive(L) || (sbDrill.unit !== 'all' && sbDrill.unit !== L.id)) return;
      (L.dialogues || []).forEach(function (d) {
        var en = String(d.en || '').split(' / ');
        add(L, d.q, en[0], d.q_parts); if (en.length === 2) add(L, d.a, en[1], d.a_parts);
      });
      (L.grammar || []).forEach(function (g) { (g.examples || []).forEach(function (ex) { add(L, ex.ko, ex.en, ex.parts); }); });
    });
    return out;
  }
  function sbNext() {
    var d = sbDrill;
    if (d.queue.length && d.since >= 2) { d.q = d.queue.shift(); d.since = 0; }
    else {
      var pool = sbPool(), prev = d.q && d.q.ko, n = 0, s;
      if (!pool.length) { d.q = null; return; }
      do { s = pickOne(pool); } while (s.ko === prev && ++n < 5);
      var used = {}, extra = [];
      s.toks.forEach(function (t) { if (t.m) used[t.t] = true; });
      Object.keys(used).forEach(function (k) { SB_MARK[k].forEach(function (x) { if (!used[x] && extra.indexOf(x) < 0) extra.push(x); }); });
      // 은/는 and 이/가 swap freely, so neither is offered as a decoy for the other pair.
      extra = extra.filter(function (x) { return !((used['은'] || used['는']) && (x === '이' || x === '가')) && !((used['이'] || used['가']) && (x === '은' || x === '는')) || SB_MARK[x] && used[SB_MARK[x][0]]; });
      d.q = { ko: s.ko, en: s.en, unit: s.unit, toks: s.toks, bank: shuffle(s.toks.concat(shuffle(extra).slice(0, 3).map(function (x) { return { t: x, m: true }; }))) };
      d.since++;
    }
    d.picked = null; d.built = [];
  }
  function sbKey(toks) {
    return toks.map(function (t) { return t.m ? (t.t === '은' ? '이' : t.t === '는' ? '가' : t.t) : t.t; }).join('|');
  }
  function renderSentenceBuild() {
    var d = sbDrill, units = lessons.filter(function (L) { return isActive(L) && ((L.dialogues || []).length || (L.grammar || []).length); });
    if (!d.q) sbNext();
    var q = d.q, done = d.picked !== null, ok = done && q && sbKey(d.picked) === sbKey(q.toks);
    var exact = ok && d.picked.map(function (t) { return t.t; }).join('|') === q.toks.map(function (t) { return t.t; }).join('|');
    function label(t) { return t.t; }
    function shown(toks) { return toks.map(function (t, n) { return (n && !t.m ? ' ' : '') + t.t; }).join(''); }
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Build the sentence'),
        h('p', { class: 'k-muted' }, 'Put the Korean together from the tiles, markers included: a marker sticks to the word you put before it. A few tiles are decoys. The sentences are from your units. Not part of daily review.'),
        h('div', { class: 'k-row', style: 'margin-bottom:10px' },
          h('select', { class: 'k-select', onchange: function (e) { d.unit = e.target.value; d.q = null; d.queue = []; d.right = d.total = 0; render(); } },
            [h('option', { value: 'all', selected: d.unit === 'all' }, 'All units')].concat(units.map(function (L) {
              return h('option', { value: L.id, selected: d.unit === L.id }, String(L.title).split(':')[0]);
            })))),
        !q ? h('p', { class: 'k-muted' }, 'No sentences with a breakdown in this unit yet.') : [
          h('div', { class: 'k-card k-listen' },
            h('span', { class: 'k-card-tag' }, 'Build it · ' + q.unit),
            done ? speakBtn(q.ko) : null,
            h('div', { class: 'k-note', style: 'font-size:17px' }, q.en),
            h('div', { class: 'k-build-line' + (done ? (ok ? ' ok' : ' miss') : ''), lang: 'ko' }, d.built.length ? d.built.map(function (i, n) {
              return h('button', { class: 'k-tile' + (q.bank[i].m && n ? ' mk stuck' : ''), disabled: done, title: 'Take back', onclick: function () { d.built.splice(n, 1); render(); } }, label(q.bank[i]));
            }) : h('span', { class: 'k-muted' }, 'Tap the words in order')),
            done ? h('div', { class: 'k-back' },
              ko('div', 'k-answer', q.ko),
              ok ? (exact ? null : h('div', { class: 'k-note' }, 'Right. The book has it with the marker shown above; 은/는 and 이/가 both work here.'))
                : h('div', { class: 'k-note k-marker-miss' }, 'You built "' + shown(d.picked) + '". The order follows the book\'s sentence.'),
              null)
              : h('div', { class: 'k-build-bank' }, q.bank.map(function (t, i) {
                var used = d.built.indexOf(i) >= 0;
                return h('button', { class: 'k-tile' + (used ? ' used' : ''), lang: 'ko', disabled: used, onclick: function () { d.built.push(i); render(); } }, label(t));
              }))),
          done ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { sbNext(); render(); } }, 'Next')
            : h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', disabled: !d.built.length, onclick: function () {
              d.picked = d.built.map(function (i) { return q.bank[i]; }); d.total++;
              if (sbKey(d.picked) === sbKey(q.toks)) d.right++; else { d.queue.push(q); d.since = 0; }
              render();
            } }, 'Check')],
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' }, h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))));
  }
  // Test prep (Jalyn sent the teacher's whiteboard for the written and listening test of 17 Dec 2026).
  // `say` is the board's English → Korean list, `ans` its four questions with the sample answers the
  // teacher boxed, `fill` its two fill-in boxes. `mine: true` marks Korean the board left blank and
  // Claude supplied from the units; the card says so. [english, korean, other accepted spellings...]
  var TEST_PREP = {
    say: [
      ['What are you doing?', '뭐 해요?'],
      ['What do you want?', '뭐 원해요?'],
      ['Where are you going?', '어디에 가요?'],
      ['I\'m going to the park.', '공원에 가요.'],
      ['I exercise from Wednesday to Thursday.', '수요일부터 목요일까지 운동해요.'],
      ['On Wednesdays I go to school.', '수요일에는 학교에 가요.'],
      ['I go to school on Wednesdays but not on Thursdays.', '수요일에는 학교에 가지만 목요일에는 학교에 안 가요.'],
      ['What time shall we meet?', '몇 시에 만날까요?'],
      ['Shall we watch a movie tomorrow?', '내일 영화 볼까요?', '내일 영화를 볼까요?'],
      ['Then how about Saturday?', '그럼 토요일은 어때요?'],
      ['How about Sunday?', '일요일은 어때요?'],
      ['How about Monday?', '월요일은 어때요?'],
      ['How long does it take?', '얼마나 걸려요?'],
      ['It takes about 10 minutes.', '십 분쯤 걸려요.', '10분쯤 걸려요.'],
      ['What floor is the restaurant on?', '식당이 몇 층에 있어요?', '식당은 몇 층에 있어요?'],
      ['Go straight forward.', '앞으로 쭉 가세요.'],
      ['Hello? (on the phone)', '여보세요.'],
      ['Excuse me. (to get attention)', '저기요.'],
      ['Okay. (two ways)', '좋아요. 괜찮아요.', '좋아요', '괜찮아요'],
      ['Wait a minute, please.', '잠깐만 기다리세요.'],
      ['May I ask who\'s calling?', '실례지만 누구세요?'],
      ['What did you do yesterday?', '어제 뭐 했어요?'],
      ['What do you do at weekends?', '주말에는 뭐 해요?'],
      ['What day is it today?', '오늘은 무슨 요일이에요?', '오늘이 무슨 요일이에요?'],
      ['Where shall we meet?', '어디에서 만날까요?'],
      ['What time is it now?', '지금 몇 시예요?'],
      ['It\'s 1:10 a.m.', '오전 한 시 십 분이에요.', { mine: true }],
      ['It\'s 11:20 p.m.', '오후 열한 시 이십 분이에요.', { mine: true }],
      ['It\'s 1:20 p.m.', '오후 한 시 이십 분이에요.', { mine: true }],
      ['Where is the bank?', '은행이 어디에 있어요?', '은행은 어디에 있어요?', { mine: true }],
      ['Thank you.', '고맙습니다.', '감사합니다.', { mine: true }]],
    ans: [
      ['오늘 뭐 해요?', '오늘 친구를 만나요.', 'What are you doing today? · I\'m meeting a friend today.', 'book p.76'],
      ['오늘 학교에 가요?', '아니요, 안 가요.', 'Are you going to school today? · No, I\'m not.', 'book p.81'],
      ['지금 몇 시예요?', '한 시 이십 분이에요.', 'What time is it now? · It\'s 1:20.', 'book p.90'],
      ['오늘이 며칠이에요?', '오늘은 사월 십팔일이에요.', 'What is the date today? · Today is 18 April.', 'book p.105']],
    fill: [
      ['키산 씨는 지금 학교', ' 가요.', '에', ['에', '을', '가'], 'Kisan is going to school now. A place you go to takes 에.'],
      ['애니 씨는 오늘 옷', ' 사요.', '을', ['을', '를', '이'], 'Annie is buying clothes today. What she buys takes 을/를; 옷 ends in a batchim, so 을.'],
      ['김치', ' 맛있어요.', '가', ['가', '이', '를'], 'Kimchi is tasty. 맛있어요 describes, so there is no object: 가 after a vowel. 김치는 is also right.'],
      ['오늘은 ', ' 요일이에요?', '무슨', ['몇', '무슨', '뭐'], 'What day is it today? 무슨 + noun = which / what kind of.'],
      ['지금 ', ' 시예요?', '몇', ['몇', '무슨', '뭐'], 'What time is it now? 몇 asks for a number: 몇 시, 몇 층, 몇 개.'],
      ['이름이 ', '예요?', '뭐', ['몇', '무슨', '뭐'], 'What is your name? 뭐 stands alone as "what".']]
  };
  // The oral test board (second photo): the teacher asks, Jalyn answers. The circled parts change on
  // the day, so the date cards add today's real answer and the phone card makes up a number each time
  // (the board's own numbers are classmates' and are not copied here).
  var TP_ORAL = [
    ['오늘은 며칠이에요?', '오늘은 오월 이십오일이에요.', 'What is the date today? · Today is 25 May.', 'date'],
    ['오늘은 무슨 요일이에요?', '오늘은 수요일이에요.', 'What day is it today? · Today is Wednesday.', 'day'],
    ['내일 뭐 해요?', '내일 친구를 만나요.', 'What are you doing tomorrow? · I\'m meeting a friend tomorrow.'],
    ['몇 시에 친구를 만나요?', '세 시에 친구를 만나요.', 'What time are you meeting your friend? · I\'m meeting my friend at three.', '', 'Only the time changes. Hours are native: 한 두 세 네 다섯 … 시.'],
    ['내일 영화 볼까요?', '네, 좋아요.', 'Shall we watch a movie tomorrow? · Yes, sounds good.'],
    ['어디에서 만날까요?', '커피숍에서 만나요.', 'Where shall we meet? · Let\'s meet at the coffee shop.', '', 'Meeting happens AT a place, so 에서.'],
    ['커피숍은 어디에 있어요?', '명동 백화점 안에 있어요.', 'Where is the coffee shop? · It is inside Myeongdong Department Store.', '', 'The circled word changes with the picture: 안 inside, 앞 in front, 옆 beside, 뒤 behind, 위 on, 아래 under.'],
    ['지하철역에서 명동 백화점까지 얼마나 걸려요?', '오 분 걸려요.', 'How long does it take from the subway station to Myeongdong Department Store? · It takes 5 minutes.', '', 'Minutes are Sino-Korean: 오 분, 십 분, 이십 분. The board writes 5분.'],
    ['전화번호 좀 가르쳐 주세요.', '', 'Please tell me your phone number. · It\'s …', 'phone']];
  var TP_DIG = ['공', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
  function tpSino(n) { return (n >= 20 ? TP_DIG[Math.floor(n / 10)] : '') + (n >= 10 ? '십' : '') + (n % 10 ? TP_DIG[n % 10] : ''); }
  var TP_HOUR = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
  var TP_MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var TP_DAY = [['일', 'Sunday'], ['월', 'Monday'], ['화', 'Tuesday'], ['수', 'Wednesday'], ['목', 'Thursday'], ['금', 'Friday'], ['토', 'Saturday']];
  var TP_POS = [['안', 'inside'], ['앞', 'in front of'], ['옆', 'beside'], ['뒤', 'behind']];
  // board = true gives the board's own answers; otherwise the circled part of each answer is drawn at
  // random and shown as a cue, the way the teacher's pictures give it (Jalyn: "really bad at oral").
  function tpOral(board) {
    var now = new Date();
    function rd(t) { return t.split('').map(function (c) { return TP_DIG[+c]; }).join(''); }
    function rnd(n) { return Math.floor(Math.random() * n); }
    function month(m) { return (m === 6 ? '유' : m === 10 ? '시' : tpSino(m)) + '월'; }
    return TP_ORAL.map(function (o, n) {
      var x = { q: o[0], ko: o[1], en: o[2], ref: 'the teacher asks', note: o[4] || '', kind: o[3] || '' }, q = o[2].split(' · ')[0], v, w;
      if (n === 0) {
        v = board ? 5 : 1 + rnd(12); w = board ? 25 : 1 + rnd(28);
        x.key = month(v) + ' ' + tpSino(w) + '일'; x.swap = '며칠'; x.cue = '📅 ' + w + ' ' + TP_MONTH[v - 1];
        x.ko = '오늘은 ' + x.key + '이에요.'; x.en = q + ' · Today is ' + w + ' ' + TP_MONTH[v - 1] + '.';
        x.note = 'Month and day are Sino-Korean; 6월 is 유월 and 10월 is 시월. For real today: ' + month(now.getMonth() + 1) + ' ' + tpSino(now.getDate()) + '일.';
      } else if (n === 1) {
        v = TP_DAY[board ? 3 : rnd(7)];
        x.key = v[0] + '요일'; x.swap = '무슨 요일'; x.cue = '📅 ' + v[1]; x.ko = '오늘은 ' + x.key + '이에요.'; x.en = q + ' · Today is ' + v[1] + '.';
        x.note = 'For real today: ' + TP_DAY[now.getDay()][0] + '요일.';
      } else if (n === 2) { x.key = '친구를 만나요'; x.swap = '뭐 해요'; x.cue = '👫 meet a friend'; }
      else if (n === 3) {
        v = board ? 3 : 1 + rnd(12);
        x.key = TP_HOUR[v] + ' 시'; x.swap = '몇 시'; x.cue = '🕒 ' + v + ':00'; x.ko = x.key + '에 친구를 만나요.'; x.en = q + ' · I\'m meeting my friend at ' + v + '.';
        x.note = 'Hours are native numbers: 한 두 세 네 다섯 여섯 일곱 여덟 아홉 열 열한 열두 + 시.';
      } else if (n === 4) { x.cue = '👍 say yes'; x.note = 'Nothing to swap: agree with 네, 좋아요.'; }
      else if (n === 5) { x.key = '커피숍'; x.swap = '어디'; x.cue = '☕ the coffee shop'; x.note = 'Meeting happens AT a place, so 에서.'; }
      else if (n === 6) {
        v = TP_POS[board ? 0 : rnd(4)];
        x.key = '명동 백화점 ' + v[0]; x.swap = '어디'; x.cue = '🏬 ' + v[1] + ' Myeongdong Department Store'; x.ko = x.key + '에 있어요.';
        x.en = q + ' · It is ' + v[1] + ' Myeongdong Department Store.'; x.note = 'Place + position word + 에 있어요. 안 inside, 앞 in front, 옆 beside, 뒤 behind.';
      } else if (n === 7) {
        v = board ? 5 : [5, 10, 15, 20, 30][rnd(5)];
        x.key = tpSino(v) + ' 분'; x.swap = '얼마나'; x.cue = '⏱ ' + v + ' minutes'; x.ko = x.key + ' 걸려요.'; x.en = q + ' · It takes ' + v + ' minutes.';
        x.note = 'Minutes are Sino-Korean: 오 분, 십 분, 이십 분.';
      } else {
        var a = '', b = '', i;
        for (i = 0; i < 8; i++) { if (i < 4) a += rnd(10); else b += rnd(10); }
        var end = '2459'.indexOf(b[3]) >= 0 ? '예요' : '이에요';
        x.cue = '☎ ' + a + '-' + b; x.ko = rd(a) + '의 ' + rd(b) + end + '.';
        x.en = 'Please tell me your phone number. · It\'s ' + a + '-' + b + '.';
        x.note = 'A made-up number; practise your own too. One digit at a time, Sino-Korean, 0 = 공, and the dash is 의 (said 에). ' + end + ' because ' + TP_DIG[+b[3]] + (end === '예요' ? ' ends in a vowel.' : ' ends in a batchim.');
      }
      if (x.swap) x.note = 'Echo the question: put ' + x.key + ' where ' + x.swap + ' was, ' + ['keep the rest', 'keep the rest', 'keep 내일', 'keep the rest', '', 'keep 에서; 만날까요 becomes 만나요', 'keep 에 있어요', 'drop the from-to part'][n] + '. ' + x.note;
      return x;
    });
  }
  var tp = { mode: 'say', deck: null, q: null, shown: false, typed: '', picked: null, done: 0, missed: 0 };
  function tpItems(mode) {
    var T = TEST_PREP;
    if (mode === 'fill') return T.fill.map(function (f) { return { pre: f[0], post: f[1], answer: f[2], choices: f[3], why: f[4], ko: f[0] + f[2] + f[1] }; });
    if (mode === 'oral') return tpOral();
    if (mode === 'ans') return T.ans.map(function (a) { return { q: a[0], ko: a[1], en: a[2], ref: a[3] }; });
    var out = T.say.map(function (s) {
      var alts = s.slice(1).filter(function (x) { return typeof x === 'string'; });
      return { en: s[0], ko: s[1], alts: alts, mine: typeof s[s.length - 1] === 'object' };
    });
    if (mode === 'ear') T.ans.forEach(function (a) { var e = a[2].split(' · '); out.push({ en: e[1], ko: a[1], alts: [a[1]] }); if (!out.some(function (o) { return o.ko === a[0]; })) out.push({ en: e[0], ko: a[0], alts: [a[0]] }); });
    return out;
  }
  function tpNext() {
    var d = tp;
    if (!d.deck || !d.deck.length) { d.deck = d.mode === 'oral' && !d.mix ? tpItems('oral') : shuffle(tpItems(d.mode)); d.done = d.missed = 0; d.size = d.deck.length; }
    d.q = d.deck.shift(); d.shown = false; d.typed = ''; d.picked = null;
    if (d.mode === 'ear' && d.q) speak(d.q.ko);
    d.seeQ = false;
    if (d.mode === 'oral' && d.q) speak(d.q.q);
  }
  function tpSame(a, b) { function n(s) { return String(s).replace(/[^가-힣0-9]/g, ''); } return n(a) === n(b); }
  function renderTestPrep() {
    var d = tp;
    if (!d.q && !d.finished) tpNext();
    var q = d.q || {}, typed = d.typed.trim(), match = typed && q.alts && q.alts.some(function (a) { return tpSame(typed, a); });
    function setMode(m) { d.mode = m; d.deck = null; d.q = null; render(); }
    function grade(ok) {
      if (ok) d.done++; else { d.missed++; d.deck.splice(Math.min(2, d.deck.length), 0, q); }
      if (!d.deck.length) { d.q = null; d.finished = true; d.deck = null; render(); return; }
      tpNext(); render();
    }
    function reveal() { if (!d.shown) { d.shown = true; if (d.mode !== 'ear') speak(q.ko); render(); } }
    var qa = d.mode === 'ans' || d.mode === 'oral';
    var input = d.mode === 'say' && !d.shown ? h('input', { class: 'k-search k-type', type: 'text', lang: 'ko', placeholder: 'Write it (optional), then Check', value: d.typed,
      autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Your answer',
      oninput: function (e) { d.typed = e.target.value; },
      onkeydown: function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); reveal(); } } }) : null;
    var card;
    if (d.finished) {
      card = h('div', { class: 'k-card k-listen' }, h('div', { class: 'k-front', style: 'font-size:22px' }, 'Whole board done'),
        h('div', { class: 'k-note' }, d.missed ? d.missed + ' needed a second go.' : 'Every one right first time.'),
        h('button', { class: 'k-btn primary', style: 'margin-top:10px', onclick: function () { d.finished = false; tpNext(); render(); } }, 'Go again'));
    } else if (d.mode === 'fill') {
      var done = d.picked !== null, ok = done && d.picked === q.answer;
      card = [h('div', { class: 'k-card k-listen' },
        h('span', { class: 'k-card-tag' }, 'Fill in · answer not on the board'),
        done ? speakBtn(q.ko) : null,
        h('div', { class: 'k-front k-marker', lang: 'ko' }, q.pre, h('span', { class: 'k-gap wide' + (done ? (ok ? ' ok' : ' miss') : '') }, done ? q.answer : ' '), q.post),
        done ? h('div', { class: 'k-back' },
          ok ? null : h('div', { class: 'k-note k-marker-miss' }, 'You picked "' + d.picked + '". It is "' + q.answer + '".'),
          h('div', { class: 'k-note' }, q.why)) : h('div', { class: 'k-hint' }, 'Which one goes in the gap?')),
        done ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { grade(ok); } }, 'Next')
          : h('div', { class: 'k-grades k-marker-choices', style: 'grid-template-columns:repeat(3,1fr)' }, q.choices.map(function (c) {
            return h('button', { class: 'k-grade', lang: 'ko', onclick: function () { d.picked = c; render(); } }, c);
          }))];
    } else {
      card = [h('div', { class: 'k-card k-listen' },
        h('span', { class: 'k-card-tag' }, d.mode === 'ear' ? 'Listen' : qa ? (d.mode === 'oral' ? 'Oral · ' : 'Answer it · ') + q.ref : q.mine ? 'Say it · Korean not on the board' : 'Say it'),
        d.shown || qa ? speakBtn(qa && !d.shown ? q.q : q.ko) : null,
        d.mode === 'ear' ? (d.shown ? null : h('div', { class: 'k-front', style: 'font-size:22px' }, h('button', { class: 'k-btn', onclick: function () { speak(q.ko); } }, '🔊 Play again'), ' ', h('button', { class: 'k-btn', onclick: function () { speak(q.ko, 0.55); } }, '🐢')))
          : d.mode === 'oral' ? [
            d.shown || d.seeQ ? ko('div', 'k-front k-read long', q.q)
              : h('div', { class: 'k-front', style: 'font-size:22px' }, h('button', { class: 'k-btn', onclick: function () { speak(q.q); } }, '🔊 Again'), ' ', h('button', { class: 'k-btn', onclick: function () { speak(q.q, 0.55); } }, '🐢'), ' ', h('button', { class: 'k-btn', onclick: function () { d.seeQ = true; render(); } }, 'See it')),
            q.cue ? h('div', { class: 'k-tp-cue' }, q.cue) : null]
          : qa ? ko('div', 'k-front k-read long', q.q)
            : h('div', { class: 'k-front', style: 'font-size:20px' }, q.en),
        d.shown ? h('div', { class: 'k-back' },
          d.mode === 'oral' && q.key ? h('div', { class: 'k-answer', lang: 'ko' }, markText(q.ko, [q.key])) : ko('div', 'k-answer', q.ko),
          d.mode === 'say' && q.alts.length > 1 ? h('div', { class: 'k-note', lang: 'ko' }, 'also: ' + q.alts.slice(1).join(' · ')) : null,
          d.mode === 'say' ? null : h('div', { class: 'k-note' }, q.en),
          d.mode === 'ans' ? h('div', { class: 'k-note' }, 'The teacher\'s sample answer. Yours can be anything true that fits.') : null,
          d.mode === 'oral' && q.note ? h('div', { class: 'k-note', lang: 'ko' }, q.note) : null,
          q.mine ? h('div', { class: 'k-note' }, 'The board had only the English. This Korean is from your units, not the teacher\'s hand.') : null,
          typed ? h('div', { class: 'k-note' + (match ? '' : ' k-marker-miss'), lang: 'ko' }, match ? 'You wrote it right: ' + typed : 'You wrote: ' + typed) : null)
          : h('div', { class: 'k-hint' }, d.mode === 'ear' ? 'What does it mean?' : d.mode === 'oral' ? 'Listen, then answer out loud using the picture.' : qa ? 'Answer out loud in Korean.' : 'Say it or write it in Korean.')),
        input,
        d.shown ? h('div', { class: 'k-grades', style: 'grid-template-columns:1fr 1fr' },
          h('button', { class: 'k-grade again', onclick: function () { grade(false); } }, 'Missed it'),
          h('button', { class: 'k-grade good', onclick: function () { grade(true); } }, 'Got it'))
          : h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: reveal }, d.mode === 'ear' ? 'Show it' : 'Check')];
    }
    var all = tpItems('say');
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Test prep'),
        h('p', { class: 'k-muted' }, 'Everything on the teacher\'s review boards for the written, listening and oral test. Oral runs in the board\'s order, like the conversation: you hear the question, the picture gives the part that changes, and it is different every round. Each round goes through the whole board once; a miss comes back two cards later.'),
        h('div', { class: 'k-row', style: 'margin-bottom:10px' }, [['say', 'Write it'], ['ear', 'Listen'], ['ans', 'Answer it'], ['fill', 'Fill in'], ['oral', '🗣 Oral']].map(function (t) {
          return h('button', { class: 'k-btn small' + (d.mode === t[0] ? ' primary' : ''), onclick: function () { d.finished = false; setMode(t[0]); } }, t[1]);
        })),
        d.mode === 'oral' ? h('div', { class: 'k-row', style: 'margin-bottom:10px' }, [[false, 'In the board\'s order'], [true, 'Mixed up']].map(function (t) {
          return h('button', { class: 'k-btn small' + (!!d.mix === t[0] ? ' primary' : ''), onclick: function () { d.mix = t[0]; d.finished = false; setMode('oral'); } }, t[1]);
        })) : null,
        card,
        d.finished ? null : h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' }, h('span', { class: 'k-muted' }, d.done + ' of ' + d.size + ' done' + (d.missed ? ' · ' + d.missed + ' missed' : '')))),
      h('details', { class: 'k-section' },
        h('summary', null, 'The whole board, with answers'),
        h('div', { class: 'k-examples k-read-lines' },
          all.map(function (x) {
            return h('div', { class: 'k-ex' }, h('div', { class: 'k-ex-ko', lang: 'ko' }, x.ko, speakBtn(x.ko, 'k-speak inline')), h('small', null, x.en + (x.mine ? ' · Korean not on the board' : '')));
          }),
          tpItems('ans').map(function (x) {
            return h('div', { class: 'k-ex' }, h('div', { class: 'k-ex-ko', lang: 'ko' }, x.q + ' → ' + x.ko, speakBtn(x.q + ' ' + x.ko, 'k-speak inline')), h('small', null, x.en + ' (' + x.ref + ', sample answer)'));
          }),
          tpOral(true).slice(0, 8).map(function (x) {
            return h('div', { class: 'k-ex' }, h('div', { class: 'k-ex-ko', lang: 'ko' }, x.q + ' → ' + x.ko, speakBtn(x.q + ' ' + x.ko, 'k-speak inline')), h('small', null, x.en + ' (oral)'));
          }),
          tpItems('fill').map(function (x) {
            return h('div', { class: 'k-ex' }, h('div', { class: 'k-ex-ko', lang: 'ko' }, x.pre + ' ( ' + x.answer + ' ) ' + x.post), h('small', null, x.why + ' (answer not on the board)'));
          }))));
  }
  // Endings by ear (Jalyn asked, 19 Dec 2026, before a month in Seoul): a sentence is spoken with the
  // text hidden and she says what its ending is doing. These endings are NOT in Book 1 and the
  // sentences are Claude's, written for recognising by ear, not for producing. `x` lists endings too
  // close in meaning to be offered as wrong choices. [korean, english, the part to highlight]
  var EAR_ENDINGS = [
    { id: 'formal', g: 'staff', form: '-습니다 / -ㅂ니다', means: 'A formal statement', tip: 'Ends in "-mnida". Announcements, shop staff, the news.', x: [],
      s: [['감사합니다.', 'Thank you.', '니다'], ['이번 역은 명동입니다.', 'This stop is Myeongdong.', '니다'], ['문이 닫힙니다.', 'The doors are closing.', '니다']] },
    { id: 'hon', g: 'staff', form: '-(으)세요? / -(으)시-', means: 'A polite question about you', tip: 'The 시 / 세 is respect for you, so the sentence is about what you do, want or need.', x: ['offer'],
      s: [['봉투 필요하세요?', 'Do you need a bag?', '세요'], ['어디 가세요?', 'Where are you going?', '세요'], ['몇 분이세요?', 'How many people are you?', '세요']] },
    { id: 'offer', g: 'staff', form: '-아/어 드릴까요?', means: 'Shall I do it for you?', tip: '드리다 is the humble "give": the speaker does the action for you. 까요? makes it an offer.', x: ['hon', 'foryou'],
      s: [['포장해 드릴까요?', 'Shall I pack it to go?', '드릴까요'], ['사진 찍어 드릴까요?', 'Shall I take a photo for you?', '드릴까요'], ['데워 드릴까요?', 'Shall I heat it up for you?', '드릴까요']] },
    { id: 'foryou', g: 'staff', form: '-아/어 드릴게요', means: 'I\'ll do it for you', tip: '드릴 again, so it is done for you; 게요 is a promise.', x: ['offer', 'illdo', 'will'],
      s: [['바로 해 드릴게요.', 'I\'ll do it right away.', '드릴게요'], ['봉투에 넣어 드릴게요.', 'I\'ll put it in a bag for you.', '드릴게요'], ['금방 갖다 드릴게요.', 'I\'ll bring it right over.', '드릴게요']] },
    { id: 'may', g: 'rules', form: '-아/어도 돼요', means: 'It\'s allowed', tip: '도 돼요: "even if you do it, it works". With a rising voice it asks permission.', x: ['can'],
      s: [['여기 앉아도 돼요.', 'You can sit here.', '도 돼요'], ['사진 찍어도 돼요.', 'You may take photos.', '도 돼요'], ['들어가도 돼요.', 'You may go in.', '도 돼요']] },
    { id: 'no', g: 'rules', form: '-(으)면 안 돼요 / 안 돼요', means: 'It\'s not allowed', tip: '안 돼요 is the "no" you will hear most. With 면 before it: "if you do that, it won\'t do".', x: ['cant', 'dont', 'if'],
      s: [['여기에서 사진 찍으면 안 돼요.', 'You mustn\'t take photos here.', '면 안 돼요'], ['들어가면 안 돼요.', 'You can\'t go in.', '면 안 돼요'], ['지금은 안 돼요.', 'Not right now.', '안 돼요']] },
    { id: 'can', g: 'rules', form: '-(으)ㄹ 수 있어요', means: 'Can', tip: 'Listen for "-l su isseoyo": there is a way to do it.', x: ['may', 'cant'],
      s: [['카드로 계산할 수 있어요.', 'You can pay by card.', '수 있어요'], ['짐을 맡길 수 있어요.', 'You can leave your luggage.', '수 있어요'], ['한국어를 조금 할 수 있어요.', 'I can speak a little Korean.', '수 있어요']] },
    { id: 'cant', g: 'rules', form: '-(으)ㄹ 수 없어요 / 못', means: 'Can\'t', tip: '수 없어요, or the short 못 right before the verb.', x: ['no', 'can', 'dont'],
      s: [['지금은 들어갈 수 없어요.', 'You can\'t go in now.', '수 없어요'], ['매운 음식을 못 먹어요.', 'I can\'t eat spicy food.', '못'], ['오늘은 못 가요.', 'I can\'t go today.', '못']] },
    { id: 'must', g: 'rules', form: '-아/어야 돼요', means: 'Have to', tip: '야 돼요 (or 야 해요): it only works if you do it.', x: [],
      s: [['여기에서 갈아타야 돼요.', 'You have to transfer here.', '야 돼요'], ['신발을 벗어야 돼요.', 'You have to take off your shoes.', '야 돼요'], ['십 분 기다려야 돼요.', 'You have to wait ten minutes.', '야 돼요']] },
    { id: 'dont', g: 'rules', form: '-지 마세요', means: 'Please don\'t', tip: '지 마세요 on the stem: the opposite of -(으)세요.', x: ['no', 'cant'],
      s: [['여기에 앉지 마세요.', 'Please don\'t sit here.', '지 마세요'], ['만지지 마세요.', 'Please don\'t touch.', '지 마세요'], ['걱정하지 마세요.', 'Don\'t worry.', '지 마세요']] },
    { id: 'will', g: 'plans', form: '-(으)ㄹ 거예요', means: 'Will / going to', tip: 'Said "-l kkeoyeyo". The future tense Book 1 leaves out.', x: ['illdo', 'foryou'],
      s: [['내일 명동에 갈 거예요.', 'I\'m going to Myeongdong tomorrow.', '거예요'], ['곧 올 거예요.', 'It will come soon.', '거예요'], ['주말에 친구를 만날 거예요.', 'I\'m going to meet a friend at the weekend.', '거예요']] },
    { id: 'illdo', g: 'plans', form: '-(으)ㄹ게요', means: 'I\'ll… (a promise)', tip: 'Said "-l kkeyo". Only about the speaker: I\'ll do it, then.', x: ['will', 'foryou'],
      s: [['제가 할게요.', 'I\'ll do it.', '게요'], ['먹고 갈게요.', 'I\'ll eat here. (eat, then go)', '게요'], ['나중에 전화할게요.', 'I\'ll call later.', '게요']] },
    { id: 'want', g: 'plans', form: '-고 싶어요', means: 'Want to', tip: '고 싶어요 on the stem, door 1 like 고 있어요.', x: [],
      s: [['이거 먹고 싶어요.', 'I want to eat this.', '고 싶어요'], ['명동에 가고 싶어요.', 'I want to go to Myeongdong.', '고 싶어요'], ['좀 쉬고 싶어요.', 'I want to rest a bit.', '고 싶어요']] },
    { id: 'and', g: 'joins', form: '-고', means: '…and…', tip: 'A verb ending in 고 with more sentence after it: and, and then.', x: [],
      s: [['밥을 먹고 커피를 마셔요.', 'I eat and then drink coffee.', '먹고'], ['이건 싸고 맛있어요.', 'This is cheap and tasty.', '싸고']] },
    { id: 'so', g: 'joins', form: '-아/어서 / -(으)니까', means: '…so… (because)', tip: 'The first half is the reason. 서 after the 아/어 shape, or 니까.', x: [],
      s: [['배가 고파서 식당에 가요.', 'I\'m hungry, so I\'m going to a restaurant.', '고파서'], ['비싸서 안 사요.', 'It\'s expensive, so I\'m not buying it.', '비싸서'], ['추우니까 안으로 들어오세요.', 'It\'s cold, so come inside.', '추우니까']] },
    { id: 'if', g: 'joins', form: '-(으)면', means: 'If…', tip: 'A verb ending in 면 with more after it: if, when.', x: ['no'],
      s: [['시간 있으면 같이 가요.', 'If you have time, let\'s go together.', '있으면'], ['비가 오면 안 가요.', 'If it rains, I\'m not going.', '오면'], ['오른쪽으로 가면 은행이 있어요.', 'If you go right, there is a bank.', '가면']] },
    { id: 'but', g: 'joins', form: '-는데 / -(으)ㄴ데', means: '…but… (a lead-in)', tip: '는데 / 은데 sets the scene, and something that contrasts or follows comes next.', x: [],
      s: [['맛있는데 좀 매워요.', 'It\'s tasty but a bit spicy.', '맛있는데'], ['비싼데 맛있어요.', 'It\'s expensive but tasty.', '비싼데']] }];
  var EAR_GROUPS = [['all', 'All'], ['staff', 'Staff talk'], ['rules', 'Yes, no, must'], ['plans', 'Plans'], ['joins', 'Joins']];
  var ee = { g: 'all', q: null, queue: [], since: 0, picked: null, right: 0, total: 0 };
  function eeNext() {
    var d = ee;
    if (d.queue.length && d.since >= 2) { d.q = d.queue.shift(); d.since = 0; }
    else {
      var pool = EAR_ENDINGS.filter(function (E) { return d.g === 'all' || E.g === d.g; }), prev = d.q && d.q.ko, E, s, n = 0;
      do { E = pickOne(pool); s = pickOne(E.s); } while (s[0] === prev && ++n < 6);
      var wrong = shuffle(EAR_ENDINGS.filter(function (o) { return o.id !== E.id && E.x.indexOf(o.id) < 0; })).slice(0, 3);
      d.q = { E: E, ko: s[0], en: s[1], mark: s[2], choices: shuffle([E].concat(wrong)) };
      d.since++;
    }
    d.picked = null; speak(d.q.ko);
  }
  function renderEndings() {
    var d = ee;
    if (!d.q) eeNext();
    var q = d.q, done = d.picked !== null, ok = done && d.picked === q.E.id;
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Endings by ear'),
        h('p', { class: 'k-muted' }, 'A sentence is spoken with the words hidden. Say what its ending is doing. These endings are not in Book 1 and the sentences are not from your book: this is for recognising them in Seoul, not for making them yet. Not part of daily review.'),
        h('div', { class: 'k-row', style: 'margin-bottom:10px' }, EAR_GROUPS.map(function (t) {
          return h('button', { class: 'k-btn small' + (d.g === t[0] ? ' primary' : ''), onclick: function () { d.g = t[0]; d.q = null; d.queue = []; d.right = d.total = 0; render(); } }, t[1]);
        })),
        h('div', { class: 'k-card k-listen' },
          h('span', { class: 'k-card-tag' }, 'Endings by ear'),
          done ? speakBtn(q.ko) : null,
          done ? h('div', { class: 'k-front k-read long', lang: 'ko' }, markText(q.ko, [q.mark]))
            : h('div', { class: 'k-front', style: 'font-size:22px' }, h('button', { class: 'k-btn', onclick: function () { speak(q.ko); } }, '🔊 Again'), ' ', h('button', { class: 'k-btn', onclick: function () { speak(q.ko, 0.55); } }, '🐢 Slowly')),
          done ? h('div', { class: 'k-back' },
            h('div', { class: 'k-note' }, q.en),
            ok ? null : h('div', { class: 'k-note k-marker-miss' }, 'You picked "' + EAR_ENDINGS.filter(function (E) { return E.id === d.picked; })[0].means + '".'),
            h('div', { class: 'k-answer', lang: 'ko', style: 'font-size:22px' }, q.E.form),
            h('div', { class: 'k-note' }, q.E.means.replace(/…$/, '').replace(/([^?])$/, '$1.') + ' ' + q.E.tip),
            breakdown(q.ko, tBuilt(q.ko)))
            : h('div', { class: 'k-hint' }, 'What is the ending doing?')),
        done ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { eeNext(); render(); } }, 'Next')
          : h('div', { class: 'k-grades k-marker-choices', style: 'grid-template-columns:1fr 1fr' }, q.choices.map(function (c) {
            return h('button', { class: 'k-grade', onclick: function () { d.picked = c.id; d.total++; if (c.id === q.E.id) d.right++; else { d.queue.push(q); d.since = 0; } render(); } }, c.means);
          })),
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' }, h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))),
      h('details', { class: 'k-section' },
        h('summary', null, 'All ' + EAR_ENDINGS.length + ' endings'),
        h('div', { class: 'k-examples k-read-lines' }, EAR_ENDINGS.map(function (E) {
          return h('div', { class: 'k-ex' },
            h('div', { class: 'k-ex-ko', lang: 'ko' }, h('b', null, E.form)), h('small', null, E.means.replace(/…$/, '').replace(/([^?])$/, '$1.') + ' ' + E.tip),
            E.s.map(function (s) { return h('div', { class: 'k-ex-ko', lang: 'ko', style: 'margin-top:4px' }, markText(s[0], [s[2]]), speakBtn(s[0], 'k-speak inline'), h('small', { style: 'display:block' }, s[1])); }),
            builtToggle(E.s.map(function (s) { return { label: s[0], ko: s[0], parts: tBuilt(s[0]) }; })));
        }))));
  }
  // Travel drill (Jalyn asked, 27 Dec 2026, for a drill of the Travel tab's own): multiple choice over the
  // phrasebook lists. Misses come back after two others. Never review cards.
  var TD_SETS = [['all', 'Everything'], ['phrases', 'Phrases'], ['till', 'At the till'], ['transit', 'Transport'], ['verbs', 'Verbs'], ['signs', 'Signs'], ['labels', 'Food labels']];
  var TD_MODES = [['read', 'Korean → English'], ['ear', '👂 By ear'], ['say', 'English → Korean']];
  var td = { set: 'all', mode: 'read', q: null, queue: [], since: 0, picked: null, right: 0, total: 0 };
  function tdPool(set) {
    var src = { phrases: window.KOREAN_TRAVEL, till: window.KOREAN_TRAVEL_TILL, transit: window.KOREAN_TRAVEL_TRANSIT, verbs: window.KOREAN_TRAVEL_VERBS, signs: window.KOREAN_TRAVEL_SIGNS, labels: window.KOREAN_TRAVEL_LABELS };
    var out = [], seenKo = {}, seenEn = {};
    Object.keys(src).forEach(function (k) {
      if (set !== 'all' && set !== k) return;
      (src[k] || []).forEach(function (x) {
        if (!x.ko || !x.en || seenKo[x.ko] || seenEn[x.en]) return;
        seenKo[x.ko] = seenEn[x.en] = true;
        out.push({ set: k, ko: x.ko, en: x.en, note: x.note, parts: x.parts, lit: x.lit, hanja: x.hanja, dict: x.dict });
      });
    });
    return out;
  }
  function tdNext() {
    var d = td;
    if (d.queue.length && d.since >= 2) { d.q = d.queue.shift(); d.since = 0; }
    else {
      var pool = tdPool(d.set);
      // By ear over everything skips the two reading lists: nobody says a sign aloud.
      if (d.mode === 'ear' && d.set === 'all') pool = pool.filter(function (x) { return x.set !== 'signs' && x.set !== 'labels'; });
      var prev = d.q && d.q.x.ko, x, n = 0;
      do { x = pickOne(pool); } while (x.ko === prev && ++n < 6);
      var wrong = shuffle(pool.filter(function (o) { return o.set === x.set && o.ko !== x.ko; })).slice(0, 3);
      d.q = { x: x, choices: shuffle([x].concat(wrong)) };
      d.since++;
    }
    d.picked = null;
    if (d.mode === 'ear') speak(d.q.x.ko);
  }
  function renderTravelDrill() {
    var d = td;
    if (!d.q) tdNext();
    var q = d.q, x = q.x, done = d.picked !== null, ok = done && d.picked === x.ko, say = d.mode === 'say', ear = d.mode === 'ear';
    var reset = function () { d.q = null; d.queue = []; d.right = d.total = 0; render(); };
    var label = TD_SETS.filter(function (t) { return t[0] === x.set; })[0][1];
    return h('div', { class: 'k-section' },
      h('h2', null, 'Travel drill'),
      h('p', { class: 'k-muted' }, 'Four choices from this tab’s lists. A miss comes back after two others. These are outside your book and not part of daily review.'),
      h('div', { class: 'k-row', style: 'margin-bottom:8px' }, TD_MODES.map(function (t) {
        return h('button', { class: 'k-btn small' + (d.mode === t[0] ? ' primary' : ''), onclick: function () { d.mode = t[0]; reset(); } }, t[1]);
      })),
      h('div', { class: 'k-row', style: 'margin-bottom:10px' }, TD_SETS.map(function (t) {
        return h('button', { class: 'k-btn small' + (d.set === t[0] ? ' primary' : ''), onclick: function () { d.set = t[0]; reset(); } }, t[1]);
      })),
      h('div', { class: 'k-card k-listen' },
        h('span', { class: 'k-card-tag' }, label),
        done || !ear && !say ? speakBtn(x.ko) : null,
        say && !done ? h('div', { class: 'k-front', style: 'font-size:20px' }, x.en)
          : ear && !done ? h('div', { class: 'k-front', style: 'font-size:22px' }, h('button', { class: 'k-btn', onclick: function () { speak(x.ko); } }, '🔊 Again'), ' ', h('button', { class: 'k-btn', onclick: function () { speak(x.ko, 0.55); } }, '🐢 Slowly'))
            : h('div', { class: 'k-front k-read long', lang: 'ko' }, x.ko),
        done ? h('div', { class: 'k-back' },
          h('div', { class: 'k-answer', style: 'font-size:18px' }, x.en),
          ok ? null : h('div', { class: 'k-note k-marker-miss', lang: say ? 'ko' : null }, 'You picked "' + (say ? d.picked : q.choices.filter(function (c) { return c.ko === d.picked; })[0].en) + '".'),
          x.dict || x.hanja ? h('div', { class: 'k-note' }, x.dict ? 'Dictionary form: ' + x.dict : x.hanja) : null,
          x.note ? h('div', { class: 'k-note' }, x.note) : null,
          breakdown(x.ko, x.parts || tBuilt(x.ko), x.lit))
          : h('div', { class: 'k-hint' }, say ? 'How do you say it?' : 'What does it mean?')),
      done ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { tdNext(); render(); } }, 'Next')
        : h('div', { class: 'k-grades k-marker-choices', style: 'grid-template-columns:1fr' }, q.choices.map(function (c) {
          return h('button', { class: 'k-grade', lang: say ? 'ko' : null, style: 'font-size:' + (say ? 18 : 15) + 'px;padding:10px 8px', onclick: function () { d.picked = c.ko; d.total++; if (c.ko === x.ko) d.right++; else { d.queue.push(q); d.since = 0; } if (say) speak(x.ko); render(); } }, say ? c.ko : c.en);
        })),
      h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' }, h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : '')));
  }
  // Travel tab (Jalyn asked, 17 Dec 2026, before a month in Seoul): a phrasebook from
  // content/korean/travel.yaml. "Test me" hides the Korean until a phrase is tapped.
  // Addresses (Jalyn asked, 20 Dec 2026, to decode addresses given in English): an address is made up from
  // real place names with a random number, shown romanised as the map apps give it, then decoded piece by piece.
  var ADDR_LEVELS = [['-do', '도', '道', 'province'], ['-si', '시', '市', 'city'], ['-gun', '군', '郡', 'rural county'], ['-gu', '구', '區', 'district of a city'],
    ['-eup', '읍', '邑', 'town in the countryside'], ['-myeon', '면', '面', 'township, smaller than an eup'], ['-dong', '동', '洞', 'neighbourhood'],
    ['-ri', '리', '里', 'village'], ['-ga', '가', '街', 'numbered section of a neighbourhood']];
  var ADDR_ROADS = [['-daero', '대로', '大路', 'boulevard'], ['-ro', '로', '路', 'road'], ['-gil', '길', '', 'street or lane']];
  var ADDR_GLOSS = { '도': '道 province', '시': '市 city', '군': '郡 county', '구': '區 district', '읍': '邑 town', '면': '面 township', '동': '洞 neighbourhood', '리': '里 village', '가': '街 section', '대로': '大路 boulevard', '로': '路 road', '길': 'street, lane' };
  // pre: the levels above the last one; end: neighbourhoods or villages (lot-number style); road: roads (road-name style).
  var ADDR_AREAS = [
    { pre: [['서울', 'Seoul'], ['마포구', 'Mapo-gu']], end: [['서교동', 'Seogyo-dong'], ['합정동', 'Hapjeong-dong'], ['연남동', 'Yeonnam-dong']], road: [['양화로', 'Yanghwa-ro'], ['와우산로', 'Wausan-ro'], ['동교로', 'Donggyo-ro']] },
    { pre: [['서울', 'Seoul'], ['종로구', 'Jongno-gu']], end: [['삼청동', 'Samcheong-dong'], ['익선동', 'Ikseon-dong'], ['혜화동', 'Hyehwa-dong'], ['종로3가', 'Jongno 3-ga']], road: [['삼청로', 'Samcheong-ro'], ['율곡로', 'Yulgok-ro'], ['자하문로', 'Jahamun-ro']] },
    { pre: [['서울', 'Seoul'], ['중구', 'Jung-gu']], end: [['명동2가', 'Myeong-dong 2-ga'], ['을지로3가', 'Euljiro 3-ga']], road: [['퇴계로', 'Toegye-ro'], ['세종대로', 'Sejong-daero'], ['명동길', 'Myeongdong-gil']] },
    { pre: [['서울', 'Seoul'], ['용산구', 'Yongsan-gu']], end: [['이태원동', 'Itaewon-dong'], ['한남동', 'Hannam-dong']], road: [['이태원로', 'Itaewon-ro'], ['한강대로', 'Hangang-daero']] },
    { pre: [['서울', 'Seoul'], ['강남구', 'Gangnam-gu']], end: [['역삼동', 'Yeoksam-dong'], ['신사동', 'Sinsa-dong'], ['청담동', 'Cheongdam-dong']], road: [['테헤란로', 'Teheran-ro'], ['강남대로', 'Gangnam-daero'], ['도산대로', 'Dosan-daero']] },
    { pre: [['서울', 'Seoul'], ['송파구', 'Songpa-gu']], end: [['잠실동', 'Jamsil-dong'], ['방이동', 'Bangi-dong']], road: [['올림픽로', 'Olympic-ro'], ['백제고분로', 'Baekjegobun-ro']] },
    { pre: [['서울', 'Seoul'], ['성동구', 'Seongdong-gu']], end: [['성수동1가', 'Seongsu-dong 1-ga'], ['성수동2가', 'Seongsu-dong 2-ga']], road: [['연무장길', 'Yeonmujang-gil'], ['왕십리로', 'Wangsimni-ro'], ['서울숲길', 'Seoulsup-gil']] },
    { pre: [['부산', 'Busan'], ['해운대구', 'Haeundae-gu']], end: [['우동', 'U-dong'], ['중동', 'Jung-dong']], road: [['해운대해변로', 'Haeundaehaebyeon-ro'], ['달맞이길', 'Dalmaji-gil']] },
    { pre: [['경기도', 'Gyeonggi-do'], ['용인시', 'Yongin-si'], ['처인구', 'Cheoin-gu'], ['포곡읍', 'Pogok-eup']], end: [['삼계리', 'Samgye-ri'], ['전대리', 'Jeondae-ri']], road: [['에버랜드로', 'Everland-ro'], ['포곡로', 'Pogok-ro']] },
    { pre: [['경기도', 'Gyeonggi-do'], ['수원시', 'Suwon-si'], ['팔달구', 'Paldal-gu']], end: [['인계동', 'Ingye-dong'], ['매향동', 'Maehyang-dong']], road: [['정조로', 'Jeongjo-ro'], ['화서문로', 'Hwaseomun-ro']] },
    { pre: [['경기도', 'Gyeonggi-do'], ['가평군', 'Gapyeong-gun'], ['가평읍', 'Gapyeong-eup']], end: [['읍내리', 'Eumnae-ri'], ['달전리', 'Daljeon-ri']], road: [['가화로', 'Gahwa-ro']] },
    { pre: [['강원도', 'Gangwon-do'], ['평창군', 'Pyeongchang-gun'], ['대관령면', 'Daegwallyeong-myeon']], end: [['횡계리', 'Hoenggye-ri'], ['용산리', 'Yongsan-ri']], road: [['올림픽로', 'Olympic-ro'], ['솔봉로', 'Solbong-ro']] },
    { pre: [['강원도', 'Gangwon-do'], ['강릉시', 'Gangneung-si']], end: [['교동', 'Gyo-dong'], ['초당동', 'Chodang-dong']], road: [['경강로', 'Gyeonggang-ro'], ['창해로', 'Changhae-ro']] },
    { pre: [['제주도', 'Jeju-do'], ['제주시', 'Jeju-si'], ['애월읍', 'Aewol-eup']], end: [['애월리', 'Aewol-ri'], ['곽지리', 'Gwakji-ri']], road: [['애월해안로', 'Aewolhaean-ro']] }];
  var addr = { q: null, open: false, last: -1 };
  function addrGloss(ko) {
    if (ko === '서울' || ko === '부산') return 'city (no suffix)';
    var m = /(\d)가$/.exec(ko);
    if (m) return '街 section ' + m[1];
    return ADDR_GLOSS[/대로$/.test(ko) ? '대로' : ko.slice(-1)] || '';
  }
  function addrNext() {
    var i; do { i = rand(0, ADDR_AREAS.length - 1); } while (i === addr.last && ADDR_AREAS.length > 1);
    addr.last = i;
    var A = ADDR_AREAS[i], lot = Math.random() < 0.5, pcs = A.pre.slice(), parts, num, why, outside = /도$/.test(A.pre[0][0]);
    parts = pcs.map(function (p) { return { w: p[0], role: 'place', gloss: addrGloss(p[0]) }; });
    var koBits = pcs.map(function (p) { return p[0]; }), enBits = pcs.map(function (p) { return p[1]; });
    if (lot) {
      var e = pickOne(A.end), sub = Math.random() < 0.5 ? rand(1, 30) : 0, main = rand(1, 700);
      num = main + (sub ? '-' + sub : '');
      koBits.push(e[0], num); enBits.push(e[1], num);
      parts.push({ w: e[0], role: 'place', gloss: addrGloss(e[0]) }, { w: num, role: 'other', gloss: sub ? 'lot ' + main + ', part ' + sub : 'lot number' });
      why = 'It ends in a ' + (/리$/.test(e[0]) ? 'village' : 'neighbourhood') + ' and a number, so it is the older lot-number style.' + (sub ? ' The dash is said 다시: ' + main + ' 다시 ' + sub + ', in Sino-Korean numbers.' : '');
    } else {
      var r = pickOne(A.road), lane = /로$/.test(r[0]) && Math.random() < 0.45 ? rand(1, 40) : 0;
      num = String(rand(1, lane ? 40 : 300));
      parts.push({ w: r[0], role: 'place', gloss: addrGloss(r[0]) });
      if (lane) parts.push({ w: lane + '길', role: 'place', gloss: 'lane ' + lane + ' off it' });
      parts.push({ w: num, role: 'other', gloss: 'building number' });
      koBits.push(r[0] + (lane ? lane + '길' : ''), num); enBits.push(r[1] + (lane ? ' ' + lane + '-gil' : ''), num);
      why = 'It ends in a road and a number, so it is the newer road-name style: building ' + num + (lane ? ' on lane ' + lane + ', which branches off ' + r[1] + '.' : ' on ' + r[1] + '.');
    }
    addr.q = { ko: koBits.join(' '), en: enBits.join(' '), parts: parts, why: why,
      where: outside ? 'It starts with a province (도), so it is outside Seoul' + (A.pre.some(function (p) { return /[읍면]$/.test(p[0]); }) ? ', and the 읍 / 면 says countryside: check how you get there.' : '.') : 'It starts with ' + A.pre[0][1] + ' itself, with no province in front.' };
    addr.open = false;
  }
  function renderAddr() {
    var d = addr;
    if (!d.q) addrNext();
    var q = d.q;
    function rows(list) {
      return h('table', { class: 'k-itable' }, h('tbody', null, list.map(function (r) {
        return h('tr', null, h('td', { style: 'white-space:nowrap' }, r[0]), h('td', { lang: 'ko', style: 'font-size:19px;white-space:nowrap' }, r[1], r[2] ? h('small', { class: 'k-muted' }, ' ' + r[2]) : null), h('td', null, r[3]));
      })));
    }
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Addresses'),
        h('p', { class: 'k-muted' }, 'A Korean address runs from big to small, and the ending of each piece says what level it is. Read the one below as the map app gives it, work out each piece, then decode it. The place names are real; the numbers are made up. Not from the textbook and not part of daily review.'),
        h('div', { class: 'k-card k-tverb' },
          h('div', { style: 'font-size:19px;font-weight:600;line-height:1.5' }, q.en),
          d.open ? [
            h('div', { style: 'margin-top:8px' }, h('span', { class: 'k-ex-ko', lang: 'ko', style: 'font-weight:700' }, q.ko), speakBtn(q.ko, 'k-speak inline')),
            breakdown(q.ko, q.parts),
            h('div', { class: 'k-note', lang: 'ko', style: 'margin-top:6px' }, q.where + ' ' + q.why)] : null),
        d.open ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { addrNext(); render(); } }, 'Another address')
          : h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { d.open = true; render(); } }, 'Decode it')),
      h('div', { class: 'k-section' },
        h('h3', { class: 'k-travel-h' }, 'The levels, big to small'), rows(ADDR_LEVELS),
        h('p', { class: 'k-muted', style: 'margin-top:8px' }, 'Seoul and Busan are cities on the level of a province, so they come first with no suffix. After the last level comes the lot number: in 63-1, lot 63, part 1.'),
        h('h3', { class: 'k-travel-h' }, 'Road-name addresses'), rows(ADDR_ROADS),
        h('p', { class: 'k-muted', style: 'margin-top:8px' }, 'These end in a road and a building number instead of a neighbourhood and a lot. "Wausan-ro 21-gil 15" is building 15 on lane 21, which branches off Wausan-ro. Odd numbers are on the left of the road, even on the right.'),
        h('h3', { class: 'k-travel-h' }, 'From the English back to Hangul'),
        h('table', { class: 'k-itable' }, h('tbody', null, [['eo', 'ㅓ', 'Cheoin = 처인'], ['eu', 'ㅡ', 'Pogok-eup = 포곡읍'], ['ae', 'ㅐ', 'Haeundae = 해운대'], ['o / u', 'ㅗ / ㅜ', 'Songpa = 송파, Suwon = 수원'], ['ng', 'ㅇ at the end of a syllable', 'Bangi = 방이']].map(function (r) {
          return h('tr', null, h('td', { style: 'white-space:nowrap' }, r[0]), h('td', { lang: 'ko' }, r[1]), h('td', { lang: 'ko' }, r[2]));
        }))),
        h('p', { class: 'k-muted', style: 'margin-top:8px' }, 'The hyphen only marks off the suffix; Korean does not write it. Taxi drivers and Naver Map want the Korean, so show the Hangul address, or say the last two pieces and 가 주세요: 송파구 방이동으로 가 주세요.')));
  }
  // "Catch the stop" on the Transport view: a subway stop announcement is made up from a station and a door side,
  // played with the text hidden, and Jalyn picks the station and the side.
  var STOPS = [['시청', 'City Hall'], ['서울역', 'Seoul Station'], ['명동', 'Myeong-dong'], ['홍대입구', 'Hongik Univ.'], ['강남', 'Gangnam'], ['잠실', 'Jamsil'],
    ['종로3가', 'Jongno 3-ga'], ['동대문', 'Dongdaemun'], ['이태원', 'Itaewon'], ['합정', 'Hapjeong'], ['신촌', 'Sinchon'], ['안국', 'Anguk'], ['경복궁', 'Gyeongbokgung'],
    ['성수', 'Seongsu'], ['여의도', 'Yeouido'], ['고속터미널', 'Express Bus Terminal'], ['사당', 'Sadang'], ['을지로입구', 'Euljiro 1-ga'], ['건대입구', 'Konkuk Univ.'],
    ['압구정', 'Apgujeong'], ['혜화', 'Hyehwa'], ['왕십리', 'Wangsimni']];
  var catchStop = { q: null, st: null, side: null, right: 0, total: 0, last: null };
  function catchNext() {
    var c = catchStop, s;
    do { s = pickOne(STOPS); } while (s === c.last);
    c.last = s;
    var side = Math.random() < 0.5 ? '오른쪽' : '왼쪽', name = /역$/.test(s[0]) ? s[0] : s[0] + '역';
    var others = shuffle(STOPS.filter(function (x) { return x !== s; })).slice(0, 3);
    c.q = { s: s, side: side, ko: '이번 역은 ' + s[0] + ', ' + name + '입니다. 내리실 문은 ' + side + '입니다.', choices: shuffle(others.concat([s])) };
    c.st = c.side = null;
  }
  function renderCatch() {
    var c = catchStop;
    if (!c.q) catchNext();
    var q = c.q, done = c.st !== null && c.side !== null;
    function pick(key, val) { if (c[key] !== null) return; c[key] = val; if (c.st !== null && c.side !== null) { c.total++; if (c.st === q.s && c.side === q.side) c.right++; } render(); }
    function cls(key, val, answer) { return 'k-btn small' + (c[key] === null ? '' : val === answer ? ' primary' : c[key] === val ? ' k-wrong' : ''); }
    return h('div', { class: 'k-card k-tverb', style: 'margin-bottom:18px' },
      h('div', { style: 'font-weight:700;font-size:17px' }, 'Catch the stop'),
      h('div', { class: 'k-muted', style: 'font-size:14px;margin-bottom:8px' }, 'Listen, then pick the station and the side the doors open.'),
      h('div', { class: 'k-row', style: 'margin-bottom:8px' },
        h('button', { class: 'k-btn small', onclick: function () { speak(q.ko); } }, '🔊 Play'),
        h('button', { class: 'k-btn small', onclick: function () { speak(q.ko, 0.55); } }, '🐢 Slowly')),
      h('div', { class: 'k-row', style: 'margin-bottom:6px' }, q.choices.map(function (s) {
        return h('button', { class: cls('st', s, q.s), onclick: function () { pick('st', s); } }, s[1]);
      })),
      h('div', { class: 'k-row' }, [['왼쪽', 'Left'], ['오른쪽', 'Right']].map(function (s) {
        return h('button', { class: cls('side', s[0], q.side), onclick: function () { pick('side', s[0]); } }, s[1]);
      })),
      done ? [
        h('div', { class: 'k-tverb-line' }, h('span', { class: 'k-ex-ko', lang: 'ko' }, markText(q.ko, [q.s[0], q.side]))),
        h('div', { class: 'k-row', style: 'margin-top:8px;justify-content:space-between;align-items:center' },
          h('span', { class: 'k-muted' }, c.right + ' of ' + c.total + ' right'),
          h('button', { class: 'k-btn small primary', onclick: function () { catchNext(); speak(catchStop.q.ko); render(); } }, 'Next stop'))] : null);
  }
  // Breakdowns for the Travel tab's sentences, keyed by the sentence (content/korean/travel-built.yaml).
  function tBuilt(ko) { return (window.KOREAN_TRAVEL_BUILT || {})[ko] || null; }
  function renderTravel() {
    var t = travel, verbs = t.view === 'verbs', transit = t.view === 'transit', till = t.view === 'till' || transit, labels = t.view === 'labels', signs = t.view === 'signs' || labels,
      list = (verbs ? window.KOREAN_TRAVEL_VERBS : transit ? window.KOREAN_TRAVEL_TRANSIT : till ? window.KOREAN_TRAVEL_TILL : labels ? window.KOREAN_TRAVEL_LABELS : signs ? window.KOREAN_TRAVEL_SIGNS : window.KOREAN_TRAVEL) || [];
    function heading(x, i) { return x.group && (!i || list[i - 1].group !== x.group) ? h('h3', { class: 'k-travel-h' }, x.group) : null; }
    var switcher = h('div', { class: 'k-row', style: 'margin-bottom:14px' }, [['phrases', 'Phrases'], ['till', 'At the till'], ['transit', 'Transport'], ['verbs', 'Verbs you’ll hear'], ['signs', 'Signs'], ['labels', 'Food labels'], ['addr', 'Addresses'], ['endings', '👂 Endings'], ['drill', '🎯 Drill']].map(function (m) {
      return h('button', { class: 'k-btn small' + (t.view === m[0] ? ' primary' : ''), onclick: function () { t.view = m[0]; t.open = {}; render(); } }, m[1]);
    }));
    if (t.view === 'endings') return h('div', null, switcher, renderEndings());
    if (t.view === 'addr') return h('div', null, switcher, renderAddr());
    if (t.view === 'drill') return h('div', null, switcher, renderTravelDrill());
    return h('div', null,
      h('div', { class: 'k-section' },
        switcher,
        h('h2', null, verbs ? 'Verbs you’ll hear' : transit ? 'On public transport' : till ? 'At the till' : labels ? 'Food labels' : signs ? 'Signs to read' : 'Travel phrases'),
        h('p', { class: 'k-muted' }, transit
          ? 'What the speakers and the card reader say on the subway and the bus, with the words to catch highlighted. Most lines end in -습니다 or -시기 바랍니다 (the formal “please”), so listen to the words before the ending. Every -ㅂ니다 is said -ㅁ니다: 입니다 sounds like 임니다, 바랍니다 like 바람니다. Written from the standard Seoul wording, simplified; not from the textbook and not part of daily review.'
          : till
          ? 'What staff ask, and a short answer to give. A noun plus 요 (포장이요, 아이스요) is a complete polite answer; that is outside the book, like everything here. Test me plays the question with the words hidden. Not part of daily review.'
          : labels ? 'The words on a Korean nutrition panel in the order they are printed, then front-of-pack claims, ingredients and allergens, and dates. Before comparing numbers, find what they are for: 총 내용량 (the whole pack), 1회 제공량 (one serving) or 100 g당 (per 100 g). Test me hides the meaning. Not from the textbook and not part of daily review.'
          : signs ? 'Words on kiosks, doors, stations and menus, with the Chinese characters they come from where there are any. Test me hides the meaning. Not in the textbook unless it says so, and not part of daily review.'
          : verbs
          ? 'Everyday verbs in the form you will hear, each with a line it turns up in. Most are not in the textbook; the ones that are say so. Not part of daily review.'
          : 'Phrases for the trip. They are not from the textbook, so each one says what is new in it and which pattern you already know. Not part of daily review.'),
        transit ? renderCatch() : null,
        h('div', { class: 'k-row', style: 'margin-bottom:10px' }, [[false, t.view === 'phrases' ? 'Phrasebook' : 'List'], [true, 'Test me']].map(function (m) {
          return h('button', { class: 'k-btn small' + (t.hide === m[0] ? ' primary' : ''), onclick: function () { t.hide = m[0]; t.open = {}; render(); } }, m[1]);
        })),
        !list.length ? h('p', { class: 'k-muted' }, 'Nothing here yet.') : till ? list.map(function (x, i) {
          var shown = !t.hide || t.open[i];
          return [heading(x, i), h('div', { class: 'k-card k-tverb' },
            shown ? [
              h('div', { class: 'k-muted', style: 'font-size:13px' }, transit ? 'You hear' : 'They say'),
              h('div', null, h('span', { class: 'k-ex-ko', lang: 'ko', style: 'font-weight:700' }, markText(x.ko, x.mark || [])), speakBtn(x.ko, 'k-speak inline')),
              h('small', { style: 'display:block' }, x.en),
              x.say ? h('div', { class: 'k-tverb-line' },
                h('div', { class: 'k-muted', style: 'font-size:13px' }, 'You say'),
                x.say.map(function (a) { return h('div', { style: 'margin-top:2px' }, h('span', { class: 'k-ex-ko k-new', lang: 'ko' }, a.ko), speakBtn(a.ko, 'k-speak inline'), h('small', { style: 'margin-left:4px' }, a.en)); })) : null,
              builtToggle([{ label: transit ? 'You hear' : 'They say', ko: x.ko, parts: tBuilt(x.ko) }].concat((x.say || []).map(function (a) { return { label: 'You say', ko: a.ko, parts: tBuilt(a.ko) }; }))),
              x.note ? h('div', { class: 'k-note', lang: 'ko' }, x.note) : null]
              : h('div', { class: 'k-row', style: 'justify-content:space-between;align-items:center' },
                h('button', { class: 'k-btn small', onclick: function () { speak(x.ko); } }, '🔊 Hear it'),
                h('button', { class: 'k-btn small', onclick: function () { t.open[i] = true; render(); } }, transit ? 'What was that?' : 'What did they ask?')))];
        }) : signs ? list.map(function (x, i) {
          var shown = !t.hide || t.open[i];
          return [heading(x, i), h('div', { class: 'k-card k-tverb k-tsign', onclick: t.hide && !shown ? function () { t.open[i] = true; render(); } : null },
            h('div', { class: 'k-tverb-top' },
              h('span', { class: 'k-tverb-ko', lang: 'ko' }, x.ko), speakBtn(x.ko.replace(/\s*\/\s*/g, ', '), 'k-speak inline'),
              shown ? h('span', { class: 'k-tverb-en' }, x.en) : h('span', { class: 'k-tverb-en k-muted' }, 'tap to check')),
            shown && (x.hanja || x.book) ? h('div', { class: 'k-muted', style: 'font-size:14px' }, [x.hanja, x.book ? 'in the book' : null].filter(Boolean).join(' · ')) : null,
            shown ? breakdown(x.ko, tBuilt(x.ko)) : null,
            shown && x.note ? h('div', { class: 'k-note', lang: 'ko', style: 'margin-top:4px' }, x.note) : null)];
        }) : verbs ? list.map(function (x, i) {
          var shown = !t.hide || t.open[i];
          return [heading(x, i), h('div', { class: 'k-card k-tverb' },
            shown ? [
              h('div', { class: 'k-tverb-top' },
                h('span', { class: 'k-tverb-ko', lang: 'ko' }, x.ko), speakBtn(x.ko, 'k-speak inline'),
                h('span', { class: 'k-tverb-en' }, x.en.replace(/^to /, ''))),
              h('div', { class: 'k-muted', lang: 'ko', style: 'font-size:14px' }, 'from ' + x.dict + (x.sound ? ' · sounds like ' + x.sound : '') + (x.book ? ' · in the book' : '')),
              x.line ? h('div', { class: 'k-tverb-line' },
                h('span', { class: 'k-ex-ko', lang: 'ko' }, markText(x.line, tvMark(x) ? [tvMark(x)] : [])), speakBtn(x.line, 'k-speak inline'),
                h('small', { style: 'display:block' }, x.line_en)) : null,
              x.line ? builtToggle([{ ko: x.line, parts: tBuilt(x.line) }]) : null,
              x.note ? h('div', { class: 'k-note', lang: 'ko' }, x.note) : null]
              : h('div', { class: 'k-row', style: 'justify-content:space-between;align-items:center' },
                h('button', { class: 'k-btn small', onclick: function () { speak(x.ko); } }, '🔊 Hear it'),
                h('button', { class: 'k-btn small', onclick: function () { t.open[i] = true; render(); } }, 'What does it mean?')))];
        }) : list.map(function (x, i) {
          var shown = !t.hide || t.open[i];
          return [heading(x, i), h('div', { class: 'k-card k-travel' },
            h('div', { class: 'k-note', style: 'font-size:17px' }, x.en),
            shown ? [
              h('div', { class: 'k-answer', lang: 'ko' }, x.ko),
              h('div', { class: 'k-row', style: 'justify-content:center;margin:6px 0' },
                h('button', { class: 'k-btn small', onclick: function () { speak(x.ko); } }, '🔊 Hear it'),
                h('button', { class: 'k-btn small', onclick: function () { speak(x.ko, 0.55); } }, '🐢 Slowly')),
              breakdown(x.ko, x.parts, x.lit),
              x.note ? h('div', { class: 'k-note', lang: 'ko' }, x.note) : null]
              : h('button', { class: 'k-btn', style: 'margin-top:8px', onclick: function () { t.open[i] = true; speak(x.ko); render(); } }, 'Say it, then tap to check'))];
        })));
  }
  // The piece of a travel verb's example line to highlight: the longest start of the 요 form (or of the
  // dictionary stem) that the line contains, so 찾으세요 lights up 찾 and 나왔습니다 lights up 나.
  function tvMark(x) {
    var best = '';
    [x.ko.replace(/요$/, ''), x.dict.replace(/다$/, '')].forEach(function (w) {
      for (var n = w.length; n > best.length; n--) if (x.line.indexOf(w.slice(0, n)) >= 0) { best = w.slice(0, n); break; }
    });
    return best;
  }
  function renderDrills() {
    return h('div', null,
      h('div', { class: 'k-row', style: 'margin-bottom:16px' }, [['test', '📝 Test prep'], ['verbs', 'Verbs'], ['vlist', 'Verb list'], ['listen', 'Listening'], ['markers', 'Markers'], ['questions', 'Questions'], ['numbers', 'Numbers'], ['dirs', 'Directions'], ['quick', '⚡ Quick fire'], ['read', 'Read aloud'], ['sbuild', 'Build sentences']].map(function (t) {
        return h('button', { class: 'k-btn small' + (drillView === t[0] ? ' primary' : ''), onclick: function () { drillView = t[0]; render(); } }, t[1]);
      })),
      drillView === 'verbs' ? renderVerbDrill() : drillView === 'vlist' ? renderVerbList() : drillView === 'listen' ? renderListen() : drillView === 'markers' ? renderMarkers() : drillView === 'questions' ? renderQuestions() : drillView === 'dirs' ? renderDirections() : drillView === 'quick' ? renderQuick() : drillView === 'read' ? renderRead() : drillView === 'sbuild' ? renderSentenceBuild() : drillView === 'test' ? renderTestPrep() : renderNumbers());
  }

  // ---------- Questions ----------
  // A free drill on asking. "Pick the word" blanks the question word (role `question` in the
  // breakdown); "Ask it" shows a reply and asks for the question that gets it.
  var QWORDS = {
    '뭐': 'what. It stands in the slot of the thing you do not know.',
    '뭘': 'what, as the object: 뭐 + 를 squeezed into one syllable.',
    '어디': 'where. It stands in for the place and keeps the place particle (어디에).',
    '언제': 'when. It stands in for the time word, with no particle.',
    '몇': 'how many. It stands in for a number, so a counter follows it (몇 시, 몇 개).',
    '무슨': 'which / what kind of. It never stands alone: a noun follows it (무슨 요일).',
    '얼마': 'how much, for prices (얼마예요?).',
    '얼마나': 'how long, how much of an amount (얼마나 걸려요?). 얼마 on its own asks a price.',
    '며칠': 'what date. 이에요 follows it directly (며칠이에요?).',
    '어때요': 'how about…? It comes last, after the thing you suggest + 은/는.'
  };
  var Q_RULE = 'Nothing moves and the verb does not change: the question word goes where the answer will go.';
  // "Match the answer": a generated answer with one part underlined; pick the question word
  // that asks for that part. Each entry: [button, first unit, why, generator -> { pre, key, post, q }].
  var MONTHS = ['일월', '이월', '삼월', '사월', '오월', '유월', '칠월', '팔월', '구월', '시월', '십일월', '십이월'];
  function pickOne(a) { return a[rand(0, a.length - 1)]; }
  function objMark(w) { return (w.charCodeAt(w.length - 1) - 0xAC00) % 28 ? '을' : '를'; }
  var QMATCH = [
    ['어디', 5, 'A place → 어디. It takes the answer\'s seat and keeps its particle (에 or 에서).', function () {
      if (unitActive(7) && Math.random() < 0.4) return { key: pickOne(['식당', '학교', '공원', '집']) + '에서', post: ' 점심을 먹어요.', q: '어디에서 점심을 먹어요?' };
      return { key: pickOne(['학교', '식당', '집', '병원', '시장', '공원']) + '에', post: ' 가요.', q: '어디에 가요?' };
    }],
    ['뭐', 5, 'A thing → 뭐 (뭘 is 뭐 + 를).', function () {
      var t = pickOne([['커피', '마셔요'], ['비빔밥', '먹어요'], ['책', '읽어요'], ['영화', '봐요'], ['사과', '사요']]);
      return { key: t[0] + objMark(t[0]), post: ' ' + t[1] + '.', q: '뭐 ' + t[1] + '?' };
    }],
    ['몇 개', 3, 'A count → 몇 (how many) + the answer\'s own counter: 몇 개.', function () {
      return { key: NATIVE_SHORT[rand(1, 10)] + ' 개', post: '예요.', q: '몇 개예요?' };
    }],
    ['얼마', 4, 'A price → 얼마.', function () { return { key: sino(rand(1, 9) * 1000) + ' 원', post: '이에요.', q: '얼마예요?' }; }],
    ['몇 시', 6, 'An hour is a number, so 몇 + the answer\'s own counter: 몇 시.', function () {
      return { key: NATIVE_SHORT[rand(1, 12)] + ' 시에', post: ' 일어나요.', q: '몇 시에 일어나요?' };
    }],
    ['무슨 요일', 6, 'Weekdays are names, not numbers, so it is 무슨 (which) + 요일, not 몇.', function () {
      return DAYS.length ? { pre: '오늘은 ', key: pickOne(DAYS).ko, post: '이에요.', q: '오늘 무슨 요일이에요?' } : null;
    }],
    ['언제', 6, 'Any time word → 언제, the general "when".', function () {
      return { key: pickOne(['내일', '주말에', '오전에', '오후에']), post: ' 운동해요.', q: '언제 운동해요?' };
    }],
    ['며칠', 7, 'A date → 며칠: think "몇 + 일" (how many + day), written as one word.', function () {
      return { pre: '오늘은 ', key: pickOne(MONTHS) + ' ' + sino(rand(1, 30)) + ' 일', post: '이에요.', q: '오늘이 며칠이에요?' };
    }],
    ['몇 월', 7, 'A month is a number + 월, so 몇 월. (Not on your book pages so far: standard Korean, check with your teacher.)', function () {
      return { key: pickOne(MONTHS), post: '이에요.', q: '몇 월이에요?' };
    }]
  ];
  var TIME_Q = ['몇 시', '무슨 요일', '며칠', '몇 월'];
  var matchDrill = { q: null, picked: null, right: 0, total: 0 };
  function nextMatch() {
    var on = QMATCH.filter(function (c) { return unitActive(c[1]); }), prev = matchDrill.q && matchDrill.q.cat, c, q = null, tries = 0;
    while (on.length && !q && tries++ < 20) { c = pickOne(on); if (on.length > 1 && c[0] === prev) continue; q = c[3](); }
    if (q) { q.cat = c[0]; q.why = c[2]; }
    matchDrill.q = q; matchDrill.picked = null;
  }
  function renderMatch() {
    var d = matchDrill;
    if (!d.q) nextMatch();
    var q = d.q;
    if (!q) return h('p', { class: 'k-muted' }, 'This starts with Unit 5.');
    var cats = QMATCH.filter(function (c) { return unitActive(c[1]); }).map(function (c) { return c[0]; });
    var done = d.picked !== null, also = d.picked === '언제' && TIME_Q.indexOf(q.cat) >= 0, ok = d.picked === q.cat || also;
    return [
      h('div', { class: 'k-card k-listen' },
        h('span', { class: 'k-card-tag' }, 'Which question?'),
        done ? speakBtn(q.q) : null,
        h('div', { class: 'k-front k-marker', lang: 'ko' }, q.pre || '', h('span', { class: 'k-hl' }, q.key), q.post),
        done ? h('div', { class: 'k-back' },
          h('div', { class: 'k-typed ' + (ok ? 'ok' : 'no'), lang: 'ko' }, (ok ? '✓ ' : '✗ ') + d.picked),
          ko('div', 'k-answer', q.q),
          h('ul', { class: 'k-steps', lang: 'ko' },
            also ? h('li', null, '언제 would get this answer too, but ' + q.cat + ' is the exact question for it.') : null,
            h('li', null, q.why))) : null),
      done ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { nextMatch(); render(); } }, 'Next')
        : h('div', { class: 'k-grades k-marker-choices k-match-choices', style: 'grid-template-columns:repeat(3,1fr)' }, cats.map(function (c) {
          return h('button', { class: 'k-grade', lang: 'ko', onclick: function () {
            d.picked = c; d.total++; if (c === q.cat || (c === '언제' && TIME_Q.indexOf(q.cat) >= 0)) d.right++; render(); } }, c === '뭐' ? '뭐 / 뭘' : c);
        })),
      h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' },
        h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))];
  }
  var qDrill = { mode: 'match', queue: [], q: null, picked: null, revealed: false, right: 0, total: 0 };
  function questionItems(mode) {
    var seen = {}, out = [];
    function take(text, en, parts, lit, a, cue) {
      text = String(text || '');
      if (!/\?\s*$/.test(text)) return;
      var pos = 0, word = null;
      if (parts && partsFit(text, parts)) parts.forEach(function (p) {
        while (pos < text.length && !isLetter(text[pos])) pos++;
        if (p.role === 'question' && !word) word = { w: p.w, at: pos };
        pos += lettersOnly(p.w).length;
      });
      var key = mode === 'word' ? text : text + '|' + a;
      if (seen[key] || (mode === 'word' ? !word : !a)) return;
      // With no English on the front, a yes/no question is only askable when the reply names its subject.
      if (mode === 'ask' && !word && a.indexOf(text.slice(0, 2)) < 0) return;
      seen[key] = true;
      out.push({ ko: text, en: en, parts: parts, lit: lit, a: a, cue: cue, word: word });
    }
    lessons.forEach(function (L) {
      if (!isActive(L)) return;
      (L.dialogues || []).forEach(function (d) { take(d.q, String(d.en || '').split(' / ')[0], d.q_parts, d.q_lit, d.a, d.cue); });
      if (mode === 'word') (L.grammar || []).forEach(function (g) { (g.examples || []).forEach(function (ex) { take(ex.ko, ex.en, ex.parts, ex.lit); }); });
    });
    return out;
  }
  // "By ear": a question word, alone or inside a question, is played with the text hidden; pick what it asks.
  // 누구, 왜 and 어떻게 are not in the book: Jalyn asked for them (11 Dec 2026), so their sentences are
  // composed here from the book's words and marked as outside the book on the card.
  var EAR = [['뭐', 'what'], ['뭘', 'what'], ['어디', 'where'], ['언제', 'when'], ['몇', 'how many'], ['얼마', 'how much'], ['얼마나', 'how long'], ['무슨', 'which'],
    ['며칠', 'what date'], ['어때요', 'how about'], ['누구', 'who'], ['왜', 'why'], ['어떻게', 'how']];
  var EAR_EXTRA = [
    ['누구', '누구예요?', 'Who is it?'], ['누구', '누구를 만나요?', 'Who are you meeting?'],
    ['왜', '왜 안 가요?', 'Why are you not going?'], ['왜', '왜 한국어를 공부해요?', 'Why do you study Korean?'],
    ['어떻게', '어떻게 가요?', 'How do you get there?'], ['어떻게', '어떻게 해요?', 'How do you do it?']];
  var EAR_NOTE = { '누구': 'who. It stands in for the person.', '왜': 'why. It usually comes first, before what is being asked about.', '어떻게': 'how, in what way. It sits right before the verb.' };
  function earMeaning(w) { for (var i = 0; i < EAR.length; i++) if (EAR[i][0] === w) return EAR[i][1]; return null; }
  function earItems() {
    var out = [], words = {};
    questionItems('word').forEach(function (it) {
      if (!earMeaning(it.word.w)) return;
      words[it.word.w] = true;
      out.push({ ko: it.ko, en: it.en, w: it.word.w, at: it.word.at, parts: it.parts, lit: it.lit });
    });
    if (!out.length) return out;
    EAR_EXTRA.forEach(function (x) { words[x[0]] = true; out.push({ ko: x[1], en: x[2], w: x[0], at: x[1].indexOf(x[0]), extra: true }); });
    // Each word also comes up on its own, twice, so the bare sound gets practised.
    Object.keys(words).forEach(function (w) { for (var i = 0; i < 2; i++) out.push({ ko: w, en: earMeaning(w), w: w, at: 0, alone: true, extra: !!EAR_NOTE[w] }); });
    return out;
  }
  function nextQuestion() {
    var d = qDrill, prev = d.q && d.q.ko;
    if (!d.queue.length) {
      d.queue = shuffle(d.mode === 'ear' ? earItems() : questionItems(d.mode));
      if (d.queue.length > 1 && d.queue[0].ko === prev) d.queue.push(d.queue.shift());
    }
    d.q = d.queue.shift() || null; d.picked = null; d.revealed = false;
  }
  function renderQuestions() {
    var d = qDrill;
    if (d.mode !== 'match' && !d.q) nextQuestion();
    var q = d.q;
    function score(ok) {
      d.total++;
      if (ok) d.right++; else d.queue.splice(Math.min(3, d.queue.length), 0, q);
    }
    var body;
    if (d.mode === 'match') body = renderMatch();
    else if (!q) body = h('p', { class: 'k-muted' }, 'No questions in the active units yet.');
    else if (d.mode === 'ear') {
      var labels = [];
      earItems().forEach(function (it) { var m = earMeaning(it.w); if (labels.indexOf(m) < 0) labels.push(m); });
      var order = EAR.map(function (e) { return e[1]; });
      labels.sort(function (x, y) { return order.indexOf(x) - order.indexOf(y); });
      var want = earMeaning(q.w), answered = d.picked !== null, right = d.picked === want;
      body = [
        h('div', { class: 'k-card k-listen' },
          h('span', { class: 'k-card-tag' }, 'By ear'),
          h('div', { class: 'k-listen-play' },
            h('button', { class: 'k-btn primary', onclick: function () { speak(q.ko, 0.85); } }, '🔊 Play'),
            h('button', { class: 'k-btn', onclick: function () { speak(q.ko, 0.35); } }, '🐢 Slower')),
          speechFail ? h('div', { class: 'k-note k-listen-fail' }, 'No sound came out. Check the ringer switch is not on silent and the volume is up, or try headphones.') : null,
          answered ? h('div', { class: 'k-back' },
            h('div', { class: 'k-front k-marker', lang: 'ko' }, q.ko.slice(0, q.at), h('span', { class: 'k-gap wide ' + (right ? 'ok' : 'miss') }, q.w), q.ko.slice(q.at + q.w.length)),
            h('div', { class: 'k-note' }, q.alone ? q.w + ' = ' + want : q.en),
            right ? null : h('div', { class: 'k-note k-marker-miss' }, 'You picked "' + d.picked + '". The word was ' + q.w + ' (' + want + ').'),
            h('ul', { class: 'k-steps', lang: 'ko' },
              QWORDS[q.w] || EAR_NOTE[q.w] ? h('li', null, q.w + ': ' + (QWORDS[q.w] || EAR_NOTE[q.w])) : null,
              q.extra ? h('li', null, 'Not in the book: ' + q.w + ' is standard Korean, added because you asked. Check it with your teacher.') : null),
            q.parts ? builtToggle([{ ko: q.ko, parts: q.parts, lit: q.lit }]) : null)
            : h('div', { class: 'k-hint' }, 'Listen, then tap what it is asking')),
        answered ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { nextQuestion(); render(); if (d.q) speak(d.q.ko, 0.85); } }, 'Next (plays it)')
          : h('div', { class: 'k-grades k-marker-choices', style: 'grid-template-columns:repeat(3,1fr)' }, labels.map(function (c) {
            return h('button', { class: 'k-grade', onclick: function () { d.picked = c; score(c === want); render(); } }, c);
          }))];
    }
    else if (d.mode === 'word') {
      var words = [];
      questionItems('word').forEach(function (it) { if (words.indexOf(it.word.w) < 0) words.push(it.word.w); });
      words.sort(function (a, b) { return a.localeCompare(b, 'ko'); });
      var w = q.word.w, done = d.picked !== null, both = (w === '뭐' || w === '뭘') && (d.picked === '뭐' || d.picked === '뭘');
      var ok = d.picked === w || both;
      body = [
        h('div', { class: 'k-card k-listen' },
          h('span', { class: 'k-card-tag' }, 'Question word'),
          done ? speakBtn(q.ko) : null,
          h('div', { class: 'k-front k-marker', lang: 'ko' }, q.ko.slice(0, q.word.at),
            h('span', { class: 'k-gap wide' + (done ? (ok ? ' ok' : ' miss') : '') }, done ? w : '\u00a0'), q.ko.slice(q.word.at + w.length)),
          q.a ? h('div', { class: 'k-q-reply', lang: 'ko' }, '→ ' + q.a) : null,
          done ? h('div', { class: 'k-back' },
            h('div', { class: 'k-note' }, q.en),
            both && d.picked !== w ? h('div', { class: 'k-note k-marker-miss' }, 'Also fine. 뭘 is 뭐 + 를, and 를 is often left out in speech, so both are said.') : null,
            h('ul', { class: 'k-steps', lang: 'ko' },
              QWORDS[w] ? h('li', null, w + ': ' + QWORDS[w]) : null,
              h('li', null, Q_RULE)),
            builtToggle([{ ko: q.ko, parts: q.parts, lit: q.lit }])) : null),
        done ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { nextQuestion(); render(); } }, 'Next')
          : h('div', { class: 'k-grades k-marker-choices', style: 'grid-template-columns:repeat(' + Math.min(4, words.length) + ',1fr)' }, words.map(function (c) {
            return h('button', { class: 'k-grade', lang: 'ko', onclick: function () {
              d.picked = c; score(c === w || ((w === '뭐' || w === '뭘') && (c === '뭐' || c === '뭘'))); render(); } }, c);
          }))];
    } else {
      body = [
        h('div', { class: 'k-card', onclick: function () { if (!d.revealed) { d.revealed = true; render(); } } },
          h('span', { class: 'k-card-tag' }, 'Ask it'),
          d.revealed ? speakBtn(q.ko) : null,
          h('div', { class: 'k-note' }, 'You want this reply:'),
          ko('div', 'k-front k-marker', q.a),
          d.revealed ? h('div', { class: 'k-back' },
            ko('div', 'k-answer', q.ko),
            h('div', { class: 'k-note' }, q.en),
            soundLine(q.ko),
            h('ul', { class: 'k-steps', lang: 'ko' },
              q.word ? [QWORDS[q.word.w] ? h('li', null, q.word.w + ': ' + QWORDS[q.word.w]) : null, h('li', null, Q_RULE)]
                : h('li', null, 'A yes-or-no question is the statement itself with the voice rising at the end. No word is added.')),
            builtToggle([{ ko: q.ko, parts: q.parts, lit: q.lit }]))
            : h('div', { class: 'k-hint' }, 'Say the question, then tap to check')),
        d.revealed ? h('div', { class: 'k-grades', style: 'grid-template-columns:repeat(2,1fr)' },
          h('button', { class: 'k-grade again', onclick: function () { score(false); nextQuestion(); render(); } }, 'Missed'),
          h('button', { class: 'k-grade good', onclick: function () { score(true); nextQuestion(); render(); } }, 'Got it')) : null];
    }
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Question drill'),
        h('p', { class: 'k-muted' }, d.mode === 'match' ? 'Look at the underlined part of the answer and tap the question word that asks for it.' : d.mode === 'ear' ? 'Press Play, listen without reading, and tap what the question word is asking. Sometimes it is the word on its own, sometimes a whole question.' : d.mode === 'word' ? 'Tap the question word that fits the gap. The line under it is the reply.' : 'Read the reply, then say the question that would get it.',
          ' Not part of daily review.'),
        h('div', { class: 'k-row', style: 'margin-bottom:10px' }, [['match', 'Match the answer'], ['word', 'Pick the word'], ['ask', 'Ask it'], ['ear', '🔊 By ear']].map(function (t) {
          return h('button', { class: 'k-btn small' + (d.mode === t[0] ? ' primary' : ''),
            onclick: function () { d.mode = t[0]; d.queue = []; d.q = null; d.right = d.total = 0; render(); } }, t[1]);
        })),
        body,
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' },
          h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))),
      h('div', { class: 'k-section' },
        h('h2', null, 'The question words so far'),
        h('ul', { class: 'k-numnotes', lang: 'ko' },
          h('li', null, Q_RULE + ' 밥을 먹어요 → 뭘 먹어요? 학교에 가요 → 어디에 가요?'),
          Object.keys(QWORDS).filter(function (k) { return questionItems('word').some(function (it) { return it.word.w === k; }); })
            .map(function (k) { return h('li', null, h('b', null, k), ' ' + QWORDS[k]); }),
          h('li', null, 'No question word at all: say the statement with a rising voice (커피를 좋아해요?).'))));
  }

  // ---------- Markers ----------
  // A free drill built from the sentence breakdowns: every 은/는, 이/가 or 을/를 segment (role
  // topic, subject or object) in an active unit's sentences becomes a blank to fill.
  var MARKERS = {
    topic: { pair: ['은', '는'], name: 'topic marker', why: '은/는 says what the sentence is about ("as for …"), or contrasts it with something else.' },
    subject: { pair: ['이', '가'], name: 'subject marker', why: '이/가 points at the thing that exists, is missing, has the quality or does it.' },
    object: { pair: ['을', '를'], name: 'object marker', why: '을/를 marks what the action lands on. Ask the verb "what?" and this noun is the answer.' }
  };
  var markerDrill = { mode: 'which', queue: [], q: null, picked: null, right: 0, total: 0 };
  function markerItems() {
    var seen = {}, out = [];
    function take(text, en, parts, lit) {
      text = String(text || '');
      if (!parts || !partsFit(text, parts)) return;
      var pos = 0;
      parts.forEach(function (p) {
        while (pos < text.length && !isLetter(text[pos])) pos++;
        var at = pos, m = MARKERS[p.role];
        pos += lettersOnly(p.w).length;
        if (!m || m.pair.indexOf(p.w) < 0 || at === 0 || seen[text + '|' + at]) return;
        var code = text.charCodeAt(at - 1) - 0xAC00;
        if (code < 0 || code > 11171) return;
        seen[text + '|' + at] = true;
        out.push({ ko: text, en: en, parts: parts, lit: lit, at: at, w: p.w, role: p.role, batchim: code % 28 > 0,
          noun: text.slice(text.lastIndexOf(' ', at) + 1, at) });
      });
    }
    lessons.forEach(function (L) {
      if (!isActive(L)) return;
      (L.grammar || []).forEach(function (g) { (g.examples || []).forEach(function (ex) { take(ex.ko, ex.en, ex.parts, ex.lit); }); });
      (L.dialogues || []).forEach(function (d) {
        var en = String(d.en || '').split(' / ');
        take(d.q, en[0], d.q_parts, d.q_lit); take(d.a, en[1] || en[0], d.a_parts, d.a_lit);
      });
      (L.chunks || []).forEach(function (c) { take(c.ko, c.en, c.parts, c.lit); });
    });
    return out;
  }
  function nextMarker() {
    var d = markerDrill, prev = d.q && d.q.ko;
    if (!d.queue.length) {
      d.queue = shuffle(markerItems());
      if (d.queue.length > 1 && d.queue[0].ko === prev) d.queue.push(d.queue.shift());
    }
    d.q = d.queue.shift() || null; d.picked = null;
  }
  function renderMarkers() {
    var d = markerDrill;
    if (!d.q) nextMarker();
    var q = d.q;
    if (!q) return h('div', { class: 'k-section' }, h('h2', null, 'Marker drill'), h('p', { class: 'k-muted' }, 'No sentences with markers in the active units yet.'));
    var m = MARKERS[q.role], done = d.picked !== null, ok = d.picked === q.w;
    var choices = d.mode === 'shape' ? m.pair : ['은', '는', '이', '가', '을', '를'];
    function pick(c) {
      if (done) return;
      d.picked = c; d.total++;
      if (c === q.w) d.right++; else d.queue.splice(Math.min(3, d.queue.length), 0, q);
      render();
    }
    var verdict = null;
    if (done && !ok) {
      var other = Object.keys(MARKERS).filter(function (r) { return MARKERS[r].pair.indexOf(d.picked) >= 0; })[0];
      verdict = other === q.role ? 'Right marker, wrong shape.'
        : (other === 'object' || q.role === 'object') ? d.picked + ' is the ' + MARKERS[other].name + '.'
        : 'This sentence has ' + q.w + '. 은/는 and 이/가 can both be grammatical on the same noun with a shift in emphasis; the frames in Grammar → Big ideas show which to lean on.';
    }
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Marker drill'),
        h('p', { class: 'k-muted' }, 'Fill the gap with 은/는, 이/가 or 을/를. Sentences come from your units. Not part of daily review.'),
        h('div', { class: 'k-row', style: 'margin-bottom:10px' }, [['which', 'Which marker?'], ['shape', 'Just the shape']].map(function (t) {
          return h('button', { class: 'k-btn small' + (d.mode === t[0] ? ' primary' : ''),
            onclick: function () { d.mode = t[0]; d.right = d.total = 0; nextMarker(); render(); } }, t[1]);
        })),
        h('div', { class: 'k-card k-listen' },
          h('span', { class: 'k-card-tag' }, d.mode === 'shape' ? m.name + ': ' + m.pair.join(' or ') + '?' : 'Marker'),
          done ? speakBtn(q.ko) : null,
          h('div', { class: 'k-front k-marker', lang: 'ko' }, q.ko.slice(0, q.at),
            h('span', { class: 'k-gap' + (done ? (ok ? ' ok' : ' miss') : '') }, done ? q.w : '\u00a0'), q.ko.slice(q.at + q.w.length)),
          h('div', { class: 'k-sub' }, q.en),
          done ? h('div', { class: 'k-back' },
            verdict ? h('div', { class: 'k-note k-marker-miss' }, verdict) : null,
            h('ul', { class: 'k-steps', lang: 'ko' },
              h('li', null, m.why),
              h('li', null, q.noun + (q.batchim ? ' ends in a consonant (받침), so it takes ' : ' ends in a vowel, so it takes ') + q.w + ', not ' + m.pair[q.batchim ? 1 : 0] + '.')),
            builtToggle([{ ko: q.ko, parts: q.parts, lit: q.lit }])) : null),
        done ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { nextMarker(); render(); } }, 'Next')
          : h('div', { class: 'k-grades k-marker-choices', style: 'grid-template-columns:repeat(' + (choices.length > 2 ? 3 : 2) + ',1fr)' }, choices.map(function (c) {
            return h('button', { class: 'k-grade', lang: 'ko', onclick: function () { pick(c); } }, c);
          })),
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' },
          h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))));
  }

  // ---------- Listening ----------
  // A free drill: hear a question from the active units' conversations with the text hidden,
  // then reveal the Korean, then the meaning and a model reply. A missed line comes back three later.
  var listenDrill = { unit: 'all', queue: [], q: null, stage: 0, right: 0, total: 0 };
  function listenLines() {
    var seen = {}, out = [];
    lessons.forEach(function (L) {
      if (!isActive(L) || (listenDrill.unit !== 'all' && listenDrill.unit !== L.id)) return;
      (L.dialogues || []).forEach(function (d) {
        // A prompt such as "미사코 씨: 옷을 사다 + 집에 가다" is an exercise to read, not a line anyone says.
        if (seen[d.q] || /[+:=→]/.test(d.q)) return;
        seen[d.q] = true;
        out.push({ ko: d.q, en: String(d.en || '').split(' / ')[0], a: d.a, cue: d.cue, parts: d.q_parts, lit: d.q_lit });
      });
      (L.grammar || []).forEach(function (g) {
        (g.examples || []).forEach(function (ex, i, all) {
          if (seen[ex.ko]) return;
          seen[ex.ko] = true;
          // The book prints a question and its answer as neighbouring examples: the next line is the
          // answer unless it is a question too, or the example says `answered: false`.
          var next = all[i + 1], isQ = function (t) { return /\?\s*$/.test(String(t)); };
          var a = isQ(ex.ko) && ex.answered !== false && next && !isQ(next.ko) ? next.ko : null;
          out.push({ ko: ex.ko, en: ex.en, parts: ex.parts, lit: ex.lit, a: a });
        });
      });
    });
    return out;
  }
  function nextListen() {
    var d = listenDrill, prev = d.q && d.q.ko;
    if (!d.queue.length) {
      d.queue = shuffle(listenLines());
      if (d.queue.length > 1 && d.queue[0].ko === prev) d.queue.push(d.queue.shift());
    }
    d.q = d.queue.shift() || null; d.stage = 0;
  }
  // Dates by ear (Unit 7): a month and a day are spoken inside one of the unit's sentence frames;
  // pick the month and the day you heard. Generated here, like the numbers drill.
  var dateEar = { q: null, queue: [], since: 0, m: 0, day: 0, done: false, right: 0, total: 0 };
  var DATE_FRAMES = [['', '이에요.', 'It is {d}.'], ['오늘은 ', '이에요.', 'Today is {d}.'], ['제 생일은 ', '이에요.', 'My birthday is {d}.'],
    ['시험은 ', '이에요.', 'The test is on {d}.'], ['', '에 만날까요?', 'Shall we meet on {d}?'], ['', '', '{d}']];
  var MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function nextDate() {
    var d = dateEar;
    // A missed date comes back after two new ones.
    if (d.queue.length && d.since >= 2) { d.q = d.queue.shift(); d.since = 0; }
    else {
      d.since++;
      var m = rand(1, 12), day = rand(1, [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]), f = pickOne(DATE_FRAMES);
      var date = MONTHS[m - 1] + ' ' + sino(day) + ' 일';
      d.q = { m: m, day: day, date: date, ko: f[0] + date + f[1], en: f[2].replace('{d}', day + ' ' + MONTH_EN[m - 1]) };
    }
    d.m = 0; d.day = 0; d.done = false;
  }
  function listenKinds() {
    if (!unitActive(7)) return null;
    return h('div', { class: 'k-row', style: 'margin-bottom:12px' }, [['lines', 'Sentences'], ['dates', 'Dates']].map(function (t) {
      return h('button', { class: 'k-btn small' + ((listenDrill.kind || 'lines') === t[0] ? ' primary' : ''), onclick: function () { listenDrill.kind = t[0]; render(); } }, t[1]);
    }));
  }
  function renderDateEar() {
    var d = dateEar;
    if (!d.q) nextDate();
    var q = d.q, ok = d.m === q.m && d.day === q.day;
    function sel(label, n, val, set, name) {
      var opts = [h('option', { value: '0' }, label)];
      for (var i = 1; i <= n; i++) opts.push(h('option', i === val ? { value: String(i), selected: 'selected' } : { value: String(i) }, name ? name(i) : String(i)));
      return h('select', { class: 'k-search', 'aria-label': label, disabled: d.done, onchange: function () { set(+this.value); render(); } }, opts);
    }
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Listening drill'),
        listenKinds(),
        h('p', { class: 'k-muted' }, 'A date is said out loud. Pick the month and the day you heard, then check. Not part of daily review.'),
        h('div', { class: 'k-card k-listen' },
          h('span', { class: 'k-card-tag' }, 'Date by ear'),
          h('div', { class: 'k-listen-play' },
            h('button', { class: 'k-btn primary', onclick: function () { speak(q.ko, 0.85); } }, '🔊 Play'),
            h('button', { class: 'k-btn', onclick: function () { speak(q.ko, 0.35); } }, '🐢 Slower'),
            h('button', { class: 'k-btn', onclick: function () { speakWords(q.ko, 0.6); } }, 'Word by word')),
          speechFail ? h('div', { class: 'k-note k-listen-fail' }, 'No sound came out. Check the ringer switch is not on silent and the volume is up, or try headphones.') : null,
          h('div', { class: 'k-row k-date-pick' },
            sel('Month', 12, d.m, function (v) { d.m = v; }, function (i) { return i + ' · ' + MONTH_EN[i - 1].slice(0, 3); }),
            sel('Day', 31, d.day, function (v) { d.day = v; })),
          d.done ? h('div', { class: 'k-back' },
            ko('div', 'k-answer', q.ko),
            h('div', { class: 'k-note' }, q.en),
            ok ? null : h('div', { class: 'k-note k-marker-miss' }, 'You picked ' + (d.day || '?') + ' ' + (d.m ? MONTH_EN[d.m - 1] : '?') + '. It was ' + q.day + ' ' + MONTH_EN[q.m - 1] + '.'),
            h('ul', { class: 'k-steps', lang: 'ko' },
              h('li', null, MONTHS[q.m - 1] + ' = month ' + q.m + (q.m === 6 ? ' (육 drops its ㄱ: 유월)' : q.m === 10 ? ' (십 drops its ㅂ: 시월)' : '') + '. ' + sino(q.day) + ' 일 = day ' + q.day + '.'),
              h('li', null, 'Month first, then day, both in Sino-Korean numbers.'),
              q.day % 10 === 1 && q.day !== 11 || q.day === 11 ? h('li', null, 'Careful: ' + sino(q.day) + ' 일 has 일 twice. The first is the number 1, the second is "day".') : null))
            : h('div', { class: 'k-hint' }, 'Listen, then pick the month and the day')),
        d.done ? h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', onclick: function () { nextDate(); render(); speak(d.q.ko, 0.85); } }, 'Next (plays it)')
          : h('button', { class: 'k-btn primary', style: 'display:block;width:100%;margin-top:10px', disabled: !(d.m && d.day), onclick: function () {
            d.done = true; d.total++;
            if (ok) d.right++; else { d.queue.push(q); d.since = 0; }
            render();
          } }, 'Check'),
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' }, h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))));
  }
  function renderListen() {
    var d = listenDrill;
    if (d.kind === 'dates' && unitActive(7) && canSpeak) return renderDateEar();
    var units = lessons.filter(function (L) {
      return isActive(L) && ((L.dialogues || []).length || (L.grammar || []).some(function (g) { return (g.examples || []).length; }));
    });
    if (d.unit !== 'all' && !units.some(function (L) { return L.id === d.unit; })) { d.unit = 'all'; d.queue = []; d.q = null; }
    if (!d.q) nextListen();
    var q = d.q;
    if (!canSpeak || !q) {
      return h('div', { class: 'k-section' }, h('h2', null, 'Listening drill'),
        h('p', { class: 'k-muted' }, !canSpeak ? 'This browser has no speech voice, so there is nothing to play.' : 'No sentences in the active units yet.'));
    }
    function score(ok) {
      d.total++;
      if (ok) d.right++; else d.queue.splice(Math.min(3, d.queue.length), 0, q);
      nextListen(); render();
      if (d.q) speak(d.q.ko);
    }
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Listening drill'),
        listenKinds(),
        h('p', { class: 'k-muted' }, 'Sentences from your units, sound only. Listen as often as you like, ',
          'say what it means (or answer it, if it is a question), then check. Not part of daily review.'),
        units.length > 1 ? h('div', { class: 'k-row', style: 'margin-bottom:10px' }, [['all', 'All units']].concat(units.map(function (L) {
          return [L.id, String(L.title).split(':')[0]];
        })).map(function (u) {
          return h('button', { class: 'k-btn small' + (d.unit === u[0] ? ' primary' : ''),
            onclick: function () { d.unit = u[0]; d.queue = []; d.q = null; d.right = d.total = 0; render(); } }, u[1]);
        })) : null,
        h('div', { class: 'k-card k-listen' },
          h('span', { class: 'k-card-tag' }, 'Listen'),
          h('div', { class: 'k-row k-listen-play' },
            h('button', { class: 'k-btn primary', onclick: function () { speak(q.ko); } }, '▶ Play'),
            h('button', { class: 'k-btn', onclick: function () { speak(q.ko, 0.35); } }, '🐢 Slower'),
            h('button', { class: 'k-btn', onclick: function () { speakWords(q.ko, 0.6); } }, 'Word by word')),
          d.stage >= 1 ? h('div', { class: 'k-back' },
            ko('div', 'k-answer', q.ko),
            soundLine(q.ko),
            d.stage >= 2 ? [h('div', { class: 'k-note' }, q.en),
              !q.a ? null : h('div', { class: 'k-listen-reply' }, h('span', { class: 'k-muted' }, q.cue ? 'A reply (' + q.cue + '): ' : 'The answer: '), ko('span', null, q.a), speakBtn(q.a, 'k-speak inline')),
              builtToggle([{ label: 'Question', ko: q.ko, parts: q.parts, lit: q.lit }])] : null) : null,
          speechFail ? h('div', { class: 'k-note k-listen-fail' }, 'No sound came out. Check the ringer switch is not on silent and the volume is up, ',
            'and open this page in Safari or Chrome itself, not inside another app. ',
            koVoice ? '' : 'This device also reports no Korean voice: on iPhone add one under Settings → Accessibility → Spoken Content → Voices → Korean.') : null,
          d.stage < 2 ? h('button', { class: 'k-btn k-listen-next', onclick: function () { d.stage++; render(); } },
            d.stage === 0 ? 'Show the Korean' : 'Show the meaning') : null),
        d.stage === 2 ? h('div', { class: 'k-grades', style: 'grid-template-columns:repeat(2,1fr)' },
          h('button', { class: 'k-grade again', onclick: function () { score(false); } }, 'Needed the text'),
          h('button', { class: 'k-grade good', onclick: function () { score(true); } }, 'Caught it by ear')) : null,
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:flex-end' },
          h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' by ear' : ''))));
  }

  // ---------- Numbers ----------
  // A free drill (not graded into review) over the number material of Units 3, 4 and 6:
  // native 1-12, Sino-Korean up to the 만 range, counters, prices and the clock.
  var NATIVE = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열하나', '열둘'];
  var NATIVE_SHORT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
  var SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
  function sinoBelow10000(n) {
    var out = '';
    [[1000, '천'], [100, '백'], [10, '십']].forEach(function (u) {
      var d = Math.floor(n / u[0]) % 10;
      if (d) out += (d === 1 ? '' : SINO[d]) + u[1];   // 1 is not said before 십, 백, 천
    });
    return out + SINO[n % 10];
  }
  function sino(n) {
    if (n < 10000) return sinoBelow10000(n);
    var man = Math.floor(n / 10000), rest = n % 10000;
    return (man === 1 ? '' : sinoBelow10000(man)) + '만' + (rest ? ' ' + sinoBelow10000(rest) : '');
  }
  function rand(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  var COUNTERS = [['개', 'thing', 'things'], ['병', 'bottle', 'bottles'], ['잔', 'cup', 'cups']];
  var NUM_MODES = {
    native: ['Native 1–12', function () { var n = rand(1, 12); return { show: String(n), label: 'native Korean (counting)', ko: NATIVE[n] }; }],
    sino: ['Sino 1–99', function () { var n = rand(1, 99); return { show: String(n), label: 'Sino-Korean (reading off)', ko: sino(n) }; }],
    mixed: ['Either', function () { return NUM_MODES[Math.random() < 0.5 ? 'native' : 'sino'][1](); }],
    count: ['Counters', function () {
      var n = rand(1, 12), c = COUNTERS[rand(0, 2)];
      return { show: n + ' ' + (n === 1 ? c[1] : c[2]), label: 'native number + ' + c[0], ko: NATIVE_SHORT[n] + ' ' + c[0],
        note: n <= 4 || n >= 11 ? NATIVE[n] + ' shortens to ' + NATIVE_SHORT[n] + ' before a counter' : null };
    }],
    price: ['Prices', function () {
      var k = rand(0, 2), n = k === 0 ? rand(1, 9) * 100 : k === 1 ? rand(10, 99) * 100 : rand(10, 99) * 1000;
      return { show: n.toLocaleString('en-US') + '원', label: 'price (Sino-Korean + 원)', ko: sino(n) + ' 원' };
    }],
    time: ['Clock', function () {
      var hr = rand(1, 12), m = rand(0, 11) * 5;
      return { show: hr + ':' + (m < 10 ? '0' : '') + m, label: 'native hour + 시, Sino minutes + 분',
        ko: NATIVE_SHORT[hr] + ' 시' + (m ? ' ' + sino(m) + ' 분' : ''), note: m === 30 ? 'or ' + NATIVE_SHORT[hr] + ' 시 반' : null };
    }]
  };
  // Days of the week come from the lesson vocabulary (every word ending in 요일 with an English day name).
  var DAYS = [];
  lessons.forEach(function (L) {
    (L.vocab || []).forEach(function (v) { if (/.요일$/.test(v.ko)) DAYS.push({ ko: v.ko, en: String(v.en), lessonId: L.id }); });
  });
  NUM_MODES.days = ['Days', function () {
    var v = DAYS[rand(0, DAYS.length - 1)];
    return { show: v.en, label: 'day of the week', ko: v.ko, note: soundOf[v.ko] ? 'sounds like ' + soundOf[v.ko] : null };
  }];
  var numDrill = { mode: 'mixed', reverse: false, q: null, revealed: false, right: 0, total: 0 };
  function newNumber() {
    var prev = numDrill.q && numDrill.q.ko, q, tries = 0;
    do { q = NUM_MODES[numDrill.mode][1](); } while (q.ko === prev && ++tries < 5);
    numDrill.q = q; numDrill.revealed = false;
  }
  function renderNumbers() {
    var d = numDrill;
    var clockOn = lessons.some(function (L) { return /^06/.test(L.id) && isActive(L); });
    var daysOn = DAYS.length > 1 && lessons.some(function (L) { return L.id === DAYS[0].lessonId && isActive(L); });
    var modes = ['mixed', 'native', 'sino', 'count', 'price'].concat(clockOn ? ['time'] : [], daysOn ? ['days'] : []);
    if (modes.indexOf(d.mode) < 0) d.mode = 'mixed';
    if (!d.q) newNumber();
    var q = d.q;
    function score(ok) { d.total++; if (ok) d.right++; newNumber(); render(); }
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, daysOn ? 'Numbers and days drill' : 'Number drill'),
        h('p', { class: 'k-muted' }, d.reverse ? 'Read the Korean, say the number, then tap to check.' : 'Say it in Korean, then tap to check.',
          ' Not part of daily review.'),
        h('div', { class: 'k-row', style: 'margin-bottom:10px' }, modes.map(function (m) {
          return h('button', { class: 'k-btn small' + (d.mode === m ? ' primary' : ''),
            onclick: function () { d.mode = m; d.right = d.total = 0; newNumber(); render(); } }, NUM_MODES[m][0]);
        })),
        h('div', { class: 'k-card', onclick: function () { if (!d.revealed) { d.revealed = true; render(); } } },
          h('span', { class: 'k-card-tag' }, q.label),
          speakBtn(d.reverse || d.revealed ? q.ko : null),
          d.reverse ? ko('div', 'k-front', q.ko) : h('div', { class: 'k-front k-num' + (/^\d/.test(q.show) ? '' : ' word') }, q.show),
          d.revealed ? h('div', { class: 'k-back' },
            d.reverse ? h('div', { class: 'k-answer k-num' }, q.show) : ko('div', 'k-answer', q.ko),
            q.note ? h('div', { class: 'k-note', lang: 'ko' }, q.note) : null)
            : h('div', { class: 'k-hint' }, 'Tap to reveal')),
        d.revealed ? h('div', { class: 'k-grades', style: 'grid-template-columns:repeat(2,1fr)' },
          h('button', { class: 'k-grade again', onclick: function () { score(false); } }, 'Missed'),
          h('button', { class: 'k-grade good', onclick: function () { score(true); } }, 'Got it')) : null,
        h('div', { class: 'k-row', style: 'margin-top:10px;justify-content:space-between' },
          h('label', { class: 'k-muted' }, h('input', { type: 'checkbox', checked: d.reverse,
            onchange: function (e) { d.reverse = e.target.checked; newNumber(); render(); } }), ' Korean first'),
          h('span', { class: 'k-muted' }, d.total ? d.right + ' of ' + d.total + ' right' : ''))),
      h('div', { class: 'k-section' },
        h('h2', null, 'The two sets'),
        h('table', { class: 'k-itable k-numtable' },
          h('tr', null, ['', 'Native', 'Before a counter', 'Sino'].map(function (c) { return h('th', null, c); })),
          [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (n) {
            return h('tr', null, h('td', null, n), ko('td', null, NATIVE[n]),
              ko('td', n <= 4 ? null : 'k-muted', n <= 4 ? NATIVE_SHORT[n] : 'same'), ko('td', null, n === 10 ? '십' : SINO[n]));
          })),
        h('ul', { class: 'k-numnotes', lang: 'ko' },
          h('li', null, 'Native: count how many (사과 하나, 커피 세 잔, 세 시). 11 and 12 are 열하나 and 열둘, 열한 and 열두 before a counter.'),
          h('li', null, 'Sino: read a number off (prices, minutes, dates). Build it digit by digit: 이십삼 is 2·10·3, 천팔백 is 1000·8·100.'),
          h('li', null, 'A leading 1 is not said: 10 is 십, 100 is 백, 1,000 is 천, 10,000 is 만, never 일십 or 일만.'),
          h('li', null, 'Korean groups big numbers by 만 (10,000), not by thousands: 35,000 is 삼만 오천, three 만 and five 천.'),
          h('li', null, '여덟 is said 여덜, and 십육 (16) is said 심뉵.'))));
  }

  // ---------- Hangul ----------
  function newSyllable() {
    function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
    var i = pick(BASIC_INITIALS), v = pick(BASIC_VOWELS), f = drill.finals && Math.random() < 0.7 ? pick(SIMPLE_FINALS) : [0, ''];
    drill.syllable = { text: String.fromCharCode(0xAC00 + (i * 21 + v) * 28 + f[0]), rom: ROM_INITIAL[i] + ROM_VOWEL[v] + f[1] };
    drill.revealed = false;
  }
  function renderHangul() {
    if (!drill.syllable) newSyllable();
    var d = drill;
    return h('div', null,
      h('div', { class: 'k-section' },
        h('h2', null, 'Syllable drill'),
        h('p', { class: 'k-muted' }, 'Read the block aloud, then tap to check. Not graded.'),
        h('div', { class: 'k-card', onclick: function () { if (d.revealed) newSyllable(); else d.revealed = true; render(); } },
          speakBtn(d.syllable.text),
          ko('div', 'k-front glyph', d.syllable.text),
          d.revealed ? h('div', { class: 'k-back' }, h('div', { class: 'k-answer' }, d.syllable.rom))
            : h('div', { class: 'k-hint' }, 'Tap to reveal')),
        h('label', { class: 'k-muted', style: 'display:block;margin-top:10px' }, h('input', { type: 'checkbox', checked: d.finals,
          onchange: function (e) { d.finals = e.target.checked; newSyllable(); render(); } }), ' Include final consonants (받침)')),
      HANGUL.map(function (group) {
        return h('div', { class: 'k-section' }, h('h2', null, group[0]),
          h('div', { class: 'k-chart' }, group[1].map(function (j) {
            return h('div', { class: 'k-jamo', title: j[2] || null, onclick: function () { speak(j[0]); } },
              ko('b', null, j[0]), h('span', null, j[1]));
          })));
      }),
      h('p', { class: 'k-muted' }, canSpeak ? 'Tap a letter to hear it (uses your device\'s Korean voice, if installed).' : ''));
  }

  readRoute();
  render();
})();
