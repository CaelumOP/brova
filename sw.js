// Brova offline service worker. It saves the whole site (pages, lessons, exams) on the first
// visit, so everything opens without a connection.
//   Online: pages come from the network, so they are always the newest.
//   Weak signal: after WAIT_MS the saved copy is shown, and the new one is saved for next time.
//   Update: the old copy is deleted only when the new one is complete.
const BUILD = "__BUILD__";
const PREFIX = "brova-cache-";
const CACHE = PREFIX + BUILD;
const COMPLETE = "saved-everything"; // in the cache once every file of this build is saved

const WAIT_MS = 3000;       // how long to wait for the network when there is a saved copy
const SLOW_MS = 30000;      // after such a wait, use saved copies at once for this long
const FILE_MS = 60000;      // give up on one file after this long
const SAVE_AT_ONCE = 2;     // few at a time, so saving does not slow down the page being read

// Without these no page opens, so an update that misses one of them is not used.
const SHELL = [
  "./",
  "exam.html",
  "study/chapter.html",
  "study/practice.html",
  "study/past.html",
  "css/fonts.css?v=__BUILD__",
  "css/tokens.css?v=__BUILD__",
  "css/style.css?v=__BUILD__",
  "js/common.js?v=__BUILD__",
  "js/app.js?v=__BUILD__",
  "js/exam.js?v=__BUILD__",
  "js/grading.js?v=__BUILD__",
  "js/syntax.js?v=__BUILD__",
  "js/visits.js?v=__BUILD__",
  "study/study.css?v=__BUILD__",
  "study/core.js?v=__BUILD__",
  "study/study.js?v=__BUILD__",
  "study/practice.js?v=__BUILD__",
  "study/past.js?v=__BUILD__",
  "data/manifest.json",
  "data/study/index.json",
  "favicon.svg?v=__BUILD__",
  "favicon.png?v=__BUILD__",
  "manifest.webmanifest?v=__BUILD__",
];
const PAGES = SHELL.filter((file) => /(?:\/|\.html)$/.test(file));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- Saving ----

async function saveFile(cache, file) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), FILE_MS);
  try {
    // "no-cache" asks the server for the current version, so an update never saves an old page.
    const response = await fetch(new Request(file, { cache: "no-cache" }), { signal: stop.signal });
    if (response.status !== 200) throw new Error(`${file}: ${response.status}`);
    await cache.put(file, response);
  } finally {
    clearTimeout(timer);
  }
}

// Saves the files and returns how many failed. One failure does not stop the others.
async function saveFiles(cache, files) {
  const queue = [...files];
  let failed = 0;
  await Promise.all(Array.from({ length: SAVE_AT_ONCE }, async () => {
    while (queue.length) await saveFile(cache, queue.shift()).catch(() => { failed += 1; });
  }));
  return failed;
}

async function saveShell() {
  const cache = await caches.open(CACHE);
  if (await saveFiles(cache, SHELL)) throw new Error("The new version could not be saved yet.");
  // A page of another version asks for scripts that this copy does not have.
  for (const page of PAGES) {
    if (!(await (await cache.match(page)).text()).includes(BUILD)) throw new Error(`${page} is from another version.`);
  }
}

const readJson = async (cache, file) => (await cache.match(file)).json();

async function missing(cache, files) {
  const saved = await Promise.all(files.map((file) => cache.match(file)));
  return files.filter((_, i) => !saved[i]);
}

// Saves every lesson, past exam question, exam and exam picture that is not saved yet. If the connection drops,
// the next page that opens goes on from there.
async function saveRest() {
  const cache = await caches.open(CACHE);
  if (await cache.match(COMPLETE)) return;
  const [{ exams }, { courses }] = [await readJson(cache, "data/manifest.json"), await readJson(cache, "data/study/index.json")];
  const chapterFile = (folder, c, ch) => `data/${folder}/${c.code.toLowerCase()}/ch${String(ch.chapter).padStart(2, "0")}.json`;
  const lessons = courses.flatMap((c) => [...c.chapters.map((ch) => chapterFile("study", c, ch)), ...(c.past ?? []).map((ch) => chapterFile("past", c, ch))]);
  const examFiles = exams.map((exam) => `data/exams/${exam.id}.json`);
  let failed = await saveFiles(cache, await missing(cache, [...lessons, ...examFiles]));
  const saved = (await Promise.all(examFiles.map((file) => cache.match(file)))).filter(Boolean);
  const questions = (await Promise.all(saved.map((response) => response.json()))).flatMap((exam) => exam.questions);
  const images = new Set(questions.flatMap((q) => (q.image ? [`data/exam-images/${q.image.src}`] : [])));
  failed += await saveFiles(cache, await missing(cache, [...images]));
  if (!failed) await cache.put(COMPLETE, new Response("yes"));
}

async function deleteOldCopies() {
  if (!(await (await caches.open(CACHE)).match(COMPLETE))) return;
  const keys = await caches.keys();
  await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
}

let filling = null; // one at a time
function fillGaps() {
  filling ??= saveRest().then(deleteOldCopies).catch(() => {}).finally(() => { filling = null; });
  return filling;
}

self.addEventListener("install", (event) => {
  // A failed shell fails the install: the browser keeps the old version and tries again later.
  event.waitUntil(saveShell().then(() => saveRest().catch(() => {})).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(deleteOldCopies().then(() => self.clients.claim()));
});

// ---- Answering ----

let slowUntil = 0;

// The saved copy of a request, from this version first and then from an older one.
// GitHub Pages serves /exam from exam.html, so an address without an extension means that file.
async function savedCopy(request, url) {
  const names = [request, url.pathname];
  if (!/\.[^/]+$/.test(url.pathname) && !url.pathname.endsWith("/")) names.push(`${url.pathname}.html`);
  const current = await caches.open(CACHE);
  for (const store of [current, caches]) {
    for (const name of names) {
      const hit = await store.match(name);
      if (hit) return hit;
    }
  }
  return undefined;
}

async function fromNetwork(event, whole) {
  const { request } = event;
  const isPage = request.mode === "navigate";
  // The browser may keep a page for 10 minutes. Ask the server, so an update shows at once.
  const response = await (isPage ? fetch(request, { cache: "no-cache" }) : fetch(request));
  // Pages are not saved here: this build's pages are saved already, and a page of a newer build
  // would ask for scripts that this copy does not have.
  if (!isPage && response.status === 200 && response.type === "basic") {
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {}));
  }
  if (whole) await response.clone().arrayBuffer(); // on a weak signal the first bytes may come long before the rest
  return response;
}

async function answer(event, url) {
  const saved = await savedCopy(event.request, url);
  if (saved && url.searchParams.has("v")) return saved; // a file with a build stamp never changes
  const fresh = fromNetwork(event, Boolean(saved));
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  const slow = Date.now() < slowUntil;
  const response = await Promise.race([
    fresh.then((r) => (r.status >= 500 ? saved : r), () => saved),
    wait(slow ? 0 : WAIT_MS),
  ]);
  if (response) return response;
  if (!slow) slowUntil = Date.now() + SLOW_MS;
  return saved;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const answered = answer(event, url);
  event.respondWith(answered);
  if (request.mode === "navigate") event.waitUntil(answered.then(fillGaps, () => {}));
});
