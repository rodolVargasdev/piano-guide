// Sustained keys in a run (hand independence): a step may name keys that must stay down while it is played. The run
// checks the order of the keys and that the sustained keys are not let go; it still keeps no clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runReduce, startRun } from "../../src/practice/runner.js";

const k = (midi, hand = "R") => ({ midi, pitch: String(midi), finger: 1, hand });
const on = (run, midi) => runReduce(run, { type: "on", midi });
const off = (run, midi) => runReduce(run, { type: "off", midi });

// Left C3 struck with the right C4, then held while the right plays D4 and E4.
const HELD = [
  { keys: [k(48, "L"), k(60)] },
  { keys: [k(62)], hold: [48] },
  { keys: [k(64)], hold: [48] },
];

test("holding the left key while the right hand moves gives a clean run", () => {
  let r = { run: startRun(HELD) };
  r = on(r.run, 48);
  r = on(r.run, 60);
  assert.equal(r.outcome, "correct");
  r = off(r.run, 60);
  r = on(r.run, 62);
  assert.equal(r.outcome, "correct");
  r = off(r.run, 62);
  r = on(r.run, 64);
  assert.equal(r.outcome, "correct");
  assert.equal(r.finished, true);
  assert.equal(r.run.clean, true);
  assert.equal(r.run.wrong, 0);
});

test("letting go of the sustained key during its step is reported as released and makes the run unclean", () => {
  let r = { run: startRun(HELD) };
  for (const m of [48, 60]) r = on(r.run, m);
  r = off(r.run, 60);
  const released = off(r.run, 48);
  assert.equal(released.outcome, "released");
  assert.equal(released.run.clean, false);
  assert.equal(released.run.wrong, 1);
  assert.equal(released.run.index, 1, "the step stays");
});

test("after a release the step waits for the sustained key again; pressing it back is not a wrong key", () => {
  let r = { run: startRun(HELD) };
  for (const m of [48, 60]) r = on(r.run, m);
  r = off(r.run, 60);
  r = off(r.run, 48);
  r = on(r.run, 62);
  assert.equal(r.outcome, "progress", "D4 is right but C3 is not down");
  assert.equal(r.run.index, 1);
  const back = on(r.run, 48);
  assert.equal(back.outcome, "correct", "pressing C3 again completes the step");
  assert.equal(back.run.index, 2);
  assert.equal(back.run.wrong, 1, "pressing the sustained key back adds no wrong key");
});

test("a sustained key already up when its step begins counts as released once", () => {
  let r = { run: startRun(HELD) };
  r = on(r.run, 48);
  r = off(r.run, 48);
  const step = on(r.run, 60);
  assert.equal(step.outcome, "correct");
  assert.equal(step.run.index, 1);
  assert.deepEqual(step.released, [48]);
  assert.equal(step.run.clean, false);
  assert.equal(step.run.wrong, 1);
});

test("a key that is not sustained in the step can be released freely, as before", () => {
  let r = { run: startRun(HELD) };
  for (const m of [48, 60]) r = on(r.run, m);
  const free = off(r.run, 60);
  assert.equal(free.outcome, "ignored");
  assert.equal(free.run.clean, true);
});

test("a step without hold behaves exactly as before: releases never count", () => {
  const steps = [{ keys: [k(60)] }, { keys: [k(62)] }];
  let r = on(startRun(steps), 60);
  r = off(r.run, 60);
  r = on(r.run, 62);
  assert.equal(r.finished, true);
  assert.equal(r.run.clean, true);
  assert.equal(r.released, undefined);
});

test("the sustained key struck again in a later step must be released and pressed anew, as any held key", () => {
  const steps = [{ keys: [k(48, "L"), k(60)] }, { keys: [k(62)], hold: [48] }, { keys: [k(48, "L"), k(64)] }];
  let r = { run: startRun(steps) };
  for (const m of [48, 60, 62]) r = on(r.run, m);
  assert.equal(r.run.index, 2);
  r = on(r.run, 64);
  assert.equal(r.outcome, "progress", "C3 still down from before does not count as the new strike");
  r = off(r.run, 48);
  assert.equal(r.outcome, "ignored", "no hold in this step: releasing is free");
  r = on(r.run, 48);
  assert.equal(r.finished, true);
  assert.equal(r.run.clean, true);
});
