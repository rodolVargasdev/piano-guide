// The theory of each hand-independence level: the short lesson (concept, score excerpt, keyboard) and the check of 2 or
// 3 questions, answered by playing on the piano or by picking an option.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LESSONS, initCheck, lessonOf, lessonScore, reduceCheck } from "../../src/practice/lessons.js";
import { HAND_LEVELS, handSteps } from "../../src/practice/hands.js";
import { STRINGS } from "../../src/i18n/strings.js";
import { triad } from "../../src/theory/triads.js";
import { majorScale } from "../../src/theory/scales.js";
import { ticksPerBar } from "../../src/core/timing.js";

const pc = (midi) => ((midi % 12) + 12) % 12;

test("every level has a lesson with two concepts and a check of two or three questions, all texts in both languages", () => {
  assert.deepEqual(LESSONS.map((l) => l.id), HAND_LEVELS.map((l) => l.id));
  for (const lesson of LESSONS) {
    assert.equal(lesson.concepts.length, 2, lesson.id);
    assert.ok(lesson.questions.length >= 2 && lesson.questions.length <= 3, lesson.id);
    const keys = [...lesson.concepts.flatMap((c) => [c.title, c.text]), ...lesson.questions.flatMap((q) => [q.prompt, ...(q.options ?? []).map((o) => o.label)])];
    for (const key of keys) for (const lang of ["en", "es"]) assert.ok(STRINGS[key]?.[lang]?.trim(), `${key} (${lang})`);
  }
  assert.equal(LESSONS.filter((l) => l.questions.some((q) => q.kind === "play")).length, 3, "three levels ask something to play; rhythm is asked by choice, since time is not measured");
});

test("each question is either a choice with its answer among the options or a set of pitch classes to play", () => {
  for (const lesson of LESSONS) {
    for (const q of lesson.questions) {
      if (q.kind === "choice") assert.ok(q.options.some((o) => o.id === q.answer), `${lesson.id} ${q.id}`);
      else assert.ok(q.kind === "play" && q.classes.length >= 1 && q.classes.every((c) => c >= 0 && c < 12), `${lesson.id} ${q.id}`);
    }
  }
});

test("the answers to play come from the theory, not typed by hand: G and F lines, the seventh of C, IV and V of C", () => {
  const byId = (lessonId, qid) => lessonOf(lessonId).questions.find((q) => q.id === qid);
  assert.deepEqual(byId("hands-hold", "treble").classes, [pc(67)], "second line of the treble clef is G4");
  assert.deepEqual(byId("hands-hold", "bass").classes, [pc(53)], "fourth line of the bass clef is F3");
  assert.deepEqual(byId("hands-motion", "seventh").classes, [pc(majorScale("C").notes[6].midi)]);
  assert.deepEqual(byId("hands-accomp", "four").classes, triad("F", "major", 0, "R").notes.map((n) => pc(n.midi)).sort((a, b) => a - b));
  assert.deepEqual(byId("hands-accomp", "five").classes, triad("G", "major", 0, "R").notes.map((n) => pc(n.midi)).sort((a, b) => a - b));
});

test("a question that shows a note on the staff carries it as a one-note score", () => {
  const q = lessonOf("hands-hold").questions.find((x) => x.id === "treble");
  assert.deepEqual(q.score, [{ pitch: "G4", hand: "R" }]);
  const tl = lessonScore(q.score);
  assert.equal(tl.notes.length, 1);
  assert.equal(tl.notes[0].midi, 67);
  assert.equal(tl.notation, "engraved", "no note name on the staff: it would give the answer away");
  assert.equal(lessonScore("hands-hold").notation, "labelled", "the lesson names its notes, which is what it teaches");
});

test("the lesson score is the level's exercise in C with real durations: a held whole note under four quarters", () => {
  const tl = lessonScore("hands-hold");
  const left = tl.notes.filter((n) => n.hand === "L");
  const right = tl.notes.filter((n) => n.hand === "R");
  assert.deepEqual(left.slice(0, 2).map((n) => [n.tick, n.dur]), [[0, 1920], [1920, 1920]]);
  assert.deepEqual(right.slice(0, 4).map((n) => [n.tick, n.dur]), [[0, 480], [480, 480], [960, 480], [1440, 480]]);
  assert.equal(tl.lengthTicks % ticksPerBar(tl.meter), 0, "whole bars");
  assert.equal(tl.notes.length, handSteps("hands-hold", { key: "C" }).reduce((n, s) => n + s.keys.length, 0));
});

test("level 3 score: left quarters held through the and, right eighths", () => {
  const tl = lessonScore("hands-rhythm");
  assert.deepEqual(tl.notes.filter((n) => n.hand === "L").slice(0, 2).map((n) => [n.tick, n.dur]), [[0, 480], [480, 480]]);
  assert.deepEqual(tl.notes.filter((n) => n.hand === "R").slice(0, 3).map((n) => [n.tick, n.dur]), [[0, 240], [240, 240], [480, 240]]);
});

test("a choice: the right option says correct at once; a wrong one says try again, the second wrong one reveals", () => {
  let s = initCheck("hands-rhythm");
  let r = reduceCheck(s, { type: "ANSWER", id: "4" });
  assert.deepEqual(r.effects, [{ type: "announce", kind: "correct", firstTry: true }]);
  assert.equal(r.state.phase, "answered");
  s = reduceCheck(r.state, { type: "NEXT" }).state;
  r = reduceCheck(s, { type: "ANSWER", id: "1" });
  assert.deepEqual(r.effects, [{ type: "announce", kind: "wrong", id: "1" }]);
  r = reduceCheck(r.state, { type: "ANSWER", id: "4" });
  assert.deepEqual(r.effects, [{ type: "announce", kind: "reveal", id: "2" }]);
  assert.equal(r.state.phase, "revealed");
});

test("a question to play: the notes count in any octave and order; a note outside the answer is a wrong try", () => {
  let s = initCheck("hands-accomp");
  let r = reduceCheck(s, { type: "NOTE_ON", midi: 53 });
  assert.equal(r.effects.length, 0, "F alone is not yet the chord");
  r = reduceCheck(r.state, { type: "NOTE_ON", midi: 72 });
  r = reduceCheck(r.state, { type: "NOTE_ON", midi: 69 });
  assert.deepEqual(r.effects, [{ type: "announce", kind: "correct", firstTry: true }]);
  s = reduceCheck(r.state, { type: "NEXT" }).state;
  r = reduceCheck(s, { type: "NOTE_ON", midi: 61 });
  assert.deepEqual(r.effects, [{ type: "announce", kind: "wrong", id: "played" }]);
  assert.deepEqual(r.state.pressed, [], "a wrong note clears what was played");
});

test("the check ends after the last question with the number correct on the first try, and reports it once", () => {
  let s = initCheck("hands-hold");
  s = reduceCheck(s, { type: "NOTE_ON", midi: 55 }).state; // G: right
  s = reduceCheck(s, { type: "NEXT" }).state;
  s = reduceCheck(s, { type: "NOTE_ON", midi: 64 }).state; // E: wrong
  s = reduceCheck(s, { type: "NOTE_ON", midi: 41 }).state; // F: right on the second try
  s = reduceCheck(s, { type: "NEXT" }).state;
  s = reduceCheck(s, { type: "ANSWER", id: "2" }).state;
  const end = reduceCheck(s, { type: "NEXT" });
  assert.equal(end.state.phase, "done");
  assert.deepEqual(end.effects, [{ type: "record", correct: 2, total: 3 }]);
  assert.deepEqual(reduceCheck(end.state, { type: "NEXT" }).effects, [], "nothing after the end");
  const again = reduceCheck(end.state, { type: "RESTART" }).state;
  assert.deepEqual([again.index, again.phase, again.correct], [0, "asking", 0]);
});

test("presses outside a question to play, picks on a question to play and a second pick of the same option are ignored", () => {
  let s = initCheck("hands-hold");
  assert.deepEqual(reduceCheck(s, { type: "ANSWER", id: "2" }).effects, [], "the first question is played, not picked");
  s = reduceCheck(s, { type: "NOTE_ON", midi: 67 }).state;
  assert.deepEqual(reduceCheck(s, { type: "NOTE_ON", midi: 60 }).effects, [], "answered: presses do nothing");
  assert.equal(lessonOf("nope"), null);
  assert.equal(initCheck("nope"), null);
});

test("the best check score of each level is saved with the progress and survives a reload; bad values are dropped", async () => {
  const { emptyPracticeProgress, readPracticeProgress, writePracticeProgress, withCheck, checkOf, PRACTICE_KEY } = await import("../../src/practice/progress.js");
  const data = {};
  const storage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
  let p = withCheck(emptyPracticeProgress(), "hands-hold", 2);
  p = withCheck(p, "hands-hold", 1);
  assert.equal(checkOf(p, "hands-hold"), 2, "the best score stays");
  p = withCheck(p, "hands-hold", 3);
  writePracticeProgress(storage, p);
  assert.equal(checkOf(readPracticeProgress(storage), "hands-hold"), 3);
  assert.equal(checkOf(readPracticeProgress(storage), "hands-motion"), null, "never checked");
  data[PRACTICE_KEY] = JSON.stringify({ v: 1, checks: { "hands-hold": 99, "BAD ID": 1, "hands-motion": "x", "hands-rhythm": 2 } });
  const read = readPracticeProgress(storage);
  assert.deepEqual(read.checks, { "hands-rhythm": 2 });
  assert.equal(withCheck(read, "hands-rhythm", -1), read, "unusable input returns the same progress");
});
