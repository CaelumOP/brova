// Brova practice builder: pick one or more chapters of a course and answer a shuffled
// mix of their questions. Loads data/study/<course>/chNN.json for the chapters picked.
// Builds HTML strings like study.js: every string is escaped with esc() (see docs/designs/study.md).
"use strict";
(() => {
const { esc, pad, mix, grade, toQ, getJson, loadState, saveState, makeQuiz, crumbHTML } = window.BrovaStudy;
const COURSE_RE = /^[a-z]{2,5}[0-9]{3,5}$/;
const root = document.documentElement, main = document.getElementById("main");
const SIZES = [10, 20, 30, 0]; // 0 = every question

function fail(title, detail) {
  main.innerHTML = `<div class="err"><h2>${esc(title)}</h2>${detail ? `<p>${esc(detail)}</p>` : ""}<p><a href="../">Back to Brova</a></p></div>`;
}

async function start() {
  const course = (new URLSearchParams(location.search).get("course") || "").toLowerCase();
  if (!COURSE_RE.test(course)) { fail("Invalid practice link"); return; }
  let index;
  try { index = await getJson("../data/study/index.json"); } catch (e) { fail("Could not load the chapter list", e.message); return; }
  const found = index.courses.find(c => c.code.toLowerCase() === course);
  // Quiz-prep pages (with a label) reuse slides from numbered chapters, so the builder leaves them out.
  const info = found && { ...found, chapters: found.chapters.filter(ch => !ch.label) };
  if (!info || !info.chapters.length) { fail("No chapters to practise yet", "This course has no study chapters on Brova yet."); return; }
  try { run(info, course); } catch (e) { console.error(e); fail("The practice page could not be displayed", String(e && e.message || e)); }
}

function run(info, course) {
const courseLink = `../?${new URLSearchParams({ course: info.code })}`;
document.querySelector(".top .home").href = courseLink;
document.getElementById("ttl").textContent = `Practice · ${info.code}`;
document.title = `Practice · ${info.code} ${info.name.en} · Brova`;
root.style.setProperty("--c", "var(--acc)");
const CHS = info.chapters.map(ch => ch.chapter);
const chInfo = n => info.chapters.find(c => c.chapter === n);

const KEY = `brova-practice:${course}`;
const st = loadState(KEY);
for (const k of ["a", "ord"]) if (!st[k] || typeof st[k] !== "object" || Array.isArray(st[k])) st[k] = {};
if (!Array.isArray(st.sel)) st.sel = [];
st.sel = st.sel.filter(n => CHS.includes(n));
if (typeof st.checks !== "boolean") st.checks = false;
if (!SIZES.includes(st.size)) st.size = 20;
if (!Array.isArray(st.round)) st.round = null;
const save = () => saveState(KEY, st);

/* question ids are "chN-qK" (quiz) or "chN-sK" (a section's quick check) */
const Q = {}, QCH = {}, QKIND = {}, loaded = {};
async function loadChapters(ns) {
  const need = ns.filter(n => !loaded[n]);
  const files = await Promise.all(need.map(n => getJson(`../data/study/${course}/ch${pad(n)}.json`)));
  files.forEach((D, i) => { const n = need[i]; loaded[n] = { quiz: [], checks: [] };
    for (const s of D.sections) { const id = `ch${n}-${s.id}`; Q[id] = toQ(s.check); QCH[id] = n; QKIND[id] = "quick check"; loaded[n].checks.push(id); }
    for (const q of D.quiz) { const id = `ch${n}-${q.id}`; Q[id] = toQ(q); QCH[id] = n; QKIND[id] = "quiz"; loaded[n].quiz.push(id); } });
}
const { ensureOrders, qHTML } = makeQuiz({ st, Q: id => Q[id], save });

const poolSize = (sel, checks) => sel.reduce((t, n) => { const c = chInfo(n); return t + c.questions - (checks ? 0 : c.sections); }, 0);

/* Draw `size` questions spread evenly across the picked chapters, then shuffle them together. */
function draw(sel, checks, size) {
  const pools = sel.map(n => mix([...loaded[n].quiz, ...(checks ? loaded[n].checks : [])]));
  const total = pools.reduce((t, p) => t + p.length, 0), want = size ? Math.min(size, total) : total, out = [];
  for (let i = 0; out.length < want; i++) for (const p of mix(pools)) { if (i < p.length && out.length < want) out.push(p[i]); }
  return mix(out);
}
function newRound(ids) { st.round = ids; st.a = {}; st.ord = {}; save(); ensureOrders(ids); }

/* ---------- builder ---------- */
function crumb(here) { return crumbHTML(courseLink, `${info.code} ${info.name.en}`, here); }
function sizeLabel(s) { return s ? String(s) : "All"; }
function summaryText() {
  if (!st.sel.length) return "Pick at least one chapter.";
  const avail = poolSize(st.sel, st.checks), n = st.size ? Math.min(st.size, avail) : avail;
  return `${n} question${n === 1 ? "" : "s"} from ${st.sel.length === 1 ? "chapter " + st.sel[0] : st.sel.length + " chapters"} (${avail} available).`;
}
function builderView() {
  return `${crumb("Practice")}<h1>Practice questions</h1>
  <p class="meta">Pick the chapters you want and get one shuffled round mixing their questions. Every wrong answer tells you why it's wrong.</p>
  <fieldset class="picks"><legend class="label">Chapters</legend>
  <div class="row pickall"><button class="btn ghost sm" type="button" data-all>Select all</button><button class="btn ghost sm" type="button" data-none>Clear</button></div>
  ${info.chapters.map(ch => `<label class="pick" style="--c:var(--k${ch.chapter % 4})"><input type="checkbox" data-ch="${ch.chapter}"${st.sel.includes(ch.chapter) ? " checked" : ""}><span class="num">${ch.chapter}</span><span class="body"><span class="t">${esc(ch.title)}</span><span class="m">${ch.questions - ch.sections} quiz questions · ${ch.sections} quick checks</span></span></label>`).join("")}
  </fieldset>
  <div class="opts2"><div><div class="label" id="szl">How many questions</div><div class="sizes" role="group" aria-labelledby="szl">${SIZES.map(s => `<button type="button" data-size="${s}" aria-pressed="${st.size === s}">${sizeLabel(s)}</button>`).join("")}</div></div>
  <label class="tog"><input type="checkbox" id="checks"${st.checks ? " checked" : ""}> Include the quick checks from each section</label></div>
  <div class="result go"><p class="score" id="sum" aria-live="polite">${esc(summaryText())}</p><button class="btn fill" type="button" data-go${st.sel.length ? "" : " disabled"}>Start practising</button></div>`;
}
function refreshBuilder() { const s = document.getElementById("sum"), g = main.querySelector("[data-go]"); if (s) s.textContent = summaryText(); if (g) g.disabled = !st.sel.length;
  main.querySelectorAll("[data-ch]").forEach(b => { b.checked = st.sel.includes(+b.dataset.ch); });
  main.querySelectorAll("[data-size]").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.size === st.size))); }

/* ---------- round ---------- */
function stats() { const ids = st.round, d = ids.filter(i => st.a[i]); return { n: ids.length, done: d.length, ok: d.filter(i => st.a[i].ok).length }; }
function progText(s) { return `${s.ok} of ${s.done} correct · ${s.n - s.done} left`; }
function roundChapters() { return [...new Set(st.round.map(id => QCH[id]))].sort((a, b) => a - b); }
function roundView() {
  const s = stats(), chs = roundChapters();
  return `${crumb("Practice")}<h1>Practice round</h1><p class="meta">${chs.length === 1 ? "Chapter" : "Chapters"} ${chs.join(", ")} · ${s.n} questions, shuffled. Your answers are saved in this browser, so you can leave and come back.</p>
  <div class="prog"><i id="rprog" style="width:${s.done / s.n * 100}%"></i></div><p class="score" id="rscore">${progText(s)}</p>
  ${st.round.map((id, i) => `<div class="pq" style="--c:var(--k${QCH[id] % 4})"><div class="label rlab"><span class="qn">${i + 1}</span> Chapter ${QCH[id]} · ${QKIND[id]}</div>${qHTML(id)}</div>`).join("")}
  <div class="result" id="rres">${resultHTML()}</div>`;
}
function resultHTML() {
  const s = stats(), again = `<button class="btn" type="button" data-again>New round, same chapters</button><button class="btn ghost" type="button" data-change>Change chapters</button>`;
  if (s.done < s.n) return `<p class="score">Answer all ${s.n} to see your result.</p><div class="row">${again}</div>`;
  const miss = st.round.filter(i => !st.a[i].ok).length;
  const per = roundChapters().map(n => { const ids = st.round.filter(i => QCH[i] === n), ok = ids.filter(i => st.a[i].ok).length;
    return `<li style="--c:var(--k${n % 4})"><span class="t">Ch ${n} · ${esc(chInfo(n).short || chInfo(n).title)}</span><span class="bar"><i style="width:${ok / ids.length * 100}%"></i></span><span class="v">${ok}/${ids.length}</span></li>`; }).join("");
  return `<h2>${s.ok} / ${s.n}</h2><p>${miss ? `You missed ${miss}. Retry just those, or start a fresh round.` : "Perfect round. Nice."}</p>
  ${roundChapters().length > 1 ? `<ul class="per">${per}</ul>` : ""}
  <div class="row">${miss ? `<button class="btn fill" type="button" data-retry>Retry the ${miss} I missed</button>` : ""}${again}</div>`;
}
function refreshQ(id) { const q = document.getElementById("q-" + id); if (q) q.outerHTML = qHTML(id);
  const s = stats(); document.getElementById("rprog").style.width = s.done / s.n * 100 + "%"; document.getElementById("rscore").textContent = progText(s);
  document.getElementById("rres").innerHTML = resultHTML();
  const f = document.querySelector(`#q-${id} .fb`); if (f) f.focus({ preventScroll: true }); }
function answer(id, rec) { st.a[id] = rec; save(); refreshQ(id); }

async function render() {
  if (st.round) {
    try { await loadChapters(roundChapters0()); } catch (e) { fail("Could not load these chapters", e.message); return; }
    st.round = st.round.filter(id => Q[id]);
    if (!st.round.length) { st.round = null; save(); }
  }
  if (st.round) { ensureOrders(st.round); main.innerHTML = roundView(); } else main.innerHTML = builderView();
}
/* chapter numbers named in saved ids, before the chapters are loaded */
function roundChapters0() { return [...new Set(st.round.map(id => +(/^ch(\d+)-/.exec(id) || [])[1]).filter(n => CHS.includes(n)))]; }

document.addEventListener("change", e => {
  const c = e.target.closest("[data-ch]"); if (c) { const n = +c.dataset.ch; st.sel = c.checked ? [...new Set([...st.sel, n])].sort((a, b) => a - b) : st.sel.filter(x => x !== n); save(); refreshBuilder(); return; }
  if (e.target.id === "checks") { st.checks = e.target.checked; save(); refreshBuilder(); }
});
document.addEventListener("click", async e => {
  if (e.target.closest("[data-all]")) { st.sel = [...CHS]; save(); refreshBuilder(); return; }
  if (e.target.closest("[data-none]")) { st.sel = []; save(); refreshBuilder(); return; }
  const sz = e.target.closest("[data-size]"); if (sz) { st.size = +sz.dataset.size; save(); refreshBuilder(); return; }
  const go = e.target.closest("[data-go]"), ag = e.target.closest("[data-again]");
  if ((go && !go.disabled) || ag) {
    const sel = ag ? roundChapters() : st.sel; if (!sel.length) return;
    (go || ag).disabled = true;
    try { await loadChapters(sel); } catch (err) { fail("Could not load these chapters", err.message); return; }
    newRound(draw(sel, st.checks, st.size)); main.innerHTML = roundView(); scrollTo(0, 0); return; }
  if (e.target.closest("[data-retry]")) { newRound(mix(st.round.filter(i => st.a[i] && !st.a[i].ok))); main.innerHTML = roundView(); scrollTo(0, 0); return; }
  if (e.target.closest("[data-change]")) { if (st.round) st.sel = roundChapters(); st.round = null; st.a = {}; st.ord = {}; save(); main.innerHTML = builderView(); scrollTo(0, 0); return; }
  const o = e.target.closest(".opt"); if (o && !o.disabled) { const oi = +o.dataset.o; answer(o.dataset.q, { p: oi, ok: oi === 0 }); return; }
  const sh = e.target.closest("[data-show]"); if (sh) { answer(sh.dataset.show, { v: "", ok: false }); return; }
});
document.addEventListener("submit", e => { const f = e.target.closest("[data-ty]"); if (!f) return; e.preventDefault(); const id = f.dataset.ty, v = f.v.value.trim(); if (!v) { f.v.focus(); return; }
  const gr = grade(Q[id], v); answer(id, gr.near ? { v, ok: true, near: gr.near } : { v, ok: gr.ok }); });
render();
}

start();
})();
