import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fingerprintDeck, htmlLines, slideProblems, textLines } from "../scripts/lib/slides.js";
import { readPptx } from "../scripts/lib/pptx.js";
import { validateStudy } from "../scripts/lib/validate-study.js";

const repo = fileURLToPath(new URL("../", import.meta.url));

test("a line is compared by its words, not by its spacing, bullets or arrows", () => {
  assert.deepEqual(textLines("  Salt:  a random\u00a0value • Pepper\nSteps 1 & 5     Steps 2 – 4\n→\n→ sent as-is"), ["Salt: a random value", "Pepper", "Steps 1 & 5", "Steps 2 – 4", "sent as-is"]);
  assert.deepEqual(textLines("SELECT → SeLeCt"), ["SELECT → SeLeCt"]);
  assert.deepEqual(textLines("✓  Fix:  one token → one session"), ["Fix: one token → one session"]);
});

test("lesson HTML gives the lines and table rows that a reader sees", () => {
  const { lines, rows } = htmlLines("<p>A <b>{salt|Salt}</b> &lt;b&gt;<br>{hash}</p><ol><li>First</li></ol><pre>a = 1;\n  b</pre><table><tr><td>x</td><td>y<br>z</td></tr></table>", { hash: "Hash" });
  assert.deepEqual(lines.map((l) => l.t), ["A Salt <b>", "Hash", "1", "First", "a = 1;", "b", "x", "y", "z"]);
  assert.deepEqual(lines.filter((l) => l.auto).map((l) => l.t), ["1"]);
  assert.deepEqual(rows, [["x", "y z"]]);
});

const slides = [
  { n: 1, text: ["Lecture 1"], rows: [], notes: [] },
  { n: 2, text: ["Salting", "A salt is a random value", "It stops rainbow tables"], rows: [], notes: ["Use a new salt for every user."] },
  { n: 3, text: ["Include files", "include", "Warning", "require", "Error"], rows: [["include", "Warning"], ["require", "Error"]], notes: [] },
];
const mc = { type: "mc", question: "What is a salt?", answer: "a random value.", wrong: [], explanation: "x", slide: 2, quote: "A salt is a random value" };
const lesson = () => structuredClone({
  leftOut: [{ slide: 1, why: "title slide" }],
  sections: [{
    id: "s1",
    blocks: [
      { slide: 2, title: "Salting", html: "<ul><li>A {salt|salt} is a random value</li><li>It stops rainbow tables</li></ul>", picture: "<p>Password + salt</p>", notes: "<p>Use a new salt for every user.</p>" },
      { extra: "<p>Any words may go here.</p>" },
      { slide: 3, title: "Include files", html: "<table><tr><td>include</td><td>Warning</td></tr><tr><td>require</td><td>Error</td></tr></table>" },
    ],
    cue: { q: "Why a salt?", a: ["It stops rainbow tables"], slide: 2 },
    check: mc,
    extras: [{ kind: "sort", slide: 3, bins: ["include", "require"], items: [{ t: "Warning", bin: 0 }, { t: "Error", bin: 1 }] }],
  }],
  quiz: [{ ...mc, id: "q1", question: "Which one stops?", answer: "require", slide: 3, quote: "require | Error" }],
  rules: [{ t: "Salting", blocks: [{ slide: 2, html: "<p>It stops rainbow tables</p>" }] }],
  glossary: { salt: { name: "Salt", what: "A salt is a random value", slide: 2 } },
});
const prints = fingerprintDeck(slides, lesson());

test("an exact lesson passes", () => {
  assert.deepEqual(slideProblems(lesson(), prints), []);
});

const mistakes = {
  "a changed word": [(d) => { d.sections[0].blocks[0].html = d.sections[0].blocks[0].html.replace("stops", "prevents"); }, ["slide-missing", "slide-quote", "slide-words"]],
  "a lost note": [(d) => { delete d.sections[0].blocks[0].notes; }, ["slide-missing"]],
  "a changed word in a picture": [(d) => { d.sections[0].blocks[0].picture = "<p>Password and salt</p>"; }, ["slide-missing", "slide-words"]],
  "two swapped table cells": [(d) => { const b = d.sections[0].blocks[2]; b.html = b.html.replace("Warning", "?").replace("Error", "Warning").replace("?", "Error"); }, ["slide-quote", "slide-table", "slide-table"]],
  "the wrong slide number": [(d) => { d.sections[0].check.slide = 3; }, ["slide-answer", "slide-quote"]],
  "a slide that does not exist": [(d) => { d.sections[0].cue.slide = 9; }, ["slide-number", "slide-quote"]],
  "a forgotten slide": [(d) => { d.leftOut = []; }, ["slide-missing"]],
  "a slide both used and left out": [(d) => { d.leftOut.push({ slide: 3, why: "x" }); }, ["slide-left-out"]],
  "a reworded answer": [(d) => { d.quiz[0].answer = "the require statement"; }, ["slide-answer"]],
  "a question without its proof": [(d) => { delete d.quiz[0].quote; }, ["slide-source"]],
  "a reworded drill": [(d) => { d.sections[0].extras[0].items[0].t = "Only warns"; }, ["slide-quote"]],
  "a reworded definition": [(d) => { d.glossary.salt.what = "A salt is some random text"; }, ["slide-quote"]],
  "a reworded summary": [(d) => { d.rules[0].blocks[0].html = "<p>It blocks rainbow tables</p>"; }, ["slide-words"]],
  "a section without slides": [(d) => { d.sections.push({ ...d.sections[0], id: "s2", blocks: undefined, html: "<p>x</p>" }); }, ["slide-blocks"]],
};
for (const [name, [change, rules]] of Object.entries(mistakes)) {
  test(`the slide check finds ${name}`, () => {
    const data = lesson();
    change(data);
    assert.deepEqual(slideProblems(data, prints).map((p) => p.rule).sort(), rules);
  });
}

test("a lesson with only the words of its slides has nothing of ours in it", () => {
  const only = () => {
    const d = lesson(), line = "Slide 2: A salt is a random value";
    Object.assign(d, { slidesOnly: true, big: "<b>It stops</b> rainbow tables", bigSlide: 2 });
    d.sections[0].title = d.sections[0].blocks[0].title;
    delete d.sections[0].blocks[0].title; // the heading of the section says it
    d.sections[0].blocks.splice(1, 1);
    d.sections[0].extras[0].items.forEach((it) => { it.why = "Slide 3: require | Error"; });
    for (const q of [d.sections[0].check, d.quiz[0]]) { delete q.explanation; q.wrong = [{ text: "Pepper", why: line }]; }
    return d;
  };
  const rules = (change = () => {}) => { const d = only(); change(d); return slideProblems(d, prints).map((p) => p.rule).sort(); };
  assert.deepEqual(rules(), []);
  assert.deepEqual(rules((d) => { d.sections[0].blocks.push({ extra: "<p>Ours</p>" }); }), ["slides-only"]);
  assert.deepEqual(rules((d) => { d.quiz[0].explanation = "Ours"; d.glossary.salt.plain = "Ours"; }), ["slides-only", "slides-only"]);
  assert.deepEqual(rules((d) => { d.quiz[0].wrong[0].why = "Ours"; }), ["slides-only"]);
  assert.deepEqual(rules((d) => { d.quiz[0].wrong[0].why = "Slide 2: A salt is some text"; }), ["slide-quote"]);
  assert.deepEqual(rules((d) => { d.big = "It prevents rainbow tables"; }), ["slide-quote"]);
  assert.deepEqual(rules((d) => { d.sections[0].title = "Salt"; }), ["slide-missing", "slide-words"]);
});

test("an answer the reader has to work out may use other words", () => {
  const data = lesson();
  Object.assign(data.quiz[0], { answer: "The page stops", applied: true });
  assert.deepEqual(slideProblems(data, prints), []);
});

// A deck is a zip of XML files; "stored" entries need no compression.
function zip(files) {
  const parts = [], index = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const body = Buffer.from(text), local = Buffer.alloc(30), entry = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(local, Buffer.from(name), body);
    index.push(entry, Buffer.from(name));
    at += 30 + name.length + body.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...index, end]);
}

test("reads the text, tables and notes of a .pptx, in the order of the show", () => {
  const shape = (y, ...lines) => `<p:sp><a:off x="0" y="${y}"/>${lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join("")}</p:sp>`;
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="http://x/${type}" Target="${target}"/>`;
  const deck = zip({
    "ppt/presentation.xml": `<p:sldId id="1" r:id="r2"/><p:sldId id="2" r:id="r1"/><p:sldSz cx="100" cy="100"/>`,
    "ppt/_rels/presentation.xml.rels": rel("r1", "slide", "slides/slide1.xml") + rel("r2", "slide", "slides/slide2.xml"),
    "ppt/slides/slide1.xml": `<p:graphicFrame><a:tr h="1"><a:tc><a:p><a:r><a:t>x</a:t></a:r></a:p></a:tc><a:tc><a:p><a:r><a:t>a &lt; b</a:t></a:r></a:p></a:tc></a:tr></p:graphicFrame>`,
    "ppt/slides/slide2.xml": shape(5, "First") + shape(20, "One", "Two") + shape(90, "Remember this") + shape(95, "Course • Lecture 1 • 7"),
    "ppt/slides/_rels/slide2.xml.rels": rel("r1", "notesSlide", "../notesSlides/notesSlide1.xml"),
    "ppt/notesSlides/notesSlide1.xml": `<p:sp><p:ph type="body"/><a:p><a:r><a:t>A note</a:t></a:r></a:p></p:sp><p:sp><p:ph type="sldNum"/><a:p><a:r><a:t>1</a:t></a:r></a:p></p:sp>`,
  });
  assert.deepEqual(readPptx(deck), [
    { n: 1, text: ["First", "One", "Two", "Remember this"], rows: [], notes: ["A note"] },
    { n: 2, text: ["x", "a < b"], rows: [["x", "a < b"]], notes: [] },
  ]);
});

test("a footer on most slides is not part of any slide", () => {
  const shape = (y, line) => `<p:sp><a:off x="0" y="${y}"/><a:p><a:r><a:t>${line}</a:t></a:r></a:p></p:sp>`;
  const pages = [1, 2, 3, 4];
  const deck = zip({
    "ppt/presentation.xml": pages.map((n) => `<p:sldId id="${n}" r:id="r${n}"/>`).join("") + `<p:sldSz cx="100" cy="100"/>`,
    "ppt/_rels/presentation.xml.rels": pages.map((n) => `<Relationship Id="r${n}" Type="http://x/slide" Target="slides/slide${n}.xml"/>`).join(""),
    ...Object.fromEntries(pages.map((n) => [`ppt/slides/slide${n}.xml`, shape(20, `Text ${n}`) + shape(95, n === 4 ? "Exercise • Course" : "Lecture 1 • Course")])),
  });
  assert.deepEqual(readPptx(deck).map((s) => s.text), [["Text 1"], ["Text 2"], ["Text 3"], ["Text 4"]]);
});

test("the words of SmartArt are read from its own file, and a footer placeholder is no text", () => {
  const point = (text, type) => `<dgm:pt modelId="1"${type ? ` type="${type}"` : ""}><dgm:t><a:p><a:r><a:t>${text}</a:t></a:r></a:p></dgm:t></dgm:pt>`;
  const deck = zip({
    "ppt/presentation.xml": `<p:sldId id="1" r:id="r1"/><p:sldSz cx="100" cy="100"/>`,
    "ppt/_rels/presentation.xml.rels": `<Relationship Id="r1" Type="http://x/slide" Target="slides/slide1.xml"/>`,
    "ppt/slides/slide1.xml": `<p:sp><p:ph type="title"/><a:off x="0" y="1"/><a:p><a:r><a:t>Overview</a:t></a:r></a:p></p:sp><p:sp><p:ph type="ftr"/><a:p><a:r><a:t>Course</a:t></a:r></a:p></p:sp>`,
    "ppt/slides/_rels/slide1.xml.rels": `<Relationship Id="r1" Type="http://x/diagramData" Target="../diagrams/data1.xml"/>`,
    "ppt/diagrams/data1.xml": point("Know yourself") + point("x", "sibTrans") + point("Know the enemy"),
  });
  assert.deepEqual(readPptx(deck)[0].text, ["Overview", "Know yourself", "Know the enemy"]);
});

test("the build compares a lesson made of slide blocks with its fingerprints", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "brova-slides-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = JSON.parse(await readFile(path.join(repo, "data", "config.json"), "utf8"));
  const file = "data/study/sec3205/ch05.json", hashes = "data/slides/sec3205/ch05.json";
  await cp(path.join(repo, file), path.join(root, file));
  await cp(path.join(repo, hashes), path.join(root, hashes));
  const rules = async () => (await validateStudy({ root, config })).problems.map((p) => p.rule).sort();
  assert.deepEqual(await rules(), []);
  const text = await readFile(path.join(repo, file), "utf8");
  await writeFile(path.join(root, file), text.replace("Loops, conditionals, and assignment look just like JavaScript.", "Loops look just like JavaScript."));
  assert.deepEqual(await rules(), ["slide-missing", "slide-words"]);
  await rm(path.join(root, hashes));
  assert.deepEqual(await rules(), ["slide-file"]);
});
