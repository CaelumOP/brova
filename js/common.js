// Shared helpers for both pages. Nothing here touches `document` or `window` at
// import time, so Node tests can import this file.

export const REPO_URL = "https://github.com/CaelumOP/brova";
// Show the address without "index.html" or ".html" (GitHub Pages serves /brova/exam as
// exam.html), so old links and bookmarks end up on the same clean address as new ones.
// Only over http(s): a page opened as a file needs the real file name to reload.
export function tidyUrl() {
  if (!/^https?:$/.test(location.protocol)) return;
  const clean = location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
  if (clean !== location.pathname) history.replaceState(history.state, "", clean + location.search + location.hash);
}

export function registerSw() {
  try {
    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  } catch {
    // Ignore when service workers are unavailable.
  }
}

export const EXAM_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// ---- DOM ----

const SVG_NS = "http://www.w3.org/2000/svg";
const SVG_TAGS = new Set(["svg", "path", "circle", "g", "rect", "line", "polyline", "polygon", "ellipse", "text", "tspan"]);

// The only way pages build DOM. Text always goes in as text nodes, never as markup.
export function el(tag, attrs = {}, ...children) {
  const node = SVG_TAGS.has(tag) ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attrs ?? {})) {
    if (name.startsWith("on")) {
      if (typeof value !== "function") throw new TypeError(`el: ${name} must be a function`);
      node.addEventListener(name.slice(2).toLowerCase(), value);
    } else if (value === true) {
      node.setAttribute(name, "");
    } else if (value !== null && value !== undefined && value !== false) {
      node.setAttribute(name, String(value));
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === "string" || typeof child === "number" ? document.createTextNode(String(child)) : child);
  }
  return node;
}

// Icon shapes follow Lucide (https://lucide.dev), ISC License:
// Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of
// Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.
// Permission to use, copy, modify, and/or distribute this software for any purpose
// with or without fee is hereby granted, provided that the above copyright notice and
// this permission notice appear in all copies.
const ICONS = {
  check: [["path", { d: "M20 6 9 17l-5-5" }]],
  x: [["path", { d: "M18 6 6 18" }], ["path", { d: "m6 6 12 12" }]],
  dash: [["path", { d: "M5 12h14" }]],
  flag: [["path", { d: "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" }], ["line", { x1: 4, x2: 4, y1: 22, y2: 15 }]],
  archive: [["rect", { width: 20, height: 5, x: 2, y: 3, rx: 1 }], ["path", { d: "M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" }], ["path", { d: "M10 12h4" }]],
  folder: [["path", { d: "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" }]],
  bookmark: [["path", { d: "m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" }]],
  search: [["circle", { cx: 11, cy: 11, r: 8 }], ["path", { d: "m21 21-4.3-4.3" }]],
  clock: [["circle", { cx: 12, cy: 12, r: 10 }], ["polyline", { points: "12 6 12 12 16 14" }]],
  shuffle: [["path", { d: "M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22" }], ["path", { d: "m18 2 4 4-4 4" }], ["path", { d: "M2 6h1.9c1.5 0 2.9.9 3.6 2.2" }], ["path", { d: "M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8" }], ["path", { d: "m18 14 4 4-4 4" }]],
  keyboard: [["rect", { width: 20, height: 16, x: 2, y: 4, rx: 2 }], ["path", { d: "M6 8h.01" }], ["path", { d: "M10 8h.01" }], ["path", { d: "M14 8h.01" }], ["path", { d: "M18 8h.01" }], ["path", { d: "M8 12h.01" }], ["path", { d: "M12 12h.01" }], ["path", { d: "M16 12h.01" }], ["path", { d: "M7 16h10" }]],
  "rotate-ccw": [["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }], ["path", { d: "M3 3v5h5" }]],
  "arrow-right": [["path", { d: "M5 12h14" }], ["path", { d: "m12 5 7 7-7 7" }]],
  "chevron-down": [["path", { d: "m6 9 6 6 6-6" }]],
  terminal: [["polyline", { points: "4 17 10 11 4 5" }], ["line", { x1: 12, x2: 20, y1: 19, y2: 19 }]],
  info: [["circle", { cx: 12, cy: 12, r: 10 }], ["path", { d: "M12 16v-4" }], ["path", { d: "M12 8h.01" }]],
  alert: [["circle", { cx: 12, cy: 12, r: 10 }], ["line", { x1: 12, x2: 12, y1: 8, y2: 12 }], ["line", { x1: 12, x2: 12.01, y1: 16, y2: 16 }]],
  sun: [
    ["circle", { cx: 12, cy: 12, r: 4 }],
    ["path", { d: "M12 2v2" }], ["path", { d: "M12 20v2" }],
    ["path", { d: "m4.93 4.93 1.41 1.41" }], ["path", { d: "m17.66 17.66 1.41 1.41" }],
    ["path", { d: "M2 12h2" }], ["path", { d: "M20 12h2" }],
    ["path", { d: "m6.34 17.66-1.41 1.41" }], ["path", { d: "m19.07 4.93-1.41 1.41" }],
  ],
  moon: [["path", { d: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" }]],
};

export function icon(name, size) {
  return el("svg", {
    class: `icon icon-${name}`, viewBox: "0 0 24 24", width: size, height: size, fill: "none",
    stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round",
    "aria-hidden": "true", focusable: "false",
  }, ICONS[name].map(([tag, attrs]) => el(tag, attrs)));
}

export function bilingualName(en, ar) {
  return el("span", { class: "name" }, en, " · ", el("span", { lang: "ar", dir: "rtl", class: "name-ar" }, ar));
}

// ---- Theme toggle (shares localStorage key "brova-study-mode" with study pages) ----

const MODE_KEY = "brova-study-mode";

export function initTheme() {
  const root = document.documentElement;
  const apply = () => {
    const ui = root.dataset.mode === "paper" ? "paper" : "dark";
    root.dataset.ui = ui;
    const tc = document.querySelector('meta[name="theme-color"]');
    if (tc) tc.setAttribute("content", ui === "paper" ? "#f6f3ec" : "#151513");
    for (const button of document.querySelectorAll(".theme-seg [data-setmode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.setmode === ui));
    }
    const mobile = document.getElementById("theme-icon");
    if (mobile) {
      const next = ui === "dark" ? "paper" : "dark";
      const label = `Switch to ${next} mode`;
      mobile.dataset.setmode = next;
      mobile.setAttribute("aria-label", label);
      mobile.title = label;
      mobile.replaceChildren(icon(next === "paper" ? "sun" : "moon", 16));
    }
  };

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-setmode]") : null;
    if (!target) return;
    const mode = target.dataset.setmode === "paper" ? "paper" : "dark";
    root.dataset.mode = mode;
    try {
      storageOrDefault(null)?.setItem(MODE_KEY, mode);
    } catch {
      // Storage blocked or full: keep theme active for this page view.
    }
    apply();
  });

  apply();
}

// ---- Last visited tracker ----

const LAST_KEY = "brova-last-visited";

export function recordVisit({ url, title, course = "", meta = "" }) {
  try {
    storageOrDefault(null)?.setItem(LAST_KEY, JSON.stringify({ url, title, course, meta, at: Date.now() }));
  } catch {
    // Storage blocked or full.
  }
}

export function loadLastVisit() {
  try {
    const raw = storageOrDefault(null)?.getItem(LAST_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && typeof v.url === "string" && typeof v.title === "string" ? v : null;
  } catch {
    return null;
  }
}

// ---- Global search modal (Ctrl/Cmd+K or "/") ----

const TYPE_LABEL = {
  course: "Course",
  exam: "Exam",
  chapter: "Chapter",
  section: "Section",
  rule: "Rule",
  term: "Term",
  question: "Question",
};
const TYPE_RANK = { course: 0, exam: 0, chapter: 1, section: 1, rule: 2, term: 2, question: 3 };

export function initSearch() {
  let index = null;
  let dialog = null;
  let input = null;
  let list = null;
  let active = 0;
  let matches = [];

  const ensureDialog = () => {
    if (dialog) return dialog;
    input = el("input", {
      type: "search",
      class: "search-input",
      placeholder: "Search courses, chapters, sections, terms, exams",
      "aria-label": "Search Brova",
      autocomplete: "off",
      spellcheck: "false",
    });
    list = el("ul", { class: "search-results", role: "listbox" });
    const closeBtn = el("button", { type: "button", class: "search-esc", onclick: () => dialog.close() }, "Esc");
    dialog = el("dialog", { class: "search-dialog", "aria-label": "Search Brova" },
      el("div", { class: "search-head" }, icon("search", 16), input, closeBtn),
      list,
      el("div", { class: "search-foot" },
        el("span", {}, el("kbd", { class: "kbd" }, "↑"), " ", el("kbd", { class: "kbd" }, "↓"), " move"),
        el("span", {}, el("kbd", { class: "kbd" }, "Enter"), " open"),
        el("span", {}, el("kbd", { class: "kbd" }, "Esc"), " close")),
    );
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
      else if (event.target.closest("a") && !event.metaKey && !event.ctrlKey && !event.shiftKey) dialog.close();
    });
    input.addEventListener("input", () => renderResults(input.value));
    input.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (matches.length) { active = (active + 1) % matches.length; highlightActive(); }
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (matches.length) { active = (active - 1 + matches.length) % matches.length; highlightActive(); }
      } else if (event.key === "Enter" && matches[active]) {
        event.preventDefault();
        dialog.close(); // the result may be on this same page
        location.href = matches[active].url;
      } else if (event.key === "Escape") {
        event.preventDefault();
        dialog.close();
      }
    });
    document.body.append(dialog);
    return dialog;
  };

  const highlightActive = () => {
    const items = list.querySelectorAll(".search-item");
    items.forEach((node, i) => {
      node.setAttribute("aria-selected", String(i === active));
      if (i === active) node.scrollIntoView({ block: "nearest" });
    });
  };

  const renderResults = (query) => {
    if (!index) {
      list.replaceChildren(el("li", { class: "search-empty" }, "Loading index…"));
      return;
    }
    const nowMs = Date.now();
    const visible = index.filter((item) => !(item.after && nowMs < item.after));
    const q = query.trim().toLowerCase();
    if (!q) {
      matches = visible.filter((x) => x.t === "course" || x.t === "exam").slice(0, 12);
    } else {
      const scored = [];
      for (const item of visible) {
        const title = item.title.toLowerCase();
        const sub = (item.sub || "").toLowerCase();
        const code = (item.c || "").toLowerCase();
        let score = 99;
        if (title === q || code === q) score = 0;
        else if (title.startsWith(q)) score = 1;
        else if (title.includes(q)) score = 2;
        else if (code.includes(q)) score = 3;
        else if (sub.includes(q)) score = 4;
        if (score < 99) scored.push({ item, score });
      }
      scored.sort((a, b) => a.score - b.score || (TYPE_RANK[a.item.t] ?? 9) - (TYPE_RANK[b.item.t] ?? 9) || a.item.title.localeCompare(b.item.title, "en"));
      matches = scored.slice(0, 20).map((x) => x.item);
    }
    active = 0;
    if (!matches.length) {
      list.replaceChildren(el("li", { class: "search-empty" }, `No matches for "${query.trim()}"`));
      return;
    }
    list.replaceChildren(...matches.map((item, i) =>
      el("li", { role: "option", class: "search-item", "aria-selected": String(i === 0) },
        el("a", { href: item.url, class: "search-link" },
          el("span", { class: "search-badge" }, TYPE_LABEL[item.t] ?? item.t),
          el("span", { class: "search-text" },
            el("span", { class: "search-title" }, item.title),
            item.sub ? el("span", { class: "search-sub" }, item.sub) : null),
          item.c ? el("span", { class: "search-course" }, item.c) : null))));
  };

  const open = async () => {
    const dlg = ensureDialog();
    if (!dlg.open) dlg.showModal();
    input.focus();
    input.select();
    if (!index) {
      renderResults("");
      try {
        index = await fetchJson("data/search-index.json?v=__BUILD__", { cache: "default" });
      } catch {
        index = [];
        list.replaceChildren(el("li", { class: "search-empty" }, "Search index unavailable"));
        return;
      }
    }
    renderResults(input.value);
  };

  const btn = document.getElementById("search-btn");
  if (btn) btn.addEventListener("click", open);

  document.addEventListener("keydown", (event) => {
    const tag = event.target instanceof Element ? event.target.tagName : "";
    const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target?.isContentEditable;
    if ((event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      open();
    } else if (event.key === "/" && !inField && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      open();
    }
  });
}

// ---- Loading ----

export class LoadError extends Error {
  constructor({ kind, url, status = null }) {
    super(kind === "network" ? `Could not reach ${url}` : `Could not load ${url}`);
    this.name = "LoadError";
    this.kind = kind;
    this.url = url;
    this.status = status;
  }
}

export async function fetchJson(url, { cache = "no-cache" } = {}) {
  let response;
  try {
    response = await fetch(url, { cache });
  } catch {
    throw new LoadError({ kind: "network", url });
  }
  if (!response.ok) throw new LoadError({ kind: "load", url, status: response.status });
  try {
    return await response.json();
  } catch {
    throw new LoadError({ kind: "load", url, status: null });
  }
}

// ---- Exam timer ----

// Where the exam timer stands. It reads the clock instead of counting ticks, because a phone that
// sleeps stops the ticks but not the time. All values are in seconds, except startedAt and now
// (milliseconds). limit <= 0 means a stopwatch. The time never runs back if the clock is changed.
export function readTimer({ startedAt, now, last, limit }) {
  const passed = Math.max(last, Math.floor((now - startedAt) / 1000));
  const elapsed = limit > 0 ? Math.min(passed, limit) : passed;
  const isUp = limit > 0 && elapsed >= limit;
  return { elapsed, isUp, fiveLeft: limit > 0 && !isUp && limit - last > 300 && limit - elapsed <= 300 };
}

// ---- Saved state (localStorage key "brova") ----

const STATE_KEY = "brova";

export function emptyState() {
  return { schemaVersion: 1, lastSemester: null, scores: {} };
}

function isState(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    value.schemaVersion === 1 &&
    (value.lastSemester === null || typeof value.lastSemester === "string") &&
    value.scores !== null &&
    typeof value.scores === "object" &&
    !Array.isArray(value.scores)
  );
}

// Reading localStorage itself can throw when site data is blocked.
function storageOrDefault(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadState(storage) {
  try {
    const raw = storageOrDefault(storage)?.getItem(STATE_KEY);
    const value = raw ? JSON.parse(raw) : null;
    return isState(value) ? value : emptyState();
  } catch {
    return emptyState();
  }
}

// Every write goes through here: load, change, save in one step, so no page
// ever saves a copy it loaded earlier (another tab or the Back button may have
// written since then).
export function updateState(fn, storage) {
  const target = storageOrDefault(storage);
  const next = fn(loadState(target));
  try {
    target?.setItem(STATE_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked or full: the site works without saved state.
  }
  return next;
}

// ---- Report links ----

// Cuts `text` so that it, including the final "…", is at most `cap` characters.
export function truncate(text, cap) {
  return text.length <= cap ? text : `${text.slice(0, cap - 1)}…`;
}

function issueUrl(title, lines) {
  return `${REPO_URL}/issues/new?${new URLSearchParams({ title, body: lines.join("\n") })}`;
}

export function questionReportUrl({ examId, hash, number, questionText, myAnswer, markedCorrect, pageUrl }) {
  return issueUrl(`Report: ${examId} Q${number}`, [
    `Exam: ${examId} (version ${hash})`,
    `Question ${number}: ${truncate(questionText, 500)}`,
    `My answer: ${myAnswer}`,
    ...(markedCorrect ? [`Marked correct: ${markedCorrect}`] : []),
    `Page: ${pageUrl}`,
    "",
    "Reason:",
  ]);
}

export function errorReportUrl({ message, source, line, column, stack, pageUrl, userAgent }) {
  const text = String(message);
  return issueUrl(`Error: ${truncate(text, 100)}`, [
    `Page: ${pageUrl}`,
    `Message: ${text}`,
    ...(source ? [`Source: ${source}:${line}:${column}`] : []),
    ...(stack ? [`Stack: ${truncate(stack, 1500)}`] : []),
    `Browser: ${userAgent}`,
  ]);
}

// ---- Banner and error handlers ----

// `kind` is "error" (load and render failures) or "notice" (invalid link, no exams).
export function showBanner(message, { url, reportError, kind = "error" } = {}) {
  const banner = document.getElementById("banner");
  if (!banner) return;
  const report = reportError
    ? el(
        "a",
        {
          href: errorReportUrl({ ...reportError, pageUrl: location.href, userAgent: navigator.userAgent }),
          target: "_blank",
          rel: "noopener",
        },
        "Report this error",
      )
    : null;
  banner.replaceChildren(
    el("div", { class: `banner banner-${kind}`, role: kind === "error" ? "alert" : "status" },
      icon(kind === "error" ? "alert" : "info", 16),
      el("div", { class: "banner-body" },
        el("p", {}, message, url ? [" ", el("span", { class: "banner-url" }, url)] : null),
        report)),
  );
}

// True when `text` (a file name or a stack) points at this site's own files, or
// at nothing at all (code typed in the console). Errors from browser extensions
// and in-app browser scripts point at other URLs and are ignored.
function isOwnSource(text) {
  const siteBase = new URL("../", import.meta.url).href;
  if (!text || text.includes(siteBase)) return true;
  return !/[a-z][a-z0-9+.-]*:\/\//i.test(text);
}

export function installErrorHandlers() {
  window.addEventListener("error", (event) => {
    // "Script error." is a muted error from a script on another origin.
    if (event.message === "Script error." || !isOwnSource(event.filename)) return;
    showBanner("Something went wrong on this page.", {
      reportError: {
        message: event.message,
        source: event.filename,
        line: event.lineno,
        column: event.colno,
        stack: event.error?.stack,
      },
    });
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const stack = reason instanceof Error ? reason.stack : undefined;
    if (!(reason instanceof Error) || !isOwnSource(stack)) return;
    showBanner("Something went wrong on this page.", { reportError: { message: reason.message, stack } });
  });
}
