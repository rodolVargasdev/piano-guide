// The hand-independence levels inside the practice section: the catalog group, the unlock rule read from progress, the
// session announcing a released key, and what the screen says (count, held key, the choices of each level).
import { test } from "node:test";
import assert from "node:assert/strict";
import { EXERCISES, exercisesIn, generateExercise } from "../../src/practice/catalog.js";
import { UNLOCK, levelOpen } from "../../src/practice/hands.js";
import { emptyPracticeProgress, recordRun } from "../../src/practice/progress.js";
import { initSession, reduceSession } from "../../src/practice/session.js";
import { choiceModel, screenModel } from "../../src/ui/practice-screen.js";
import { createI18n } from "../../src/i18n/i18n.js";
import { STRINGS } from "../../src/i18n/strings.js";

const i18nIn = (lang) => createI18n({ table: STRINGS, navigatorLanguage: lang, warn: (k) => assert.fail(`missing string ${k}`) });
const runs = (progress, id, list) => list.reduce((p, [key, bpm, clean]) => recordRun(p, { exerciseId: id, key, bpm, clean, date: "2026-12-16" }), progress);

test("the hands group holds the four levels in order, each a keyed run with slow tempo steps", () => {
  assert.deepEqual(exercisesIn("hands").map((e) => e.id), ["hands-hold", "hands-motion", "hands-rhythm", "hands-accomp"]);
  for (const e of exercisesIn("hands")) {
    assert.equal(e.kind, "run");
    assert.equal(e.keyed, true);
    assert.deepEqual(e.tempoSteps, [40, 50, 60, 72]);
  }
});

test("a level generates its steps through the catalog, with the sustained keys", () => {
  const made = generateExercise("hands-hold", { key: "G" });
  assert.equal(made.options.lead, "R");
  assert.equal(made.options.figure, "whole");
  assert.ok(made.steps.some((s) => s.hold?.length === 1));
  assert.equal(generateExercise("hands-rhythm", { key: "D", eighths: "L" }).options.eighths, "L");
});

test("level 1 is always open; the next opens after 3 clean runs of the one before with a best clean tempo of 50 or more", () => {
  assert.deepEqual(UNLOCK, { runs: 3, tempo: 50 });
  let p = emptyPracticeProgress();
  assert.equal(levelOpen(p, "hands-hold"), true);
  assert.equal(levelOpen(p, "hands-motion"), false);
  p = runs(p, "hands-hold", [["C", 50, true], ["C", 50, true]]);
  assert.equal(levelOpen(p, "hands-motion"), false, "two clean runs are not enough");
  p = runs(p, "hands-hold", [["G", 40, true]]);
  assert.equal(levelOpen(p, "hands-motion"), true, "three clean runs over any keys, best tempo 50");
  assert.equal(levelOpen(p, "hands-rhythm"), false, "level 3 needs level 2");
});

test("clean runs that never reached 50 BPM do not open the next level, and unclean runs never count", () => {
  let p = runs(emptyPracticeProgress(), "hands-hold", [["C", 40, true], ["C", 40, true], ["C", 40, true], ["C", 72, false]]);
  assert.equal(levelOpen(p, "hands-motion"), false);
  p = runs(p, "hands-hold", [["C", 50, true]]);
  assert.equal(levelOpen(p, "hands-motion"), true);
  assert.equal(levelOpen(p, "five-finger"), true, "an exercise outside the levels is never locked");
});

test("letting go of the held key during a run ends the attempt: recorded as not clean, started again at step 1", () => {
  let s = initSession({ exerciseId: "hands-hold", options: { key: "C" } });
  s = reduceSession(s, { type: "START" }).state;
  for (const midi of [48, 60]) s = reduceSession(s, { type: "NOTE_ON", midi }).state;
  s = reduceSession(s, { type: "NOTE_OFF", midi: 60 }).state;
  const r = reduceSession(s, { type: "NOTE_OFF", midi: 48 });
  assert.deepEqual(r.effects, [
    { type: "record", exerciseId: "hands-hold", key: "C", hand: undefined, bpm: s.bpm, clean: false },
    { type: "announce", kind: "restart", reason: "released", midi: 48, keys: [48], step: 2, total: s.steps.length },
  ]);
  assert.equal(r.state.run.index, 0);
});

test("a held key already up when its step begins ends the attempt on the press that began the step", () => {
  let s = initSession({ exerciseId: "hands-hold", options: { key: "C" } });
  s = reduceSession(s, { type: "START" }).state;
  s = reduceSession(s, { type: "NOTE_ON", midi: 48 }).state;
  s = reduceSession(s, { type: "NOTE_OFF", midi: 48 }).state;
  const r = reduceSession(s, { type: "NOTE_ON", midi: 60 });
  assert.deepEqual(r.effects.at(-1), { type: "announce", kind: "restart", reason: "released", midi: 48, keys: [48], step: 2, total: s.steps.length });
  assert.equal(r.state.run.index, 0);
});

test("the screen names the held key that was let go, and says to keep it down while a hold step is current", () => {
  const i18n = i18nIn("en");
  let s = initSession({ exerciseId: "hands-hold", options: { key: "C" } });
  s = reduceSession(s, { type: "START" }).state;
  for (const midi of [48, 60]) s = reduceSession(s, { type: "NOTE_ON", midi }).state;
  const lifted = reduceSession(reduceSession(s, { type: "NOTE_OFF", midi: 60 }).state, { type: "NOTE_OFF", midi: 48 }).state;
  const m = screenModel(lifted, { i18n });
  assert.equal(m.chip.kind, "restart");
  assert.equal(m.chip.detail, "Note 2 of 9: you let go of C (Do); keep it down.");
  assert.equal(screenModel(s, { i18n }).sub, "Keep the held key down.");
  assert.equal(screenModel(s, { i18n: i18nIn("es") }).sub, "Mantenga abajo la tecla sostenida.");
});

test("level 3 counts each step aloud: 1, and, 2, and, in the learner's language", () => {
  let s = initSession({ exerciseId: "hands-rhythm", options: { key: "C" } });
  s = reduceSession(s, { type: "START" }).state;
  assert.equal(screenModel(s, { i18n: i18nIn("en") }).sub, "Count: 1");
  for (const midi of [48, 60]) s = reduceSession(s, { type: "NOTE_ON", midi }).state;
  assert.equal(screenModel(s, { i18n: i18nIn("en") }).sub, "Count: 1 and | Keep the held key down.");
  assert.equal(screenModel(s, { i18n: i18nIn("es") }).sub, "Cuente: 1 y | Mantenga abajo la tecla sostenida.");
});

test("every level offers its own choices with labels in both languages", () => {
  for (const lang of ["en", "es"]) {
    for (const e of exercisesIn("hands")) {
      const s = initSession({ exerciseId: e.id, options: { key: "C" } });
      const rows = choiceModel(s, { i18n: i18nIn(lang) });
      assert.deepEqual(rows.map((r) => r.name), Object.keys(e.choices), `${e.id} ${lang}`);
      for (const r of rows) for (const v of r.values) assert.ok(v.label && !v.label.includes("."), `${e.id} ${r.name} ${v.value} ${lang}`);
    }
  }
  const es = choiceModel(initSession({ exerciseId: "hands-motion", options: { key: "C" } }), { i18n: i18nIn("es") });
  assert.deepEqual(es[0].values.map((v) => v.label), ["Contrario", "Paralelo"]);
  const hold = choiceModel(initSession({ exerciseId: "hands-hold", options: { key: "C" } }), { i18n: i18nIn("es") });
  assert.deepEqual(hold[0].values.map((v) => v.label), ["Izquierda sostiene, derecha se mueve", "Derecha sostiene, izquierda se mueve"]);
});

test("the other exercises keep their place in the list", () => {
  assert.deepEqual(EXERCISES.filter((e) => e.group !== "hands").map((e) => e.id), ["five-finger", "scale-major", "triads", "arpeggios", "cadence-i-iv-v-i", "progression-i-vi-iv-v", "progression-i-v-vi-iv", "ear-intervals", "ear-chords", "routine"]);
});
