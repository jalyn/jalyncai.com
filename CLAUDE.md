# jalyncai.com

Hugo site (PaperModX theme as a git submodule), built and deployed to GitHub Pages by
`.github/workflows/deploy.yml` with Hugo 0.131.0 extended on every push to `main`.
`public/` is a stale committed build; CI output is what ships, so don't edit it.

## Korean revision (`/korean`)

An unlisted flashcard page at jalyncai.com/korean for revising Korean class material.

- `content/korean/index.md` — the page (noindex, hidden from lists, RSS and sitemap).
- `content/korean/lessons/*.yaml` — one file per class; this is the only thing that
  changes week to week.
- `layouts/korean/single.html` — reads every lesson file and hands it to the app as JSON.
- `assets/korean/app.js`, `app.css` — the app: spaced repetition (simplified SM-2),
  progress in the browser's localStorage, built-in Hangul deck and syllable drill.

### Adding a lesson from class notes

When Jalyn pastes or photographs class notes, create
`content/korean/lessons/NN-short-name.yaml` (next number in sequence) in this format:

```yaml
title: "Lesson 3: Ordering food"
date: 2026-12-11          # the class date
vocab:
  - ko: 물
    en: water
    note: optional hint    # optional
grammar:
  - pattern: N + 주세요
    meaning: please give me N
    note: optional usage rule   # optional
    examples:
      - ko: 물 주세요.
        en: Water, please.
        blank: 주세요       # optional: makes a fill-in-the-blank card
```

Rules:

- Use only what is in the notes. Do not add extra vocabulary or grammar that the class
  hasn't covered; if something in the notes looks misspelled or wrong, ask rather than
  silently correcting it.
- `ko` is Hangul only (no romanisation); put the dictionary form for verbs and
  adjectives if the notes give it. Keep `en` short, since it is a flashcard face.
- Quote YAML values that would otherwise be parsed as booleans or contain a colon
  (`"yes"`, `"no"`, `"to be: is / am / are"`).
- Card progress is keyed on the lesson filename plus `ko` (or `pattern`). Never rename
  an existing lesson file or change those fields without saying that it resets progress
  for those cards. Editing `en`, `note` or `title` is safe.
- `blank` must be an exact substring of that example's `ko`; its first occurrence is
  hidden. Blank the part the grammar point is about (the particle or ending), and add it
  wherever the sentence makes the choice unambiguous.
- If a word already appears in an earlier lesson, don't repeat it.
- Delete `00-example.yaml` when the first real lesson is added.

Check the build before committing (the theme submodule must be checked out):
`git submodule update --init && hugo -d /tmp/korean-check --noBuildLock`.
