// npm run slides -- <deck.pptx> <course> <chapter> [first-last]
// Reads a lecture from your own computer and writes the fingerprints of its slides to
// data/slides/<course>/chNN.json, for the build to compare the lesson with. Run it when you make a lesson
// from slides, and again when the lecturer changes them. Never commit the deck itself: this repository is public.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readPptx } from "./lib/pptx.js";
import { fingerprintDeck } from "./lib/slides.js";

const [deck, course = "", chapter, range] = process.argv.slice(2);
if (!deck || !/^[a-z]{2,5}[0-9]{3,5}$/.test(course) || !/^[0-9]{1,2}$/.test(chapter ?? "") || (range && !/^\d+-\d+$/.test(range))) {
  console.error("Usage: npm run slides -- <deck.pptx> <course> <chapter> [first-last], for example: npm run slides -- lecture.pptx sec3205 12 21-25");
  process.exit(1);
}
const name = `${course}/ch${chapter.padStart(2, "0")}.json`;
const slides = readPptx(await readFile(deck));
const [first, last] = range ? range.split("-").map(Number) : [1, slides.length];
const part = slides.filter((s) => s.n >= first && s.n <= last);
const lesson = await readFile(`data/study/${name}`, "utf8").then(JSON.parse, () => null);
const prints = fingerprintDeck(part, lesson);
await mkdir(`data/slides/${course}`, { recursive: true });
const rows = Object.entries(prints).map(([n, print]) => `  ${JSON.stringify(n)}: ${JSON.stringify(print)}`);
await writeFile(`data/slides/${name}`, `{\n${rows.join(",\n")}\n}\n`);
console.log(`data/slides/${name}: ${part.length} slides, ${Object.values(prints).flatMap((p) => Object.values(p).flat()).length} fingerprints`);
