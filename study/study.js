// Brova study page engine: one chapter per page, loaded from
// data/study/<course>/chNN.json (checked by scripts/lib/validate-study.js at build time).
// The page is built from HTML strings, unlike the exam pages. That is allowed here only
// because every string is either escaped with esc() or is chapter HTML that the build
// has checked against a short list of tags with no attributes (see docs/designs/study.md).
"use strict";
(() => {
const COURSE_RE = /^[a-z]{2,5}[0-9]{3,5}$/, CH_RE = /^[0-9]{1,2}$/;
const root = document.documentElement, main = document.getElementById("main");
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const chapterLink = (course, n) => `chapter.html?${new URLSearchParams({ course, ch: String(n) })}`;

function fail(title, detail) {
  main.innerHTML = `<div class="err"><h2>${esc(title)}</h2>${detail ? `<p>${esc(detail)}</p>` : ""}<p><a href="index.html">See all chapters</a></p></div>`;
}
async function getJson(url) {
  let r;
  try { r = await fetch(url, { cache: "no-cache" }); } catch (e) { throw new Error("Could not reach the site. Check your connection."); }
  if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
  try { return await r.json(); } catch (e) { throw new Error(`Could not read ${url}`); }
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
const toQ = j => j.type === "typed"
  ? { q: j.question, x: j.explanation, t: 1, s: j.answer, a: [j.answer, ...(j.accept || [])] }
  : { q: j.question, x: j.explanation, o: [[j.answer, ""], ...j.wrong.map(w => [w.text, w.why])] };
const c = { id: "ch" + D.chapter, n: D.chapter, name: D.title, short: D.short, min: D.minutes, big: D.big, map: D.map, sec: {}, parts: {}, quiz: {} };
for (const s of D.sections) { c.sec[s.id] = { t: s.title, h: s.html, cue: [s.cue.q, s.cue.a], chk: toQ(s.check) }; if (s.part) c.parts[s.id] = s.part; }
for (const q of D.quiz) c.quiz[q.id] = toQ(q);
const CH = [c];
const courseInfo = INDEX && INDEX.courses.find(x => x.code === D.course);
const courseName = courseInfo ? courseInfo.name.en : D.course;
const siblings = courseInfo ? courseInfo.chapters.map(x => x.chapter) : [];
const prevCh = siblings.filter(n => n < c.n).pop(), nextCh = siblings.find(n => n > c.n);
const chTitle = n => { const x = courseInfo && courseInfo.chapters.find(y => y.chapter === n); return x ? x.title : ""; };
document.title = `Ch ${c.n}: ${c.name} · ${D.course} · Brova`;
root.style.setProperty("--c", `var(--k${c.n % 4})`);

const KEY = `brova-study:${course}:ch${pad(c.n)}`, MODEKEY = "brova-study-mode";
let st = {}; try { st = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
if (!st || typeof st !== "object" || Array.isArray(st)) st = {};
for (const k of ["a", "ord", "quiz", "fx", "qo"]) if (!st[k] || typeof st[k] !== "object") st[k] = {};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };

const T = s => s.replace(/\{([a-z0-9]+)(?:\|([^}]+))?\}/g, (m, k, l) => G[k] ? `<button class="term" type="button" aria-haspopup="dialog" data-t="${k}">${l || esc(G[k][0])}</button>` : (l || k));
const canon = s => String(s).toLowerCase().replace(/[^a-z0-9^]/g, "");
const words = s => " " + String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
const shuffle = n => { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const mix = arr => shuffle(arr.length).map(i => arr[i]);
/* typo distance: insert, delete, change or swap two neighbouring letters each count as 1 */
function dist(a, b) { const d = []; for (let i = 0; i <= a.length; i++) { d[i] = [i]; for (let j = 1; j <= b.length; j++) d[i][j] = i ? 0 : j; }
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) { d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); }
  return d[a.length][b.length]; }
function grade(q, v) { const n = canon(v); if (q.a.some(x => canon(x) === n)) return { ok: true };
  for (const x of q.a) { const cc = canon(x); if (/[a-z]/.test(cc) && cc.length >= 5 && n[0] === cc[0] && dist(n, cc) <= (cc.length >= 10 ? 2 : 1)) return { ok: true, near: x }; } return { ok: false }; }

const Q = {}, QCH = {}, QKIND = {};
CH.forEach(c => { c.secIds = Object.keys(c.sec).map(k => c.id + "-" + k); c.quizIds = Object.keys(c.quiz).map(k => c.id + "-" + k);
  for (const k in c.sec) { const id = c.id + "-" + k; Q[id] = c.sec[k].chk; QCH[id] = c; QKIND[id] = "quick check"; }
  for (const k in c.quiz) { const id = c.id + "-" + k; Q[id] = c.quiz[k]; QCH[id] = c; QKIND[id] = "quiz"; } });
/* drop saved answers for questions that no longer exist */
for (const id of Object.keys(st.a)) if (!Q[id.replace(/^r-/, "")]) { delete st.a[id]; delete st.ord[id]; delete st.fx[id]; }

/* ---------- theme ---------- */
const modeic = document.getElementById("modeic");
const SUN = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>`;
const MOON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>`;
function applyUI() { const ui = root.dataset.mode || "dark"; if (root.dataset.ui !== ui) root.dataset.ui = ui;
  document.querySelectorAll(".seg [data-setmode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.setmode === ui)));
  const to = ui === "dark" ? "paper" : "dark", lab = `Switch to ${to} mode`; modeic.dataset.setmode = to; modeic.setAttribute("aria-label", lab); modeic.title = lab; modeic.innerHTML = to === "paper" ? SUN : MOON; }
function setMode(m) { root.dataset.mode = m; try { localStorage.setItem(MODEKEY, m); } catch (e) {} applyUI(); }
applyUI();

/* ---------- balanced answer positions ---------- */
function ensureOrders(ids) { const cnt = [0, 0, 0, 0], seq = []; let changed = false;
  const posOf = id => { const o = st.ord[id]; return Array.isArray(o) && o.length === 4 ? o.indexOf(0) : -1; };
  ids.forEach(id => { const p = posOf(id); if (p >= 0) cnt[p]++; });
  for (const id of ids) { const q = Q[id.replace(/^r-/, "")]; if (!q || q.t) continue; let p = posOf(id);
    if (p < 0) { const cand = [0, 1, 2, 3].filter(i => !(seq.length > 1 && seq[seq.length - 1] === i && seq[seq.length - 2] === i));
      const low = Math.min(...cand.map(i => cnt[i])), best = cand.filter(i => cnt[i] === low); p = best[Math.floor(Math.random() * best.length)];
      const rest = mix([1, 2, 3]); st.ord[id] = [0, 1, 2, 3].map(i => i === p ? 0 : rest.pop()); cnt[p]++; changed = true; }
    seq.push(p); }
  if (changed) save(); }
function quizOrder(c) { let o = st.qo[c.id]; if (!Array.isArray(o) || o.length !== c.quizIds.length || !c.quizIds.every(id => o.includes(id))) { o = mix(c.quizIds); st.qo[c.id] = o; save(); } return o; }

/* ---------- views ---------- */
const views = [{ id: c.id, l: "Ch " + c.n, ln: "Ch " + c.n, s: c.short }, { id: "review", l: "Review", s: "misses" }, { id: "glossary", l: "Glossary", ln: "Terms", s: Object.keys(G).length + " terms" }];
const tabs = document.getElementById("tabs");
tabs.innerHTML = views.map(v => `<button class="tab" type="button" data-go="${v.id}"${v.id === c.id ? ` style="--tc:var(--c)"` : ""}>${v.ln ? `<span class="w">${esc(v.l)}</span><span class="n">${esc(v.ln)}</span>` : `<span>${esc(v.l)}</span>`}<small class="w"></small><small class="n"></small></button>`).join("");
const pos = {}; let curView = null, gq = "";

function qHTML(id, baseId) {
  const b = baseId || id, q = Q[b], a = st.a[id]; let body = "", fb = "";
  if (q.t) {
    body = a ? `<div class="typed"><input value="${esc(a.v)}" disabled aria-label="Your answer"></div>` : `<form class="typed" data-ty="${id}"><input name="v" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Type your answer" aria-label="Your answer"><button class="btn fill">Check</button><button class="btn ghost" type="button" data-show="${id}">Show answer</button></form>`;
    if (a) fb = a.ok ? `<span class="k">Correct.</span> ${a.near ? `Accepted, but check the spelling: <b>${esc(a.near)}</b>. ` : ""}${esc(q.x)}` : `<span class="k">${a.v ? "Not quite." : "Answer:"}</span> ${a.v ? "The answer is " : ""}<b>${esc(q.s)}</b>. ${esc(q.x)}`;
  } else {
    const ord = Array.isArray(st.ord[id]) && st.ord[id].length === 4 ? st.ord[id] : [0, 1, 2, 3];
    body = `<div class="opts">${ord.map((oi, p) => { const r = a && oi === 0, w = a && a.p === oi && oi !== 0; return `<button type="button" class="opt${r ? " right" : ""}${w ? " wrong" : ""}" data-q="${id}" data-o="${oi}"${a ? " disabled" : ""}><span class="L">${"ABCD"[p]}</span><span class="tx">${esc(q.o[oi][0])}</span>${r ? `<span class="tag">${a.ok ? "Your answer, correct" : "Correct answer"}</span>` : w ? `<span class="tag">Your answer</span>` : ""}</button>`; }).join("")}</div>`;
    if (a) fb = a.ok ? `<div><span class="k">Correct.</span> ${esc(q.x)}</div>` : `<div><span class="k">Not quite.</span> Why "${esc(q.o[a.p][0])}" is wrong: ${esc(q.o[a.p][1])}</div><div><span class="k ok">Right answer:</span> ${esc(q.o[0][0])}. ${esc(q.x)}</div>`;
  }
  return `<div class="q" id="q-${id}" data-base="${b}"><p class="qq">${esc(q.q)}</p>${body}${a ? `<div class="fb ${a.ok ? "ok" : "no"}" tabindex="-1">${fb}</div>` : ""}</div>`;
}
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
function crumb() { return `<p class="crumb"><a href="index.html">Study</a> · ${esc(D.course)} ${esc(courseName)}</p>`; }
function progHTML(c) { const s = quizStats(c); return `<div class="prog"><i data-prog="${c.id}" style="width:${s.done / s.n * 100}%"></i></div><p class="score" data-score="${c.id}">${s.ok} of ${s.done} correct · ${s.n - s.done} left</p>`; }
function partHTML(p) { return `<div class="part"><div class="label">${esc(p.label)}</div><h2>${esc(p.title)}</h2>${p.intro ? `<p>${esc(p.intro)}</p>` : ""}</div>`; }
function chapterView(c) {
  ensureOrders(c.secIds); const qids = quizOrder(c); ensureOrders(qids);
  const open = st.quiz[c.id], secs = Object.entries(c.sec), nx = nextOf(c.id);
  return `${crumb()}<h1>Chapter ${c.n}: ${esc(c.name)}</h1><p class="meta">About ${c.min} minutes · ${secs.length} sections · ${secs.length + qids.length} questions · tap or hover any <span class="dot">dotted term</span> for an explanation</p>
  <div class="big"><div class="label">The big picture</div>${T(c.big)}</div>
  <div class="cmap"><h3>How the key ideas connect</h3>${c.map.map(r => `<div class="crow">${T("{" + r[0] + "}")}<i>${esc(r[1])}</i>${T("{" + r[2] + "}")}</div>`).join("")}</div>
  ${secs.map(([k, s], i) => `${c.parts[k] ? partHTML(c.parts[k]) : ""}<section class="sec" id="${c.id}-${k}"><h2><span>${i + 1}</span>${esc(s.t)}</h2>${T(s.h)}
    <div class="check"><div class="label">Quick check</div>${qHTML(c.id + "-" + k)}</div>
    <div class="cue"><button type="button" data-cue aria-expanded="false"><b>Recall:</b> ${esc(s.cue[0])}</button><div class="ans">${esc(s.cue[1])}</div></div></section>`).join("")}
  <section class="quiz" id="${c.id}-quiz"><h2>End-of-chapter quiz</h2>
  ${open ? `${progHTML(c)}${qids.map(id => qHTML(id)).join("")}<div class="result" data-res="${c.id}">${resultHTML(c)}</div>`
  : `<p>${qids.length} questions mixing multiple choice and typed answers, in a new order each time you restart. Read the sections first, then start when you're ready. Typing an answer from memory is harder, and that's why it sticks.</p><button class="btn fill" type="button" data-start="${c.id}">Start the quiz</button>`}
  </section>
  <div class="foot row"><button class="btn ghost" type="button" data-clear="${c.id}">Clear my answers for this chapter</button>${nx ? `<button class="btn" type="button" data-go="${nx.id}">Next: ${nx.l} →</button>` : ""}</div>
  ${D.source ? `<p class="src">Based on: ${esc(D.source)}</p>` : ""}${pagerHTML()}`;
}
function resultHTML(c) { const s = quizStats(c); if (s.done < s.n) return `<span class="score">Answer all ${s.n} to see your result.</span>`;
  const miss = s.ids.filter(i => !st.a[i].ok).length, nx = nextOf(c.id);
  return `<h2>${s.ok} / ${s.n}</h2><p>${miss ? `You missed ${miss}. They're saved in Review, so you can retry them later or now.` : "Perfect score. Nice."}</p><div class="row">${miss ? `<button class="btn fill" type="button" data-retry="${c.id}">Retry the ones I missed</button>` : ""}<button class="btn ghost" type="button" data-reset="${c.id}">Restart quiz</button>${nx ? `<button class="btn" type="button" data-go="${nx.id}">Next: ${nx.l} →</button>` : ""}</div>`; }

function missSummary() { const m = missed(), q = m.filter(id => QKIND[id] === "quiz").length;
  return m.length ? `You have <b>${m.length}</b> missed question${m.length === 1 ? "" : "s"} to redo (${m.length - q} quick check${m.length - q === 1 ? "" : "s"}, ${q} from the quiz). Get one right here and it leaves the list.` : `No missed questions right now. A round still mixes in random questions from the whole chapter.`; }
function reviewTail(items) { const done = items.filter(id => st.a["r-" + id]), ok = done.filter(id => st.a["r-" + id].ok).length;
  return `${done.length === items.length ? `<h2>${ok} / ${items.length}</h2><p>${missSummary()}</p>` : ""}<div class="row"><button class="btn fill" type="button" data-mix>New round</button></div>`; }
function reviewProg(items) { const done = items.filter(id => st.a["r-" + id]), ok = done.filter(id => st.a["r-" + id].ok).length; return [done.length / items.length * 100, `${ok} of ${done.length} correct · ${items.length - done.length} left`]; }
function reviewView() {
  const items = (st.rv || []).filter(id => Q[id]);
  let html = `${crumb()}<h1>Review round</h1><p class="meta">Mixes questions from every section of chapter ${c.n} on purpose. Jumping between topics makes you pick the right idea yourself, just like the exam. Best done again 1 to 3 days later.</p>`;
  if (!items.length) return html + `<div class="result"><p>${missSummary()}</p><button class="btn fill" type="button" data-mix>Start a review round</button><p class="score" style="margin-top:10px">A round = every miss + a few random questions from this chapter, shuffled. Your answers are saved in this browser only.</p></div>`;
  ensureOrders(items.map(id => "r-" + id)); const [w, t] = reviewProg(items);
  html += `<div class="prog"><i id="rprog" style="width:${w}%"></i></div><p class="score" id="rscore">${t}</p>`;
  html += items.map(id => `<div class="label rlab">Chapter ${QCH[id].n} · ${QKIND[id]}</div>${qHTML("r-" + id, id)}`).join("");
  return html + `<div class="result" id="rres">${reviewTail(items)}</div>`;
}
function gfind(f) { const keys = Object.keys(G), qc = canon(f), qw = words(f).trim();
  const alpha = (a, b) => G[a][0].localeCompare(G[b][0], undefined, { sensitivity: "base" });
  if (!qc) return keys.sort(alpha);
  const score = k => { const g = G[k], n = canon(g[0]), fu = canon(g[1]);
    if (n === qc || fu === qc) return 0; if (n.startsWith(qc)) return 1; if (n.includes(qc) || words(g[1]).includes(" " + qw)) return 2; if (fu.includes(qc)) return 3;
    if (words(g[2] + " " + g[3] + " " + g[4]).includes(" " + qw)) return 4; return 9; };
  return keys.map(k => [k, score(k)]).filter(x => x[1] < 9).sort((a, b) => a[1] - b[1] || alpha(a[0], b[0])).map(x => x[0]); }
function relHTML(k) { return G[k][5].split(" ").filter(r => G[r]).map(r => `<button class="term" type="button" aria-haspopup="dialog" data-t="${r}">${esc(G[r][0])}</button>`); }
const sample = Object.values(G).map(g => g[0]).filter(n => n.length <= 12).slice(0, 2);
function drawGloss() { const ks = gfind(gq), l = document.getElementById("glist"), cn = document.getElementById("gcount"); if (!l) return;
  cn.textContent = gq.trim() ? `${ks.length} match${ks.length === 1 ? "" : "es"}` : "";
  l.innerHTML = ks.length ? ks.map(k => { const g = G[k]; return `<div class="gitem"><h3>${esc(g[0])}${g[1] !== g[0] ? `<small>${esc(g[1])}</small>` : ""}</h3><p>${esc(g[2])}</p><p><span class="k2">In plain words</span>${esc(g[3])}</p><p><span class="k2">Background</span>${esc(g[4])}</p>${relHTML(k).length ? `<p><span class="k2">Related</span>${relHTML(k).join(" · ")}</p>` : ""}</div>`; }).join("") : `<p class="meta">No term matches that. Try an abbreviation or a single word.</p>`; }
function glossView() { return `${crumb()}<h1>Glossary</h1><p class="meta">${Object.keys(G).length} terms from chapter ${c.n}. Search by name, abbreviation or meaning; related terms open their own card.</p><input class="gsearch" id="gs" type="search" placeholder="Search a term${sample.length ? `, e.g. ${esc(sample.join(" or "))}` : ""}" value="${esc(gq)}" aria-label="Search glossary" autocomplete="off" spellcheck="false"><p class="score" id="gcount" aria-live="polite"></p><div id="glist"></div>`; }

function cur() { const h = location.hash.slice(1); return views.some(v => v.id === h) ? h : c.id; }
function render(keep) { curView = cur(); const cc = CH.find(x => x.id === curView); hidePop();
  const y = scrollY; main.innerHTML = cc ? chapterView(cc) : curView === "review" ? reviewView() : glossView(); drawTabs(curView);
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
document.addEventListener("keydown", e => { if (e.key === "Escape" && pop.classList.contains("show")) closePop(); });

/* ---------- clicks ---------- */
document.addEventListener("click", e => {
  const t = e.target.closest(".term");
  if (t) { e.preventDefault(); showPop(t.dataset.t, t, "click"); if (e.detail === 0) document.getElementById("poph").focus(); return; }
  const pn = e.target.closest("[data-pin]"); if (pn) { pmode = pmode === "pin" ? "click" : "pin"; pop.classList.toggle("pinned", pmode === "pin"); pn.textContent = pmode === "pin" ? "Pinned" : "Pin"; pn.setAttribute("aria-pressed", String(pmode === "pin")); return; }
  if (e.target.closest("[data-close]")) { closePop(); return; }
  if (pop.classList.contains("show") && !pop.contains(e.target) && pmode !== "pin") { hidePop(); if (sheetMQ.matches) return; }
  const sm = e.target.closest("[data-setmode]"); if (sm) { setMode(sm.dataset.setmode); return; }
  const g = e.target.closest("[data-go]"); if (g) { const v = g.dataset.go; if (v === curView) scrollTo(0, 0); else location.hash = v; return; }
  const o = e.target.closest(".opt"); if (o && !o.disabled) { const oi = +o.dataset.o; answer(o.dataset.q, { p: oi, ok: oi === 0 }); return; }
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
document.addEventListener("submit", e => { const f = e.target.closest("[data-ty]"); if (!f) return; e.preventDefault(); const id = f.dataset.ty, v = f.v.value.trim(); if (!v) { f.v.focus(); return; }
  const gr = grade(Q[f.closest(".q").dataset.base], v); answer(id, gr.near ? { v, ok: true, near: gr.near } : { v, ok: gr.ok }); });
document.addEventListener("input", e => { if (e.target.id === "gs") { gq = e.target.value; drawGloss(); } });
addEventListener("hashchange", () => { if (curView) pos[curView] = scrollY; render(); scrollTo(0, pos[curView] || 0); });
render();
if (location.hash.length > 1 && !views.some(v => v.id === location.hash.slice(1))) { const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }
}

start();
})();
