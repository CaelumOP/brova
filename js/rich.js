// The extras of a question: powers and indexes in plain text, small tables, and drawings.
// Everything is built with el(), never from an HTML string that the browser parses.
import { el } from "./common.js?v=__BUILD__";

export const SHOW_TAGS = ["p", "b", "i", "em", "sub", "sup", "br", "table", "tr", "th", "td"];
const TOKEN = /<(\/?)([a-z]+)>|[^<]+/g;
const CHARS = { "&lt;": "<", "&gt;": ">", "&amp;": "&" };

// Turns the small HTML of a "show" block into tokens: { open }, { close } or { text }.
export function tokens(html) {
  return [...html.matchAll(TOKEN)].map(([whole, slash, tag]) => {
    if (!tag) return { text: whole.replace(/&(?:lt|gt|amp);/g, (c) => CHARS[c]) };
    if (!SHOW_TAGS.includes(tag)) throw new Error(`<${tag}> is not allowed in a question`);
    return slash ? { close: tag } : { open: tag };
  });
}

function build(html) {
  const top = [];
  const stack = [];
  const add = (node) => (stack.length ? stack.at(-1).append(node) : top.push(node));
  for (const { open, close, text } of tokens(html)) {
    if (close) stack.pop();
    else if (open) {
      const node = el(open);
      add(node);
      if (open !== "br") stack.push(node);
    } else add(document.createTextNode(text));
  }
  return top;
}

// O(n log n), [(x_1, 1), (x_2, 2)] and x_1 = 1 stay on one line: no line break at their spaces.
const CALL = /(?:^|[^A-Za-z])[A-Za-zΘΩ]\((?:[^()<>]|\([^()<>]*\)|<\/?(?:su[bp]|i|b)>){1,40}\)/g;
const EDGE = /\[\([^\]]*\)\]|x_\d = \d/g;
const together = (s) => [CALL, EDGE].reduce((t, re) => t.replace(re, (m) => m[0] + m.slice(1).replace(/ /g, "\u00a0")), s);

// n^2, 2^(n−1), x_i and ≤_p as small HTML. The same rules as `powers` in study/core.js.
export function mathHtml(text) {
  return together(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/(log|(?:^|[^A-Za-z])[A-Za-zΣ≤])_([A-Za-z0-9]+)/g, "$1<sub>$2</sub>")
    .replace(/\^\(((?:[^()]|\([^()]*\))*)\)/g, "<sup>$1</sup>")
    .replace(/\^([0-9]+(?:\.[0-9]+)?|[A-Za-z]+)/g, "<sup>$1</sup>");
}

export const math = (text) => build(mathHtml(text));

// The tables and drawings of a question, or of its answer.
export function showBlocks(blocks) {
  return (blocks ?? []).map(({ html, figure }) => (html
    ? el("div", { class: "q-show", tabindex: "0", role: "group", "aria-label": "Table" }, build(together(html)))
    : el("div", { class: "q-show", tabindex: "0", role: "group", "aria-label": "Drawing" }, drawing(figure), figure.caption ? build(figure.caption) : null)));
}

// ---- Drawings: a list of shapes, the same ones as in the lessons (figSvg in study/core.js) ----

const LINE = 17;

function drawing({ alt, w, h, items }) {
  return el("svg", { role: "img", "aria-label": alt, width: w, height: h, viewBox: `0 0 ${w} ${h}` }, items.map(shape));
}

function label(text, x, y, anchor = "middle", bold = false) {
  const lines = text.split("\n");
  return el("text", { class: `fgt${bold ? " bold" : ""}`, x, y: y - ((lines.length - 1) * LINE) / 2, "text-anchor": anchor },
    lines.map((line, i) => el("tspan", { x, dy: i ? LINE : 0 }, line)));
}

function arrowHead([x1, y1], [x2, y2]) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const at = (d) => `${(x2 - 9 * Math.cos(angle + d)).toFixed(1)},${(y2 - 9 * Math.sin(angle + d)).toFixed(1)}`;
  return el("polygon", { class: "fgh", points: `${x2},${y2} ${at(0.42)} ${at(-0.42)}` });
}

function shape(o) {
  const cx = o.x + o.w / 2;
  const cy = o.y + o.h / 2;
  const cls = `fgb ${o.look ?? "plain"}`;
  const text = o.t && o.w ? label(o.t, cx, cy) : null;
  switch (o.s) {
    case "box":
    case "round": return [el("rect", { class: cls, x: o.x, y: o.y, width: o.w, height: o.h, rx: o.s === "box" ? 2 : 12 }), text];
    case "oval": return [el("ellipse", { class: cls, cx, cy, rx: o.w / 2, ry: o.h / 2 }), text];
    case "diamond": return [el("polygon", { class: cls, points: `${cx},${o.y} ${o.x + o.w},${cy} ${cx},${o.y + o.h} ${o.x},${cy}` }), text];
    case "text": return label(o.t, o.x, o.y, o.a, o.bold);
    case "line": return [
      el("polyline", { class: ["fgl", o.dash && "dash", o.faint && "faint", o.look].filter(Boolean).join(" "), points: o.p.map((p) => p.join(",")).join(" ") }),
      o.arrow ? arrowHead(o.p.at(-2), o.p.at(-1)) : null,
      o.arrow === "both" ? arrowHead(o.p[1], o.p[0]) : null,
    ];
    case "start": return el("circle", { class: "fgd", cx: o.x, cy: o.y, r: 7 });
    case "end": return [el("circle", { class: "fgb plain", cx: o.x, cy: o.y, r: 9 }), el("circle", { class: "fgd", cx: o.x, cy: o.y, r: 5 })];
    case "actor": return [
      el("path", { class: "fgl", d: `M${o.x} ${o.y + 10}v14m-10 -9h20m-10 9l-8 12m8 -12l8 12` }),
      el("circle", { class: "fgb plain", cx: o.x, cy: o.y + 5, r: 5 }),
    ];
    default: return null;
  }
}
