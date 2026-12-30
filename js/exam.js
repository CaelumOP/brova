// Exam rehearsal engine: supports Study mode (instant check) and Rehearsal mode
// (deferred grading, timer, editable selections), autosave across reloads, question
// and option shuffling, flag-for-review filtering, retry missed, and keyboard shortcuts.
import {
  EXAM_ID_PATTERN, LoadError, bilingualName, el, fetchJson, icon, initSearch, initTheme,
  installErrorHandlers, questionReportUrl, readTimer, recordVisit, registerSw, showBanner, tidyUrl, updateState,
} from "./common.js?v=__BUILD__";
import { gradeExam, gradeQuestion, isAnswered, keepsOptionOrder } from "./grading.js?v=__BUILD__";
import { math, showBlocks } from "./rich.js?v=__BUILD__";
import { tokenize } from "./syntax.js?v=__BUILD__";

installErrorHandlers();
initTheme();
initSearch();
registerSw();
tidyUrl();

const main = document.getElementById("main");
const params = new URLSearchParams(location.search);
const examId = params.get("id") ?? "";
const debug = params.get("debug") === "true";
const PROGRESS_KEY = `brova-exam-progress:${examId}`;

const state = {
  manifest: null,
  course: null,
  semester: null,
  entry: null,
  exam: null,
  mode: "rehearsal",        // "study" | "rehearsal"
  timerLimit: 0,            // 0 = off, -1 = stopwatch, >0 = seconds limit
  elapsedSec: 0,
  shuffleQ: false,
  shuffleOpts: false,
  qOrder: [],               // indices into exam.questions
  optOrders: {},            // originalQIdx -> array of option indices (or [true,false])
  answers: {},              // originalQIdx -> answer, in the shape js/grading.js describes
  revealed: {},             // originalQIdx -> boolean
  flags: {},                // originalQIdx -> boolean
  filter: "all",            // "all" | "flagged" | "left"
  activePos: 0,             // position in qOrder
  result: null,
  isRetrySubset: false,
  submitArmedAt: 0,         // when Submit was pressed with blanks left; 0 = not pressed
};

let arrowKeyMove = false;
let timerHandle = null;
let disarmHandle = null;
const ARM_MS = 6000;        // how long "press again to submit" stays up
const DOUBLE_TAP_MS = 500;  // a second press this soon is a double tap, not a confirmation
let restoredNotice = false;
const ui = {
  title: null, summary: null, mainButton: null, legend: null, countLabel: null,
  progressFill: null, timerEl: null, questionsWrap: null, mapGrid: null,
  filterBtns: {}, keysPanel: null, questions: {}, mapLinks: {},
};

function shuffleArr(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function saveProgress() {
  try {
    if (!state.exam) return;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      hash: state.entry?.hash,
      mode: state.mode,
      timerLimit: state.timerLimit,
      elapsedSec: state.elapsedSec,
      shuffleQ: state.shuffleQ,
      shuffleOpts: state.shuffleOpts,
      qOrder: state.qOrder,
      optOrders: state.optOrders,
      answers: state.answers,
      revealed: state.revealed,
      flags: state.flags,
      isRetrySubset: state.isRetrySubset,
      finished: Boolean(state.result),
    }));
  } catch {
    // Storage blocked or full.
  }
}

function clearProgress() {
  try {
    localStorage.removeItem(PROGRESS_KEY);
  } catch {
    // Ignore.
  }
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || saved.hash !== state.entry?.hash || !Array.isArray(saved.qOrder) || !saved.qOrder.length) return null;
    return saved;
  } catch {
    return null;
  }
}

function initOrderAndOptions(subset = null) {
  initQuestionOrder(subset);
  initOptionOrders();
}

function initQuestionOrder(subset) {
  const base = subset ? [...subset].sort((a, b) => a - b) : state.exam.questions.map((_, i) => i);
  state.qOrder = state.shuffleQ ? shuffleArr(base) : base;
}

function initOptionOrders() {
  state.optOrders = {};
  for (const idx of state.qOrder) {
    const q = state.exam.questions[idx];
    if (q.type === "tf") state.optOrders[idx] = [true, false];
    else if (q.type === "order") state.optOrders[idx] = scrambled(q.options.length);
    else if (q.type === "mc" || q.type === "multi") {
      const idxs = q.options.map((_, i) => i);
      state.optOrders[idx] = state.shuffleOpts ? shuffleArr(idxs) : idxs;
    }
  }
}

// Steps to put in order are always mixed up, and never start out already in order.
function scrambled(count) {
  const steps = Array.from({ length: count }, (_, i) => i);
  let mixed = steps;
  while (mixed.every((step, i) => step === i)) mixed = shuffleArr(steps);
  return mixed;
}

function answered(origIdx) {
  return isAnswered(state.exam.questions[origIdx], state.answers[origIdx]);
}

start();

async function start() {
  if (!EXAM_ID_PATTERN.test(examId)) {
    main.replaceChildren(el("p", {}, el("a", { href: "./" }, "Go to the home page")));
    showBanner("Invalid exam link", { kind: "notice" });
    return;
  }

  try {
    [state.manifest, state.exam] = await Promise.all([
      fetchJson("data/manifest.json"),
      fetchJson(`data/exams/${examId}.json`),
    ]);
  } catch (error) {
    if (!(error instanceof LoadError)) throw error;
    main.replaceChildren();
    if (error.kind === "network") showBanner("Could not reach the site. Check your connection.");
    else {
      const what = error.url.endsWith("manifest.json") ? "the exam list" : "this exam";
      showBanner(`Could not load ${what}${error.status ? ` (${error.status})` : ""}`, { url: error.url });
    }
    return;
  }

  state.entry = state.manifest.exams.find((e) => e.id === examId) ?? null;
  state.course = state.manifest.courses.find((c) => c.code === state.exam.course);
  state.semester = state.manifest.semesters.find((s) => s.id === state.exam.semester);
  if (!state.entry || !state.course || !state.semester) {
    main.replaceChildren();
    showBanner("Could not load this exam. Reload the page.");
    return;
  }
  updateState((s) => ({ ...s, lastSemester: state.semester.id }));
  recordVisit({
    url: `exam?id=${encodeURIComponent(examId)}`,
    title: state.exam.title,
    course: state.course.code,
    meta: `${state.exam.questions.length} Q`,
  });

  const saved = loadProgress();
  if (saved) {
    state.mode = saved.mode === "study" ? "study" : "rehearsal";
    state.timerLimit = Number.isFinite(saved.timerLimit) ? saved.timerLimit : 0;
    state.elapsedSec = Number.isFinite(saved.elapsedSec) ? saved.elapsedSec : 0;
    state.shuffleQ = Boolean(saved.shuffleQ);
    state.shuffleOpts = Boolean(saved.shuffleOpts);
    state.qOrder = saved.qOrder.filter((i) => Number.isInteger(i) && i >= 0 && i < state.exam.questions.length);
    state.optOrders = saved.optOrders && typeof saved.optOrders === "object" ? saved.optOrders : {};
    state.answers = saved.answers && typeof saved.answers === "object" ? saved.answers : {};
    state.revealed = saved.revealed && typeof saved.revealed === "object" ? saved.revealed : {};
    state.flags = saved.flags && typeof saved.flags === "object" ? saved.flags : {};
    state.isRetrySubset = Boolean(saved.isRetrySubset);
    if (!state.qOrder.length) initOrderAndOptions();
    restoredNotice = Object.keys(state.answers).length > 0 || Object.values(state.flags).some(Boolean);
    if (saved.finished) {
      state.result = computeResult();
    }
  } else {
    initOrderAndOptions();
  }

  try {
    render();
    installShortcuts();
    if (!state.result && state.timerLimit !== 0) startTimer();
  } catch (error) {
    main.replaceChildren();
    showBanner("This exam could not be displayed", { reportError: { message: error.message, stack: error.stack } });
  }
}

// ---- Helpers ----

// Plain text, with real powers and small index numbers when the exam asks for them.
const fmt = (text) => (state.exam.math ? math(text) : text);

function letterOf(index) {
  return String.fromCharCode("A".charCodeAt(0) + index);
}

function answerText(question, answer) {
  if (!isAnswered(question, answer)) return "Not answered";
  const option = (i) => `${letterOf(i)}) ${question.options[i]}`;
  switch (question.type) {
    case "tf": return answer ? "True" : "False";
    case "multi": return answer.map(option).join("; ");
    case "match": return answer.map((a, row) => `${question.rows[row].text} = ${letterOf(a)}`).join("; ");
    case "order": return answer.map((i) => question.options[i]).join(", then ");
    case "open": return answer ? "I knew it" : "I missed it";
    default: return option(answer);
  }
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

function stopTimer() {
  if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
}

function updateTimerUI() {
  const isHidden = state.timerLimit === 0;
  const remaining = state.timerLimit > 0 ? Math.max(0, state.timerLimit - state.elapsedSec) : state.elapsedSec;
  const isLow = state.timerLimit > 0 && remaining <= 300 && !state.result;
  const label = formatClock(remaining);
  for (const node of [ui.timerEl, ui.mobileTimer]) {
    if (!node) continue;
    node.hidden = isHidden;
    if (!isHidden) {
      node.replaceChildren(icon("clock", 13), el("span", {}, label));
      node.classList.toggle("is-low", isLow);
    }
  }
}

function announce(msg) {
  if (!ui.liveRegion) return;
  ui.liveRegion.textContent = "";
  setTimeout(() => { if (ui.liveRegion) ui.liveRegion.textContent = msg; }, 20);
}

function startTimer() {
  stopTimer();
  updateTimerUI();
  if (state.timerLimit === 0 || state.result) return;
  const startedAt = Date.now() - state.elapsedSec * 1000;
  let savedSec = state.elapsedSec;
  timerHandle = setInterval(() => {
    const now = readTimer({ startedAt, now: Date.now(), last: state.elapsedSec, limit: state.timerLimit });
    if (now.elapsed === state.elapsedSec && !now.isUp) return;
    state.elapsedSec = now.elapsed;
    updateTimerUI();
    if (now.fiveLeft) announce("5 minutes remaining.");
    if (now.elapsed - savedSec >= 5) {
      savedSec = now.elapsed;
      saveProgress();
    }
    if (now.isUp) {
      stopTimer();
      showBanner("Time is up. Your exam has been graded.", { kind: "notice" });
      finish();
    }
  }, 250);
}

// Leaving the page pauses the timer, also when the browser keeps the page for the Back button.
// A sleeping phone or another app does not leave the page, so the time goes on.
window.addEventListener("pagehide", () => {
  if (!timerHandle) return;
  stopTimer();
  saveProgress();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted && state.exam && !state.result && state.timerLimit !== 0) startTimer();
});

function computeResult() {
  const qs = state.qOrder.map((i) => state.exam.questions[i]);
  const ans = state.qOrder.map((i) => (state.answers[i] === undefined ? null : state.answers[i]));
  return gradeExam(qs, ans);
}

function updateProgress() {
  const total = state.qOrder.length;
  const done = state.qOrder.filter(answered).length;
  const flagged = state.qOrder.filter((i) => Boolean(state.flags[i])).length;
  const left = total - done;
  if (ui.countLabel) ui.countLabel.textContent = `${done} / ${total}`;
  if (ui.mobileCount) ui.mobileCount.textContent = `${done} / ${total}`;
  if (ui.progressFill) ui.progressFill.style.width = `${total ? Math.round((100 * done) / total) : 0}%`;
  if (ui.filterBtns.all) ui.filterBtns.all.textContent = `All (${total})`;
  if (ui.filterBtns.flagged) ui.filterBtns.flagged.textContent = `Flagged (${flagged})`;
  if (ui.filterBtns.left) ui.filterBtns.left.textContent = `Left (${left})`;
  applyMapFilter();
}

function applyMapFilter() {
  for (const idx of state.qOrder) {
    const link = ui.mapLinks[idx];
    if (!link) continue;
    const isFlagged = Boolean(state.flags[idx]);
    let show = true;
    if (state.filter === "flagged") show = isFlagged;
    else if (state.filter === "left") show = !answered(idx);
    link.hidden = !show;
  }
  for (const [k, btn] of Object.entries(ui.filterBtns)) {
    btn.setAttribute("aria-pressed", String(state.filter === k));
  }
}

// ---- Rendering ----

function renderControls() {
  const modeBtn = (val, label) =>
    el("button", {
      type: "button",
      "aria-pressed": String(state.mode === val),
      onclick: () => switchMode(val),
    }, label);

  const timerSel = el("select", {
    class: "ctrl-select",
    "aria-label": "Timer",
    onchange: (e) => {
      state.timerLimit = Number(e.target.value);
      state.elapsedSec = 0;
      saveProgress();
      if (!state.result) startTimer();
      else updateTimerUI();
    },
  },
  [
    [0, "Timer: Off"],
    [-1, "Stopwatch"],
    [1800, "30 min"],
    [3600, "60 min"],
    [5400, "90 min"],
  ].map(([v, label]) => el("option", { value: String(v), selected: state.timerLimit === v }, label)));

  const mkToggle = (checked, label, onChange) =>
    el("label", { class: "ctrl-check" },
      el("input", { type: "checkbox", checked, onchange: (e) => onChange(e.target.checked) }),
      el("span", {}, label));

  const shuffleQToggle = mkToggle(state.shuffleQ, "Shuffle questions", (val) => {
    state.shuffleQ = val;
    reorder(() => initQuestionOrder(state.isRetrySubset ? state.qOrder : null));
  });
  const shuffleOptToggle = mkToggle(state.shuffleOpts, "Shuffle options", (val) => {
    state.shuffleOpts = val;
    reorder(initOptionOrders);
  });

  const restoredBar = restoredNotice
    ? el("span", { class: "ctrl-restored" },
        "Progress restored · ",
        el("button", { type: "button", class: "link-btn", onclick: () => { restoredNotice = false; retake(false); } }, "Start fresh"))
    : null;

  return el("div", { class: "exam-controls" },
    el("div", { class: "ctrl-group" },
      el("div", { class: "theme-seg ctrl-seg", role: "group", "aria-label": "Exam mode" },
        modeBtn("rehearsal", "Rehearsal"),
        modeBtn("study", "Instant check")),
      timerSel,
      renderTopicJump(),
      shuffleQToggle,
      shuffleOptToggle),
    restoredBar);
}

// A long exam is easier to use one topic at a time. With shuffled questions the topics are
// mixed together, so there is nothing to jump to.
function renderTopicJump() {
  const topics = [...new Set(state.qOrder.map((i) => state.exam.questions[i].topic))];
  if (state.shuffleQ || topics.length < 2) return null;
  return el("select", {
    class: "ctrl-select",
    "aria-label": "Jump to topic",
    onchange: (e) => {
      const pos = state.qOrder.findIndex((i) => state.exam.questions[i].topic === e.target.value);
      e.target.value = "";
      if (pos < 0) return;
      state.activePos = pos;
      ui.questions[state.qOrder[pos]].fieldset.scrollIntoView({ block: "start" });
    },
  }, el("option", { value: "" }, "Jump to…"), topics.map((topic) => el("option", { value: topic }, topic)));
}

function switchMode(nextMode) {
  if (state.mode === nextMode) return;
  state.mode = nextMode;
  if (nextMode === "study" && !state.result) {
    // Reveal any already-answered questions when switching into Instant check
    for (const idx of state.qOrder) {
      if (answered(idx) && !state.revealed[idx]) {
        reveal(idx);
      }
    }
  }
  saveProgress();
  render();
  announce(nextMode === "rehearsal" ? "Switched to Rehearsal mode." : "Switched to Instant check mode.");
}

// Applies a changed shuffle setting to the questions on the page. Answers, flags and checked
// questions are stored by original question and option, so they all stay as they are.
function reorder(applyOrder) {
  const current = state.qOrder[state.activePos];
  applyOrder();
  state.activePos = Math.max(0, state.qOrder.indexOf(current));
  if (state.result) state.result = computeResult();
  saveProgress();
  render();
}

function render() {
  disarmSubmit();
  const { exam, course, semester, manifest } = state;
  document.title = `${exam.title} — Brova · بروفة`;

  const crumb = (child, last = false) => el("li", {}, child, last ? null : el("span", { class: "crumb-sep", "aria-hidden": "true" }, "/"));
  const breadcrumb = el("nav", { "aria-label": "Breadcrumb", class: "breadcrumb" },
    el("ol", {},
      crumb(el("a", { href: "./" }, "All courses")),
      crumb(el("a", { href: `./?${new URLSearchParams({ course: course.code })}` }, course.code)),
      crumb(el("a", { href: `./?${new URLSearchParams({ course: course.code })}#s-${semester.id}` }, semester.name)),
      crumb(el("span", { "aria-current": "page" }, exam.title), true)));

  ui.title = el("h1", { tabindex: "-1" }, exam.title);
  const modeHint = state.mode === "rehearsal"
    ? "Rehearsal mode: change answers freely, flag uncertain items, then submit to grade"
    : "Instant check mode: each answer is checked and explained right away";

  const header = el("header", { class: "exam-header" },
    breadcrumb,
    ui.title,
    el("p", { class: "exam-course" }, bilingualName(course.name.en, course.name.ar)),
    exam.description ? el("p", { class: "exam-desc" }, exam.description) : null,
    exam.sources ? renderSources(exam.sources) : null,
    el("p", { class: "exam-meta" }, [
      state.isRetrySubset ? `Retry round · ${state.qOrder.length} missed` : `${exam.questions.length} questions`,
      semester.name,
    ].join(" · ")),
    renderControls(),
    el("p", { class: "exam-hint" }, modeHint,
      el("span", { class: "visually-hidden" }, ". Keyboard: A–D or 1–4 select, J/K next/prev, F flag.")));

  ui.summary = el("section", { class: "summary has-index", hidden: true, "aria-labelledby": "summary-heading" });
  ui.questions = {};
  const questionNodes = state.qOrder.map((origIdx, pos) => renderQuestion(origIdx, pos));
  const questions = el("div", { class: "questions" }, header, ui.summary, questionNodes);
  const side = el("div", { class: "side" }, renderMap(), renderNextCard(manifest));
  ui.liveRegion = el("div", { class: "visually-hidden", role: "status", "aria-live": "polite", "aria-atomic": "true" });
  main.replaceChildren(ui.liveRegion, el("div", { class: "exam-layout" }, questions, side), renderMobileBar());

  // Restore revealed states visually
  if (state.result) {
    for (const idx of state.qOrder) reveal(idx, { silent: true });
    renderSummary(state.result);
    ui.legend.hidden = false;
    ui.legend.replaceChildren(
      el("span", {}, `Correct ${state.result.correct}`),
      el("span", {}, `Incorrect ${state.result.incorrect}`),
      el("span", {}, `Unanswered ${state.result.unanswered}`),
    );
  } else {
    for (const idx of state.qOrder) {
      if (state.revealed[idx]) reveal(idx, { silent: true });
      else if (answered(idx)) {
        ui.mapLinks[idx]?.classList.add("answered");
      }
      if (state.flags[idx]) applyFlagUI(idx);
    }
  }
  updateProgress();
  updateTimerUI();
}

function renderSources({ about, papers }) {
  return el("details", { class: "exam-sources" },
    el("summary", {}, el("span", {}, "Where the questions come from"), icon("chevron-down", 16)),
    el("p", {}, about),
    el("ul", {}, Object.entries(papers).map(([name, text]) => el("li", {}, el("strong", {}, `${name}. `), text))));
}

function renderQuestion(origIdx, pos) {
  const question = state.exam.questions[origIdx];
  const number = pos + 1;
  const status = el("span", { class: "status", hidden: true });
  const explanation = el("div", { class: "explanation", hidden: true, tabindex: "-1" },
    el("strong", { class: "why" }, question.type === "open" ? "Answer" : "Why"), " ", fmt(question.explanation),
    showBlocks(question.answerShow),
    question.answerNote ? el("p", { class: "question-note" }, fmt(question.answerNote)) : null);

  const flagBtn = el("button", {
    type: "button",
    class: "flag-btn",
    "aria-label": `Flag question ${number} for review`,
    "aria-pressed": String(Boolean(state.flags[origIdx])),
    title: "Flag for review (F)",
    onclick: () => toggleFlag(origIdx),
  }, icon("bookmark", 15));

  const report = el("a", {
    class: "report", target: "_blank", rel: "noopener", hidden: true,
    "aria-label": `Report question ${number}`, title: `Report question ${number}`,
  }, icon("flag", 15));

  const { body, rows, paint, showAnswer } = renderAnswerBody(origIdx);

  const code = question.code
    ? el("div", { class: "code" },
        el("div", { class: "code-bar" }, icon("terminal", 14), el("span", { class: "code-label" }, question.codeLanguage ?? "code")),
        el("pre", { dir: "ltr" }, el("code", {},
          tokenize(question.code, question.codeLanguage).map((t) =>
            t.type === "plain" ? t.text : el("span", { class: `syn-${t.type}` }, t.text)))))
    : null;

  const image = question.image
    ? el("div", { class: "question-image", tabindex: "0", role: "group", "aria-label": "Diagram" },
        el("img", { src: `data/exam-images/${question.image.src}`, alt: question.image.alt }))
    : null;

  // These take several steps to answer, so Instant check waits for this button.
  const checkBtn = MULTI_STEP.has(question.type) && state.mode === "study"
    ? el("button", {
        type: "button",
        class: "button-secondary check-btn",
        disabled: !answered(origIdx),
        onclick: () => reveal(origIdx),
      }, "Check answer")
    : null;

  const fieldset = el("fieldset", {
    class: `question${state.flags[origIdx] ? " is-flagged" : ""}`,
    id: `q-${number}`,
    onclick: () => { state.activePos = pos; },
    onfocusin: () => { state.activePos = pos; },
  },
  el("legend", {},
    el("span", { class: "question-head" },
      el("span", { class: "question-label" }, `Q${number} · ${question.topic}`),
      status),
    question.source ? el("span", { class: "question-source" }, question.source) : null,
    question.intro ? el("span", { class: "question-intro" }, fmt(question.intro)) : null,
    el("span", { class: "question-text" }, highlighted(question)),
    question.note ? el("span", { class: "question-note" }, fmt(question.note)) : null),
  image,
  showBlocks(question.show),
  code,
  body,
  checkBtn,
  explanation,
  el("div", { class: "q-actions" }, flagBtn, report));

  ui.questions[origIdx] = { fieldset, status, explanation, flagBtn, report, rows, paint, checkBtn, pos, number };
  if (question.type === "open" && answered(origIdx)) showAnswer();
  return fieldset;
}

const MULTI_STEP = new Set(["multi", "match", "order"]);

function highlighted({ question, highlight }) {
  if (!highlight) return fmt(question);
  const at = question.indexOf(highlight);
  return [fmt(question.slice(0, at)), el("mark", {}, fmt(highlight)), fmt(question.slice(at + highlight.length))];
}

// Each body returns its node and `paint(given, correctAnswer, status)`, which locks it and
// shows what was right. `rows` are the options that keyboard shortcuts can pick.
function renderAnswerBody(origIdx) {
  switch (state.exam.questions[origIdx].type) {
    case "match": return renderMatch(origIdx);
    case "order": return renderOrder(origIdx);
    case "open": return renderOpen(origIdx);
    default: return renderOptions(origIdx);
  }
}

// mc, tf and multi
function renderOptions(origIdx) {
  const question = state.exam.questions[origIdx];
  const isMulti = question.type === "multi";
  const fileOrder = question.type === "tf" ? [true, false] : question.options.map((_, i) => i);
  // Decided here, not when the options are mixed, so progress saved with a mixed order is right too.
  const optOrder = keepsOptionOrder(question) ? fileOrder : state.optOrders[origIdx] ?? fileOrder;
  const savedAns = state.answers[origIdx] === undefined ? null : state.answers[origIdx];

  const rows = optOrder.map((origValue, displayIdx) => {
    const input = el("input", {
      class: "visually-hidden",
      type: isMulti ? "checkbox" : "radio",
      name: `q-${origIdx}`,
      value: String(origValue),
      checked: isMulti ? Boolean(savedAns?.includes(origValue)) : savedAns === origValue,
      onchange: () => choose(origIdx, isMulti
        ? rows.filter((r) => r.input.checked).map((r) => r.value).sort((a, b) => a - b)
        : origValue),
    });
    const keycap = question.type === "tf" ? (origValue ? "T" : "F") : letterOf(displayIdx);
    const labelText = question.type === "tf" ? (origValue ? "True" : "False") : fmt(question.options[origValue]);
    const end = el("span", { class: "end-label" });
    return {
      value: origValue,
      input,
      end,
      row: el("label", { class: "option" }, input, el("span", { class: "chip" }, keycap), el("span", { class: "option-text" }, labelText), end),
    };
  });

  const paint = (given, correctAnswer) => {
    const has = (answer, value) => (isMulti ? Boolean(answer?.includes(value)) : answer === value);
    for (const row of rows) {
      row.input.disabled = true;
      row.row.classList.remove("picked-correct", "picked-wrong", "missed");
      if (has(given, row.value)) {
        row.row.classList.add(has(correctAnswer, row.value) ? "picked-correct" : "picked-wrong");
        row.end.replaceChildren("Your answer");
      } else if (has(correctAnswer, row.value)) {
        row.row.classList.add("missed");
        row.end.replaceChildren(icon("arrow-right", 14), "Correct answer");
      }
    }
  };

  const body = el("div", {
    class: `options options-${question.type}`,
    onkeydown: (event) => { if (!isMulti) optionKey(event, origIdx); },
  }, rows.map((r) => r.row));
  return { body, rows, paint };
}

// Long options would be cut off inside a drop-down on a phone, so they are listed above the
// rows and the drop-downs hold only their letters.
const LONG_OPTION = 28;

function renderMatch(origIdx) {
  const question = state.exam.questions[origIdx];
  const saved = state.answers[origIdx];
  const answer = question.rows.map((_, row) => saved?.[row] ?? null);
  const useLetters = question.options.some((option) => option.length > LONG_OPTION);
  const name = (i) => (useLetters ? letterOf(i) : question.options[i]);

  const rows = question.rows.map(({ text }, row) => {
    const select = el("select", {
      class: "ctrl-select match-select",
      "aria-label": `Match for: ${text}`,
      onchange: (event) => {
        answer[row] = event.target.value === "" ? null : Number(event.target.value);
        choose(origIdx, [...answer]);
      },
    },
    el("option", { value: "", selected: answer[row] === null }, "Choose…"),
    question.options.map((_, i) => el("option", { value: String(i), selected: answer[row] === i }, name(i))));
    const end = el("span", { class: "end-label" });
    return { select, end, row: el("li", { class: "match-row" }, el("span", { class: "match-text" }, text), select, end) };
  });

  const paint = (given, correctAnswer) => rows.forEach(({ select, end, row }, i) => {
    const ok = given?.[i] === correctAnswer[i];
    select.disabled = true;
    row.classList.add(ok ? "is-right" : "is-wrong");
    end.replaceChildren(icon(ok ? "check" : "x", 14), ok ? "Correct" : `Correct answer: ${name(correctAnswer[i])}`);
  });

  const bank = useLetters
    ? el("ul", { class: "match-bank" }, question.options.map((option, i) =>
        el("li", {}, el("span", { class: "chip" }, letterOf(i)), el("span", {}, option))))
    : null;
  return { body: el("div", { class: "match" }, bank, el("ul", { class: "match-rows" }, rows.map((r) => r.row))), rows: [], paint };
}

function renderOrder(origIdx) {
  const question = state.exam.questions[origIdx];
  const steps = state.optOrders[origIdx] ?? scrambled(question.options.length);
  const slots = el("ol", { class: "order-slots" });
  const pool = el("div", { class: "order-pool" });
  const placed = () => state.answers[origIdx] ?? [];

  const place = (next, focusStep) => {
    choose(origIdx, next);
    draw();
    const target = body.querySelector(`[data-step="${focusStep}"]`) ?? slots.querySelector("button:last-of-type");
    target?.focus({ preventScroll: true });
  };
  const draw = () => {
    const now = placed();
    slots.replaceChildren(...question.options.map((_, i) => el("li", { class: `order-slot${i < now.length ? " is-filled" : ""}` },
      el("span", { class: "chip" }, String(i + 1)),
      i < now.length
        ? el("button", {
            type: "button",
            class: "order-step",
            "data-step": String(now[i]),
            "aria-label": `Step ${i + 1}: ${question.options[now[i]]}. Remove`,
            onclick: () => place(now.filter((step) => step !== now[i]), now[i]),
          }, el("span", {}, question.options[now[i]]), icon("x", 14))
        : null)));
    const left = steps.filter((step) => !now.includes(step));
    pool.replaceChildren(...left.map((step, i) => el("button", {
      type: "button",
      class: "order-step",
      "data-step": String(step),
      onclick: () => place([...now, step], left[i + 1] ?? left[0]),
    }, question.options[step])));
    pool.hidden = left.length === 0;
  };

  const paint = (given, correctAnswer, status) => {
    pool.hidden = true;
    slots.replaceChildren(...correctAnswer.map((step, i) => {
      const mine = given?.[i];
      const ok = mine === step;
      return el("li", { class: `order-slot is-filled ${ok ? "is-right" : "is-wrong"}` },
        el("span", { class: "chip" }, String(i + 1)),
        el("span", { class: "order-text" }, mine === undefined ? "Not placed" : question.options[mine]),
        el("span", { class: "end-label" }, icon(ok ? "check" : "x", 14), ok ? "Correct" : null));
    }));
    if (status !== "correct") {
      solution.replaceChildren(el("strong", { class: "why" }, "Correct order"),
        el("ol", {}, correctAnswer.map((step) => el("li", {}, question.options[step]))));
      solution.hidden = false;
    }
  };

  const solution = el("div", { class: "order-solution", hidden: true });
  const body = el("div", { class: "order" }, slots, pool, solution);
  draw();
  return { body, rows: [], paint };
}

// A question to think about: the student sees the answer, then says whether they knew it.
function renderOpen(origIdx) {
  const marks = [[true, "I knew it"], [false, "I missed it"]].map(([value, label]) => ({
    value,
    button: el("button", {
      type: "button",
      class: "button-secondary open-mark",
      "aria-pressed": String(state.answers[origIdx] === value),
      onclick: () => {
        for (const mark of marks) mark.button.setAttribute("aria-pressed", String(mark.value === value));
        choose(origIdx, value);
      },
    }, label),
  }));
  const marking = el("div", { class: "open-marks", hidden: true }, marks.map((m) => m.button));
  const showAnswer = () => {
    showBtn.hidden = true;
    marking.hidden = false;
    ui.questions[origIdx].explanation.hidden = false;
  };
  const showBtn = el("button", {
    type: "button",
    class: "button-secondary",
    onclick: () => { showAnswer(); ui.questions[origIdx].explanation.focus({ preventScroll: true }); },
  }, "Show answer");
  const paint = (given) => {
    showAnswer();
    marking.hidden = given === null;
    for (const mark of marks) mark.button.disabled = true;
  };
  return { body: el("div", { class: "open-answer" }, showBtn, marking), rows: [], paint, showAnswer };
}

function renderMap() {
  ui.mapLinks = {};
  const links = state.qOrder.map((origIdx, pos) => {
    const a = el("a", {
      href: `#q-${pos + 1}`,
      class: "map-square",
      "aria-label": `Question ${pos + 1}`,
      onclick: () => { state.activePos = pos; },
    }, String(pos + 1));
    ui.mapLinks[origIdx] = a;
    return a;
  });

  ui.countLabel = el("span", { class: "map-count" }, `0 / ${state.qOrder.length}`);
  ui.progressFill = el("span", { class: "bar-fill" });
  ui.timerEl = el("span", { class: "map-timer", hidden: true });
  ui.legend = el("p", { class: "map-legend", hidden: true });
  ui.mainButton = el("button", {
    type: "button",
    class: "button-primary",
    onclick: pressMain,
  }, mainLabels()[0]);

  const mkFilter = (key, label) => {
    const b = el("button", {
      type: "button",
      class: "map-filter-btn",
      "aria-pressed": String(state.filter === key),
      onclick: () => { state.filter = key; applyMapFilter(); },
    }, label);
    ui.filterBtns[key] = b;
    return b;
  };

  ui.keysPanel = el("div", { class: "keys-panel", hidden: true },
    el("div", { class: "key-row" }, el("kbd", { class: "kbd" }, "A–D / 1–4"), el("span", {}, "Select option")),
    el("div", { class: "key-row" }, el("kbd", { class: "kbd" }, "J / K"), el("span", {}, "Next / previous")),
    el("div", { class: "key-row" }, el("kbd", { class: "kbd" }, "F"), el("span", {}, "Flag for review")),
    el("div", { class: "key-row" }, el("kbd", { class: "kbd" }, "?"), el("span", {}, "Toggle shortcuts")));

  const keysBtn = el("button", {
    type: "button",
    class: "keys-toggle",
    onclick: () => { ui.keysPanel.hidden = !ui.keysPanel.hidden; },
  }, icon("keyboard", 13), "Shortcuts (?)");

  return el("aside", { class: "map", id: "exam-map", "aria-label": "Question map" },
    el("div", { class: "map-head" },
      el("div", { class: "map-head-row" },
        el("h2", { class: "map-title" }, "Questions"),
        el("div", { class: "map-head-right" }, ui.timerEl, ui.countLabel)),
      el("span", { class: "bar map-bar" }, ui.progressFill)),
    ui.mainButton,
    ui.legend,
    el("div", { class: "map-filters", role: "group", "aria-label": "Filter questions" },
      mkFilter("all", `All (${state.qOrder.length})`),
      mkFilter("flagged", "Flagged (0)"),
      mkFilter("left", `Left (${state.qOrder.length})`)),
    el("div", { class: "map-scroll" },
      el("div", { class: "map-grid" }, links)),
    keysBtn,
    ui.keysPanel);
}

function renderMobileBar() {
  ui.mobileCount = el("span", { class: "mobile-bar-count" }, `0 / ${state.qOrder.length}`);
  ui.mobileTimer = el("span", { class: "map-timer mobile-bar-timer", hidden: true });
  ui.mobileMapButton = el("button", {
    type: "button",
    class: "button-secondary mobile-bar-map",
    onclick: () => document.getElementById("exam-map")?.scrollIntoView({ behavior: "smooth", block: "start" }),
  }, "Questions");
  ui.mobileMainButton = el("button", {
    type: "button",
    class: "button-primary mobile-bar-submit",
    onclick: pressMain,
  }, mainLabels()[1]);
  return el("div", { class: "exam-mobile-bar", role: "region", "aria-label": "Exam status and actions" },
    el("div", { class: "mobile-bar-info" }, ui.mobileCount, ui.mobileTimer),
    el("div", { class: "mobile-bar-actions" }, ui.mobileMapButton, ui.mobileMainButton));
}

function renderNextCard(manifest) {
  const sameCourse = manifest.exams.filter((e) => e.course === state.exam.course && e.semester === state.exam.semester);
  const next = sameCourse[sameCourse.findIndex((e) => e.id === examId) + 1];
  if (!next) return null;
  return el("a", { class: "next-card", href: `exam?${new URLSearchParams({ id: next.id })}` },
    el("span", { class: "eyebrow" }, `Next in ${next.course}`),
    el("span", { class: "next-title" }, el("span", {}, next.title), icon("arrow-right", 16)),
    el("span", { class: "next-meta" }, `${next.questionCount} questions`));
}

// ---- Interaction ----

function blankCount() {
  return state.qOrder.filter((i) => !answered(i)).length;
}

// [question map button, phone bar button]
function mainLabels() {
  if (state.result) return ["Retake full exam", "Retake"];
  if (state.submitArmedAt) return [`${blankCount()} blank · press again to submit`, `${blankCount()} blank, submit?`];
  return state.mode === "rehearsal" ? ["Submit and grade", "Submit"] : ["Finish and see score", "Finish"];
}

function updateMainButtons() {
  const [main, mobile] = mainLabels();
  ui.mainButton?.replaceChildren(main);
  ui.mobileMainButton?.replaceChildren(mobile);
  // The longer "submit?" label needs the room on a narrow phone.
  if (ui.mobileMapButton) ui.mobileMapButton.hidden = Boolean(state.submitArmedAt);
}

function disarmSubmit() {
  clearTimeout(disarmHandle);
  if (!state.submitArmedAt) return;
  state.submitArmedAt = 0;
  updateMainButtons();
}

// Submitting grades the exam for good, so with blank questions it takes a second press.
function pressMain() {
  if (state.result) { retake(false); return; }
  const blank = blankCount();
  if (blank && !state.submitArmedAt) {
    state.submitArmedAt = Date.now();
    updateMainButtons();
    announce(`${blank} ${blank === 1 ? "question is" : "questions are"} blank. Press again to submit.`);
    disarmHandle = setTimeout(disarmSubmit, ARM_MS);
    return;
  }
  if (blank && Date.now() - state.submitArmedAt < DOUBLE_TAP_MS) return;
  finish();
}

function choose(origIdx, value) {
  if (state.revealed[origIdx] || state.result) return;
  disarmSubmit();
  state.answers[origIdx] = value;
  const link = ui.mapLinks[origIdx];
  if (link) link.classList.toggle("answered", answered(origIdx));
  const { checkBtn } = ui.questions[origIdx];
  if (checkBtn) checkBtn.disabled = !answered(origIdx);
  updateReport(origIdx);
  updateProgress();
  saveProgress();

  if (state.mode === "study" && !checkBtn) {
    if (arrowKeyMove) {
      arrowKeyMove = false;
      return;
    }
    reveal(origIdx);
  }
}

function toggleFlag(origIdx) {
  state.flags[origIdx] = !state.flags[origIdx];
  applyFlagUI(origIdx);
  updateProgress();
  saveProgress();
}

function applyFlagUI(origIdx) {
  const q = ui.questions[origIdx];
  const link = ui.mapLinks[origIdx];
  const flagged = Boolean(state.flags[origIdx]);
  if (q) {
    q.fieldset.classList.toggle("is-flagged", flagged);
    q.flagBtn.setAttribute("aria-pressed", String(flagged));
  }
  if (link) link.classList.toggle("is-flagged", flagged);
}

function optionKey(event, origIdx) {
  if (event.key.startsWith("Arrow")) {
    arrowKeyMove = true;
    setTimeout(() => (arrowKeyMove = false));
  } else if ((event.key === "Enter" || event.key === " ") && state.mode === "study" && answered(origIdx) && !state.revealed[origIdx]) {
    event.preventDefault();
    reveal(origIdx);
  }
}

function installShortcuts() {
  document.addEventListener("keydown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const tag = target?.tagName ?? "";
    if (tag === "INPUT" && target.getAttribute("type") !== "radio") return;
    if (tag === "TEXTAREA" || tag === "SELECT" || event.metaKey || event.ctrlKey || event.altKey) return;
    if (document.querySelector("dialog[open]")) return;

    const key = event.key.toLowerCase();
    if (key === "?") {
      if (ui.keysPanel) { event.preventDefault(); ui.keysPanel.hidden = !ui.keysPanel.hidden; }
      return;
    }
    if (key === "j" || key === "n") {
      event.preventDefault();
      state.activePos = Math.min(state.qOrder.length - 1, state.activePos + 1);
      const q = ui.questions[state.qOrder[state.activePos]];
      q?.fieldset.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (key === "k" || key === "p") {
      event.preventDefault();
      state.activePos = Math.max(0, state.activePos - 1);
      const q = ui.questions[state.qOrder[state.activePos]];
      q?.fieldset.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const curOrigIdx = state.qOrder[state.activePos];
    if (curOrigIdx === undefined) return;
    // On a true/false question F picks False, as its label shows; flag it with the button.
    if (key === "f" && state.exam.questions[curOrigIdx].type !== "tf") {
      event.preventDefault();
      toggleFlag(curOrigIdx);
      return;
    }
    if (state.result || state.revealed[curOrigIdx]) return;
    const q = ui.questions[curOrigIdx];
    const question = state.exam.questions[curOrigIdx];
    if (!q) return;
    if (question.type !== "mc" && question.type !== "tf") return;
    let pick = -1;
    if (question.type === "tf") {
      if (key === "t" || key === "1") pick = 0;
      else if (key === "f" || key === "2") pick = 1;
    } else {
      const idx = "abcd".indexOf(key);
      if (idx >= 0) pick = idx;
      else if ("1234".includes(key)) pick = Number(key) - 1;
    }
    if (pick >= 0 && pick < q.rows.length) {
      event.preventDefault();
      q.rows[pick].input.checked = true;
      choose(curOrigIdx, q.rows[pick].value);
    }
  });
}

function updateReport(origIdx) {
  const question = state.exam.questions[origIdx];
  const q = ui.questions[origIdx];
  if (!q) return;
  const answer = state.answers[origIdx] === undefined ? null : state.answers[origIdx];
  q.report.hidden = !state.revealed[origIdx] && !answered(origIdx);
  if (q.report.hidden) return;
  q.report.href = questionReportUrl({
    examId,
    hash: state.entry.hash,
    number: q.number,
    questionText: question.question,
    myAnswer: answerText(question, answer),
    markedCorrect: state.revealed[origIdx] ? answerText(question, gradeQuestion(question, answer).correctAnswer) : null,
    pageUrl: location.href,
  });
}

// ---- Checking & Summary ----

const STATUS_TEXT = { correct: "Correct", incorrect: "Incorrect", unanswered: "Not answered" };
const STATUS_ICON = { correct: "check", incorrect: "x", unanswered: "dash" };

function reveal(origIdx, { silent = false } = {}) {
  const question = state.exam.questions[origIdx];
  const given = state.answers[origIdx] === undefined ? null : state.answers[origIdx];
  const { status, correctAnswer } = gradeQuestion(question, given);
  const q = ui.questions[origIdx];
  if (!q) return;
  const hadFocus = !silent && q.fieldset.contains(document.activeElement);
  state.revealed[origIdx] = true;

  q.status.hidden = false;
  q.status.className = `status status-${status}`;
  q.status.replaceChildren(icon(STATUS_ICON[status], 14), STATUS_TEXT[status]);
  q.paint(given, correctAnswer, status);
  if (q.checkBtn) q.checkBtn.hidden = true;
  q.explanation.hidden = false;
  updateReport(origIdx);

  const link = ui.mapLinks[origIdx];
  if (link) {
    link.classList.remove("answered");
    link.classList.add(`map-${status}`);
    link.setAttribute("aria-label", `Question ${q.number}, ${STATUS_TEXT[status].toLowerCase()}`);
  }
  if (hadFocus) q.explanation.focus({ preventScroll: true });
}

function finish() {
  stopTimer();
  disarmSubmit();
  state.qOrder.forEach((origIdx) => {
    if (!state.revealed[origIdx]) reveal(origIdx, { silent: true });
  });
  state.result = computeResult();
  renderSummary(state.result);
  ui.legend.hidden = false;
  ui.legend.replaceChildren(
    el("span", {}, `Correct ${state.result.correct}`),
    el("span", {}, `Incorrect ${state.result.incorrect}`),
    el("span", {}, `Unanswered ${state.result.unanswered}`),
  );
  updateMainButtons();
  updateTimerUI();
  saveProgress();
  announce(`Exam graded. Score ${state.result.correct} out of ${state.result.total}, ${state.result.percent} percent.`);
  window.scrollTo({ top: 0, behavior: "smooth" });
  ui.summary.querySelector("h2")?.focus({ preventScroll: true });

  if (!state.isRetrySubset) {
    updateState((s) => ({
      ...s,
      scores: {
        ...s.scores,
        [examId]: {
          correct: state.result.correct,
          total: state.result.total,
          at: new Date().toISOString(),
          hash: state.entry.hash,
        },
      },
    }));
  }

  if (debug) {
    console.table(state.qOrder.map((origIdx, pos) => ({
      number: pos + 1,
      expected: answerText(state.exam.questions[origIdx], state.result.results[pos].correctAnswer),
      given: answerText(state.exam.questions[origIdx], state.answers[origIdx] ?? null),
      result: state.result.results[pos].status,
    })));
  }
}

function bar(percent, label) {
  const fill = el("span", { class: "bar-fill" });
  fill.style.width = `${percent}%`;
  return el("span", { class: "bar", ...(label ? { role: "img", "aria-label": label } : {}) }, fill);
}

function renderSummary(result) {
  ui.summary.hidden = false;
  const missedIdxs = state.qOrder.filter((_, pos) => result.results[pos]?.status !== "correct");
  const actions = el("div", { class: "summary-actions" },
    missedIdxs.length
      ? el("button", {
          type: "button",
          class: "button-primary",
          onclick: () => restartWithOrder(missedIdxs, { isRetry: true }),
        }, `Retry missed (${missedIdxs.length})`)
      : null,
    el("button", {
      type: "button",
      class: "button-secondary",
      onclick: () => retake(false),
    }, "Retake full exam"));

  ui.summary.replaceChildren(
    el("div", { class: "score-head" },
      el("h2", { id: "summary-heading", class: "eyebrow", tabindex: "-1" }, state.isRetrySubset ? "Retry score" : "Score"),
      el("p", { class: "score-line" },
        el("span", { class: "big-score" }, `${result.correct}/${result.total}`),
        el("span", { class: "score-percent" }, `${result.percent}%`),
        state.timerLimit !== 0 ? el("span", { class: "score-time" }, formatClock(state.elapsedSec)) : null)),
    bar(result.percent, `${result.percent} percent correct`),
    actions,
    el("ul", { class: "topics-list" }, result.byTopic.map((t) =>
      el("li", { class: "topic-row" },
        el("span", { class: "topic-name" }, t.topic),
        bar(t.percent),
        el("span", { class: "topic-count" }, `${t.correct}/${t.total} · ${t.percent}%`)))));
}

function restartWithOrder(subset, { isRetry = false } = {}) {
  stopTimer();
  state.result = null;
  state.answers = {};
  state.revealed = {};
  state.flags = {};
  state.elapsedSec = 0;
  state.filter = "all";
  state.activePos = 0;
  state.isRetrySubset = isRetry;
  restoredNotice = false;
  initOrderAndOptions(subset);
  saveProgress();
  render();
  if (state.timerLimit !== 0) startTimer();
  window.scrollTo(0, 0);
}

function retake(keepSubset) {
  clearProgress();
  restartWithOrder(keepSubset ? state.qOrder : null, { isRetry: keepSubset });
}
