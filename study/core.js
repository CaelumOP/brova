// Shared helpers for the study pages (chapter, practice). Loaded before the page script.
// Builds HTML strings: see docs/designs/study.md for why that is allowed in study/ only.
"use strict";
window.BrovaStudy = (() => {
const root = document.documentElement;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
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
/* chapter-file question -> the engine's compact form */
const toQ = j => j.type === "typed"
  ? { q: j.question, x: j.explanation, t: 1, s: j.answer, a: [j.answer, ...(j.accept || [])] }
  : { q: j.question, x: j.explanation, o: [[j.answer, ""], ...j.wrong.map(w => [w.text, w.why])] };

async function getJson(url) {
  let r;
  try { r = await fetch(url, { cache: "no-cache" }); } catch (e) { throw new Error("Could not reach the site. Check your connection."); }
  if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
  try { return await r.json(); } catch (e) { throw new Error(`Could not read ${url}`); }
}
function loadState(key) { let st = {}; try { st = JSON.parse(localStorage.getItem(key) || "{}"); } catch (e) {}
  return st && typeof st === "object" && !Array.isArray(st) ? st : {}; }
function saveState(key, st) { try { localStorage.setItem(key, JSON.stringify(st)); } catch (e) {} }

/* ---------- theme: dark by default, Paper on request ---------- */
const MODEKEY = "brova-study-mode";
const SUN = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>`;
const MOON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>`;
function applyUI() { const ui = root.dataset.mode || "dark", modeic = document.getElementById("modeic"); if (root.dataset.ui !== ui) root.dataset.ui = ui;
  document.querySelectorAll(".seg [data-setmode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.setmode === ui)));
  if (!modeic) return;
  const to = ui === "dark" ? "paper" : "dark", lab = `Switch to ${to} mode`; modeic.dataset.setmode = to; modeic.setAttribute("aria-label", lab); modeic.title = lab; modeic.innerHTML = to === "paper" ? SUN : MOON; }
function setMode(m) { root.dataset.mode = m; try { localStorage.setItem(MODEKEY, m); } catch (e) {} applyUI(); }

/* ---------- questions: balanced answer positions and rendering ----------
   st.a: answers by id, st.ord: option order by id. Q(id) returns the question for a base id. */
function makeQuiz({ st, Q, save }) {
  function ensureOrders(ids) { const cnt = [0, 0, 0, 0], seq = []; let changed = false;
    const posOf = id => { const o = st.ord[id]; return Array.isArray(o) && o.length === 4 ? o.indexOf(0) : -1; };
    ids.forEach(id => { const p = posOf(id); if (p >= 0) cnt[p]++; });
    for (const id of ids) { const q = Q(id.replace(/^r-/, "")); if (!q || q.t) continue; let p = posOf(id);
      if (p < 0) { const cand = [0, 1, 2, 3].filter(i => !(seq.length > 1 && seq[seq.length - 1] === i && seq[seq.length - 2] === i));
        const low = Math.min(...cand.map(i => cnt[i])), best = cand.filter(i => cnt[i] === low); p = best[Math.floor(Math.random() * best.length)];
        const rest = mix([1, 2, 3]); st.ord[id] = [0, 1, 2, 3].map(i => i === p ? 0 : rest.pop()); cnt[p]++; changed = true; }
      seq.push(p); }
    if (changed) save(); }
  function qHTML(id, baseId) {
    const b = baseId || id, q = Q(b), a = st.a[id]; let body = "", fb = "";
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
  return { ensureOrders, qHTML };
}

document.addEventListener("click", e => { const sm = e.target.closest("[data-setmode]"); if (sm) setMode(sm.dataset.setmode); });
applyUI();

return { esc, pad, canon, words, shuffle, mix, grade, toQ, getJson, loadState, saveState, makeQuiz, applyUI };
})();
