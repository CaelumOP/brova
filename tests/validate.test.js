import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatProblem, validateAll } from "../scripts/lib/validate-exams.js";

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}/`, import.meta.url));

test("the valid root has no problems and ignores .gitkeep", async () => {
  const { problems, exams, checked } = await validateAll({ root: fixture("valid") });
  assert.deepEqual(problems, []);
  assert.deepEqual(exams.map((e) => e.id).sort(), ["cs3019-quiz-1", "sec3302-quiz-1"]);
  assert.equal(checked, 3);
});

test("each invalid exam reports its own rule", async () => {
  const { problems, exams } = await validateAll({ root: fixture("invalid-exams") });
  const expected = {
    "stray.txt": ["stray-file", null],
    "Bad_Name.json": ["file-name", null],
    "json-parse.json": ["json-parse", null],
    "schema-missing-explanation.json": ["schema", 1],
    "schema-unknown-type.json": ["schema", 1],
    "schema-unknown-code-language.json": ["schema", 1],
    "schema-code-language-without-code.json": ["schema", 1],
    "schema-whitespace-topic.json": ["schema", 1],
    "schema-tf-with-options.json": ["schema", 1],
    "schema-misspelled-field.json": ["schema", 1],
    "schema-mc-number-answer.json": ["schema", 1],
    "schema-duplicate-options.json": ["schema", 1],
    "unknown-course.json": ["unknown-course", null],
    "unknown-semester.json": ["unknown-semester", null],
    "invalid-date.json": ["invalid-date", null],
    "correct-out-of-range.json": ["correct-out-of-range", 2],
  };
  for (const [name, [rule, question]] of Object.entries(expected)) {
    const found = problems.filter((p) => p.file === `data/exams/${name}`);
    assert.ok(found.length > 0, `${name} reported nothing`);
    for (const p of found) {
      assert.equal(p.rule, rule, `${name}: ${p.message}`);
      assert.equal(p.question, question, `${name}: ${p.message}`);
    }
  }
  assert.equal(new Set(problems.map((p) => p.file)).size, Object.keys(expected).length);
  assert.deepEqual(exams, []);
});

test("schema messages name the field that is wrong", async () => {
  const { problems } = await validateAll({ root: fixture("invalid-exams") });
  const message = (name) => problems.find((p) => p.file === `data/exams/${name}`).message;
  assert.match(message("schema-misspelled-field.json"), /explantion/);
  assert.match(message("schema-unknown-type.json"), /type .*mc, tf/);
  assert.match(message("schema-tf-with-options.json"), /not allowed on a true\/false question/);
});

for (const rule of ["config-parse", "config-schema", "config-duplicate"]) {
  test(`config rule ${rule}`, async () => {
    const { problems, config } = await validateAll({ root: fixture(`invalid-config/${rule}`) });
    assert.ok(problems.length > 0);
    assert.ok(problems.every((p) => p.rule === rule && p.file === "data/config.json"));
    assert.equal(config, null);
  });
}

test("formatProblem prints the file, question, message, and rule", () => {
  assert.equal(
    formatProblem({ file: "data/exams/x.json", question: 3, rule: "correct-out-of-range", message: 'correct answer "E" but only 4 options' }),
    'data/exams/x.json: question 3: correct answer "E" but only 4 options [correct-out-of-range]',
  );
  assert.equal(
    formatProblem({ file: "data/config.json", question: null, rule: "config-duplicate", message: 'duplicate course code "SEC3302"' }),
    'data/config.json: duplicate course code "SEC3302" [config-duplicate]',
  );
});

// Checks one question inside an otherwise valid exam; returns "rule: message" lines.
async function problemsWith(question) {
  const root = await mkdtemp(path.join(tmpdir(), "brova-validate-"));
  try {
    await cp(fixture("valid"), root, { recursive: true });
    await writeFile(path.join(root, "data/exams/types.json"), JSON.stringify({
      title: "T", course: "SEC3302", semester: "first-2026-27", description: "", date: "2026-11-03",
      questions: [{ topic: "T", question: "Pick the red one", explanation: "E", ...question }],
    }));
    return (await validateAll({ root })).problems.map((p) => `${p.rule}: ${p.message}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("multi, match, order and open questions are accepted", async () => {
  const options = ["a", "b", "c"];
  assert.deepEqual(await problemsWith({ type: "multi", options, correct: ["A", "C"], intro: "I", highlight: "red" }), []);
  assert.deepEqual(await problemsWith({ type: "match", options, rows: [{ text: "x", correct: "C" }, { text: "y", correct: "A" }] }), []);
  assert.deepEqual(await problemsWith({ type: "order", options }), []);
  assert.deepEqual(await problemsWith({ type: "open" }), []);
});

test("mistakes in the other question types are reported", async () => {
  const options = ["a", "b"];
  const cases = [
    [{ type: "mc", options }, /^schema: .*correct/],
    [{ type: "multi", options, correct: "A" }, /^schema: correct must be array/],
    [{ type: "multi", options, correct: ["A", "C"] }, /^correct-out-of-range: .*"C"/],
    [{ type: "match", options, rows: [{ text: "x", correct: "A" }, { text: "y", correct: "D" }] }, /^correct-out-of-range: .*"D"/],
    [{ type: "match", options }, /^schema: .*rows/],
    [{ type: "order", options, correct: "A" }, /^schema: correct is not allowed on this question type/],
    [{ type: "open", options }, /^schema: options is not allowed on this question type/],
    [{ type: "open", highlight: "blue" }, /^highlight-not-found/],
    [{ type: "mc", options, correct: "B", explanation: "b is red, so option A is wrong." }, /^option-place/],
    [{ type: "multi", options, correct: ["A"], explanation: "The first option is red." }, /^option-place/],
    [{ type: "open", image: { src: "nope.png", alt: "A" } }, /^missing-image/],
  ];
  for (const [question, expected] of cases) {
    const found = await problemsWith(question);
    assert.equal(found.length, 1, `${JSON.stringify(question)}: ${found.join(" | ")}`);
    assert.match(found[0], expected);
  }
});
