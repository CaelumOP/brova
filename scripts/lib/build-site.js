// Validates `root`, then writes the site to `outDir`: the manifest, search index,
// copied files, and build stamp. Returns problems instead of printing or exiting.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { validateAll } from "./validate-exams.js";
import { addPastToIndex, validatePast } from "./validate-past.js";
import { validateStudy } from "./validate-study.js";

const COPY = ["index.html", "exam.html", "favicon.svg", "favicon.png", "css", "js", "fonts", "data/exams"];
const OPTIONAL_COPY = ["sw.js", "manifest.webmanifest", "data/exam-images", "data/past"];
// The study pages are optional: copied only when the root has a study/ folder.
const STUDY_COPY = ["study", "data/study"];

export function contentHash(questions) {
  return createHash("sha256").update(JSON.stringify(questions)).digest("hex").slice(0, 8);
}

function buildManifest(config, exams) {
  const position = (list, key) => new Map(list.map((item, i) => [item[key], i]));
  const semesterOrder = position(config.semesters, "id");
  const courseOrder = position(config.courses, "code");
  const entries = exams.map(({ id, data }) => ({
    id,
    title: data.title,
    course: data.course,
    semester: data.semester,
    ...(data.group ? { group: data.group } : {}),
    description: data.description,
    date: data.date,
    questionCount: data.questions.length,
    topics: [...new Set(data.questions.map((q) => q.topic))],
    hash: contentHash(data.questions),
  }));
  entries.sort(
    (a, b) =>
      semesterOrder.get(a.semester) - semesterOrder.get(b.semester) ||
      courseOrder.get(a.course) - courseOrder.get(b.course) ||
      // A lecturer's sets follow their file names, so chapters stay in order.
      (a.group && b.group ? a.id.localeCompare(b.id, "en") : 0) ||
      (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) ||
      a.title.localeCompare(b.title, "en"),
  );
  return { semesters: config.semesters, courses: config.courses, exams: entries };
}

const trunc = (s, n) => {
  const clean = String(s || "").replace(/\s+/g, " ").trim();
  return clean.length > n ? `${clean.slice(0, n - 1).trimEnd()}…` : clean;
};

function buildSearchIndex(config, exams, study, past) {
  const items = [];
  const semesterStart = new Map();
  for (const s of config.semesters || []) {
    if (s.startsAt) {
      const ms = Date.parse(s.startsAt);
      if (Number.isFinite(ms)) semesterStart.set(s.id, ms);
    }
  }
  for (const c of config.courses) {
    const after = c.semester ? semesterStart.get(c.semester) : undefined;
    items.push({
      t: "course",
      c: c.code,
      title: `${c.code} · ${c.name.en}`,
      sub: c.name.ar,
      url: `./?course=${encodeURIComponent(c.code)}`,
      ...(after ? { after } : {}),
    });
  }
  for (const e of exams) {
    items.push({
      t: "exam",
      c: e.data.course,
      title: e.data.title,
      sub: `${e.data.questions.length} questions`,
      url: `exam?id=${encodeURIComponent(e.id)}`,
    });
    e.data.questions.forEach((q, i) => {
      items.push({
        t: "question",
        c: e.data.course,
        title: trunc(q.question, 96),
        sub: `${e.data.title} · Q${i + 1} · ${q.topic}`,
        url: `exam?id=${encodeURIComponent(e.id)}#q-${i + 1}`,
      });
    });
  }
  if (study) {
    // One section at a time: a rule and a term have their own address on the chapter's Summary page.
    const oneByOne = new Set(config.courses.filter((c) => c.studyLayout === "steps").map((c) => c.code));
    for (const ch of study.chapters) {
      const d = ch.data;
      const direct = oneByOne.has(d.course);
      const base = `study/chapter?course=${encodeURIComponent(d.course.toLowerCase())}&ch=${encodeURIComponent(String(d.chapter))}`;
      const chTag = d.label ? d.label : `Ch ${d.chapter}`;
      items.push({
        t: "chapter",
        c: d.course,
        title: `${chTag}: ${d.title}`,
        sub: `${d.sections.length} sections · ${d.sections.length + d.quiz.length} questions`,
        url: base,
      });
      for (const s of d.sections) {
        items.push({
          t: "section",
          c: d.course,
          title: s.title,
          sub: `${chTag}: ${d.short || d.title}`,
          url: `${base}#ch${d.chapter}-${s.id}`,
        });
        for (const b of s.blocks ?? []) {
          if (b.title) items.push({ t: "section", c: d.course, title: b.title, sub: `${chTag} · slide ${b.slide}`, url: `${base}#ch${d.chapter}-sl${b.slide}` });
        }
        if (s.check?.question) {
          items.push({
            t: "question",
            c: d.course,
            title: trunc(s.check.question, 96),
            sub: `${chTag} · quick check`,
            url: `${base}#ch${d.chapter}-${s.id}`,
          });
        }
      }
      for (const [i, r] of (d.rules || []).entries()) {
        const rt = r.t || r.title || "";
        if (!rt) continue;
        items.push({
          t: "rule",
          c: d.course,
          title: rt,
          sub: `${chTag} · ${d.sheet || direct ? "Summary" : "Rules & formulas"}`,
          url: direct ? `${base}#rules-${i}` : `${base}#rules`,
        });
      }
      for (const q of d.quiz || []) {
        items.push({
          t: "question",
          c: d.course,
          title: trunc(q.question, 96),
          sub: `${chTag} · quiz`,
          url: `${base}#ch${d.chapter}-quiz`,
        });
      }
      for (const [key, entry] of Object.entries(d.glossary)) {
        items.push({
          t: "term",
          c: d.course,
          title: entry.name,
          sub: trunc(`${entry.full ? `${entry.full} · ` : ""}${chTag} · ${entry.plain}`, 80),
          url: direct ? `${base}#glossary-${key}` : `${base}#glossary`,
        });
      }
    }
  }
  for (const { data: d } of past) {
    for (const q of d.topics.flatMap((t) => t.questions)) {
      items.push({
        t: "question",
        c: d.course,
        title: trunc([q.question].flat().join(" "), 96),
        sub: `Ch ${d.chapter} · past exams · ${Object.entries(q.from).map(([paper, at]) => `${paper}, ${at}`)[0]}`,
        url: `study/past?course=${encodeURIComponent(d.course.toLowerCase())}&ch=${encodeURIComponent(String(d.chapter))}#${q.id}`,
      });
    }
  }
  return items;
}

async function stampFiles(dir, stamp) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await stampFiles(full, stamp);
    else if (/\.(html|js|webmanifest)$/.test(entry.name)) {
      const text = await readFile(full, "utf8");
      if (text.includes("__BUILD__")) await writeFile(full, text.replaceAll("__BUILD__", stamp));
    }
  }
}

export async function buildSite({ root, outDir, stamp }) {
  const { problems, config, exams } = await validateAll({ root });
  if (problems.length > 0) return { exams: 0, problems };
  const hasStudy = existsSync(path.join(root, "study"));
  const study = hasStudy ? await validateStudy({ root, config }) : null;
  if (study && study.problems.length > 0) return { exams: 0, problems: study.problems };
  const past = study ? await validatePast({ root, chapters: study.chapters }) : { problems: [], sets: [] };
  if (past.problems.length > 0) return { exams: 0, problems: past.problems };
  if (study) addPastToIndex(study.index, past.sets);

  await rm(outDir, { recursive: true, force: true });
  await mkdir(path.join(outDir, "data"), { recursive: true });
  const toCopy = hasStudy ? [...COPY, ...STUDY_COPY] : [...COPY];
  for (const opt of OPTIONAL_COPY) {
    if (existsSync(path.join(root, opt))) toCopy.push(opt);
  }
  for (const item of toCopy) {
    try {
      await cp(path.join(root, item), path.join(outDir, item), {
        recursive: true,
        filter: (src) => !path.basename(src).startsWith("."),
      });
    } catch (error) {
      if (error.code === "ENOENT") throw new Error(`build: ${item} is missing from ${root}`);
      throw error;
    }
  }
  const manifest = buildManifest(config, exams);
  await writeFile(path.join(outDir, "data", "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  if (study) {
    await mkdir(path.join(outDir, "data", "study"), { recursive: true });
    await writeFile(path.join(outDir, "data", "study", "index.json"), `${JSON.stringify(study.index, null, 2)}\n`);
  }
  const searchIndex = buildSearchIndex(config, exams, study, past.sets);
  await writeFile(path.join(outDir, "data", "search-index.json"), `${JSON.stringify(searchIndex)}\n`);
  await stampFiles(outDir, stamp);
  return { exams: exams.length, chapters: study ? study.chapters.length : 0, problems: [] };
}
