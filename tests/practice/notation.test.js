// The notation of an exercise: the steps on a treble and bass staff (key signature, accidentals only where the key
// does not give them, ledger lines) with the state of each step, and the next steps as falling bars over their keys.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RAIN_ROWS, WINDOW, notationModel, rainModel, staffWindow } from "../../src/practice/notation.js";
import { generateExercise } from "../../src/practice/catalog.js";

const scale = (key, hand = "R") => generateExercise("scale-major", { key, hand, octaves: 1, direction: "up" }).steps;

test("the C major scale, right hand: eight steps on the treble staff from C4 (one ledger line below) up to C5, no accidentals", () => {
  const m = notationModel(scale("C"), { key: { tonic: "C", mode: "major" }, index: 0 });
  assert.equal(m.steps.length, 8);
  assert.deepEqual(m.steps.map((s) => s.heads[0].clef), Array(8).fill("treble"));
  assert.deepEqual(m.steps.map((s) => s.heads[0].pos), [-2, -1, 0, 1, 2, 3, 4, 5]);
  assert.deepEqual(m.steps[0].heads[0].ledgers, [-2]);
  assert.equal(m.steps.some((s) => s.heads.some((h) => h.accidental)), false);
  assert.deepEqual(m.signature.treble, []);
});

test("G major has one sharp in the signature, so F sharp is written without its own sharp; an F natural would need one", () => {
  const m = notationModel(scale("G"), { key: { tonic: "G", mode: "major" }, index: 0 });
  assert.deepEqual(m.signature.treble.map((a) => a.letter), ["F"]);
  assert.equal(m.signature.kind, "sharp");
  assert.equal(m.steps[6].heads[0].accidental, null, "F#5 comes from the key");
  const odd = notationModel([{ keys: [{ midi: 65, pitch: "F5", hand: "R" }] }], { key: { tonic: "G", mode: "major" } });
  assert.equal(odd.steps[0].heads[0].accidental, "natural");
  const sharpInC = notationModel([{ keys: [{ midi: 61, pitch: "C#4", hand: "R" }] }], { key: { tonic: "C", mode: "major" } });
  assert.equal(sharpInC.steps[0].heads[0].accidental, "sharp");
});

test("the left hand goes on the bass staff; a step with both hands has a head on each staff", () => {
  const left = notationModel(scale("C", "L"), { key: { tonic: "C", mode: "major" } });
  assert.equal(left.steps[0].heads[0].clef, "bass");
  assert.equal(left.steps[0].heads[0].pos, 3, "C3 is the second space of the bass staff, counted from the bottom line G2");
  const both = notationModel(scale("C", "T"), { key: { tonic: "C", mode: "major" } });
  assert.deepEqual(both.steps[0].heads.map((h) => h.clef).sort(), ["bass", "treble"]);
});

test("each step has a state: played before the current one, current, then next; a failed step is marked failed", () => {
  const m = notationModel(scale("C"), { key: { tonic: "C", mode: "major" }, index: 3 });
  assert.deepEqual(m.steps.map((s) => s.state), ["played", "played", "played", "current", "next", "next", "next", "next"]);
  const f = notationModel(scale("C"), { key: { tonic: "C", mode: "major" }, index: 0, failedStep: 5 });
  assert.equal(f.steps[4].state, "failed", "step numbers count from 1");
  assert.equal(f.steps[0].state, "current");
  const passed = notationModel(scale("C"), { key: { tonic: "C", mode: "major" }, index: 6, failedStep: 5 });
  assert.equal(passed.steps[4].state, "played", "once the new attempt plays it right, it is no longer red");
  const done = notationModel(scale("C"), { key: { tonic: "C", mode: "major" }, index: 8 });
  assert.ok(done.steps.every((s) => s.state === "played"));
});

test("a long exercise shows a window of steps that keeps the current one in view and moves page by page", () => {
  assert.deepEqual(staffWindow(8, 0), { from: 0, to: 8 });
  assert.deepEqual(staffWindow(40, 0), { from: 0, to: WINDOW });
  assert.deepEqual(staffWindow(40, WINDOW - 3), { from: 0, to: WINDOW }, "the page turns two steps before its end, so the next notes are always in view");
  const page = staffWindow(40, WINDOW + 2);
  assert.ok(page.from <= WINDOW + 2 && WINDOW + 2 < page.to);
  assert.equal(page.to - page.from, WINDOW);
  assert.deepEqual(staffWindow(40, 39).to, 40);
});

test("the falling notes: the current step lands on its keys (row 0), the next ones above it, in key units over the region", () => {
  const steps = scale("C");
  const r = rainModel(steps, { index: 2, region: { low: 59, high: 74 } });
  assert.equal(r.rows, RAIN_ROWS);
  const current = r.bars.filter((b) => b.row === 0);
  assert.deepEqual(current.map((b) => b.midi), [64]);
  assert.equal(current[0].x, 3, "B3 is the first white key (x 0), so E4 is at x 3");
  assert.deepEqual(r.bars.filter((b) => b.row === 1).map((b) => b.midi), [65]);
  assert.ok(r.bars.every((b) => b.row < RAIN_ROWS));
  assert.ok(r.bars.every((b) => b.hand === "R"));
  assert.equal(r.width, 10, "B3 to D5 is ten white keys");
  const held = rainModel([{ keys: [{ midi: 60, hand: "L" }] }, { keys: [{ midi: 64, hand: "R" }], hold: [60] }], { index: 1, region: { low: 59, high: 74 } });
  assert.ok(held.bars.some((b) => b.midi === 60 && b.row === 0 && b.held), "a key to keep down still shows on its key");
  assert.deepEqual(rainModel(steps, { index: 8, region: { low: 59, high: 74 } }).bars, [], "nothing falls once the run is done");
});
