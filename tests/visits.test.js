// The visitor counter: every page loads it, and it names each course, chapter and exam apart.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const source = await read("js/visits.js");

function open(address) {
  const window = {};
  const document = { querySelector: () => ({}) };
  const MutationObserver = class { observe() {} disconnect() {} };
  vm.runInNewContext(source, { window, document, location: new URL(address), URLSearchParams, MutationObserver, setTimeout: () => 0 });
  return window.goatcounter?.path();
}

test("every page loads the visitor counter", async () => {
  for (const page of ["index.html", "exam.html"]) assert.match(await read(page), /<script src="js\/visits\.js\?v=__BUILD__" defer>/, page);
  for (const page of ["study/chapter.html", "study/practice.html"]) assert.match(await read(page), /<script src="\.\.\/js\/visits\.js\?v=__BUILD__" defer>/, page);
});

test("the same page is always counted under the same address", () => {
  const site = "https://caelumop.github.io/brova/";
  assert.equal(open(site), "/brova/");
  assert.equal(open(`${site}index.html?fbclid=x`), "/brova/");
  assert.equal(open(`${site}study/chapter?course=sec3205&ch=5#rules`), "/brova/study/chapter?course=sec3205&ch=5");
  assert.equal(open(`${site}study/chapter.html?ch=5&course=SEC3205&asOf=2026-12-01`), "/brova/study/chapter?course=sec3205&ch=5");
  assert.equal(open(`${site}exam?id=sec3204-doctor-ch02`), "/brova/exam?id=sec3204-doctor-ch02");
});

test("only the published site counts visits", () => {
  assert.equal(open("http://localhost:8080/"), undefined);
  assert.equal(open("https://someone.github.io/brova/"), undefined);
});
