// Brova study page engine: one chapter per page, loaded from
// data/study/<course>/chNN.json (checked by scripts/lib/validate-study.js at build time).
// The page is built from HTML strings, unlike the exam pages. That is allowed here only
// because every string is either escaped with esc() or is chapter HTML that the build
// has checked against a short list of tags with no attributes (see docs/designs/study.md).
"use strict";
(() => {
const COURSE_RE = /^[a-z]{2,5}[0-9]{3,5}$/, CH_RE = /^[0-9]{1,2}$/;
const root = document.documentElement, main = document.getElementById("main");
const { esc, pad, canon, words, mix, shuffle, grade, toQ, getJson, loadState, saveState, makeQuiz, crumbHTML } = window.BrovaStudy;
const chapterLink = (course, n) => `chapter?${new URLSearchParams({ course, ch: String(n) })}`;

function fail(title, detail) {
  main.innerHTML = `<div class="err"><h2>${esc(title)}</h2>${detail ? `<p>${esc(detail)}</p>` : ""}<p><a href="../">Back to Brova</a></p></div>`;
}

async function start() {
  const p = new URLSearchParams(location.search), course = (p.get("course") || "").toLowerCase(), ch = p.get("ch") || "";
  if (!COURSE_RE.test(course) || !CH_RE.test(ch)) { fail("Invalid chapter link"); return; }
  let data, index = null;
  try {
    [data, index] = await Promise.all([
      getJson(`../data/study/${course}/ch${pad(+ch)}.json`),
      getJson("../data/study/index.json").catch(() => null),
    ]);
  } catch (e) { fail("Could not load this chapter", e.message); return; }
  try { run(data, index, course); } catch (e) { console.error(e); fail("This chapter could not be displayed", String(e && e.message || e)); }
}

function run(D, INDEX, course) {
const G = {};
for (const [k, g] of Object.entries(D.glossary)) G[k] = [g.name, g.full, g.what, g.plain, g.background, (g.related || []).join(" ")];
const c = { id: "ch" + D.chapter, n: D.chapter, name: D.title, short: D.short, min: D.minutes, big: D.big, map: D.map, sec: {}, parts: {}, quiz: {} };
for (const s of D.sections) { c.sec[s.id] = { t: s.title, h: s.html, x: s.extras || [], cue: [s.cue.q, s.cue.a], chk: toQ(s.check) }; if (s.part) c.parts[s.id] = s.part; }
const RULES = D.rules || [];
for (const q of D.quiz) c.quiz[q.id] = toQ(q);
const CH = [c];
const courseInfo = INDEX && INDEX.courses.find(x => x.code === D.course);
const courseName = courseInfo ? courseInfo.name.en : D.course;
// Labelled pages (quiz prep) sit outside the numbered chapters: no pager to or from them.
const siblings = courseInfo && !D.label ? courseInfo.chapters.filter(x => !x.label).map(x => x.chapter) : [];
const tag = D.label || `Ch ${c.n}`, full = D.label || `Chapter ${c.n}`, lower = D.label ? "this page" : `chapter ${c.n}`;
const prevCh = siblings.filter(n => n < c.n).pop(), nextCh = siblings.find(n => n > c.n);
const chTitle = n => { const x = courseInfo && courseInfo.chapters.find(y => y.chapter === n); return x ? x.title : ""; };
const courseLink = `../?${new URLSearchParams({ course: D.course })}`;
document.querySelector(".top .home").href = courseLink;
document.title = `${D.label ? c.name : `Ch ${c.n}: ${c.name}`} · ${D.course} · Brova`;
root.style.setProperty("--c", `var(--k${c.n % 4})`);

const KEY = `brova-study:${course}:ch${pad(c.n)}`;
const st = loadState(KEY);
for (const k of ["a", "ord", "quiz", "fx", "qo", "ex", "tr", "so", "od", "bg"]) if (!st[k] || typeof st[k] !== "object") st[k] = {};
const save = () => saveState(KEY, st);

/* A term is a <span role="button">, not a <button>: a <button> is one unbreakable box, so on a phone a
   long term ("Maximum-subarray problem") jumped whole onto a line of its own. A span wraps like
   the words around it. Enter and Space open it, as they would a button (keydown handler below). */
const T = s => s.replace(/\{([a-z0-9]+)(?:\|([^}]+))?\}/g, (m, k, l) => G[k] ? `<span class="term" role="button" tabindex="0" aria-haspopup="dialog" data-t="${k}">${l || esc(G[k][0])}</span>` : (l || k));
/* in a concept-map row a hyphenated word ("Maximum-subarray") stays whole, so a phone breaks the term at a space */
const crowTerm = k => T("{" + k + "}").replace(/>([^<]+)</g, (m, t) => ">" + t.replace(/\S+-\S+/g, w => `<span class="nb">${w}</span>`) + "<");

const Q = {}, QCH = {}, QKIND = {};
CH.forEach(c => { c.secIds = Object.keys(c.sec).map(k => c.id + "-" + k); c.quizIds = Object.keys(c.quiz).map(k => c.id + "-" + k);
  for (const k in c.sec) { const id = c.id + "-" + k; Q[id] = c.sec[k].chk; QCH[id] = c; QKIND[id] = "quick check"; }
  for (const k in c.quiz) { const id = c.id + "-" + k; Q[id] = c.quiz[k]; QCH[id] = c; QKIND[id] = "quiz"; } });
/* drop saved answers for questions that no longer exist */
for (const id of Object.keys(st.a)) if (!Q[id.replace(/^r-/, "")]) { delete st.a[id]; delete st.ord[id]; delete st.fx[id]; }
const { ensureOrders, qHTML } = makeQuiz({ st, Q: id => Q[id], save });


/* ---------- balanced answer positions ---------- */
function quizOrder(c) { let o = st.qo[c.id]; if (!Array.isArray(o) || o.length !== c.quizIds.length || !c.quizIds.every(id => o.includes(id))) { o = mix(c.quizIds); st.qo[c.id] = o; save(); } return o; }

/* ---------- views ---------- */
const views = [{ id: c.id, l: tag, ln: tag, s: c.short }, ...(RULES.length ? [{ id: "rules", l: D.sheet ? "Summary" : "Rules", s: D.sheet ? "one-page sheet" : "formula sheet" }] : []), { id: "review", l: "Review", s: "misses" }, { id: "glossary", l: "Glossary", ln: "Terms", s: Object.keys(G).length + " terms" }];
const tabs = document.getElementById("tabs");
tabs.innerHTML = views.map(v => `<button class="tab" type="button" data-go="${v.id}"${v.id === c.id ? ` style="--tc:var(--c)"` : ""}>${v.ln ? `<span class="w">${esc(v.l)}</span><span class="n">${esc(v.ln)}</span>` : `<span>${esc(v.l)}</span>`}<small class="w"></small><small class="n"></small></button>`).join("");
const pos = {}; let curView = null, gq = "";

function stats(ids) { const d = ids.filter(i => st.a[i]); return { ids, n: ids.length, done: d.length, ok: d.filter(i => st.a[i].ok).length }; }
const quizStats = c => stats(quizOrder(c));
const chStats = c => stats([...c.secIds, ...c.quizIds]);
function missed() { return Object.keys(st.a).filter(id => !id.startsWith("r-") && Q[id] && !st.a[id].ok && !st.fx[id]); }
function drawTabs(cur) {
  tabs.querySelectorAll(".tab").forEach(b => { const v = views.find(v => v.id === b.dataset.go), on = v.id === cur, cc = CH.find(x => x.id === v.id); let w = v.s, n = "";
    b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    if (cc) { const k = chStats(cc); if (k.done) { w = `${k.ok}/${k.n}`; n = w; } }
    if (v.id === "review") { const m = missed().length; w = m ? m + " to redo" : "misses"; n = m ? String(m) : ""; }
    b.querySelector("small.w").textContent = w; b.querySelector("small.n").textContent = n; });
  const a = tabs.querySelector(".tab.on"); if (a) { const l = a.offsetLeft - tabs.offsetLeft, r = l + a.offsetWidth; if (l < tabs.scrollLeft) tabs.scrollLeft = l - 8; else if (r > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = r - tabs.clientWidth + 8; }
}
const nextOf = id => views[views.findIndex(v => v.id === id) + 1];
function pagerHTML() {
  if (prevCh === undefined && nextCh === undefined) return "";
  return `<nav class="pager" aria-label="Other chapters">${prevCh !== undefined ? `<a class="btn ghost" href="${esc(chapterLink(course, prevCh))}">← Ch ${prevCh}: ${esc(chTitle(prevCh))}</a>` : "<span></span>"}${nextCh !== undefined ? `<a class="btn" href="${esc(chapterLink(course, nextCh))}">Ch ${nextCh}: ${esc(chTitle(nextCh))} →</a>` : ""}</nav>`;
}
function crumb() { return crumbHTML(courseLink, `${D.course} ${courseName}`, full); }
function progHTML(c) { const s = quizStats(c); return `<div class="prog"><i data-prog="${c.id}" style="width:${s.done / s.n * 100}%"></i></div><p class="score" data-score="${c.id}">${s.ok} of ${s.done} correct · ${s.n - s.done} left</p>`; }
function partHTML(p) { return `<div class="part"><div class="label">${esc(p.label)}</div><h2>${esc(p.title)}</h2>${p.intro ? `<p>${esc(p.intro)}</p>` : ""}</div>`; }
function chapterView(c) {
  ensureOrders(c.secIds); const qids = quizOrder(c); ensureOrders(qids);
  const open = st.quiz[c.id], secs = Object.entries(c.sec), nx = nextOf(c.id);
  return `${crumb()}<h1>${D.label ? esc(c.name) : `Chapter ${c.n}: ${esc(c.name)}`}</h1><p class="meta">About ${c.min} minutes · ${secs.length} sections · ${secs.length + qids.length} questions · tap or hover any <span class="dot">dotted term</span> for an explanation</p>
  <div class="big"><div class="label">The big picture</div>${T(c.big)}</div>
  <div class="cmap"><h3>How the key ideas connect</h3>${c.map.map(r => `<p class="crow">${crowTerm(r[0])} <i>${esc(r[1])}</i>&nbsp;${crowTerm(r[2])}</p>`).join("")}</div>
  ${secs.map(([k, s], i) => `${c.parts[k] ? partHTML(c.parts[k]) : ""}<section class="sec" id="${c.id}-${k}"><h2><span>${i + 1}</span>${esc(s.t)}</h2>${T(s.h)}${s.x.map((x, j) => extraHTML(`${c.id}-${k}-x${j}`, x)).join("")}
    <div class="check"><div class="label">Quick check</div>${qHTML(c.id + "-" + k)}</div>
    <div class="cue"><button type="button" data-cue aria-expanded="false"><b>Recall:</b> ${esc(s.cue[0])}</button><div class="ans">${esc(s.cue[1])}</div></div></section>`).join("")}
  <section class="quiz" id="${c.id}-quiz"><h2>End-of-chapter quiz</h2>
  ${open ? `${progHTML(c)}${qids.map(id => qHTML(id)).join("")}<div class="result" data-res="${c.id}">${resultHTML(c)}</div>`
  : `<p>${qids.length} ${qids.some(id => Q[id].t) ? "questions mixing multiple choice and typed answers" : "multiple-choice questions"}, in a new order each time you restart. Every wrong answer tells you why it's wrong. Read the sections first, then start when you're ready.</p><button class="btn fill" type="button" data-start="${c.id}">Start the quiz</button>`}
  </section>
  <div class="foot row"><button class="btn ghost" type="button" data-clear="${c.id}">Clear my answers for this chapter</button>${nx ? `<button class="btn" type="button" data-go="${nx.id}">Next: ${nx.l} →</button>` : ""}</div>
  ${D.source ? `<p class="src">Based on: ${esc(D.source)}</p>` : ""}${pagerHTML()}`;
}
function resultHTML(c) { const s = quizStats(c); if (s.done < s.n) return `<span class="score">Answer all ${s.n} to see your result.</span>`;
  const miss = s.ids.filter(i => !st.a[i].ok).length, nx = nextOf(c.id);
  return `<h2>${s.ok} / ${s.n}</h2><p>${miss ? `You missed ${miss}. They're saved in Review, so you can retry them later or now.` : "Perfect score. Nice."}</p><div class="row">${miss ? `<button class="btn fill" type="button" data-retry="${c.id}">Retry the ones I missed</button>` : ""}<button class="btn ghost" type="button" data-reset="${c.id}">Restart quiz</button>${nx ? `<button class="btn" type="button" data-go="${nx.id}">Next: ${nx.l} →</button>` : ""}</div>`; }

/* ---------- worked examples, traces and tools (math chapters) ---------- */
const EXTRA = {};
function extraHTML(id, x) { EXTRA[id] = x; return XRENDER[x.kind](id); }
function head(label, title) { return `<div class="xhead"><span class="label">${esc(label)}</span><b>${esc(title)}</b></div>`; }
function exampleHTML(id) {
  const x = EXTRA[id], steps = x.steps, n = Math.min(+st.ex[id] || 0, steps.length), done = n >= steps.length, nx = steps[n];
  return `<div class="ex" id="${id}">${head(x.label || "Worked example", x.title)}<div class="exq">${T(x.problem)}</div>
  ${n ? `<ol class="steps">${steps.slice(0, n).map(s => `<li><div class="do">${T(s.do)}</div>${s.why ? `<p class="why"><span class="k2">Why</span>${esc(s.why)}</p>` : ""}</li>`).join("")}</ol>` : ""}
  ${done ? `${x.answer ? `<div class="exa"><span class="k2">Answer</span>${T(x.answer)}</div>` : ""}<div class="row"><button class="btn ghost sm" type="button" data-exreset="${id}">Hide the steps and try again</button></div>`
  : `<div class="nextstep">${nx.ask ? `<p class="ask"><b>Your turn first.</b> ${esc(nx.ask)}</p>` : n ? "" : `<p class="ask">Try it on paper first, then open one step at a time and compare.</p>`}<div class="row"><button class="btn fill sm" type="button" data-exnext="${id}">Show step ${n + 1} of ${steps.length}</button>${n < steps.length - 1 ? `<button class="btn ghost sm" type="button" data-exall="${id}">Show all steps</button>` : ""}</div></div>`}</div>`;
}
function trState(id) { const t = st.tr[id]; return t && typeof t === "object" && t.p && typeof t.p === "object" ? t : (st.tr[id] = { n: 0, p: {} }); }
function traceHTML(id) {
  const x = EXTRA[id], t = trState(id), n = Math.min(+t.n || 0, x.rows.length), nx = x.rows[n], cols = x.cols.length;
  const asked = x.rows.slice(0, n).map((r, i) => r.ask && t.p[i] !== undefined ? +t.p[i] === r.ask.answer : null).filter(v => v !== null);
  const rowHTML = (r, i) => { const pk = t.p[i], said = r.ask && pk !== undefined;
    const fb = said ? (+pk === r.ask.answer ? `<span class="k ok">You predicted it.</span> ` : `<span class="k no">You said “${esc(r.ask.options[+pk] || "")}”, but it's “${esc(r.ask.options[r.ask.answer])}”.</span> `) : "";
    return `<tr${i === n - 1 ? ` class="new"` : ""}>${r.cells.map(cl => `<td>${T(cl)}</td>`).join("")}</tr>${r.note || said ? `<tr class="tnote"><td colspan="${cols}">${fb}${r.note ? T(r.note) : ""}</td></tr>` : ""}`; };
  let foot;
  if (n >= x.rows.length) foot = `${x.result ? `<div class="exa">${T(x.result)}</div>` : ""}${asked.length ? `<p class="score">You predicted ${asked.filter(Boolean).length} of ${asked.length} steps right.</p>` : ""}<div class="row"><button class="btn ghost sm" type="button" data-trreset="${id}">Start over</button></div>`;
  else if (nx.ask) foot = `<div class="pred"><p><b>Predict step ${n + 1}:</b> ${esc(nx.ask.q)}</p><div class="row">${nx.ask.options.map((o, oi) => `<button class="btn sm" type="button" data-tpick="${id}" data-o="${oi}">${esc(o)}</button>`).join("")}</div><div class="row" style="margin-top:8px"><button class="btn ghost sm" type="button" data-trnext="${id}">Just show it</button><button class="btn ghost sm" type="button" data-trall="${id}">Show every step</button></div></div>`;
  else foot = `<div class="row"><button class="btn fill sm" type="button" data-trnext="${id}">${n ? "Next step" : "Start"} (${n + 1} of ${x.rows.length})</button>${n < x.rows.length - 1 ? `<button class="btn ghost sm" type="button" data-trall="${id}">Show every step</button>` : ""}</div>`;
  return `<div class="tr" id="${id}">${head("Step through it", x.title)}${x.intro ? T(x.intro) : ""}<div class="tscroll"><table class="trace"><thead><tr>${x.cols.map(h => `<th>${T(h)}</th>`).join("")}</tr></thead><tbody>${x.rows.slice(0, n).map(rowHTML).join("")}</tbody></table></div>${foot}</div>`;
}
/* T(n) = aT(n/b) + n^d, the form the Master theorem slides use */
const pw = d => d === 0 ? "1" : d === 1 ? "n" : `n<sup>${esc(fmtN(d))}</sup>`;
function fmtN(v) { return Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : String(+v.toFixed(2)); }
function masterOut(a, b, d) {
  if (!(Number.isInteger(a) && a >= 1 && Number.isFinite(b) && b > 1 && Number.isFinite(d) && d >= 0 && d <= 10 && a <= 1000 && b <= 1000)) return `<p class="score">Use a whole number a ≥ 1, a number b &gt; 1 and a power d ≥ 0.</p>`;
  const p = Math.log(a) / Math.log(b), exact = Math.abs(p - Math.round(p)) < 1e-9, pr = exact ? Math.round(p) : p, cmp = Math.abs(d - p) < 1e-9 ? 0 : d < p ? -1 : 1, r = a / Math.pow(b, d);
  const np = exact ? pw(pr) : `n<sup>log<sub>${esc(fmtN(b))}</sub> ${a}</sup> ≈ n<sup>${fmtN(p)}</sup>`;
  const lv = [0, 1, 2, 3, 4].map(i => Math.pow(r, i)), mx = Math.max(...lv);
  const cs = cmp < 0 ? ["Case 1", "leaf-dominated", `f(n) = ${pw(d)} grows slower than ${np}, so the leaves do most of the work.`, `Θ(${exact ? pw(pr) : `n<sup>log<sub>${esc(fmtN(b))}</sub> ${a}</sup>`})`]
    : cmp === 0 ? ["Case 2", "balanced", `f(n) = ${pw(d)} matches ${np}, so every level does about the same work.`, `Θ(${d === 0 ? "log n" : pw(d) + " log n"})`]
    : ["Case 3", "root-dominated", `f(n) = ${pw(d)} grows faster than ${np}, so the top of the tree does most of the work. Regularity check: a·f(n/b) = ${a}·f(n/${esc(fmtN(b))}) = ${fmtN(r)}·f(n), and c = ${fmtN(r)} &lt; 1, so it passes.`, `Θ(${pw(d)})`];
  return `<ol class="msteps"><li>a = ${a}, b = ${esc(fmtN(b))}, f(n) = ${pw(d)}</li><li>n<sup>log<sub>b</sub> a</sup> = n<sup>log<sub>${esc(fmtN(b))}</sub> ${a}</sup> = ${exact ? pw(pr) : `n<sup>${fmtN(p)}</sup> (about)`}</li><li>${cs[2]} <b>${cs[0]}</b> (${cs[1]}).</li><li>T(n) = <b>${cs[3]}</b></li></ol>
  <div class="label">Total work at each level of the recursion tree, as a multiple of f(n): level i does a<sup>i</sup>·f(n/b<sup>i</sup>)</div>
  <div class="lvls">${lv.map((v, i) => `<div class="lv"><span>Level ${i}</span><span class="bar"><i style="width:${Math.max(2, v / mx * 100)}%"></i></span><span class="v">×${v >= 1e4 ? v.toExponential(1) : fmtN(v)}</span></div>`).join("")}</div>
  <p class="score">${cmp < 0 ? "Level costs grow toward the leaves." : cmp === 0 ? "Level costs stay the same." : "Level costs shrink toward the leaves."}</p>`;
}
const GROWTH = [["Constant", "1", () => 1], ["Logarithmic", "log₂ n", n => Math.log2(n)], ["Linear", "n", n => n], ["Loglinear", "n log₂ n", n => n * Math.log2(n)], ["Quadratic", "n²", n => n * n], ["Exponential", "2ⁿ", null]];
function big(v) { if (v < 1e6) return v < 100 && !Number.isInteger(v) ? v.toFixed(1) : Math.round(v).toLocaleString("en-US"); const e = Math.floor(Math.log10(v)); return `${(v / 10 ** e).toFixed(2)} × 10<sup>${e}</sup>`; }
function bigLog(l10) { if (l10 < 6) return Math.round(10 ** l10).toLocaleString("en-US"); const e = Math.floor(l10); return `${(10 ** (l10 - e)).toFixed(2)} × 10<sup>${e}</sup>`; }
function growthOut(n) {
  return `<div class="tscroll"><table class="gtab"><thead><tr><th>Growth</th><th>T(${n})</th><th>T(${2 * n})</th><th>Doubling n multiplies the work by</th></tr></thead><tbody>${GROWTH.map(([name, f, fn]) => {
    if (!fn) return `<tr><td>${name} ${f}</td><td>${bigLog(n * Math.log10(2))}</td><td>${bigLog(2 * n * Math.log10(2))}</td><td>${bigLog(n * Math.log10(2))}</td></tr>`;
    const x = fn(n), y = fn(2 * n); return `<tr><td>${name} ${f}</td><td>${big(x)}</td><td>${big(y)}</td><td>${(y / x).toFixed(y / x < 3 && y / x !== Math.round(y / x) ? 1 : 0)}</td></tr>`; }).join("")}</tbody></table></div>`;
}
/* ---------- sort and order (SEC3104 and other list-and-process chapters) ---------- */
/* Sort it: each item goes in one of 2 to 6 bins. Items are shuffled once and the order saved. */
function soState(id, n) { let t = st.so[id]; if (!t || typeof t !== "object" || !Array.isArray(t.o) || t.o.length !== n || !t.p || typeof t.p !== "object") t = st.so[id] = { o: shuffle(n), p: {} }; return t; }
function sortHTML(id) {
  const x = EXTRA[id], t = soState(id, x.items.length), done = t.o.filter(i => t.p[i] !== undefined), ok = done.filter(i => +t.p[i] === x.items[i].bin).length;
  const item = (i, k) => { const it = x.items[i], pk = t.p[i], said = pk !== undefined, right = said && +pk === it.bin;
    return `<li class="sitem${said ? (right ? " ok" : " no") : ""}"><div class="stx">${T(it.t)}</div>${said
      ? `<p class="sfb"><span class="k">${right ? "Right:" : `Not ${esc(x.bins[+pk] || "")}. It's`}</span> <b>${esc(x.bins[it.bin])}</b>. ${T(it.why)}</p>`
      : `<div class="row sbins" role="group" aria-label="Item ${k + 1}: pick a group">${x.bins.map((b, bi) => `<button class="btn sm" type="button" data-spick="${id}" data-i="${i}" data-b="${bi}">${esc(b)}</button>`).join("")}</div>`}</li>`; };
  return `<div class="srt" id="${id}">${head("Sort it", x.title)}${x.intro ? T(x.intro) : `<p class="meta">Put each item in its group. You see why straight away.</p>`}<p class="bins-key">${x.bins.map(b => `<span>${esc(b)}</span>`).join("")}</p>
  <ol class="sitems">${t.o.map(item).join("")}</ol>
  ${done.length === x.items.length ? `<p class="score">You sorted ${ok} of ${x.items.length} right.</p><div class="row"><button class="btn ghost sm" type="button" data-sreset="${id}">Shuffle and try again</button></div>` : `<p class="score">${done.length} of ${x.items.length} sorted</p>`}</div>`;
}
/* Put it in order: tap the step that comes next. A wrong tap is counted and explained, nothing is placed. */
function odState(id, n) { let t = st.od[id]; if (!t || typeof t !== "object" || !Array.isArray(t.o) || t.o.length !== n) t = st.od[id] = { o: shuffle(n), n: 0, m: 0, w: null }; return t; }
function orderHTML(id) {
  const x = EXTRA[id], t = odState(id, x.steps.length), n = Math.min(+t.n || 0, x.steps.length), done = n >= x.steps.length;
  const placed = `<ol class="oplaced">${x.steps.slice(0, n).map((s, i) => `<li${i === n - 1 ? ` class="new"` : ""}>${T(s)}</li>`).join("")}</ol>`;
  const wrong = !done && t.w !== null && t.w !== undefined && x.steps[t.w] ? `<p class="ofb"><span class="k">Not yet.</span> “${esc(strip(x.steps[t.w]))}” comes later. ${n ? `What comes right after “${esc(strip(x.steps[n - 1]))}”?` : "Which step comes first?"}</p>` : "";
  return `<div class="ord" id="${id}">${head("Put it in order", x.title)}${x.intro ? T(x.intro) : `<p class="meta">Tap the step that comes ${n ? "next" : "first"}.</p>`}${n ? placed : ""}
  ${done ? `${x.result ? `<div class="exa">${T(x.result)}</div>` : ""}<p class="score">${t.m ? `Done with ${t.m} wrong tap${t.m === 1 ? "" : "s"}.` : "Perfect order, no wrong taps."}</p><div class="row"><button class="btn ghost sm" type="button" data-oreset="${id}">Shuffle and try again</button></div>`
  : `${wrong}<div class="opool">${t.o.filter(i => i >= n).map(i => `<button class="btn sm" type="button" data-opick="${id}" data-i="${i}">${T(x.steps[i])}</button>`).join("")}</div><p class="score">Step ${n + 1} of ${x.steps.length}${t.m ? ` · ${t.m} wrong tap${t.m === 1 ? "" : "s"}` : ""}</p>`}</div>`;
}
const strip = h => T(h).replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
/* the 3 x 3 likelihood x impact matrix from the SEC3104 Lecture 3 slides */
const MATRIX = { lv: ["Low", "Medium", "High"], cell: [["Low", "Low", "Medium"], ["Low", "Medium", "High"], ["Medium", "High", "High"]] };
function matrixOut(l, i) { const r = MATRIX.cell[i][l];
  return `<p><b>Likelihood ${MATRIX.lv[l].toLowerCase()}</b> and <b>impact ${MATRIX.lv[i].toLowerCase()}</b> give a <span class="rlv r${r[0]}">${r} risk</span>.</p><p class="meta">${r === "High" ? "High-likelihood, high-impact risks are where planning focuses first: they demand urgent attention." : r === "Low" ? "Low risks may be managed with less immediate resources, or accepted as residual risk." : "Medium risks sit between: they are dealt with after the high ones, using your scoring system to decide."}</p>`; }
function matrixHTML(id) {
  return `<div class="tool" id="${id}">${head("Try it", "Risk matrix: likelihood × impact")}<p class="meta">Tap a square. The level comes from the risk matrix on the slides.</p>
  <div class="tscroll"><table class="rmx"><tbody>${[2, 1, 0].map(i => `<tr><th scope="row">${i === 2 ? `<span class="ax">Impact</span>` : ""}${MATRIX.lv[i]}</th>${[0, 1, 2].map(l => { const r = MATRIX.cell[i][l]; return `<td><button type="button" class="rc r${r[0]}" data-rm="${id}" data-l="${l}" data-i="${i}" aria-pressed="${l === 2 && i === 2}" aria-label="Likelihood ${MATRIX.lv[l]}, impact ${MATRIX.lv[i]}: ${r}">${r}</button></td>`; }).join("")}</tr>`).join("")}
  <tr><th></th>${MATRIX.lv.map(v => `<th scope="col">${v}</th>`).join("")}</tr><tr><th></th><th colspan="3" class="ax">Likelihood</th></tr></tbody></table></div>
  <div class="rmout" aria-live="polite">${matrixOut(2, 2)}</div></div>`;
}
/* ---------- find the bug (SEC3204 and other code chapters) ----------
   Juice Shop's "find it, then fix it" coding challenge: tap the line that creates the weakness, then read
   why it breaks and the safer version. A wrong tap is marked and a hint shown; nothing is given away. */
function bgState(id) { let t = st.bg[id]; if (!t || typeof t !== "object" || !Array.isArray(t.w)) t = st.bg[id] = { w: [], f: 0 }; return t; }
const codeLine = (s, i) => `<span class="ln">${i + 1}</span><span class="cx">${esc(s) || " "}</span>`;
function bugHTML(id) {
  const x = EXTRA[id], t = bgState(id), found = !!t.f, w = t.w.map(Number);
  const line = (s, i) => { const cls = found && i === x.bug ? " hit" : w.includes(i) ? " miss" : "";
    return found || w.includes(i) ? `<div class="cl${cls}">${codeLine(s, i)}</div>` : `<button type="button" class="cl" data-bpick="${id}" data-i="${i}" aria-label="Line ${i + 1}: ${esc(s.trim() || "blank")}">${codeLine(s, i)}</button>`; };
  const miss = w.length ? `${w.length} wrong tap${w.length === 1 ? "" : "s"}` : "";
  return `<div class="bug" id="${id}">${head("Find the bug", x.title)}${x.intro ? T(x.intro) : ""}<p class="meta">${found ? "" : "Tap the line that creates the weakness."}${x.lang ? ` <span class="clang">${esc(x.lang)}</span>` : ""}</p>
  <div class="code">${x.lines.map(line).join("")}</div>
  ${found ? `<div class="bfb bad"><p><span class="k">Line ${x.bug + 1}.</span> ${t.s ? "Here is the line." : miss ? `Found after ${miss}.` : "Found first time."}</p>${T(x.why)}</div>
  <div class="label">Safer version</div><div class="code good">${x.fix.map((s, i) => `<div class="cl">${codeLine(s, i)}</div>`).join("")}</div><div class="bfb good">${T(x.fixWhy)}</div>
  <div class="row"><button class="btn ghost sm" type="button" data-breset="${id}">Hide the answer and try again</button></div>`
  : `${w.length ? `<p class="ofb"><span class="k">Not line ${w[w.length - 1] + 1}.</span> ${esc(x.hint || "That line does not let untrusted data or an unchecked value cause harm. Look again.")}</p>` : ""}<div class="row"><button class="btn ghost sm" type="button" data-bshow="${id}">Show me</button></div>`}</div>`;
}
const XRENDER = { bug: bugHTML, example: exampleHTML, trace: traceHTML, tool: id => EXTRA[id].tool === "matrix" ? matrixHTML(id) : toolHTML(id), sort: sortHTML, order: orderHTML };
function toolHTML(id) {
  const x = EXTRA[id];
  if (x.tool === "master") return `<div class="tool" id="${id}">${head("Try it", "Master theorem calculator")}<p class="meta">For recurrences T(n) = a·T(n/b) + n<sup>d</sup>. Change a, b or d and watch which case applies. Use d = 0 for constant work f(n) = 1.</p>
    <form class="mt" data-mt="${id}">T(n) = <input name="a" type="number" inputmode="numeric" min="1" step="1" value="2" aria-label="a, number of subproblems">·T(n / <input name="b" type="number" inputmode="decimal" min="2" step="1" value="2" aria-label="b, shrinking factor">) + n^<input name="d" type="number" inputmode="decimal" min="0" step="any" value="1" aria-label="d, power of n in f(n)"></form>
    <div class="row presets"><span class="k2">Slide examples</span>${[[2, 2, 1], [5, 2, 2], [2, 2, 2], [8, 2, 2], [7, 2, 2], [1, 2, 0]].map(([a, b, d]) => `<button class="btn ghost sm" type="button" data-mset="${id}" data-v="${a},${b},${d}">${a === 1 ? "" : a}T(n/${b}) + ${d === 0 ? "1" : d === 1 ? "n" : "n²"}</button>`).join("")}</div>
    <div class="mout" aria-live="polite">${masterOut(2, 2, 1)}</div></div>`;
  return `<div class="tool" id="${id}">${head("Try it", "Watch the work grow")}<p class="meta">Pick an input size n. The table shows how much work each growth rate needs at n and at 2n.</p>
    <div class="sizes" role="group" aria-label="Input size n">${[10, 20, 100, 1000].map(v => `<button type="button" data-gn="${id}" data-v="${v}" aria-pressed="${v === 10}">n = ${v}</button>`).join("")}</div><div class="gout">${growthOut(10)}</div></div>`;
}
function rulesView() { return `${crumb()}<h1>${D.sheet ? esc(D.sheet) : "Rules and formulas"}</h1><p class="meta">${D.sheet ? `${D.label ? "This page" : `Chapter ${c.n}`} on one page: the lists, comparisons and steps worth memorising. Keep it open while you practise, or print it.` : `Everything from ${lower} worth memorising, on one page. Keep it open while you practise, or print it.`}</p>
  ${RULES.map(r => `<div class="rule"><h3>${esc(r.t)}</h3>${T(r.h)}</div>`).join("")}`; }

function missSummary() { const m = missed(), q = m.filter(id => QKIND[id] === "quiz").length;
  return m.length ? `You have <b>${m.length}</b> missed question${m.length === 1 ? "" : "s"} to redo (${m.length - q} quick check${m.length - q === 1 ? "" : "s"}, ${q} from the quiz). Get one right here and it leaves the list.` : `No missed questions right now. A round still mixes in random questions from the whole chapter.`; }
function reviewTail(items) { const done = items.filter(id => st.a["r-" + id]), ok = done.filter(id => st.a["r-" + id].ok).length;
  return `${done.length === items.length ? `<h2>${ok} / ${items.length}</h2><p>${missSummary()}</p>` : ""}<div class="row"><button class="btn fill" type="button" data-mix>New round</button></div>`; }
function reviewProg(items) { const done = items.filter(id => st.a["r-" + id]), ok = done.filter(id => st.a["r-" + id].ok).length; return [done.length / items.length * 100, `${ok} of ${done.length} correct · ${items.length - done.length} left`]; }
function reviewView() {
  const items = (st.rv || []).filter(id => Q[id]);
  let html = `${crumb()}<h1>Review round</h1><p class="meta">Mixes questions from every section of ${lower} on purpose. Jumping between topics makes you pick the right idea yourself, just like the exam. Best done again 1 to 3 days later.</p>`;
  if (!items.length) return html + `<div class="result"><p>${missSummary()}</p><button class="btn fill" type="button" data-mix>Start a review round</button><p class="score" style="margin-top:10px">A round = every miss + a few random questions from this chapter, shuffled. Your answers are saved in this browser only.</p></div>`;
  ensureOrders(items.map(id => "r-" + id)); const [w, t] = reviewProg(items);
  html += `<div class="prog"><i id="rprog" style="width:${w}%"></i></div><p class="score" id="rscore">${t}</p>`;
  html += items.map(id => `<div class="label rlab">${esc(full)} ·${QKIND[id]}</div>${qHTML("r-" + id, id)}`).join("");
  return html + `<div class="result" id="rres">${reviewTail(items)}</div>`;
}
function gfind(f) { const keys = Object.keys(G), qc = canon(f), qw = words(f).trim();
  const alpha = (a, b) => G[a][0].localeCompare(G[b][0], undefined, { sensitivity: "base" });
  if (!qc) return keys.sort(alpha);
  const score = k => { const g = G[k], n = canon(g[0]), fu = canon(g[1]);
    if (n === qc || fu === qc) return 0; if (n.startsWith(qc)) return 1; if (n.includes(qc) || words(g[1]).includes(" " + qw)) return 2; if (fu.includes(qc)) return 3;
    if (words(g[2] + " " + g[3] + " " + g[4]).includes(" " + qw)) return 4; return 9; };
  return keys.map(k => [k, score(k)]).filter(x => x[1] < 9).sort((a, b) => a[1] - b[1] || alpha(a[0], b[0])).map(x => x[0]); }
function relHTML(k) { return G[k][5].split(" ").filter(r => G[r]).map(r => `<span class="term" role="button" tabindex="0" aria-haspopup="dialog" data-t="${r}">${esc(G[r][0])}</span>`); }
const sample = Object.values(G).map(g => g[0]).filter(n => n.length <= 12).slice(0, 2);
function drawGloss() { const ks = gfind(gq), l = document.getElementById("glist"), cn = document.getElementById("gcount"); if (!l) return;
  cn.textContent = gq.trim() ? `${ks.length} match${ks.length === 1 ? "" : "es"}` : "";
  l.innerHTML = ks.length ? ks.map(k => { const g = G[k]; return `<div class="gitem"><h3>${esc(g[0])}${g[1] !== g[0] ? `<small>${esc(g[1])}</small>` : ""}</h3><p>${esc(g[2])}</p><p><span class="k2">In plain words</span>${esc(g[3])}</p><p><span class="k2">Background</span>${esc(g[4])}</p>${relHTML(k).length ? `<p><span class="k2">Related</span>${relHTML(k).join(" · ")}</p>` : ""}</div>`; }).join("") : `<p class="meta">No term matches that. Try an abbreviation or a single word.</p>`; }
function glossView() { return `${crumb()}<h1>Glossary</h1><p class="meta">${Object.keys(G).length} terms from ${lower}. Search by name, abbreviation or meaning; related terms open their own card.</p><input class="gsearch" id="gs" type="search" placeholder="Search a term${sample.length ? `, e.g. ${esc(sample.join(" or "))}` : ""}" value="${esc(gq)}" aria-label="Search glossary" autocomplete="off" spellcheck="false"><p class="score" id="gcount" aria-live="polite"></p><div id="glist"></div>`; }

function cur() { const h = location.hash.slice(1); return views.some(v => v.id === h) ? h : c.id; }
function render(keep) { curView = cur(); const cc = CH.find(x => x.id === curView); hidePop();
  const y = scrollY; main.innerHTML = cc ? chapterView(cc) : curView === "review" ? reviewView() : curView === "rules" ? rulesView() : glossView(); drawTabs(curView);
  if (curView === "glossary") drawGloss(); if (keep) scrollTo(0, y); }
function refreshQ(id) { const el = document.getElementById("q-" + id); if (el) el.outerHTML = qHTML(id, el.dataset.base);
  const cc = CH.find(x => x.quizIds.includes(id));
  if (cc) { const s = quizStats(cc), p = main.querySelector(`[data-prog="${cc.id}"]`), sc = main.querySelector(`[data-score="${cc.id}"]`), r = main.querySelector(`[data-res="${cc.id}"]`);
    if (p) p.style.width = s.done / s.n * 100 + "%"; if (sc) sc.textContent = `${s.ok} of ${s.done} correct · ${s.n - s.done} left`; if (r) r.innerHTML = resultHTML(cc); }
  if (id.startsWith("r-")) { const items = (st.rv || []).filter(i => Q[i]), [w, t] = reviewProg(items), p = document.getElementById("rprog");
    if (p) { p.style.width = w + "%"; document.getElementById("rscore").textContent = t; document.getElementById("rres").innerHTML = reviewTail(items); } }
  drawTabs(curView);
  const f = document.querySelector(`#q-${id} .fb`); if (f) f.focus({ preventScroll: true }); }
function answer(id, rec) { st.a[id] = rec; if (id.startsWith("r-") && rec.ok) st.fx[id.slice(2)] = 1; save(); refreshQ(id); }
function forget(ids) { ids.forEach(i => { delete st.a[i]; delete st.ord[i]; delete st.fx[i]; }); }

/* ---------- term cards ---------- */
const pop = document.getElementById("pop"), sheetMQ = matchMedia("(hover:none),(max-width:600px)");
let pmode = null, anchor = null, showT = 0, hideT = 0, raf = 0;
function popHTML(k) { const g = G[k], pin = pmode === "pin"; return `<div class="ctl"><button type="button" class="pin" data-pin aria-pressed="${pin}">${pin ? "Pinned" : "Pin"}</button><button type="button" data-close aria-label="Close">✕</button></div><h4 id="poph" tabindex="-1">${esc(g[0])}</h4><p class="full">${esc(g[1])}</p><p><span class="k2">What it is</span>${esc(g[2])}</p><p><span class="k2">In plain words</span>${esc(g[3])}</p><p><span class="k2">Background</span>${esc(g[4])}</p><div class="rel">${relHTML(k).join("")}</div>`; }
function place() { if (sheetMQ.matches) { pop.style.left = pop.style.top = ""; return true; }
  if (!anchor || !anchor.isConnected) return pmode === "pin";
  const r = anchor.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return pmode === "pin";
  const w = pop.offsetWidth, h = pop.offsetHeight; let y = r.bottom + 8; if (y + h > innerHeight - 12) y = Math.max(12, r.top - h - 8);
  pop.style.left = Math.min(Math.max(12, r.left), innerWidth - w - 12) + "px"; pop.style.top = y + "px"; return true; }
function showPop(k, el, mode) { if (!G[k]) return; clearTimeout(showT); clearTimeout(hideT);
  if (el && !pop.contains(el)) anchor = el;
  pmode = pmode === "pin" ? "pin" : mode; pop.innerHTML = popHTML(k); pop.classList.add("show"); pop.classList.toggle("pinned", pmode === "pin"); place(); }
function hidePop() { clearTimeout(showT); clearTimeout(hideT); pop.classList.remove("show", "pinned"); pmode = null; }
function closePop() { const back = pop.contains(document.activeElement); hidePop(); if (back && anchor && anchor.isConnected) anchor.focus(); }
document.addEventListener("pointerover", e => { if (e.pointerType !== "mouse" || sheetMQ.matches) return;
  if (pop.contains(e.target)) { clearTimeout(hideT); return; }
  const t = e.target.closest(".term"); if (!t || pmode === "click" || pmode === "pin") return;
  clearTimeout(hideT); clearTimeout(showT); showT = setTimeout(() => showPop(t.dataset.t, t, "hover"), 300); });
document.addEventListener("pointerout", e => { if (e.pointerType !== "mouse") return; const t = e.target.closest(".term"), to = e.relatedTarget;
  if (t && !pop.contains(t) && !(to && t.contains(to))) clearTimeout(showT);
  if (pmode !== "hover" || (to && (pop.contains(to) || (anchor && anchor.contains(to))))) return;
  if ((t && !pop.contains(t)) || pop.contains(e.target)) { clearTimeout(hideT); hideT = setTimeout(() => { if (pmode === "hover" && !pop.matches(":hover")) hidePop(); }, 250); } });
addEventListener("scroll", () => { if (!pop.classList.contains("show") || pmode === "pin" || sheetMQ.matches || raf) return; raf = requestAnimationFrame(() => { raf = 0; if (!place()) hidePop(); }); }, { passive: true });
addEventListener("resize", () => { if (pop.classList.contains("show") && !place()) hidePop(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && pop.classList.contains("show")) closePop();
  if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".term")) { e.preventDefault(); e.target.click(); } });

/* ---------- clicks ---------- */
document.addEventListener("click", e => {
  const t = e.target.closest(".term");
  if (t) { e.preventDefault(); showPop(t.dataset.t, t, "click"); if (e.detail === 0) document.getElementById("poph").focus(); return; }
  const pn = e.target.closest("[data-pin]"); if (pn) { pmode = pmode === "pin" ? "click" : "pin"; pop.classList.toggle("pinned", pmode === "pin"); pn.textContent = pmode === "pin" ? "Pinned" : "Pin"; pn.setAttribute("aria-pressed", String(pmode === "pin")); return; }
  if (e.target.closest("[data-close]")) { closePop(); return; }
  if (pop.classList.contains("show") && !pop.contains(e.target) && pmode !== "pin") { hidePop(); if (sheetMQ.matches) return; }
  const g = e.target.closest("[data-go]"); if (g) { const v = g.dataset.go; if (v === curView) scrollTo(0, 0); else location.hash = v; return; }
  const o = e.target.closest(".opt"); if (o && !o.disabled) { const oi = +o.dataset.o; answer(o.dataset.q, { p: oi, ok: oi === 0 }); return; }
  const xb = e.target.closest("[data-exnext],[data-exall],[data-exreset],[data-tpick],[data-trnext],[data-trall],[data-trreset]");
  if (xb) { const d = xb.dataset, id = d.exnext || d.exall || d.exreset || d.tpick || d.trnext || d.trall || d.trreset, x = EXTRA[id], el = document.getElementById(id); if (!x || !el) return;
    if (x.kind === "example") { st.ex[id] = d.exreset ? 0 : d.exall ? x.steps.length : Math.min((+st.ex[id] || 0) + 1, x.steps.length); }
    else { const t = trState(id); if (d.trreset) st.tr[id] = { n: 0, p: {} }; else if (d.trall) t.n = x.rows.length; else { if (d.tpick) t.p[t.n] = +d.o; t.n = Math.min((+t.n || 0) + 1, x.rows.length); } }
    save(); el.outerHTML = x.kind === "example" ? exampleHTML(id) : traceHTML(id);
    const nw = document.getElementById(id), f = nw && nw.querySelector(d.exreset || d.trreset ? "button" : ".steps li:last-child, tr.new"); if (f && !(d.exreset || d.trreset)) f.scrollIntoView({ block: "nearest" });
    const b = nw && nw.querySelector("[data-exnext],[data-tpick],[data-trnext],[data-exreset],[data-trreset]"); if (b) b.focus({ preventScroll: true }); return; }
  const bx = e.target.closest("[data-bpick],[data-bshow],[data-breset]");
  if (bx) { const d = bx.dataset, id = d.bpick || d.bshow || d.breset, x = EXTRA[id], el = document.getElementById(id); if (!x || !el) return;
    const t = bgState(id); if (d.breset) st.bg[id] = { w: [], f: 0 }; else if (d.bshow) { t.f = 1; t.s = 1; } else { const i = +d.i; if (i === x.bug) t.f = 1; else if (!t.w.includes(i)) t.w.push(i); }
    save(); el.outerHTML = bugHTML(id); const nw = document.getElementById(id), b = nw.querySelector("[data-bpick],[data-breset]"); if (b) b.focus({ preventScroll: true }); return; }
  const sx = e.target.closest("[data-spick],[data-sreset],[data-opick],[data-oreset]");
  if (sx) { const d = sx.dataset, id = d.spick || d.sreset || d.opick || d.oreset, x = EXTRA[id], el = document.getElementById(id); if (!x || !el) return;
    if (x.kind === "sort") { if (d.sreset) delete st.so[id]; else soState(id, x.items.length).p[d.i] = +d.b; }
    else if (d.oreset) delete st.od[id];
    else { const t = odState(id, x.steps.length), i = +d.i; if (i === +t.n) { t.n = +t.n + 1; t.w = null; } else { t.m = (+t.m || 0) + 1; t.w = i; } }
    save(); el.outerHTML = XRENDER[x.kind](id); const nw = document.getElementById(id);
    if (x.kind === "sort" && d.spick) { const li = nw.querySelectorAll(".sitem")[[...soState(id, x.items.length).o].indexOf(+d.i)], nb = nw.querySelector("[data-spick]"); if (nb) nb.focus({ preventScroll: true }); if (li) li.scrollIntoView({ block: "nearest" }); }
    else { const b = nw.querySelector("[data-opick],[data-spick],[data-sreset],[data-oreset]"); if (b) b.focus({ preventScroll: true }); }
    return; }
  const rm = e.target.closest("[data-rm]"); if (rm) { const box = document.getElementById(rm.dataset.rm); box.querySelectorAll("[data-rm]").forEach(b => b.setAttribute("aria-pressed", String(b === rm))); box.querySelector(".rmout").innerHTML = matrixOut(+rm.dataset.l, +rm.dataset.i); return; }
  const ms = e.target.closest("[data-mset]"); if (ms) { const f = document.querySelector(`[data-mt="${ms.dataset.mset}"]`), [a, b, d] = ms.dataset.v.split(","); f.a.value = a; f.b.value = b; f.d.value = d; drawMaster(f); return; }
  const gn = e.target.closest("[data-gn]"); if (gn) { const box = document.getElementById(gn.dataset.gn); box.querySelectorAll("[data-gn]").forEach(x => x.setAttribute("aria-pressed", String(x === gn))); box.querySelector(".gout").innerHTML = growthOut(+gn.dataset.v); return; }
  const sh = e.target.closest("[data-show]"); if (sh) { answer(sh.dataset.show, { v: "", ok: false }); return; }
  const cu = e.target.closest("[data-cue]"); if (cu) { const w = cu.parentElement; w.classList.toggle("open"); cu.setAttribute("aria-expanded", String(w.classList.contains("open"))); return; }
  const s = e.target.closest("[data-start]"); if (s) { st.quiz[s.dataset.start] = 1; save(); render(true); return; }
  const rt = e.target.closest("[data-retry]"); if (rt) { const cc = CH.find(x => x.id === rt.dataset.retry); forget(cc.quizIds.filter(i => st.a[i] && !st.a[i].ok)); save(); render(true); document.getElementById(cc.id + "-quiz").scrollIntoView(); return; }
  const rs = e.target.closest("[data-reset]"); if (rs) { const cc = CH.find(x => x.id === rs.dataset.reset); forget(cc.quizIds); delete st.qo[cc.id]; save(); render(true); document.getElementById(cc.id + "-quiz").scrollIntoView(); return; }
  const cl = e.target.closest("[data-clear]"); if (cl) { const cc = CH.find(x => x.id === cl.dataset.clear), n = chStats(cc).done;
    if (!n) { cl.textContent = "Nothing to clear yet"; return; }
    if (!cl.dataset.armed) { cl.dataset.armed = 1; cl.classList.add("warn"); cl.textContent = `Tap again to clear ${n} answer${n === 1 ? "" : "s"}`; setTimeout(() => { if (cl.isConnected && cl.dataset.armed) { delete cl.dataset.armed; cl.classList.remove("warn"); cl.textContent = "Clear my answers for this chapter"; } }, 5000); return; }
    forget([...cc.secIds, ...cc.quizIds]); delete st.quiz[cc.id]; delete st.qo[cc.id]; save(); render(); scrollTo(0, 0); return; }
  if (e.target.closest("[data-mix]")) { Object.keys(st.a).filter(k => k.startsWith("r-")).forEach(k => delete st.a[k]); Object.keys(st.ord).filter(k => k.startsWith("r-")).forEach(k => delete st.ord[k]);
    const m = missed(), rest = mix(Object.keys(Q).filter(i => !m.includes(i))); st.rv = mix([...m, ...rest.slice(0, Math.max(4, 10 - m.length))]); save(); render(); scrollTo(0, 0); }
});
document.addEventListener("submit", e => { if (e.target.closest("[data-mt]")) { e.preventDefault(); return; } const f = e.target.closest("[data-ty]"); if (!f) return; e.preventDefault(); const id = f.dataset.ty, v = f.v.value.trim(); if (!v) { f.v.focus(); return; }
  const gr = grade(Q[f.closest(".q").dataset.base], v); answer(id, gr.near ? { v, ok: true, near: gr.near } : { v, ok: gr.ok }); });
function drawMaster(f) { f.closest(".tool").querySelector(".mout").innerHTML = masterOut(Number(f.a.value), Number(f.b.value), Number(f.d.value)); }
document.addEventListener("input", e => { if (e.target.id === "gs") { gq = e.target.value; drawGloss(); return; } const f = e.target.closest("[data-mt]"); if (f) drawMaster(f); });
addEventListener("hashchange", () => { if (curView) pos[curView] = scrollY; render(); scrollTo(0, pos[curView] || 0); });
render();
if (location.hash.length > 1 && !views.some(v => v.id === location.hash.slice(1))) { const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }
}

start();
})();
