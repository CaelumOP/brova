// Brova study index: every course with study chapters, from data/study/index.json (written by the build).
"use strict";
(() => {
const root = document.documentElement, main = document.getElementById("main"), modeic = document.getElementById("modeic");
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SUN = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>`;
const MOON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>`;
function applyUI() { const ui = root.dataset.mode || "dark"; root.dataset.ui = ui;
  document.querySelectorAll(".seg [data-setmode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.setmode === ui)));
  const to = ui === "dark" ? "paper" : "dark", lab = `Switch to ${to} mode`; modeic.dataset.setmode = to; modeic.setAttribute("aria-label", lab); modeic.title = lab; modeic.innerHTML = to === "paper" ? SUN : MOON; }
document.addEventListener("click", e => { const b = e.target.closest("[data-setmode]"); if (!b) return; root.dataset.mode = b.dataset.setmode; try { localStorage.setItem("brova-study-mode", b.dataset.setmode); } catch (x) {} applyUI(); });
applyUI();

function progress(course, n, total) {
  try { const st = JSON.parse(localStorage.getItem(`brova-study:${course}:ch${String(n).padStart(2, "0")}`) || "{}"), a = st && st.a ? Object.keys(st.a).filter(k => !k.startsWith("r-")) : [];
    if (!a.length) return ""; const ok = a.filter(k => st.a[k] && st.a[k].ok).length; return `${ok}/${total}`; } catch (e) { return ""; }
}
async function start() {
  let index;
  try { const r = await fetch("../data/study/index.json", { cache: "no-cache" }); if (!r.ok) throw new Error(`(${r.status})`); index = await r.json(); }
  catch (e) { main.innerHTML = `<div class="err"><h2>Could not load the chapter list</h2><p>${esc(e.message)}</p></div>`; return; }
  const courses = index.courses.filter(c => c.chapters.length);
  main.innerHTML = `<h1>Study notes</h1><p class="meta">One page per chapter: a short summary with a quick check after every section, tap-or-hover explanations for every term, a glossary, and an end-of-chapter quiz. Your answers are saved in this browser only.</p>` +
    (courses.length ? courses.map(c => { const code = c.code.toLowerCase(); return `<section class="course"><h2>${esc(c.code)} ${esc(c.name.en)}<small lang="ar" dir="rtl">${esc(c.name.ar)}</small></h2><ul class="chaps">${c.chapters.map(ch => { const p = progress(code, ch.chapter, ch.questions);
      return `<li><a class="chap" style="--c:var(--k${ch.chapter % 4})" href="chapter.html?${esc(new URLSearchParams({ course: code, ch: String(ch.chapter) }).toString())}"><span class="num">${ch.chapter}</span><span class="body"><span class="t">${esc(ch.title)}</span><span class="m">${ch.sections} sections · ${ch.questions} questions · about ${ch.minutes} min</span></span><span class="s">${p ? `${esc(p)}<br>answered right` : ""}</span></a></li>`; }).join("")}</ul></section>`; }).join("")
    : `<p>No chapters yet.</p>`) + `<p class="src"><a href="../index.html">Practice exams →</a></p>`;
}
start();
addEventListener("pageshow", e => { if (e.persisted) start(); });
})();
