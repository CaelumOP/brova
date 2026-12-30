import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { keepsOptionOrder } from "../js/grading.js";
import { SHOW_TAGS, mathHtml, tokens } from "../js/rich.js";

test("powers and index numbers", () => {
  assert.equal(mathHtml("s_i ≥ f_j and n^2, 2^(n−1)"), "s<sub>i</sub> ≥ f<sub>j</sub> and n<sup>2</sup>, 2<sup>n−1</sup>");
  assert.equal(mathHtml("A ≤_p C"), "A ≤<sub>p</sub> C");
  assert.equal(mathHtml("a < b & c"), "a &lt; b &amp; c");
  assert.equal(mathHtml("in O(n log n) time"), "in O(n\u00a0log\u00a0n) time");
});

test("only the listed tags are built", () => {
  assert.deepEqual(tokens("<b>1 &lt; 2</b>"), [{ open: "b" }, { text: "1 < 2" }, { close: "b" }]);
  assert.throws(() => tokens("<script>x</script>"));
  assert.ok(!SHOW_TAGS.includes("a"));
});

test("a fixed order is kept, and the past exam sets have every question", async () => {
  assert.equal(keepsOptionOrder({ type: "mc", options: ["a", "b"], explanation: "E", fixedOrder: true }), true);
  const counts = { "07": 39, "08": 9, "09": 39, 12: 32 };
  for (const [ch, n] of Object.entries(counts)) {
    const exam = JSON.parse(await readFile(new URL(`../data/exams/cs3019-past-ch${ch}.json`, import.meta.url), "utf8"));
    assert.equal(exam.questions.length, n);
    assert.ok(exam.title.startsWith(`Chapter ${Number(ch)} `));
    for (const q of exam.questions) assert.ok(q.source.split(" · ").every((at) => Object.keys(exam.sources.papers).some((paper) => at.startsWith(`${paper}, `))), q.source);
  }
});
