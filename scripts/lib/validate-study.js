// Checks every study chapter in data/study/<course>/chNN.json under `root`, and builds
// the study index. Returns problems instead of printing or exiting.
// The study pages insert chapter HTML as markup, so this check is what keeps that safe:
// only the tags in ALLOWED_TAGS, with no attributes (except a class from DIV_CLASSES on a div), and
// every {term} must name a glossary entry. A lesson made of slide blocks is also compared with its
// slides, word for word (slides.js). See docs/designs/study.md.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import Ajv2020Module from "ajv/dist/2020.js";
import { namesOptionPlace } from "../../js/grading.js";
import { slideProblems } from "./slides.js";

const Ajv2020 = Ajv2020Module.default ?? Ajv2020Module;
const SCHEMA = new URL("../../data/study-schema.json", import.meta.url);
const STUDY_DIR = "data/study";
const SLIDES_DIR = "data/slides";
const COURSE_DIR = /^[a-z]{2,5}[0-9]{3,5}$/;
const FILE_NAME = /^ch([0-9]{2})\.json$/;
const ALLOWED_TAGS = new Set(["p", "b", "strong", "i", "em", "sup", "sub", "br", "table", "thead", "tbody", "tr", "td", "th", "ul", "ol", "li", "code", "span", "div", "pre"]);
const DIV_CLASSES = new Set(["flow", "eq", "note", "draw"]);
const TERM = /\{([^{}|]+)(?:\|([^{}]+))?\}/g;

// Returns a list of problems with the markup in `html` (empty when it is fine).
export function htmlProblems(html) {
  const out = [];
  const stack = [];
  const text = html.replace(TERM, (m, k, label) => label ?? k);
  for (const match of text.matchAll(/<(\/?)([a-zA-Z0-9]+)([^>]*)>|<|>/g)) {
    const [whole, close, tag, attrs] = match;
    if (!tag) { out.push(`stray "${whole}" (write &lt; or &gt;)`); continue; }
    const name = tag.toLowerCase();
    if (!ALLOWED_TAGS.has(name)) { out.push(`tag <${name}> is not allowed`); continue; }
    const a = attrs.trim().replace(/\/$/, "").trim();
    if (close) {
      if (a) out.push(`closing tag </${name}> has attributes`);
      if (stack.at(-1) === name) stack.pop();
      else out.push(`</${name}> does not match an open tag`);
      continue;
    }
    const cls = /^class="([a-z]+)"$/.exec(a);
    if (a && !(name === "div" && cls && DIV_CLASSES.has(cls[1]))) out.push(`<${name}> has attributes "${a}" (only <div class="flow|eq|note|draw"> may)`);
    if (name !== "br") stack.push(name);
  }
  if (stack.length) out.push(`unclosed tag <${stack.at(-1)}>`);
  if (/&(?![a-z]+;|#[0-9]+;)/i.test(text)) out.push("bare & (write &amp;)");
  return out;
}

// The pages show every field that is not markup exactly as written, so "&quot;" or "<sup>" there
// would appear on screen as typed. Text about HTML encoding or tags may mean to show one.
const ENTITY = /&(?:[a-z]+|#[0-9]+);/i;
const ABOUT_ENCODING = /encod|escap|entit|htmlspecialchars/i;
const FORMAT_TAG = /<\/?(?:b|i|em|strong|sup|sub|br|code|p)>/i;
const ABOUT_TAGS = /\bhtml\b|\btags?\b|<script|\bxss\b/i;

// Returns the first entity or tag in plain-text fields that belong together, or "" when there is none.
export function plainTextProblem(...texts) {
  const all = texts.flat(2).filter((t) => typeof t === "string").join(" ");
  const hit = (!ABOUT_ENCODING.test(all) && ENTITY.exec(all)) || (!ABOUT_TAGS.test(all) && FORMAT_TAG.exec(all));
  return hit ? hit[0] : "";
}

// Returns a problem for each shape of a figure that leaves the drawing.
export function figureProblems(x) {
  return x.items.flatMap((it, k) => {
    const points = it.p ?? [[it.x, it.y], [it.x + (it.w ?? 0), it.y + (it.h ?? 0)]];
    return points.some(([px, py]) => px < 0 || py < 0 || px > x.w || py > x.h) ? [`item ${k + 1}: outside the ${x.w} by ${x.h} drawing`] : [];
  });
}

// Returns [where, first entity or tag] for each plain-text field of a chapter that holds one.
export function plainTextEntities(data) {
  const out = [];
  const check = (where, ...texts) => {
    const hit = plainTextProblem(...texts);
    if (hit) out.push([where, hit]);
  };
  const checkQuestion = (where, q) => {
    check(where, q.question, q.answer, q.explanation, q.quote, q.accept, q.hints, (q.wrong ?? []).flatMap((w) => [w.text, w.why]));
    check(`${where} code`, q.code);
  };
  const checkBlocks = (where, blocks) => (blocks ?? []).forEach((b) => check(`${where} slide ${b.slide} title`, b.title));
  check("chapter details", data.title, data.short, data.label, data.source, data.sheet, (data.leftOut ?? []).map((x) => x.why));
  data.map.forEach((row, i) => check(`map ${i + 1}`, row[1]));
  data.sections.forEach((s, i) => {
    const where = `section ${i + 1} (${s.id})`;
    check(`${where} heading`, s.title, s.part?.label, s.part?.title, s.part?.intro);
    checkBlocks(where, s.blocks);
    check(`${where} cue`, s.cue.q, s.cue.a);
    checkQuestion(`${where} check`, s.check);
    (s.extras ?? []).forEach((x, j) => {
      const w = `${where} extra ${j + 1}`;
      check(w, x.title, x.label, x.lang, x.hint, x.bins);
      check(`${w} code`, x.lines, x.fix);
      if (x.kind === "example") x.steps.forEach((st, k) => check(`${w} step ${k + 1}`, st.ask, st.why));
      if (x.kind === "trace") x.rows.forEach((r, k) => check(`${w} row ${k + 1}`, r.ask?.q, r.ask?.options));
      if (x.kind === "figure") check(`${w} drawing`, x.alt, x.items.map((it) => it.t));
    });
  });
  data.quiz.forEach((q, i) => checkQuestion(`quiz ${i + 1} (${q.id})`, q));
  (data.rules ?? []).forEach((r, i) => { check(`rule ${i + 1} title`, r.t); checkBlocks(`rule ${i + 1}`, r.blocks); });
  for (const [k, g] of Object.entries(data.glossary)) check(`glossary ${k}`, g.name, g.full, g.what, g.plain, g.background);
  return out;
}

function termKeys(text) {
  return [...text.matchAll(TERM)].map((m) => m[1]);
}

export async function validateStudy({ root, config }) {
  const ajv = new Ajv2020({ allErrors: true });
  const check = ajv.compile(JSON.parse(await readFile(SCHEMA, "utf8")));
  const problems = [];
  const chapters = [];
  const problem = (file, message, rule) => problems.push({ file, question: null, rule, message });
  const courses = new Map((config?.courses ?? []).map((c) => [c.code, c]));

  let dirs = [];
  try {
    dirs = await readdir(path.join(root, STUDY_DIR), { withFileTypes: true });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { problems, chapters, index: { courses: [] } };
  }
  for (const dir of dirs.filter((d) => !d.name.startsWith(".")).sort((a, b) => a.name.localeCompare(b.name))) {
    const dirFile = `${STUDY_DIR}/${dir.name}`;
    if (dir.isFile() && dir.name === "index.json") { problem(dirFile, "index.json is written by the build; do not commit it", "study-stray-file"); continue; }
    if (!dir.isDirectory() || !COURSE_DIR.test(dir.name)) { problem(dirFile, "data/study may only hold course folders named like sec3302", "study-stray-file"); continue; }
    const code = dir.name.toUpperCase();
    if (!courses.has(code)) { problem(dirFile, `course "${code}" is not in config.json`, "unknown-course"); continue; }
    const files = (await readdir(path.join(root, dirFile), { withFileTypes: true })).filter((f) => !f.name.startsWith(".")).sort((a, b) => a.name.localeCompare(b.name));
    for (const f of files) {
      const file = `${dirFile}/${f.name}`;
      const nameMatch = FILE_NAME.exec(f.name);
      if (!f.isFile() || !nameMatch) { problem(file, "chapter files must be named chNN.json, for example ch04.json", "file-name"); continue; }
      let data;
      try {
        data = JSON.parse((await readFile(path.join(root, file), "utf8")).replace(/^﻿/, ""));
      } catch (error) {
        problem(file, `not valid JSON: ${error.message.replace(/\s+/g, " ")}`, "json-parse");
        continue;
      }
      if (!check(data)) {
        for (const e of check.errors.filter((e) => e.keyword !== "if")) problem(file, `${e.instancePath || "file"} ${e.message}`, "schema");
        continue;
      }
      const before = problems.length;
      if (data.course !== code) problem(file, `course is "${data.course}" but the folder is ${dir.name}`, "study-course");
      if (data.chapter !== Number(nameMatch[1])) problem(file, `chapter is ${data.chapter} but the file is ${f.name}`, "study-chapter");
      const g = data.glossary;
      const needTerm = (where, key) => { if (!g[key]) problem(file, `${where}: {${key}} is not in the glossary`, "unknown-term"); };
      const checkHtml = (where, html) => {
        for (const p of htmlProblems(html)) problem(file, `${where}: ${p}`, "study-html");
        for (const k of termKeys(html)) needTerm(where, k);
      };
      const checkBlocks = (where, blocks) => blocks.forEach((b) => {
        const w = b.slide ? `${where} slide ${b.slide}` : `${where} (not from the slides)`;
        for (const part of ["html", "picture", "notes", "fix", "extra"]) if (b[part]) checkHtml(w, b[part]);
      });
      for (const [where, entity] of plainTextEntities(data)) problem(file, `${where}: "${entity}" shows on the page as written (this field is plain text, not HTML: type the character itself)`, "study-entity");
      // Our own words may only be missing where the chapter says that it has none (slidesOnly).
      if (!data.slidesOnly) {
        for (const [where, q] of [...data.sections.map((s) => [`section ${s.id} check`, s.check]), ...data.quiz.map((q) => [`quiz ${q.id}`, q])]) if (!q.explanation) problem(file, `${where}: "explanation" is missing`, "study-missing");
        for (const [k, entry] of Object.entries(g)) for (const field of ["plain", "background"]) if (!entry[field]) problem(file, `glossary ${k}: "${field}" is missing`, "study-missing");
      } else if (!data.sections.every((s) => s.blocks)) problem(file, 'a "slidesOnly" chapter writes every section as "blocks"', "slides-only");
      checkHtml("big", data.big);
      data.map.forEach((row, i) => { needTerm(`map ${i + 1}`, row[0]); needTerm(`map ${i + 1}`, row[2]); });
      const ids = new Set();
      const checkQuestion = (where, q) => {
        if (q.type === "mc") {
          const texts = [q.answer, ...q.wrong.map((w) => w.text)].map((t) => t.trim().toLowerCase());
          if (new Set(texts).size !== 4) problem(file, `${where}: two options have the same text`, "duplicate-options");
          const notes = [q.explanation ?? "", ...(q.hints ?? []), ...q.wrong.map((w) => w.why)];
          const named = notes.find((explanation) => namesOptionPlace({ explanation, code: q.code }));
          if (named) problem(file, `${where}: "${named}" points at an option by its letter or place; say what the option says instead, because the options are always mixed`, "option-place");
        }
      };
      data.sections.forEach((s, i) => {
        const where = `section ${i + 1} (${s.id})`;
        if (ids.has(s.id)) problem(file, `${where}: duplicate id`, "duplicate-id");
        ids.add(s.id);
        if (s.blocks) checkBlocks(where, s.blocks);
        else checkHtml(where, s.html);
        const places = [...(s.html ?? "").matchAll(/<div class="draw">(<\/div>)?/g)];
        if (places.some((m) => !m[1])) problem(file, `${where}: <div class="draw"> must stay empty, the drawing goes into it`, "study-figure");
        if (places.length > (s.extras ?? []).filter((x) => x.kind === "figure").length) problem(file, `${where}: more places for a drawing than drawings`, "study-figure");
        checkQuestion(`${where} check`, s.check);
        (s.extras ?? []).forEach((x, j) => {
          const w = `${where} extra ${j + 1}`;
          if (x.kind === "example") {
            checkHtml(`${w} problem`, x.problem);
            if (x.answer) checkHtml(`${w} answer`, x.answer);
            x.steps.forEach((st, k) => checkHtml(`${w} step ${k + 1}`, st.do));
          } else if (x.kind === "sort") {
            if (x.intro) checkHtml(`${w} intro`, x.intro);
            if (new Set(x.bins.map((b) => b.trim().toLowerCase())).size !== x.bins.length) problem(file, `${w}: two groups have the same name`, "study-sort");
            x.items.forEach((it, k) => {
              checkHtml(`${w} item ${k + 1}`, it.t);
              checkHtml(`${w} item ${k + 1} why`, it.why);
              if (it.bin >= x.bins.length) problem(file, `${w} item ${k + 1}: bin ${it.bin} is out of range`, "study-sort");
            });
          } else if (x.kind === "bug") {
            if (x.intro) checkHtml(`${w} intro`, x.intro);
            checkHtml(`${w} why`, x.why);
            checkHtml(`${w} fixWhy`, x.fixWhy);
            if (x.bug >= x.lines.length) problem(file, `${w}: bug line ${x.bug} is out of range`, "study-bug");
            else if (!x.lines[x.bug].trim()) problem(file, `${w}: bug line ${x.bug} is blank`, "study-bug");
          } else if (x.kind === "figure") {
            if (x.caption) checkHtml(`${w} caption`, x.caption);
            for (const p of figureProblems(x)) problem(file, `${w} ${p}`, "study-figure");
          } else if (x.kind === "order") {
            if (x.intro) checkHtml(`${w} intro`, x.intro);
            if (x.result) checkHtml(`${w} result`, x.result);
            if (new Set(x.steps.map((t) => t.trim().toLowerCase())).size !== x.steps.length) problem(file, `${w}: two steps have the same text`, "study-order");
            x.steps.forEach((t, k) => checkHtml(`${w} step ${k + 1}`, t));
          } else if (x.kind === "trace") {
            if (x.intro) checkHtml(`${w} intro`, x.intro);
            if (x.result) checkHtml(`${w} result`, x.result);
            x.cols.forEach((c) => checkHtml(`${w} column heading`, c));
            x.rows.forEach((r, k) => {
              if (r.cells.length !== x.cols.length) problem(file, `${w} row ${k + 1}: ${r.cells.length} cells but ${x.cols.length} columns`, "study-trace");
              r.cells.forEach((c) => checkHtml(`${w} row ${k + 1}`, c));
              if (r.note) checkHtml(`${w} row ${k + 1} note`, r.note);
              if (r.ask && r.ask.answer >= r.ask.options.length) problem(file, `${w} row ${k + 1}: ask.answer is out of range`, "study-trace");
            });
          }
        });
      });
      data.quiz.forEach((q, i) => {
        const where = `quiz ${i + 1} (${q.id})`;
        if (ids.has(q.id)) problem(file, `${where}: duplicate id`, "duplicate-id");
        ids.add(q.id);
        checkQuestion(where, q);
      });
      (data.rules ?? []).forEach((r, i) => { if (r.blocks) checkBlocks(`rule ${i + 1}`, r.blocks); else checkHtml(`rule ${i + 1}`, r.h); });
      for (const [k, entry] of Object.entries(g)) {
        for (const r of entry.related) if (!g[r]) problem(file, `glossary ${k}: related term "${r}" is not in the glossary`, "unknown-term");
      }
      if (data.sections.some((s) => s.blocks)) {
        const slidesFile = `${SLIDES_DIR}/${dir.name}/${f.name}`;
        const prints = await readFile(path.join(root, slidesFile), "utf8").then(JSON.parse, () => null);
        if (!prints) problem(file, `${slidesFile} is missing or not valid JSON; make it with "npm run slides"`, "slide-file");
        else for (const p of slideProblems(data, prints)) problem(file, p.message, p.rule);
      }
      if (problems.length === before) chapters.push({ course: code, file, data });
    }
  }

  const semesters = config?.semesters ?? [];
  const archivedAtBySemester = new Map();
  for (let i = 0; i < semesters.length; i++) {
    let earliest = Infinity;
    for (let j = i + 1; j < semesters.length; j++) {
      const t = semesters[j].startsAt ? Date.parse(semesters[j].startsAt) : NaN;
      if (!Number.isNaN(t) && t < earliest) earliest = t;
    }
    if (Number.isFinite(earliest)) archivedAtBySemester.set(semesters[i].id, earliest);
  }

  const index = {
    courses: [...courses.values()]
      .map((c) => {
        const archivedAt = c.semester ? archivedAtBySemester.get(c.semester) : undefined;
        return {
          code: c.code,
          name: c.name,
          ...(archivedAt ? { archivedAt } : {}),
          ...(Array.isArray(c.finalChapters) && c.finalChapters.length ? { finalChapters: c.finalChapters } : {}),
          ...(c.studyLayout ? { studyLayout: c.studyLayout } : {}),
          chapters: chapters
            .filter((ch) => ch.course === c.code)
            .map(({ data }) => ({ chapter: data.chapter, ...(data.label ? { label: data.label } : {}), title: data.title, short: data.short, ...(data.minutes ? { minutes: data.minutes } : {}), sections: data.sections.length, questions: data.sections.length + data.quiz.length }))
            .sort((a, b) => a.chapter - b.chapter),
        };
      })
      .filter((c) => c.chapters.length > 0),
  };
  return { problems, chapters, index };
}
