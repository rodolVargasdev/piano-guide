// Draws the notation model as plain nodes ({ tag, attrs, text?, children? }, like score/draw.js), so tests read them
// without a DOM: a grand staff (treble above, bass below) with its clefs and key signature, one column per step with
// its heads, accidentals and ledger lines, and the falling bars above the keyboard. Coordinates are pixels.
import { glyph, node } from "../score/draw.js";
import { staffWindow } from "../practice/notation.js";

export const UNIT = 10; // pixels per staff space
const TREBLE_TOP = 3.5; // staff spaces from the top of the drawing to the top line of the treble staff
const BASS_TOP = TREBLE_TOP + 4 + 5; // room between the staves for middle C and its ledger line
const HEIGHT = BASS_TOP + 4 + 3.5;
const STEP_W = 3.6; // staff spaces between two steps
const SIG_W = 1.1;

const top = { treble: TREBLE_TOP, bass: BASS_TOP };
const yOf = (clef, pos) => (top[clef] + 4 - pos / 2) * UNIT;

/**
 * drawStaff(model, { index }) -> { width, height, nodes }. Shows the window of steps around `index` (staffWindow);
 * each head carries the classes of its state (played, current, next, failed) and hand (L, R), and the current column
 * a soft band behind it.
 */
export function drawStaff(model, { index = 0 } = {}) {
  const u = UNIT;
  const { from, to } = staffWindow(model.steps.length, index);
  const sig = model.signature;
  const sigCount = sig.treble.length;
  const x0 = (4.4 + sigCount * SIG_W + 1.8) * u;
  const width = Math.round(x0 + Math.max(1, to - from) * STEP_W * u + u);
  const nodes = [];
  // the bands of the current step go first, so the staff lines and the heads are drawn over them
  model.steps.slice(from, to).forEach((s, i) => {
    if (s.state === "current" || s.state === "failed") nodes.push(node("rect", { class: `nt-band nt-band-${s.state}`, x: x0 + (i * STEP_W - 1.6) * u, y: (TREBLE_TOP - 2.2) * u, width: 3.2 * u, height: (BASS_TOP - TREBLE_TOP + 6.4) * u, rx: u * 0.8 }));
  });
  for (const clef of ["treble", "bass"]) for (let l = 0; l < 5; l += 1) nodes.push(node("line", { class: "nt-line", x1: 0.5 * u, x2: width - 0.5 * u, y1: (top[clef] + l) * u, y2: (top[clef] + l) * u }));
  nodes.push(node("line", { class: "nt-line nt-brace", x1: 0.5 * u, x2: 0.5 * u, y1: TREBLE_TOP * u, y2: (BASS_TOP + 4) * u }));
  nodes.push(...glyph("gClef", 2.4 * u, yOf("treble", 2), u, "nt-clef"));
  nodes.push(...glyph("fClef", 2.2 * u, yOf("bass", 6), u, "nt-clef"));
  if (sig.kind) {
    sig.treble.forEach((a, i) => nodes.push(...glyph(sig.kind, (4.6 + i * SIG_W) * u, yOf("treble", a.pos), u, "nt-sig")));
    sig.bass.forEach((a, i) => nodes.push(...glyph(sig.kind, (4.6 + i * SIG_W) * u, yOf("bass", a.pos), u, "nt-sig")));
  }
  model.steps.slice(from, to).forEach((s, i) => {
    const x = x0 + i * STEP_W * u;
    const kids = [];
    for (const h of s.heads) {
      for (const p of h.ledgers) kids.push(node("line", { class: "nt-ledger", x1: x - 1.1 * u, x2: x + 1.1 * u, y1: yOf(h.clef, p), y2: yOf(h.clef, p) }));
      const y = yOf(h.clef, h.pos);
      if (h.accidental) kids.push(...glyph(h.accidental, x - 1.7 * u, y, u, "nt-acc"));
      kids.push(node("ellipse", { class: `nt-head nt-${h.hand}`, cx: x, cy: y, rx: 0.66 * u, ry: 0.47 * u, transform: `rotate(-20 ${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100})`, "data-key": h.midi }));
    }
    nodes.push(node("g", { class: `nt-step nt-${s.state}`, "data-step": s.n }, undefined, kids));
  });
  return { width, height: HEIGHT * u, nodes };
}

export const ROW_H = 30; // pixels of one falling step

/**
 * drawRain(rain, { keyW }) -> { width, height, nodes }: the bars of rainModel scaled to the keyboard (keyW pixels per
 * white key), row 0 at the bottom, just above the keys. A black key bar is narrower, like the key.
 */
export function drawRain(rain, { keyW }) {
  const width = Math.round(rain.width * keyW);
  const height = rain.rows * ROW_H;
  const nodes = [node("line", { class: "rain-floor", x1: 0, x2: width, y1: height - 1, y2: height - 1 })];
  for (const b of rain.bars) {
    const pad = b.black ? 1 : 3;
    const cls = ["rain-bar", `rain-${b.hand}`, b.row === 0 ? "rain-now" : "rain-next", b.held ? "rain-held" : "", b.black ? "rain-black" : ""].filter(Boolean).join(" ");
    nodes.push(node("rect", { class: cls, x: b.x * keyW + pad, y: height - (b.row + 1) * ROW_H + 3, width: Math.max(4, b.w * keyW - 2 * pad), height: ROW_H - 6, rx: 5, "data-key": b.midi, "data-row": b.row }));
  }
  return { width, height, nodes };
}
