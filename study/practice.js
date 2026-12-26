// Brova practice builder: pick chapters for a shuffled round, OR open with
// ?course=CODE&mode=missed for a unified course-wide review of every missed question.
"use strict";
(() => {
const { esc, pad, mix, grade, toQ, getJson, loadState, saveState, recordVisit, addedHidden, setAddedHidden, makeQuiz, crumbHTML, srsRecord, srsDueForCourse } = window.BrovaStudy;
const COURSE_RE = /^[a-z]{2,5}[0-9]{3,5}$/;
const root = document.documentElement, main = document.getElementById("main");
const SIZES = [10, 20, 30, 0];

function fail(title, detail) {
  main.innerHTML = `<div class="err"><h2>${esc(title)}</h2>${detail ? `<p>${esc(detail)}</p>` : ""}<p><a href="../">Back to Brova</a></p></div>`;
}

async function start() {
  const params = new URLSearchParams(location.search);
  const course = (params.get("course") || "").toLowerCase();
  const mode = params.get("mode") || "";
  if (!COURSE_RE.test(course)) { fail("Invalid practice link"); return; }
  let index;
  try { index = await getJson("../data/study/index.json"); } catch (e) { fail("Could not load the chapter list", e.message); return; }
  const found = index.courses.find(c => c.code.toLowerCase() === course);
  const info = found && { ...found, chapters: found.chapters.filter(ch => !ch.label) };
  if (!info || !info.chapters.length) { fail("No chapters to practise yet", "This course has no study chapters on Brova yet."); return; }
  try { run(info, course, mode, params); } catch (e) { console.error(e); fail("The practice page could not be displayed", String(e && e.message || e)); }
}

function run(info, course, mode, params) {
const asOfRaw = params.get("asOf");
const asOf = asOfRaw && /^\d{4}-\d{2}-\d{2}$/.test(asOfRaw) && !Number.isNaN(Date.parse(`${asOfRaw}T00:00:00+03:00`)) ? asOfRaw : "";
const nowMs = asOf ? Date.parse(`${asOf}T00:00:00+03:00`) : Date.now();
const isArchived = Boolean(info.archivedAt && nowMs >= info.archivedAt);
const courseQs = new URLSearchParams({ course: info.code });
if (asOf) courseQs.set("asOf", asOf);
const courseLink = `../?${courseQs}`;
document.querySelector(".top .home").href = courseLink;
document.getElementById("ttl").textContent = mode === "due" ? `Due for review · ${info.code}` : mode === "missed" ? `Review missed · ${info.code}` : `Practice · ${info.code}`;
document.title = `${mode === "due" ? "Due for review" : mode === "missed" ? "Review missed" : "Practice"} · ${info.code} ${info.name.en} · Brova`;
root.style.setProperty("--c", "var(--acc)");
const CHS = info.chapters.map(ch => ch.chapter);
const FINAL_CHS = !isArchived && Array.isArray(info.finalChapters) ? info.finalChapters.filter(n => CHS.includes(n)) : [];
const FINAL_SET = FINAL_CHS.length ? new Set(FINAL_CHS) : null;
const chInfo = n => info.chapters.find(c => c.chapter === n);

recordVisit({
  url: `study/practice?course=${encodeURIComponent(course)}${mode === "due" ? "&mode=due" : mode === "missed" ? "&mode=missed" : ""}`,
  title: mode === "due" ? "Due for review" : mode === "missed" ? "Review missed questions" : "Practice round",
  course: info.code,
  meta: `${CHS.length} chapters`,
});

const KEY = `brova-practice:${course}`;
const st = loadState(KEY);
for (const k of ["a", "ord"]) if (!st[k] || typeof st[k] !== "object" || Array.isArray(st[k])) st[k] = {};
if (!Array.isArray(st.sel)) st.sel = [];
st.sel = st.sel.filter(n => CHS.includes(n));
if (typeof st.checks !== "boolean") st.checks = false;
if (typeof st.recall !== "boolean") st.recall = false;
if (!SIZES.includes(st.size)) st.size = 20;
if (!Array.isArray(st.round)) st.round = null;
if (!st.kept || typeof st.kept !== "object" || !Array.isArray(st.kept.round)) delete st.kept;
const save = () => saveState(KEY, st);

/* Material added from another section: ADDED has the ids of its questions. The reader mixes it in,
   practises only that, or leaves it out. "Left out" is the same choice as the hide button in the
   chapters. A round already drawn keeps its questions. */
const addedInfo = (info.chapters.find(ch => ch.added) || {}).added;
const ADDED = new Set(info.chapters.flatMap(ch => ch.added ? ch.added.ids : []));
const ADDED_MODES = [["in", "Mixed in"], ["only", "Only these"], ["out", "Left out"]];
const addedMode = () => !addedInfo ? "in" : addedHidden(course) ? "out" : st.only ? "only" : "in";
const shown = id => !ADDED.has(id) || addedMode() !== "out";
const inRound = id => shown(id) && (addedMode() !== "only" || ADDED.has(id));
function counts(ch) { const ids = ch.added ? ch.added.ids : [], checks = ids.filter(id => /-s\d+$/.test(id)).length, quiz = ids.length - checks, m = addedMode();
  return m === "only" ? { checks, quiz } : m === "out" ? { checks: ch.sections - checks, quiz: ch.questions - ch.sections - quiz } : { checks: ch.sections, quiz: ch.questions - ch.sections }; }

const Q = {}, QCH = {}, QKIND = {}, QORIG = {}, QFROM = {}, loaded = {};
async function loadChapters(ns) {
  const need = ns.filter(n => !loaded[n]);
  const files = await Promise.all(need.map(n => getJson(`../data/study/${course}/ch${pad(n)}.json`)));
  files.forEach((D, i) => { const n = need[i]; loaded[n] = { quiz: [], checks: [] };
    for (const s of D.sections) { const id = `ch${n}-${s.id}`; Q[id] = toQ(s.check); QCH[id] = n; QKIND[id] = "quick check"; QORIG[id] = id; QFROM[id] = s.from; loaded[n].checks.push(id); }
    for (const q of D.quiz) { const id = `ch${n}-${q.id}`; Q[id] = toQ(q); QCH[id] = n; QKIND[id] = "quiz"; QORIG[id] = id; QFROM[id] = q.from; loaded[n].quiz.push(id); } });
}
const { ensureOrders, qHTML, revealOpts } = makeQuiz({
  st, Q: id => Q[id], save,
  isRecall: () => Boolean(st.recall),
});

function collectCourseMissed() {
  const list = [];
  for (const ch of info.chapters) {
    const chKey = `brova-study:${course}:ch${pad(ch.chapter)}`;
    const cst = loadState(chKey);
    const ans = cst.a && typeof cst.a === "object" ? cst.a : {};
    const fx = cst.fx && typeof cst.fx === "object" ? cst.fx : {};
    for (const [qid, rec] of Object.entries(ans)) {
      if (qid.startsWith("r-") || !shown(qid)) continue;
      if (rec && !rec.ok && !fx[qid]) list.push({ ch: ch.chapter, id: qid });
    }
  }
  return list;
}

function markChapterFixed(origId) {
  const m = /^ch(\d+)-/.exec(origId);
  if (!m) return;
  const chKey = `brova-study:${course}:ch${pad(+m[1])}`;
  const cst = loadState(chKey);
  if (!cst.fx || typeof cst.fx !== "object") cst.fx = {};
  cst.fx[origId] = 1;
  saveState(chKey, cst);
}

const poolSize = (sel, checks) => sel.reduce((t, n) => { const c = counts(chInfo(n)); return t + c.quiz + (checks ? c.checks : 0); }, 0);
const dueCards = () => srsDueForCourse(course, CHS).filter(m => shown(m.id));

function draw(sel, checks, size) {
  const pools = sel.map(n => mix([...loaded[n].quiz, ...(checks ? loaded[n].checks : [])].filter(inRound)));
  const total = pools.reduce((t, p) => t + p.length, 0), want = size ? Math.min(size, total) : total, out = [];
  for (let i = 0; out.length < want; i++) for (const p of mix(pools)) { if (i < p.length && out.length < want) out.push(p[i]); }
  return mix(out);
}
/* A review round (due or missed) takes the place of the practice round on screen. The practice
   round waits in st.kept, and the practice page brings it back. */
const isReview = () => st.isMissed || st.roundMode === "due" || st.roundMode === "missed";
function keepPractice() { if (st.round && !isReview()) st.kept = { round: st.round, a: st.a, ord: st.ord }; }
function clearRound() { st.round = null; st.roundMode = ""; st.isMissed = false; st.a = {}; st.ord = {}; save(); }
function restorePractice() { if (!st.kept || (st.round && !isReview())) return;
  const k = st.kept; delete st.kept; clearRound(); st.round = k.round; st.a = k.a || {}; st.ord = k.ord || {}; save(); }
function newRound(ids, roundMode = "") { if (roundMode) keepPractice(); else delete st.kept; st.round = ids; st.roundMode = roundMode; st.isMissed = roundMode === "missed"; st.a = {}; st.ord = {}; save(); ensureOrders(ids); }

function crumb(here) { return crumbHTML(courseLink, `${info.code} ${info.name.en}`, here); }
function sizeLabel(s) { return s ? String(s) : "All"; }
function summaryText() {
  if (!st.sel.length) return "Pick at least one chapter";
  if (!poolSize(st.sel, st.checks)) return `Nothing from the ${addedInfo.name} in ${st.sel.length === 1 ? "this chapter" : "these chapters"}`;
  const avail = poolSize(st.sel, st.checks), n = st.size ? Math.min(st.size, avail) : avail;
  return `${n} question${n === 1 ? "" : "s"} from ${st.sel.length === 1 ? "chapter " + st.sel[0] : st.sel.length + " chapters"} (${avail} available).`;
}
function pickMeta(ch) { const { quiz, checks } = counts(ch); return quiz + checks ? `${quiz} quiz questions · ${checks} quick checks` : `Nothing from the ${esc(addedInfo.name)}`; }
function builderView() {
  const dueList = dueCards();
  const dueCard = dueList.length
    ? `<div class="result missed-banner"><div><strong>${dueList.length} card${dueList.length === 1 ? "" : "s"} due for review</strong><p class="score">Spaced repetition queue — right answers step up 1d → 3d → 7d → 14d</p></div><button class="btn fill" type="button" data-start-due>Review due (${dueList.length})</button></div>`
    : "";
  const missedList = collectCourseMissed();
  const missedCard = !dueList.length && missedList.length
    ? `<div class="result missed-banner"><div><strong>${missedList.length} missed question${missedList.length === 1 ? "" : "s"} across chapters</strong><p class="score">Answer one right to clear it from your chapter review list</p></div><button class="btn fill" type="button" data-start-missed>Review missed (${missedList.length})</button></div>`
    : "";
  return `${crumb("Practice")}<h1>Practice questions</h1>
  <p class="meta">Pick the chapters you want and get one shuffled round mixing their questions. Every wrong answer tells you why it's wrong.</p>
  ${dueCard}${missedCard}
  <fieldset class="picks"><legend class="label">Chapters</legend>
  <div class="row pickall">${FINAL_SET ? `<button class="btn ghost sm" type="button" data-final>Select final (${FINAL_CHS.length})</button>` : ""}<button class="btn ghost sm" type="button" data-all>Select all</button><button class="btn ghost sm" type="button" data-none>Clear</button></div>
  ${info.chapters.map(ch => `<label class="pick" style="--c:var(--k${ch.chapter % 4})"><input type="checkbox" data-ch="${ch.chapter}"${st.sel.includes(ch.chapter) ? " checked" : ""}><span class="num">${ch.chapter}</span><span class="body"><span class="t">${esc(ch.title)}${FINAL_SET && FINAL_SET.has(ch.chapter) ? ` <span class="final-pill">Final</span>` : ""}</span><span class="m">${pickMeta(ch)}</span></span></label>`).join("")}
  </fieldset>
  <div class="opts2"><div><div class="label" id="szl">How many questions</div><div class="sizes" role="group" aria-labelledby="szl">${SIZES.map(s => `<button type="button" data-size="${s}" aria-pressed="${st.size === s}">${sizeLabel(s)}</button>`).join("")}</div></div>
  ${addedInfo ? `<div><div class="label" id="adl">${esc(addedInfo.name.charAt(0).toUpperCase() + addedInfo.name.slice(1))}</div><div class="sizes" role="group" aria-labelledby="adl">${ADDED_MODES.map(([m, l]) => `<button type="button" data-added="${m}" aria-pressed="${addedMode() === m}">${l}</button>`).join("")}</div></div>` : ""}
  <label class="tog"><input type="checkbox" id="checks"${st.checks ? " checked" : ""}> Include quick checks</label>
  <label class="tog"><input type="checkbox" id="recall"${st.recall ? " checked" : ""}> Hide choices first (active recall)</label></div>
  <div class="result go"><p class="score" id="sum" aria-live="polite">${esc(summaryText())}</p><button class="btn fill" type="button" data-go${poolSize(st.sel, st.checks) ? "" : " disabled"}>Start practising</button></div>`;
}
function refreshBuilder() { const s = document.getElementById("sum"), g = main.querySelector("[data-go]"); if (s) s.textContent = summaryText(); if (g) g.disabled = !poolSize(st.sel, st.checks);
  main.querySelectorAll("[data-ch]").forEach(b => { b.checked = st.sel.includes(+b.dataset.ch); });
  main.querySelectorAll("[data-size]").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.size === st.size))); }

function stats() { const ids = st.round, d = ids.filter(i => st.a[i]); return { n: ids.length, done: d.length, ok: d.filter(i => st.a[i].ok).length }; }
function progText(s) { return `${s.ok} of ${s.done} correct · ${s.n - s.done} left`; }
function roundChapters() { return [...new Set(st.round.map(id => QCH[id]))].sort((a, b) => a - b); }
function roundView() {
  const s = stats(), chs = roundChapters();
  const isDue = st.roundMode === "due";
  const title = isDue ? "Due for review" : st.isMissed ? "Review missed questions" : "Practice round";
  return `${crumb(isDue ? "Due for review" : st.isMissed ? "Review missed" : "Practice")}<h1>${title}</h1>
  <div class="quiz-head"><p class="meta" style="margin:0">${chs.length === 1 ? "Chapter" : "Chapters"} ${chs.join(", ")} · ${s.n} questions, shuffled</p><label class="tog-sm"><input type="checkbox" id="recall-round"${st.recall ? " checked" : ""}> Hide choices first</label></div>
  <div class="prog"><i id="rprog" style="width:${s.done / s.n * 100}%"></i></div><p class="score" id="rscore">${progText(s)}</p>
  ${st.round.map((id, i) => `<div class="pq" style="--c:var(--k${QCH[id] % 4})"><div class="label rlab"><span class="qn">${i + 1}</span> Chapter ${QCH[id]} · ${QKIND[id]}${QFROM[id] ? ` · ${esc(`${addedInfo.name}, ${QFROM[id]}`)}` : ""}</div>${qHTML(id)}</div>`).join("")}
  <div class="result" id="rres">${resultHTML()}</div>`;
}
function resultHTML() {
  const s = stats(), again = `<button class="btn" type="button" data-again>New round, same chapters</button><button class="btn ghost" type="button" data-change>Change chapters</button>`;
  if (s.done < s.n) return `<p class="score">Answer all ${s.n} to see your result</p><div class="row">${again}</div>`;
  const miss = st.round.filter(i => !st.a[i].ok).length;
  const per = roundChapters().map(n => { const ids = st.round.filter(i => QCH[i] === n), ok = ids.filter(i => st.a[i].ok).length;
    return `<li style="--c:var(--k${n % 4})"><span class="t">Ch ${n} · ${esc(chInfo(n).short || chInfo(n).title)}</span><span class="bar"><i style="width:${ok / ids.length * 100}%"></i></span><span class="v">${ok}/${ids.length}</span></li>`; }).join("");
  const note = st.roundMode === "due" ? " Cards answered right step up to their next interval (1d → 3d → 7d → 14d)." : "";
  return `<h2>${s.ok} / ${s.n}</h2><p>${miss ? `You missed ${miss}. Retry just those, or start a fresh round.` : `All ${s.n} correct.`}${note}</p>
  ${roundChapters().length > 1 ? `<ul class="per">${per}</ul>` : ""}
  <div class="row">${miss ? `<button class="btn fill" type="button" data-retry>Retry the ${miss} I missed</button>` : ""}${again}</div>`;
}
function refreshQ(id) { const q = document.getElementById("q-" + id); if (q) q.outerHTML = qHTML(id);
  const s = stats(); document.getElementById("rprog").style.width = s.done / s.n * 100 + "%"; document.getElementById("rscore").textContent = progText(s);
  document.getElementById("rres").innerHTML = resultHTML();
  const f = document.querySelector(`#q-${id} .fb`); if (f) f.focus({ preventScroll: true }); }
function answer(id, rec) {
  st.a[id] = rec;
  if (QORIG[id]) {
    srsRecord(course, QCH[id], QORIG[id], Boolean(rec.ok));
    if ((st.isMissed || st.roundMode === "due") && rec.ok) markChapterFixed(QORIG[id]);
  }
  save();
  refreshQ(id);
}

async function launchDue() {
  const dueList = dueCards();
  if (!dueList.length) {
    keepPractice();
    clearRound();
    main.innerHTML = `${crumb("Due for review")}<h1>All caught up</h1><p class="meta">No spaced-repetition cards are due in ${esc(info.code)} right now. Missed questions reappear immediately; correct ones step up 1d → 3d → 7d → 14d.</p><p><a class="btn" href="${esc(courseLink)}">Back to ${esc(info.code)}</a></p>`;
    return;
  }
  const chs = [...new Set(dueList.map(m => m.ch))].filter(n => CHS.includes(n));
  try { await loadChapters(chs); } catch (err) { fail("Could not load these chapters", err.message); return; }
  const ids = dueList.map(m => m.id).filter(id => Q[id]);
  if (!ids.length) { main.innerHTML = builderView(); return; }
  newRound(ids, "due");
  main.innerHTML = roundView();
  scrollTo(0, 0);
}

async function launchMissed() {
  const missedList = collectCourseMissed();
  if (!missedList.length) {
    keepPractice();
    clearRound();
    main.innerHTML = `${crumb("Review missed")}<h1>No missed questions</h1><p class="meta">You have no unanswered mistakes across ${esc(info.code)} right now.</p><p><a class="btn" href="${esc(courseLink)}">Back to ${esc(info.code)}</a></p>`;
    return;
  }
  const chs = [...new Set(missedList.map(m => m.ch))];
  try { await loadChapters(chs); } catch (err) { fail("Could not load these chapters", err.message); return; }
  const ids = mix(missedList.map(m => m.id).filter(id => Q[id]));
  if (!ids.length) { main.innerHTML = builderView(); return; }
  newRound(ids, "missed");
  main.innerHTML = roundView();
  scrollTo(0, 0);
}

async function render() {
  if (mode === "due") {
    await launchDue();
    return;
  }
  if (mode === "missed") {
    await launchMissed();
    return;
  }
  restorePractice();
  if (st.round) {
    try { await loadChapters(roundChapters0()); } catch (e) { fail("Could not load these chapters", e.message); return; }
    st.round = st.round.filter(id => Q[id]);
    if (!st.round.length) { st.round = null; save(); }
  }
  if (st.round) { ensureOrders(st.round); main.innerHTML = roundView(); } else main.innerHTML = builderView();
}
function roundChapters0() { return [...new Set(st.round.map(id => +(/^ch(\d+)-/.exec(id) || [])[1]).filter(n => CHS.includes(n)))]; }

document.addEventListener("change", e => {
  const c = e.target.closest("[data-ch]"); if (c) { const n = +c.dataset.ch; st.sel = c.checked ? [...new Set([...st.sel, n])].sort((a, b) => a - b) : st.sel.filter(x => x !== n); save(); refreshBuilder(); return; }
  if (e.target.id === "checks") { st.checks = e.target.checked; save(); refreshBuilder(); return; }
  if (e.target.id === "recall") { st.recall = e.target.checked; save(); refreshBuilder(); return; }
  if (e.target.id === "recall-round") { st.recall = e.target.checked; save(); main.innerHTML = roundView(); return; }
});
document.addEventListener("click", async e => {
  if (e.target.closest("[data-start-due]")) { await launchDue(); return; }
  if (e.target.closest("[data-start-missed]")) { await launchMissed(); return; }
  const ro = e.target.closest("[data-reveal-opts]"); if (ro) { const id = ro.dataset.revealOpts; revealOpts(id); const q = document.getElementById("q-" + id); if (q) q.outerHTML = qHTML(id); return; }
  if (e.target.closest("[data-final]") && FINAL_SET) { st.sel = [...FINAL_CHS]; save(); refreshBuilder(); return; }
  if (e.target.closest("[data-all]")) { st.sel = CHS.filter(n => poolSize([n], true)); save(); refreshBuilder(); return; }
  if (e.target.closest("[data-none]")) { st.sel = []; save(); refreshBuilder(); return; }
  const ad = e.target.closest("[data-added]"); if (ad) { const m = ad.dataset.added; setAddedHidden(course, m === "out"); st.only = m === "only"; save(); main.innerHTML = builderView(); main.querySelector(`[data-added="${m}"]`).focus({ preventScroll: true }); return; }
  const sz = e.target.closest("[data-size]"); if (sz) { st.size = +sz.dataset.size; save(); refreshBuilder(); return; }
  const go = e.target.closest("[data-go]"), ag = e.target.closest("[data-again]");
  if ((go && !go.disabled) || ag) {
    const sel = ag ? roundChapters() : st.sel; if (!sel.length) return;
    (go || ag).disabled = true;
    try { await loadChapters(sel); } catch (err) { fail("Could not load these chapters", err.message); return; }
    const ids = draw(sel, st.checks, st.size); if (!ids.length) { clearRound(); main.innerHTML = builderView(); return; }
    newRound(ids, ""); main.innerHTML = roundView(); scrollTo(0, 0); return; }
  if (e.target.closest("[data-retry]")) { newRound(mix(st.round.filter(i => st.a[i] && !st.a[i].ok)), st.roundMode || ""); main.innerHTML = roundView(); scrollTo(0, 0); return; }
  if (e.target.closest("[data-change]")) { if (st.round) st.sel = roundChapters(); clearRound(); main.innerHTML = builderView(); scrollTo(0, 0); return; }
  const o = e.target.closest(".opt"); if (o && !o.disabled) { const oi = +o.dataset.o; answer(o.dataset.q, { p: oi, ok: oi === 0 }); return; }
  const sh = e.target.closest("[data-show]"); if (sh) { answer(sh.dataset.show, { v: "", ok: false }); return; }
});
document.addEventListener("submit", e => { const f = e.target.closest("[data-ty]"); if (!f) return; e.preventDefault(); const id = f.dataset.ty, v = f.v.value.trim(); if (!v) { f.v.focus(); return; }
  const gr = grade(Q[id], v); answer(id, gr.near ? { v, ok: true, near: gr.near } : { v, ok: gr.ok }); });
render();
}

start();
})();
