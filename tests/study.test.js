import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { htmlProblems, validateStudy } from "../scripts/lib/validate-study.js";
import { buildSite } from "../scripts/lib/build-site.js";

const repo = fileURLToPath(new URL("../", import.meta.url));
const config = JSON.parse(await readFile(path.join(repo, "data", "config.json"), "utf8"));

test("htmlProblems accepts the allowed markup", () => {
  assert.deepEqual(htmlProblems('<p>{key|<b>Key</b>} &amp; <em>x</em></p><div class="flow"><span>A</span><em>→</em></div><table><tr><td>1<br>2</td></tr></table>'), []);
});

test("htmlProblems rejects tags, attributes, stray brackets and bare ampersands", () => {
  assert.deepEqual(htmlProblems("<script>x</script>"), ["tag <script> is not allowed", "tag <script> is not allowed"]);
  assert.match(htmlProblems('<p onclick="x">a</p>')[0], /has attributes/);
  assert.match(htmlProblems('<a href="x">a</a>')[0], /tag <a> is not allowed/);
  assert.match(htmlProblems("<p>a < b</p>")[0], /stray/);
  assert.match(htmlProblems("<p>a & b</p>")[0], /bare &/);
  assert.match(htmlProblems("<p><b>a</p>")[0], /does not match/);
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
  assert.equal(index.courses[0].code, "SEC3302");
  const page = await readFile(path.join(outDir, "study", "chapter.html"), "utf8");
  assert.ok(page.includes("study.js?v=abc1234") && !page.includes("__BUILD__"));
  assert.ok(existsSync(path.join(outDir, "fonts", "inter", "inter-latin-var.woff2")));
});
