# jalyncai.com

Hugo site (PaperModX theme as a git submodule), built and deployed to GitHub Pages by
`.github/workflows/deploy.yml` with Hugo 0.131.0 extended on every push to `main`.
`public/` is a stale committed build; CI output is what ships, so don't edit it.

## Korean revision (`/korean`)

An unlisted flashcard page at jalyncai.com/korean for revising Korean class material.

- `content/korean/index.md` — the page (noindex, hidden from lists, RSS and sitemap).
- `content/korean/lessons/*.yaml` — one file per textbook unit; this is the only thing
  that changes week to week.
- `layouts/korean/single.html` — reads every lesson file and hands it to the app as JSON.
- `assets/korean/app.js`, `app.css` — the app: spaced repetition (simplified SM-2),
  progress in the browser's localStorage, a searchable Grammar tab, built-in Hangul deck
  and syllable drill.

Jalyn asked (10 Dec 2026) for no repeated cards, so the app makes one card per thing:
- a vocabulary word is one card, Korean → English by default (`vocabDir` in Settings can make
  it English → Korean or both);
- a "Verb" card (요 form → meaning) only where the 요 form no longer starts with the stem
  (마셔요, 봐요, 공부해요), since the word's vocabulary card covers the rest;
- an example gets no "Sentence" card when it has a `blank` (the Fill-in card covers it) or is
  word for word a line of one of the unit's dialogues.
Progress on a card that is no longer made stays in storage and returns if the setting changes.

The open tab is kept in the address (`#lessons`, `#grammar/units`, `#drills/quick`, `#hangul`; Review has none) so a refresh
stays on it (Jalyn asked, 15 Dec 2026): `routeOf` / `readRoute` in `app.js`. A new drill view must be added to `DRILL_VIEWS`.

"My list" on the Review tab is a hand-picked set of cards (ids in `picked` in localStorage,
so on that device only, and included in the progress export). Cards are starred from its search
box or with ☆ during any session; practising it grades cards into the normal schedule.

The Travel tab (`#travel`; Jalyn asked for it, 17 Dec 2026, before a month in Seoul) is a phrasebook read from
`content/korean/travel.yaml` (`{ ko, en, note?, lit?, parts? }`): each phrase with audio, its breakdown and a note
saying which piece is outside the book. "Test me" hides the Korean until tapped. The first three phrases are Jalyn's
picks; the rest Claude chose and wrote at her request ("pull up helpful phrases"), so they are outside the book and
labelled so. A heading is printed where `group` changes. They never become review cards. Add new ones inside their group.

The Travel tab's second view, "Verbs you'll hear" (`#travel/verbs`; Jalyn asked, 19 Dec 2026), lists everyday verbs
and describing words from `content/korean/travel-verbs.yaml` (`{ group, ko, dict, en, line?, line_en?, note?, sound?, book? }`,
`ko` being the 요 form): each with audio, its dictionary form and a line it turns up in. "Test me" hides everything
but the audio. Claude chose and wrote them; `book: true` marks a word that is in a unit's vocabulary. Never review cards.

"Drill" (`#travel/drill`; Jalyn asked for a drill of the Travel tab's own, 27 Dec 2026; `renderTravelDrill`, `tdPool` in `app.js`) is four-choice
practice over the Travel lists (phrases, till, transport, verbs, signs, food labels): Korean → English, by ear, or English → Korean, with a set
filter; a miss returns after two others and wrong choices come from the same list. A new list file must be added to `tdPool`. Never review cards.

Two more Travel views (Jalyn asked, 19 Dec 2026, for what would help over a month there), both written by Claude, outside
the book and never review cards: "At the till" (`#travel/till`, `travel-till.yaml`, `{ group, ko, en, say?: [{ ko, en }], note? }`):
what staff ask, with short answers to give; "Test me" plays the question with the words hidden. "Signs" (`#travel/signs`,
`travel-signs.yaml`, `{ group, ko, en, hanja?, note?, book? }`): words on kiosks, doors, stations and menus, with the
hanja as a hook (Jalyn reads Chinese); "Test me" hides the meaning.

"Transport" (`#travel/transit`, `travel-transit.yaml`, `{ group, ko, en, mark?, note? }`, drawn by the till renderer; Jalyn asked,
22 Dec 2026, because all she caught on the subway was 문): subway, bus and card-reader announcements with the words to catch
in `mark`. Claude wrote them from memory of the standard Seoul wording, simplified, so they may differ from the recordings.
Above the list, "Catch the stop" (`renderCatch`, `STOPS` in `app.js`) plays a made-up stop announcement and asks for the
station and the door side. Never review cards.

"Food labels" (`#travel/labels`, `travel-labels.yaml`, the same shape and renderer as Signs; Jalyn asked, 20 Dec 2026, calling it
very important): the nutrition panel in printed order, front-of-pack claims, ingredients and allergens, dates and storage.
Chosen by Claude, outside the book, never review cards. It is a reading aid, not allergy or medical advice.

"Addresses" (`#travel/addr`; Jalyn asked, 20 Dec 2026, to decode addresses given in English) is generated in `app.js`:
`ADDR_AREAS` holds real place names (Hangul and the map apps' romanisation) and `addrNext` adds a made-up lot or
building number, shows the romanised address, then decodes it into chips (도 시 군 구 읍 면 동 리 가, 대로 로 길). Below it
are the level tables and the romanisation hints. Jalyn's own examples may be where she is staying, so never commit
an address she sends; use public place names with made-up numbers.

Every Travel view has "How it's built" chips (Jalyn asked for the explainers on all of them, 19 Dec 2026). The phrases
carry their own `parts`; the till questions and answers, the verbs' lines, the Endings sentences and the signs take
theirs from `content/korean/travel-built.yaml`, a map from the exact sentence to its `parts` (a sign with hanja is split
syllable by syllable, glossed with the character). Editing a sentence there or in `EAR_ENDINGS` means updating its key;
the console warns when parts do not spell their sentence.

The Drills tab holds nine free drills generated in `app.js`, none part of daily review.

"Endings" (the Travel tab's third view, `#travel/endings`, moved there from Drills at Jalyn's request; she asked for it, 19 Dec 2026, to hear suffixes by ear in Seoul) plays a sentence
with the text hidden and asks what its ending is doing, from four choices. `EAR_ENDINGS` in `app.js` holds 17
endings that Book 1 does NOT teach (formal -습니다, honorific questions, 드릴까요 / 드릴게요, permission and
prohibition, can / can't, have to, don't, future, want to, and the joins 고, 아/어서, (으)면, 는데), each with two or
three sentences written by Claude and a tip; `x` lists endings too close in meaning to offer as wrong choices. It
is for recognition only: do not turn these into review cards or teach them as rules until Book 2 covers them.

"Test prep" (first on the Drills tab) is the teacher's review whiteboard for the written and listening
test of 17 Dec 2026, typed into `TEST_PREP` in `app.js` from Jalyn's photo: the English → Korean list
("Write it", with an optional typed answer, and "Listen"), four questions with the teacher's sample
answers ("Answer it") and six fill-ins. Items with `mine: true` and all the fill-in answers were left
blank on the board and supplied by Claude; the cards say so. "Oral" is the second board (`TP_ORAL`): the
teacher's nine questions in order, heard with the text hidden; the circled part of each answer (date, day,
hour, position word, minutes) is drawn at random each round and shown as a cue (Jalyn said she is really bad at
oral), the back highlights it and says which question word it replaced, and
the phone card makes up a number each time; "Mixed up" shuffles the nine questions (Jalyn asked) (the board's numbers were classmates', so never commit them).
Remove or replace it after the test.

The verb changer takes every form of the grammar point with `meaning_cards` and asks for the
요 form, the dictionary form, the 안 form or the -지만 form, with the steps explained on the
back. Answers come from the lesson file (`to`, `from`, and `neg` for the 안 form: a string
where 안 goes inside a noun + 하다 verb, `false` to leave a verb out); the app only shows its
step-by-step reasoning when its own rule reproduces `to`. With "With its noun" on (the
default) each verb is shown inside one of the unit's `chunks` that ends in its 요 form
(커피를 마시다 → 커피를 마셔요), and an English → 요 exercise asks for the whole chunk; a
verb with no chunk is shown bare.
A "Words" filter splits the list into verbs and adjectives: a word counts as a verb when its
vocabulary `en` starts with "to " (or "not to "), so keep that convention.
Once Unit 7 is active it has two more exercises. "Past" starts from the 요 form and swaps 요
for ㅆ어요 (the rule is applied to every verb on the list; a form listed under the 았어요/었어요
point wins if it differs). "Shall we" (Unit 7) and "Please do"
(Unit 3, -(으)세요) go on the stem by the batchim rule, for every action verb of the list; a
form listed under that grammar point wins, and `kka: false` / `seyo: false` on a form in the
아요/어요 list leaves a verb out (먹다, 자다, 있다 take a different honorific word). Every verb on
the list is regular for these endings; before adding a ㄹ, ㅂ, ㄷ or 으 irregular, give it its
forms explicitly. Once Unit 9 is active there are two more: "-ing" (stem + 고 있어요, not 있다/없다) and "For me" (the 요 form with 요 swapped for 주세요; a form listed under the 아/어 주세요 point wins, a verb with `kka: false` is left out unless listed, and 주다, 자다, 쉬다 are skipped). A button at the top opens the big idea `three-attachments` ("a stem and three doors", Jalyn asked to go back to first principles on verbs). The "Verb list" view on the Drills tab (Jalyn asked for a plain list) shows every word with each form and how it is made, from the same code as the drill. The
book has no future tense in Units 2-9, so there is no future exercise.

The listening drill plays each distinct dialogue `q` and grammar example of the active units
through the device's Korean voice with the text hidden, then reveals the Korean, then the
meaning and, for a dialogue, a model reply. A grammar example that is a question takes the next
example as its answer unless that is a question too; put `answered: false` on a question whose
next example is not its answer. A dialogue `q` that is a written prompt (it contains `+` or `:`)
is left out, since nobody says it.

Once Unit 7 is active the listening drill has a "Dates" side (Jalyn asked for it): a random
month and day are spoken inside one of a few Unit 7 sentence frames (`DATE_FRAMES` in
`app.js`), and the month and day are picked from two lists.

The marker drill blanks one 은/는, 이/가 or 을/를 in a sentence of an active unit and asks for
it. It is generated from `parts`: every segment whose role is topic, subject or object and
whose `w` is one of those six.

The question drill has four modes. "Match the answer" (the default) generates an answer in
`app.js` (`QMATCH`: a place, thing, count, price, hour, weekday, time word, date or month, each
gated on its unit), underlines the key part and asks which question word gets it; 언제 is also
accepted for the precise time questions. 몇 월 is in it at Jalyn's request although the book
pages so far do not show it. "Pick the word" blanks the `question`-role segment of a
dialogue `q` or grammar example and offers the question words found in the active units (뭐
and 뭘 are both accepted). "Ask it" shows a dialogue's `a` and asks for the question, yes/no questions
included. Jalyn asked for no English on the fronts, so the reply is the only clue and the
English appears after answering. "By ear" (also opened from the question-words idea in the Grammar tab) plays a question
word, alone or inside a question of the active units, with the text hidden and asks what it
is asking, in English. Jalyn asked (11 Dec 2026) to have 누구, 왜 and 어떻게 in it although the
book does not teach them: their six sentences (`EAR_EXTRA`) were composed by Claude from book
words and the card says so. The one-line notes per question word live in
`QWORDS` in `app.js`; a word not listed there gets no note.

The directions drill (Unit 8, Jalyn asked for it) is generated in `app.js` from the unit's words
and three book patterns: "Where is it?" (위 아래 앞 뒤 옆 안 in "N이/가 N' 위에 있어요", read or
filled in; 밖 is from Jalyn's class note), "Which way?" (앞으로 / 왼쪽으로 … (쭉) 가세요 / 오세요)
and "로 or 으로", plus "Build it" (the default; Jalyn was struggling to form the sentences and with
근처): the English is shown and the sentence is assembled from tiles; each marker (이/가, 은/는, 에, (으)로,
까지, 에서) is its own tile that sticks to the word before it, with rival markers as decoys (Jalyn asked
for her markers to be tested inside the building),
over seven frames (`makeBuild`: 이 근처에 … 있어요?, 어디에 있어요?, a position, a direction, the
two-sentence answer, 까지 얼마나 걸려요? and its answer, and the supermarket of p.121: where a
food is and the two-sentence reply, from `GOODS`). "Markers" (`makeDirMark`, Jalyn asked for it) blanks one particle
of the same frames (에, (으)로, 까지, 에서, 이/가, 은/는) with the English shown and four choices. Its sentences are composed by the app from those patterns, not quoted from the
book; the book's own Unit 8 conversations (pp.116-122) are in the lesson file's `dialogues`.

Build sentences (Jalyn asked for the directions "Build it" on every unit) shows the English of a
dialogue line or grammar example of the active units and has her assemble the Korean from tiles. It
only uses sentences with `parts`: `sbTokens` groups the parts into words and makes a last segment
that is a marker (은/는 이/가 을/를 에 에서 (으)로 까지 하고) its own tile, and the bank adds markers that
are wrong there. 은/는 and 이/가 are accepted for each other; otherwise the book's order is required.
A unit filter is at the top. So adding `parts` to a sentence also adds it to this drill.

Quick fire (Jalyn asked for speed) shows or speaks one vocabulary word of the active units with
four English choices and a 2-6 second clock (or, with "English → Korean", the English with four
Korean choices); tapping an answer brings the next word at once and a
miss or timeout returns after two others. Sets: time words (`QF_TIME` in `app.js`, looked up in
the units' `vocab`), verb forms (a conjugated form from the verb changer; the choices are the same
verb's other forms), verbs, all words, or one unit. Jalyn asked for the forms she hears, so a
verb or adjective is shown as its 요 form from the 아요/어요 list, never as 다; a verb with no 요
form there (쓰다) is left out of quick fire. Misses and timeouts are
recorded in `qfMiss` in localStorage (that device only, in the progress export), listed under the
drill most-missed first, drillable as "My misses", and dropped after three right in a row.

Read aloud (Jalyn asked for cold-reading practice) shows Korean to sound out, then plays it and
gives the time taken; she marks it "Read it right" or "Stumbled" (back after two others). Sets:
passages (the default; Jalyn asked for them not to be static, so `makePassage` in `app.js` generates
each one: a scene from `SCENES`, its sentence patterns filled with random words from `PG` and some
sentences dropped; the patterns are Claude's, limited to the grammar of the units up to the scene's
`unit`, not quoted from the book; particles are chosen by batchim in `pt`), with a per-sentence
translation and audio after reading), sentences of the active units,
new words (real words she has not met, at her request: the vocabulary of units not yet started, plus
`READ_NEW` in `app.js`, about 140 everyday nouns chosen by Claude from outside the book and labelled
so; they never become cards), her own words, sound changes (everything with a
`sound`).

The numbers drill is generated the same way (not in the lesson files): native 1–12, Sino-Korean up to the 만 range, counters (개 병 잔), prices
and, once Unit 6 is active, the clock and the days of the week (read from that unit's `vocab`). It stays inside what Units 3, 4 and 6 teach, so it
has no native numbers above 12 (스물 and up are not in the book).

In the Lessons tab a unit first shows "How the sentences fit together" when an idea in
`insights.yaml` has `steps` and `units` is exactly that unit (Unit 8's `unit-8-map`; Jalyn could not
work out the two-sentence direction answers from the folded Conversations). A step whose `a` is word
for word a dialogue line or example with `parts` shows those chips. Each conversation also has a
folded "How it is built".
In the Lessons tab (Jalyn asked for it to be easier to take in) a unit opens on its Grammar as
numbered cards: pattern, meaning, rule, forms as pills and two examples with the `blank` piece
highlighted, the rest folded under "N more examples". Vocabulary, Verb chunks, Join sentences and
Conversations (drawn as chat bubbles) are folding sections below it, closed until tapped. The
Grammar tab's "By unit" view uses the same cards without numbers.

### Big ideas (`content/korean/insights.yaml`)

Jalyn does not want the textbook repeated back. The Grammar tab opens on "Big ideas":
cross-unit explanations of *why* groups of rules behave alike (batchim then vowel, the
아/어 decision, which number system when). Each entry has `why` paragraphs, a comparison
`table`, `watch` notes and `checks`, which become "Rule" cards introduced once the
check's `unit` is active.

- An idea can have `steps` (Jalyn asked for something easier to take in than paragraphs): numbered
  cards `{ title, q?, a?, en?, mark?, diagram?, new?, note? }`. `mark` lists substrings to highlight
  in `q`/`a`, in order; `diagram` is `"pos"` (position words round a box), `"doors"` (the verb endings grouped by how they attach), `"pick"` (three questions that choose 을/를, 이/가 or 은/는), `"shapes"` (those markers after a batchim and a vowel), `"where"` (three questions that choose 에 or (으)로) or `"ways"` (the four
  directions), both drawn in `app.js`. With `steps`, the `why` paragraphs fold under "The long version".
- This file is Claude's own synthesis, so accuracy matters more than coverage. Only
  generalise over grammar the book's units 2–9 contain, use the book's own example words,
  and flag anything outside the book as such instead of teaching it.
- When Jalyn brings a confusion or a pattern from class, add or extend an idea here
  rather than adding another per-unit note.
- Changing an idea's `id` or a check's `q` resets progress on those cards.
- Quote every string inside `[ ]` and `{ }`.

### Lesson files

The course is SNU *Active Korean 1* (9 units; Unit 1 is Hangeul, covered by the built-in
deck). There is one file per unit, `NN-short-name.yaml`, with `NN` the unit number. The
grammar in units 2–9 was transcribed from the book's Grammar Reference (pp. 142–151);
vocabulary is added from Jalyn's class notes and photos as each unit is taught.

```yaml
title: "Unit 3: Restaurant 식당"
date: 2026-12-11          # optional: first class; a future date keeps the unit "upcoming"
                          # or "2026-12-11 14:00" (quoted) to start at a time, on the device's clock
upcoming: true            # optional: same effect with no date; delete when the unit starts
vocab:
  - ko: 물
    en: water
    note: optional hint    # optional
grammar:
  - pattern: N 주세요
    meaning: please give me N
    note: optional usage rule            # optional, shown on card backs
    forms_prompt: before a counter       # optional, replaces the pattern on form cards
    forms:                               # optional: conjugation / attachment drills
      - { from: 주다, to: 주세요 }
    examples:                            # optional
      - ko: 물 주세요.
        en: Water, please.
        blank: 주세요       # optional: makes a fill-in-the-blank card
```

A grammar point with `meaning_cards: true` (the 아요/어요 point in Unit 5) also turns each
form into a "Verb" card (먹어요 → to eat), shows the 요 form on that word's vocabulary cards
and in the Lessons table, and feeds the unit's "Verbs only" practice. The meaning is looked
up from any unit's `vocab`, so a form whose `from` is not a vocabulary word gets no card.

A form can carry `sound` (how `to` is said) and `from_sound` (how `from` is said), and a
vocabulary word can carry `sound`, each a Hangul respelling such as `sound: "머거요"`. The
cards show it as "sounds like …" wherever that word appears. Add one only where the
batchim makes the sound differ from the spelling, following the standard pronunciation.

A unit can also have `dialogues`, taken from its Key Dialogues and Conversation Drills
pages. Each `{ q, cue, a, en }` becomes a "Reply" card: `q` is the line Jalyn reads or
hears, `cue` says in English what to answer, `a` is the model reply and `en` translates
both. Use the book's own substitution items for variations. The card id is the lesson
plus `q` and `cue`, so that pair must be unique in a unit.

A unit can have `chunks`, verb-plus-noun phrases from its own sentences
(`{ ko, en, sound?, lit?, parts? }`). Each is a "Chunk" card (English first, say the
Korean), practised in sets of six in file order from the Lessons tab, so append new chunks
rather than inserting them. The id is the lesson plus `ko`.

A unit can have `joins`, pairs for combining sentences (`{ from, to, en, cue }` plus
optional `from_parts`/`from_lit`/`to_parts`/`to_lit`). Each is a "Join" card: `from` on the
front, `cue` says how to join, `to` on the back. The id is the lesson plus `from`. The
Unit 6 -지만 pairs beyond the book's two examples were composed by Claude from words in
Units 2-6 because Jalyn asked for them without sending the page; replace them with the
book's own pairs if she sends it.

### Sentence breakdowns (`parts`, `lit`)

A grammar example can carry `parts` and `lit`; a dialogue can carry `q_parts`/`q_lit` and
`a_parts`/`a_lit`. They draw the "How it's built" chips (collapsed on Reply, Sentence and
Fill-in cards, open under examples in the Lessons and Grammar tabs).

```yaml
lit: "meal-[acted on] eat."            # word-for-word English
parts:
  - { w: "밥", role: "noun", gloss: "meal" }
  - { w: "을", role: "object", gloss: "acted on" }
  - { w: "먹", role: "stem", gloss: "eat (먹다)" }
  - { w: "어요", role: "ending", gloss: "polite present" }
```

- Roles: noun, topic, subject, object, place, stem, ending, negation, time, adverb,
  linker, question, other. The role picks the chip colour.
- The `w` values joined together must spell the sentence once spaces and punctuation are
  dropped; the app warns in the browser console when they don't. Chips are grouped into
  words by matching them against the sentence, so `parts` never needs spaces.
- Split only where the written syllables split. A verb whose stem and ending have merged
  (가요, 마셔요, 해요) is one `stem` segment glossed with its dictionary form and ending,
  e.g. `go (가다 + 아요)`. Noun + 하다 verbs split as noun + 해요; 좋아해요 and 복잡해요
  stay whole.
- Adding or editing these fields never touches card ids. If a split is uncertain, ask
  Jalyn rather than guessing.

An idea in `insights.yaml` with `paused: true` keeps its Rule cards out of daily review
(they still run from "Test this idea"). No idea is paused at the moment: the particle idea
was paused until Jalyn asked for it to be switched on (9 Dec 2026).

Upcoming units are visible in the Lessons and Grammar tabs but their cards are not
introduced in review. Jalyn can unlock one early with "Start this unit now" in the Lessons
tab, which is saved on that device only. When Jalyn says a unit has started, remove `upcoming: true` or set
`date` to the first class.

Rules:

- Use only what is in the book pages or notes Jalyn provides. Do not add vocabulary or
  grammar the class hasn't covered; if something looks misspelled, wrong or is too blurry
  to read, ask rather than guessing or silently correcting it.
- The repository is public. Write `note` and `meaning` in your own words rather than
  copying the textbook's explanations, and don't commit photos of the book.
- `ko` is Hangul only (no romanisation); put the dictionary form for verbs and
  adjectives if the notes give it. Keep `en` short, since it is a flashcard face. Two
  words in one unit must not share the same `en` (e.g. `1 · native Korean` vs
  `1 · Sino-Korean`), or the English-to-Korean cards are ambiguous.
- Quote YAML values that would be parsed as booleans or numbers, contain a colon, or
  sit inside `{ }` and contain `?` or `,` (`"yes"`, `"100"`, `"갈까요?"`).
- `blank` must be an exact substring of that example's `ko`; its first occurrence is
  hidden. Blank the part the grammar point is about (the particle or ending), only where
  the sentence makes the choice unambiguous.
- Card progress is keyed on the lesson filename plus `ko`, `pattern` or `from`. Never
  rename a lesson file or change those fields without saying that it resets progress for
  those cards. Editing `en`, `note`, `meaning` or `title`, and adding items, is safe.
- If a word already appears in an earlier unit, don't repeat it. Each unit's vocabulary
  came from the book's Glossary (pp. 158–162), filed under the unit number printed there.
- Inside `{ }`, quote any value containing a comma, or YAML splits it into extra keys.
- Two words with the same `ko` in one unit are allowed (이 "this" / 이 "2"); the second
  one's card id also includes its `en`, so don't reorder such a pair or edit that `en`.

Check the build before committing (the theme submodule must be checked out):
`git submodule update --init && hugo -d /tmp/korean-check --noBuildLock`.

Shipping: Jalyn asked (9 Dec 2026) that changes to the Korean page go live without being
asked each time. Once a change is tested and pushed, open a pull request, merge it when
the `deploy` check passes, and confirm the deploy on `main` succeeded. This covers the
Korean page only; ask first for anything else on the site.
