// Brova offline service worker: network-first with cache fallback for same-origin GETs.
const CACHE = "brova-cache-__BUILD__";

const SHELL = [
  "./",
  "exam.html",
  "study/chapter.html",
  "study/practice.html",
  "css/fonts.css?v=__BUILD__",
  "css/tokens.css?v=__BUILD__",
  "css/style.css?v=__BUILD__",
  "js/common.js?v=__BUILD__",
  "js/app.js?v=__BUILD__",
  "js/exam.js?v=__BUILD__",
  "js/grading.js?v=__BUILD__",
  "js/syntax.js?v=__BUILD__",
  "study/study.css?v=__BUILD__",
  "study/core.js?v=__BUILD__",
  "study/study.js?v=__BUILD__",
  "study/practice.js?v=__BUILD__",
  "data/manifest.json",
  "data/study/index.json",
  "favicon.svg?v=__BUILD__",
  "favicon.png?v=__BUILD__",
  "manifest.webmanifest?v=__BUILD__",
];

// The exams listed in the manifest and their pictures, so they open offline without being opened online first.
async function cacheExams(cache) {
  const { exams } = await (await cache.match("data/manifest.json")).json();
  const files = exams.map((exam) => `data/exams/${exam.id}.json`);
  await cache.addAll(files);
  const loaded = await Promise.all(files.map(async (file) => (await cache.match(file)).json()));
  const images = loaded.flatMap((exam) => exam.questions).flatMap((q) => (q.image ? [`data/exam-images/${q.image.src}`] : []));
  await cache.addAll([...new Set(images)]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL).then(() => cacheExams(cache))).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("brova-cache-") && k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const hit = (await caches.match(req)) || (await caches.match(url.pathname));
        if (hit) return hit;
        if (!/\.[^/]+$/.test(url.pathname) && !url.pathname.endsWith("/")) {
          const htmlHit = await caches.match(`${url.pathname}.html`);
          if (htmlHit) return htmlHit;
        }
        return undefined;
      }),
  );
});
