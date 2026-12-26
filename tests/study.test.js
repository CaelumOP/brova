import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addedHidden } from "../js/common.js";
import { addedProblems, htmlProblems, plainTextEntities, validateStudy } from "../scripts/lib/validate-study.js";
import { buildSite } from "../scripts/lib/build-site.js";

const repo = fileURLToPath(new URL("../", import.meta.url));
const config = JSON.parse(await readFile(path.join(repo, "data", "config.json"), "utf8"));

test("htmlProblems accepts the allowed markup", () => {
  assert.deepEqual(htmlProblems('<p>{key|<b>Key</b>} &amp; <em>x</em></p><div class="flow"><span>A</span><em>→</em></div><table><tr><td>1<br>2</td></tr></table>'), []);
});

test("htmlProblems accepts the maths blocks and rejects other classes", () => {
  assert.deepEqual(htmlProblems('<div class="eq">n<sup>2</sup></div><div class="note"><b>Note</b></div><pre>for i = 1 to n</pre>'), []);
  assert.match(htmlProblems('<div class="evil">x</div>')[0], /has attributes/);
  assert.match(htmlProblems('<span class="eq">x</span>')[0], /has attributes/);
  assert.match(htmlProblems('<td colspan="2">x</td>')[0], /has attributes/);
});

test("checks worked examples, traces and rules", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "brova-study-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "data", "study", "cs3019");
  await mkdir(dir, { recursive: true });
  const bad = JSON.parse(await readFile(path.join(repo, "data", "study", "cs3019", "ch05.json"), "utf8"));
  const tr = bad.sections.flatMap((s) => s.extras ?? []).find((x) => x.kind === "trace");
  tr.rows[0].cells.push("one cell too many");
  tr.rows[1].ask = { q: "?", options: ["a", "b"], answer: 5 };
  bad.sections.flatMap((s) => s.extras ?? []).find((x) => x.kind === "example").steps[0].do = "<p>{nosuchterm}</p>";
  bad.rules[0].h = "<script>x</script>";
  await writeFile(path.join(dir, "ch05.json"), JSON.stringify(bad));
  const { problems } = await validateStudy({ root, config });
  const rules = problems.map((p) => p.rule).sort();
  assert.deepEqual(rules, ["study-html", "study-html", "study-trace", "study-trace", "unknown-term"]);
});

test("checks sort and order drills", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "brova-study-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "data", "study", "sec3104");
  await mkdir(dir, { recursive: true });
  const bad = JSON.parse(await readFile(path.join(repo, "data", "study", "sec3104", "ch02.json"), "utf8"));
  const xs = bad.sections.flatMap((s) => s.extras ?? []);
  const so = xs.find((x) => x.kind === "sort"), od = xs.find((x) => x.kind === "order");
  so.items[0].bin = so.bins.length;
  so.bins[1] = so.bins[0];
  so.items[1].why = "<p>{nosuchterm}</p>";
  od.steps[1] = od.steps[0];
  await writeFile(path.join(dir, "ch02.json"), JSON.stringify(bad));
  const { problems } = await validateStudy({ root, config });
  const rules = problems.map((p) => p.rule).sort();
  assert.deepEqual(rules, ["study-order", "study-sort", "study-sort", "unknown-term"]);
});

test("checks find-the-bug drills", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "brova-study-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "data", "study", "sec3204");
  await mkdir(dir, { recursive: true });
  const bad = JSON.parse(await readFile(path.join(repo, "data", "study", "sec3204", "ch07.json"), "utf8"));
  const bugs = bad.sections.flatMap((s) => s.extras ?? []).filter((x) => x.kind === "bug");
  bugs[0].bug = bugs[0].lines.length;
  bugs[1].lines[bugs[1].bug] = "   ";
  bugs[2].why = "<p>{nosuchterm}</p>";
  await writeFile(path.join(dir, "ch07.json"), JSON.stringify(bad));
  const { problems } = await validateStudy({ root, config });
  const rules = problems.map((p) => p.rule).sort();
  assert.deepEqual(rules, ["study-bug", "study-bug", "unknown-term"]);
});

test("checks figures", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "brova-study-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "data", "study", "sec3204");
  await mkdir(dir, { recursive: true });
  const bad = JSON.parse(await readFile(path.join(repo, "data", "study", "sec3204", "ch04.json"), "utf8"));
  const [a, b] = bad.sections.flatMap((s) => s.extras ?? []).filter((x) => x.kind === "figure");
  a.items.find((it) => it.s === "box").w = a.w + 1;
  a.items.find((it) => it.s === "line").p[0] = [-1, 0];
  b.caption = "<p>{nosuchterm}</p>";
  await writeFile(path.join(dir, "ch04.json"), JSON.stringify(bad));
  const { problems } = await validateStudy({ root, config });
  assert.deepEqual(problems.map((p) => p.rule).sort(), ["study-figure", "study-figure", "unknown-term"]);
});

test("a chapter still makes sense once its added slides are hidden", async () => {
  const good = JSON.parse(await readFile(path.join(repo, "data", "study", "sec3204", "ch04.json"), "utf8"));
  const problemsAfter = (change) => { const data = structuredClone(good); change(data); return addedProblems(data); };
  const isAdded = (item) => item.from !== undefined;
  assert.deepEqual(problemsAfter(() => {}), []);
  assert.deepEqual(problemsAfter((d) => { delete d.added; }), ['"from" is used, but the chapter has no "added"']);
  assert.match(problemsAfter((d) => { d.sections = d.sections.filter((s) => !isAdded(s)); })[0], /no section has "from"/);
  assert.match(problemsAfter((d) => { d.sections = d.sections.filter(isAdded); })[0], /no section is left/);
  assert.match(problemsAfter((d) => { d.quiz = [...d.quiz.filter(isAdded), ...d.quiz.filter((q) => !isAdded(q)).slice(0, 4)]; })[0], /fewer than 5 quiz questions/);
  const [key] = Object.entries(good.glossary).find(([, g]) => isAdded(g));
  assert.deepEqual(problemsAfter((d) => { d.sections.find((s) => !isAdded(s)).html += `<p>{${key}}</p>`; }), [`section s0: {${key}} has "from", so its card disappears when the added slides are hidden`]);
});

test("htmlProblems rejects tags, attributes, stray brackets and bare ampersands", () => {
  assert.deepEqual(htmlProblems("<script>x</script>"), ["tag <script> is not allowed", "tag <script> is not allowed"]);
  assert.match(htmlProblems('<p onclick="x">a</p>')[0], /has attributes/);
  assert.match(htmlProblems('<a href="x">a</a>')[0], /tag <a> is not allowed/);
  assert.match(htmlProblems("<p>a < b</p>")[0], /stray/);
  assert.match(htmlProblems("<p>a & b</p>")[0], /bare &/);
  assert.match(htmlProblems("<p><b>a</p>")[0], /does not match/);
});

test("plain-text fields may not hold HTML, unless the text is about it", async () => {
  const good = JSON.parse(await readFile(path.join(repo, "data", "study", "sec3205", "ch05.json"), "utf8"));
  assert.deepEqual(plainTextEntities(good), []);
  const bad = structuredClone(good);
  bad.quiz[0].wrong[1].text = "a &quot;quoted&quot; option";
  bad.rules[0].t = "Client &amp; server";
  bad.rules[1].t = "The cost is n<sup>2</sup>";
  bad.sections[0].cue.q = "Why is &lt; written that way when a page escapes output?";
  bad.sections[1].cue.q = "Which tag makes text bold: <b> or <i>?";
  assert.deepEqual(plainTextEntities(bad), [["quiz 1 (q1)", "&quot;"], ["rule 1 title", "&amp;"], ["rule 2 title", "<sup>"]]);
});

test("every committed study chapter is valid", async () => {
  const { problems, chapters, index } = await validateStudy({ root: repo, config });
  assert.deepEqual(problems, []);
  assert.ok(chapters.length > 0);
  const course = index.courses.find((c) => c.code === "SEC3302");
  assert.ok(course);
  const numbers = course.chapters.map((c) => c.chapter);
  assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b));
});

test("reports bad chapters with a rule name", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "brova-study-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "data", "study", "sec3302");
  await mkdir(dir, { recursive: true });
  const good = JSON.parse(await readFile(path.join(repo, "data", "study", "sec3302", "ch04.json"), "utf8"));
  const bad = structuredClone(good);
  bad.sections[0].html = '<p>{nosuchterm} <img src="x"></p>';
  bad.chapter = 5;
  await writeFile(path.join(dir, "ch04.json"), JSON.stringify(bad));
  await writeFile(path.join(dir, "chapter-4.json"), "{}");
  await mkdir(path.join(root, "data", "study", "zz9999"));
  const { problems } = await validateStudy({ root, config });
  const rules = problems.map((p) => p.rule).sort();
  assert.deepEqual(rules, ["file-name", "study-chapter", "study-html", "unknown-course", "unknown-term"]);
});

test("builds the study pages and their index", async (t) => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), "brova-build-"));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  const result = await buildSite({ root: repo, outDir, stamp: "abc1234" });
  assert.deepEqual(result.problems, []);
  assert.ok(result.chapters > 0);
  const index = JSON.parse(await readFile(path.join(outDir, "data", "study", "index.json"), "utf8"));
  assert.deepEqual(index.courses.map((c) => c.code), ["CS3019", "SEC3104", "SEC3204", "SEC3205", "SEC3302"]);
  assert.deepEqual(index.courses[0].chapters.map((c) => c.chapter), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(index.courses[3].chapters.map((c) => c.chapter), [5, 6, 7, 8, 10, 11, 12, 13]);

  // Slides added from another section: the index has what to take off, and search marks them.
  const ch4 = JSON.parse(await readFile(path.join(repo, "data", "study", "sec3204", "ch04.json"), "utf8"));
  const entry = index.courses[2].chapters.find((c) => c.chapter === 4);
  assert.equal(entry.minutes, ch4.minutes + ch4.added.minutes);
  assert.equal(entry.questions, ch4.sections.length + ch4.quiz.length);
  assert.deepEqual(entry.added.ids, [...ch4.sections, ...ch4.quiz].filter((x) => x.from).map((x) => `ch4-${x.id}`));
  assert.equal(index.courses[2].chapters.find((c) => c.chapter === 1).added, undefined);
  const search = JSON.parse(await readFile(path.join(outDir, "data", "search-index.json"), "utf8"));
  const hit = (s) => search.find((x) => x.c === "SEC3204" && x.t === "section" && x.title === s.title);
  for (const s of ch4.sections) assert.equal(hit(s).added, s.from ? 1 : undefined, s.title);

  const page = await readFile(path.join(outDir, "study", "chapter.html"), "utf8");
  assert.ok(page.includes("study.js?v=abc1234") && !page.includes("__BUILD__"));
  assert.ok(existsSync(path.join(outDir, "fonts", "inter", "inter-latin-var.woff2")));
});

// Runs study/core.js without a browser and returns its helpers.
async function loadCore(extra = {}) {
  const { runInNewContext } = await import("node:vm");
  const ctx = { window: {}, document: { documentElement: { dataset: {} }, addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } }, ...extra };
  runInNewContext(await readFile(path.join(repo, "study", "core.js"), "utf8"), ctx);
  return ctx.window.BrovaStudy;
}

test("spaced repetition steps a question up only once it is due", async () => {
  const store = new Map();
  let now = 1_000_000_000_000;
  const DAY = 86_400_000;
  const { srsRecord } = await loadCore({
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    Date: { now: () => now },
  });
  const answer = (ok) => { const { box, due } = srsRecord("sec3204", 1, "ch1-q1", ok); return [box, (due - now) / DAY]; };
  assert.deepEqual(answer(true), [2, 1]);
  assert.deepEqual(answer(true), [2, 1]); // again the same day: nothing moves
  now += DAY / 2;
  assert.deepEqual(answer(true), [2, 0.5]);
  now += DAY / 2;
  assert.deepEqual(answer(true), [3, 3]); // due now: one step up
  assert.deepEqual(answer(false), [1, 0]); // a miss always starts over
  assert.deepEqual(answer(true), [2, 1]);
});

test("added slides show until the reader hides them, and every page reads the same choice", async () => {
  const store = new Map();
  const localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const core = await loadCore({ localStorage });
  const hidden = (code) => [core.addedHidden(code), addedHidden(code, localStorage)];
  assert.deepEqual(hidden("sec3204"), [false, false]);
  core.setAddedHidden("sec3204", true);
  assert.deepEqual(hidden("SEC3204"), [true, true]);
  assert.deepEqual(hidden("SEC3104"), [false, false]);
  core.setAddedHidden("sec3204", false);
  assert.deepEqual(hidden("SEC3204"), [false, false]);
});

test("clearing a chapter can leave the review cards of hidden slides alone", async () => {
  const store = new Map();
  const { srsRecord, srsForgetChapter, srsDueForCourse } = await loadCore({
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  });
  for (const [ch, id] of [[4, "ch4-q1"], [4, "ch4-q21"], [5, "ch5-q1"]]) srsRecord("sec3204", ch, id, false);
  srsForgetChapter("sec3204", 4, (id) => id === "ch4-q21");
  assert.deepEqual(Array.from(srsDueForCourse("sec3204", [4, 5]), (c) => c.id).sort(), ["ch4-q21", "ch5-q1"]);
});

test("the offline shell holds every script and style the pages load", async () => {
  const sw = await readFile(path.join(repo, "sw.js"), "utf8");
  for (const dir of ["js", "css", "study"]) {
    for (const name of await readdir(path.join(repo, dir))) assert.ok(sw.includes(`"${dir}/${name}`), `${dir}/${name} is not in SHELL in sw.js`);
  }
});

test("typed answers with maths are graded exactly, words forgive small typos", async () => {
  const { grade, toQ } = await loadCore();
  const q = (answer, accept) => toQ({ type: "typed", question: "q", explanation: "x", answer, accept });
  assert.equal(grade(q("n^2"), "n²").ok, true);
  assert.equal(grade(q("n log n"), "Θ(n log n)").ok, true);
  assert.equal(grade(q("n"), "T(n) = n").ok, true);
  assert.equal(grade(q("1024"), "1,024").ok, true);
  assert.equal(grade(q("2n + 1"), "2n - 1").ok, false);
  assert.equal(grade(q("n^2"), "n^3").ok, false);
  assert.equal(grade(q("permutation"), "permutaton").near, "permutation");
  assert.equal(grade(q("ticket-granting ticket"), "ticket granting ticket").ok, true);
});
