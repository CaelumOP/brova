// npm run validate: checks the config, every exam and every study chapter, prints each problem, exits 1 if any.
import { formatProblem, validateAll } from "./lib/validate-exams.js";
import { validateStudy } from "./lib/validate-study.js";

const exams = await validateAll({ root: "." });
const study = exams.config ? await validateStudy({ root: ".", config: exams.config }) : { problems: [], chapters: [] };
const problems = [...exams.problems, ...study.problems];
const checked = exams.checked + study.chapters.length + new Set(study.problems.map((p) => p.file)).size;
for (const p of problems) console.log(formatProblem(p));
console.log(`${checked} files checked, ${problems.length} problems`);
if (problems.length > 0) process.exitCode = 1;
