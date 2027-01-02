// Shared helpers for the study pages (chapter, practice). Loaded before the page script.
// Builds HTML strings: see docs/designs/study.md for why that is allowed in study/ only.
"use strict";
window.BrovaStudy = (() => {
const root = document.documentElement;
/* show /brova/study/chapter, not chapter.html (same as tidyUrl in js/common.js) */
if (typeof location !== "undefined" && /^https?:$/.test(location.protocol)) {
  const clean = location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
  if (clean !== location.pathname) history.replaceState(history.state, "", clean + location.search + location.hash);
}
try {
  if (typeof navigator !== "undefined" && navigator.serviceWorker && typeof location !== "undefined" && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("../sw.js").catch(() => {});
  }
} catch (e) {}

/* the breadcrumb, as on the course and exam pages: All courses / course / here */
const crumbHTML = (courseHref, courseText, here) => `<nav class="crumb" aria-label="Breadcrumb"><a href="../">All courses</a><span class="sep" aria-hidden="true"> / </span><a href="${esc(courseHref)}">${esc(courseText)}</a><span class="sep" aria-hidden="true"> / </span><span aria-current="page">${esc(here)}</span></nav>`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* Safe post-escape formatter: turns inline MATLAB-style matrices like [1 2; 0 3] into crisp 2D CSS bracket matrices. */
const fmtMath = s => esc(s).replace(/\[(-?[0-9a-zA-Z]+(?:[ \t]+-?[0-9a-zA-Z]+)+(?:[ \t]*;[ \t]*-?[0-9a-zA-Z]+(?:[ \t]+-?[0-9a-zA-Z]+)+)+)\]/g, (m, inner) => {
  const rows = inner.split(/[ \t]*;[ \t]*/).map(r => r.trim().split(/[ \t]+/));
  return `<span class="mat" aria-label="${esc(m)}">${rows.map(cells => `<span class="mat-r">${cells.map(c => `<span>${c}</span>`).join("")}</span>`).join("")}</span>`;
});
/* maths typed in a plain field: n^(log_b a), 2^k, x_i and T_best(n) get real powers and indexes (after esc) */
const powers = h => h.replace(/(log|(?:^|[^A-Za-z])[A-Za-zΣ≤])_([A-Za-z0-9]+)/g, "$1<sub>$2</sub>")
  .replace(/\^\(((?:[^()]|\([^()]*\))*)\)/g, "<sup>$1</sup>").replace(/\^([0-9]+(?:\.[0-9]+)?|[A-Za-z]+)/g, "<sup>$1</sup>");
/* Safe post-escape formatter for glossary & term cards: superscripts and clear math fractions only,
   strictly leaving protocol/prose slashes like TCP/IP, SSL/TLS, HTTP/1.1, GET/POST untouched. */
const GLOSS_PROSE_SKIP = new Set(["and", "or", "true", "false", "read", "write", "get", "post", "put", "tcp", "udp", "ip", "ssl", "tls", "http", "https", "client", "server", "input", "output", "yes", "no", "on", "off", "in", "out", "best", "worst"]);
const GLOSS_FRAC_RE = /(?<![a-zA-Z0-9_/])(\([0-9a-zA-Z+\-−*·! \t]+\)|[0-9a-zA-Z]+(?:\([0-9a-zA-Z+\-−*·! \t]+\))?!?)[ \t]*\/[ \t]*(\([0-9a-zA-Z+\-−*·! \t]+\)|[0-9a-zA-Z]+(?:\([0-9a-zA-Z+\-−*·! \t]+\))?!?)(?![a-zA-Z0-9_/])/g;
function isGlossaryMathFrac(num, den) {
  const nl = num.toLowerCase(), dl = den.toLowerCase();
  if (GLOSS_PROSE_SKIP.has(nl) || GLOSS_PROSE_SKIP.has(dl)) return false;
  if (nl === "n" && dl === "a") return false;
  if (/^[A-Z]{2,}$/.test(num) || /^[A-Z]{2,}$/.test(den)) return false;
  if (/^[0-9]+$/.test(num) && /^[0-9]+$/.test(den)) return num.length === 1 && den.length === 1 && Number(num) < Number(den);
  if (/^[a-z]{3,}$/.test(num) && /^[a-z]{3,}$/.test(den)) return false;
  if (/^[a-z]{2,}$/.test(num) && /^[a-z]{2,}$/.test(den) && !/[()!+\-−*]/.test(num + den)) return false;
  return /[()!+\-−*]/.test(num) || /[()!+\-−*]/.test(den) || (/^[a-z]$/.test(num) && /^[0-9a-z]$/.test(den)) || (/^[0-9]$/.test(num) && /^[a-z]$/.test(den));
}
function fmtGlossMath(s) {
  const saved = [];
  const stash = html => `\u0000G${saved.push(html) - 1}\u0000`;
  let h = fmtMath(s);
  h = h.replace(GLOSS_FRAC_RE, (full, num, den) => {
    if (!isGlossaryMathFrac(num, den)) return full;
    return stash(`<math class="mml" display="inline"><mfrac>${mmlExpr(num)}${mmlExpr(den)}</mfrac></math>`);
  });
  h = h.replace(/([0-9a-zA-Z)])\^\(([^()]{1,16})\)/g, "$1<sup>$2</sup>");
  h = h.replace(/([0-9a-zA-Z)])\^([0-9a-zA-Z]+)/g, "$1<sup>$2</sup>");
  return h.replace(/\u0000G(\d+)\u0000/g, (_, idx) => saved[Number(idx)]);
}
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
/* answers with maths: n² = n^2, 2×3 = 2*3, "Θ(n log n)" = "n log n", "T(n) = n" = "n", 1,024 = 1024 */
const SUP = { "⁰": 0, "¹": 1, "²": 2, "³": 3, "⁴": 4, "⁵": 5, "⁶": 6, "⁷": 7, "⁸": 8, "⁹": 9 }, SUB = { "₀": 0, "₁": 1, "₂": 2, "₃": 3, "₄": 4, "₅": 5, "₆": 6, "₇": 7, "₈": 8, "₉": 9 };
function mnorm(s) { let t = String(s).trim().replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => "^" + [...m].map(c => SUP[c]).join("")).replace(/[₀₁₂₃₄₅₆₇₈₉]/g, c => SUB[c])
    .replace(/\*\*/g, "^").replace(/[×·∙]/g, "*").replace(/^t\s*\(\s*n\s*\)\s*=\s*/i, "");
  const w = /^(?:θ|Θ|theta|big[\s-]*theta|O|big[\s-]*o|Ω|omega|big[\s-]*omega)\s*\((.*)\)$/i.exec(t); if (w) t = w[1];
  if (/^-?[0-9][0-9,]*(\.[0-9]+)?$/.test(t)) t = String(Number(t.replace(/,/g, "")));
  return t.toLowerCase().replace(/[^a-z0-9^+\-*/().=,{}∪∩]/g, ""); }
/* exact match after mnorm; small typos are forgiven only in answers made of words (never in maths, where one character changes the answer) */
const isMath = x => /[0-9^+*/()={}∪∩]/.test(mnorm(x));
function grade(q, v) { const n = mnorm(v), nw = canon(v); if (q.a.some(x => mnorm(x) === n || (!isMath(x) && canon(x) === nw))) return { ok: true };
  for (const x of q.a) { const cc = canon(x); if (isMath(x)) continue;
    if (/[a-z]/.test(cc) && cc.length >= 5 && nw[0] === cc[0] && dist(nw, cc) <= (cc.length >= 10 ? 2 : 1)) return { ok: true, near: x }; } return { ok: false }; }
/* chapter-file question -> the engine's compact form */
const toQ = j => ({ q: j.question, c: j.code, x: j.explanation, h: j.hints || [],
  ...(j.type === "typed" ? { t: 1, s: j.answer, a: [j.answer, ...(j.accept || [])] } : { o: [[j.answer, ""], ...j.wrong.map(w => [w.text, w.why])] }),
  ...(j.slide === undefined ? {} : { sl: [j.slide].flat(), qt: [j.quote].flat() }) });
/* "Slide 14": the words next to it are the lecturer's own, from that slide */
const slideTag = (href, n) => `<a class="sl-n" href="${esc(href)}">Slide ${n}</a>`;
const NOT_SLIDES = `<span class="nfs">Not from the slides</span>`;

/* O(n log n) and T(n − 1) stay on one line: no line break at their spaces */
const together = data => JSON.parse(JSON.stringify(data), (k, v) => typeof v === "string" ? v.replace(/(?:^|[^A-Za-z])[A-Za-zΘΩ]\((?:[^()<>]|\([^()<>]*\)|<\/?(?:su[bp]|i|b)>){1,40}\)/g, m => m[0] + m.slice(1).replace(/ /g, "\u00a0")) : v);

async function getJson(url, { cache = "no-cache" } = {}) {
  let r;
  try { r = await fetch(url, { cache }); } catch (e) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new Error("You are offline and this page is not saved on this device yet. Open Brova once while online and keep it open for a minute. Then every lesson works offline.");
    }
    throw new Error("Could not reach the site. Check your connection.");
  }
  if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
  try { return await r.json(); } catch (e) { throw new Error(`Could not read ${url}`); }
}
function loadState(key) { let st = {}; try { st = JSON.parse(localStorage.getItem(key) || "{}"); } catch (e) {}
  return st && typeof st === "object" && !Array.isArray(st) ? st : {}; }
function saveState(key, st) { try { localStorage.setItem(key, JSON.stringify(st)); } catch (e) {} }
function recordVisit(info) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("brova-last-visited", JSON.stringify({ ...info, at: Date.now() }));
    }
  } catch (e) {}
}

/* ---------- theme: dark by default, Paper on request ---------- */
const MODEKEY = "brova-study-mode";
const SUN = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
const MOON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
function applyUI() { const ui = root.dataset.mode || "dark", modeic = document.getElementById("modeic"); if (root.dataset.ui !== ui) root.dataset.ui = ui;
  const tc = typeof document.querySelector === "function" ? document.querySelector('meta[name="theme-color"]') : null;
  if (tc) tc.setAttribute("content", ui === "paper" ? "#f6f3ec" : "#151513");
  document.querySelectorAll(".seg [data-setmode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.setmode === ui)));
  if (!modeic) return;
  const to = ui === "dark" ? "paper" : "dark", lab = `Switch to ${to} mode`; modeic.dataset.setmode = to; modeic.setAttribute("aria-label", lab); modeic.title = lab; modeic.innerHTML = to === "paper" ? SUN : MOON; }
function setMode(m) { root.dataset.mode = m; try { localStorage.setItem(MODEKEY, m); } catch (e) {} applyUI(); }

/* ---------- questions: balanced answer positions, active-recall gate, and rendering ----------
   st.a: answers by id, st.ord: option order by id. Q(id) returns the question for a base id. */
/* the code a question asks about: plain lines, escaped, one block */
const codeHTML = lines => `<div class="code qcode">${lines.map(l => `<div class="cl"><span class="cx">${esc(l) || " "}</span></div>`).join("")}</div>`;
function makeQuiz({ st, Q, save, isRecall = () => false, slideHref = () => "#", fmt = fmtMath, brief = false }) {
  const revealedOpts = new Set();
  function ensureOrders(ids) { const cnt = [0, 0, 0, 0], seq = []; let changed = false;
    const posOf = id => { const o = st.ord[id]; return Array.isArray(o) && o.length === 4 ? o.indexOf(0) : -1; };
    ids.forEach(id => { const p = posOf(id); if (p >= 0) cnt[p]++; });
    for (const id of ids) { const q = Q(id.replace(/^r-/, "")); if (!q || q.t) continue; let p = posOf(id);
      if (p < 0) { const cand = [0, 1, 2, 3].filter(i => !(seq.length > 1 && seq[seq.length - 1] === i && seq[seq.length - 2] === i));
        const low = Math.min(...cand.map(i => cnt[i])), best = cand.filter(i => cnt[i] === low); p = best[Math.floor(Math.random() * best.length)];
        const rest = mix([1, 2, 3]); st.ord[id] = [0, 1, 2, 3].map(i => i === p ? 0 : rest.pop()); cnt[p]++; changed = true; }
      seq.push(p); }
    if (changed) save(); }
  /* why the answer is right: the words of the slide when the question quotes them, then the explanation */
  const because = (lead, b, q) => !q.sl ? `<div>${lead} ${fmt(q.x)}</div>`
    : `<div>${lead}</div><div class="from">${q.sl.map(n => slideTag(slideHref(b, n), n)).join(" ")}${q.qt.map(t => `<p>${esc(t)}</p>`).join("")}</div>${q.x ? `<div>${NOT_SLIDES} ${fmt(q.x)}</div>` : ""}`;
  function qHTML(id, baseId) {
    const b = baseId || id, q = Q(b), a = st.a[id]; let body = "", fb = "";
    const hideOpts = !a && !q.t && isRecall() && !revealedOpts.has(id);
    if (q.t) {
      body = a ? `<div class="typed"><input value="${esc(a.v)}" disabled aria-label="Your answer"></div>` : `<form class="typed" data-ty="${id}"><input name="v" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Type your answer" aria-label="Your answer"><button class="btn fill">Check</button><button class="btn ghost" type="button" data-show="${id}">Show answer</button></form>`;
      if (a) fb = because(a.ok ? `<span class="k">Correct.</span>${a.near ? ` Accepted, but check the spelling: <b>${esc(a.near)}</b>.` : ""}` : `<span class="k">${a.v ? "Not quite." : "Answer:"}</span> ${a.v ? "The answer is " : ""}<b>${fmt(q.s)}</b>.`, b, q);
    } else if (hideOpts) {
      body = `<div class="recall-gate"><p class="meta">Try to recall the answer first before revealing the choices.</p><button type="button" class="btn sm" data-reveal-opts="${id}">Show choices</button></div>`;
    } else {
      const ord = Array.isArray(st.ord[id]) && st.ord[id].length === 4 ? st.ord[id] : [0, 1, 2, 3];
      body = `<div class="opts">${ord.map((oi, p) => { const r = a && oi === 0, w = a && a.p === oi && oi !== 0; return `<button type="button" class="opt${r ? " right" : ""}${w ? " wrong" : ""}" data-q="${id}" data-o="${oi}"${a ? " disabled" : ""}><span class="L">${"ABCD"[p]}</span><span class="tx">${fmt(q.o[oi][0])}</span>${r ? `<span class="tag">${a.ok ? "Your answer, correct" : "Correct answer"}</span>` : w ? `<span class="tag">Your answer</span>` : ""}</button>`; }).join("")}</div>`;
      if (a) fb = a.ok ? because(`<span class="k">Correct.</span>`, b, q) : brief ? `<div><span class="k">Not quite.</span> ${fmt(q.o[a.p][1])}</div>${because("", b, q)}` : `<div><span class="k">Not quite.</span> Why "${fmt(q.o[a.p][0])}" is wrong: ${fmt(q.o[a.p][1])}</div>${because(`<span class="k ok">Right answer:</span> ${fmt(q.o[0][0])}${/[.!?]$/.test(q.o[0][0]) ? "" : "."}`, b, q)}`;
    }
    const hs = q.h && q.h.length && !a ? `<div class="hints">${q.h.map((h, i) => `<p class="hint" hidden><b>Hint ${i + 1}:</b> ${fmt(h)}</p>`).join("")}<button type="button" class="btn ghost sm" data-hint>Show a hint</button></div>` : "";
    return `<div class="q" id="q-${id}" data-base="${b}"><p class="qq">${fmt(q.q)}</p>${q.c ? codeHTML(q.c) : ""}${body}${hs}${a ? `<div class="fb ${a.ok ? "ok" : "no"}" tabindex="-1">${fb}</div>` : ""}</div>`;
  }
  return { ensureOrders, qHTML, revealOpts: id => revealedOpts.add(id), clearRevealed: () => revealedOpts.clear() };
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
    case "line": return `<polyline class="fgl${o.dash ? " dash" : ""}${o.faint ? " faint" : ""}${o.look ? ` ${o.look}` : ""}" points="${o.p.map(q => q.join(",")).join(" ")}"/>${o.arrow ? figHead(o.p.at(-2), o.p.at(-1)) : ""}${o.arrow === "both" ? figHead(o.p[1], o.p[0]) : ""}`;
    case "text": return figText(o.t, o.x, o.y, o.a || "middle", o.bold ? " bold" : "");
    case "start": return `<circle class="fgd" cx="${o.x}" cy="${o.y}" r="7"/>`;
    case "end": return `<circle class="fgb plain" cx="${o.x}" cy="${o.y}" r="9"/><circle class="fgd" cx="${o.x}" cy="${o.y}" r="5"/>`;
    case "actor": return `<path class="fgl" d="M${o.x} ${o.y + 10}v14m-10 -9h20m-10 9l-8 12m8 -12l8 12"/><circle class="fgb plain" cx="${o.x}" cy="${o.y + 5}" r="5"/>`;
    default: return "";
  }
}
const figSvg = x => `<svg role="img" aria-label="${esc(x.alt)}" width="${x.w}" height="${x.h}" viewBox="0 0 ${x.w} ${x.h}">${x.items.map(figShape).join("")}</svg>`;

const ICON_X = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
const ICON_MORE = `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>`;
/* The thin top bar of the one-at-a-time pages: where you are, a line for how far, and one menu.
   `menuHTML` is asked again each time the menu opens. The theme button stands in the menu. */
function stepsBar(label, menuHTML, beforeOpen = () => {}) {
  const wrap = document.querySelector(".top .wrap"), themeButton = document.getElementById("modeic"), menu = document.createElement("dialog");
  wrap.insertAdjacentHTML("beforeend", `<span class="st-now" id="now"></span><button type="button" class="st-more" data-menu aria-haspopup="dialog" aria-label="${esc(label)}">${ICON_MORE}</button>`);
  wrap.insertAdjacentHTML("afterend", `<div class="st-line"><i id="now-bar"></i></div>`);
  menu.className = "st-menu"; menu.setAttribute("aria-label", label); document.body.append(menu);
  document.addEventListener("click", e => {
    if (e.target.closest("[data-menu]")) { menu.innerHTML = menuHTML(); menu.querySelector(".row").append(themeButton); beforeOpen(); menu.showModal(); menu.querySelector(".st-mi.on")?.scrollIntoView({ block: "nearest" }); return; }
    if (menu.open && (e.target === menu || e.target.closest(".st-menu a, [data-menu-close], [data-menu-search]"))) menu.close();
    if (e.target.closest("[data-menu-search]")) document.getElementById("search-btn").click();
  });
  return { close: () => menu.close(), show(text, share) { document.getElementById("now").textContent = text; document.getElementById("now-bar").style.width = `${Math.round(share * 100)}%`; } };
}
/* the top of that menu, and its end: search, the theme, and clearing the answers */
const menuTop = courseHref => `<div class="st-mh"><a class="btn sm" href="${esc(courseHref)}">All chapters</a><button type="button" class="st-more" data-menu-close aria-label="Close the menu">${ICON_X}</button></div>`;
const menuEnd = clear => `<div class="row"><button type="button" class="btn sm" data-menu-search>Search</button></div>
  ${clear}`;

document.addEventListener("click", e => {
  const sm = e.target.closest("[data-setmode]"); if (sm) setMode(sm.dataset.setmode);
  const hb = e.target.closest("[data-hint]"); if (hb) { const hs = [...hb.parentElement.querySelectorAll(".hint")], nx = hs.find(h => h.hidden);
    if (nx) nx.hidden = false; if (!hs.some(h => h.hidden)) hb.remove(); else hb.textContent = "Show another hint"; }
});
applyUI();

/* ---------- Leitner Spaced Repetition (localStorage key "brova-srs") ---------- */
const SRS_KEY = "brova-srs";
const SRS_DAYS = [0, 0, 1, 3, 7, 14]; // box 1 = due now, 2 = 1d, 3 = 3d, 4 = 7d, 5 = 14d
const DAY_MS = 86400000;
function srsLoad() {
  let m = {};
  try { m = JSON.parse(localStorage.getItem(SRS_KEY) || "{}"); } catch (e) {}
  return m && typeof m === "object" && !Array.isArray(m) ? m : {};
}
function srsSave(m) { try { localStorage.setItem(SRS_KEY, JSON.stringify(m)); } catch (e) {} }
function srsRecord(course, ch, qid, ok) {
  const cleanId = String(qid || "").replace(/^r-/, "");
  const key = `${String(course || "").toLowerCase()}:ch${pad(ch)}:${cleanId}`;
  const m = srsLoad(), prev = m[key], now = Date.now();
  const early = ok && prev && prev.box > 1 && prev.due > now; // right again before it is due: no step up
  const box = !ok ? 1 : early ? prev.box : Math.min(5, (prev && prev.box ? prev.box : 1) + 1);
  const days = SRS_DAYS[box];
  const due = early ? prev.due : ok ? now + days * DAY_MS : now;
  m[key] = { box, due, last: now };
  srsSave(m);
  return { box, days, due };
}
function srsDueForCourse(course, validChapters) {
  const prefix = `${String(course || "").toLowerCase()}:`;
  const validSet = validChapters ? new Set([...validChapters].map(Number)) : null;
  const now = Date.now(), m = srsLoad(), out = [];
  let pruned = false;
  for (const [key, rec] of Object.entries(m)) {
    if (!key.startsWith(prefix)) continue;
    const parts = key.split(":");
    const cm = /^ch(\d+)$/.exec(parts[1] || "");
    const chNum = cm ? Number(cm[1]) : NaN;
    if (validSet && (!cm || !validSet.has(chNum))) {
      delete m[key];
      pruned = true;
      continue;
    }
    if (!rec || typeof rec.due !== "number" || rec.due > now) continue;
    const qid = parts.slice(2).join(":");
    if (cm && qid) out.push({ ch: chNum, id: qid, box: rec.box || 1, due: rec.due });
  }
  if (pruned) srsSave(m);
  out.sort((a, b) => a.box - b.box || a.due - b.due);
  return out;
}
function srsForgetChapter(course, ch) {
  const prefix = `${String(course || "").toLowerCase()}:ch${pad(ch)}:`;
  const m = srsLoad();
  let changed = false;
  for (const key of Object.keys(m)) {
    if (key.startsWith(prefix)) { delete m[key]; changed = true; }
  }
  if (changed) srsSave(m);
}

/* ---------- Native MathML enhancement for .eq blocks ---------- */
function mmlAtom(s) {
  const decoded = String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ");
  let out = "";
  const re = /([0-9]+(?:\.[0-9]+)?)|([a-zA-ZΣ∑Π∏ΩΘΔπφ∞⌊⌋])|([+\-−=≤≥<>×·|!(),.:{}]+)|(\s+)/g;
  let m;
  while ((m = re.exec(decoded))) {
    if (m[1]) out += `<mn>${esc(m[1])}</mn>`;
    else if (m[2]) out += `<mi>${esc(m[2])}</mi>`;
    else if (m[3]) out += `<mo>${esc(m[3])}</mo>`;
    else out += " ";
  }
  return out;
}
function mmlExpr(raw) {
  let out = "", i = 0;
  const re = /([0-9a-zA-ZΩΘΔπ|!)]+)(<(sup|sub)>([^<]+)<\/\3>)/g;
  let m;
  while ((m = re.exec(raw))) {
    if (m.index > i) out += mmlAtom(raw.slice(i, m.index));
    const tag = m[3] === "sup" ? "msup" : "msub";
    out += `<${tag}><mrow>${mmlAtom(m[1])}</mrow><mrow>${mmlAtom(m[4])}</mrow></${tag}>`;
    i = re.lastIndex;
  }
  if (i < raw.length) out += mmlAtom(raw.slice(i));
  return `<mrow>${out}</mrow>`;
}
const MML_TERM = "(?:\\|[^|<>/]+\\||\\([^()/<>]*\\([^()/<>]*\\)[^()/<>]*\\)!?|\\([^()/<>]*\\)!?|[0-9a-zA-ZΩΘΔπ]+(?:\\([^()/<>]*\\))?!?(?:<(?:sup|sub)>[^<]+<\\/(?:sup|sub)>)?)";
const MML_FRAC_RE = new RegExp(`(?<!<)(${MML_TERM})[ \\t]*\\/[ \\t]*(${MML_TERM})(?![a-zA-Z0-9])`, "g");
const MML_BIGOP_SUB_SUP = /([Σ∑Π∏])<sub>([^<]+)<\/sub><sup>([^<]+)<\/sup>/g;
const MML_BIGOP_SUP_SUB = /([Σ∑Π∏])<sup>([^<]+)<\/sup><sub>([^<]+)<\/sub>/g;
function enhanceMath(box) {
  if (!box) return;
  box.querySelectorAll(".eq").forEach(eq => {
    if (eq.dataset.mathDone === "1" || eq.querySelector("table,math,code")) return;
    eq.dataset.mathDone = "1";
    const orig = eq.innerHTML;
    const saved = [];
    const stash = html => `\u0000M${saved.push(html) - 1}\u0000`;
    let h = orig
      .replace(MML_BIGOP_SUB_SUP, (_, op, sub, sup) => stash(`<math class="mml" display="inline"><munderover><mo>${op === "Π" ? "∏" : "∑"}</mo>${mmlExpr(sub)}${mmlExpr(sup)}</munderover></math>`))
      .replace(MML_BIGOP_SUP_SUB, (_, op, sup, sub) => stash(`<math class="mml" display="inline"><munderover><mo>${op === "Π" ? "∏" : "∑"}</mo>${mmlExpr(sub)}${mmlExpr(sup)}</munderover></math>`));
    h = h.replace(MML_FRAC_RE, (full, num, den) => {
      if (!num || !den || /\u0000/.test(num) || /\u0000/.test(den)) return full;
      if (/^[a-z]{4,}$/.test(num) && /^[a-z]{4,}$/.test(den)) return full;
      if (num.startsWith("/") || den.startsWith(">") || num.endsWith("<")) return full;
      return stash(`<math class="mml" display="inline"><mfrac>${mmlExpr(num)}${mmlExpr(den)}</mfrac></math>`);
    });
    h = h.replace(/\u0000M(\d+)\u0000/g, (_, idx) => saved[Number(idx)]);
    if (h !== orig) eq.innerHTML = h;
  });
}

/* ---------- Global Search modal (Ctrl/Cmd+K or "/" or #search-btn) ---------- */
function initStudySearch() {
  if (typeof document === "undefined") return;
  const TYPE_LABEL = { course: "Course", exam: "Exam", chapter: "Chapter", section: "Section", rule: "Rule", term: "Term", question: "Question" };
  const TYPE_RANK = { course: 0, exam: 0, chapter: 1, section: 1, rule: 2, term: 2, question: 3 };
  let index = null, dialog = null, input = null, list = null, active = 0, matches = [];
  const mk = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  };
  const toHref = url => {
    if (!url) return "../";
    if (url.startsWith("./")) return "../" + url.slice(2);
    return "../" + url;
  };
  const ensureDialog = () => {
    if (dialog) return dialog;
    const head = mk("div", "search-head");
    const svgNS = "http://www.w3.org/2000/svg";
    const ic = document.createElementNS(svgNS, "svg");
    ic.setAttribute("viewBox", "0 0 24 24"); ic.setAttribute("width", "16"); ic.setAttribute("height", "16");
    ic.setAttribute("fill", "none"); ic.setAttribute("stroke", "currentColor"); ic.setAttribute("stroke-width", "1.5");
    ic.setAttribute("stroke-linecap", "round"); ic.setAttribute("stroke-linejoin", "round"); ic.setAttribute("aria-hidden", "true");
    const ci = document.createElementNS(svgNS, "circle"); ci.setAttribute("cx", "11"); ci.setAttribute("cy", "11"); ci.setAttribute("r", "8");
    const pa = document.createElementNS(svgNS, "path"); pa.setAttribute("d", "m21 21-4.3-4.3");
    ic.append(ci, pa);
    input = mk("input", "search-input");
    input.type = "search"; input.placeholder = "Search courses, chapters, sections, terms, exams";
    input.setAttribute("aria-label", "Search Brova"); input.autocomplete = "off"; input.spellcheck = false;
    const escBtn = mk("button", "search-esc", "Esc"); escBtn.type = "button";
    escBtn.addEventListener("click", () => dialog.close());
    head.append(ic, input, escBtn);
    list = mk("ul", "search-results"); list.setAttribute("role", "listbox");
    const foot = mk("div", "search-foot");
    const addHint = (keys, label) => {
      const sp = mk("span");
      keys.forEach((k, i) => { if (i) sp.append(" "); sp.append(mk("kbd", "kbd", k)); });
      sp.append(" " + label); foot.append(sp);
    };
    addHint(["↑", "↓"], "move"); addHint(["Enter"], "open"); addHint(["Esc"], "close");
    dialog = mk("dialog", "search-dialog"); dialog.setAttribute("aria-label", "Search Brova");
    dialog.append(head, list, foot);
    dialog.addEventListener("click", e => { if (e.target === dialog || (e.target.closest("a") && !e.metaKey && !e.ctrlKey && !e.shiftKey)) dialog.close(); });
    input.addEventListener("input", () => renderResults(input.value));
    input.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") { e.preventDefault(); if (matches.length) { active = (active + 1) % matches.length; highlightActive(); } }
      else if (e.key === "ArrowUp") { e.preventDefault(); if (matches.length) { active = (active - 1 + matches.length) % matches.length; highlightActive(); } }
      else if (e.key === "Enter" && matches[active]) { e.preventDefault(); dialog.close(); /* the result may be on this same page */ location.href = toHref(matches[active].url); }
      else if (e.key === "Escape") { e.preventDefault(); dialog.close(); }
    });
    document.body.append(dialog);
    return dialog;
  };
  const highlightActive = () => {
    list.querySelectorAll(".search-item").forEach((node, i) => {
      node.setAttribute("aria-selected", String(i === active));
      if (i === active) node.scrollIntoView({ block: "nearest" });
    });
  };
  const renderResults = query => {
    if (!index) { list.replaceChildren(mk("li", "search-empty", "Loading index…")); return; }
    const nowMs = Date.now();
    const visible = index.filter(item => !(item.after && nowMs < item.after));
    const q = query.trim().toLowerCase();
    if (!q) { matches = visible.filter(x => x.t === "course" || x.t === "exam").slice(0, 12); }
    else {
      const scored = [];
      for (const item of visible) {
        const title = item.title.toLowerCase(), sub = (item.sub || "").toLowerCase(), code = (item.c || "").toLowerCase();
        let s = 99;
        if (title === q || code === q) s = 0;
        else if (title.startsWith(q)) s = 1;
        else if (title.includes(q)) s = 2;
        else if (code.includes(q)) s = 3;
        else if (sub.includes(q)) s = 4;
        if (s < 99) scored.push({ item, s });
      }
      scored.sort((a, b) => a.s - b.s || (TYPE_RANK[a.item.t] ?? 9) - (TYPE_RANK[b.item.t] ?? 9) || a.item.title.localeCompare(b.item.title, "en"));
      matches = scored.slice(0, 20).map(x => x.item);
    }
    active = 0;
    if (!matches.length) { list.replaceChildren(mk("li", "search-empty", `No matches for "${query.trim()}"`)); return; }
    const nodes = matches.map((item, i) => {
      const li = mk("li", "search-item"); li.setAttribute("role", "option"); li.setAttribute("aria-selected", String(i === 0));
      const a = mk("a", "search-link"); a.href = toHref(item.url);
      a.append(mk("span", "search-badge", TYPE_LABEL[item.t] || item.t));
      const tx = mk("span", "search-text"); tx.append(mk("span", "search-title", item.title));
      if (item.sub) tx.append(mk("span", "search-sub", item.sub));
      a.append(tx);
      if (item.c) a.append(mk("span", "search-course", item.c));
      li.append(a);
      return li;
    });
    list.replaceChildren(...nodes);
  };
  const open = async () => {
    const dlg = ensureDialog();
    if (!dlg.open) dlg.showModal();
    input.focus(); input.select();
    if (!index) {
      renderResults("");
      try { index = await getJson("../data/search-index.json?v=__BUILD__", { cache: "default" }); }
      catch (e) { index = []; list.replaceChildren(mk("li", "search-empty", "Search index unavailable")); return; }
    }
    renderResults(input.value);
  };
  const btn = document.getElementById("search-btn");
  if (btn) btn.addEventListener("click", open);
  document.addEventListener("keydown", e => {
    const tag = e.target instanceof Element ? e.target.tagName : "";
    const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable);
    if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) { e.preventDefault(); open(); }
    else if (e.key === "/" && !inField && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); open(); }
  });
}

/* Phone layout guard (docs/designs/study.md, "Text on small screens"). */
function fitWide(box) {
  const fix = () => {
    box.querySelectorAll("table").forEach(t => { if (t.closest(".tscroll,.eq")) return;
      const w = document.createElement("div"); w.className = "tscroll"; t.before(w); w.append(t); });
    box.querySelectorAll(".flow>em:not([data-arr])").forEach(e => { const t = e.lastChild, m = t && t.nodeType === 3 && /\s*([→↔⇒])\s*$/.exec(t.data);
      if (!m) return; t.data = t.data.slice(0, m.index); if (!e.textContent.trim()) e.textContent = ""; e.dataset.arr = m[1]; });
    enhanceMath(box);
  };
  fix(); new MutationObserver(fix).observe(box, { childList: true, subtree: true });
}
const mainBox = document.getElementById("main"); if (mainBox) fitWide(mainBox);
initStudySearch();

return { esc, fmtMath, powers, fmtGlossMath, pad, canon, words, shuffle, mix, grade, mnorm, toQ, slideTag, NOT_SLIDES, together, codeHTML, figSvg, stepsBar, menuTop, menuEnd, getJson, loadState, saveState, recordVisit, makeQuiz, applyUI, crumbHTML, srsRecord, srsDueForCourse, srsForgetChapter, SRS_DAYS };
})();
