// Home page. Without ?course: Continue bar and Course Directory Ledger with mastery bars.
// With ?course=CODE: Study chapters, Practice round, Review missed (when any chapter has
// misses), Quiz prep, Doctor's questions, and Exams.
import {
  LoadError, el, fetchJson, icon, initSearch, initTheme, installErrorHandlers, loadLastVisit,
  loadState, registerSw, showBanner, emptyState, tidyUrl, updateState,
} from "./common.js?v=__BUILD__";

installErrorHandlers();
initTheme();
initSearch();
registerSw();
tidyUrl();
const main = document.getElementById("main");

start();

async function start() {
  let manifest;
  try {
    manifest = await fetchJson("data/manifest.json");
  } catch (error) {
    if (!(error instanceof LoadError)) throw error;
    main.replaceChildren();
    if (error.kind === "network") showBanner("Could not reach the site. Check your connection.");
    else showBanner(`Could not load the course list${error.status ? ` (${error.status})` : ""}`, { url: error.url });
    return;
  }
  const study = await fetchJson("data/study/index.json").catch(() => null);
  const wanted = (new URLSearchParams(location.search).get("course") ?? "").toUpperCase();
  const course = manifest.courses.find((c) => c.code === wanted);
  if (wanted && !course) showBanner("That course is not on Brova. Here are all the courses.", { kind: "notice" });
  const draw = () => {
    const state = semesterState(manifest, effectiveNow());
    if (course) renderCourse(manifest, study, course, state);
    else renderHome(manifest, study, state);
  };
  draw();
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) draw();
  });
}

const asOfParam = () => {
  const raw = new URLSearchParams(location.search).get("asOf");
  return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(`${raw}T00:00:00+03:00`)) ? raw : "";
};
const effectiveNow = () => {
  const raw = asOfParam();
  return raw ? Date.parse(`${raw}T00:00:00+03:00`) : Date.now();
};
const withAsOf = (url) => {
  const raw = asOfParam();
  if (!raw) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}${new URLSearchParams({ asOf: raw })}`;
};
function semesterState(manifest, nowMs) {
  const all = manifest.semesters || [];
  const byId = new Map(all.map((s) => [s.id, s]));
  const startOf = (s) => (s.startsAt ? Date.parse(s.startsAt) : 0);
  const started = all.filter((s) => startOf(s) <= nowMs);
  const active = started.at(-1) || all[0];
  const archived = started.slice(0, -1).reverse();
  const futureIds = new Set(all.filter((s) => s.startsAt && startOf(s) > nowMs).map((s) => s.id));
  return { active, archived, futureIds, byId };
}
const homeLink = () => withAsOf("./");
const archiveLink = () => withAsOf("./?view=archive");
const courseLink = (code) => withAsOf(`./?${new URLSearchParams({ course: code })}`);
const courseAllLink = (code) => withAsOf(`./?${new URLSearchParams({ course: code, view: "all" })}`);
// The doctor's own question sets are exam files with "group": "doctor". They get their own
// section on the course page, after the chapters, and are not counted as mock exams.
const examsOf = (manifest, code) => manifest.exams.filter((e) => e.course === code && !e.group);
const doctorSetsOf = (manifest, code) => manifest.exams.filter((e) => e.course === code && e.group === "doctor");
const examLink = (id) => `exam?${new URLSearchParams({ id })}`;
const chapterLink = (code, n) => `study/chapter?${new URLSearchParams({ course: code.toLowerCase(), ch: String(n) })}`;
const pastLink = (code, n) => `study/past?${new URLSearchParams({ course: code.toLowerCase(), ch: String(n) })}`;
const practiceLink = (code, mode) => {
  const qs = new URLSearchParams({ course: code.toLowerCase() });
  if (mode) qs.set("mode", mode);
  return withAsOf(`study/practice?${qs}`);
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const studyCourseOf = (study, code) => study?.courses?.find((c) => c.code === code) ?? null;
const chaptersOf = (study, code) => studyCourseOf(study, code)?.chapters ?? [];
const pastOf = (study, code) => studyCourseOf(study, code)?.past ?? [];

function progressBar(percent) {
  const fill = el("span", { class: "bar-fill" });
  fill.style.width = `${percent}%`;
  return el("span", { class: "bar card-bar" }, fill);
}

// ---- Local progress helpers ----

function readChapterState(code, n) {
  try {
    const raw = localStorage.getItem(`brova-study:${code.toLowerCase()}:ch${String(n).padStart(2, "0")}`);
    if (!raw) return null;
    const st = JSON.parse(raw);
    return st && typeof st === "object" ? st : null;
  } catch {
    return null;
  }
}

function studyProgress(code, n, total) {
  const st = readChapterState(code, n);
  if (!st || !st.a || typeof st.a !== "object") return null;
  const ids = Object.keys(st.a).filter((k) => !k.startsWith("r-"));
  if (!ids.length) return null;
  const fx = st.fx && typeof st.fx === "object" ? st.fx : {};
  const ok = ids.filter((k) => st.a[k]?.ok).length;
  const missed = ids.filter((k) => !st.a[k]?.ok && !fx[k]).length;
  return { ok, done: ids.length, missed, total };
}

function courseSrsStats(code, chapters) {
  const stats = { total: 0, due: 0, boxes: [0, 0, 0, 0, 0, 0], nextDueMs: Infinity };
  const validSet = Array.isArray(chapters) ? new Set(chapters.map((c) => Number(c.chapter))) : null;
  try {
    const raw = localStorage.getItem("brova-srs");
    if (!raw) return stats;
    const map = JSON.parse(raw);
    if (!map || typeof map !== "object") return stats;
    const prefix = `${code.toLowerCase()}:`;
    const now = Date.now();
    let pruned = false;
    for (const [k, v] of Object.entries(map)) {
      if (!k.startsWith(prefix)) continue;
      if (validSet) {
        const cm = /^ch(\d+)$/.exec(k.split(":")[1] || "");
        if (!cm || !validSet.has(Number(cm[1]))) {
          delete map[k];
          pruned = true;
          continue;
        }
      }
      if (!v || typeof v.due !== "number") continue;
      stats.total += 1;
      const b = Math.min(5, Math.max(1, Number(v.box) || 1));
      stats.boxes[b] += 1;
      if (v.due <= now) stats.due += 1;
      else if (v.due < stats.nextDueMs) stats.nextDueMs = v.due;
    }
    if (pruned) localStorage.setItem("brova-srs", JSON.stringify(map));
  } catch {
    // Ignore storage read errors.
  }
  return stats;
}

function clearCourseSrs(code) {
  try {
    const raw = localStorage.getItem("brova-srs");
    if (!raw) return;
    const map = JSON.parse(raw);
    if (!map || typeof map !== "object") return;
    const prefix = `${code.toLowerCase()}:`;
    for (const k of Object.keys(map)) {
      if (k.startsWith(prefix)) delete map[k];
    }
    localStorage.setItem("brova-srs", JSON.stringify(map));
  } catch {
    // Ignore storage write errors.
  }
}

function formatNextDue(ms) {
  if (!Number.isFinite(ms)) return "";
  const diffMin = Math.max(1, Math.round((ms - Date.now()) / 60000));
  if (diffMin < 60) return `next review in ${diffMin}m`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `next review in ${diffHr}h`;
  return `next review in ${Math.round(diffHr / 24)}d`;
}

function courseDueCount(code, chapters) {
  return courseSrsStats(code, chapters).due;
}

function hasAnySrs(courses) {
  if (Array.isArray(courses)) {
    return courses.some((c) => courseSrsStats(c.course.code, c.chapters).total > 0);
  }
  try {
    const raw = localStorage.getItem("brova-srs");
    if (!raw) return false;
    const map = JSON.parse(raw);
    return map && typeof map === "object" && Object.keys(map).length > 0;
  } catch {
    return false;
  }
}

function isValidLastVisit(last, manifest, study) {
  if (!last || typeof last.url !== "string") return false;
  try {
    const u = new URL(last.url, location.href);
    const p = u.pathname;
    if (/\/study\/chapter(\.html)?$/.test(p)) {
      const code = (u.searchParams.get("course") || "").toUpperCase();
      const ch = Number(u.searchParams.get("ch"));
      return chaptersOf(study, code).some((c) => c.chapter === ch);
    }
    if (/\/study\/past(\.html)?$/.test(p)) {
      const code = (u.searchParams.get("course") || "").toUpperCase();
      return pastOf(study, code).some((c) => c.chapter === Number(u.searchParams.get("ch")));
    }
    if (/\/study\/practice(\.html)?$/.test(p)) {
      const code = (u.searchParams.get("course") || "").toUpperCase();
      return chaptersOf(study, code).length > 0;
    }
    if (/\/exam(\.html)?$/.test(p)) {
      const id = u.searchParams.get("id") || "";
      return manifest.exams.some((e) => e.id === id);
    }
    return true;
  } catch {
    return false;
  }
}

function courseMissedCount(code, chapters) {
  let missed = 0;
  for (const ch of chapters) {
    const p = studyProgress(code, ch.chapter, ch.questions);
    if (p) missed += p.missed;
  }
  return missed;
}

function courseMastery(code, chapters, exams) {
  const numbered = chapters.filter((ch) => !ch.label);
  let totalQ = 0;
  let okQ = 0;
  let doneQ = 0;
  let startedCh = 0;
  for (const ch of numbered) {
    totalQ += ch.questions;
    const p = studyProgress(code, ch.chapter, ch.questions);
    if (p) {
      startedCh += 1;
      okQ += p.ok;
      doneQ += p.done;
    }
  }
  const { scores } = loadState();
  let examDone = 0;
  for (const ex of exams) {
    const s = scores[ex.id];
    if (s && s.total > 0) {
      examDone += 1;
      okQ += s.correct;
      doneQ += s.total;
      totalQ += s.total;
    }
  }
  if (!doneQ) return null;
  const percent = totalQ ? Math.round((100 * okQ) / totalQ) : 0;
  const label = startedCh ? `${startedCh}/${numbered.length} started` : `${examDone}/${exams.length} exam taken`;
  return { percent, label, okQ, doneQ, totalQ };
}

// ---- Home: Continue bar + Course Directory Ledger (+ Archive after term rollover) ----

function renderHome(manifest, study, state) {
  const view = (new URLSearchParams(location.search).get("view") ?? "").toLowerCase();
  if (view === "archive" && state.archived.length) {
    renderArchive(manifest, study, state);
    return;
  }
  document.title = "Brova · بروفة";
  const activeCourses = manifest.courses.filter((course) => !course.semester || course.semester === state.active?.id);
  const courses = activeCourses.map((course) => {
    const sc = studyCourseOf(study, course.code);
    return {
      course,
      chapters: sc?.chapters ?? [],
      finalChapters: Array.isArray(sc?.finalChapters) ? sc.finalChapters : null,
      exams: examsOf(manifest, course.code),
      doctorSets: doctorSetsOf(manifest, course.code),
    };
  });
  const ready = courses.filter((c) => c.chapters.length || c.exams.length || c.doctorSets.length);
  const empty = courses.filter((c) => !c.chapters.length && !c.exams.length && !c.doctorSets.length);

  const totalChapters = courses.reduce((sum, c) => sum + c.chapters.filter((ch) => !ch.label).length, 0);
  const totalExams = courses.reduce((sum, c) => sum + c.exams.length, 0);
  const stats = [state.active?.name, plural(courses.length, "course")].filter(Boolean);
  if (totalChapters) stats.push(plural(totalChapters, "study chapter"));
  if (totalExams) stats.push(plural(totalExams, "mock exam"));

  const header = el("header", { class: "page-head has-index" },
    el("h1", {}, "Courses"),
    el("p", { class: "lede" }, "Chapter summaries, practice rounds and mock exams for this semester"),
    el("p", { class: "stats-line" }, stats.join(" · ")),
  );

  const dueByCourse = courses
    .map((c) => ({ code: c.course.code, count: c.chapters.length ? courseDueCount(c.course.code, c.chapters) : 0 }))
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count);
  const totalDue = dueByCourse.reduce((sum, d) => sum + d.count, 0);
  const dueBar = totalDue > 0
    ? el("a", { class: "continue-bar has-index", href: practiceLink(dueByCourse[0].code, "due") },
        el("span", { class: "continue-label" }, "Due"),
        el("span", { class: "continue-title" }, `${plural(totalDue, "card")} ready for spaced review`),
        el("span", { class: "row-meta" }, dueByCourse.length === 1 ? dueByCourse[0].code : `${dueByCourse.length} courses`),
        icon("arrow-right", 16))
    : null;

  let last = loadLastVisit();
  if (last && !isValidLastVisit(last, manifest, study)) {
    try { localStorage.removeItem("brova-last-visited"); } catch {}
    last = null;
  }
  const continueBar = last
    ? el("a", { class: "continue-bar has-index", href: last.url },
        el("span", { class: "continue-label" }, "Continue"),
        el("span", { class: "continue-title" }, last.course ? `${last.course} · ${last.title}` : last.title),
        last.meta ? el("span", { class: "row-meta" }, last.meta) : null,
        icon("arrow-right", 16))
    : null;

  const archiveSection = state.archived.length
    ? (() => {
        const archIds = new Set(state.archived.map((s) => s.id));
        const archCourses = manifest.courses.filter((c) => c.semester && archIds.has(c.semester));
        const archChapters = archCourses.reduce((sum, c) => sum + chaptersOf(study, c.code).filter((ch) => !ch.label).length, 0);
        const archExams = archCourses.reduce((sum, c) => sum + examsOf(manifest, c.code).length, 0);
        const metaParts = [plural(archCourses.length, "course")];
        if (archChapters) metaParts.push(plural(archChapters, "chapter"));
        if (archExams) metaParts.push(plural(archExams, "exam"));
        return el("section", { class: "course-block archive-section", id: "archive" },
          el("a", { class: "action-card archive-card", href: archiveLink() },
            el("div", { class: "action-card-top" },
              el("span", { class: "action-title" }, "Archive"),
              icon("archive", 16)),
            el("p", { class: "action-desc" }, state.archived.map((s) => s.name).join(" · ")),
            el("p", { class: "action-meta" }, metaParts.join(" · "))));
      })()
    : null;

  const deskStatus = totalDue > 0
    ? `Spaced repetition · ${totalDue} due`
    : hasAnySrs(courses)
      ? "Spaced repetition · all caught up"
      : "Press / anywhere to jump to a topic";
  const deskFoot = el("footer", { class: "home-foot" },
    el("span", {}, "All progress stays locally in this browser"),
    el("span", { class: "home-foot-meta" }, deskStatus));

  main.replaceChildren(
    ...[header, dueBar, continueBar, el("ul", { class: "ledger course-ledger" }, [...ready, ...empty].map((c) => el("li", {}, courseRow(c)))), archiveSection, deskFoot].filter(Boolean),
  );
}

function renderArchive(manifest, study, state) {
  document.title = "Archive — Brova · بروفة";
  const crumb = (child, last = false) => el("li", {}, child, last ? null : el("span", { class: "crumb-sep", "aria-hidden": "true" }, "/"));
  const breadcrumb = el("nav", { "aria-label": "Breadcrumb", class: "breadcrumb" },
    el("ol", {},
      crumb(el("a", { href: homeLink() }, "All courses")),
      crumb(el("span", { "aria-current": "page" }, "Archive"), true)));
  const header = el("header", { class: "page-head" },
    breadcrumb,
    el("h1", {}, "Archive"),
    el("p", { class: "lede" }, "Completed terms and their study chapters"));
  const back = el("p", { class: "folder-back" },
    el("a", { class: "button-secondary", href: homeLink() }, `← Back to ${state.active?.name || "current term"}`));
  const sections = state.archived.map((sem) => {
    const semCourses = manifest.courses
      .filter((course) => course.semester === sem.id)
      .map((course) => {
        const sc = studyCourseOf(study, course.code);
        return {
          course,
          chapters: sc?.chapters ?? [],
          finalChapters: null,
          exams: examsOf(manifest, course.code),
          doctorSets: doctorSetsOf(manifest, course.code),
        };
      });
    return el("section", { class: "course-block" },
      el("div", { class: "section-head" },
        el("h2", {}, sem.name),
        el("span", { class: "section-count" }, plural(semCourses.length, "course"))),
      el("ul", { class: "ledger course-ledger" }, semCourses.map((c) => el("li", {}, courseRow(c)))));
  });
  main.replaceChildren(header, back, ...sections);
}

function courseRow({ course, chapters, finalChapters, exams, doctorSets }) {
  const parts = [];
  const numbered = chapters.filter((ch) => !ch.label).length;
  if (finalChapters?.length) {
    const fc = chapters.filter((ch) => !ch.label && finalChapters.includes(ch.chapter)).length;
    if (fc) parts.push(`${fc} final`);
  }
  if (numbered) parts.push(plural(numbered, "chapter"));
  if (exams.length) parts.push(plural(exams.length, "exam"));
  if (doctorSets.length) parts.push("doctor’s questions");
  const isEmpty = parts.length === 0;
  const mastery = courseMastery(course.code, chapters, exams);

  return el("a", { class: `ledger-row course-row${isEmpty ? " is-empty" : ""}`, href: courseLink(course.code) },
    el("span", { class: "course-code" }, course.code),
    el("span", { class: "course-info" },
      el("span", { class: "course-title" }, course.name.en),
      el("span", { class: "course-ar", lang: "ar", dir: "rtl" }, course.name.ar)),
    el("span", { class: "course-side" },
      mastery
        ? el("span", { class: "row-progress-wrap" },
            el("span", { class: "row-progress" }, `${mastery.percent}%`),
            progressBar(mastery.percent))
        : null,
      el("span", { class: "row-meta" }, isEmpty ? "No chapters yet" : parts.join(" · ")),
      icon("arrow-right", 16)));
}

// ---- Course page: chapters, workbench (practice, review missed, prep), doctor's questions, exams ----

function renderCourse(manifest, study, course, state) {
  const view = (new URLSearchParams(location.search).get("view") ?? "").toLowerCase();
  const sc = studyCourseOf(study, course.code);
  const chapters = sc?.chapters ?? [];
  const archivedSem = course.semester ? state.archived.find((s) => s.id === course.semester) : null;
  const isArchived = Boolean(archivedSem);
  const finalSet = !isArchived && Array.isArray(sc?.finalChapters) && sc.finalChapters.length ? new Set(sc.finalChapters) : null;
  const showAll = Boolean(finalSet && view === "all");
  const exams = examsOf(manifest, course.code);
  const doctorSets = doctorSetsOf(manifest, course.code);
  document.title = showAll ? `All chapters · ${course.name.en} — Brova · بروفة` : `${course.name.en} — Brova · بروفة`;

  const crumb = (child, last = false) => el("li", {}, child, last ? null : el("span", { class: "crumb-sep", "aria-hidden": "true" }, "/"));
  const breadcrumb = el("nav", { "aria-label": "Breadcrumb", class: "breadcrumb" },
    el("ol", {},
      crumb(el("a", { href: homeLink() }, "All courses")),
      isArchived ? crumb(el("a", { href: archiveLink() }, "Archive")) : null,
      showAll
        ? crumb(el("a", { href: courseLink(course.code) }, course.code))
        : crumb(el("span", { "aria-current": "page" }, course.code), true),
      showAll ? crumb(el("span", { "aria-current": "page" }, "All chapters"), true) : null));

  const archiveBadge = isArchived ? el("span", { class: "archive-pill" }, `Archived · ${archivedSem.name}`) : null;
  const header = showAll
    ? el("header", { class: "page-head" },
        breadcrumb,
        el("h1", {}, "All chapters"),
        el("p", { class: "course-sub" },
          el("span", { class: "course-code" }, course.code),
          el("span", { class: "meta-dot", "aria-hidden": "true" }, "·"),
          el("span", {}, course.name.en),
          el("span", { class: "meta-dot", "aria-hidden": "true" }, "·"),
          el("span", { lang: "ar", dir: "rtl", class: "name-ar" }, course.name.ar),
          archiveBadge),
      )
    : el("header", { class: "page-head" },
        breadcrumb,
        el("h1", {}, course.name.en),
        el("p", { class: "course-sub" },
          el("span", { class: "course-code" }, course.code),
          el("span", { class: "meta-dot", "aria-hidden": "true" }, "·"),
          el("span", { lang: "ar", dir: "rtl", class: "name-ar" }, course.name.ar),
          archiveBadge),
      );

  const blocks = [];
  if (chapters.length && showAll) {
    const numbered = chapters.filter((ch) => !ch.label);
    const finalCount = numbered.filter((ch) => finalSet.has(ch.chapter)).length;
    blocks.push(el("p", { class: "folder-back" },
      el("a", { class: "button-secondary", href: courseLink(course.code) }, `← Back to final exam chapters (${finalCount})`)));
    blocks.push(el("section", { class: "course-block", id: "study" },
      el("div", { class: "section-head" },
        el("h2", {}, "Full course folder"),
        el("span", { class: "section-count" }, plural(numbered.length, "chapter"))),
      el("p", { class: "block-note" }, "All chapters from the semester. Final exam chapters are marked below."),
      el("ul", { class: "ledger chapter-ledger" }, numbered.map((ch) => el("li", {}, chapterRow(course.code, ch, finalSet.has(ch.chapter)))))));
  } else if (chapters.length) {
    const numbered = chapters.filter((ch) => !ch.label);
    const shown = finalSet ? numbered.filter((ch) => finalSet.has(ch.chapter)) : numbered;
    const prep = chapters.filter((ch) => ch.label);
    const total = numbered.reduce((n, ch) => n + ch.questions, 0);
    const finalTotal = shown.reduce((n, ch) => n + ch.questions, 0);
    const missedTotal = courseMissedCount(course.code, chapters);
    const dueTotal = courseDueCount(course.code, chapters);

    const practiceCard = el("a", { class: "action-card has-index", href: practiceLink(course.code) },
      el("div", { class: "action-card-top" },
        el("span", { class: "action-title" }, "Practice round"),
        icon("arrow-right", 16)),
      el("p", { class: "action-desc" }, "Mix questions across any chapters into one shuffled round"),
      el("p", { class: "action-meta" }, finalSet
        ? `${finalTotal} final questions · ${total} total across ${plural(numbered.length, "chapter")}`
        : `${total} questions across ${plural(numbered.length, "chapter")}`));

    const workbenchCards = [practiceCard];
    if (finalSet) {
      workbenchCards.push(el("a", { class: "action-card folder-card", href: courseAllLink(course.code) },
        el("div", { class: "action-card-top" },
          el("span", { class: "action-title" }, "All chapters"),
          icon("folder", 16)),
        el("p", { class: "action-desc" }, `Open the full course folder to browse all ${numbered.length} chapters`),
        el("p", { class: "action-meta" }, `${plural(numbered.length, "chapter")} · ${total} questions`)));
    }
    if (dueTotal > 0) {
      workbenchCards.push(el("a", { class: "action-card", href: practiceLink(course.code, "due") },
        el("div", { class: "action-card-top" },
          el("span", { class: "action-title" }, "Due for review"),
          icon("clock", 16)),
        el("p", { class: "action-desc" }, "Spaced repetition queue — steps right answers up 1d → 3d → 7d → 14d"),
        el("p", { class: "action-meta accent-text" }, `${plural(dueTotal, "card")} ready to review`)));
    }
    if (missedTotal > 0) {
      workbenchCards.push(el("a", { class: "action-card", href: practiceLink(course.code, "missed") },
        el("div", { class: "action-card-top" },
          el("span", { class: "action-title" }, "Review missed"),
          icon("rotate-ccw", 16)),
        el("p", { class: "action-desc" }, "Retry every missed question across all chapters of this course"),
        el("p", { class: "action-meta accent-text" }, `${plural(missedTotal, "missed question")} to redo`)));
    }
    for (const ch of prep) workbenchCards.push(prepCard(course.code, ch));

    const srsStats = courseSrsStats(course.code, chapters);
    const srsStrip = srsStats.total > 0
      ? (() => {
          let timer = null;
          const b3plus = srsStats.boxes[3] + srsStats.boxes[4] + srsStats.boxes[5];
          const when = srsStats.due > 0 ? `${srsStats.due} due now` : formatNextDue(srsStats.nextDueMs);
          const resetBtn = el("button", { type: "button", class: "button-secondary srs-reset-btn" }, "Reset SRS");
          resetBtn.addEventListener("click", () => {
            if (!resetBtn.dataset.armed) {
              resetBtn.dataset.armed = "1";
              resetBtn.textContent = "Tap again to reset SRS";
              resetBtn.classList.add("is-armed");
              timer = setTimeout(() => {
                if (!resetBtn.isConnected) return;
                delete resetBtn.dataset.armed;
                resetBtn.textContent = "Reset SRS";
                resetBtn.classList.remove("is-armed");
              }, 5000);
              return;
            }
            if (timer) clearTimeout(timer);
            clearCourseSrs(course.code);
            renderCourse(manifest, study, course, state);
          });
          return el("div", { class: "srs-strip" },
            el("span", { class: "srs-strip-text" },
              `Spaced repetition: ${srsStats.total} tracked (Box 1: ${srsStats.boxes[1]} · Box 2: ${srsStats.boxes[2]} · Box 3+: ${b3plus})${when ? ` · ${when}` : ""}`),
            resetBtn);
        })()
      : null;

    blocks.push(el("section", { class: "course-block", id: "study" },
      el("div", { class: "section-head" },
        el("h2", {}, finalSet ? "Final exam chapters" : "Study chapters"),
        el("span", { class: "section-count" }, plural(shown.length, "chapter"))),
      el("p", { class: "block-note" }, "Chapter summary, quick checks, margin term explanations, glossary and quiz"),
      el("ul", { class: "ledger chapter-ledger" }, shown.map((ch) => el("li", {}, chapterRow(course.code, ch))))));

    const past = pastOf(study, course.code);
    if (past.length) blocks.push(pastSection(course.code, past, chapters, finalSet));

    blocks.push(el("section", {
      class: `course-block${workbenchCards.length > 1 ? " workbench-grid" : ""}`,
      id: "practice",
    }, ...workbenchCards));
    if (srsStrip) blocks.push(srsStrip);
  }

  if (doctorSets.length && !showAll) blocks.push(doctorSection(doctorSets));

  const sections = [];
  if (exams.length && !showAll) {
    sections.push(...manifest.semesters
      .filter((semester) => exams.some((e) => e.semester === semester.id))
      .map((semester) => {
        const list = exams.filter((e) => e.semester === semester.id);
        const summary = el("summary", {}, el("span", {}, semester.name), icon("chevron-down", 16));
        const details = el("details", { class: "semester", id: `s-${semester.id}`, "data-semester": semester.id }, summary,
          el("ul", { class: "ledger exam-ledger" }, list.map((exam) => el("li", {}, examRow(exam)))));
        summary.addEventListener("click", () => {
          if (!details.open) updateState((s) => ({ ...s, lastSemester: semester.id }));
        });
        return details;
      }));
    const clear = el("button", { type: "button", class: "button-secondary", onclick: () => clearScores(manifest) }, "Clear saved scores");
    blocks.push(el("section", { class: "course-block", id: "exams" },
      el("div", { class: "section-head" },
        el("h2", {}, "Exams"),
        el("span", { class: "section-count" }, plural(exams.length, "exam"))),
      ...sections,
      el("p", { class: "clear-scores" }, clear)));
  }

  if (!blocks.length) {
    blocks.push(el("p", { class: "empty-course" }, "No chapters or exams have been added for this course yet."));
  }
  main.replaceChildren(header, ...blocks);
  if (sections.length) openSemester(sections);
  renderBadges(manifest);
}

// Questions from past exams, one row per chapter, right under the chapters.
function pastSection(code, past, chapters, finalSet) {
  const none = [...(finalSet ?? [])].filter((n) => !past.some((p) => p.chapter === n));
  const rows = past.map((p) => {
    let done = [];
    try { done = Object.values(JSON.parse(localStorage.getItem(`brova-past:${code.toLowerCase()}:ch${String(p.chapter).padStart(2, "0")}`))?.a ?? {}); } catch { /* nothing saved */ }
    return el("li", {}, el("a", { class: "ledger-row chapter-row", href: pastLink(code, p.chapter) },
      el("span", { class: "chapter-idx" }, String(p.chapter).padStart(2, "0")),
      el("span", { class: "chapter-info" },
        el("span", { class: "chapter-title" }, chapters.find((c) => c.chapter === p.chapter)?.title ?? `Chapter ${p.chapter}`),
        el("span", { class: "row-meta" }, plural(p.questions, "question"))),
      el("span", { class: "chapter-side" }, done.length
        ? rowProgress(done.filter((a) => a?.ok).length, done.length, p.questions)
        : icon("arrow-right", 16))));
  });
  return el("section", { class: "course-block", id: "past" },
    el("div", { class: "section-head" },
      el("h2", {}, "Past exam questions"),
      el("span", { class: "section-count" }, plural(past.reduce((n, p) => n + p.questions, 0), "question"))),
    el("p", { class: "block-note" }, `From old papers, quizzes and tutorials of this course${none.length ? `. None of them asks about chapter ${none.join(" or ")}` : ""}`),
    el("ul", { class: "ledger chapter-ledger" }, rows));
}

function doctorSection(sets) {
  return el("section", { class: "course-block", id: "doctor" },
    el("div", { class: "section-head" },
      el("h2", {}, "Doctor’s questions"),
      el("span", { class: "section-count" }, sets.length === 1 ? "1 quiz" : `${sets.length} quizzes`)),
    el("p", { class: "block-note" }, "The questions from the doctor’s own files, word for word"),
    el("ul", { class: "ledger exam-ledger" }, sets.map((set) => el("li", {}, examRow(set)))));
}

// A chapter without "minutes" shows no reading time.
function minutesText(ch) {
  return ch.minutes ? ` · ${ch.minutes} min` : "";
}

function prepCard(code, ch) {
  const p = studyProgress(code, ch.chapter, ch.questions);
  return el("a", { class: "action-card", href: chapterLink(code, ch.chapter) },
    el("div", { class: "action-card-top" },
      el("span", { class: "action-title" }, ch.title),
      icon("arrow-right", 16)),
    el("p", { class: "action-desc" }, `${ch.label ?? "Quiz prep"} · focused slides and practice questions`),
    el("p", { class: "action-meta" },
      p ? `${p.ok}/${p.total} correct · ${ch.questions} questions${minutesText(ch)}` : `${ch.sections} sections · ${ch.questions} questions${minutesText(ch)}`));
}

function rowProgress(ok, done, total) {
  return el("span", { class: "row-progress-wrap" },
    el("span", { class: "row-progress" }, el("span", { class: "visually-hidden" }, "Answered right "), `${ok}/${total}`),
    progressBar(Math.round((100 * done) / total)));
}

function chapterRow(code, ch, isFinal = false) {
  const p = studyProgress(code, ch.chapter, ch.questions);
  const num = String(ch.chapter).padStart(2, "0");
  return el("a", { class: "ledger-row chapter-row", href: chapterLink(code, ch.chapter) },
    el("span", { class: "chapter-idx" }, ch.label ? "Prep" : num),
    el("span", { class: "chapter-info" },
      el("span", { class: "chapter-title" }, ch.title, isFinal ? el("span", { class: "final-pill" }, "Final") : null),
      el("span", { class: "row-meta" }, `${ch.sections} sections · ${ch.questions} questions${minutesText(ch)}`)),
    el("span", { class: "chapter-side" },
      p
        ? rowProgress(p.ok, p.done, p.total)
        : icon("arrow-right", 16)));
}

function examRow(exam) {
  return el("a", { class: "ledger-row exam-row", href: examLink(exam.id), "data-exam": exam.id },
    el("span", { class: "exam-info" },
      el("span", { class: "chapter-title" }, exam.title),
      exam.description ? el("span", { class: "row-desc" }, exam.description) : null,
      el("span", { class: "row-meta" }, [`${exam.questionCount} questions`, ...(exam.group ? [] : exam.topics)].join(" · "))),
    el("span", { class: "exam-side" },
      el("span", { class: "card-badge" }),
      el("span", { class: "bar card-bar", hidden: true }, el("span", { class: "bar-fill" }))));
}

function openSemester(sections) {
  const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  const fromLink = target?.closest("details.semester");
  if (fromLink) {
    fromLink.open = true;
    updateState((s) => ({ ...s, lastSemester: fromLink.dataset.semester }));
    target.scrollIntoView();
    return;
  }
  const { lastSemester } = loadState();
  const remembered = sections.find((d) => d.dataset.semester === lastSemester);
  (remembered ?? sections[0]).open = true;
}

function renderBadges(manifest) {
  const { scores } = loadState();
  for (const exam of manifest.exams) {
    const row = main.querySelector(`[data-exam="${exam.id}"]`);
    if (!row) continue;
    const badge = row.querySelector(".card-badge");
    const bar = row.querySelector(".card-bar");
    const score = scores[exam.id];
    if (!score) {
      badge.className = "card-badge not-taken";
      badge.replaceChildren("Not taken");
      bar.hidden = true;
      continue;
    }
    const percent = score.total === 0 ? 0 : Math.round((100 * score.correct) / score.total);
    const older = score.hash !== exam.hash;
    badge.className = older ? "card-badge older" : "card-badge";
    badge.replaceChildren(
      el("span", { class: "visually-hidden" }, "Last score "),
      `${percent}%`,
      ...(older ? [el("span", { class: "older-label" }, " (older version)")] : []),
    );
    bar.hidden = false;
    bar.classList.toggle("older", older);
    bar.firstElementChild.style.width = `${percent}%`;
  }
}

function clearScores(manifest) {
  if (!window.confirm("Clear all saved exam scores and the remembered semester?")) return;
  updateState(() => emptyState());
  renderBadges(manifest);
}
