import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addPastToIndex, validatePast } from "../scripts/lib/validate-past.js";

const repo = fileURLToPath(new URL("../", import.meta.url));
const chapters = [7, 8, 9, 12].map((chapter) => ({ course: "CS3019", data: { chapter } }));

test("every committed set of past exam questions is valid and listed", async () => {
  const { problems, sets } = await validatePast({ root: repo, chapters });
  assert.deepEqual(problems, []);
  const index = { courses: [{ code: "CS3019" }, { code: "SEC3104" }] };
  addPastToIndex(index, sets);
  assert.deepEqual(index.courses[0].past, [{ chapter: 7, questions: 39 }, { chapter: 8, questions: 9 }, { chapter: 9, questions: 39 }, { chapter: 12, questions: 32 }]);
  assert.equal(index.courses[1].past, undefined);
});

test("mistakes in past exam questions are reported", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "brova-past-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "data", "past", "cs3019");
  await mkdir(dir, { recursive: true });
  const data = JSON.parse(await readFile(path.join(repo, "data", "past", "cs3019", "ch07.json"), "utf8"));
  const q = data.topics.flatMap((x) => x.questions);
  q[0].answer = "E";
  q[1].id = q[0].id;
  q[2].from = { "Paper Z": "question 1" };
  q[3].explanation = "2<sup>n</sup>";
  q[4].options[1] = q[4].options[0];
  q[5].setup = "nosuchsetup";
  q[6].show = [{ html: "<script>x</script>" }, { figure: { alt: "x", w: 100, h: 60, items: [{ s: "text", x: 101, y: 5, t: "x" }] } }];
  await writeFile(path.join(dir, "ch07.json"), JSON.stringify(data));
  await writeFile(path.join(dir, "notes.txt"), "x");
  const { problems, sets } = await validatePast({ root, chapters: [] });
  assert.deepEqual(sets, []);
  assert.deepEqual([...new Set(problems.map((p) => p.rule))].sort(), ["correct-out-of-range", "duplicate-id", "duplicate-options", "file-name", "past-chapter", "past-paper", "past-setup", "study-entity", "study-figure", "study-html"]);
});
