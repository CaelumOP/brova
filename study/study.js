// Brova study page engine: 3-column desktop reading shell (sticky section TOC + reading
// progress + right margin term rail), collapsed Quick Check gates, 1-card Sort-It drill,
// clean Trace start state, active Master Theorem presets, Active Recall quiz toggle.
// A course with "studyLayout": "steps" in config.json shows one section, and one question, at a time.
// Builds HTML strings checked against ALLOWED_TAGS by scripts/lib/validate-study.js.
"use strict";
(() => {
const COURSE_RE = /^[a-z]{2,5}[0-9]{3,5}$/, CH_RE = /^[0-9]{1,2}$/;
const root = document.documentElement, main = document.getElementById("main");
const { esc, fmtMath, powers, fmtGlossMath, pad, canon, words, mix, shuffle, grade, toQ, getJson, loadState, saveState, recordVisit, makeQuiz, crumbHTML, srsRecord, srsForgetChapter, slideTag, NOT_SLIDES } = window.BrovaStudy;
const chapterLink = (course, n) => `chapter?${new URLSearchParams({ course, ch: String(n) })}`;

function fail(title, detail) {
  root.dataset.layout = "page";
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

/* O(n log n) and T(n − 1) stay on one line: no line break at their spaces */
const together = data => JSON.parse(JSON.stringify(data), (k, v) => typeof v === "string" ? v.replace(/(?:^|[^A-Za-z])[A-Za-zΘΩ]\((?:[^()<>]|\([^()<>]*\)|<\/?(?:su[bp]|i|b)>){1,40}\)/g, m => m[0] + m.slice(1).replace(/ /g, "\u00a0")) : v);

function run(D, INDEX, course) {
const courseInfo = INDEX && INDEX.courses.find(x => x.code === D.course), STEPS = courseInfo?.studyLayout === "steps";
if (STEPS) D = together(D);
const G = {};
for (const [k, g] of Object.entries(D.glossary)) G[k] = [g.name, g.full, [g.what].flat().join(" "), g.plain, g.background, (g.related || []).join(" "), [g.what].flat(), [g.slide ?? []].flat()];
const EXACT = D.sections.some(s => s.blocks); // the lesson quotes its slides word for word (slide blocks)
const c = { id: "ch" + D.chapter, n: D.chapter, name: D.title, short: D.short, min: D.minutes, big: D.big, map: D.map, sec: {}, parts: {}, quiz: {} };
for (const s of D.sections) { c.sec[s.id] = { t: s.title, h: s.html, b: s.blocks, x: s.extras || [], cue: [s.cue.q, [s.cue.a].flat(), [s.cue.slide ?? []].flat()], chk: toQ(s.check) }; if (s.part) c.parts[s.id] = s.part; }
const RULES = D.rules || [];
for (const q of D.quiz) c.quiz[q.id] = toQ(q);
const CH = [c];
const courseName = courseInfo ? courseInfo.name.en : D.course;
root.dataset.layout = STEPS ? "steps" : "page";
const siblings = courseInfo && !D.label ? courseInfo.chapters.filter(x => !x.label).map(x => x.chapter) : [];
const tag = D.label || `Ch ${c.n}`, full = D.label || `Chapter ${c.n}`, lower = D.label ? "this page" : `chapter ${c.n}`;
const prevCh = siblings.filter(n => n < c.n).pop(), nextCh = siblings.find(n => n > c.n);
const chName = n => { const x = courseInfo.chapters.find(y => y.chapter === n); return `Ch ${n}: ${x.title}`; };
const courseLink = `../?${new URLSearchParams({ course: D.course })}`;
document.querySelector(".top .home").href = courseLink;
document.title = `${D.label ? c.name : `${tag}: ${c.name}`} · ${D.course} · Brova`;
root.style.setProperty("--c", `var(--k${c.n % 4})`);

recordVisit({
  url: `study/chapter?course=${encodeURIComponent(course)}&ch=${encodeURIComponent(String(c.n))}`,
  title: `${tag}: ${c.name}`,
  course: D.course,
  meta: c.min ? `${c.min} min` : "",
});

const KEY = `brova-study:${course}:ch${pad(c.n)}`;
const st = loadState(KEY);
for (const k of ["a", "ord", "quiz", "fx", "qo", "ex", "tr", "so", "od", "bg"]) if (!st[k] || typeof st[k] !== "object") st[k] = {};
const save = () => saveState(KEY, st);
const openChecks = new Set();
const sortNext = new Map(); // sortId -> true when waiting for "Next item" after answering current item

const T = s => s.replace(/\{([a-z0-9]+)(?:\|([^}]+))?\}/g, (m, k, l) => G[k] ? `<span class="term" role="button" tabindex="0" aria-haspopup="dialog" data-t="${k}">${l || esc(G[k][0])}</span>` : (l || k));
const P = STEPS ? t => powers(fmtMath(t)) : esc; // a plain field, with its powers and indexes
const crowTerm = k => T("{" + k + "}").replace(/>([^<]+)</g, (m, t) => ">" + t.replace(/\S+-\S+/g, w => `<span class="nb">${w}</span>`) + "<");

const Q = {}, QCH = {}, QKIND = {};
CH.forEach(c => { c.secIds = Object.keys(c.sec).map(k => c.id + "-" + k); c.quizIds = Object.keys(c.quiz).map(k => c.id + "-" + k);
  for (const k in c.sec) { const id = c.id + "-" + k; Q[id] = c.sec[k].chk; QCH[id] = c; QKIND[id] = "quick check"; }
  for (const k in c.quiz) { const id = c.id + "-" + k; Q[id] = c.quiz[k]; QCH[id] = c; QKIND[id] = "quiz"; } });
for (const id of Object.keys(st.a)) if (!Q[id.replace(/^r-/, "")]) { delete st.a[id]; delete st.ord[id]; delete st.fx[id]; }

const { ensureOrders, qHTML, revealOpts } = makeQuiz({
  st, Q: id => Q[id], save,
  isRecall: () => !STEPS && Boolean(st.recall), fmt: STEPS ? P : fmtMath, brief: STEPS,
  slideHref: (id, n) => `#${c.id}-sl${n}`,
});

/* questions new to a quiz already under way go after the ones it has */
function quizOrder(c) { let o = st.qo[c.id];
  if (!Array.isArray(o) || o.length !== c.quizIds.length || !c.quizIds.every(id => o.includes(id))) {
    const begun = Array.isArray(o) && c.quizIds.some(id => st.a[id]) ? [...new Set(o)].filter(id => c.quizIds.includes(id)) : [];
    o = [...begun, ...mix(c.quizIds.filter(id => !begun.includes(id)))]; st.qo[c.id] = o; save(); }
  return o; }

const views = STEPS ? [{ id: c.id, l: tag }, { id: "rules", l: "Summary" }, { id: "review", l: "Redo" }]
  : [{ id: c.id, l: tag, ln: tag, s: c.short }, ...(RULES.length ? [{ id: "rules", l: D.sheet ? "Summary" : "Rules", s: D.sheet ? "one-page sheet" : "formula sheet" }] : []), { id: "review", l: "Review", s: "misses" }, { id: "glossary", l: "Glossary", ln: "Terms", s: Object.keys(G).length + " terms" }];
const tabs = document.getElementById("tabs");
if (!STEPS) tabs.innerHTML = views.map(v => `<button class="tab" type="button" data-go="${v.id}"${v.id === c.id ? ` style="--tc:var(--c)"` : ""}>${v.ln ? `<span class="w">${esc(v.l)}</span><span class="n">${esc(v.ln)}</span>` : `<span>${esc(v.l)}</span>`}<small class="w"></small><small class="n"></small></button>`).join("");
const pos = {}; let curView = null, gq = "", activeTerm = null, tocObserver = null;

function stats(ids) { const d = ids.filter(i => st.a[i]); return { ids, n: ids.length, done: d.length, ok: d.filter(i => st.a[i].ok || (STEPS && st.fx[i])).length }; }
const quizStats = c => stats(quizOrder(c));
const chStats = c => stats([...c.secIds, ...c.quizIds]);
function missed() { return Object.keys(st.a).filter(id => !id.startsWith("r-") && Q[id] && !st.a[id].ok && !st.fx[id]); }
function updateTabFade() {
  const more = tabs.scrollWidth - tabs.scrollLeft - tabs.clientWidth > 4;
  tabs.classList.toggle("fade-right", more);
}
function drawTabs(cur) {
  tabs.querySelectorAll(".tab").forEach(b => { const v = views.find(v => v.id === b.dataset.go), on = v.id === cur, cc = CH.find(x => x.id === v.id); let w = v.s, n = "";
    b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    if (cc) { const k = chStats(cc); if (k.done) { w = `${k.ok}/${k.n}`; n = w; } }
    if (v.id === "review") { const m = missed().length; w = m ? m + " to redo" : "misses"; n = m ? String(m) : ""; }
    b.querySelector("small.w").textContent = w; b.querySelector("small.n").textContent = n; });
  const a = tabs.querySelector(".tab.on"); if (a) { const l = a.offsetLeft - tabs.offsetLeft, r = l + a.offsetWidth; if (l < tabs.scrollLeft) tabs.scrollLeft = l - 8; else if (r > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = r - tabs.clientWidth + 8; }
  updateTabFade();
}
tabs.addEventListener("scroll", updateTabFade, { passive: true });
addEventListener("resize", updateTabFade);
const nextOf = id => views[views.findIndex(v => v.id === id) + 1];
function pagerHTML() {
  if (prevCh === undefined && nextCh === undefined) return "";
  return `<nav class="pager" aria-label="Other chapters">${prevCh !== undefined ? `<a class="btn ghost" href="${esc(chapterLink(course, prevCh))}">← ${esc(chName(prevCh))}</a>` : "<span></span>"}${nextCh !== undefined ? `<a class="btn" href="${esc(chapterLink(course, nextCh))}">${esc(chName(nextCh))} →</a>` : ""}</nav>`;
}
function crumb() {
  if (D.label || siblings.length <= 1) return crumbHTML(courseLink, `${D.course} ${courseName}`, full);
  const opts = siblings.map(n => `<option value="${n}"${n === c.n ? " selected" : ""}>${esc(chName(n))}</option>`).join("");
  return `<nav class="crumb" aria-label="Breadcrumb"><a href="../">All courses</a><span class="sep" aria-hidden="true"> / </span><a href="${esc(courseLink)}">${esc(`${D.course} ${courseName}`)}</a><span class="sep" aria-hidden="true"> / </span><select class="crumb-select" aria-label="Switch chapter">${opts}</select></nav>`;
}
function progHTML(c) { const s = quizStats(c); return `<div class="prog"><i data-prog="${c.id}" style="width:${s.done / s.n * 100}%"></i></div><p class="score" data-score="${c.id}">${s.ok} of ${s.done} correct · ${s.n - s.done} left</p>`; }
function partHTML(p) { return `<div class="part"><div class="label">${esc(p.label)}</div><h2>${esc(p.title)}</h2>${p.intro ? `<p>${esc(p.intro)}</p>` : ""}</div>`; }

/* ---------- slide blocks: the lecturer's words with their slide number, and everything else in a labeled box ---------- */
const slideTags = ns => ns.map(n => slideTag(`#${c.id}-sl${n}`, n)).join(" ");
// one line of code alone wraps on a small screen; a block of code scrolls, so its lines stay lines
const S = html => T(html).replace(/<pre>(?=[^\n]*?<\/pre>)/g, '<pre class="one">');
// a slide's picture stands above its closing callout, as on the slide
const CALLOUT = /<div class="note">(?:(?!<\/?div\b).)*<\/div>$/s;
function blocksHTML(blocks, seen = null) {
  return blocks.map(b => {
    if (b.extra) return `<div class="xt">${NOT_SLIDES}${T(b.extra)}</div>`;
    const id = seen && !seen.has(b.slide) ? ` id="${c.id}-sl${b.slide}"` : ""; if (seen) seen.add(b.slide);
    const html = b.html ?? "", foot = b.picture ? html.match(CALLOUT)?.[0] ?? "" : "", top = html.slice(0, html.length - foot.length);
    return `<div class="sl"${id}>${slideTags([b.slide])}${b.title ? `<h3>${esc(b.title)}</h3>` : ""}${S(top)}
    ${b.picture ? `<div class="part-l">The words in the slide's picture</div>${S(b.picture)}${S(foot)}` : ""}
    ${b.notes ? `<div class="part-l">The doctor's note under slide ${b.slide}</div>${T(b.notes)}` : ""}
    ${b.fix ? `<div class="fix"><span class="fixl">Correction</span>${T(b.fix)}</div>` : ""}</div>`; }).join("");
}
const keyHTML = () => `<div class="key"><p><span class="sl-n">Slide ${D.sections.flatMap(s => s.blocks).find(b => b.slide).slide}</span> The doctor's words, exactly as they are on that slide.</p><p>${NOT_SLIDES} A simple explanation to help you understand.</p>${D.sections.some(s => s.blocks.some(b => b.fix)) ? `<p><span class="fixl">Correction</span> The slide has a mistake. The doctor's words stay, and the right version is next to them.</p>` : ""}</div>`;

function tocLinksHTML(secs) {
  return [
    `<a class="toc-link" href="#${c.id}-big">Big picture</a>`,
    ...secs.map(([k, s], i) => `<a class="toc-link" data-toc="${c.id}-${k}" href="#${c.id}-${k}"><span class="toc-n">${i + 1}</span><span>${esc(s.t)}</span></a>`),
    `<a class="toc-link" data-toc="${c.id}-quiz" href="#${c.id}-quiz">End-of-chapter quiz</a>`,
  ].join("");
}

function checkBlockHTML(id) {
  const answered = Boolean(st.a[id]);
  const show = answered || openChecks.has(id) || Boolean(st.showAllChecks);
  if (!show) {
    return `<div class="check check-gate" id="chk-${id}"><div class="check-gate-row"><span class="label">Quick check</span><button type="button" class="btn sm" data-open-check="${id}">Test this section</button></div></div>`;
  }
  return `<div class="check" id="chk-${id}"><div class="check-head"><span class="label">Quick check</span>${answered ? "" : `<button type="button" class="check-hide" data-close-check="${id}">Hide</button>`}</div>${qHTML(id)}</div>`;
}

function marginIndexHTML() {
  const keys = Object.keys(G);
  if (!keys.length) return "";
  const shown = keys.slice(0, 16);
  const rest = keys.length - shown.length;
  return `<div class="margin-index"><div class="margin-index-head"><span class="k2">Key terms</span><span class="cnt">${keys.length}</span></div><div class="margin-chips">${shown.map(k => `<button type="button" class="term" data-t="${esc(k)}">${esc(G[k][0])}</button>`).join("")}</div>${rest > 0 ? `<button type="button" class="margin-more" data-go="glossary">+ ${rest} more in Glossary →</button>` : ""}</div>`;
}
/* what a term is: in the words of a slide when there is one that says it */
function whatHTML(k) { const g = G[k];
  if (!EXACT) return `<span class="k2">What it is</span><p>${fmtGlossMath(g[2])}</p>`;
  return `${g[7].length ? slideTags(g[7]) : `<span class="k2">What it is</span>${NOT_SLIDES}`}${g[6].map(t => `<p>${esc(t)}</p>`).join("")}`; }
const meaningHTML = k => `<div class="tfield"><span class="k2">In plain words</span><p>${fmtGlossMath(G[k][3])}</p></div><div class="tfield"><span class="k2">Background</span><p>${fmtGlossMath(G[k][4])}</p></div>${EXACT ? `<p class="nfs-l">Plain words and background are not from the slides.</p>` : ""}`;
/* a term where space is short: what it is, then the same in plain words, with no labels */
const termHTML = k => `<div class="st-term">${EXACT ? whatHTML(k) : `<p>${P(G[k][2])}</p>`}<p class="pl">${P(G[k][3])}</p></div>`;
function termCardInner(k, showPin) {
  const g = G[k], pin = pmode === "pin";
  if (STEPS) return `<div class="ctl"><button type="button" data-close aria-label="Close">✕</button></div><h4 id="poph" tabindex="-1">${P(g[0])}</h4>${termHTML(k)}`;
  const rel = relHTML(k);
  return `${showPin ? `<div class="ctl"><button type="button" class="pin" data-pin aria-pressed="${pin}">${pin ? "Pinned" : "Pin"}</button><button type="button" data-close aria-label="Close">✕</button></div>` : `<button type="button" class="margin-back" data-margin-close aria-label="Back to all key terms">← All terms</button>`}
  ${showPin ? `<h4 id="poph" tabindex="-1">${esc(g[0])}</h4>` : `<h3 id="mrailh" tabindex="-1">${esc(g[0])}</h3>`}
  ${g[1] && g[1] !== g[0] ? `<p class="full">${esc(g[1])}</p>` : ""}
  <div class="tfield">${whatHTML(k)}</div>
  ${meaningHTML(k)}
  ${rel.length ? `<div class="rel">${rel.join("")}</div>` : ""}`;
}

const mapHTML = () => `<div class="cmap"><h2>How the key ideas connect</h2>${EXACT ? NOT_SLIDES : ""}${c.map.map(r => `<p class="crow">${crowTerm(r[0])} <i>${esc(r[1])}</i>&nbsp;${crowTerm(r[2])}</p>`).join("")}</div>`;
const sourceHTML = () => `${D.source ? `<p class="src">Based on: ${esc(D.source)}</p>` : ""}${D.leftOut ? `<p class="src">Every other slide is in this lesson word for word. Left out: ${D.leftOut.map(x => `slide ${x.slide} (${esc(x.why)})`).join(", ")}.</p>` : ""}`;
function chapterView(c) {
  ensureOrders(c.secIds); const qids = quizOrder(c); ensureOrders(qids);
  if (STEPS) return stepHTML(c);
  const open = st.quiz[c.id], secs = Object.entries(c.sec), nx = nextOf(c.id);
  const links = tocLinksHTML(secs), seen = new Set();
  const sectionHTML = k => { const { html, rest } = lessonParts(k, seen); return html + rest.map(([x, id]) => extraHTML(id, x)).join(""); };
  const body = `${crumb()}<h1>${D.label ? esc(c.name) : `${esc(full)}: ${esc(c.name)}`}</h1>
  <p class="meta">${c.min ? `About ${c.min} minutes · ` : ""}${secs.length} sections · ${secs.length + qids.length} questions · tap or hover any <span class="dot">dotted term</span> for its note</p>
  <details class="toc-mobile"><summary>Jump to section (${secs.length})</summary><nav class="toc-list" aria-label="Chapter sections">${links}</nav></details>
  ${EXACT ? keyHTML() : ""}
  <div class="big" id="${c.id}-big"><div class="label">The big picture</div>${EXACT ? NOT_SLIDES : ""}${T(c.big)}</div>
  ${mapHTML()}
  <div class="study-opts"><label class="tog-sm"><input type="checkbox" id="show-all-checks"${st.showAllChecks ? " checked" : ""}> Always expand quick checks</label></div>
  ${secs.map(([k, s], i) => `${c.parts[k] ? partHTML(c.parts[k]) : ""}<section class="sec" id="${c.id}-${k}"><h2><span>${i + 1}</span>${esc(s.t)}</h2>${sectionHTML(k)}
    ${checkBlockHTML(c.id + "-" + k)}
    <div class="cue"><button type="button" data-cue aria-expanded="false"><b>Recall:</b> ${esc(s.cue[0])}</button><div class="ans">${s.cue[2].length ? slideTags(s.cue[2]) : ""}${s.cue[1].map(t => `<p>${esc(t)}</p>`).join("")}</div></div></section>`).join("")}
  <section class="quiz" id="${c.id}-quiz">
    <div class="quiz-head"><h2>End-of-chapter quiz</h2><label class="tog-sm"><input type="checkbox" id="recall-toggle"${st.recall ? " checked" : ""}> Hide choices first (active recall)</label></div>
    ${open ? `${progHTML(c)}${qids.map(id => qHTML(id)).join("")}<div class="result" data-res="${c.id}">${resultHTML(c)}</div>`
    : `<p>${qids.length} multiple-choice questions, shuffled on restart. Every wrong answer explains why it is wrong.</p><button class="btn fill" type="button" data-start="${c.id}">Start the quiz</button>`}
  </section>
  <div class="foot row"><button class="btn ghost" type="button" data-clear="${c.id}">Clear my answers for this chapter</button>${nx ? `<button class="btn" type="button" data-go="${nx.id}">Next: ${nx.l} →</button>` : ""}</div>
  ${sourceHTML()}${pagerHTML()}`;

  const railNote = activeTerm && G[activeTerm]
    ? `<div class="margin-card">${termCardInner(activeTerm, false)}</div>`
    : marginIndexHTML();

  return `<div class="study-shell">
    <aside class="toc-rail" aria-label="On this page">
      <div class="toc-sticky">
        <div class="toc-head"><span>On this page</span><span class="toc-pct" id="toc-pct">0%</span></div>
        <div class="toc-prog"><i id="toc-prog-bar"></i></div>
        <nav class="toc-list">${links}</nav>
      </div>
    </aside>
    <div class="study-main">${body}</div>
    <aside class="margin-rail" id="margin-rail" aria-label="Term explanation">${railNote}</aside>
  </div>`;
}
function resultHTML(c) { const s = quizStats(c); if (s.done < s.n) return `<span class="score">Answer all ${s.n} to see your result</span>`;
  const miss = s.ids.filter(i => !st.a[i].ok).length, nx = nextOf(c.id);
  return `<h2>${s.ok} / ${s.n}</h2><p>${miss ? `You missed ${miss}. They're saved in Review, so you can retry them later or now.` : `All ${s.n} correct`}</p><div class="row">${miss ? `<button class="btn fill" type="button" data-retry="${c.id}">Retry the ones I missed</button>` : ""}<button class="btn ghost" type="button" data-reset="${c.id}">Restart quiz</button>${nx ? `<button class="btn" type="button" data-go="${nx.id}">Next: ${nx.l} →</button>` : ""}</div>`; }

/* the text of a section: a drawing goes where the text has <div class="draw"></div>, in order.
   Returns the text and the extras that are not in it yet. */
function lessonParts(k, seen) {
  const s = c.sec[k], ids = s.x.map((x, j) => `${c.id}-${k}-x${j}`), figs = s.x.map((x, j) => j).filter(j => s.x[j].kind === "figure"), used = new Set();
  const html = s.b ? blocksHTML(s.b, seen) : T(s.h).replace(/<div class="draw"><\/div>/g, () => { const j = figs.shift(); if (j === undefined) return ""; used.add(j); return extraHTML(ids[j], s.x[j]); });
  return { html, rest: s.x.map((x, j) => [x, ids[j]]).filter((r, j) => !used.has(j)) };
}

/* ---------- one step at a time (studyLayout "steps"): a section, or a question, and nothing else ----------
   The address names the step (#ch7-s2, #ch7-quiz), so the phone's Back button goes to the one before.
   What is not the lesson itself waits behind Practice, or in the menu of the top bar. */
const stepIds = [...Object.keys(c.sec), "quiz"];
const stepLink = k => `#${c.id}-${k}`;
let practiceOpen = "", practiceAt = 0, quizAt = null, redoAt = null, menu = null;
function stepAt() {
  const h = location.hash.slice(1), m = new RegExp(`^${c.id}-(s\\d+|quiz)(?![a-z0-9])`).exec(h), sl = new RegExp(`^${c.id}-sl(\\d+)$`).exec(h);
  const asked = m ? m[1] : sl ? (D.sections.find(s => s.blocks?.some(b => b.slide === +sl[1])) || {}).id : null;
  const at = [asked, st.at, stepIds[0]].find(x => stepIds.includes(x));
  if (st.at !== at) { st.at = at; save(); }
  if (asked !== at) history.replaceState(history.state, "", stepLink(at)); // each step has its own address, so Back works
  return at;
}
/* practice, one piece at a time: the section's drills, then its quick check, then its recall question */
const drills = k => lessonParts(k, new Set()).rest.filter(([x]) => x.kind !== "figure");
const practiceParts = k => [...drills(k).map(([x, id]) => () => extraHTML(id, x)), () => qHTML(`${c.id}-${k}`), () => recallHTML(k)];
const practiceHTML = k => practiceParts(k)[practiceAt]();
const practiceName = k => practiceOpen !== k ? "Practice" : practiceAt < practiceParts(k).length - 1 ? "More practice" : "Hide practice";
function recallHTML(k) { const [q, a, sl] = c.sec[k].cue;
  return `<div class="cue"><p class="qq">${P(q)}</p><button class="btn" type="button" data-cue aria-expanded="false">Show the answer</button><div class="ans">${sl.length ? slideTags(sl) : ""}${a.map(t => `<p>${P(t)}</p>`).join("")}</div></div>`; }
function stepHTML(c) {
  const k = stepAt(); if (k === "quiz") return quizStepHTML(c);
  const s = c.sec[k], part = c.parts[k], text = lessonParts(k, new Set()), next = stepIds[stepIds.indexOf(k) + 1]; if (practiceOpen !== k) practiceOpen = "";
  return `<section class="sec st-one" id="${c.id}-${k}">${part ? `<div class="label">${esc(part.label)}: ${esc(part.title)}</div>` : ""}<h1 tabindex="-1">${esc(s.t)}</h1>${part?.intro ? `<p>${esc(part.intro)}</p>` : ""}
  ${text.html}${text.rest.map(([x, id]) => x.kind === "figure" ? extraHTML(id, x) : "").join("")}
  <div class="st-practice" id="practice" tabindex="-1"${practiceOpen ? "" : " hidden"}>${practiceOpen ? practiceHTML(k) : ""}</div>
  <div class="st-go"><button class="btn" type="button" data-practice="${k}" aria-expanded="${Boolean(practiceOpen)}" aria-controls="practice">${practiceName(k)}</button><a class="btn fill" href="${stepLink(next)}">${next === "quiz" ? "Quiz" : "Next"}</a></div></section>`;
}
const nextChapter = cls => nextCh === undefined ? "" : `<a class="btn${cls}" href="${esc(chapterLink(course, nextCh))}">Next chapter</a>`;
const openQuestions = c => quizOrder(c).filter(id => !st.a[id]);
/* the first of these after the one on screen, or from the start again */
const after = (ids, at, left) => left.find(id => ids.indexOf(id) > ids.indexOf(at)) || left[0];
const questionHTML = (title, id, base, goId, go) => `<section class="quiz st-one"${goId === "quiz-go" ? ` id="${c.id}-quiz"` : ""}><h1 class="st-sr" tabindex="-1">${title}</h1>${qHTML(id, base)}<div class="st-go" id="${goId}">${go}</div></section>`;
function quizGoHTML(c) { return `<button class="btn fill" type="button" data-qnext${st.a[quizAt] ? "" : " hidden"}>${openQuestions(c).length ? "Next question" : "See my result"}</button>`; }
function quizStepHTML(c) {
  const ids = quizOrder(c), box = html => `<section class="quiz st-one" id="${c.id}-quiz">${html}</section>`;
  if (!st.quiz[c.id]) return box(`<h1 tabindex="-1">Quiz</h1><p>${ids.length} questions, one at a time.</p><div class="st-go">${nextChapter("")}<button class="btn fill" type="button" data-start="${c.id}">Start the quiz</button></div>`);
  if (!ids.includes(quizAt)) quizAt = openQuestions(c)[0] || null;
  if (quizAt) return questionHTML(`Question ${ids.indexOf(quizAt) + 1}`, quizAt, quizAt, "quiz-go", quizGoHTML(c));
  const { ok, n } = quizStats(c);
  return box(`<h1 tabindex="-1">${ok} of ${n} right</h1><div class="st-go">${nextChapter(ok === n ? " fill" : "")}${ok === n ? "" : `<a class="btn fill" href="#review">Redo the ones I missed</a>`}</div><button class="btn ghost sm st-again" type="button" data-reset="${c.id}">Start the quiz again</button>`);
}
function quizNext(c) { quizAt = after(quizOrder(c), quizAt, openQuestions(c)) || "done"; }
/* only what was missed, one question at a time, until each one is right */
function redoNext() { const ids = [...c.secIds, ...quizOrder(c)], m = missed(); redoAt = after(ids, redoAt, ids.filter(id => m.includes(id))) || null;
  if (redoAt) { delete st.a["r-" + redoAt]; delete st.ord["r-" + redoAt]; ensureOrders(["r-" + redoAt]); } }
const lessonLink = cls => `<a class="btn${cls}" href="${stepLink(stepIds.includes(st.at) ? st.at : stepIds[0])}">Back to the lesson</a>`;
function redoGoHTML() { const left = missed().length; return `${lessonLink(left ? "" : " fill")}${left ? `<button class="btn fill" type="button" data-rnext${st.a["r-" + redoAt] ? "" : " hidden"}>Next question</button>` : ""}`; }
function redoView() { if (!redoAt || st.a["r-" + redoAt]) redoNext();
  return redoAt ? questionHTML("Redo the ones I missed", "r-" + redoAt, redoAt, "redo-go", redoGoHTML())
    : `<section class="quiz st-one"><h1 tabindex="-1">Nothing to redo</h1><div class="st-go">${lessonLink(" fill")}</div></section>`; }
/* the chapter on one page: the big picture, the rules, and every term, folded. An address opens its part:
   #rules-2 (a rule), #glossary (the terms), #glossary-heap (one term) */
function summaryView() { const keys = gfind("");
  return `<section class="st-one"><h1 tabindex="-1">${esc(D.sheet || "Summary")}</h1>${EXACT ? keyHTML() + NOT_SLIDES : ""}<div>${T(c.big)}</div>
  ${RULES.map((r, i) => `<div class="rule" id="rules-${i}"><h2>${esc(r.t)}</h2>${r.blocks ? blocksHTML(r.blocks) : T(r.h)}</div>`).join("")}
  <details class="st-terms" id="glossary"${/^#glossary(-|$)/.test(location.hash) ? " open" : ""}><summary>${keys.length} terms</summary>${keys.map(k => `<h3 id="glossary-${k}">${P(G[k][0])}</h3>${termHTML(k)}`).join("")}</details>
  ${sourceHTML()}<div class="st-go">${lessonLink("")}</div></section>`; }

/* the top bar says where you are; everything else is in one menu */
function drawNow() { const el = document.getElementById("now"), bar = document.getElementById("now-bar"); if (!el) return;
  let t = full, w = 0; const n = stepIds.length - 1;
  if (curView === "review") { const m = missed().length; t = m ? `${m} to redo` : full; }
  else if (curView === c.id && st.at !== "quiz") { const i = stepIds.indexOf(st.at) + 1; t = `${full} · ${i} of ${n}`; w = i / n; }
  else if (curView === c.id) { const ids = quizOrder(c), i = ids.indexOf(quizAt) + 1; t = st.quiz[c.id] && i ? `Quiz · ${i} of ${ids.length}` : full; w = st.quiz[c.id] ? quizStats(c).done / ids.length : 0; }
  el.textContent = t; bar.style.width = `${Math.round(w * 100)}%`; }
function menuHTML() {
  const at = curView === c.id ? st.at : curView, m = missed().length;
  const link = (id, label, note = "") => `<a class="st-mi${at === id ? " on" : ""}" href="${stepIds.includes(id) ? stepLink(id) : `#${id}`}"${at === id ? ` aria-current="page"` : ""}><span>${esc(label)}</span>${note ? `<small>${note}</small>` : ""}</a>`;
  return `<div class="st-mh"><a class="btn sm" href="${esc(courseLink)}">All chapters</a><button type="button" class="st-more" data-menu-close aria-label="Close the menu">${ICON_X}</button></div>
  <nav aria-label="Sections"><b>${D.label ? esc(c.name) : `${esc(full)}: ${esc(c.name)}`}</b>${Object.entries(c.sec).map(([k, s], i) => link(k, `${i + 1}. ${s.t}`)).join("")}</nav>
  <nav aria-label="More in this chapter">${link("quiz", "Quiz", st.quiz[c.id] ? `${quizStats(c).done} of ${c.quizIds.length}` : "")}${link("rules", D.sheet || "Summary")}${m ? link("review", "Redo the ones I missed", m) : ""}</nav>
  <div class="row"><button type="button" class="btn sm" data-menu-search>Search</button></div>
  <button class="st-clear" type="button" data-clear="${c.id}">Clear my answers for this chapter</button>`;
}
const ICON_X = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
const ICON_MORE = `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>`;
const themeButton = document.getElementById("modeic"); // the sun and moon button of the top bar: here it stands in the menu
function openMenu() {
  if (!menu) { menu = document.createElement("dialog"); menu.className = "st-menu"; menu.setAttribute("aria-label", "Chapter menu"); document.body.append(menu); }
  menu.innerHTML = menuHTML(); menu.querySelector(".row").append(themeButton); hidePop(); menu.showModal(); menu.querySelector(".st-mi.on")?.scrollIntoView({ block: "nearest" });
}
if (STEPS) {
  const wrap = document.querySelector(".top .wrap");
  wrap.insertAdjacentHTML("beforeend", `<span class="st-now" id="now"></span><button type="button" class="st-more" data-menu aria-haspopup="dialog" aria-label="Chapter menu">${ICON_MORE}</button>`);
  wrap.insertAdjacentHTML("afterend", `<div class="st-line"><i id="now-bar"></i></div>`);
  document.addEventListener("click", e => {
    if (e.target.closest("[data-menu]")) { openMenu(); return; }
    if (menu?.open && (e.target === menu || e.target.closest(".st-menu a, [data-menu-close], [data-menu-search]"))) menu.close();
    if (e.target.closest("[data-menu-search]")) { document.getElementById("search-btn").click(); return; }
    const pr = e.target.closest("[data-practice]");
    if (pr) { const k = pr.dataset.practice, box = document.getElementById("practice");
      if (practiceOpen !== k) { practiceOpen = k; practiceAt = 0; } else if (practiceAt < practiceParts(k).length - 1) practiceAt++; else practiceOpen = "";
      box.hidden = !practiceOpen; box.innerHTML = practiceOpen ? practiceHTML(k) : "";
      pr.textContent = practiceName(k); pr.setAttribute("aria-expanded", String(Boolean(practiceOpen))); if (practiceOpen) { box.scrollIntoView(); box.focus({ preventScroll: true }); } return; }
    const nx = e.target.closest("[data-qnext],[data-rnext]");
    if (nx) { if (nx.matches("[data-qnext]")) quizNext(c); else redoNext(); render(); scrollTo(0, 0); main.querySelector("h1")?.focus({ preventScroll: true }); }
  });
}

/* ---------- worked examples, traces and tools ---------- */
const EXTRA = {};
function extraHTML(id, x) { EXTRA[id] = x; return XRENDER[x.kind](id); }
/* a drill that names its slides uses their words; any other piece is ours */
const origin = x => !EXACT || !x ? "" : x.slide ? `<span class="org">Words from ${slideTags([x.slide].flat())}</span>` : NOT_SLIDES;
function head(label, title, x) { return `<div class="xhead"><span class="label">${esc(label)}</span><b>${esc(title)}</b>${origin(x)}</div>`; }
function exampleHTML(id) {
  const x = EXTRA[id], steps = x.steps, n = Math.min(+st.ex[id] || 0, steps.length), done = n >= steps.length, nx = steps[n];
  return `<div class="ex" id="${id}">${head(x.label || "Worked example", x.title, x)}<div class="exq">${T(x.problem)}</div>
  ${n ? `<ol class="steps">${steps.slice(0, n).map(s => `<li><div class="do">${T(s.do)}</div>${s.why ? `<p class="why"><span class="k2">Why</span>${P(s.why)}</p>` : ""}</li>`).join("")}</ol>` : ""}
  ${done ? `${x.answer ? `<div class="exa"><span class="k2">Answer</span>${T(x.answer)}</div>` : ""}<div class="row"><button class="btn ghost sm" type="button" data-exreset="${id}">Hide the steps and try again</button></div>`
  : `<div class="nextstep">${nx.ask ? `<p class="ask"><b>Your turn first.</b> ${P(nx.ask)}</p>` : n ? "" : `<p class="ask">Try it on paper first, then open one step at a time and compare.</p>`}<div class="row"><button class="btn fill sm" type="button" data-exnext="${id}">Show step ${n + 1} of ${steps.length}</button>${n < steps.length - 1 ? `<button class="btn ghost sm" type="button" data-exall="${id}">Show all steps</button>` : ""}</div></div>`}</div>`;
}
function trState(id) { const t = st.tr[id]; return t && typeof t === "object" && t.p && typeof t.p === "object" ? t : (st.tr[id] = { n: 0, p: {} }); }
function traceHTML(id) {
  const x = EXTRA[id], t = trState(id), n = Math.min(+t.n || 0, x.rows.length), nx = x.rows[n], cols = x.cols.length;
  const asked = x.rows.slice(0, n).map((r, i) => r.ask && t.p[i] !== undefined ? +t.p[i] === r.ask.answer : null).filter(v => v !== null);
  const rowHTML = (r, i) => { const pk = t.p[i], said = r.ask && pk !== undefined;
    const fb = said ? (+pk === r.ask.answer ? `<span class="k ok">You predicted it.</span> ` : `<span class="k no">You said “${P(r.ask.options[+pk] || "")}”, but it's “${P(r.ask.options[r.ask.answer])}”.</span> `) : "";
    return `<tr${i === n - 1 ? ` class="new"` : ""}>${r.cells.map(cl => `<td>${T(cl)}</td>`).join("")}</tr>${r.note || said ? `<tr class="tnote"><td colspan="${cols}">${fb}${r.note ? T(r.note) : ""}</td></tr>` : ""}`; };
  let foot;
  if (n >= x.rows.length) foot = `${x.result ? `<div class="exa">${T(x.result)}</div>` : ""}${asked.length ? `<p class="score">You predicted ${asked.filter(Boolean).length} of ${asked.length} steps right.</p>` : ""}<div class="row"><button class="btn ghost sm" type="button" data-trreset="${id}">Start over</button></div>`;
  else if (nx.ask) foot = `<div class="pred"><p><b>Predict step ${n + 1}:</b> ${P(nx.ask.q)}</p><div class="row">${nx.ask.options.map((o, oi) => `<button class="btn sm" type="button" data-tpick="${id}" data-o="${oi}">${P(o)}</button>`).join("")}</div><div class="row" style="margin-top:8px"><button class="btn ghost sm" type="button" data-trnext="${id}">Just show it</button><button class="btn ghost sm" type="button" data-trall="${id}">Show every step</button></div></div>`;
  else foot = `<div class="row"><button class="btn fill sm" type="button" data-trnext="${id}">${n ? "Next step" : "Start"} (${n + 1} of ${x.rows.length})</button>${n < x.rows.length - 1 ? `<button class="btn ghost sm" type="button" data-trall="${id}">Show every step</button>` : ""}</div>`;
  const body = n === 0
    ? STEPS ? "" : `<p class="trace-ready">${x.rows.length} steps · click Start to reveal the trace one row at a time</p>`
    : `<div class="tscroll"><table class="trace"><thead><tr>${x.cols.map(h => `<th>${T(h)}</th>`).join("")}</tr></thead><tbody>${x.rows.slice(0, n).map(rowHTML).join("")}</tbody></table></div>`;
  return `<div class="tr" id="${id}">${head("Step through it", x.title, x)}${x.intro ? T(x.intro) : ""}${body}${foot}</div>`;
}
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
/* ---------- Sort it: single focused card queue instead of a 48-button wall ---------- */
function soState(id, n) { let t = st.so[id]; if (!t || typeof t !== "object" || !Array.isArray(t.o) || t.o.length !== n || !t.p || typeof t.p !== "object") t = st.so[id] = { o: shuffle(n), p: {} }; return t; }
function sortHTML(id) {
  const x = EXTRA[id], t = soState(id, x.items.length);
  const done = t.o.filter(i => t.p[i] !== undefined);
  const ok = done.filter(i => +t.p[i] === x.items[i].bin).length;
  const remaining = t.o.filter(i => t.p[i] === undefined);
  const waitingItem = sortNext.has(id) ? sortNext.get(id) : null;
  const curIdx = waitingItem !== null && t.p[waitingItem] !== undefined ? waitingItem : remaining[0];
  const allDone = remaining.length === 0 && waitingItem === null;

  let stage = "";
  if (!allDone && curIdx !== undefined) {
    const it = x.items[curIdx];
    const pk = t.p[curIdx];
    const said = pk !== undefined;
    const right = said && +pk === it.bin;
    stage = `<div class="sort-stage${said ? (right ? " ok" : " no") : ""}">
      <div class="stx">${T(it.t)}</div>
      ${said
        ? `<p class="sfb"><span class="k">${right ? "Correct:" : `Not ${esc(x.bins[+pk] || "")}. It's`}</span> <b>${esc(x.bins[it.bin])}</b>. ${T(it.why)}</p>
           <div class="row" style="margin-top:8px"><button class="btn fill sm" type="button" data-snext="${id}">${remaining.length ? "Next item →" : "See summary"}</button></div>`
        : `<div class="row sbins" role="group" aria-label="Pick a category">${x.bins.map((b, bi) => `<button class="btn sm" type="button" data-spick="${id}" data-i="${curIdx}" data-b="${bi}">${esc(b)}</button>`).join("")}</div>`}
    </div>`;
  }

  const completed = done.filter(i => i !== waitingItem);
  const log = completed.length
    ? `<details class="sort-log"${allDone ? " open" : ""}><summary>Sorted items (${ok}/${completed.length} right)</summary><ol class="sitems">${completed.map(i => {
        const it = x.items[i], pk = +t.p[i], right = pk === it.bin;
        return `<li class="sitem ${right ? "ok" : "no"}"><div class="stx">${T(it.t)}</div><p class="sfb"><span class="k">${right ? "Right:" : `Picked ${esc(x.bins[pk] || "")} →`}</span> <b>${esc(x.bins[it.bin])}</b>. ${T(it.why)}</p></li>`;
      }).join("")}</ol></details>`
    : "";

  const foot = allDone
    ? `<p class="score">Finished: ${ok} of ${x.items.length} right</p><div class="row" style="margin-top:8px"><button class="btn ghost sm" type="button" data-sreset="${id}">Shuffle and try again</button></div>`
    : `<p class="score">Item ${Math.min(done.length + (waitingItem !== null ? 0 : 1), x.items.length)} of ${x.items.length} · ${ok} right so far</p>`;

  return `<div class="srt" id="${id}">${head("Sort it", x.title, x)}${x.intro ? T(x.intro) : `<p class="meta">Classify one item at a time. Feedback appears immediately.</p>`}
  <div class="prog"><i style="width:${Math.round(100 * completed.length / x.items.length)}%"></i></div>
  ${stage}${foot}${log}</div>`;
}

function odState(id, n) { let t = st.od[id]; if (!t || typeof t !== "object" || !Array.isArray(t.o) || t.o.length !== n) t = st.od[id] = { o: shuffle(n), n: 0, m: 0, w: null }; return t; }
function orderHTML(id) {
  const x = EXTRA[id], t = odState(id, x.steps.length), n = Math.min(+t.n || 0, x.steps.length), done = n >= x.steps.length;
  const placed = `<ol class="oplaced">${x.steps.slice(0, n).map((s, i) => `<li${i === n - 1 ? ` class="new"` : ""}>${T(s)}</li>`).join("")}</ol>`;
  const wrong = !done && t.w !== null && t.w !== undefined && x.steps[t.w] ? `<p class="ofb"><span class="k">Not yet.</span> “${esc(strip(x.steps[t.w]))}” comes later. ${n ? `What comes right after “${esc(strip(x.steps[n - 1]))}”?` : "Which step comes first?"}</p>` : "";
  return `<div class="ord" id="${id}">${head("Put it in order", x.title, x)}${x.intro ? T(x.intro) : `<p class="meta">Tap the step that comes ${n ? "next" : "first"}.</p>`}${n ? placed : ""}
  ${done ? `${x.result ? `<div class="exa">${T(x.result)}</div>` : ""}<p class="score">${t.m ? `Done with ${t.m} wrong tap${t.m === 1 ? "" : "s"}.` : "Perfect order, no wrong taps."}</p><div class="row"><button class="btn ghost sm" type="button" data-oreset="${id}">Shuffle and try again</button></div>`
  : `${wrong}<div class="opool">${t.o.filter(i => i >= n).map(i => `<button class="btn sm" type="button" data-opick="${id}" data-i="${i}">${T(x.steps[i])}</button>`).join("")}</div><p class="score">Step ${n + 1} of ${x.steps.length}${t.m ? ` · ${t.m} wrong tap${t.m === 1 ? "" : "s"}` : ""}</p>`}</div>`;
}
const strip = h => T(h).replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const MATRIX = { lv: ["Low", "Medium", "High"], cell: [["Low", "Low", "Medium"], ["Low", "Medium", "High"], ["Medium", "High", "High"]] };
function matrixOut(l, i) { const r = MATRIX.cell[i][l];
  return `<p><b>Likelihood ${MATRIX.lv[l].toLowerCase()}</b> and <b>impact ${MATRIX.lv[i].toLowerCase()}</b> give a <span class="rlv r${r[0]}">${r} risk</span>.</p><p class="meta">${r === "High" ? "High-likelihood, high-impact risks are where planning focuses first: they demand urgent attention." : r === "Low" ? "Low risks may be managed with less immediate resources, or accepted as residual risk." : "Medium risks sit between: they are dealt with after the high ones, using your scoring system to decide."}</p>`; }
function matrixHTML(id) {
  return `<div class="tool" id="${id}">${head("Try it", "Risk matrix: likelihood × impact")}<p class="meta">Tap a square. The level comes from the risk matrix on the slides.</p>
  <div class="tscroll"><table class="rmx"><tbody>${[2, 1, 0].map(i => `<tr><th scope="row">${i === 2 ? `<span class="ax">Impact</span>` : ""}${MATRIX.lv[i]}</th>${[0, 1, 2].map(l => { const r = MATRIX.cell[i][l]; return `<td><button type="button" class="rc r${r[0]}" data-rm="${id}" data-l="${l}" data-i="${i}" aria-pressed="${l === 2 && i === 2}" aria-label="Likelihood ${MATRIX.lv[l]}, impact ${MATRIX.lv[i]}: ${r}">${r}</button></td>`; }).join("")}</tr>`).join("")}
  <tr><th></th>${MATRIX.lv.map(v => `<th scope="col">${v}</th>`).join("")}</tr><tr><th></th><th colspan="3" class="ax">Likelihood</th></tr></tbody></table></div>
  <div class="rmout" aria-live="polite">${matrixOut(2, 2)}</div></div>`;
}
function bgState(id) { let t = st.bg[id]; if (!t || typeof t !== "object" || !Array.isArray(t.w)) t = st.bg[id] = { w: [], f: 0 }; return t; }
const codeLine = (s, i) => `<span class="ln">${i + 1}</span><span class="cx">${esc(s) || " "}</span>`;
function bugHTML(id) {
  const x = EXTRA[id], t = bgState(id), found = !!t.f, w = t.w.map(Number).filter(i => i !== x.bug); // a tap saved before the snippet was edited may now be the bug
  const line = (s, i) => { const cls = found && i === x.bug ? " hit" : w.includes(i) ? " miss" : "";
    return found || w.includes(i) ? `<div class="cl${cls}">${codeLine(s, i)}</div>` : `<button type="button" class="cl" data-bpick="${id}" data-i="${i}" aria-label="Line ${i + 1}: ${esc(s.trim() || "blank")}">${codeLine(s, i)}</button>`; };
  const miss = w.length ? `${w.length} wrong tap${w.length === 1 ? "" : "s"}` : "";
  return `<div class="bug" id="${id}">${head("Find the bug", x.title, x)}${x.intro ? T(x.intro) : ""}<p class="meta">${found ? "" : "Tap the line that creates the weakness."}${x.lang ? ` <span class="clang">${esc(x.lang)}</span>` : ""}</p>
  <div class="code">${x.lines.map(line).join("")}</div>
  ${found ? `<div class="bfb bad"><p><span class="k">Line ${x.bug + 1}.</span> ${t.s ? "Here is the line." : miss ? `Found after ${miss}.` : "Found first time."}</p>${T(x.why)}</div>
  <div class="label">${x.fix ? "Safer version" : "How to fix it"}</div>${x.fix ? `<div class="code good">${x.fix.map((s, i) => `<div class="cl">${codeLine(s, i)}</div>`).join("")}</div>` : ""}<div class="bfb good">${T(x.fixWhy)}</div>
  <div class="row"><button class="btn ghost sm" type="button" data-breset="${id}">Hide the answer and try again</button></div>`
  : `${w.length ? `<p class="ofb"><span class="k">Not line ${w[w.length - 1] + 1}.</span> ${esc(x.hint || "That line does not let untrusted data or an unchecked value cause harm. Look again.")}</p>` : ""}<div class="row"><button class="btn ghost sm" type="button" data-bshow="${id}">Show me</button></div>`}</div>`;
}
/* ---------- Figure: a slide diagram redrawn from a list of shapes, so it follows the theme ---------- */
const FLINE = 17;
function figText(t, x, y, anchor, cls) { const ls = String(t).split("\n");
  return `<text class="fgt${cls}" x="${x}" y="${y - (ls.length - 1) * FLINE / 2}" text-anchor="${anchor}">${ls.map((l, i) => `<tspan x="${x}" dy="${i ? FLINE : 0}">${esc(l)}</tspan>`).join("")}</text>`; }
function figHead([x1, y1], [x2, y2]) { const a = Math.atan2(y2 - y1, x2 - x1), at = d => `${(x2 - 9 * Math.cos(a + d)).toFixed(1)},${(y2 - 9 * Math.sin(a + d)).toFixed(1)}`;
  return `<polygon class="fgh" points="${x2},${y2} ${at(0.42)} ${at(-0.42)}"/>`; }
function figShape(o) {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2, cls = `fgb ${o.look || "plain"}`, label = o.t ? figText(o.t, cx, cy, "middle", "") : "";
  switch (o.s) {
    case "box": return `<rect class="${cls}" x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="2"/>${label}`;
    case "round": return `<rect class="${cls}" x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="12"/>${label}`;
    case "oval": return `<ellipse class="${cls}" cx="${cx}" cy="${cy}" rx="${o.w / 2}" ry="${o.h / 2}"/>${label}`;
    case "diamond": return `<polygon class="${cls}" points="${cx},${o.y} ${o.x + o.w},${cy} ${cx},${o.y + o.h} ${o.x},${cy}"/>${label}`;
    case "line": return `<polyline class="fgl${o.dash ? " dash" : ""}${o.faint ? " faint" : ""}" points="${o.p.map(q => q.join(",")).join(" ")}"/>${o.arrow ? figHead(o.p.at(-2), o.p.at(-1)) : ""}${o.arrow === "both" ? figHead(o.p[1], o.p[0]) : ""}`;
    case "text": return figText(o.t, o.x, o.y, o.a || "middle", o.bold ? " bold" : "");
    case "start": return `<circle class="fgd" cx="${o.x}" cy="${o.y}" r="7"/>`;
    case "end": return `<circle class="fgb plain" cx="${o.x}" cy="${o.y}" r="9"/><circle class="fgd" cx="${o.x}" cy="${o.y}" r="5"/>`;
    case "actor": return `<path class="fgl" d="M${o.x} ${o.y + 10}v14m-10 -9h20m-10 9l-8 12m8 -12l8 12"/><circle class="fgb plain" cx="${o.x}" cy="${o.y + 5}" r="5"/>`;
    default: return "";
  }
}
function figureHTML(id) { const x = EXTRA[id];
  return `<div class="fig" id="${id}">${head("Diagram", x.title, x)}<div class="tscroll" tabindex="0" role="group" aria-label="${esc(x.title)}"><svg role="img" aria-label="${esc(x.alt)}" width="${x.w}" height="${x.h}" viewBox="0 0 ${x.w} ${x.h}">${x.items.map(figShape).join("")}</svg></div>${x.caption ? T(x.caption) : ""}</div>`; }
const XRENDER = { bug: bugHTML, figure: figureHTML, example: exampleHTML, trace: traceHTML, tool: id => EXTRA[id].tool === "matrix" ? matrixHTML(id) : toolHTML(id), sort: sortHTML, order: orderHTML };
const MASTER_PRESETS = [[2, 2, 1], [5, 2, 2], [2, 2, 2], [8, 2, 2], [7, 2, 2], [1, 2, 0]];
function toolHTML(id) {
  const x = EXTRA[id];
  if (x.tool === "master") return `<div class="tool" id="${id}">${head("Try it", "Master theorem calculator")}<p class="meta">For recurrences T(n) = a·T(n/b) + n<sup>d</sup>. Change a, b or d and watch which case applies. Use d = 0 for constant work f(n) = 1.</p>
    <form class="mt" data-mt="${id}">T(n) = <input name="a" type="number" inputmode="numeric" min="1" step="1" value="2" aria-label="a, number of subproblems">·T(n / <input name="b" type="number" inputmode="decimal" min="2" step="1" value="2" aria-label="b, shrinking factor">) + n^<input name="d" type="number" inputmode="decimal" min="0" step="any" value="1" aria-label="d, power of n in f(n)"></form>
    <div class="row presets"><span class="k2">Slide examples</span>${MASTER_PRESETS.map(([a, b, d], idx) => `<button class="btn ghost sm" type="button" data-mset="${id}" data-v="${a},${b},${d}" aria-pressed="${idx === 0}">${a === 1 ? "" : a}T(n/${b}) + ${d === 0 ? "1" : d === 1 ? "n" : "n²"}</button>`).join("")}</div>
    <div class="mout" aria-live="polite">${masterOut(2, 2, 1)}</div></div>`;
  return `<div class="tool" id="${id}">${head("Try it", "Watch the work grow")}<p class="meta">Pick an input size n. The table shows how much work each growth rate needs at n and at 2n.</p>
    <div class="sizes" role="group" aria-label="Input size n">${[10, 20, 100, 1000].map(v => `<button type="button" data-gn="${id}" data-v="${v}" aria-pressed="${v === 10}">n = ${v}</button>`).join("")}</div><div class="gout">${growthOut(10)}</div></div>`;
}
function rulesView() { return `${crumb()}<h1>${D.sheet ? esc(D.sheet) : "Rules and formulas"}</h1><p class="meta">${D.sheet ? `${D.label ? "This page" : esc(full)} on one page: the lists, comparisons and steps worth memorising. Keep it open while you practise, or print it.` : `Everything from ${lower} worth memorising, on one page. Keep it open while you practise, or print it.`}</p>
  ${RULES.map(r => `<div class="rule"><h3>${esc(r.t)}</h3>${r.blocks ? blocksHTML(r.blocks) : T(r.h)}</div>`).join("")}`; }

function missSummary() { const m = missed(), q = m.filter(id => QKIND[id] === "quiz").length;
  return m.length ? `You have <b>${m.length}</b> missed question${m.length === 1 ? "" : "s"} to redo (${m.length - q} quick check${m.length - q === 1 ? "" : "s"}, ${q} from the quiz). Get one right here and it leaves the list.` : `No missed questions right now. A round still mixes in random questions from the whole chapter.`; }
function reviewTail(items) { const done = items.filter(id => st.a["r-" + id]), ok = done.filter(id => st.a["r-" + id].ok).length;
  return `${done.length === items.length ? `<h2>${ok} / ${items.length}</h2><p>${missSummary()}</p>` : ""}<div class="row"><button class="btn fill" type="button" data-mix>New round</button></div>`; }
function reviewProg(items) { const done = items.filter(id => st.a["r-" + id]), ok = done.filter(id => st.a["r-" + id].ok).length; return [done.length / items.length * 100, `${ok} of ${done.length} correct · ${items.length - done.length} left`]; }
function reviewView() {
  const items = (st.rv || []).filter(id => Q[id]);
  let html = `${crumb()}<h1>Review round</h1><p class="meta">Mixes questions from every section of ${lower}. Best revisited 1 to 3 days later.</p>`;
  if (!items.length) return html + `<div class="result"><p>${missSummary()}</p><button class="btn fill" type="button" data-mix>Start a review round</button><p class="score" style="margin-top:10px">A round = every miss + random questions from this chapter, shuffled. Saved in this browser.</p></div>`;
  ensureOrders(items.map(id => "r-" + id)); const [w, t] = reviewProg(items);
  html += `<div class="prog"><i id="rprog" style="width:${w}%"></i></div><p class="score" id="rscore">${t}</p>`;
  html += items.map(id => `<div class="label rlab">${esc(full)} · ${QKIND[id]}</div>${qHTML("r-" + id, id)}`).join("");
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
  l.innerHTML = ks.length ? ks.map(k => { const g = G[k]; return `<div class="gitem"><h3>${esc(g[0])}${g[1] !== g[0] ? `<small>${esc(g[1])}</small>` : ""}</h3>${EXACT ? `<div class="tfield">${whatHTML(k)}</div>` : `<p>${fmtGlossMath(g[2])}</p>`}${meaningHTML(k)}${relHTML(k).length ? `<div class="tfield"><span class="k2">Related</span><div class="rel">${relHTML(k).join("")}</div></div>` : ""}</div>`; }).join("") : `<p class="meta">No term matches that. Try an abbreviation or a single word.</p>`; }
function glossView() { return `${crumb()}<h1>Glossary</h1><p class="meta">${Object.keys(G).length} terms from ${lower}. Search by name, abbreviation or meaning; related terms open their own card.</p><input class="gsearch" id="gs" type="search" placeholder="Search a term${sample.length ? `, e.g. ${esc(sample.join(" or "))}` : ""}" value="${esc(gq)}" aria-label="Search glossary" autocomplete="off" spellcheck="false"><p class="score" id="gcount" aria-live="polite"></p><div id="glist"></div>`; }

function setupTocObserver() {
  if (tocObserver) { tocObserver.disconnect(); tocObserver = null; }
  const secEls = [...main.querySelectorAll(".sec, .quiz")];
  if (!secEls.length || typeof IntersectionObserver === "undefined") return;
  const setActive = id => {
    document.querySelectorAll(".toc-link").forEach(a => a.classList.toggle("is-active", a.dataset.toc === id));
  };
  tocObserver = new IntersectionObserver(entries => {
    const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (visible.length) setActive(visible[0].target.id);
  }, { rootMargin: "-72px 0px -65% 0px", threshold: 0 });
  secEls.forEach(s => tocObserver.observe(s));
}

function updateReadingProgress() {
  const bar = document.getElementById("toc-prog-bar");
  const pct = document.getElementById("toc-pct");
  if (!bar && !pct) return;
  const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const v = Math.min(100, Math.max(0, Math.round((scrollY / max) * 100)));
  if (bar) bar.style.width = `${v}%`;
  if (pct) pct.textContent = `${v}%`;
}

function cur() { const h = location.hash.slice(1); if (STEPS && /^(rules|glossary|big)(-|$)/.test(h)) return "rules"; return views.some(v => v.id === h) ? h : c.id; }
function render(keep) { curView = cur(); const cc = CH.find(x => x.id === curView); hidePop();
  const y = scrollY; main.innerHTML = cc ? chapterView(cc) : curView === "review" ? (STEPS ? redoView() : reviewView()) : curView === "rules" ? (STEPS ? summaryView() : rulesView()) : glossView(); drawTabs(curView);
  if (STEPS) drawNow();
  if (curView === "glossary") drawGloss();
  if (cc) { setupTocObserver(); updateReadingProgress(); }
  if (keep) scrollTo(0, y); }
function refreshQ(id) { const el = document.getElementById("q-" + id); if (el) el.outerHTML = qHTML(id, el.dataset.base);
  const cc = CH.find(x => x.quizIds.includes(id));
  if (cc) { const s = quizStats(cc), p = main.querySelector(`[data-prog="${cc.id}"]`), sc = main.querySelector(`[data-score="${cc.id}"]`), r = main.querySelector(`[data-res="${cc.id}"]`);
    if (p) p.style.width = s.done / s.n * 100 + "%"; if (sc) sc.textContent = `${s.ok} of ${s.done} correct · ${s.n - s.done} left`; if (r) r.innerHTML = resultHTML(cc); }
  if (id.startsWith("r-") && !STEPS) { const items = (st.rv || []).filter(i => Q[i]), [w, t] = reviewProg(items), p = document.getElementById("rprog");
    if (p) { p.style.width = w + "%"; document.getElementById("rscore").textContent = t; document.getElementById("rres").innerHTML = reviewTail(items); } }
  const go = document.getElementById("quiz-go") || document.getElementById("redo-go"); if (go) { go.innerHTML = go.id === "quiz-go" ? quizGoHTML(c) : redoGoHTML(); drawNow(); }
  drawTabs(curView);
  const f = document.querySelector(`#q-${id} .fb`); if (f) f.focus({ preventScroll: true }); }
function answer(id, rec) { st.a[id] = rec; const base = id.startsWith("r-") ? id.slice(2) : id; if (id.startsWith("r-") && rec.ok) { st.fx[base] = 1; if (STEPS) st.a[base] = rec; } srsRecord(course, D.chapter, base, Boolean(rec.ok)); save(); refreshQ(id); }
function forget(ids) { ids.forEach(i => { delete st.a[i]; delete st.ord[i]; delete st.fx[i]; }); }

/* ---------- term cards (docked right margin on >=1320px, popover below) ---------- */
const pop = document.getElementById("pop"), sheetMQ = matchMedia("(hover:none),(max-width:600px)"), wideMQ = matchMedia("(min-width:1320px)");
let pmode = null, anchor = null, showT = 0, hideT = 0, raf = 0;
function showMarginTerm(k) {
  const rail = document.getElementById("margin-rail");
  if (!rail || !G[k]) return false;
  activeTerm = k;
  rail.innerHTML = `<div class="margin-card">${termCardInner(k, false)}</div>`;
  return true;
}
function place() { if (sheetMQ.matches) { pop.style.left = pop.style.top = ""; return true; }
  if (!anchor || !anchor.isConnected) return pmode === "pin";
  const r = anchor.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return pmode === "pin";
  const w = pop.offsetWidth, h = pop.offsetHeight; let y = r.bottom + 8; if (y + h > innerHeight - 12) y = Math.max(12, r.top - h - 8);
  pop.style.left = Math.min(Math.max(12, r.left), innerWidth - w - 12) + "px"; pop.style.top = y + "px"; return true; }
function showPop(k, el, mode) {
  if (!G[k]) return;
  if (wideMQ.matches && document.getElementById("margin-rail")) {
    hidePop();
    showMarginTerm(k);
    return;
  }
  clearTimeout(showT); clearTimeout(hideT);
  if (el && !pop.contains(el)) anchor = el;
  pmode = pmode === "pin" ? "pin" : mode;
  pop.innerHTML = termCardInner(k, true);
  pop.classList.add("show");
  pop.classList.toggle("pinned", pmode === "pin");
  place();
}
function hidePop() { clearTimeout(showT); clearTimeout(hideT); pop.classList.remove("show", "pinned"); pmode = null; }
function closePop() { const back = pop.contains(document.activeElement); hidePop(); if (back && anchor && anchor.isConnected) anchor.focus(); }
document.addEventListener("pointerover", e => { if (e.pointerType !== "mouse" || sheetMQ.matches || wideMQ.matches) return;
  if (pop.contains(e.target)) { clearTimeout(hideT); return; }
  const t = e.target.closest(".term"); if (!t || pmode === "click" || pmode === "pin") return;
  clearTimeout(hideT); clearTimeout(showT); showT = setTimeout(() => showPop(t.dataset.t, t, "hover"), 300); });
document.addEventListener("pointerout", e => { if (e.pointerType !== "mouse") return; const t = e.target.closest(".term"), to = e.relatedTarget;
  if (t && !pop.contains(t) && !(to && t.contains(to))) clearTimeout(showT);
  if (pmode !== "hover" || (to && (pop.contains(to) || (anchor && anchor.contains(to))))) return;
  if ((t && !pop.contains(t)) || pop.contains(e.target)) { clearTimeout(hideT); hideT = setTimeout(() => { if (pmode === "hover" && !pop.matches(":hover")) hidePop(); }, 250); } });
addEventListener("scroll", () => {
  updateReadingProgress();
  if (!pop.classList.contains("show") || pmode === "pin" || sheetMQ.matches || raf) return;
  raf = requestAnimationFrame(() => { raf = 0; if (!place()) hidePop(); });
}, { passive: true });
addEventListener("resize", () => { if (pop.classList.contains("show") && !place()) hidePop(); });
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && pop.classList.contains("show")) closePop();
  if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".term")) { e.preventDefault(); e.target.click(); }
});

/* ---------- clicks & changes ---------- */
document.addEventListener("change", e => {
  if (e.target.classList.contains("crumb-select")) { location.href = chapterLink(course, e.target.value); return; }
  if (e.target.id === "show-all-checks") { st.showAllChecks = e.target.checked ? 1 : 0; save(); render(true); return; }
  if (e.target.id === "recall-toggle") { st.recall = e.target.checked ? 1 : 0; save(); render(true); return; }
});
document.addEventListener("click", e => {
  const oc = e.target.closest("[data-open-check]"); if (oc) { const id = oc.dataset.openCheck; openChecks.add(id); const box = document.getElementById("chk-" + id); if (box) box.outerHTML = checkBlockHTML(id); return; }
  const cc = e.target.closest("[data-close-check]"); if (cc) { const id = cc.dataset.closeCheck; openChecks.delete(id); const box = document.getElementById("chk-" + id); if (box) box.outerHTML = checkBlockHTML(id); return; }
  const ro = e.target.closest("[data-reveal-opts]"); if (ro) { const id = ro.dataset.revealOpts; revealOpts(id); const q = document.getElementById("q-" + id); if (q) q.outerHTML = qHTML(id, q.dataset.base); return; }
  if (e.target.closest("[data-margin-close]")) { activeTerm = null; const rail = document.getElementById("margin-rail"); if (rail) rail.innerHTML = marginIndexHTML(); return; }
  const t = e.target.closest(".term");
  if (t) { e.preventDefault(); showPop(t.dataset.t, t, "click"); if (e.detail === 0) (document.getElementById("poph") || document.getElementById("mrailh"))?.focus(); return; }
  const pn = e.target.closest("[data-pin]"); if (pn) { pmode = pmode === "pin" ? "click" : "pin"; pop.classList.toggle("pinned", pmode === "pin"); pn.textContent = pmode === "pin" ? "Pinned" : "Pin"; pn.setAttribute("aria-pressed", String(pmode === "pin")); return; }
  if (e.target.closest("[data-close]")) { closePop(); return; }
  if (pop.classList.contains("show") && !pop.contains(e.target) && pmode !== "pin") { hidePop(); if (sheetMQ.matches) return; }
  const tocA = e.target.closest('.toc-mobile a[href^="#"]');
  if (tocA) {
    e.preventDefault();
    const det = tocA.closest("details");
    if (det) det.open = false;
    const targetId = tocA.getAttribute("href").slice(1);
    const target = document.getElementById(targetId);
    if (target) {
      history.replaceState(null, "", "#" + targetId);
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    return;
  }
  const g = e.target.closest("[data-go]"); if (g) { const v = g.dataset.go; if (v === curView) scrollTo(0, 0); else location.hash = v; return; }
  const o = e.target.closest(".opt"); if (o && !o.disabled) { const oi = +o.dataset.o; answer(o.dataset.q, { p: oi, ok: oi === 0 }); return; }
  const xb = e.target.closest("[data-exnext],[data-exall],[data-exreset],[data-tpick],[data-trnext],[data-trall],[data-trreset]");
  if (xb) { const d = xb.dataset, id = d.exnext || d.exall || d.exreset || d.tpick || d.trnext || d.trall || d.trreset, x = EXTRA[id], el = document.getElementById(id); if (!x || !el) return;
    if (x.kind === "example") { st.ex[id] = d.exreset ? 0 : d.exall ? x.steps.length : Math.min((+st.ex[id] || 0) + 1, x.steps.length); }
    else { const tr = trState(id); if (d.trreset) st.tr[id] = { n: 0, p: {} }; else if (d.trall) tr.n = x.rows.length; else { if (d.tpick) tr.p[tr.n] = +d.o; tr.n = Math.min((+tr.n || 0) + 1, x.rows.length); } }
    save(); el.outerHTML = x.kind === "example" ? exampleHTML(id) : traceHTML(id);
    const nw = document.getElementById(id), f = nw && nw.querySelector(d.exreset || d.trreset ? "button" : ".steps li:last-child, tr.new"); if (f && !(d.exreset || d.trreset)) f.scrollIntoView({ block: "nearest" });
    const b = nw && nw.querySelector("[data-exnext],[data-tpick],[data-trnext],[data-exreset],[data-trreset]"); if (b) b.focus({ preventScroll: true }); return; }
  const bx = e.target.closest("[data-bpick],[data-bshow],[data-breset]");
  if (bx) { const d = bx.dataset, id = d.bpick || d.bshow || d.breset, x = EXTRA[id], el = document.getElementById(id); if (!x || !el) return;
    const bt = bgState(id); if (d.breset) st.bg[id] = { w: [], f: 0 }; else if (d.bshow) { bt.f = 1; bt.s = 1; } else { const i = +d.i; if (i === x.bug) bt.f = 1; else if (!bt.w.includes(i)) bt.w.push(i); }
    save(); el.outerHTML = bugHTML(id); const nw = document.getElementById(id), b = nw.querySelector("[data-bpick],[data-breset]"); if (b) b.focus({ preventScroll: true }); return; }
  const sx = e.target.closest("[data-spick],[data-snext],[data-sreset],[data-opick],[data-oreset]");
  if (sx) { const d = sx.dataset, id = d.spick || d.snext || d.sreset || d.opick || d.oreset, x = EXTRA[id], el = document.getElementById(id); if (!x || !el) return;
    if (x.kind === "sort") {
      if (d.sreset) { delete st.so[id]; sortNext.delete(id); }
      else if (d.snext) { sortNext.delete(id); }
      else { soState(id, x.items.length).p[d.i] = +d.b; sortNext.set(id, +d.i); }
    } else if (d.oreset) delete st.od[id];
    else { const ot = odState(id, x.steps.length), i = +d.i; if (i === +ot.n) { ot.n = +ot.n + 1; ot.w = null; } else { ot.m = (+ot.m || 0) + 1; ot.w = i; } }
    save(); el.outerHTML = XRENDER[x.kind](id);
    const nw = document.getElementById(id);
    const b = nw && nw.querySelector("[data-snext],[data-opick],[data-spick],[data-sreset],[data-oreset]"); if (b) b.focus({ preventScroll: true });
    return; }
  const rm = e.target.closest("[data-rm]"); if (rm) { const box = document.getElementById(rm.dataset.rm); box.querySelectorAll("[data-rm]").forEach(b => b.setAttribute("aria-pressed", String(b === rm))); box.querySelector(".rmout").innerHTML = matrixOut(+rm.dataset.l, +rm.dataset.i); return; }
  const ms = e.target.closest("[data-mset]"); if (ms) { const f = document.querySelector(`[data-mt="${ms.dataset.mset}"]`), [a, b, d] = ms.dataset.v.split(","); f.a.value = a; f.b.value = b; f.d.value = d; drawMaster(f); return; }
  const gn = e.target.closest("[data-gn]"); if (gn) { const box = document.getElementById(gn.dataset.gn); box.querySelectorAll("[data-gn]").forEach(x => x.setAttribute("aria-pressed", String(x === gn))); box.querySelector(".gout").innerHTML = growthOut(+gn.dataset.v); return; }
  const sh = e.target.closest("[data-show]"); if (sh) { answer(sh.dataset.show, { v: "", ok: false }); return; }
  const cu = e.target.closest("[data-cue]"); if (cu) { const w = cu.parentElement; w.classList.toggle("open"); cu.setAttribute("aria-expanded", String(w.classList.contains("open"))); return; }
  const s = e.target.closest("[data-start]"); if (s) { st.quiz[s.dataset.start] = 1; save(); render(true); return; }
  const rt = e.target.closest("[data-retry]"); if (rt) { const chObj = CH.find(x => x.id === rt.dataset.retry); forget(chObj.quizIds.filter(i => st.a[i] && !st.a[i].ok)); quizAt = null; save(); render(true); document.getElementById(chObj.id + "-quiz").scrollIntoView(); return; }
  const rs = e.target.closest("[data-reset]"); if (rs) { const chObj = CH.find(x => x.id === rs.dataset.reset); forget(chObj.quizIds); delete st.qo[chObj.id]; quizAt = null; save(); render(true); document.getElementById(chObj.id + "-quiz").scrollIntoView(); return; }
  const cl = e.target.closest("[data-clear]"); if (cl) { const chObj = CH.find(x => x.id === cl.dataset.clear), n = chStats(chObj).done;
    if (!n) { cl.textContent = "Nothing to clear yet"; return; }
    if (!cl.dataset.armed) { cl.dataset.armed = 1; cl.classList.add("warn"); cl.textContent = `Tap again to clear ${n} answer${n === 1 ? "" : "s"}`; setTimeout(() => { if (cl.isConnected && cl.dataset.armed) { delete cl.dataset.armed; cl.classList.remove("warn"); cl.textContent = "Clear my answers for this chapter"; } }, 5000); return; }
    forget([...chObj.secIds, ...chObj.quizIds]); srsForgetChapter(course, D.chapter); delete st.quiz[chObj.id]; delete st.qo[chObj.id]; openChecks.clear(); quizAt = redoAt = null; practiceOpen = ""; menu?.close(); save(); render(); scrollTo(0, 0); return; }
  if (e.target.closest("[data-mix]")) { Object.keys(st.a).filter(k => k.startsWith("r-")).forEach(k => delete st.a[k]); Object.keys(st.ord).filter(k => k.startsWith("r-")).forEach(k => delete st.ord[k]);
    const m = missed(), rest = mix(Object.keys(Q).filter(i => !m.includes(i))); st.rv = mix([...m, ...rest.slice(0, Math.max(4, 10 - m.length))]); save(); render(); scrollTo(0, 0); }
});
document.addEventListener("submit", e => { if (e.target.closest("[data-mt]")) { e.preventDefault(); return; } const f = e.target.closest("[data-ty]"); if (!f) return; e.preventDefault(); const id = f.dataset.ty, v = f.v.value.trim(); if (!v) { f.v.focus(); return; }
  const gr = grade(Q[f.closest(".q").dataset.base], v); answer(id, gr.near ? { v, ok: true, near: gr.near } : { v, ok: gr.ok }); });
function drawMaster(f) {
  const a = Number(f.a.value), b = Number(f.b.value), d = Number(f.d.value);
  const box = f.closest(".tool");
  box.querySelector(".mout").innerHTML = masterOut(a, b, d);
  box.querySelectorAll("[data-mset]").forEach(btn => {
    const [pa, pb, pd] = btn.dataset.v.split(",").map(Number);
    btn.setAttribute("aria-pressed", String(pa === a && pb === b && pd === d));
  });
}
document.addEventListener("input", e => { if (e.target.id === "gs") { gq = e.target.value; drawGloss(); return; } const f = e.target.closest("[data-mt]"); if (f) drawMaster(f); });
/* the section or quiz the address points at, or null when it names a whole view */
function hashTarget() { const id = location.hash.slice(1); return id && !views.some(v => v.id === id) ? document.getElementById(id) : null; }
addEventListener("hashchange", () => { const from = curView, at = st.at; if (curView) pos[curView] = scrollY; render(); const el = hashTarget();
  const back = !STEPS || curView === "rules" || (curView === c.id && from !== c.id && at === st.at); // from the summary to the line you left
  if (el && !el.matches(".st-one")) el.scrollIntoView(); else scrollTo(0, back && pos[curView] || 0);
  if (STEPS) main.querySelector("h1")?.focus({ preventScroll: true }); });
render();
const first = hashTarget(); if (first && !first.matches(".st-one")) first.scrollIntoView();
}

start();
})();
