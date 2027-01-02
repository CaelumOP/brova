// Keeps the exact parts of a lesson exact. A lesson made of slide blocks has a fingerprint file,
// data/slides/<course>/chNN.json, with one short hash for every line of text on every slide. The build
// compares the two, so no word of a slide can be changed, added or lost by accident.
// The slide files stay out of this public repository. See "Exact slide words" in docs/designs/study.md.
import { createHash } from "node:crypto";

const TERM = /\{([^{}|]+)(?:\|([^{}]+))?\}/g;
const DRAWN = /^[\s→←↑↓↔⇄⇅⇒⇐•·|✓✔]+|[\s→←↑↓↔⇄⇅⇒⇐•·|✓✔]+$/g; // arrows, bullets and check marks around a line are drawing, not words
const LINE_TAGS = new Set(["p", "li", "ul", "ol", "table", "thead", "tbody", "tr", "td", "th", "div", "pre", "br", "span"]);
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export const fingerprint = (line) => createHash("sha256").update(line).digest("hex").slice(0, 10);

const tidy = (text) => text.replace(/[\s\u00a0\u200b]+/g, " ").replace(DRAWN, "");

// The lines of a plain text: spacing never matters, and "a • b" or a wide gap makes two lines.
export const textLines = (text) => String(text).split(/[\n\v]|\s•\s|[ \u00a0]{4,}/).map(tidy).filter(Boolean);

const decode = (text) =>
  text.replace(/&(?:#(\d+)|([a-z]+));/gi, (m, code, name) => (code ? String.fromCodePoint(Number(code)) : ENTITIES[name.toLowerCase()] ?? m));

// The lines a reader sees in lesson HTML, and the rows of its tables. A number that a numbered list
// adds is marked `auto`: it may stand for the number printed on the slide, but it never has to.
export function htmlLines(html, names = {}) {
  const lines = [], rows = [], lists = [];
  let text = "", pre = false, row = null, cell = 0;
  const flush = () => {
    lines.push(...textLines(decode(text)).map((t) => ({ t })));
    text = "";
  };
  const shown = html.replace(TERM, (m, key, label) => label ?? names[key] ?? key);
  for (const [whole, close, name] of shown.matchAll(/<(\/?)([a-z0-9]+)[^>]*>|[^<]+/gi)) {
    if (!name) { text += pre ? whole : whole.replace(/\n/g, " "); continue; }
    const tag = name.toLowerCase();
    if (!LINE_TAGS.has(tag)) continue;
    flush();
    if (tag === "pre") pre = !close;
    else if (tag === "ol" || tag === "ul") { if (close) lists.pop(); else lists.push(tag === "ol" ? 0 : null); }
    else if (tag === "li" && !close && lists.at(-1) !== null && lists.length) lines.push({ t: String(++lists[lists.length - 1]), auto: true });
    else if (tag === "tr") { if (!close) row = []; else if (row) { rows.push(row); row = null; } }
    else if (tag === "td" || tag === "th") { if (!close) cell = lines.length; else row?.push(lines.slice(cell).map((l) => l.t).join(" ")); }
  }
  flush();
  return { lines, rows };
}

const rowText = (cells) => cells.join(" | ");
const count = (list) => list.reduce((map, x) => map.set(x, (map.get(x) ?? 0) + 1), new Map());
// For answers and drills: a capital letter or the full stop at the end may differ, the words may not.
const loose = (text) => tidy(text).toLowerCase().replace(/[.:;,…]+$/, "");
const list = (x) => (x === undefined ? [] : [x].flat());
// The lines that stand on most slides of a deck, such as the name of the course.
export const onMost = (lines, slides) => new Set([...count(lines)].filter(([, n]) => n >= 4 && n >= slides * 0.6).map(([line]) => line));

// Turns the slides read from a deck into the fingerprint file. `lesson` gives the words inside
// pictures: no program can read those from the deck, so they are typed by hand and locked here.
export function fingerprintDeck(slides, lesson) {
  const repeated = onMost(slides.flatMap((s) => [...new Set(s.text)]), slides.length);
  const pictures = new Map();
  for (const b of (lesson?.sections ?? []).flatMap((s) => s.blocks ?? [])) if (b.picture) pictures.set(b.slide, htmlLines(b.picture).lines.filter((l) => !l.auto).map((l) => l.t));
  return Object.fromEntries(slides.map((s) => {
    const parts = {
      text: s.text.filter((line) => !repeated.has(line)).map(fingerprint),
      rows: s.rows.map((cells) => fingerprint(rowText(cells))),
      picture: (pictures.get(s.n) ?? []).map(fingerprint),
      notes: s.notes.map(fingerprint),
    };
    return [s.n, Object.fromEntries(Object.entries(parts).filter(([, v]) => v.length))];
  }));
}

// Compares a lesson with the fingerprints of its slides. Returns [{ rule, message }].
export function slideProblems(data, prints) {
  const problems = [];
  const say = (rule, message) => problems.push({ rule, message });
  const names = Object.fromEntries(Object.entries(data.glossary).map(([key, g]) => [key, g.name]));
  const shown = new Map(); // slide number -> what the sections show of it: hashes by part, table rows, and plain lines
  const left = new Set((data.leftOut ?? []).map((x) => x.slide));

  const readBlock = (where, b) => {
    const print = prints[b.slide];
    if (!print) { say("slide-number", `${where}: there is no slide ${b.slide}`); return null; }
    const parts = { text: htmlLines(b.html ?? "", names), picture: htmlLines(b.picture ?? "", names), notes: htmlLines(b.notes ?? "", names) };
    if (b.title) parts.text.lines.unshift(...textLines(b.title).map((t) => ({ t })));
    for (const [part, { lines }] of Object.entries(parts)) {
      const known = new Set(print[part]);
      for (const line of lines) {
        if (line.auto || known.has(fingerprint(line.t))) continue;
        say("slide-words", `${where}: slide ${b.slide}${part === "text" ? "" : ` (${part})`} does not say "${line.t}"`);
      }
    }
    return parts;
  };

  data.sections.forEach((s, i) => {
    const where = `section ${i + 1} (${s.id})`;
    if (!s.blocks) { say("slide-blocks", `${where}: this lesson quotes its slides, so write the section as "blocks", not "html"`); return; }
    for (const [j, b] of s.blocks.filter((x) => x.slide).entries()) {
      // With "slidesOnly" the heading of the section is the title of its first slide, so it isn't written twice.
      const parts = readBlock(where, data.slidesOnly && !j && !b.title ? { ...b, title: s.title } : b);
      if (!parts) continue;
      if (left.has(b.slide)) say("slide-left-out", `${where}: slide ${b.slide} is in the lesson and also in "leftOut"`);
      const all = shown.get(b.slide) ?? { text: [], picture: [], notes: [], rows: new Set(), plain: [] };
      for (const [part, { lines, rows }] of Object.entries(parts)) {
        all[part].push(...lines.map((l) => fingerprint(l.t)));
        rows.forEach((cells) => all.rows.add(fingerprint(rowText(cells))));
        all.plain.push(...lines.filter((l) => !l.auto).map((l) => l.t), ...rows.map(rowText));
      }
      shown.set(b.slide, all);
    }
  });

  for (const [n, print] of Object.entries(prints)) {
    if (left.has(Number(n))) continue;
    const all = shown.get(Number(n));
    if (!all) { say("slide-missing", `slide ${n} is not in the lesson; add it, or give the reason in "leftOut"`); continue; }
    for (const part of ["text", "picture", "notes"]) {
      const have = count(all[part]);
      (print[part] ?? []).forEach((hash, i) => {
        if (have.get(hash)) have.set(hash, have.get(hash) - 1);
        else say("slide-missing", `slide ${n}: line ${i + 1}${part === "text" ? "" : ` of the ${part}`} is missing from the lesson`);
      });
    }
    (print.rows ?? []).forEach((hash, i) => { if (!all.rows.has(hash)) say("slide-table", `slide ${n}: row ${i + 1} of its tables has a changed, missing or moved cell`); });
  }
  for (const n of left) if (!prints[n]) say("slide-number", `leftOut: there is no slide ${n}`);

  // Everything else that names a slide must quote it: questions, recall answers, glossary, summary, drills.
  const says = (slides, text, near) => slides.some((n) => (shown.get(n)?.plain ?? []).some((line) => (near ? loose(line).includes(loose(text)) : line.includes(tidy(text)))));
  const need = (where, slides, texts, near) => {
    for (const n of slides) if (!prints[n]) say("slide-number", `${where}: there is no slide ${n}`);
    for (const text of texts) if (!says(slides, text, near)) say("slide-quote", `${where}: slide ${slides.join(", ")} does not say "${text}"`);
  };
  const question = (where, q) => {
    if (!q.slide || !q.quote) { say("slide-source", `${where}: give the slide number and the words that prove the answer ("slide" and "quote")`); return; }
    need(where, list(q.slide), list(q.quote));
    if (!q.applied && !says(list(q.slide), q.answer, true)) say("slide-answer", `${where}: the answer "${q.answer}" is not in the words of slide ${list(q.slide).join(", ")} (add "applied": true when the reader has to work it out)`);
  };
  const plainOf = (html) => htmlLines(html, names).lines.filter((l) => !l.auto).map((l) => l.t);
  data.sections.forEach((s, i) => {
    const where = `section ${i + 1} (${s.id})`;
    question(`${where} check`, s.check);
    if (!s.cue.slide) say("slide-source", `${where} cue: give the slide number of the answer`);
    else need(`${where} cue`, list(s.cue.slide), list(s.cue.a));
    (s.extras ?? []).forEach((x, j) => {
      if (!x.slide) return;
      need(`${where} extra ${j + 1}`, list(x.slide), x.kind === "order" ? x.steps.flatMap(plainOf) : x.kind === "sort" ? [...x.bins, ...x.items.flatMap((it) => plainOf(it.t))] : [], true);
    });
  });
  data.quiz.forEach((q, i) => question(`quiz ${i + 1} (${q.id})`, q));
  (data.rules ?? []).forEach((r, i) => (r.blocks ?? []).filter((b) => b.slide).forEach((b) => readBlock(`rule ${i + 1}`, b)));
  for (const [key, g] of Object.entries(data.glossary)) if (g.slide) need(`glossary ${key}`, list(g.slide), list(g.what));
  if (data.slidesOnly) onlySlides();
  return problems;

  // "slidesOnly": every sentence on the page is the lecturer's. What is ours is the questions and the headings.
  function onlySlides() {
    const ours = (where) => say("slides-only", `${where}: this chapter has only the words of its slides, so leave this out`);
    const reason = (where, text) => {
      const m = /^Slide (\d+): (.+)$/s.exec(text);
      if (m) need(where, [Number(m[1])], [m[2]]);
      else say("slides-only", `${where}: write the reason as "Slide 4: the words of that slide"`);
    };
    if (data.bigSlide) need("big", [data.bigSlide], plainOf(data.big)); else say("slide-source", 'big: give the slide number of its words ("bigSlide")');
    const check = (where, q) => {
      if (q.explanation) ours(`${where} explanation`);
      if (q.hints) ours(`${where} hints`);
      (q.wrong ?? []).forEach((w) => reason(`${where} "${w.text}"`, w.why));
    };
    data.sections.forEach((s) => {
      for (const b of s.blocks ?? []) if (b.extra || b.fix) ours(`section ${s.id}`);
      check(`section ${s.id} check`, s.check);
      for (const x of s.extras ?? []) {
        if (x.kind === "sort") x.items.forEach((it) => reason(`section ${s.id} "${it.t}"`, plainOf(it.why).join(" ")));
        if (x.intro || x.result || x.caption) ours(`section ${s.id} "${x.title}"`);
      }
    });
    data.quiz.forEach((q) => check(`quiz ${q.id}`, q));
    for (const [key, g] of Object.entries(data.glossary)) {
      if (!g.slide) say("slide-source", `glossary ${key}: give the slide number of its words`);
      if (g.plain || g.background) ours(`glossary ${key}`);
    }
  }
}
