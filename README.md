# Brova · بروفة

[![Deploy](https://github.com/CaelumOP/brova/actions/workflows/deploy.yml/badge.svg)](https://github.com/CaelumOP/brova/actions/workflows/deploy.yml)

**https://caelumop.github.io/brova/**

Brova (بروفة, "rehearsal") is a mock-exam site for my courses. Pick an exam and
answer the questions: mostly multiple choice and true/false, and in a quiz copied from
a lecturer also matching, ordering, and think-then-reveal. In **Rehearsal** mode you can
change answers and flag questions, then **Submit and grade** shows your total, your
score per topic, and an explanation for every question. In **Instant check** mode each
answer is checked as soon as you choose it. You can set a timer, shuffle questions or
options, and retry only the ones you missed. Your last full score is saved in your browser.

It is a static site: plain HTML, CSS, and JavaScript on GitHub Pages, with no
server and no accounts. The design is in [`docs/designs/brova.md`](docs/designs/brova.md)
and the look in [`docs/designs/brova-ui.md`](docs/designs/brova-ui.md).

> **Everything here is public:** the site, the answer keys inside the exam files,
> and any question reports students file.

## Add an exam

1. Open [`prompts/generate-exam.md`](prompts/generate-exam.md), copy the prompt
   into an AI chat, fill in the course, semester, and what to cover, and attach
   your notes (or an existing question bank with answers).
2. Save the reply as `data/exams/<id>.json`, for example
   `sec3302-practice-2-first-2026-27.json`. Use lowercase letters, digits, and
   single hyphens.
3. Optional: run `npm run validate` (see "Check locally").
4. Push to `main`, from the command line or by uploading the file on github.com.

The GitHub Action checks the exam and, if it passes, publishes it. The site shows
it within about 10 minutes (GitHub Pages lets browsers cache pages that long).

**Do not rename an exam file later.** The file name is the exam's ID, so renaming
it loses everyone's saved scores for that exam and breaks links people shared.

## Study notes

The home page lists every course. A course page has its exams, a page per chapter with a
summary, quick checks, term explanations, a glossary and a quiz, and a practice builder
that mixes the questions of any chapters you pick into one shuffled round.
Maths-heavy chapters (CS3019) also have step-by-step worked examples, algorithm traces where you
predict each step, a Master theorem calculator, hints, and a Rules tab with every formula.
List-heavy chapters (SEC3104) have sort-it and put-in-order drills, case studies, a risk matrix and a
summary sheet instead.
Code-security chapters (SEC3204) add find-the-bug drills: tap the unsafe line in a short snippet, then
compare it with the safer version.
The chapters of Web Development & Security (SEC3205) quote the lecture slides word for word, each with its slide number,
and keep our own explanations in boxes labeled "Not from the slides". The build compares them with the slides.
The chapters of SEC3104 have only the slides' words, with no explanations of ours.
Each chapter is one file, `data/study/<course>/chNN.json` (for example
`data/study/sec3302/ch04.json`). The build checks every chapter file the same way it checks
exams. The format and the reasons the study pages look and work differently from the exam
pages are in [`docs/designs/study.md`](docs/designs/study.md).

Questions from past exams are exam files with `"group": "past"`, one per chapter (`data/exams/<course>-past-chNN.json`). They
show under the chapters on the course page and open on the exam page ([format](docs/designs/brova.md#exam-json)).

## Add a course or semester

1. Edit [`data/config.json`](data/config.json): add the course (`code`, `semester`,
   English and Arabic `name`) or the semester (`id`, `name`, `startsAt`). List
   semesters oldest first: when a semester's `startsAt` passes, its courses take over the
   home page and the semester before it moves to the Archive.
2. Add the same course code or semester ID to the tables in
   [`prompts/generate-exam.md`](prompts/generate-exam.md). A test fails until you do.

A course with no chapters or exams shows as "No chapters yet". A course's optional
`finalChapters` lists the chapters its final covers, and `"studyLayout": "steps"` shows its
chapters [one section at a time](docs/designs/study.md#one-section-at-a-time). To preview a
later date, add `?asOf=YYYY-MM-DD` to the home page address.

## Check locally

Needs Node 24.

```bash
npm ci
```

```bash
npm run validate
```

```bash
npm run preview
```

Then open http://localhost:8080. `npm test` runs the unit tests, and `npm run check`
runs the source checks. `npm run check:mobile` checks every page at phone widths (run
`npx playwright install chromium` once first); see "Text on small screens" in
[`docs/designs/study.md`](docs/designs/study.md).

## When a run fails

Open the failed run under the repository's **Actions** tab and expand
**Validate and build**. Each problem is one line, for example:

```text
data/exams/sec3302-quiz.json: question 3: correct answer "E" but only 4 options [correct-out-of-range]
```

That is the file, the question number, what is wrong, and a rule name. Nothing is
published while any exam fails, and the live site keeps its previous version.
Every later push fails too until you either fix the file and push again, or undo
the bad commit:

```bash
git revert HEAD
```

```bash
git push
```

GitHub emails you about failed runs if Actions notifications are on (they are by
default).

## When a student reports a question

A student's report opens as a GitHub issue with the exam, the question, their
answer, and their reason. To fix it, edit the exam file, push, and close the
issue. The build recomputes the exam's version, so students' old scores for it
are marked "(older version)".

## Visitor numbers

Visits are counted at https://caelumop.goatcounter.com by [`js/visits.js`](js/visits.js), without
cookies. Only the published site counts, not a local preview. If you copy Brova for your own site,
put your own site and GoatCounter addresses in that file, or remove it. To leave your own visits
out, open https://caelumop.github.io/brova/#toggle-goatcounter once in each browser you use.

## Hosting limits

GitHub Pages allows about 100 GB of traffic per month and a 1 GB site. The site
is a few hundred KB plus the exam files, so this is far beyond what a class
needs.
