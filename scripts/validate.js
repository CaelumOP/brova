// npm run validate: checks the config, every exam, study chapter and set of past exam questions, prints each problem, exits 1 if any.
import { formatProblem, validateAll } from "./lib/validate-exams.js";
import { validatePast } from "./lib/validate-past.js";
import { validateStudy } from "./lib/validate-study.js";

const exams = await validateAll({ root: "." });
const study = exams.config ? await validateStudy({ root: ".", config: exams.config }) : { problems: [], chapters: [] };
const past = await validatePast({ root: ".", chapters: study.chapters });
const problems = [...exams.problems, ...study.problems, ...past.problems];
const checked = exams.checked + study.chapters.length + past.sets.length + new Set([...study.problems, ...past.problems].map((p) => p.file)).size;
for (const p of problems) console.log(formatProblem(p));
console.log(`${checked} files checked, ${problems.length} problems`);
if (problems.length > 0) process.exitCode = 1;
