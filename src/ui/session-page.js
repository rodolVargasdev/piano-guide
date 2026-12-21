// The practice session screen (#/session): "Start practice" walks today's routine and then the song being learned, one
// item after another, without pauses, until the learner finishes it. It speaks every instruction and shows it, counts
// the clean runs in a row as three rings, shades the keys of the step (and the key to keep down) and moves on by itself.
// It owns no rule: the coach reducer decides what every press means and session-screen what to say; this file wires
// them to the keyboard, the three inputs, the audio engine, the voice and storage, and runs the effects.
import { keyMapFor } from "../input/computer-keys.js";
import { makeTimeline } from "../core/timeline.js";
import { learnRegion } from "../learn/region.js";
import { readProgress, withPosition, writeProgress } from "../learn/progress.js";
import { initCoach, itemBpm, reduceCoach, routineBlocks, routineItems, songItems } from "../practice/coach.js";
import { localIsoDate, readPracticeProgress, recordRoutine, recordRun, writePracticeProgress } from "../practice/progress.js";
import { listenPlan } from "../practice/session.js";
import { createSpeaker } from "../audio/speech.js";
import { canLearn, loadCatalog } from "./catalog.js";
import { el } from "./dom.js";
import { createLearnKeyboard } from "./learn-keyboard.js";
import { createNotationView } from "./notation-view.js";
import { createTheoryPanel, theoryText } from "./theory-panel.js";
import { handPosition, theoryOf } from "../practice/theory.js";
import { createPracticeInputs } from "./practice-inputs.js";
import { sentence, sessionModel } from "./session-screen.js";

const WHITE = new Set([0, 2, 4, 5, 7, 9, 11]);
const whiteBelow = (midi) => {
  let m = midi - 1;
  while (!WHITE.has(((m % 12) + 12) % 12)) m -= 1;
  return m;
};
const EAR_REGION = Object.freeze({ low: 48, high: 83 });

const safeStorage = (win) => {
  try {
    return win.localStorage;
  } catch {
    return undefined;
  }
};

/**
 * pickSong(entries, learnProgress) -> { song, levelId, phrase } of the song being learned: the one with the most recent
 * saved position (its level and phrase), else the first song that can be learned, from its first phrase. Null when no
 * song can be learned.
 */
export function pickSong(entries, learnProgress) {
  const ok = entries.filter((e) => e.status === "ok" && canLearn(e.song));
  if (ok.length === 0) return null;
  let best = null;
  for (const e of ok) {
    for (const [levelId, tonics] of Object.entries(learnProgress.songs?.[e.song.id] ?? {})) {
      if (!e.song.levels?.[levelId]) continue;
      for (const pos of Object.values(tonics)) if (!best || pos.updated > best.updated) best = { song: e.song, levelId, phrase: pos.phrase, updated: pos.updated };
    }
  }
  if (best) return { song: best.song, levelId: best.levelId, phrase: best.phrase };
  const song = ok[0].song;
  return { song, levelId: song.levels.beginner ? "beginner" : Object.keys(song.levels)[0], phrase: 0 };
}

/**
 * sessionView({ i18n, load, makeEngine, win, storage, today }) -> a router view (route, root) => { dispose() }.
 * Every dependency is injectable so the screen runs against fakes under node.
 */
export function sessionView({ i18n, load = loadCatalog, makeEngine, win = window, storage = safeStorage(win), today = () => localIsoDate() } = {}) {
  const t = i18n.t;
  return (route, root) => {
    let disposed = false;
    let page = null;
    root.replaceChildren(el("section", { class: "coach coach-loading" }, el("p", { class: "coach-kicker", role: "status" }, t("coach.ready.loading"))));
    load().then(({ entries = [] } = {}) => {
      if (disposed) return;
      const picked = pickSong(entries, readProgress(storage));
      page = createSessionPage({ i18n, win, storage, makeEngine, date: today(), picked });
      root.replaceChildren(page.element);
    });
    return {
      dispose() {
        disposed = true;
        page?.dispose();
      },
    };
  };
}

/** The session screen for a date and a picked song (or none): { element, dispose() }. */
export function createSessionPage({ i18n, win, storage, makeEngine, date, picked }) {
  const t = i18n.t;
  const doc = win.document ?? globalThis.document;
  let progress = readPracticeProgress(storage);
  let learn = readProgress(storage);
  const build = () => [...routineItems(progress, date), ...(picked ? songItems(picked.song, picked.levelId, picked.phrase ?? 0) : [])];
  let state = initCoach({ items: build(), seed: (Date.now() & 0xffff) + 1 });
  const inputs = createPracticeInputs({ i18n, win, storage, makeEngine });
  const { bus, engine, panel } = inputs;
  const speaker = createSpeaker({ win, lang: i18n.lang() });
  let disposed = false;
  let said = "";
  let feedback = null;
  let voice = speaker.available;
  let metronomeOn = false;
  const timers = new Set();
  const later = (fn, ms) => {
    const id = win.setTimeout?.(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- elements ------------------------------------------------------------------------------------
  const rail = el("ol", { class: "coach-rail", "aria-label": t("coach.rail") });
  const kicker = el("p", { class: "coach-kicker" });
  const title = el("h2", { class: "coach-title" });
  const goal = el("p", { class: "coach-goal" });
  const saidLine = el("p", { class: "coach-said", role: "status", "aria-live": "polite" });
  const rings = el("div", { class: "coach-rings", role: "img" });
  const hint = el("p", { class: "coach-hint" });
  const meta = el("p", { class: "coach-meta" });
  const chip = el("span", { class: "coach-chip", hidden: true });
  const mistakeLine = el("p", { class: "coach-mistake", role: "status", hidden: true });
  const summary = el("ol", { class: "coach-summary" });
  const actions = el("div", { class: "coach-actions" });
  const stage = el("section", { class: "coach-stage" }, kicker, title, goal, rings, el("div", { class: "coach-feedback" }, chip, saidLine), mistakeLine, hint, meta, summary, actions);
  const keyboardMount = el("div", { class: "learn-keyboard-slot coach-keys" });
  const notation = createNotationView({ doc, i18n, storage });
  const theory = createTheoryPanel();
  const view = el("section", { class: "coach", "data-phase": state.phase }, el("div", { class: "coach-glow", "aria-hidden": "true" }), rail, stage, theory.element, notation.element, notation.rain, keyboardMount, panel.element);
  const keyboard = createLearnKeyboard({ mount: keyboardMount, i18n, bus, doc });

  // ---- keyboard ------------------------------------------------------------------------------------
  let region = null;
  let contextIndex = -1;
  let anchor = null;
  function paintKeyboard() {
    const item = state.items[state.index];
    const w = win.innerWidth ?? 1024;
    const avail = Math.max(280, Math.min((keyboardMount.clientWidth ?? 0) > 0 ? keyboardMount.clientWidth : w - 32, 1168));
    keyboard.fit({ width: avail, height: Math.max(170, Math.min(260, (win.innerHeight ?? 768) * 0.3)), portrait: (win.innerHeight ?? 768) > w });
    if (!item || state.phase !== "playing" || item.kind === "ear") {
      notation.set({ steps: [] });
      theory.set(null);
    }
    if (!item || state.phase !== "playing") {
      keyboard.setStepKeys([]);
      return;
    }
    if (item.kind === "ear") {
      if (contextIndex !== state.index) {
        contextIndex = state.index;
        keyboard.setKeyContext({ tonic: "C", mode: "major" });
        region = EAR_REGION;
        keyboard.setRegion(region);
      }
      keyboard.setStepKeys([]);
      const map = keyMapFor(EAR_REGION, 59);
      inputs.setKeyMap(map);
      keyboard.setLetters(new Map([...map].map(([code, m]) => [m, inputs.legend().get(code) ?? ""])));
      return;
    }
    const all = item.steps.flatMap((s) => s.keys);
    const step = state.run?.steps[state.run.index] ?? item.steps[0];
    const held = (step?.hold ?? []).map((midi) => all.find((k) => k.midi === midi)).filter(Boolean);
    const stepKeys = [...held, ...(step?.keys ?? [])].map((k) => ({ midi: k.midi, finger: k.finger, hand: k.hand }));
    if (contextIndex !== state.index) {
      contextIndex = state.index;
      keyboard.setKeyContext({ tonic: item.key ?? picked?.song.key.tonic ?? "C", mode: "major" });
      keyboard.setSpellings(all.map((k) => ({ midi: k.midi, pitch: k.pitch })));
      const maxWhite = Math.max(9, Math.floor(avail / (w >= 1000 ? 54 : 36)));
      let next = learnRegion({ phraseMidis: all.map((k) => k.midi), stepMidis: stepKeys.map((k) => k.midi), maxWhite, marginWhite: 1 });
      if (next.mode === "position") next = learnRegion({ phraseMidis: all.map((k) => k.midi), stepMidis: stepKeys.map((k) => k.midi), maxWhite: Infinity, marginWhite: 0 });
      region = { low: next.low, high: next.high };
      keyboard.setRegion(region);
      anchor = null;
    }
    keyboard.setStepKeys(stepKeys);
    // At the first step of an item the fingers of the starting position sit on their keys.
    keyboard.setPositionKeys((state.run?.index ?? 0) === 0 ? handPosition(item.steps).map((p) => ({ midi: p.midi, finger: p.finger, hand: p.hand })) : []);
    theory.set(item.exercise ? theoryText(theoryOf(item.exercise, { key: item.key, ...item.options }, item.steps), handPosition(item.steps), { i18n }) : theoryText({ kind: "song", key: "C" }, handPosition(item.steps), { i18n }));
    // The computer keys cover eleven white keys: the map moves only when the keys to press fall outside it, so the
    // letters stay under the fingers for the whole item.
    const wanted = stepKeys.map((k) => k.midi);
    let map = anchor === null ? null : keyMapFor(region, anchor);
    if (map === null || !wanted.every((m) => [...map.values()].includes(m))) {
      anchor = whiteBelow(Math.min(...wanted, region.high));
      map = keyMapFor(region, anchor);
    }
    inputs.setKeyMap(map);
    keyboard.setLetters(new Map([...map].map(([code, m]) => [m, inputs.legend().get(code) ?? ""])));
    // The staff and the falling notes of the item: the step being played, and the step where the last attempt failed.
    const songKey = item.block === "song" ? picked?.song.key : null;
    notation.setKeyboard({ region, keyW: keyboard.metrics().keyW, scroller: keyboard.element });
    notation.set({ steps: item.steps, index: state.run?.index ?? 0, failedStep: state.mistake?.step ?? null, key: songKey ?? { tonic: item.key ?? "C", mode: "major" } });
  }

  // ---- screen --------------------------------------------------------------------------------------
  const button = (a) => {
    const b = el("button", { type: "button", class: `coach-btn${a.primary ? " coach-primary" : ""}`, "data-action": a.id, ...(a.pressed !== undefined ? { "aria-pressed": String(a.pressed) } : {}) }, a.label);
    b.addEventListener("click", () => act(a.id));
    return b;
  };
  function paint() {
    const m = sessionModel(state, { i18n, said, feedback, voice, metronome: metronomeOn });
    view.setAttribute("data-phase", m.phase);
    view.setAttribute("data-offer", String(m.offer === true));
    rail.replaceChildren(...m.rail.map((r) => el("li", { class: "coach-rail-item", "data-status": r.status, "data-group": r.group, title: `${r.title}: ${t(`coach.status.${r.status}`)}` }, el("span", { class: "coach-rail-dot", "aria-hidden": "true" }), el("span", { class: "coach-rail-label" }, r.label))));
    kicker.textContent = m.kicker ?? (m.phase === "ready" && !speaker.available ? t("coach.ready.noVoice") : "");
    title.textContent = m.title;
    goal.textContent = m.goal;
    saidLine.textContent = m.said;
    rings.hidden = !m.reps;
    rings.setAttribute("aria-label", m.repsLabel ?? "");
    rings.replaceChildren(...(m.reps ?? []).map((on, i) => el("span", { class: "coach-ring", "data-on": String(on), "data-index": String(i) })));
    chip.hidden = !m.chip;
    chip.textContent = m.chip?.text ?? "";
    chip.setAttribute("data-kind", m.chip?.kind ?? "");
    mistakeLine.textContent = m.mistake ?? "";
    mistakeLine.hidden = !m.mistake;
    hint.textContent = m.hint ?? "";
    hint.setAttribute("data-hold", String(m.hold === true));
    meta.textContent = [m.step, m.tempo].filter(Boolean).join("  |  ");
    summary.hidden = !m.summary;
    summary.replaceChildren(...(m.summary ?? []).map((s) => el("li", { class: "coach-summary-item", "data-status": s.status }, el("span", {}, s.text), el("span", { class: "coach-summary-status" }, s.statusText))));
    actions.replaceChildren(...m.actions.map(button));
    paintKeyboard();
  }
  // A short animation class on the stage (correct, wrong, mastered); CSS turns it off under reduced motion.
  function flash(kind, ms = 650) {
    stage.classList?.remove("coach-correct", "coach-wrong", "coach-mastered");
    stage.classList?.add(`coach-${kind}`);
    later(() => stage.classList?.remove(`coach-${kind}`), ms);
  }

  // ---- effects -------------------------------------------------------------------------------------
  let clicking = false;
  function metronome(on, bpm) {
    const want = on && metronomeOn;
    if (want && !clicking) {
      engine.setTimeline?.(makeTimeline({ meter: { num: 4, den: 4 }, bpm, bars: 400 }));
      engine.setBpm?.(bpm);
      engine.setMetronome?.({ enabled: true });
      engine.play?.();
      clicking = true;
    } else if (want) engine.setBpm?.(bpm);
    else if (clicking) {
      clicking = false;
      engine.stop?.();
    }
  }
  function runEffects(effects) {
    for (const e of effects) {
      if (e.type === "speak") {
        const text = sentence(e, state, t);
        if (voice) speaker.say(text);
        keyboard.announce(text);
        // The opening of an item is already the title and the goal on screen: the line under them shows the rest.
        said = e.kind === "intro" ? "" : text;
      } else if (e.type === "metronome") metronome(e.on, e.bpm ?? itemBpm(state));
      else if (e.type === "play") engine.playNotes?.(e.notes);
      else if (e.type === "listen") engine.playNotes?.(listenPlan(e.item.steps, e.bpm).notes);
      else if (e.type === "later") later(() => dispatch(e.action), e.ms);
      else if (e.type === "announce") {
        if (e.kind === "correct") {
          keyboard.flashCorrect(e.keys ?? []);
          feedback = { kind: "correct" };
        } else if (e.kind === "restart" || e.kind === "wrong" || e.kind === "reveal") {
          if (e.midi !== undefined) keyboard.flashWrong(e.midi);
          feedback = { kind: "wrong" };
          flash("wrong", 450);
        }
        later(() => {
          feedback = null;
          paint();
        }, 700);
      } else if (e.type === "record") {
        if (e.item.block !== "song" && e.item.exercise) {
          progress = recordRun(progress, { exerciseId: e.item.exercise, key: e.item.key, bpm: e.bpm, clean: e.clean, date });
          writePracticeProgress(storage, progress);
        }
        if (e.clean) flash("correct");
      } else if (e.type === "mastered") {
        flash("mastered", 1200);
        if (e.item.block === "song" && picked) {
          learn = withPosition(learn, { songId: e.item.songId, levelId: e.item.levelId, tonic: picked.song.key.tonic, phrase: e.item.stage.phrase, date });
          writeProgress(storage, learn);
        }
      } else if (e.type === "finish") {
        progress = recordRoutine(progress, { date, blocks: routineBlocks(state.items, e.results) });
        writePracticeProgress(storage, progress);
      }
    }
  }
  function dispatch(action) {
    if (disposed) return;
    const r = reduceCoach(state, action);
    state = r.state;
    runEffects(r.effects);
    if (r.effects.length === 0 && (action.type === "NOTE_ON" || action.type === "NOTE_OFF")) return;
    paint();
  }
  function act(id) {
    if (id === "VOICE") {
      voice = !voice && speaker.available;
      speaker.setOn(voice);
      return paint();
    }
    if (id === "METRONOME") {
      metronomeOn = !metronomeOn;
      metronome(true, itemBpm(state));
      return paint();
    }
    if (id === "AGAIN") {
      progress = readPracticeProgress(storage);
      learn = readProgress(storage);
      state = initCoach({ items: build(), seed: state.seed + 101 });
      said = "";
      contextIndex = -1;
      return dispatch({ type: "START" });
    }
    dispatch({ type: id });
  }

  // ---- inputs: the same bus for taps, computer keys and MIDI -----------------------------------------
  const offs = [bus.on("noteOn", (e) => dispatch({ type: "NOTE_ON", midi: e.midi })), bus.on("noteOff", (e) => dispatch({ type: "NOTE_OFF", midi: e.midi }))];
  const offLang = i18n.onChange(() => {
    speaker.setLang(i18n.lang());
    paint();
  });
  const offLegend = inputs.onLegend(() => paintKeyboard());
  const onResize = () => paintKeyboard();
  win.addEventListener("resize", onResize);
  win.document?.body?.setAttribute("data-route", "session");
  paint();

  return {
    element: view,
    state: () => state,
    dispose() {
      // Leaving in the middle ends the session as Stop does, so the blocks already mastered still count for the day.
      if (state.phase === "playing") dispatch({ type: "STOP" });
      disposed = true;
      for (const id of timers) win.clearTimeout?.(id);
      metronome(false, 0);
      speaker.stop();
      for (const off of offs) off();
      offLang();
      offLegend();
      win.removeEventListener("resize", onResize);
      win.document?.body?.removeAttribute("data-route");
      bus.releaseAll();
      notation.dispose();
      keyboard.dispose();
      inputs.dispose();
    },
  };
}
