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
| `./?course=SEC3302` (`index.html`, `js/app.js`) | The course page: practice builder, chapter list (from `data/study/index.json`) and exams. `./` alone shows a card per course |
| `study/chapter.html`, `study/study.js` | One chapter page: `study/chapter?course=sec3302&ch=4` |
| `study/practice.html`, `study/practice.js` | The practice builder: pick chapters, get one shuffled round of their questions (`study/practice?course=sec3302`) |
| `study/past.html`, `study/past.js` | The past exam questions of one chapter: `study/past?course=cs3019&ch=7` ([Past exam questions](#past-exam-questions)). Their files are `data/past/<course>/chNN.json`, checked by `scripts/lib/validate-past.js` with `data/past-schema.json` |
| `study/core.js` | Helpers shared by the chapter and practice pages: escaping, grading typed answers, balanced answer positions, question rendering, the theme switch |
| `study/study.css` | The study look (below) |
| `data/study/<course>/chNN.json` | One file per chapter, for example `data/study/sec3302/ch04.json` |
| `data/study-schema.json` | The JSON schema for a chapter file |
| `scripts/lib/validate-study.js` | The build checks for chapter files; also writes `data/study/index.json` into `_site` |
| `data/slides/<course>/chNN.json` | The fingerprints of a lecture's slides, for chapters that quote them word for word ([Exact slide words](#exact-slide-words)). Not copied to `_site` |
| `scripts/slides.js`, `scripts/lib/pptx.js`, `scripts/lib/slides.js` | Make those fingerprints from a `.pptx`, and compare a chapter with them |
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
    sup sub br table thead tbody tr td th ul ol li code span div pre` are allowed, with no
    attributes except `class="flow"`, `class="eq"`, `class="note"` or `class="draw"` on a `div`; no stray `<` or `>`; no bare `&`; every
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

`minutes` is optional. A chapter without it shows no reading time (SEC3205 has none).

Multiple-choice questions always have one right answer and exactly three wrong ones; the
page shuffles their positions and balances where the right answer lands. Typed answers
accept small typos in words of five letters or more.

A question about code has a `code` list, one plain-text line per string (up to 12). It shows as a code
block between the question and its answers, in checks, quizzes and practice rounds:
`"question": "What is the main risk in this code?", "code": ["free(item);", "print(item->name);"]`.

**Never rename a section or question `id` once published.** Saved answers use them.

## Exact slide words

An exam can ask for the lecturer's own words, so a chapter can quote its slides word for word. SEC3205 (Web
Development & Security) does. Such a chapter writes each section as `blocks` instead of `html`:

```json
"blocks": [
  { "slide": 40, "title": "The slide's title", "html": "<p>The slide's text</p>",
    "picture": "<p>Words inside a picture on the slide</p>", "notes": "<p>The lecturer's note under the slide</p>",
    "fix": "<p>What is wrong on the slide, and the right version</p>" },
  { "extra": "<p>A simple explanation, in our own words</p>" }
]
```

The page shows a slide block with its slide number, a `fix` in a box labeled "Correction", and an `extra` in a box
labeled "Not from the slides". So a reader always knows whose words they are reading.

* **Everything on a slide is in the lesson.** A slide with nothing to learn (title, references) goes in
  `"leftOut": [{ "slide": 1, "why": "title slide" }]`, which the page lists at the end.
* **Questions and recall answers** carry `"slide"` and `"quote"`: the number of the slide and the words on it that
  prove the answer. The answer itself must be in the slide's words too (a capital letter or the full stop at the end may
  differ). When the reader has to work the answer out, such as what a piece of code prints, add `"applied": true`.
  A table row is quoted as `cell | cell | cell`.
* **Glossary, Summary tab and drills.** A glossary entry with `"slide"` has the slide's words in `what`. A rule
  can have `blocks` instead of `h`. A sort or order drill with `"slide"` uses the slide's words.

`npm run slides -- lecture.pptx sec3205 6` reads the deck on your computer and writes `data/slides/sec3205/ch06.json`: one short
hash for every line, table row and note. Add `21-25` at the end when a chapter is only part of the file. The build
compares the chapter with those hashes, so it fails when a word was changed, added, lost or moved to another slide.
Spacing, and the bullets, arrows and check marks around a line, don't count. A line that is on most slides of the deck
is a footer, and so is a line at the foot of the slide that ends with the page number: neither is needed. No program can
read the words inside a picture, so `picture` is typed by hand, and the script locks what the chapter says at that
moment: run it after you have written the chapter.

**Keep the slides' own order.** Readers follow the lesson with the lecture open next to it, so the slides of a chapter
stand in the order of the deck.

**Never commit the slides.** This repository is public. The hashes are enough for the check.

## Text on small screens

Phones are where most reading happens, so text must wrap like text. These rules came from a bug
where concept-map rows ("Summation → describes the work of → Full nested loop") dropped their last
term onto a line of its own on a phone.

- **Don't lay out a sentence as flex items.** Each flex item wraps as one block, so a phrase split
  into items breaks wherever an item no longer fits, not between words. Concept-map rows are a
  plain `<p>` with inline pieces, balanced with `text-wrap: balance`. Flex is fine for rows of
  buttons or chips that are meant to wrap as units.
- **Terms are inline spans, not buttons.** A `<button>` is one unbreakable box even with
  `display: inline`, so a long term jumped whole to the next line. `.term` is a
  `<span role="button" tabindex="0">`; Enter and Space open it.
- **Glue the pieces that belong together** with no-break spaces: an arrow to its words, and the
  last arrow to the last term, so a line never starts with a term on its own.
- **Flows stack on a phone.** Under 600px a `.flow` becomes a top-to-bottom list and its trailing
  arrows (→ ↔ ⇒, moved into `data-arr` by `core.js`) turn to point down. Put the arrow at the end of
  an `<em>`, as in `<em>gives a {tgt} →</em>`.
- **Wide tables scroll inside their own box.** `core.js` wraps every chapter table (not the matrices
  in `.eq`) in `.tscroll`, because the body clips anything past the screen edge.
- **Long words break** (`overflow-wrap: break-word`, `anywhere` in inline code), headings use
  `text-wrap: balance`, and reading text uses `text-wrap: pretty` so a paragraph doesn't end on one
  word. Browsers without `text-wrap` ignore it and wrap as before.

`npm run check:mobile` (after `npm run build`) opens every page at 320, 360 and 414px and fails if a
page scrolls sideways, anything is cut off at the screen edge, or a concept-map row leaves its last
term alone on a line. It runs on every pull request and again before publishing.

## Maths and procedure chapters (CS3019 Design and Analysis of Algorithms)

CS3019 is about calculations and procedures (summations, recurrences, the Master theorem,
greedy traces), so its chapters add four optional pieces on top of the template. Each one comes
from research on what works for this kind of material:

| Piece | What the reader does | Why |
| --- | --- | --- |
| **Worked example** (`extras`, `kind: "example"`) | Reads a problem, tries it on paper, then opens the solution one step at a time. Each step can start with a "your turn first" prompt and ends with a short "why" line | The worked-example effect: studying solved examples beats solving cold for new procedures, more so when steps are shown one at a time with a self-explanation prompt ([MIT TLL](https://tll.mit.edu/teaching-resources/how-people-learn/worked-examples/), [Wikipedia summary](https://en.wikipedia.org/wiki/Worked-example_effect)) |
| **Trace** (`kind: "trace"`) | Steps through an algorithm row by row like VisuAlgo, and on some rows predicts the next decision (accept or reject, which case, which slot) before it appears; the score of predictions is shown at the end | Algorithm-visualisation studies find that watching does little; predicting and responding is what helps ([Hundhausen et al., meta-study](https://www.academia.edu/15636659/A_Meta_Study_of_Algorithm_Visualization_Effectiveness)) |
| **Tool** (`kind: "tool"`, `master` or `growth`) | Changes a, b and d and watches the Master theorem pick a case, with the level-by-level cost bars; or picks n and sees how each growth rate reacts when n doubles | Brilliant-style learning by doing: the reader manipulates the idea instead of reading about it |
| **Rules tab** (`rules`) | One page of every formula and procedure in the chapter, printable | A Cornell-style summary for maths, where the formulas are what gets memorised |

Questions may also have up to three `hints`, shown one at a time (Khan Academy style), and typed
answers understand maths: `n²`, `n^2`, `Θ(n^2)` and `T(n) = n^2` are the same answer, `1,024` equals
`1024`, and typos are forgiven only in word answers, never in maths, where one character changes the
answer. Matrices are written as a small `<table>` inside `<div class="eq">`; set braces must be
written `&#123;` and `&#125;` because `{key}` is a term link.

```json
"extras": [
  { "kind": "example", "title": "...", "problem": "<p>HTML</p>",
    "steps": [{ "ask": "optional prompt", "do": "<p>HTML</p>", "why": "optional" }], "answer": "<p>optional</p>" },
  { "kind": "trace", "title": "...", "intro": "<p>optional</p>", "cols": ["HTML headings"],
    "rows": [{ "cells": ["HTML"], "note": "optional HTML", "ask": { "q": "...", "options": ["2 to 4"], "answer": 0 } }],
    "result": "<p>optional</p>" },
  { "kind": "tool", "tool": "master" }
],
"rules": [{ "t": "Title", "h": "<p>HTML</p>" }]
```

Example and trace progress is saved with the chapter's answers (`ex` and `tr` in the same
`localStorage` entry). Content rule for these chapters: only what the lecture slides teach, worked
on the slides' own examples and practice questions.

## List-and-process chapters (SEC3104 Security Risk Management)

SEC3104 has no maths. It is definitions, frameworks (ISO, NIST CSF), lists of controls, lifecycles
(response phases, the policy lifecycle) and real breach cases. What students must do in the exam is
tell similar things apart (IDS or IPS? standard or procedure? Tier 2 or Tier 3?) and remember steps in
order. So its chapters keep the template and swap the maths pieces for these:

| Piece | What the reader does | Why |
| --- | --- | --- |
| **Sort it** (`extras`, `kind: "sort"`) | Puts each item (a tool, a statement, an example) into one of 2 to 6 groups and sees why straight away; items come in a shuffled order | Interleaved classification: mixing look-alike categories and choosing between them is what teaches the difference ([Kang, interleaved training and category learning](https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-interleaved-training-and-category-learning-kang.pdf)); comparing cases side by side beats studying them one at a time ([Alfieri et al., contrasting cases meta-analysis](https://www.lrdc.pitt.edu/Schunn/papers/ContrastingCasesMeta-AlfieriEtAl2013.pdf)) |
| **Put it in order** (`kind: "order"`) | Taps the steps of a process in order from a shuffled pool; a wrong tap places nothing and says it comes later | Parsons-style ordering: rebuilding a sequence from parts teaches procedures with less load than recalling them cold ([Parsons problems](https://en.wikipedia.org/wiki/Parsons_problems)) |
| **Case study** (`kind: "example"` with `label: "Case study"`) | Reads a breach from the slides (Equifax, Colonial Pipeline, NotPetya, Target…) and opens what failed and the lesson one step at a time, guessing first | Scenario-based learning is the standard approach in cyber security courses ([Strathclyde, scenario-based curriculum for cyber education](https://strathprints.strath.ac.uk/id/eprint/80894)) |
| **Risk matrix** (`kind: "tool"`, `tool: "matrix"`) | Taps a square of the slides' 3 × 3 likelihood × impact matrix and reads the level | The one calculation in the course, learnt by doing |
| **Summary sheet** (`rules` with top-level `sheet`) | The Rules tab becomes a one-page summary of lists, comparisons and steps, titled by `sheet` | Cornell-style summary, as for CS3019 |

```json
"extras": [
  { "kind": "sort", "title": "...", "intro": "<p>optional</p>", "bins": ["2 to 6 group names"],
    "items": [{ "t": "HTML", "bin": 0, "why": "HTML" }] },
  { "kind": "order", "title": "...", "intro": "<p>optional</p>", "steps": ["3 to 10 HTML steps, in the right order"], "result": "<p>optional</p>" },
  { "kind": "example", "label": "Case study", "title": "...", "problem": "<p>HTML</p>", "steps": [{ "ask": "...", "do": "<p>HTML</p>" }] },
  { "kind": "tool", "tool": "matrix" }
],
"sheet": "Chapter 3 summary sheet"
```

Sort and order progress is saved with the chapter's answers (`so` and `od`). The build checks that every
`bin` is in range, that no two groups or steps share a name, and the HTML of every item, reason and step.
Content rule: only what the lecture slides and their speaker notes say. Every quiz question is multiple
choice, and every wrong option says why it is wrong.

## Code-security chapters (SEC3204 Software Security)

SEC3204 sits between the other two courses. Like SEC3104 it has lists to tell apart (STRIDE letters,
SAST or DAST, black, gray or white box) and processes to order (the secure SDLC, the seven assessment
phases). Unlike it, half the material is short pieces of code: an unsafe line and its safer version.
The exam asks students to spot the unsafe pattern and say why the fix works, so the chapters keep the
sort, order and case study pieces and add one more:

| Piece | What the reader does | Why |
| --- | --- | --- |
| **Find the bug** (`extras`, `kind: "bug"`) | Sees a 2 to 30 line snippet and taps the line they think is unsafe. A wrong tap greys the line and shows a hint; the right one shows why it is unsafe, the safer version and why that works. “Show me” reveals it, and the drill can be reset | Find it, then fix it, as in the OWASP Juice Shop coding challenges ([Juice Shop, coding challenges](https://help.owasp-juice.shop/appendix/code-snippets.html)). Code review and analysis of vulnerable code is one of the most common ways security is taught inside programming courses ([systematic mapping study, 2024](https://arxiv.org/html/2407.07511v1)) |
| **Trace with predictions** (`kind: "trace"` with `ask`) | Predicts a value (a pointer, a date overlap) before the row is shown | Reading and tracing code before writing it builds the mental model ([Raspberry Pi Foundation, code tracing pedagogy summary](https://static.raspberrypi.org/files/curriculum/quickreads/14-Pedagogy_Summary_Code_Tracing_V4_2023.pdf)) |
| **Diagram** (`kind: "figure"`) | Reads a slide diagram (sequence, state or architecture) next to the text that explains it. It is drawn from a short list of shapes, so it follows the theme, stays sharp and has real text; on a phone it scrolls sideways in its own box | The slides teach these topics with diagrams, and words alone would leave out how the parts connect |
| **Sort it, put it in order, case study, summary sheet** | As for SEC3104 | As for SEC3104 |

```json
{ "kind": "bug", "title": "...", "intro": "<p>optional</p>", "lang": "Java",
  "lines": ["plain code, one string per line"], "bug": 1, "hint": "optional plain text",
  "why": "<p>HTML</p>", "fix": ["the safer version, one string per line"], "fixWhy": "<p>HTML</p>" }
{ "kind": "figure", "title": "...", "alt": "what the diagram shows, in one or two sentences",
  "w": 640, "h": 300, "caption": "<p>optional</p>",
  "items": [{ "s": "box", "x": 20, "y": 20, "w": 120, "h": 32, "t": "Controller", "look": "soft" },
            { "s": "line", "p": [[140, 36], [260, 36]], "arrow": "end", "dash": true },
            { "s": "text", "x": 200, "y": 26, "t": "view (PID)", "a": "middle" }] }
```

A figure's shapes are `box`, `round`, `oval` and `diamond` (with optional text `t` and `look`
`plain`, `soft` or `frame`), `line` (2 to 8 points, `arrow` `end` or `both`, `dash`, `faint` for a guide line, or `look` `on` for a chosen one and `bad` for a wrong one), `text` (`a` is
`start`, `middle` or `end`; `\n` starts a new line), and the UML signs `actor`, `start` and `end`.
Units are pixels at full size. The build checks that no shape leaves the drawing (rule
`study-figure`).

A drawing comes after the text of its section. To put it inside the text, write an empty
`<div class="draw"></div>` where it belongs: the first one takes the section's first figure, the
second one the second. The build rejects one with text in it, and more of them than drawings (also
`study-figure`). Extras are saved by their place in `extras`, so add new ones at the end.

`fix` is optional: when the source explains the fix only in words, leave it out and the page shows
`fixWhy` under "How to fix it".

Code lines are plain text (the page escapes them), so braces and angle brackets need no escaping
there. The build checks that `bug` points at a line that exists and is not blank, and the HTML of
`intro`, `why` and `fixWhy`. Progress is saved with the chapter's answers (`bg`). In HTML fields a
literal brace is written `&#123;` or `&#125;`, because `&#123;key&#125;` would otherwise be read as a
glossary term. Every field that is not HTML (questions, answers, cues, titles, hints, group names,
glossary text) is shown exactly as written, so type `"`, `&` and `<` themselves: the build rejects
`&quot;`, `<sup>` and the like there (rule `study-entity`), unless the text is about encoding or tags. Content rule as for SEC3104: only the course material, every quiz question multiple
choice, and every wrong option says why it is wrong.

## One section at a time

A course with `"studyLayout": "steps"` in `data/config.json` (CS3019) shows one section of a chapter
and nothing else, because a whole chapter on one page put too many things in front of someone who is
studying: the first phone screen alone had about 28 things to tap. Nothing is left out, it waits
until it is asked for.

- **The top bar** has the way home, the place in the chapter ("Chapter 7 · 3 of 10") and one menu.
  It scrolls away while you read. The menu holds the other chapters, the sections, the quiz, the
  summary, search, the theme and "Clear my answers".
- **Under the text are two buttons.** *Practice* opens the section's practice one piece at a time
  (each drill, the quick check, the recall question), with no box or label around a piece. *Next*
  goes on. Drawings are part of the text.
- **The quiz** asks one question at a time. The button for the next one appears with the answer. The
  answer says why, and does not repeat the options.
- **One Summary page** takes the place of Rules, Glossary and Big picture: the big picture, the rules,
  then every term, folded. The concept map (`map`) is not shown here.
- **There is no Review page.** Once something is missed, the menu and the quiz result offer *Redo the
  ones I missed*: only those questions, one at a time, until each one is right. A question got right
  there counts as right in the quiz.
- **A term's card** has its name, what it is, and the plain words. Nothing else.
- **Maths typed in a plain field** (`n^(log_b a)`, `2^k`, `x_i`) shows as powers and indexes here, and
  `O(n log n)` never breaks across two lines.
- **Every element earns its place.** Before you add one, ask how often a student uses it while
  studying. If the answer is "rarely", it goes in the menu or does not go in.
- **Each step has its own address** (`#ch7-s2`, `#ch7-quiz`), so the phone's Back button goes to the
  step before. A link without one opens the step the reader was on, and an old link to a drill opens
  its section. `#rules-2` and `#glossary-heap` open the summary at that rule or term, which is where
  search results go. `#rules`, `#glossary` and `#big` open it too.
- **The file, the ids and the saved answers are the same** as in the long page, so a course can
  change its layout at any time. `study.js` reads the setting from `data/study/index.json`; without
  that file it falls back to the long page.
- **Keep a section to about two phone screens.** A longer one is better as two sections. New
  sections get new ids and may stand anywhere in the list; an id that is published never changes.

`npm run check:mobile` opens every step at every width, with each piece of its practice.

## Past exam questions

A course page shows *Past exam questions* right under its chapters, one row per chapter that has a file
`data/past/<course>/chNN.json`. The page shows one question at a time, in the look above, and is separate from
the lesson: its answers are saved under `brova-past:<course>:chNN` and do not count in the chapter's progress,
practice rounds or spaced repetition.

- **The choices keep the order and the letters of the paper**, because "All of the above" and the marked letter
  depend on them. `first` is the letter of the first choice when it is not `A`.
- **`from` says where the question was**: `{ "Paper A": "question 28" }`. Every paper is described in `papers`, and
  `about` says how the questions were found and how sure the answers are. Say it when a source is not an exam.
- **A written question has a `solution`** instead of options. The student marks it: "I got it right" or "I missed it".
- **A table that several questions share** is a `setup`, shown above each of them.
- `show` stands with the question, `answerShow` with the answer. Each is a list of `{ "html": … }` (the same tags as a
  lesson, but no `{terms}`) and `{ "figure": { alt, w, h, items } }` (the same shapes). In a table, `<b>` alone in a cell marks it, `<em>`
  marks the cell it comes from, and `<i>` in a heading is a small index number.
- Every other field is plain text, with `x_1` and `n^2` as in the lessons.
- An `id` is the question's address (`#a28`) and the key of its saved answer, so it never changes.

## Addresses and links

Links use clean addresses: `./` for home, `./?course=CODE` for a course, `exam?id=ID`,
`study/chapter?course=…&ch=N`, `study/past?course=…&ch=N` and `study/practice?course=…`. GitHub Pages serves an address
with no extension from the `.html` file of that name, so no page needs to move. Old links
with `index.html` or `.html` still work, and the page tidies the address bar to the clean
form (`tidyUrl` in `js/common.js`, and the same few lines at the top of `study/core.js`).
Links are relative, never starting with `/`, so the site works under `/brova/`.

Every page shows the same breadcrumb: All courses / course / this page. Chapter pages also
link the previous and next chapter at the bottom.

`npm run check:mobile` serves `_site/` the way Pages does and, besides the phone layout,
fails if a link on any page is broken or names a `.html` file, or if an old `.html` address
is not tidied.

