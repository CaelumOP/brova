// Runs before every study page. On 26 December 2026 the girls' slides of SEC3204 left chapters 6
// to 9 and became chapters 11 to 14. This moves the answers saved under the old ids, once, so they
// are neither lost nor counted in a chapter that no longer has the question.
"use strict";
(() => {
const COURSE = "sec3204";
// from, to: chapter. s, q: first and last section and question that moved. gone: ids whose
// question was dropped or replaced on the way.
const MOVES = [
  { from: 6, to: 11, s: [8, 18], q: [20, 46], gone: "s8 q20 q21" },
  { from: 7, to: 12, s: [6, 21], q: [16, 45], gone: "" },
  { from: 8, to: 13, s: [13, 33], q: [31, 64], gone: "s13 s19 s22 s25 s27 q31 q32 q42 q43 q44 q46 q54 q55 q57 q60" },
  { from: 9, to: 14, s: [11, 17], q: [27, 43], gone: "s16 q38" },
];
const pad = (n) => String(n).padStart(2, "0");
const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const read = (key) => { const v = JSON.parse(localStorage.getItem(key) || "{}"); return isObject(v) ? v : {}; };

// The new id of a moved question, "" when it is gone, or null when the id did not move.
function newId(move, id) {
  const m = /^(r-)?ch(\d+)-(([sq])(\d+))$/.exec(id);
  if (!m || Number(m[2]) !== move.from) return null;
  const [first, last] = move[m[4]], n = Number(m[5]);
  if (n < first || n > last) return null;
  return move.gone.split(" ").includes(m[3]) ? "" : `${m[1] || ""}ch${move.to}-${m[3]}`;
}

try {
  const srs = read("brova-srs");
  let srsChanged = false;
  for (const move of MOVES) {
    const [oldKey, key] = [move.from, move.to].map((n) => `brova-study:${COURSE}:ch${pad(n)}`);
    const old = read(oldKey), now = read(key);
    let changed = false;
    for (const part of ["a", "ord", "fx"]) {
      if (!isObject(old[part])) continue;
      for (const [id, value] of Object.entries(old[part])) {
        const to = newId(move, id);
        if (to === null) continue;
        delete old[part][id];
        changed = true;
        if (!to) continue;
        if (!isObject(now[part])) now[part] = {};
        now[part][to] ??= value;
      }
    }
    if (changed) {
      localStorage.setItem(key, JSON.stringify(now));
      localStorage.setItem(oldKey, JSON.stringify(old));
    }
    const prefix = `${COURSE}:ch${pad(move.from)}:`;
    for (const [full, card] of Object.entries(srs)) {
      const to = full.startsWith(prefix) ? newId(move, full.slice(prefix.length)) : null;
      if (to === null) continue;
      delete srs[full];
      srsChanged = true;
      if (to) srs[`${COURSE}:ch${pad(move.to)}:${to}`] ??= card;
    }
  }
  if (srsChanged) localStorage.setItem("brova-srs", JSON.stringify(srs));
} catch (e) { /* no storage, or data this page did not write: leave it as it is */ }
})();
