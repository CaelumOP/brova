import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { htmlProblems, plainTextEntities, validateStudy } from "../scripts/lib/validate-study.js";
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
  const bad = JSON.parse(await readFile(path.join(repo, "data", "study", "sec3204", "ch05.json"), "utf8"));
  const bugs = bad.sections.flatMap((s) => s.extras ?? []).filter((x) => x.kind === "bug");
  bugs[0].bug = bugs[0].lines.length;
  bugs[1].lines[bugs[1].bug] = "   ";
  bugs[2].why = "<p>{nosuchterm}</p>";
  await writeFile(path.join(dir, "ch05.json"), JSON.stringify(bad));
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

test("a drawing can have its own place in a section's text", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "brova-study-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "data", "study", "sec3204");
  await mkdir(dir, { recursive: true });
  const good = JSON.parse(await readFile(path.join(repo, "data", "study", "sec3204", "ch04.json"), "utf8"));
  const at = good.sections.findIndex((s) => s.html && (s.extras ?? []).filter((x) => x.kind === "figure").length === 1);
  const rules = async (places) => {
    const ch = structuredClone(good);
    ch.sections[at].html += places;
    await writeFile(path.join(dir, "ch04.json"), JSON.stringify(ch));
    return (await validateStudy({ root, config })).problems.map((p) => p.rule);
  };
  assert.deepEqual(await rules('<div class="draw"></div>'), []);
  assert.deepEqual(await rules('<div class="draw">text</div>'), ["study-figure"]);
  assert.deepEqual(await rules('<div class="draw"></div><div class="draw"></div>'), ["study-figure"]);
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

test("a question can carry the code it asks about", async (t) => {
  const { toQ, makeQuiz } = await loadCore();
  const j = { type: "mc", question: "What is wrong here?", code: ["if (a < b) {", "", "}"], explanation: "x", answer: "A", wrong: ["B", "C", "D"].map((text) => ({ text, why: "no" })) };
  const quiz = (q) => makeQuiz({ st: { a: {}, ord: {} }, Q: () => toQ(q), save() {} }).qHTML("ch1-q1");
  assert.match(quiz(j), /<\/p><div class="code qcode"><div class="cl"><span class="cx">if \(a &lt; b\) \{<\/span>/);
  assert.ok(!quiz({ ...j, code: undefined }).includes("qcode"));

  const root = await mkdtemp(path.join(os.tmpdir(), "brova-study-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "data", "study", "sec3204");
  await mkdir(dir, { recursive: true });
  const bad = JSON.parse(await readFile(path.join(repo, "data", "study", "sec3204", "ch06.json"), "utf8"));
  bad.quiz[0].code = ["if (a &lt; b) return;"];
  await writeFile(path.join(dir, "ch06.json"), JSON.stringify(bad));
  const { problems } = await validateStudy({ root, config });
  assert.deepEqual(problems.map((p) => p.rule), ["study-entity"]);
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
  bad.quiz.find((q) => q.type === "mc").explanation = "Option B is the only one that fits.";
  await writeFile(path.join(dir, "ch04.json"), JSON.stringify(bad));
  await writeFile(path.join(dir, "chapter-4.json"), "{}");
  await mkdir(path.join(root, "data", "study", "zz9999"));
  const { problems } = await validateStudy({ root, config });
  const rules = problems.map((p) => p.rule).sort();
  assert.deepEqual(rules, ["file-name", "option-place", "study-chapter", "study-html", "unknown-course", "unknown-term"]);
});

test("builds the study pages and their index", async (t) => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), "brova-build-"));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  const result = await buildSite({ root: repo, outDir, stamp: "abc1234" });
  assert.deepEqual(result.problems, []);
  assert.ok(result.chapters > 0);
  const index = JSON.parse(await readFile(path.join(outDir, "data", "study", "index.json"), "utf8"));
  // The index lists every chapter file, in order. Read from the folder, so a new lecture or
  // course needs no change here.
  const studyDir = path.join(repo, "data", "study");
  const onDisk = [];
  for (const dir of (await readdir(studyDir)).sort()) {
    const files = (await readdir(path.join(studyDir, dir))).sort();
    onDisk.push([dir.toUpperCase(), files.map((file) => Number(file.slice(2, 4)))]);
  }
  assert.deepEqual(index.courses.map((c) => [c.code, c.chapters.map((ch) => ch.chapter)]), onDisk);
  // A course that asks for one section at a time says so in the index, where the page reads it.
  const steps = (cs) => cs.filter((c) => c.studyLayout === "steps").map((c) => c.code).sort();
  assert.deepEqual(steps(index.courses), steps(config.courses));
  // There, a search result opens the rule or the term itself, on the chapter's Summary page.
  const search = JSON.parse(await readFile(path.join(outDir, "data", "search-index.json"), "utf8"));
  const oneByOne = new Set(steps(config.courses));
  for (const [t, own, whole] of [["rule", /#rules-\d+$/, /#rules$/], ["term", /#glossary-[a-z0-9]+$/, /#glossary$/]]) {
    for (const item of search.filter((x) => x.t === t)) assert.match(item.url, oneByOne.has(item.c) ? own : whole);
  }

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

test("maths typed in a plain field shows as powers and indexes", async () => {
  const { powers } = await loadCore();
  for (const [typed, shown] of [
    ["n^(log_b a)", "n<sup>log<sub>b</sub> a</sup>"],
    ["T(n/2^k) + k", "T(n/2<sup>k</sup>) + k"],
    ["2^(k+1) − 1", "2<sup>k+1</sup> − 1"],
    ["n^2.81.", "n<sup>2.81</sup>."],
    ["O(n^(p−ε))", "O(n<sup>p−ε</sup>)"],
    ["x_i ≠ y_j", "x<sub>i</sub> ≠ y<sub>j</sub>"],
    ["T_best(n)", "T<sub>best</sub>(n)"],
    ["operation_1 in BINARY_SEARCH", "operation_1 in BINARY_SEARCH"], // names in code stay as they are
  ]) assert.equal(powers(typed), shown);
});

test("the short feedback says why, and does not repeat the options", async () => {
  const { toQ, makeQuiz } = await loadCore();
  const q = toQ({ question: "q", answer: "Right one", explanation: "Because.", wrong: [1, 2, 3].map((n) => ({ text: `Wrong ${n}`, why: `Not ${n}.` })) });
  const feedback = (brief) => makeQuiz({ st: { a: { "ch1-q1": { p: 2, ok: false } }, ord: {} }, Q: () => q, save() {}, brief }).qHTML("ch1-q1").split('class="fb')[1];
  assert.match(feedback(true), /Not quite\.<\/span> Not 2\.<\/div><div>\s*Because\./);
  assert.ok(!/Wrong 2|Right one/.test(feedback(true)));
  assert.ok(/Wrong 2/.test(feedback(false)) && /Right one/.test(feedback(false)));
});
