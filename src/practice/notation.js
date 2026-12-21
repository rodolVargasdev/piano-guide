// The notation of a run, as plain data for the exercise page and the practice session: the steps on a treble and
// bass staff (the right hand above, the left hand below, the key signature, an accidental only where the key does not
// give it, ledger lines) with the state of each step, and the next steps as bars falling toward their keys. The bars
// wait for the learner: timing is never measured (decision A1 of the practice feature), a row is a step, not a beat.
// Pure: no DOM.
import { keyGeometry, layoutRange } from "../core/keyboard-layout.js";
import { parsePitch } from "../core/pitch.js";
import { keySignature, staffPos } from "../score/layout.js";
import { spellMidi } from "../ui/keyboard-labels.js";

/** How many steps the staff shows at once; a longer run moves page by page. */
export const WINDOW = 12;
/** How many steps fall at once: the current one on its keys and the next ones above it. */
export const RAIN_ROWS = 5;

const ACCIDENTAL = { "-2": "double-flat", "-1": "flat", 0: "natural", 1: "sharp", 2: "double-sharp" };
const clefOf = (k) => (k.hand === "L" ? "bass" : k.hand === "R" ? "treble" : k.midi < 60 ? "bass" : "treble");

// Ledger lines a head at `pos` needs: below the staff the even positions from -2 down, above it from 10 up.
function ledgersOf(pos) {
  const out = [];
  for (let p = -2; p >= pos; p -= 2) out.push(p);
  for (let p = 10; p <= pos; p += 2) out.push(p);
  return out;
}

/**
 * notationModel(steps, { key, index, failedStep }) -> { signature, steps: [{ n, state, heads: [{ midi, clef, pos,
 * accidental, ledgers, hand }] }] }. `key` is { tonic, mode }; `index` is the current step (0 based, steps.length when
 * the run is done); `failedStep` (1 based) is the step where the last attempt went wrong. States: played, current,
 * next, failed (the step of the last mistake while the new attempt has not reached it yet). Within one measure-free line an accidental is written for every head whose spelling differs from the
 * key signature, so each step reads on its own.
 */
export function notationModel(steps, { key = null, index = 0, failedStep = null } = {}) {
  const signature = keySignature(key ?? { tonic: "C", mode: "major" });
  const model = steps.map((step, i) => {
    const heads = step.keys.map((k) => {
      const parsed = parsePitch(k.pitch ?? spellMidi(k.midi, key));
      const clef = clefOf(k);
      const pos = staffPos(parsed, clef);
      const accidental = parsed.alter === signature.alters[parsed.letter] ? null : ACCIDENTAL[parsed.alter];
      return { midi: k.midi, clef, pos, accidental, ledgers: ledgersOf(pos), hand: k.hand ?? (clef === "bass" ? "L" : "R") };
    });
    const state = i < index ? "played" : i === index ? "current" : "next";
    // the failed step stays red until the new attempt reaches it again
    return { n: i + 1, heads, state: failedStep === i + 1 && i > index ? "failed" : state };
  });
  return { signature, steps: model };
}

/** The steps the staff shows: all of a short run, else a page of WINDOW steps that holds `index`. */
export function staffWindow(total, index) {
  if (total <= WINDOW) return { from: 0, to: total };
  const page = Math.floor(Math.max(0, Math.min(index, total - 1)) / (WINDOW - 2));
  const from = Math.min(page * (WINDOW - 2), total - WINDOW);
  return { from, to: from + WINDOW };
}

/**
 * rainModel(steps, { index, region }) -> { rows, width, bars: [{ midi, hand, row, x, w, black, held }] }. Row 0 is the
 * current step (on its keys), row 1 the next one and so on up to RAIN_ROWS - 1. x and w are in white-key units from
 * the first white key of `region` (the units of core/keyboard-layout), so the view scales them to the keyboard. A key
 * the current step must keep down shows on row 0 as `held`.
 */
export function rainModel(steps, { index = 0, region }) {
  const lay = layoutRange(region);
  const origin = keyGeometry(region.low).isBlack ? keyGeometry(region.low + 1).x : keyGeometry(region.low).x;
  const bar = (k, row, held = false) => {
    const g = keyGeometry(k.midi);
    return g ? { midi: k.midi, hand: k.hand ?? (k.midi < 60 ? "L" : "R"), row, x: g.x - origin, w: g.width, black: g.isBlack, held } : null;
  };
  const bars = [];
  const current = steps[index];
  if (current) {
    const all = steps.flatMap((s) => s.keys);
    for (const midi of current.hold ?? []) bars.push(bar(all.find((k) => k.midi === midi) ?? { midi }, 0, true));
  }
  for (let row = 0; row < RAIN_ROWS; row += 1) {
    const step = steps[index + row];
    if (!step) break;
    for (const k of step.keys) bars.push(bar(k, row));
  }
  return { rows: RAIN_ROWS, width: lay.width, bars: bars.filter(Boolean) };
}
