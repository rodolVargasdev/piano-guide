// Hand independence: four levels in which the two hands do different things, generated from music theory (nothing is
// stored as content, so nothing is copyrighted). Each level gives run steps for the practice runner; a step may name the
// keys a hand keeps down (`hold`) while the other hand moves, and the runner fails a run when one is let go too early.
// Time is never measured: the metronome is the pulse and the steps are the order of the keys.
// Pure data and functions. No DOM, no audio.
import { fiveFinger, majorScale } from "../theory/scales.js";
import { triad } from "../theory/triads.js";
import { progression } from "../theory/progressions.js";
import { TONICS } from "../theory/keys.js";

/**
 * The four levels in order, with the choices each one offers (the first value is the default):
 *   1 hands-hold:   one hand holds the tonic (whole or half notes) while the other plays the five-finger pattern in quarters;
 *   2 hands-motion: both hands move, in contrary or parallel motion, over five fingers or a one-octave major scale;
 *   3 hands-rhythm: one hand plays quarters and holds each one while the other plays two eighths;
 *   4 hands-accomp: an Alberti bass or held chords in the left under a quarter-note melody in the right, I IV V I.
 */
export const HAND_LEVELS = Object.freeze([
  { id: "hands-hold", level: 1, choices: { lead: ["R", "L"], figure: ["whole", "half"] } },
  { id: "hands-motion", level: 2, choices: { motion: ["contrary", "parallel"], range: ["five", "octave"] } },
  { id: "hands-rhythm", level: 3, choices: { eighths: ["R", "L"] } },
  { id: "hands-accomp", level: 4, choices: { style: ["alberti", "chords"] } },
]);

const UPDOWN = Object.freeze([0, 1, 2, 3, 4, 3, 2, 1]); // the five-finger pattern up and back, the last note comes at the end
const BROKEN = Object.freeze([0, 2, 4, 2]); // the left-hand quarters of level 3: first, third, fifth, third
const other = (hand) => (hand === "R" ? "L" : "R");

// The same note an octave lower (the spelling keeps its letter and accidental).
const octaveDown = (n) => ({ ...n, midi: n.midi - 12, pitch: n.pitch.replace(/(-?\d+)$/, (o) => String(Number(o) - 1)) });
const sortKeys = (keys) => [...keys].sort((a, b) => a.midi - b.midi);
const step = (keys, extra = {}) => ({ keys: sortKeys(keys), ...extra });

// Lowers the left-hand notes by octaves until every one of them is under every right-hand note.
function under(left, right) {
  const top = Math.min(...right.map((n) => n.midi));
  let out = left;
  while (Math.max(...out.map((n) => n.midi)) >= top) out = out.map(octaveDown);
  return out;
}

// Level 1: `lead` is the hand that moves; the other strikes its tonic every `every` beats and holds it in between.
function holdSteps(key, { lead, figure }) {
  const moving = fiveFinger(key, lead)?.notes;
  const holding = fiveFinger(key, other(lead))?.notes;
  if (!moving || !holding) return null;
  const tonic = holding[0];
  const every = figure === "half" ? 2 : 4;
  const steps = UPDOWN.map((at, i) => (i % every === 0 ? step([tonic, moving[at]]) : step([moving[at]], { hold: [tonic.midi] })));
  return [...steps, step([tonic, moving[0]])];
}

// The notes of one hand over five fingers (up and back) or over one octave of the major scale (up and back).
function line(key, hand, range) {
  if (range === "octave") {
    const up = majorScale(key, { hand })?.notes;
    return up ? [...up, ...up.slice(0, -1).reverse()] : null;
  }
  const five = fiveFinger(key, hand)?.notes;
  return five ? [...UPDOWN.map((at) => five[at]), five[0]] : null;
}

// The left hand going down from the tonic while the right goes up: over five fingers the thumb starts on the tonic and
// the fingers follow the right hand's numbers (the scale degrees 1, 7, 6, 5, 4); over an octave it is the left-hand major
// scale read from the top.
function contraryLeft(key, range) {
  const up = majorScale(key, { hand: "L" })?.notes;
  if (!up) return null;
  if (range === "octave") {
    const down = [...up].reverse();
    return [...down, ...down.slice(0, -1).reverse()];
  }
  const down = up.slice(3).reverse().map((n, i) => ({ ...n, finger: i + 1 }));
  return [...UPDOWN.map((at) => down[at]), down[0]];
}

// Level 2: both hands move at once, one step per note.
function motionSteps(key, { motion, range }) {
  const right = line(key, "R", range);
  const left = motion === "contrary" ? contraryLeft(key, range) : line(key, "L", range);
  if (!right || !left) return null;
  const low = under(left, right);
  return right.map((r, i) => step([low[i], r]));
}

// Level 3: the `eighths` hand plays eighths (the five-finger pattern up and back, twice), the other hand plays quarters on the
// first, third, fifth and third finger notes and holds each one through the "and" that follows. Each step says its count.
function rhythmSteps(key, { eighths }) {
  const fast = fiveFinger(key, eighths)?.notes;
  const slow = fiveFinger(key, other(eighths))?.notes;
  if (!fast || !slow) return null;
  const notes = [...UPDOWN, ...UPDOWN].map((at) => fast[at]);
  const steps = notes.map((n, i) => {
    const count = { beat: (Math.floor(i / 2) % 4) + 1, and: i % 2 === 1 };
    const quarter = slow[BROKEN[Math.floor(i / 2) % 4]];
    return i % 2 === 0 ? step([quarter, n], { count }) : step([n], { hold: [quarter.midi], count });
  });
  return [...steps, step([slow[0], fast[0]], { count: { beat: 1, and: false } })];
}

// Level 4: I IV V I, one bar per chord. The melody plays the chord tones of the right-hand voicing up and back in
// quarters. Alberti: the left plays root, fifth, third, fifth in eighths and the right holds each quarter through the
// next eighth. Chords: the left holds the root-position triad for the whole bar.
function accompSteps(key, { style }) {
  const p = progression(key, ["I", "IV", "V", "I"]);
  if (!p) return null;
  const bars = p.chords.map((c) => ({ c, left: triad(c.name, c.quality, 0, "L")?.notes, melody: [0, 1, 2, 1].map((i) => c.right.notes[i]) }));
  if (bars.some((b) => !b.left)) return null;
  const right = bars.flatMap((b) => b.c.right.notes);
  const lefts = under(bars.flatMap((b) => b.left), right);
  const steps = [];
  bars.forEach((b, bar) => {
    const [root, third, fifth] = lefts.slice(bar * 3, bar * 3 + 3);
    const label = b.c.symbol;
    if (style === "chords") {
      b.melody.forEach((m, i) => steps.push(i === 0 ? step([root, third, fifth, m], { label }) : step([m], { hold: [root, third, fifth].map((n) => n.midi), label })));
      return;
    }
    const alberti = [root, fifth, third, fifth];
    for (let i = 0; i < 8; i += 1) {
      const m = b.melody[Math.floor(i / 2)];
      const bass = alberti[i % 4];
      steps.push(i % 2 === 0 ? step([bass, m], { label }) : step([bass], { hold: [m.midi], label }));
    }
  });
  const [root, third, fifth] = lefts.slice(9, 12);
  return [...steps, step([root, third, fifth, ...bars[3].c.right.notes], { label: bars[3].c.symbol })];
}

const MAKERS = { "hands-hold": holdSteps, "hands-motion": motionSteps, "hands-rhythm": rhythmSteps, "hands-accomp": accompSteps };

/**
 * How long one step lasts in ticks when the level is written as music (PPQ 480): an eighth (240) for the levels that
 * play eighths (rhythm, Alberti), a quarter (480) for the others.
 */
export function stepUnit(id, options = {}) {
  if (id === "hands-rhythm") return 240;
  if (id === "hands-accomp") return options.style === "chords" ? 480 : 240;
  return 480;
}

/** The level with this id, or null. */
export const handLevel = (id) => HAND_LEVELS.find((l) => l.id === id) ?? null;

/**
 * handSteps(id, { key, ...choices }) -> [{ keys: [{ midi, pitch, finger, hand }], hold?: [midi], count?, label? }] or null
 * for an unknown level or key. A choice the level does not offer falls back to its default.
 */
export function handSteps(id, options = {}) {
  const level = handLevel(id);
  if (!level || !TONICS.includes(options.key)) return null;
  const chosen = Object.fromEntries(Object.entries(level.choices).map(([name, values]) => [name, values.includes(options[name]) ? options[name] : values[0]]));
  return MAKERS[id](options.key, chosen);
}

/**
 * stepProblems(steps) -> [text]: what breaks the rules of a hand-independence sequence, empty when nothing does. A step
 * holds no key twice and is not empty; a sustained key is not struck in the same step and was struck earlier and held in
 * every step since; the left hand is under the right; every key has a finger from 1 to 5 and a pitch name.
 */
export function stepProblems(steps) {
  const problems = [];
  const midisOf = (s) => s.keys.map((k) => k.midi);
  steps.forEach((s, i) => {
    const m = midisOf(s);
    if (m.length === 0) problems.push(`step ${i}: empty`);
    if (new Set(m).size !== m.length) problems.push(`step ${i}: a key twice`);
    for (const midi of s.hold ?? []) {
      if (m.includes(midi)) problems.push(`step ${i}: ${midi} sustained and struck`);
      const struck = steps.slice(0, i).findLastIndex((p) => midisOf(p).includes(midi));
      if (struck < 0) problems.push(`step ${i}: ${midi} sustained but never struck`);
      else if (!steps.slice(struck + 1, i).every((p) => (p.hold ?? []).includes(midi))) problems.push(`step ${i}: ${midi} not held since it was struck`);
    }
    const l = s.keys.filter((k) => k.hand === "L").map((k) => k.midi);
    const r = s.keys.filter((k) => k.hand === "R").map((k) => k.midi);
    if (l.length && r.length && Math.max(...l) >= Math.min(...r)) problems.push(`step ${i}: the hands cross`);
    if (s.keys.some((k) => !(k.finger >= 1 && k.finger <= 5) || typeof k.pitch !== "string")) problems.push(`step ${i}: a key without finger or pitch`);
  });
  return problems;
}

/** What opens the next level: this many clean runs of the level before (over any keys) and a best clean tempo this fast. */
export const UNLOCK = Object.freeze({ runs: 3, tempo: 50 });

/**
 * levelOpen(progress, id) -> true when the learner may play this level. Level 1 and any exercise that is not a level are
 * always open; level N opens when level N-1 has UNLOCK.runs clean runs in all and a best clean tempo of UNLOCK.tempo or
 * more. Read from the saved progress, never stored apart.
 */
export function levelOpen(progress, id) {
  const level = handLevel(id);
  if (!level || level.level === 1) return true;
  const before = HAND_LEVELS[level.level - 2];
  const entries = Object.values(progress?.exercises?.[before.id] ?? {});
  const clean = entries.reduce((sum, e) => sum + e.cleanRuns, 0);
  return clean >= UNLOCK.runs && Math.max(0, ...entries.map((e) => e.bestTempo)) >= UNLOCK.tempo;
}
