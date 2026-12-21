// The run of one practice exercise as a pure reducer over note events: a generated sequence becomes steps for
// the same matcher Learn uses (the keys of a step count in any order, a wrong key clears the step but never moves
// the run), and the run remembers whether it stayed clean. Tempo is a pacing aid (A1): "clean at tempo T" means no
// wrong key while the metronome was at T; timing is never measured. No DOM, no audio.
import { BPM_MAX, BPM_MIN, clampBpm } from "../core/practice.js";
import { instructionFor } from "../learn/instructions.js";
import { matchEvent, startStep } from "../learn/matcher.js";

/** Scales and arpeggios are learned right hand, then left hand, then both together. */
export const STAGES = Object.freeze(["R", "L", "T"]);

/** The hand stage after `hand` ("R" then "L" then "T"), or null after the last one. */
export function nextStage(hand) {
  const at = STAGES.indexOf(hand);
  return at === -1 ? null : (STAGES[at + 1] ?? null);
}

/**
 * Joins the steps of two hands into hands-together steps: step i holds the keys of the right hand step i and of the
 * left hand step i (lowest first), so a hands-together step expects the keys of both hands. A hand that runs out
 * of steps first just stops adding keys.
 */
export function mergeHands(right, left) {
  const n = Math.max(right.length, left.length);
  return Array.from({ length: n }, (_, i) => ({ keys: [...(left[i]?.keys ?? []), ...(right[i]?.keys ?? [])].sort((a, b) => a.midi - b.midi) }));
}

const midisOf = (step) => step.keys.map((k) => k.midi);

/**
 * startRun(steps, { held }) -> run { steps, index, matcher, down, clean, wrong, done }. `steps` is [{ keys: [{ midi, pitch,
 * finger, hand }], hold? }]; `held` are the keys already down when the run starts (they count only after being released).
 * `hold` (hand independence) lists the MIDI keys struck in an earlier step that must stay down while this step is played;
 * `down` is the set of keys pressed since the run started and not released yet. An empty sequence is a run that is already done.
 */
export function startRun(steps, { held = [] } = {}) {
  return { steps, index: 0, matcher: steps.length ? startStep(midisOf(steps[0]), held) : null, down: new Set(), clean: true, wrong: 0, done: steps.length === 0 };
}

const holdOf = (step) => step?.hold ?? [];
const withKey = (set, midi, add) => {
  const next = new Set(set);
  if (add) next.add(midi);
  else next.delete(midi);
  return next;
};

// The step is complete: move to the next one, or finish. The keys still down must be released before they count in the
// next step; a key the next step sustains that is already up was let go too early, so it counts as one wrong key.
function advance(run, m) {
  const index = run.index + 1;
  if (index >= run.steps.length) return { run: { ...run, matcher: m, index, done: true }, outcome: "correct", finished: true };
  const missing = holdOf(run.steps[index]).filter((midi) => !run.down.has(midi));
  const matcher = startStep(midisOf(run.steps[index]), [...new Set([...m.down, ...m.held, ...run.down])]);
  const next = { ...run, index, matcher, clean: run.clean && missing.length === 0, wrong: run.wrong + missing.length };
  return missing.length ? { run: next, outcome: "correct", finished: false, released: missing } : { run: next, outcome: "correct", finished: false };
}

const holdsDown = (run) => holdOf(run.steps[run.index]).every((midi) => run.down.has(midi));

/**
 * runReduce(run, { type: "on" | "off", midi }) -> { run, outcome, finished, released? }.
 * Outcomes: "progress" (an expected key of a chord, a sustained key pressed back, or the keys of the step are all in but
 * a sustained key is up), "correct" (the step is complete: the next one is already active, or the run is done), "wrong"
 * and "octave" (an unexpected key: the step stays, the accumulation is cleared and the run will be recorded as not
 * clean), "released" (a key this step sustains was let go: the step stays and the run is not clean), "ignored" (a free
 * release, a key held from before, an auto-repeat, or any event after the run is done). `finished` is true on the event
 * that completes the last step; `released` lists the sustained keys already up when the next step began.
 */
export function runReduce(run, event) {
  if (run.done) return { run, outcome: "ignored", finished: false };
  const holding = holdOf(run.steps[run.index]).includes(event.midi);
  const wasDown = run.down.has(event.midi);
  const tracked = { ...run, down: withKey(run.down, event.midi, event.type === "on") };
  if (holding && event.type === "on") {
    if (wasDown) return { run, outcome: "ignored", finished: false };
    return tracked.matcher.satisfied && holdsDown(tracked) ? advance(tracked, tracked.matcher) : { run: tracked, outcome: "progress", finished: false };
  }
  const { m, outcome } = matchEvent(tracked.matcher, event);
  if (holding && event.type === "off" && wasDown) return { run: { ...tracked, matcher: m, clean: false, wrong: run.wrong + 1 }, outcome: "released", finished: false };
  if (outcome === "satisfied") return holdsDown(tracked) ? advance(tracked, m) : { run: { ...tracked, matcher: m }, outcome: "progress", finished: false };
  if (outcome === "wrong" || outcome === "octave") return { run: { ...tracked, matcher: m, clean: false, wrong: run.wrong + 1 }, outcome, finished: false };
  return { run: { ...tracked, matcher: m }, outcome, finished: false };
}

/**
 * mistakeOf(run, { outcome, midi, released }) -> { reason, midi, keys, step, total } or null: the mistake that ends an
 * attempt (a wrong key, the right note in another octave, a sustained key let go, now or when the next step began).
 * `run` is the run runReduce returned; `keys` are the keys that were expected (the step, or the key to keep down) and
 * `step` counts from 1. A practice attempt cannot be clean after one, so the pages start it again on that press.
 */
export function mistakeOf(run, { outcome, midi, released = [] }) {
  const total = run.steps.length;
  if (outcome === "wrong" || outcome === "octave") return { reason: outcome, midi, keys: midisOf(run.steps[run.index]), step: run.index + 1, total };
  if (outcome === "released") return { reason: "released", midi, keys: [midi], step: run.index + 1, total };
  if (released.length > 0) return { reason: "released", midi: released[0], keys: [released[0]], step: run.index + 1, total };
  return null;
}

/** The keys still down in a run (pressed during it or held from before): a new attempt counts them only after a release. */
export function heldKeys(run) {
  return [...new Set([...run.down, ...(run.matcher?.held ?? [])])];
}

/** A new attempt of the same steps from step 1. */
export function restartRun(run) {
  return startRun(run.steps, { held: heldKeys(run) });
}

/** The instruction of a step as { key, params } for `renderInstruction`: one hand names it, two hands say both. */
export function stepInstruction(step) {
  const hands = [...new Set(step.keys.map((k) => k.hand))];
  return instructionFor({ keys: step.keys, hand: hands.length === 1 ? hands[0] : "T", shift: false, position: null });
}

/**
 * nextTempo(steps, current, clean) -> { bpm, top }: the tempo to suggest for the next run. After a clean run it is
 * the next tempo step above `current` (60 with steps 50 60 72 88 gives 72); it never goes past the last step, and
 * at or beyond the last step it stays where it is with `top: true` ("top tempo of this card"). An unclean run stays
 * at `current`. Tempos are kept inside the engine bounds of 20 to 240.
 */
export function nextTempo(steps, current, clean) {
  const list = [...steps].filter((s) => s >= BPM_MIN && s <= BPM_MAX).sort((a, b) => a - b);
  const bpm = clampBpm(current);
  if (!clean || list.length === 0) return { bpm, top: false };
  const next = list.find((s) => s > bpm);
  return next === undefined ? { bpm, top: true } : { bpm: next, top: false };
}
