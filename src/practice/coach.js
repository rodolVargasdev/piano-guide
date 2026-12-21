// The practice session ("Start practice"): one continuous session that walks the day's routine and then the song being
// learned, without pauses, until the learner turns it off. Each item says what to play; a run is repeated on the piano
// until it is clean three times in a row, a mistake never stops the session (the run starts over at once and the count
// goes back to zero), and after five unclean runs in a row it offers a slower tempo or to hear the item. Then it moves
// on by itself. Ear items ask by sound and are answered by playing back. Pure: no DOM, no audio, no storage, no strings
// (the view turns `speak` effects into words in the learner's language).
import { resolveLevel } from "../core/timeline.js";
import { clampBpm } from "../core/practice.js";
import { buildPlan, stageBpm } from "../learn/stages.js";
import { derivePhrases } from "../learn/phrases.js";
import { deriveSteps } from "../learn/steps.js";
import { generateExercise } from "./catalog.js";
import { initEar, reduceEar } from "./ear.js";
import { buildRoutine } from "./routine.js";
import { heldKeys, mistakeOf, runReduce, startRun } from "./runner.js";

/** Clean runs in a row that master an item, unclean runs in a row before the session offers help, ear answers per item. */
export const MASTER = 3;
export const HELP_AFTER = 5;
export const EAR_QUESTIONS = 5;

const bestTempo = (progress, id, key) => progress?.exercises?.[id]?.[key]?.bestTempo ?? 0;

/**
 * routineItems(progress, isoDate, { earGrown }) -> the items of today's routine: one run item per run block (its steps
 * generated from the catalog, at the learner's best clean tempo for that key or the first tempo of the card) and one ear
 * item. `block` keeps the routine block so the day can be recorded.
 */
export function routineItems(progress, isoDate) {
  const routine = buildRoutine(progress, isoDate);
  if (!routine) return [];
  return routine.blocks.map((block) => {
    if (block.id === "ear") return { kind: "ear", block: block.id, exercise: block.exercise, key: null };
    const made = generateExercise(block.exercise, block.options);
    const best = bestTempo(progress, block.exercise, block.key);
    return { kind: "run", block: block.id, exercise: block.exercise, key: block.key, options: made.options, steps: made.steps, bpm: clampBpm(best > 0 ? best : made.exercise.tempoSteps[0]) };
  });
}

/**
 * songItems(song, levelId, fromPhrase) -> one run item per stage of the Learn plan of the song (right hand slow, left
 * hand slow, both slow, both at tempo, phrase by phrase, then the sections and the whole song), from the first stage of
 * `fromPhrase` on. Each item carries its steps and the stage tempo.
 */
export function songItems(song, levelId, fromPhrase = 0) {
  const timeline = resolveLevel(song, levelId);
  const phrases = derivePhrases(timeline);
  const plan = buildPlan(timeline, phrases);
  const first = Math.max(0, plan.findIndex((u) => u.phraseIndex >= fromPhrase));
  return plan.slice(first).flatMap((stage) => {
    const span = { id: stage.id, startTick: stage.startTick, endTick: stage.endTick };
    const steps = deriveSteps(timeline, span, stage.hand, { key: timeline.key }).map((s) => ({ keys: s.keys }));
    if (steps.length === 0) return [];
    return [{ kind: "run", block: "song", songId: song.id, title: song.title, levelId, stage: { scope: stage.scope, phrase: stage.phraseIndex, hand: stage.hand, tempo: stage.tempo }, steps, bpm: stageBpm(timeline, stage) }];
  });
}

const firstItemState = (s) => {
  const item = s.items[s.index];
  if (!item) return { ...s, phase: "ended", run: null, ear: null };
  if (item.kind === "ear") return { ...s, run: null, ear: initEar({ kind: item.exercise === "ear-chords" ? "chord" : "interval", seed: s.seed + s.index }), answered: 0 };
  return { ...s, run: startRun(item.steps), ear: null };
};

/** A session over these items, not started yet: initCoach({ items, seed }) -> state (phase "ready"). */
export function initCoach({ items, seed = 1 }) {
  return { items, index: 0, phase: items.length ? "ready" : "ended", mistake: null, streak: 0, misses: 0, offer: false, seed, run: null, ear: null, answered: 0, results: items.map(() => "pending"), slower: {} };
}

/** The tempo of the current item, lowered by "Slower" steps of 10 BPM (never under 30). */
export function itemBpm(s) {
  const item = s.items[s.index];
  return item?.bpm ? Math.max(30, item.bpm - 10 * (s.slower[s.index] ?? 0)) : 0;
}

// The effects that open the current item: say what to do, and play the ear question.
function opening(s) {
  const item = s.items[s.index];
  if (!item) return [{ type: "speak", kind: "done" }, { type: "metronome", on: false }, { type: "finish", results: s.results }];
  const effects = [{ type: "speak", kind: "intro", index: s.index }, { type: "metronome", on: item.kind === "run", bpm: itemBpm(s) }];
  if (item.kind === "ear") effects.push({ type: "play", notes: s.ear.question.notes });
  return effects;
}

// The current item is done (mastered or skipped): record it and open the next one.
function advance(s, result) {
  const item = s.items[s.index];
  const results = s.results.map((r, i) => (i === s.index ? result : r));
  const next = firstItemState({ ...s, index: s.index + 1, streak: 0, misses: 0, offer: false, mistake: null, results });
  const record = item.kind === "run" && result === "mastered" ? [{ type: "mastered", item, bpm: itemBpm(s) }] : [];
  return { state: next, effects: [...record, { type: "speak", kind: result === "mastered" ? "mastered" : "skipped" }, ...opening(next)] };
}

// A run reached its last step, or a mistake ended it: count it, and start the same item again (the keys still down
// count only after a release) or move on.
function runEnded(s, run, effectsSoFar) {
  const held = heldKeys(run);
  const item = s.items[s.index];
  const record = { type: "record", item, bpm: itemBpm(s), clean: run.clean };
  if (run.clean) {
    const streak = s.streak + 1;
    if (streak >= MASTER) {
      const r = advance({ ...s, streak }, "mastered");
      return { state: r.state, effects: [...effectsSoFar, record, ...r.effects] };
    }
    return { state: { ...s, streak, misses: 0, mistake: null, run: startRun(item.steps, { held }) }, effects: [...effectsSoFar, record, { type: "speak", kind: "good", left: MASTER - streak }] };
  }
  const misses = s.misses + 1;
  const offer = misses >= HELP_AFTER;
  return {
    state: { ...s, streak: 0, misses, offer, run: startRun(item.steps, { held }) },
    effects: [...effectsSoFar, record, { type: "speak", kind: offer && !s.offer ? "offer" : "again" }],
  };
}

/**
 * reduceCoach(state, action) -> { state, effects }. Actions: START, NOTE_ON { midi }, NOTE_OFF { midi }, SKIP, SLOWER,
 * LISTEN, EAR_NEXT, STOP. Effects: speak { kind: intro | good | again | offer | mastered | skipped | done | stopped,
 * index?, left? }, metronome { on, bpm }, play { notes }, listen { item, bpm }, announce { kind, midi?, keys? } (the
 * feedback of one press), record { item, bpm, clean } (every finished run of a routine item), mastered { item, bpm },
 * later { action, ms } (the view dispatches the action after ms), finish { results }.
 */
export function reduceCoach(s, action) {
  if (s.phase === "ended") return { state: s, effects: [] };
  const item = s.items[s.index];
  switch (action.type) {
    case "START": {
      if (s.phase !== "ready") return { state: s, effects: [] };
      const next = firstItemState({ ...s, phase: "playing" });
      return { state: next, effects: [{ type: "speak", kind: "start" }, ...opening(next)] };
    }
    case "NOTE_ON":
    case "NOTE_OFF": {
      if (s.phase !== "playing") return { state: s, effects: [] };
      if (item.kind === "ear") {
        if (action.type === "NOTE_OFF") return { state: s, effects: [] };
        const r = reduceEar(s.ear, { type: "NOTE_ON", midi: action.midi });
        const said = r.effects.find((e) => e.type === "announce");
        if (!said) return { state: { ...s, ear: r.state }, effects: [] };
        if (said.kind === "wrong") return { state: { ...s, ear: r.state }, effects: [{ type: "announce", kind: "wrong", midi: action.midi }] };
        const answered = s.answered + 1;
        const ms = said.kind === "correct" ? 900 : 1800;
        return { state: { ...s, ear: r.state, answered }, effects: [{ type: "announce", kind: said.kind === "correct" ? "correct" : "reveal" }, { type: "later", action: { type: "EAR_NEXT" }, ms }] };
      }
      const stepBefore = s.run.steps[s.run.index];
      const { run, outcome, finished, released = [] } = runReduce(s.run, { type: action.type === "NOTE_ON" ? "on" : "off", midi: action.midi });
      if (outcome === "ignored") return { state: { ...s, run }, effects: [] };
      // A mistake ends the attempt on that press: counted as an unclean run, and the run starts again at step 1.
      const mistake = mistakeOf(run, { outcome, midi: action.midi, released });
      if (mistake) return runEnded({ ...s, mistake }, { ...run, clean: false }, [{ type: "announce", kind: "restart", ...mistake }]);
      const said = [{ type: "announce", kind: outcome, midi: action.midi, keys: stepBefore.keys.map((k) => k.midi) }];
      if (!finished) return { state: { ...s, run }, effects: said };
      return runEnded({ ...s, mistake: null }, run, said);
    }
    case "EAR_NEXT": {
      if (s.phase !== "playing" || item?.kind !== "ear") return { state: s, effects: [] };
      if (s.answered >= EAR_QUESTIONS) return advance(s, "mastered");
      const r = reduceEar(s.ear, { type: "NEXT" });
      return { state: { ...s, ear: r.state }, effects: r.effects.filter((e) => e.type === "play") };
    }
    case "SKIP":
      return s.phase === "playing" ? advance(s, "skipped") : { state: s, effects: [] };
    case "SLOWER": {
      if (s.phase !== "playing" || item.kind !== "run" || itemBpm(s) <= 30) return { state: s, effects: [] };
      const next = { ...s, slower: { ...s.slower, [s.index]: (s.slower[s.index] ?? 0) + 1 }, offer: false, misses: 0, run: startRun(item.steps) };
      return { state: next, effects: [{ type: "metronome", on: true, bpm: itemBpm(next) }] };
    }
    case "LISTEN": {
      if (s.phase !== "playing") return { state: s, effects: [] };
      if (item.kind === "ear") return { state: s, effects: [{ type: "play", notes: s.ear.question.notes }] };
      return { state: { ...s, offer: false, misses: 0, run: startRun(item.steps) }, effects: [{ type: "listen", item, bpm: itemBpm(s) }] };
    }
    case "STOP": {
      const results = s.results.map((r, i) => (i === s.index && r === "pending" && s.phase === "playing" ? "stopped" : r));
      return { state: { ...s, phase: "ended", results, run: null }, effects: [{ type: "metronome", on: false }, { type: "speak", kind: "stopped" }, { type: "finish", results }] };
    }
    default:
      return { state: s, effects: [] };
  }
}

/** The routine blocks of a finished session as recordRoutine takes them: mastered blocks are done, the rest skipped. */
export function routineBlocks(items, results) {
  return items.flatMap((item, i) => (item.block && item.block !== "song" ? [{ id: item.block, key: item.key, status: results[i] === "mastered" ? "done" : "skipped" }] : []));
}
