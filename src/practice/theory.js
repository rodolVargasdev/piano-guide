// The music theory of a run exercise, generated from its steps and its key (no stored text): what kind of exercise it
// is, its notes with their scale degrees, the rule behind it (the tone and semitone pattern of a scale, the third that
// makes a chord major or minor, the function of each chord of a progression) and the hand position before the first
// key. Plain data: the screen decides how to say it. Pure: no DOM.
import { parsePitch } from "../core/pitch.js";
import { keySignature } from "../score/layout.js";
import { PROGRESSIONS, progression } from "../theory/progressions.js";
import { triad } from "../theory/triads.js";
import { lessonOf } from "./lessons.js";

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const spelled = (pitch) => pitch.replace(/-?\d+$/, "");
const PROGRESSION_OF = { "cadence-i-iv-v-i": "I-IV-V-I", "progression-i-vi-iv-v": "I-vi-IV-V", "progression-i-v-vi-iv": "I-V-vi-IV" };
// Tonic chords rest, subdominant chords move away, the dominant pulls back to the tonic.
const FUNCTION_OF = { I: "tonic", iii: "tonic", vi: "tonic", ii: "subdominant", IV: "subdominant", V: "dominant" };

const keysOf = (steps) => steps.flatMap((s) => s.keys);

// The notes of a line in the order they first appear, one per letter (the octave of the tonic is not a new note),
// each with its degree counted from `tonic`.
function degreesOf(steps, tonic) {
  const seen = new Set();
  const start = LETTERS.indexOf(tonic[0]);
  const out = [];
  for (const k of keysOf(steps)) {
    const p = parsePitch(k.pitch);
    if (!p || seen.has(p.letter)) continue;
    seen.add(p.letter);
    out.push({ pitch: k.pitch, midi: k.midi, degree: ((LETTERS.indexOf(p.letter) - start + 7) % 7) + 1 });
  }
  return out;
}

// Tones (2 semitones) and semitones between the first eight notes of the line going up.
function patternOf(steps) {
  const up = [...new Set(keysOf(steps).filter((k) => k.hand !== "L").map((k) => k.midi))].sort((a, b) => a - b).slice(0, 8);
  return up.slice(1).map((m, i) => (m - up[i] === 2 ? "T" : m - up[i] === 1 ? "S" : String(m - up[i])));
}

function chordOf(key, quality) {
  const notes = triad(key, quality, 0, "R")?.notes ?? [];
  if (notes.length < 3) return null;
  return { root: spelled(notes[0].pitch), third: spelled(notes[1].pitch), fifth: spelled(notes[2].pitch), quality };
}

/**
 * theoryOf(exerciseId, options, steps) -> the theory of a run exercise, or null for the routine and the ear drills.
 * Kinds: scale { notes, pattern, signature }, fiveFinger { notes, quality, third }, triad and arpeggio { chord },
 * progression { chords: [{ numeral, symbol, fn }] }, level { concepts } (the lesson of a hand-independence level).
 */
export function theoryOf(exerciseId, options = {}, steps = []) {
  const key = options.key ?? "C";
  if (exerciseId === "scale-major") {
    const sig = keySignature({ tonic: key, mode: "major" });
    return { kind: "scale", key, notes: degreesOf(steps, key), pattern: patternOf(steps), signature: { count: sig.treble.length, kind: sig.kind, letters: sig.treble.map((a) => a.letter) } };
  }
  if (exerciseId === "five-finger") {
    const notes = degreesOf(steps, key);
    return { kind: "fiveFinger", key, notes, quality: options.quality ?? "major", third: notes.length >= 3 ? notes[2].midi - notes[0].midi : null };
  }
  if (exerciseId === "triads" || exerciseId === "arpeggios") return { kind: exerciseId === "triads" ? "triad" : "arpeggio", key, chord: chordOf(key, options.quality ?? "major") };
  if (PROGRESSION_OF[exerciseId]) {
    const p = progression(key, PROGRESSIONS[PROGRESSION_OF[exerciseId]]);
    return p ? { kind: "progression", key, chords: p.chords.map((c) => ({ numeral: c.numeral, symbol: c.symbol, fn: FUNCTION_OF[c.numeral] ?? "tonic" })) } : null;
  }
  const lesson = lessonOf(exerciseId);
  if (lesson) return { kind: "level", key, concepts: lesson.concepts };
  return null;
}

/**
 * handPosition(steps) -> [{ hand, finger, midi, pitch }]: where the fingers of each hand rest before the first move.
 * For each hand the keys are read in the order they are played until a finger comes back (the thumb passing under,
 * or the same finger on another key): those first fingers are the starting position. Left hand first.
 */
export function handPosition(steps) {
  const out = [];
  for (const hand of ["L", "R"]) {
    const used = new Set();
    for (const k of keysOf(steps).filter((x) => x.hand === hand && x.finger)) {
      if (used.has(k.finger)) break;
      used.add(k.finger);
      out.push({ hand, finger: k.finger, midi: k.midi, pitch: k.pitch });
    }
  }
  return out;
}
