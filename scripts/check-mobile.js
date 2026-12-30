// Opens every page of the built site (_site/) at phone widths in a headless browser and fails
// if text is laid out badly on a small screen (docs/designs/study.md, "Text on small screens"):
//   1. the page scrolls sideways;
//   2. something runs past the screen edge and is cut off (outside a box that scrolls);
//   3. a concept-map row leaves its last term alone on a line, with no words before it;
//   4. a link on the page goes to a page that does not exist, or names a .html file
//      (links use clean addresses like exam?id=… and ./?course=…, as GitHub Pages serves them).
// Run `npm run build` first. Usage: node scripts/check-mobile.js [width ...]  (default 320 360 414)
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const SITE = path.resolve("_site");
const WIDTHS = process.argv.slice(2).map(Number).filter(Boolean);
if (!WIDTHS.length) WIDTHS.push(320, 360, 414);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

let chromium;
try { ({ chromium } = await import("playwright")); } catch {
  console.error("check-mobile needs Playwright: npm ci, then npx playwright install chromium");
  process.exit(2);
}

// Serves _site/ the way GitHub Pages does: a folder serves its index.html, and an address
// with no extension serves the .html file of that name (/exam serves exam.html).
const server = createServer(async (req, res) => {
  let file = path.join(SITE, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(SITE)) { res.writeHead(403).end(); return; }
  if (req.url.split("?")[0].endsWith("/")) file = path.join(file, "index.html");
  else if (!path.extname(file)) file += ".html";
  let body;
  try { body = await readFile(file); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" }).end(body);
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

const pages = [""];
for (const c of JSON.parse(await readFile(path.join(SITE, "data", "manifest.json"), "utf8")).courses) pages.push(`?course=${c.code}`);
for (const f of await readdir(path.join(SITE, "data", "exams")).catch(() => [])) if (f.endsWith(".json")) pages.push(`exam?id=${f.slice(0, -5)}`);
const index = JSON.parse(await readFile(path.join(SITE, "data", "study", "index.json"), "utf8"));
for (const c of index.courses) {
  if (c.chapters.length) pages.push(`study/practice?course=${c.code.toLowerCase()}`);
}
for (const c of index.courses) for (const ch of c.chapters) {
  const u = `study/chapter?${new URLSearchParams({ course: c.code.toLowerCase(), ch: String(ch.chapter) })}`;
  pages.push(u, `${u}#rules`, `${u}#review`, `${u}#glossary`);
  if (c.studyLayout === "steps") { // one section at a time: each one has its own address, and #big is an old one
    const { sections } = JSON.parse(await readFile(path.join(SITE, "data", "study", c.code.toLowerCase(), `ch${String(ch.chapter).padStart(2, "0")}.json`), "utf8"));
    pages.push(`${u}#big`, ...[...sections.slice(1).map(s => s.id), "quiz"].map(id => `${u}#ch${ch.chapter}-${id}`));
  }
}
for (const c of index.courses) for (const { chapter } of c.past ?? []) { // each past exam question has its own address
  const { topics } = JSON.parse(await readFile(path.join(SITE, "data", "past", c.code.toLowerCase(), `ch${String(chapter).padStart(2, "0")}.json`), "utf8"));
  const u = `study/past?${new URLSearchParams({ course: c.code.toLowerCase(), ch: String(chapter) })}`;
  pages.push(u, `${u}#about`, `${u}#result`, ...topics.flatMap(t => t.questions).map(q => `${u}#${q.id}`));
}
// Old links with .html, as people may have bookmarked them: the page tidies the address.
pages.push("index.html", "exam.html?id=x", `study/chapter.html?course=${index.courses[0].code.toLowerCase()}&ch=${index.courses[0].chapters[0]?.chapter ?? 1}`);

const problems = [];
const linkStatus = new Map(); // address -> HTTP status, so each link is fetched once
const browser = await chromium.launch();
try {
  for (const width of WIDTHS) {
    const page = await (await browser.newContext({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true })).newPage();
    for (const url of pages) {
      const [p, hash] = url.split("#");
      await page.goto(base + p);
      if (hash) await page.evaluate(h => { location.hash = h; }, hash);
      await page.waitForFunction(() => !/Loading…/.test(document.getElementById("main")?.textContent || ""));
      await page.waitForTimeout(50);
      const found = await page.evaluate(() => {
        const out = new Set(), W = document.documentElement.clientWidth;
        const label = el => `<${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? ` class="${el.className}"` : ""}> "${el.textContent.trim().replace(/\s+/g, " ").slice(0, 60)}"`;
        const inScroller = el => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) return true; return false; };
        const look = () => {
          document.querySelectorAll(".cue").forEach(c => c.classList.add("open"));
          if (document.documentElement.scrollWidth > W) out.add(`page is ${document.documentElement.scrollWidth}px wide`);
          const seen = new Set();
          for (const el of document.querySelectorAll("body *")) {
            const r = el.getBoundingClientRect();
            if (!r.width || r.right <= W + 1 || inScroller(el) || getComputedStyle(el).position === "fixed") continue;
            if (![...seen].some(s => s.contains(el))) { seen.add(el); out.add(`cut off at the screen edge: ${label(el)}`); }
          }
          for (const row of document.querySelectorAll(".crow")) {
            const terms = row.querySelectorAll(".term"), rel = row.querySelector("i");
            if (!rel || !terms.length) continue;
            const last = terms[terms.length - 1].getBoundingClientRect(), relRects = rel.getClientRects();
            if (last.top >= relRects[relRects.length - 1].bottom - 1) out.add(`last term alone on its line: ${label(row)}`);
          }
        };
        look();
        for (;;) { // the practice of a section, one piece after the other, with every step of a trace or an example shown
          const more = document.querySelector("[data-practice]"); more?.click();
          if (more?.getAttribute("aria-expanded") !== "true") break;
          document.querySelector("#practice :is([data-trall],[data-exall])")?.click();
          look();
        }
        const past = document.querySelector(".past :is(.opt:not(:disabled), [data-solve])"); // a past question, then its answer
        if (past) { past.click(); look(); }
        return [...out];
      });
      for (const f of found) problems.push(`${width}px ${url}: ${f}`);
      if (width === WIDTHS[0]) {
        if (/\.html$/.test(new URL(page.url()).pathname)) problems.push(`${url}: the address still shows .html`);
        const links = await page.evaluate(() => [...document.querySelectorAll("a[href]")].map(a => [a.getAttribute("href"), a.href]));
        for (const [written, href] of links) {
          if (!href.startsWith(base)) continue;
          if (/\.html(?:[?#]|$)/.test(written)) problems.push(`${url}: link names a .html file: ${written}`);
          const target = href.split("#")[0];
          if (!linkStatus.has(target)) linkStatus.set(target, (await fetch(target)).status);
          if (linkStatus.get(target) !== 200) problems.push(`${url}: broken link (${linkStatus.get(target)}): ${written}`);
        }
      }
    }
    await page.context().close();
  }
} finally {
  await browser.close();
  server.close();
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} problem(s). Layout: see docs/designs/study.md, "Text on small screens".`);
  process.exit(1);
}
console.log(`Phone layout and links OK: ${pages.length} pages at ${WIDTHS.join(", ")}px, ${linkStatus.size} link targets.`);
