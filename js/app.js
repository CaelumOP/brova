// Home page. Without ?course: a card for every course. With ?course=CODE: that course's
// study chapters, its practice builder and its exams (semester > exam cards, with each
// exam's last score).
import {
  LoadError, el, fetchJson, icon, installErrorHandlers, loadState, showBanner, emptyState, tidyUrl, updateState,
} from "./common.js?v=__BUILD__";

installErrorHandlers();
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
  // The study list is optional: without it the pages still show the exams.
  const study = await fetchJson("data/study/index.json").catch(() => null);
  const wanted = (new URLSearchParams(location.search).get("course") ?? "").toUpperCase();
  const course = manifest.courses.find((c) => c.code === wanted);
  if (wanted && !course) showBanner("That course is not on Brova. Here are all the courses.", { kind: "notice" });
  const draw = () => {
    if (course) renderCourse(manifest, study, course);
    else renderHome(manifest, study);
  };
  draw();
  // The Back button can restore this page from the browser's cache without
  // running any script, so redraw from saved state when that happens.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) draw();
  });
}

const courseLink = (code) => `./?${new URLSearchParams({ course: code })}`;
const examLink = (id) => `exam?${new URLSearchParams({ id })}`;
const chapterLink = (code, n) => `study/chapter?${new URLSearchParams({ course: code.toLowerCase(), ch: String(n) })}`;
const practiceLink = (code) => `study/practice?${new URLSearchParams({ course: code.toLowerCase() })}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const chaptersOf = (study, code) => study?.courses?.find((c) => c.code === code)?.chapters ?? [];

// ---- Home: one card per course ----

function renderHome(manifest, study) {
  document.title = "Brova · بروفة";
  const courses = manifest.courses.map((course) => ({
    course,
    chapters: chaptersOf(study, course.code),
    exams: manifest.exams.filter((e) => e.course === course.code),
  }));
  // Courses with something in them first; the rest keep their order.
  const ready = courses.filter((c) => c.chapters.length || c.exams.length);
  const empty = courses.filter((c) => !c.chapters.length && !c.exams.length);
  main.replaceChildren(
    el("h1", {}, "Your courses"),
    el("p", { class: "lede" }, "Pick a course for its chapter summaries, practice questions and exams."),
    el("ul", { class: "cards course-cards" }, [...ready, ...empty].map((c) => el("li", {}, courseCard(c)))),
  );
}

function courseCard({ course, chapters, exams }) {
  const parts = [];
  const numbered = chapters.filter((ch) => !ch.label).length;
  if (numbered) parts.push(plural(numbered, "study chapter"));
  if (exams.length) parts.push(plural(exams.length, "exam"));
  const isEmpty = parts.length === 0;
  return el("a", { class: `card course-card${isEmpty ? " is-empty" : ""}`, href: courseLink(course.code) },
    el("span", { class: "card-line" },
      el("span", { class: "card-title" }, course.name.en),
      el("span", { class: "course-code" }, course.code)),
    el("span", { class: "card-description", lang: "ar", dir: "rtl" }, course.name.ar),
    el("span", { class: "card-meta" }, isEmpty ? "Nothing here yet" : parts.join(" · ")));
}

// ---- Course page: chapters, practice, exams ----

function renderCourse(manifest, study, course) {
  document.title = `${course.name.en} — Brova · بروفة`;
  const chapters = chaptersOf(study, course.code);
  const exams = manifest.exams.filter((e) => e.course === course.code);

  const crumb = (child, last = false) => el("li", {}, child, last ? null : el("span", { class: "crumb-sep", "aria-hidden": "true" }, " / "));
  const breadcrumb = el("nav", { "aria-label": "Breadcrumb", class: "breadcrumb" },
    el("ol", {},
      crumb(el("a", { href: "./" }, "All courses")),
      crumb(el("span", { "aria-current": "page" }, course.code), true)));
  const header = [
    breadcrumb,
    el("h1", {}, course.name.en),
    el("p", { class: "course-sub" }, el("span", { class: "course-code" }, course.code), " ",
      el("span", { lang: "ar", dir: "rtl", class: "name-ar" }, course.name.ar)),
  ];

  const blocks = [];
  if (chapters.length) {
    const numbered = chapters.filter((ch) => !ch.label);
    const total = numbered.reduce((n, ch) => n + ch.questions, 0);
    blocks.push(el("section", { class: "course-block", id: "practice" },
      el("h2", {}, "Practice questions"),
      el("a", { class: "card practice-card", href: practiceLink(course.code) },
        el("span", { class: "card-line" },
          el("span", { class: "card-title" }, "Build a practice round"),
          icon("arrow-right", 18)),
        el("span", { class: "card-description" }, "Pick one chapter or several and answer a shuffled mix of their questions."),
        el("span", { class: "card-meta" }, `${total} questions across ${plural(numbered.length, "chapter")}`))));
    // A chapter with a label (for example "Quiz prep") gathers slides from several chapters
    // for one test, so it gets its own block above the numbered chapters.
    const prep = chapters.filter((ch) => ch.label);
    if (prep.length) {
      blocks.push(el("section", { class: "course-block", id: "prep" },
        el("h2", {}, "Quiz prep"),
        el("p", { class: "block-note" }, "Only the slides a coming quiz covers, gathered on one page, with practice questions on just those slides."),
        el("ul", { class: "cards" }, prep.map((ch) => el("li", {}, chapterCard(course.code, ch))))));
    }
    blocks.push(el("section", { class: "course-block", id: "study" },
      el("h2", {}, "Study chapters"),
      el("p", { class: "block-note" }, "A summary of each chapter with a quick check after every section, explanations for every term, a glossary and a quiz."),
      el("ul", { class: "cards" }, chapters.filter((ch) => !ch.label).map((ch) => el("li", {}, chapterCard(course.code, ch))))));
  }

  const sections = [];
  if (exams.length) {
    sections.push(...manifest.semesters
      .filter((semester) => exams.some((e) => e.semester === semester.id))
      .map((semester) => {
        const list = exams.filter((e) => e.semester === semester.id);
        const summary = el("summary", {}, el("span", {}, semester.name), icon("chevron-down", 18));
        const details = el("details", { class: "semester", id: `s-${semester.id}`, "data-semester": semester.id }, summary,
          el("ul", { class: "cards" }, list.map((exam) => el("li", {}, examCard(exam)))));
        // Save on the summary's click (also fired by Enter and Space), not on the
        // toggle event, which also fires later for sections opened from code.
        summary.addEventListener("click", () => {
          if (!details.open) updateState((s) => ({ ...s, lastSemester: semester.id }));
        });
        return details;
      }));
    const clear = el("button", { type: "button", class: "button-secondary", onclick: () => clearScores(manifest) }, "Clear my scores");
    blocks.push(el("section", { class: "course-block", id: "exams" },
      el("h2", {}, "Exams"), ...sections, el("p", { class: "clear-scores" }, clear)));
  }

  if (!blocks.length) {
    blocks.push(el("p", { class: "empty-course" }, "Nothing here yet. Chapter summaries and exams for this course will show up here once they're added."));
  }
  main.replaceChildren(...header, ...blocks);
  if (sections.length) openSemester(sections);
  renderBadges(manifest);
}

function studyProgress(code, n, total) {
  try {
    const st = JSON.parse(localStorage.getItem(`brova-study:${code.toLowerCase()}:ch${String(n).padStart(2, "0")}`) || "{}");
    const ids = st && st.a && typeof st.a === "object" ? Object.keys(st.a).filter((k) => !k.startsWith("r-")) : [];
    if (!ids.length) return null;
    return { ok: ids.filter((k) => st.a[k]?.ok).length, done: ids.length, total };
  } catch {
    return null;
  }
}

function chapterCard(code, ch) {
  const p = studyProgress(code, ch.chapter, ch.questions);
  const badge = p
    ? el("span", { class: "card-badge" }, el("span", { class: "visually-hidden" }, "Answered right "), `${p.ok}/${p.total}`)
    : el("span", { class: "card-badge not-taken" }, "Not started");
  return el("a", { class: "card chapter-card", href: chapterLink(code, ch.chapter), style: `--k:${ch.chapter % 4}` },
    el("span", { class: "card-line" },
      el("span", { class: "card-title" }, el("span", { class: "chapter-num" }, ch.label ?? `Ch ${ch.chapter}`), " ", ch.title),
      badge),
    p ? el("span", { class: "bar card-bar" }, el("span", { class: "bar-fill", style: `width:${Math.round((100 * p.done) / p.total)}%` })) : null,
    el("span", { class: "card-meta" }, `${ch.sections} sections · ${ch.questions} questions · about ${ch.minutes} min`));
}

function examCard(exam) {
  return el("a", { class: "card", href: examLink(exam.id), "data-exam": exam.id },
    el("span", { class: "card-line" },
      el("span", { class: "card-title" }, exam.title),
      el("span", { class: "card-badge" })),
    exam.description ? el("span", { class: "card-description" }, exam.description) : null,
    el("span", { class: "bar card-bar", hidden: true }, el("span", { class: "bar-fill" })),
    el("span", { class: "card-meta" }, [`${exam.questionCount} Q`, ...exam.topics].join(" · ")));
}

function openSemester(sections) {
  const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  const fromLink = target?.closest("details.semester");
  if (fromLink) {
    // A breadcrumb link: open only that semester, remember it, and scroll to the target.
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
    const card = main.querySelector(`[data-exam="${exam.id}"]`);
    if (!card) continue;
    const badge = card.querySelector(".card-badge");
    const bar = card.querySelector(".card-bar");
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
