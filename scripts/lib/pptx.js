// Reads the text of a PowerPoint file, slide by slide. A .pptx file is a zip of XML files, and Node
// has the pieces to open one, so this needs no package.
import { inflateRawSync } from "node:zlib";
import path from "node:path";
import { onMost, textLines } from "./slides.js";

function unzip(buffer) {
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error("this is not a .pptx file");
  const files = new Map();
  let at = buffer.readUInt32LE(end + 16);
  for (let left = buffer.readUInt16LE(end + 10); left > 0; left--) {
    const method = buffer.readUInt16LE(at + 10), size = buffer.readUInt32LE(at + 20);
    const [name, extra, comment] = [28, 30, 32].map((o) => buffer.readUInt16LE(at + o));
    const local = buffer.readUInt32LE(at + 42);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const packed = buffer.subarray(start, start + size);
    files.set(buffer.toString("utf8", at + 46, at + 46 + name), () => (method ? inflateRawSync(packed) : packed).toString("utf8"));
    at += 46 + name + extra + comment;
  }
  return files;
}

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => (name ? NAMED[name] ?? m : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec))));
const all = (xml, tag) => xml.match(new RegExp(`<${tag}(?:\\s[^>]*[^/])?>[\\s\\S]*?</${tag}>`, "g")) ?? [];
const attr = (xml, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(xml)?.[1];

// The lines of each paragraph. A line break inside a paragraph starts a new line; page number fields are skipped.
const paragraphs = (xml) => all(xml, "a:p").flatMap((p) =>
  textLines([...p.replace(/<a:fld\b[^>]*type="slidenum"[\s\S]*?<\/a:fld>/g, "").matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<a:br\b/g)].map((m) => (m[1] === undefined ? "\n" : decode(m[1]))).join("")));

function links(files, file) {
  const rels = files.get(`${path.posix.dirname(file)}/_rels/${path.posix.basename(file)}.rels`)?.() ?? "";
  return (rels.match(/<Relationship\s[^>]*>/g) ?? []).map((r) => ({ id: attr(r, "Id"), type: attr(r, "Type").split("/").pop(), file: path.posix.join(path.posix.dirname(file), attr(r, "Target")) }));
}

// Returns [{ n, text: [lines], rows: [[cells]], notes: [lines] }], one per slide, in the order of the show.
export function readPptx(buffer) {
  const files = unzip(buffer);
  const main = "ppt/presentation.xml", deck = files.get(main)(), targets = links(files, main);
  const height = Number(attr(/<p:sldSz[^>]*>/.exec(deck)[0], "cy"));
  const slides = [...deck.matchAll(/<p:sldId\s[^>]*>/g)].map(([entry], i) => {
    const file = targets.find((t) => t.id === attr(entry, "r:id")).file;
    const shapes = (files.get(file)().match(/<p:(sp|graphicFrame)\b[\s\S]*?<\/p:\1>/g) ?? []).map((xml) => ({
      xml, lines: paragraphs(xml), foot: Number(attr(/<a:off\b[^>]*>/.exec(xml)?.[0] ?? "", "y")) > height * 0.85,
    }));
    return { n: i + 1, file, shapes };
  });
  // The running footer, such as "Course • Lecture • 7", is not part of the slide: it stands at the foot,
  // and it ends with the page number or has a line that is at the foot of most slides.
  const atFoot = slides.flatMap((s) => [...new Set(s.shapes.filter((x) => x.foot).flatMap((x) => x.lines))]);
  const repeated = onMost(atFoot, slides.length);
  const isFooter = ({ xml, foot, lines }) => /<p:ph\b[^>]*type="(?:ftr|dt|sldNum)"/.test(xml) || foot && (/^\d+$/.test(lines.at(-1) ?? "") || lines.some((line) => repeated.has(line)));
  return slides.map(({ n, file, shapes }) => {
    const slide = { n, text: [], rows: [], notes: [] };
    for (const { xml, lines } of shapes.filter((x) => !isFooter(x))) {
      slide.text.push(...lines);
      for (const row of all(xml, "a:tr")) {
        const cells = all(row, "a:tc").map((cell) => paragraphs(cell).join(" "));
        if (cells.some(Boolean)) slide.rows.push(cells);
      }
    }
    for (const { type, file: part } of links(files, file)) {
      // SmartArt: the slide holds only a frame, the words are in a file of their own.
      if (type === "diagramData") slide.text.push(...(files.get(part)().match(/<dgm:pt\b(?![^>]*type="(?:pres|parTrans|sibTrans)")[^>]*[^/]>[\s\S]*?<\/dgm:pt>/g) ?? []).flatMap(paragraphs));
      if (type === "chart") slide.text.push(...[...files.get(part)().matchAll(/<c:v>([\s\S]*?)<\/c:v>/g)].flatMap((m) => textLines(decode(m[1]))));
      if (type === "notesSlide") slide.notes.push(...(files.get(part)().match(/<p:sp\b[\s\S]*?<\/p:sp>/g) ?? []).filter((s) => /<p:ph\b[^>]*type="body"/.test(s)).flatMap(paragraphs));
    }
    return slide;
  });
}
