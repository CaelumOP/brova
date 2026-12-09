# Brova study pages

* **Author:** CaelumOP
* **Status:** Added 2026-12-09

Brova's exam pages are for testing yourself on a whole course. The study pages are for
learning one chapter at a time: a short summary split into sections, a quick check and a
recall cue after each section, tap-or-hover explanations of every technical term, a
glossary, an end-of-chapter quiz of about 20 shuffled questions with "why this is wrong"
feedback, and a Review tab that brings back missed questions.

## Where things live

| Path | What |
| --- | --- |
| `index.html?course=SEC3302` (`js/app.js`) | The course page: practice builder, chapter list (from `data/study/index.json`) and exams. `index.html` alone shows a card per course |
| `study/chapter.html`, `study/study.js` | One chapter page: `chapter.html?course=sec3302&ch=4` |
| `study/practice.html`, `study/practice.js` | The practice builder: pick chapters, get one shuffled round of their questions (`practice.html?course=sec3302`) |
| `study/core.js` | Helpers shared by the chapter and practice pages: escaping, grading typed answers, balanced answer positions, question rendering, the theme switch |
| `study/study.css` | The study look (below) |
| `data/study/<course>/chNN.json` | One file per chapter, for example `data/study/sec3302/ch04.json` |
| `data/study-schema.json` | The JSON schema for a chapter file |
| `scripts/lib/validate-study.js` | The build checks for chapter files; also writes `data/study/index.json` into `_site` |
| `fonts/inter/` | Inter, self-hosted (SIL Open Font License) |

A course's chapters appear on its course page once it has at least one chapter file. Its code must
be in `data/config.json`.

## How it differs from the exam pages, and why

These are deliberate exceptions to [brova.md](brova.md) and [brova-ui.md](brova-ui.md),
limited to the `study/` folder:

* **Look.** A soft dark theme by default, plus a light "Paper" theme the reader can pick.
  The exam pages stay dark only. Chapters get one of four muted accent colours.
* **Building the page from HTML strings.** `study.js`, `practice.js` and `core.js` build markup as strings and insert it
  with `innerHTML`, which `js/` and the root HTML files may not do. `scripts/check-source.js`
  only scans those, so it doesn't cover `study/`. What keeps this safe instead:
  * Every value from a chapter file is escaped with `esc()`, except the section HTML, the big
    picture, and term labels.
  * Those HTML fields are checked at build time by `validate-study.js`: only `p b strong i em
    sup sub br table thead tbody tr td th ul ol li code span div` are allowed, with no
    attributes except `class="flow"` on a `div`; no stray `<` or `>`; no bare `&`; every
    tag closed; and every `{term}` must be in the chapter's glossary.
  * The `course` and `ch` URL parameters must match fixed patterns before they're used in a
    fetch path.
  * Chapter files are written by the site author, never by visitors.
* **Saved progress.** Each chapter saves answers in `localStorage` under
  `brova-study:<course>:chNN`, and the theme under `brova-study-mode`. Nothing leaves the
  browser.

## Chapter file format

```json
{
  "course": "SEC3302",
  "chapter": 4,
  "title": "Key distribution and user authentication",
  "short": "Keys & Kerberos",
  "minutes": 15,
  "source": "Which slides or book chapter this is based on",
  "big": "The big picture, HTML, with {term} or {term|label} links",
  "map": [["kerberos", "issues via the AS", "tgt"]],
  "sections": [
    {
      "id": "s0",
      "part": { "label": "Part 1", "title": "Optional part heading", "intro": "Optional" },
      "title": "Section title",
      "html": "<p>Section text with {term|links}.</p>",
      "cue": { "q": "Recall question", "a": "Answer" },
      "check": { "type": "mc", "question": "...", "explanation": "...", "answer": "Right option",
                 "wrong": [{ "text": "Wrong option", "why": "Why it's wrong" }, {}, {}] }
    }
  ],
  "quiz": [
    { "id": "q0", "type": "typed", "question": "...", "explanation": "...", "answer": "shown answer", "accept": ["other accepted spellings"] }
  ],
  "glossary": {
    "kerberos": { "name": "Kerberos", "full": "Full name", "what": "What it is", "plain": "In plain words",
                  "background": "Background", "related": ["tgt"] }
  }
}
```

Multiple-choice questions always have one right answer and exactly three wrong ones; the
page shuffles their positions and balances where the right answer lands. Typed answers
accept small typos in words of five letters or more.

**Never rename a section or question `id` once published.** Saved answers use them.
