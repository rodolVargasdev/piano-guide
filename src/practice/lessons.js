// The theory of each hand-independence level: a short lesson (two concepts, the level written as a score, the keys on
// the keyboard) and a check of two or three questions, answered by playing on the piano or by picking an option. The
// answers to play are taken from the theory modules, never typed by hand. `reduceCheck` follows the rules of the ear
// drills: a wrong answer says Try again, the second one reveals the answer, and Next moves on. No DOM, no audio.
import { parsePitch } from "../core/pitch.js";
import { resolveLevel } from "../core/timeline.js";
import { ticksPerBar } from "../core/timing.js";
import { majorScale } from "../theory/scales.js";
import { triad } from "../theory/triads.js";
import { handLevel, handSteps, stepUnit } from "./hands.js";

const pc = (midi) => ((midi % 12) + 12) % 12;
const classesOf = (midis) => [...new Set(midis.map(pc))].sort((a, b) => a - b);
const chordNotes = (root) => triad(root, "major", 0, "R").notes;

// The string keys of a concept and of a question: `lesson.<level>.<concept>.title|text`, `check.<level>.<question>`.
const concept = (level, id) => ({ id, title: `lesson.${level}.${id}.title`, text: `lesson.${level}.${id}.text` });
const choice = (level, id, answer, options) => ({ id, kind: "choice", prompt: `check.${level}.${id}`, answer, options: options.map((o) => ({ id: o, label: `check.${level}.${id}.${o}` })) });
const numbers = (level, id, answer, options) => ({ ...choice(level, id, answer, options), options: options.map((o) => ({ id: o, label: `check.number.${o}` })) });
// A question to play: `pitches` are the written notes of the answer (shown when it is revealed), `classes` their pitch
// classes (what counts, in any octave).
const play = (level, id, pitches, score) => ({ id, kind: "play", prompt: `check.${level}.${id}`, pitches, classes: classesOf(pitches.map((p) => parsePitch(p).midi)), ...(score ? { score } : {}) });

/** The lesson of every level, in level order: two concepts and the questions of its check. */
export const LESSONS = Object.freeze([
  {
    id: "hands-hold",
    concepts: [concept("hands-hold", "clefs"), concept("hands-hold", "figures")],
    questions: [
      play("hands-hold", "treble", ["G4"], [{ pitch: "G4", hand: "R" }]),
      play("hands-hold", "bass", ["F3"], [{ pitch: "F3", hand: "L" }]),
      numbers("hands-hold", "half", "2", ["1", "2", "4"]),
    ],
  },
  {
    id: "hands-motion",
    concepts: [concept("hands-motion", "intervals"), concept("hands-motion", "scale")],
    questions: [
      choice("hands-motion", "fifth", "fifth", ["third", "fifth", "octave"]),
      play("hands-motion", "seventh", [majorScale("C").notes[6].pitch]),
      choice("hands-motion", "steps", "major", ["major", "minor", "other"]),
    ],
  },
  {
    id: "hands-rhythm",
    concepts: [concept("hands-rhythm", "pulse"), concept("hands-rhythm", "eighths")],
    questions: [numbers("hands-rhythm", "bar", "4", ["2", "3", "4"]), numbers("hands-rhythm", "eighths", "2", ["1", "2", "4"]), choice("hands-rhythm", "count", "and", ["and", "eight", "four"])],
  },
  {
    id: "hands-accomp",
    concepts: [concept("hands-accomp", "functions"), concept("hands-accomp", "alberti")],
    questions: [play("hands-accomp", "four", chordNotes("F").map((n) => n.pitch)), play("hands-accomp", "five", chordNotes("G").map((n) => n.pitch)), choice("hands-accomp", "order", "alberti", ["alberti", "upDown", "downUp"])],
  },
]);

/** The lesson of a level, or null. */
export const lessonOf = (id) => LESSONS.find((l) => l.id === id) ?? null;

// A song with one level made of these notes, resolved like any song so the score view can draw it.
function timelineOf(notes, lengthTicks, notation) {
  const bar = ticksPerBar({ num: 4, den: 4 });
  const song = {
    meter: { num: 4, den: 4 },
    pickupTicks: 0,
    tempo: { bpm: 60, beatUnit: "quarter" },
    lengthTicks: Math.max(bar, Math.ceil(lengthTicks / bar) * bar),
    key: { tonic: "C", mode: "major" },
    contentPolicy: "open",
    levels: { lesson: { label: { en: "Lesson", es: "Lección" }, notation, notes } },
  };
  return resolveLevel(song, "lesson");
}

/**
 * lessonScore(level id | [{ pitch, hand }]) -> a resolved timeline for the score view. A level id gives the level's
 * exercise in C with its default choices, written with real durations: one step is a quarter or an eighth, a key held
 * through the next steps lasts that much longer, and the last step fills its bar; its notes are named on the staff. A
 * list of notes gives one whole-note chord (the note a question asks about), engraved without names so the staff does
 * not give the answer away. Null for an unknown level.
 */
export function lessonScore(source) {
  if (Array.isArray(source)) return timelineOf(source.map((n) => ({ tick: 0, dur: 1920, pitch: n.pitch, hand: n.hand })), 1920, "engraved");
  if (!handLevel(source)) return null;
  const steps = handSteps(source, { key: "C" });
  const unit = stepUnit(source);
  const bar = ticksPerBar({ num: 4, den: 4 });
  const notes = [];
  steps.forEach((step, i) => {
    const tick = i * unit;
    const last = i === steps.length - 1;
    for (const k of step.keys) {
      let held = 0;
      while (steps[i + 1 + held]?.hold?.includes(k.midi)) held += 1;
      const dur = last ? bar - (tick % bar) : unit * (1 + held);
      notes.push({ tick, dur, pitch: k.pitch, hand: k.hand, finger: k.finger });
    }
  });
  const end = Math.max(...notes.map((n) => n.tick + n.dur));
  return timelineOf(notes, end, "labelled");
}

/** A check at its first question: initCheck(level id) -> state, or null for a level without a lesson. */
export function initCheck(id) {
  const lesson = lessonOf(id);
  if (!lesson) return null;
  return { id, questions: lesson.questions, index: 0, phase: "asking", attempts: 0, picked: [], pressed: [], correct: 0 };
}

function right(s) {
  const firstTry = s.attempts === 0;
  return { state: { ...s, phase: "answered", pressed: [], correct: s.correct + (firstTry ? 1 : 0) }, effects: [{ type: "announce", kind: "correct", firstTry }] };
}

function wrong(s, id) {
  const attempts = s.attempts + 1;
  if (attempts < 2) return { state: { ...s, attempts, picked: [...s.picked, id], pressed: [] }, effects: [{ type: "announce", kind: "wrong", id }] };
  const q = s.questions[s.index];
  return { state: { ...s, attempts, picked: [...s.picked, id], pressed: [], phase: "revealed" }, effects: [{ type: "announce", kind: "reveal", id: q.kind === "choice" ? q.answer : "played" }] };
}

/**
 * reduceCheck(state, action) -> { state, effects }. Actions: ANSWER { id } (a choice), NOTE_ON { midi } (a question to
 * play: the pitch classes count in any octave and order; one outside the answer is a wrong try), NOTE_OFF (ignored),
 * NEXT (the next question, or the end), RESTART. Effects: announce { kind: correct | wrong | reveal }, record
 * { correct, total } once, when the last question is passed (`correct` counts first tries).
 */
export function reduceCheck(s, action) {
  const q = s.questions[s.index];
  switch (action.type) {
    case "ANSWER":
      if (s.phase !== "asking" || q.kind !== "choice" || !q.options.some((o) => o.id === action.id) || s.picked.includes(action.id)) return { state: s, effects: [] };
      return action.id === q.answer ? right(s) : wrong(s, action.id);
    case "NOTE_ON": {
      if (s.phase !== "asking" || q.kind !== "play") return { state: s, effects: [] };
      if (!q.classes.includes(pc(action.midi))) return wrong(s, "played");
      const pressed = [...s.pressed, action.midi];
      return q.classes.every((c) => pressed.some((m) => pc(m) === c)) ? right(s) : { state: { ...s, pressed }, effects: [] };
    }
    case "NEXT": {
      if (s.phase !== "answered" && s.phase !== "revealed") return { state: s, effects: [] };
      if (s.index + 1 < s.questions.length) return { state: { ...s, index: s.index + 1, phase: "asking", attempts: 0, picked: [], pressed: [] }, effects: [] };
      return { state: { ...s, phase: "done" }, effects: [{ type: "record", correct: s.correct, total: s.questions.length }] };
    }
    case "RESTART":
      return { state: initCheck(s.id), effects: [] };
    default:
      return { state: s, effects: [] };
  }
}
