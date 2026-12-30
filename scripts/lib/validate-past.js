// Checks the past exam questions in data/past/<course>/chNN.json under `root`, and lists them.
// Returns problems instead of printing or exiting. The page (study/past.js) inserts the HTML of a
// block as markup, so it gets the same check as the HTML of a lesson. See docs/designs/study.md.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import Ajv2020Module from "ajv/dist/2020.js";
import { figureProblems, htmlProblems, plainTextProblem } from "./validate-study.js";

const Ajv2020 = Ajv2020Module.default ?? Ajv2020Module;
const readSchema = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}`, import.meta.url), "utf8"));
const PAST_DIR = "data/past";
const FILE_NAME = /^ch([0-9]{2})\.json$/;

// `chapters` is the list that validateStudy returns: past questions belong to a chapter with a lesson.
export async function validatePast({ root, chapters }) {
  const ajv = new Ajv2020({ allErrors: true });
  ajv.addSchema(await readSchema("study-schema.json"), "study-schema.json");
  const check = ajv.compile(await readSchema("past-schema.json"));
  const problems = [];
  const sets = [];
  const entries = await readdir(path.join(root, PAST_DIR), { withFileTypes: true, recursive: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const files = entries.filter((f) => !f.isDirectory() && !f.name.startsWith("."))
    .map((f) => path.relative(root, path.join(f.parentPath, f.name)).split(path.sep).join("/")).sort();
  for (const file of files) {
    const problem = (message, rule) => problems.push({ file, question: null, rule, message });
    const [folder, name] = file.split("/").slice(2);
    if (!FILE_NAME.test(name ?? "")) { problem("past questions must be in data/past/<course>/chNN.json, for example data/past/cs3019/ch07.json", "file-name"); continue; }
    let data;
    try { data = JSON.parse(await readFile(path.join(root, file), "utf8")); } catch (error) { problem(`not valid JSON: ${error.message.replace(/\s+/g, " ")}`, "json-parse"); continue; }
    if (!check(data)) { for (const e of check.errors) problem(`${e.instancePath || "file"} ${e.message}`, "schema"); continue; }

    const before = problems.length;
    if (data.course.toLowerCase() !== folder) problem(`course is "${data.course}" but the folder is ${folder}`, "study-course");
    if (data.chapter !== Number(FILE_NAME.exec(name)[1])) problem(`chapter is ${data.chapter} but the file is ${name}`, "study-chapter");
    if (!chapters.some((c) => c.course === data.course && c.data.chapter === data.chapter)) problem(`${data.course} has no lesson for chapter ${data.chapter}`, "past-chapter");
    const checkBlocks = (where, blocks) => (blocks ?? []).forEach((b) => {
      for (const html of [b.html, b.figure?.caption].filter(Boolean)) for (const p of htmlProblems(html)) problem(`${where}: ${p}`, "study-html");
      if (b.figure) for (const p of figureProblems(b.figure)) problem(`${where} ${p}`, "study-figure");
    });
    const checkText = (where, ...texts) => { const hit = plainTextProblem(...texts); if (hit) problem(`${where}: "${hit}" shows on the page as written (this field is plain text, not HTML: type the character itself)`, "study-entity"); };
    const questions = data.topics.flatMap((t) => t.questions);
    const ids = new Set();
    checkText("page details", data.about, Object.entries(data.papers).flat(), data.topics.map((t) => t.title));
    for (const q of questions) {
      const where = `question ${q.id}`;
      if (ids.has(q.id)) problem(`${where}: duplicate id`, "duplicate-id");
      ids.add(q.id);
      checkText(where, q.question, q.note, q.options, q.explanation, q.after);
      checkBlocks(where, [q.show, q.answerShow, q.solution].flatMap((b) => b ?? []));
      for (const paper of Object.keys(q.from)) if (!data.papers[paper]) problem(`${where}: "${paper}" is not in papers`, "past-paper");
      if (q.setup && !data.setups?.[q.setup]) problem(`${where}: setup "${q.setup}" does not exist`, "past-setup");
      if (!q.options) continue;
      if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== q.options.length) problem(`${where}: two options have the same text`, "duplicate-options");
      const place = q.answer.charCodeAt(0) - (q.first ?? "A").charCodeAt(0);
      if (place < 0 || place >= q.options.length) problem(`${where}: answer "${q.answer}" is not one of its options`, "correct-out-of-range");
    }
    for (const paper of Object.keys(data.papers)) if (!questions.some((q) => q.from[paper])) problem(`no question is from "${paper}"`, "past-paper");
    for (const [key, s] of Object.entries(data.setups ?? {})) {
      checkText(`setup ${key}`, s.text);
      checkBlocks(`setup ${key}`, s.show);
      if (!questions.some((q) => q.setup === key)) problem(`no question uses the setup "${key}"`, "past-setup");
    }
    if (problems.length === before) sets.push({ course: data.course, data });
  }
  return { problems, sets };
}

// Adds each course's list of past questions to the study index: the course page, the page itself and
// the offline copy read it.
export function addPastToIndex(index, sets) {
  for (const course of index.courses) {
    const past = sets.filter((s) => s.course === course.code)
      .map(({ data }) => ({ chapter: data.chapter, questions: data.topics.reduce((n, t) => n + t.questions.length, 0) }))
      .sort((a, b) => a.chapter - b.chapter);
    if (past.length) course.past = past;
  }
}
