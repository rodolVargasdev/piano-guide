// The continuous practice session: the routine and then the song, three clean runs in a row per item, a mistake starts
// the run over without stopping, help after five unclean runs, ear items answered by playing back, until turned off.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EAR_QUESTIONS, HELP_AFTER, MASTER, initCoach, itemBpm, reduceCoach, routineBlocks, routineItems, songItems } from "../../src/practice/coach.js";
import { emptyPracticeProgress } from "../../src/practice/progress.js";
import { initEar } from "../../src/practice/ear.js";
import { chordSemitones } from "../../src/theory/drills.js";

const gymnopedie = JSON.parse(readFileSync(new URL("../../songs/satie-gymnopedie-1.json", import.meta.url), "utf8"));
const ode = JSON.parse(readFileSync(new URL("../../songs/ode-to-joy.json", import.meta.url), "utf8"));

// Plays one run of the current item as written: each step's keys down, then up, except keys the next step holds.
function playItem(s, { wrongAt = -1 } = {}) {
  const effects = [];
  const send = (type, midi) => {
    const r = reduceCoach(s, { type, midi });
    s = r.state;
    effects.push(...r.effects);
  };
  const steps = s.items[s.index].steps;
  const down = new Set();
  steps.forEach((step, i) => {
    if (wrongAt >= 0 && i > wrongAt) return;
    if (i === wrongAt) {
      send("NOTE_ON", 21);
      send("NOTE_OFF", 21);
      return;
    }
    for (const k of step.keys) if (down.has(k.midi)) (send("NOTE_OFF", k.midi), down.delete(k.midi));
    for (const k of step.keys) (send("NOTE_ON", k.midi), down.add(k.midi));
    const keep = new Set(steps[i + 1]?.hold ?? []);
    for (const m of [...down]) if (!keep.has(m)) (send("NOTE_OFF", m), down.delete(m));
  });
  return { s, effects };
}

test("today's routine becomes five items in order, the four runs with steps and a tempo, the ear block last", () => {
  const items = routineItems(emptyPracticeProgress(), "2026-12-17");
  assert.deepEqual(items.map((i) => i.block), ["warmup", "scale", "hands", "chords", "ear"]);
  assert.deepEqual(items.map((i) => i.kind), ["run", "run", "run", "run", "ear"]);
  for (const i of items.slice(0, 4)) assert.ok(i.steps.length > 0 && i.bpm >= 30, i.block);
  assert.equal(items[2].exercise, "hands-hold");
});

test("a song becomes one item per Learn stage: right hand slow first, from the saved phrase on", () => {
  const all = songItems(gymnopedie, "beginner", 0);
  assert.ok(all.length > 10);
  assert.deepEqual(all[0].stage, { scope: "phrase", phrase: 0, hand: "L", tempo: "slow" }, "the opening bars are the left hand alone");
  assert.deepEqual(all.filter((i) => i.stage.phrase === 2 && i.stage.scope === "phrase").map((i) => `${i.stage.hand} ${i.stage.tempo}`), ["R slow", "L slow", "T slow", "T full"]);
  const later = songItems(gymnopedie, "beginner", 3);
  assert.equal(later[0].stage.phrase, 3);
  assert.ok(later.length < all.length);
  assert.ok(all.every((i) => i.steps.every((st) => st.keys.length > 0)));
});

test("Start says what to do and starts the first run; nothing waits for a button", () => {
  const s = initCoach({ items: songItems(ode, "beginner") });
  const r = reduceCoach(s, { type: "START" });
  assert.equal(r.state.phase, "playing");
  assert.deepEqual(r.effects.map((e) => e.type), ["speak", "speak", "metronome"]);
  assert.deepEqual(r.effects[1], { type: "speak", kind: "intro", index: 0 });
  assert.equal(r.state.run.index, 0);
});

test("three clean runs in a row master an item and the session moves on by itself, saying how many are left", () => {
  let s = reduceCoach(initCoach({ items: songItems(ode, "beginner") }), { type: "START" }).state;
  let r = playItem(s);
  assert.deepEqual(r.effects.filter((e) => e.type === "speak"), [{ type: "speak", kind: "good", left: 2 }]);
  assert.equal(r.s.index, 0);
  assert.equal(r.s.run.index, 0, "the run starts over at once");
  r = playItem(r.s);
  r = playItem(r.s);
  assert.equal(r.s.index, 1, "mastered: the next stage");
  assert.equal(r.s.results[0], "mastered");
  assert.ok(r.effects.some((e) => e.type === "speak" && e.kind === "mastered"));
  assert.ok(r.effects.some((e) => e.type === "speak" && e.kind === "intro" && e.index === 1));
  assert.equal(MASTER, 3);
});

test("a mistake never stops the session: the run starts over and the count goes back to zero", () => {
  let s = reduceCoach(initCoach({ items: songItems(ode, "beginner") }), { type: "START" }).state;
  s = playItem(s).s;
  s = playItem(s).s;
  const r = playItem(s, { wrongAt: 2 });
  assert.ok(r.effects.some((e) => e.type === "announce" && e.kind === "restart" && e.reason === "wrong"));
  assert.ok(r.effects.some((e) => e.type === "speak" && e.kind === "again"));
  assert.equal(r.s.streak, 0);
  assert.equal(r.s.index, 0);
  assert.equal(r.s.phase, "playing");
});

test("a wrong key in the middle restarts the run on that press: no need to play to the end of an attempt that cannot count", () => {
  let s = reduceCoach(initCoach({ items: songItems(ode, "beginner") }), { type: "START" }).state;
  const steps = s.items[0].steps;
  for (const k of steps[0].keys) s = reduceCoach(reduceCoach(s, { type: "NOTE_ON", midi: k.midi }).state, { type: "NOTE_OFF", midi: k.midi }).state;
  assert.equal(s.run.index, 1);
  const r = reduceCoach(s, { type: "NOTE_ON", midi: 21 });
  assert.equal(r.state.run.index, 0, "the run is already back at step 1");
  assert.equal(r.state.misses, 1);
  const restart = r.effects.find((e) => e.type === "announce");
  assert.deepEqual(restart, { type: "announce", kind: "restart", reason: "wrong", midi: 21, keys: steps[1].keys.map((k) => k.midi), step: 2, total: steps.length });
  assert.ok(r.effects.some((e) => e.type === "speak" && e.kind === "again"));
  assert.deepEqual(r.state.mistake, { reason: "wrong", midi: 21, keys: steps[1].keys.map((k) => k.midi), step: 2, total: steps.length });
});

test("after five unclean runs in a row the session offers help once; Slower lowers the tempo by 10 and starts over", () => {
  let s = reduceCoach(initCoach({ items: songItems(ode, "beginner") }), { type: "START" }).state;
  const kinds = [];
  for (let i = 0; i < HELP_AFTER + 1; i += 1) {
    const r = playItem(s, { wrongAt: 0 });
    s = r.s;
    kinds.push(r.effects.filter((e) => e.type === "speak").map((e) => e.kind).join());
  }
  assert.deepEqual(kinds, ["again", "again", "again", "again", "offer", "again"]);
  assert.equal(s.offer, true);
  const before = itemBpm(s);
  const r = reduceCoach(s, { type: "SLOWER" });
  assert.equal(itemBpm(r.state), before - 10);
  assert.deepEqual(r.effects, [{ type: "metronome", on: true, bpm: before - 10 }]);
  assert.equal(r.state.offer, false);
});

test("the hands item fails a run when the held key is let go, like the exercise page", () => {
  const items = routineItems(emptyPracticeProgress(), "2026-12-17");
  let s = reduceCoach(initCoach({ items }), { type: "START" }).state;
  s = reduceCoach(s, { type: "SKIP" }).state;
  s = reduceCoach(s, { type: "SKIP" }).state;
  assert.equal(s.items[s.index].block, "hands");
  const step0 = s.items[s.index].steps[0].keys.map((k) => k.midi);
  for (const m of step0) s = reduceCoach(s, { type: "NOTE_ON", midi: m }).state;
  const held = s.items[s.index].steps[1].hold[0];
  const r = reduceCoach(s, { type: "NOTE_OFF", midi: held });
  assert.deepEqual([r.effects[0].kind, r.effects[0].reason, r.effects[0].midi], ["restart", "released", held]);
  assert.equal(r.state.run.index, 0, "the attempt starts over at once");
  assert.equal(r.state.misses, 1);
});

test("an ear item plays the question, a played-back answer counts, and after five answers it moves on", () => {
  const items = routineItems(emptyPracticeProgress(), "2026-12-17");
  let s = reduceCoach(initCoach({ items, seed: 7 }), { type: "START" }).state;
  for (let i = 0; i < 4; i += 1) s = reduceCoach(s, { type: "SKIP" }).state;
  assert.equal(s.items[s.index].kind, "ear");
  for (let q = 0; q < EAR_QUESTIONS; q += 1) {
    const question = s.ear.question;
    const midis = s.ear.kind === "chord" ? chordSemitones(question.answer).map((x) => question.root + x) : question.notes.map((n) => n.midi);
    let r;
    for (const m of [...new Set(midis)]) {
      r = reduceCoach(s, { type: "NOTE_ON", midi: m });
      s = r.state;
    }
    assert.ok(r.effects.some((e) => e.type === "later" && e.action.type === "EAR_NEXT"), `question ${q}`);
    r = reduceCoach(s, { type: "EAR_NEXT" });
    s = r.state;
  }
  assert.equal(s.phase, "ended", "the ear block was the last item");
  assert.equal(s.results[4], "mastered");
  assert.ok(initEar({ kind: "interval" }));
});

test("Stop ends the session at any moment and reports what was done; the routine blocks are recorded from it", () => {
  const items = routineItems(emptyPracticeProgress(), "2026-12-17");
  let s = reduceCoach(initCoach({ items }), { type: "START" }).state;
  for (let i = 0; i < 3; i += 1) s = playItem(s).s;
  const r = reduceCoach(s, { type: "STOP" });
  assert.equal(r.state.phase, "ended");
  assert.deepEqual(r.state.results, ["mastered", "stopped", "pending", "pending", "pending"]);
  assert.deepEqual(r.effects.at(-1), { type: "finish", results: r.state.results });
  assert.deepEqual(routineBlocks(items, r.state.results).map((b) => b.status), ["done", "skipped", "skipped", "skipped", "skipped"]);
  assert.deepEqual(reduceCoach(r.state, { type: "NOTE_ON", midi: 60 }).effects, [], "nothing after the end");
});

test("presses before Start and Listen while playing restart the run without counting", () => {
  const s0 = initCoach({ items: songItems(ode, "beginner") });
  assert.deepEqual(reduceCoach(s0, { type: "NOTE_ON", midi: 64 }).effects, []);
  let s = reduceCoach(s0, { type: "START" }).state;
  s = reduceCoach(s, { type: "NOTE_ON", midi: s.items[0].steps[0].keys[0].midi }).state;
  const r = reduceCoach(s, { type: "LISTEN" });
  assert.equal(r.state.run.index, 0);
  assert.equal(r.effects[0].type, "listen");
});
