// Past exam questions of one chapter, one at a time: study/past?course=cs3019&ch=7#a28.
// The choices keep the order and the letters of the paper. See docs/designs/study.md, "Past exam questions".
"use strict";
(() => {
const { esc, fmtMath, powers, pad, getJson, loadState, saveState, recordVisit, together, codeHTML, figSvg, stepsBar, menuTop, menuEnd } = window.BrovaStudy;
const COURSE_RE = /^[a-z]{2,5}[0-9]{3,5}$/, CH_RE = /^[0-9]{1,2}$/;
const main = document.getElementById("main");

function fail(title, detail) {
  main.innerHTML = `<div class="err"><h2>${esc(title)}</h2>${detail ? `<p>${esc(detail)}</p>` : ""}<p><a href="../">Back to Brova</a></p></div>`;
}

async function start() {
  const p = new URLSearchParams(location.search), course = (p.get("course") || "").toLowerCase(), ch = p.get("ch") || "";
  if (!COURSE_RE.test(course) || !CH_RE.test(ch)) { fail("Invalid link"); return; }
  let data, index;
  try {
    [data, index] = await Promise.all([getJson(`../data/past/${course}/ch${pad(+ch)}.json`), getJson("../data/study/index.json").catch(() => null)]);
  } catch (e) { fail("Could not load these questions", e.message); return; }
  try { run(together(data), index?.courses.find(c => c.code === data.course), course); } catch (e) { console.error(e); fail("These questions could not be displayed", String(e && e.message || e)); }
}

function run(D, info, course) {
const courseLink = `../?${new URLSearchParams({ course: D.course })}`;
const link = (page, n) => `${page}?${new URLSearchParams({ course, ch: String(n) })}`;
const chapter = n => info?.chapters.find(c => c.chapter === n)?.title;
const nextCh = info?.past?.map(p => p.chapter).find(n => n > D.chapter);
const list = D.topics.flatMap((t, i) => t.questions.map(q => ({ ...q, topic: i }))), ids = list.map(q => q.id), Q = Object.fromEntries(list.map(q => [q.id, q]));
const name = `Past exam questions, chapter ${D.chapter}`;
document.querySelector(".top .home").href = courseLink;
document.title = `${name} · ${D.course} · Brova`;
recordVisit({ url: `study/${link("past", D.chapter)}`, title: name, course: D.course, meta: `${ids.length} questions` });

/* answers by id: { p: the choice (-1 for a written question), ok } */
const KEY = `brova-past:${course}:ch${pad(D.chapter)}`, st = loadState(KEY);
if (!st.a || typeof st.a !== "object") st.a = {};
for (const id of Object.keys(st.a)) if (!Q[id]) delete st.a[id];
const save = () => saveState(KEY, st);
const open = (from = ids) => from.filter(id => !st.a[id]), missed = () => ids.filter(id => st.a[id] && !st.a[id].ok), right = () => ids.filter(id => st.a[id]?.ok).length;
const next = at => { const left = open(); return left.find(id => ids.indexOf(id) > ids.indexOf(at)) || left[0] || "result"; };
let shown = ""; // the written question whose solution is on screen

/* a plain field with its powers and indexes; an edge like [(x_1, 1), (x_2, 2)] and "x_1 = 1" stay on one line */
const F = s => powers(fmtMath(s)).replace(/\[\([^\]]*\)\]|x<sub>\d<\/sub> = \d/g, '<span class="nb">$&</span>');
const blocks = list => (list || []).map(b => b.html ?? `<div class="fig"><div class="tscroll" tabindex="0" role="group" aria-label="Drawing">${figSvg(b.figure)}</div>${b.figure.caption || ""}</div>`).join("");
const where = q => Object.entries(q.from).map(([paper, at]) => `${paper}, ${at}`).join(" · ");
const letter = (q, i) => String.fromCharCode((q.first || "A").charCodeAt(0) + i);

function optionsHTML(q) {
  const a = st.a[q.id];
  return `<div class="opts">${q.options.map((o, i) => { const r = a && letter(q, i) === q.answer, w = a && a.p === i && !r;
    return `<button type="button" class="opt${r ? " right" : ""}${w ? " wrong" : ""}" data-o="${i}"${a ? " disabled" : ""}><span class="L">${letter(q, i)}</span><span class="tx">${F(o)}</span>${r ? `<span class="tag">${a.ok ? "Your answer, correct" : "Correct answer"}</span>` : w ? `<span class="tag">Your answer</span>` : ""}</button>`; }).join("")}</div>`;
}
function answerHTML(q) {
  const a = st.a[q.id], after = q.after ? `<p class="meta">${F(q.after)}</p>` : "";
  if (q.solution) return a || shown === q.id ? `<div class="solution" id="answer" tabindex="-1">${blocks(q.solution)}${after}</div>` : "";
  return a ? `<div class="fb ${a.ok ? "ok" : "no"}" id="answer" tabindex="-1"><span class="k">${a.ok ? "Correct." : "Not quite."}</span> ${F(q.explanation)}</div>${blocks(q.answerShow)}${after}` : "";
}
function goHTML(q) {
  if (st.a[q.id]) return `<button class="btn fill" type="button" data-next>${open().length ? "Next question" : "See my result"}</button>`;
  if (!q.solution) return "";
  return shown === q.id ? `<button class="btn" type="button" data-self="0">I missed it</button><button class="btn fill" type="button" data-self="1">I got it right</button>` : `<button class="btn fill" type="button" data-solve>Show the solution</button>`;
}
function questionView(q) {
  const setup = q.setup && D.setups[q.setup];
  return `<section class="quiz st-one past"><p class="label">${esc(where(q))}</p><h1 class="st-sr" tabindex="-1">Question ${ids.indexOf(q.id) + 1}</h1>
  <div class="q">${setup ? `<p>${F(setup.text)}</p>${blocks(setup.show)}` : ""}${[q.question].flat().map(t => `<p class="qq">${F(t)}</p>`).join("")}${q.note ? `<p class="meta">${F(q.note)}</p>` : ""}${q.code ? codeHTML(q.code) : ""}${blocks(q.show)}
  ${q.solution ? "" : optionsHTML(q)}${answerHTML(q)}</div><div class="st-go">${goHTML(q)}</div></section>`;
}
function resultView() {
  const ok = right(), left = open().length, all = ok === ids.length;
  const on = nextCh === undefined ? "" : `<a class="btn${all ? " fill" : ""}" href="${esc(link("past", nextCh))}">Next chapter</a>`;
  return `<section class="quiz st-one"><h1 tabindex="-1">${ok} of ${ids.length} right</h1><div class="st-go">${on}${left ? `<button class="btn fill" type="button" data-next>Go on</button>` : all ? "" : `<button class="btn fill" type="button" data-redo>Redo the ones I missed</button>`}</div></section>`;
}
function aboutView() {
  return `<section class="st-one"><h1 tabindex="-1">Where the questions come from</h1><p>${esc(D.about)}</p>
  <ul>${Object.entries(D.papers).map(([p, text]) => `<li><b>${esc(p)}.</b> ${esc(text)}</li>`).join("")}</ul>
  <div class="st-go"><button class="btn fill" type="button" data-next>Back to the questions</button></div></section>`;
}

const at = () => location.hash.slice(1);
function menuHTML() {
  const m = missed().length, here = Q[at()]?.topic;
  const item = (href, label, note = "", on = false) => `<a class="st-mi${on ? " on" : ""}" href="${esc(href)}"${on ? ` aria-current="page"` : ""}><span>${esc(label)}</span>${note ? `<small>${note}</small>` : ""}</a>`;
  return `${menuTop(courseLink)}
  <nav aria-label="Topics"><b>${esc(name)}</b>${D.topics.map((t, i) => { const own = t.questions.map(q => q.id), left = open(own); return item(`#${left[0] || own[0]}`, t.title, `${own.length - left.length} of ${own.length}`, i === here); }).join("")}</nav>
  <nav aria-label="More">${m ? `<button class="st-mi" type="button" data-redo><span>Redo the ones I missed</span><small>${m}</small></button>` : ""}${item("#about", "Where the questions come from", "", at() === "about")}${chapter(D.chapter) ? item(link("chapter", D.chapter), `Lesson: ${chapter(D.chapter)}`) : ""}</nav>
  ${menuEnd(`<button class="st-clear" type="button" data-clear>Clear my answers to these questions</button>`)}`;
}
const bar = stepsBar("Menu", menuHTML);

function render() {
  if (!Q[at()] && at() !== "result" && at() !== "about") history.replaceState(history.state, "", `#${open()[0] || "result"}`);
  const q = Q[at()];
  main.innerHTML = q ? questionView(q) : at() === "about" ? aboutView() : resultView();
  bar.show(q ? `Past exams · ${ids.indexOf(q.id) + 1} of ${ids.length}` : `Past exams · chapter ${D.chapter}`, (ids.length - open().length) / ids.length);
}
/* the screen stays where it is; the answer takes the focus, so it is read out */
function answered() { save(); render(); document.getElementById("answer")?.focus({ preventScroll: true }); }

document.addEventListener("click", e => {
  const q = Q[at()], hit = s => e.target.closest(s);
  const o = hit(".opt"); if (o && !o.disabled && q) { const p = +o.dataset.o; st.a[q.id] = { p, ok: letter(q, p) === q.answer }; answered(); return; }
  if (hit("[data-solve]")) { shown = q.id; answered(); return; }
  const s = hit("[data-self]"); if (s) { st.a[q.id] = { p: -1, ok: s.dataset.self === "1" }; save(); go(next(q.id)); return; }
  if (hit("[data-next]")) { go(next(at())); return; }
  if (hit("[data-redo]")) { const m = missed(); for (const id of m) delete st.a[id]; shown = ""; save(); bar.close(); go(m[0]); return; }
  const cl = hit("[data-clear]"); if (!cl) return;
  const n = ids.length - open().length;
  if (!n) { cl.textContent = "Nothing to clear yet"; return; }
  if (!cl.dataset.armed) { cl.dataset.armed = "1"; cl.classList.add("warn"); cl.textContent = `Tap again to clear ${n} answer${n === 1 ? "" : "s"}`; return; }
  st.a = {}; shown = ""; save(); bar.close(); go(ids[0]);
});
function arrive() { shown = ""; render(); scrollTo(0, 0); main.querySelector("h1")?.focus({ preventScroll: true }); }
/* each question has its own address, so the phone's Back button goes to the one before */
function go(id) { if (id !== at()) history.pushState(null, "", `#${id}`); arrive(); }
addEventListener("hashchange", arrive);
render();
}

start();
})();
