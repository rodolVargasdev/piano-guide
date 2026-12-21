// The music theory of an exercise, generated from the steps and the key: what it is, its notes with their degrees, the
// rule behind it, and where the hands rest before the first key.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handPosition, theoryOf } from "../../src/practice/theory.js";
import { generateExercise } from "../../src/practice/catalog.js";

const made = (id, options) => generateExercise(id, options).steps;

test("a major scale: its seven notes with degrees, the tone and semitone pattern measured on the keys, and its key signature", () => {
  const th = theoryOf("scale-major", { key: "G", hand: "R" }, made("scale-major", { key: "G", hand: "R", octaves: 1, direction: "up" }));
  assert.equal(th.kind, "scale");
  assert.deepEqual(th.notes.map((n) => `${n.pitch} ${n.degree}`), ["G4 1", "A4 2", "B4 3", "C5 4", "D5 5", "E5 6", "F#5 7"]);
  assert.deepEqual(th.pattern, ["T", "T", "S", "T", "T", "T", "S"]);
  assert.deepEqual(th.signature, { count: 1, kind: "sharp", letters: ["F"] });
  const c = theoryOf("scale-major", { key: "C", hand: "R" }, made("scale-major", { key: "C", hand: "R", octaves: 1, direction: "up" }));
  assert.deepEqual(c.signature, { count: 0, kind: null, letters: [] });
});

test("five fingers: degrees 1 to 5, and the third tells major (4 semitones) from minor (3)", () => {
  const major = theoryOf("five-finger", { key: "C", quality: "major", hand: "R" }, made("five-finger", { key: "C", hand: "R", quality: "major", direction: "up" }));
  assert.equal(major.kind, "fiveFinger");
  assert.deepEqual(major.notes.map((n) => n.degree), [1, 2, 3, 4, 5]);
  assert.deepEqual([major.quality, major.third], ["major", 4]);
  const minor = theoryOf("five-finger", { key: "C", quality: "minor", hand: "R" }, made("five-finger", { key: "C", hand: "R", quality: "minor", direction: "up" }));
  assert.deepEqual([minor.quality, minor.third, minor.notes[2].pitch], ["minor", 3, "Eb4"]);
});

test("a triad and an arpeggio: root, third and fifth", () => {
  const tr = theoryOf("triads", { key: "F", quality: "major", hand: "R" }, made("triads", { key: "F", hand: "R", quality: "major" }));
  assert.equal(tr.kind, "triad");
  assert.deepEqual(tr.chord, { root: "F", third: "A", fifth: "C", quality: "major" });
  const ar = theoryOf("arpeggios", { key: "A", quality: "minor", hand: "R" }, made("arpeggios", { key: "A", hand: "R", quality: "minor", octaves: 1, direction: "up" }));
  assert.equal(ar.kind, "arpeggio");
  assert.deepEqual(ar.chord, { root: "A", third: "C", fifth: "E", quality: "minor" });
});

test("a progression: each chord with its numeral, its name and its function (rest, away, tension)", () => {
  const th = theoryOf("cadence-i-iv-v-i", { key: "C", hand: "T" }, made("cadence-i-iv-v-i", { key: "C", hand: "T" }));
  assert.equal(th.kind, "progression");
  assert.deepEqual(th.chords.map((c) => `${c.numeral} ${c.symbol} ${c.fn}`), ["I C tonic", "IV F subdominant", "V G dominant", "I C tonic"]);
  const pop = theoryOf("progression-i-vi-iv-v", { key: "G", hand: "T" }, made("progression-i-vi-iv-v", { key: "G", hand: "T" }));
  assert.deepEqual(pop.chords.map((c) => `${c.numeral} ${c.symbol} ${c.fn}`), ["I G tonic", "vi Em tonic", "IV C subdominant", "V D dominant"]);
});

test("a hand-independence level points to its lesson concepts; the routine and ear drills have no panel", () => {
  const th = theoryOf("hands-hold", { key: "C" }, made("hands-hold", { key: "C" }));
  assert.equal(th.kind, "level");
  assert.ok(th.concepts.length >= 1 && th.concepts.every((c) => c.title && c.text));
  assert.equal(theoryOf("routine", {}, []), null);
  assert.equal(theoryOf("ear-intervals", {}, []), null);
});

test("hand position: the fingers of each hand over their keys before the first move, until a finger is used again", () => {
  const scale = handPosition(made("scale-major", { key: "C", hand: "R", octaves: 1, direction: "up" }));
  assert.deepEqual(scale.map((p) => `${p.hand}${p.finger} ${p.pitch}`), ["R1 C4", "R2 D4", "R3 E4"], "the thumb passes under after E: the position ends there");
  const five = handPosition(made("five-finger", { key: "C", hand: "L", quality: "major", direction: "up" }));
  assert.deepEqual(five.map((p) => `${p.hand}${p.finger} ${p.pitch}`), ["L5 C3", "L4 D3", "L3 E3", "L2 F3", "L1 G3"]);
  const both = handPosition(made("scale-major", { key: "C", hand: "T", octaves: 1, direction: "up" }));
  assert.deepEqual([...new Set(both.map((p) => p.hand))], ["L", "R"], "left hand first, then right");
  assert.deepEqual(handPosition([]), []);
});
