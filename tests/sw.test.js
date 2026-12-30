// Runs sw.js with a pretend browser: a cache in memory and a network that can fail or be slow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../sw.js", import.meta.url), "utf8");
const BASE = "https://example.test/brova/";
const absolute = (key) => new URL(typeof key === "string" ? key : key.url, BASE).href;

class FakeCaches {
  stores = new Map();
  open = async (name) => {
    if (!this.stores.has(name)) this.stores.set(name, new Map());
    const store = this.stores.get(name);
    return {
      match: async (key) => store.get(absolute(key))?.clone(),
      put: async (key, response) => { store.set(absolute(key), response); },
    };
  };
  keys = async () => [...this.stores.keys()];
  delete = async (name) => this.stores.delete(name);
  match = async (key) => {
    for (const store of this.stores.values()) if (store.has(absolute(key))) return store.get(absolute(key)).clone();
    return undefined;
  };
  names = (name) => [...this.stores.get(name).keys()].map((url) => url.slice(BASE.length));
}

const files = (build) => ({
  "data/manifest.json": JSON.stringify({ exams: [{ id: "one" }] }),
  "data/study/index.json": JSON.stringify({ courses: [{ code: "SEC1", chapters: [{ chapter: 1 }, { chapter: 12 }], past: [{ chapter: 12 }] }] }),
  "data/study/sec1/ch01.json": `lesson 1 of ${build}`,
  "data/study/sec1/ch12.json": `lesson 12 of ${build}`,
  "data/past/sec1/ch12.json": `past questions 12 of ${build}`,
  "data/exams/one.json": JSON.stringify({ questions: [{}, { image: { src: "tree.png" } }] }),
  "data/exam-images/tree.png": "picture",
});

// Starts the worker of one build. `net(path)` may return "offline", a status, a { body } or nothing.
function start(build, caches, net = () => {}) {
  const listeners = {};
  const served = files(build);
  const wake = [];
  const log = [];
  const fetchFile = async (request) => {
    const path = new URL(absolute(request)).pathname.slice("/brova/".length);
    log.push(path);
    const special = await net(path);
    if (special === "offline") throw new TypeError("offline");
    if (special?.body) return typed(new Response(special.body));
    if (typeof special === "number") return typed(new Response("error", { status: special }));
    const page = /\.html$|^$|^exam$|^study\/[a-z]+$/.test(path);
    return typed(new Response(served[path] ?? (page ? `page of ${build}` : `file of ${build}`)));
  };
  const typed = (response) => Object.defineProperty(response, "type", { value: "basic" });
  const self = { location: new URL("sw.js", BASE), skipWaiting: async () => {}, clients: { claim: async () => {} }, addEventListener: (name, fn) => { listeners[name] = fn; } };
  vm.runInNewContext(source.replaceAll("__BUILD__", build), {
    self, caches, fetch: fetchFile, URL, Response, AbortController, clearTimeout: () => {},
    Request: class { constructor(url) { this.url = absolute(url); } },
    setTimeout: (fn, ms) => { if (ms < 60000) wake.push([ms, fn]); return 0; },
  });
  const send = async (name, extra = {}) => {
    const work = [];
    let answer;
    listeners[name]({ ...extra, waitUntil: (p) => work.push(p), respondWith: (p) => { answer = p; } });
    return { answer, done: async () => { for (let i = 0; i < work.length; i += 1) await work[i]; } };
  };
  return {
    log,
    install: async () => (await send("install")).done(),
    activate: async () => (await send("activate")).done(),
    open: (path, mode = "cors") => send("fetch", { request: { url: absolute(path), method: "GET", mode } }),
    passTime: () => { for (const [, fn] of wake.splice(0)) fn(); },
  };
}

const text = async (sent) => (await sent.answer).text();
const settle = () => new Promise((resolve) => setImmediate(resolve));

async function installed(build, caches, net) {
  const worker = start(build, caches, net);
  await worker.install();
  await worker.activate();
  return worker;
}

test("the first visit saves every lesson, exam and picture, and they open offline", async () => {
  const caches = new FakeCaches();
  let down = false;
  const worker = await installed("a1", caches, () => (down ? "offline" : undefined));
  for (const file of Object.keys(files("a1"))) assert.ok(caches.names("brova-cache-a1").includes(file), file);
  down = true;
  assert.equal(await text(await worker.open("data/study/sec1/ch12.json")), "lesson 12 of a1");
  assert.equal(await text(await worker.open("study/chapter?course=sec1&ch=12", "navigate")), "page of a1");
  assert.equal(await text(await worker.open("exam?id=one", "navigate")), "page of a1");
  assert.equal(await text(await worker.open("?course=SEC1", "navigate")), "page of a1");
  await assert.rejects((await worker.open("data/exams/unknown.json")).answer);
});

test("an update that cannot save a page or a script is not used, and the old copy stays", async () => {
  for (const broken of [(p) => (p === "js/exam.js" ? 503 : undefined), (p) => (p === "study/chapter.html" ? "offline" : undefined)]) {
    const caches = new FakeCaches();
    await installed("a1", caches);
    await assert.rejects(start("b2", caches, broken).install());
    assert.ok((await caches.keys()).includes("brova-cache-a1"));
    const old = start("a1", caches, () => "offline");
    assert.equal(await text(await old.open("study/chapter?course=sec1&ch=1", "navigate")), "page of a1");
    assert.equal(await text(await old.open("data/study/sec1/ch01.json")), "lesson 1 of a1");
  }
});

test("an update does not mix versions: pages of the old build are refused", async () => {
  const caches = new FakeCaches();
  await installed("a1", caches);
  await assert.rejects(start("b2", caches, (p) => (p === "exam.html" ? { body: "page of a1" } : undefined)).install(), /another version/);
  assert.ok((await caches.keys()).includes("brova-cache-a1"));
});

test("one lesson that fails does not stop the update: the old one opens until the new one is saved", async () => {
  const caches = new FakeCaches();
  await installed("a1", caches);
  let mode = "broken";
  const worker = await installed("b2", caches, (p) => {
    if (mode === "offline") return "offline";
    return mode === "broken" && p === "data/study/sec1/ch12.json" ? 500 : undefined;
  });
  assert.deepEqual(await caches.keys(), ["brova-cache-a1", "brova-cache-b2"]);
  mode = "offline";
  assert.equal(await text(await worker.open("data/study/sec1/ch12.json")), "lesson 12 of a1");
  assert.equal(await text(await worker.open("data/study/sec1/ch01.json")), "lesson 1 of b2");
  // The next page that opens online saves what is missing, only that, and then drops the old copy.
  mode = "fine";
  worker.log.length = 0;
  await (await worker.open("exam?id=one", "navigate")).done();
  assert.deepEqual(worker.log, ["exam", "data/study/sec1/ch12.json"]);
  assert.deepEqual(await caches.keys(), ["brova-cache-b2"]);
});

test("on a weak signal the saved copy is shown, and the new one is kept for next time", async () => {
  const caches = new FakeCaches();
  await installed("a1", caches);
  let release;
  const slow = new Promise((resolve) => { release = resolve; });
  const worker = start("a1", caches, () => slow);
  const lesson = await worker.open("data/study/sec1/ch01.json");
  let shown = null;
  lesson.answer.then(async (r) => { shown = await r.text(); });
  await settle();
  assert.equal(shown, null, "it waits for the network first");
  worker.passTime();
  await settle();
  await settle();
  assert.equal(shown, "lesson 1 of a1");
  // A file with a build stamp never changes, so it does not wait at all.
  assert.match(await text(await worker.open("js/exam.js?v=a1")), /file of a1/);
  // Nothing saved: keep waiting for the network, there is nothing else to show.
  const unknown = await worker.open("data/new.json");
  release();
  assert.equal(await text(unknown), "file of a1");
  await lesson.done();
});

test("online, the newest version is shown and saved", async () => {
  const caches = new FakeCaches();
  await installed("a1", caches);
  const store = await caches.open("brova-cache-a1");
  await store.put("data/study/sec1/ch01.json", new Response("an older lesson"));
  const worker = start("a1", caches);
  const sent = await worker.open("data/study/sec1/ch01.json");
  assert.equal(await text(sent), "lesson 1 of a1");
  await sent.done();
  assert.equal(await (await store.match("data/study/sec1/ch01.json")).text(), "lesson 1 of a1");
  // After an update the old worker shows the new page, but keeps its own page for offline use.
  const updated = start("a1", caches, () => ({ body: "page of b2" }));
  const page = await updated.open("exam?id=one", "navigate");
  assert.equal(await text(page), "page of b2");
  await page.done();
  assert.equal(await text(await start("a1", caches, () => "offline").open("exam?id=one", "navigate")), "page of a1");
  const broken = start("a1", caches, () => 503);
  assert.equal(await text(await broken.open("data/study/sec1/ch01.json")), "lesson 1 of a1");
});
