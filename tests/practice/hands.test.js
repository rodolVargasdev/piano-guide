// The four hand-independence levels, generated from music theory: their steps, the keys each hand sustains, and the
// invariants every key and every choice must keep (a sustained key was struck before, no key is in both hands at once).
import { test } from "node:test";
import assert from "node:assert/strict";
import { HAND_LEVELS, handSteps, stepProblems } from "../../src/practice/hands.js";
import { TONICS } from "../../src/theory/keys.js";
import { runReduce, startRun } from "../../src/practice/runner.js";

const midis = (step) => step.keys.map((k) => k.midi);
const handOf = (step, hand) => step.keys.filter((k) => k.hand === hand).map((k) => k.midi);

// Every combination of the choices of a level.
function combos(choices) {
  return Object.entries(choices).reduce((acc, [name, values]) => acc.flatMap((o) => values.map((v) => ({ ...o, [name]: v }))), [{}]);
}

test("there are four levels in order: hold, motion, rhythm, accompaniment", () => {
  assert.deepEqual(HAND_LEVELS.map((l) => l.id), ["hands-hold", "hands-motion", "hands-rhythm", "hands-accomp"]);
  assert.deepEqual(HAND_LEVELS.map((l) => l.level), [1, 2, 3, 4]);
});

test("level 1 in C: the left hand holds C3 as a whole note while the right plays the five-finger pattern in quarters", () => {
  const steps = handSteps("hands-hold", { key: "C", lead: "R", figure: "whole" });
  assert.deepEqual(steps.map(midis), [[48, 60], [62], [64], [65], [48, 67], [65], [64], [62], [48, 60]]);
  assert.deepEqual(steps.map((s) => s.hold ?? []), [[], [48], [48], [48], [], [48], [48], [48], []]);
  assert.deepEqual(steps[0].keys.map((k) => k.finger), [5, 1], "left little finger on C3, right thumb on C4");
});

test("level 1 with half notes strikes the held key every two beats", () => {
  const steps = handSteps("hands-hold", { key: "C", lead: "R", figure: "half" });
  assert.deepEqual(steps.map((s) => handOf(s, "L")), [[48], [], [48], [], [48], [], [48], [], [48]]);
});

test("level 1 the other way round: the right hand holds C4 while the left moves", () => {
  const steps = handSteps("hands-hold", { key: "C", lead: "L", figure: "whole" });
  assert.deepEqual(steps.map((s) => handOf(s, "R")), [[60], [], [], [], [60], [], [], [], [60]]);
  assert.deepEqual(steps.map((s) => handOf(s, "L")), [[48], [50], [52], [53], [55], [53], [52], [50], [48]]);
  assert.deepEqual(steps[1].hold, [60]);
});

test("level 2 contrary motion in C: the right goes up from C4 while the left goes down, same finger in both hands", () => {
  const steps = handSteps("hands-motion", { key: "C", motion: "contrary", range: "five" });
  assert.deepEqual(steps.slice(0, 5).map((s) => handOf(s, "R")), [[60], [62], [64], [65], [67]]);
  assert.deepEqual(steps.slice(0, 5).map((s) => handOf(s, "L")), [[48], [47], [45], [43], [41]]);
  for (const s of steps) {
    const [l, r] = [s.keys.find((k) => k.hand === "L"), s.keys.find((k) => k.hand === "R")];
    assert.equal(l.finger, r.finger, "mirror fingering");
  }
  assert.equal(steps.length, 9, "up and back");
});

test("level 2 parallel motion in C: both hands go up together an octave apart", () => {
  const steps = handSteps("hands-motion", { key: "C", motion: "parallel", range: "five" });
  assert.deepEqual(steps.slice(0, 5).map(midis), [[48, 60], [50, 62], [52, 64], [53, 65], [55, 67]]);
});

test("level 2 over an octave: the major scale in contrary motion starts on the tonic in both hands", () => {
  const steps = handSteps("hands-motion", { key: "G", motion: "contrary", range: "octave" });
  assert.equal(steps.length, 15);
  assert.deepEqual(steps[0].keys.map((k) => k.pitch), ["G3", "G4"], "the left an octave under the right");
  assert.equal(handOf(steps[7], "R")[0] - handOf(steps[0], "R")[0], 12, "the right reaches the octave");
  assert.equal(handOf(steps[0], "L")[0] - handOf(steps[7], "L")[0], 12, "the left goes down an octave");
});

test("level 3 in C: the left plays quarters and holds each through the next right-hand eighth, counted 1 and 2 and", () => {
  const steps = handSteps("hands-rhythm", { key: "C", eighths: "R" });
  assert.equal(steps.length, 17, "two bars of eighths and the final note");
  assert.deepEqual(steps.slice(0, 4).map(midis), [[48, 60], [62], [52, 64], [65]]);
  assert.deepEqual(steps.slice(0, 4).map((s) => s.hold ?? []), [[], [48], [], [52]]);
  assert.deepEqual(steps.slice(0, 4).map((s) => s.count), [{ beat: 1, and: false }, { beat: 1, and: true }, { beat: 2, and: false }, { beat: 2, and: true }]);
  assert.deepEqual(steps.slice(8, 10).map((s) => s.count), [{ beat: 1, and: false }, { beat: 1, and: true }], "the count starts again in the second bar");
});

test("level 3 the other way round: the right plays quarters while the left plays eighths", () => {
  const steps = handSteps("hands-rhythm", { key: "C", eighths: "L" });
  assert.deepEqual(steps.slice(0, 2).map((s) => handOf(s, "R")), [[60], []]);
  assert.deepEqual(steps[1].hold, [60]);
  assert.equal(handOf(steps[1], "L").length, 1);
});

test("level 4 Alberti in C: root, fifth, third, fifth in the left under a quarter-note melody that the right holds", () => {
  const steps = handSteps("hands-accomp", { key: "C", style: "alberti" });
  const left = steps.slice(0, 8).map((s) => handOf(s, "L")[0]);
  const [root, third, fifth] = [left[0], left[2], left[1]];
  assert.deepEqual([third - root, fifth - root], [4, 7], "a C major triad");
  assert.deepEqual(left, [root, fifth, third, fifth, root, fifth, third, fifth]);
  assert.deepEqual(steps.slice(0, 2).map((s) => handOf(s, "R").length), [1, 0]);
  assert.deepEqual(steps[1].hold, handOf(steps[0], "R"));
  assert.deepEqual([...new Set(steps.slice(0, 32).map((s) => s.label))], ["C", "F", "G"], "I IV V I, one bar each");
});

test("level 4 chords in C: the left holds the triad for the bar while the right plays four quarters", () => {
  const steps = handSteps("hands-accomp", { key: "C", style: "chords" });
  assert.equal(handOf(steps[0], "L").length, 3);
  assert.deepEqual(steps[1].hold, handOf(steps[0], "L"));
  assert.deepEqual(steps.slice(0, 4).map((s) => handOf(s, "R").length), [1, 1, 1, 1]);
  assert.equal(handOf(steps[4], "L").length, 3, "the next chord is struck on the next bar");
});

test("every level, key and choice keeps the invariants", () => {
  for (const level of HAND_LEVELS) {
    for (const key of TONICS) {
      for (const choice of combos(level.choices)) {
        const steps = handSteps(level.id, { key, ...choice });
        const where = `${level.id} ${key} ${JSON.stringify(choice)}`;
        assert.ok(Array.isArray(steps) && steps.length > 0, where);
        assert.deepEqual(stepProblems(steps), [], where);
      }
    }
  }
});

test("the invariant check names each broken rule (counter-proof)", () => {
  const k = (midi, hand, finger = 1) => ({ midi, pitch: String(midi), finger, hand });
  const bad = [
    { keys: [k(60, "R"), k(60, "R")] },
    { keys: [k(62, "R")], hold: [50] },
    { keys: [k(64, "R"), k(48, "L")] },
    { keys: [k(65, "R")] },
    { keys: [k(67, "R")], hold: [48] },
    { keys: [k(70, "L"), k(60, "R")] },
    { keys: [k(72, "R", 6)] },
    { keys: [] },
  ];
  assert.deepEqual(stepProblems(bad), [
    "step 0: a key twice",
    "step 1: 50 sustained but never struck",
    "step 4: 48 not held since it was struck",
    "step 5: the hands cross",
    "step 6: a key without finger or pitch",
    "step 7: empty",
  ]);
});

test("an unknown level or key gives null", () => {
  assert.equal(handSteps("hands-nope", { key: "C" }), null);
  assert.equal(handSteps("hands-hold", { key: "H" }), null);
});

// Plays the steps as a pianist would: before a step, lift the keys it strikes again; press its keys; after it, lift
// every key the next step does not sustain. `early` lifts the sustained keys right after striking them.
function perform(steps, { early = false } = {}) {
  let run = startRun(steps);
  const down = new Set();
  const send = (type, midi) => {
    run = runReduce(run, { type, midi }).run;
    if (type === "on") down.add(midi);
    else down.delete(midi);
  };
  steps.forEach((s, i) => {
    for (const k of s.keys) if (down.has(k.midi)) send("off", k.midi);
    for (const k of s.keys) send("on", k.midi);
    const keep = new Set(early ? [] : (steps[i + 1]?.hold ?? []));
    for (const midi of [...down]) if (!keep.has(midi)) send("off", midi);
  });
  return run;
}

test("played as written, every level gives a clean run in every key; lifting the sustained keys early does not", () => {
  for (const level of HAND_LEVELS) {
    for (const key of TONICS) {
      for (const choice of combos(level.choices)) {
        const steps = handSteps(level.id, { key, ...choice });
        const where = `${level.id} ${key} ${JSON.stringify(choice)}`;
        const run = perform(steps);
        assert.equal(run.done, true, where);
        assert.equal(run.clean, true, where);
        if (steps.some((s) => s.hold?.length)) assert.equal(perform(steps, { early: true }).clean, false, `${where}: early release not caught`);
      }
    }
  }
});
