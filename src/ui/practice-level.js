// The page of a hand-independence level: three tabs. Lesson: two short concepts, the level written as a score and its
// first keys on the keyboard with the fingers. Check: two or three questions, answered by a tap, the computer keys or
// MIDI, or by picking an option. Practice: the exercise page itself (choices, metronome, tempo ramp, the run). It owns
// no rule: the check reducer decides what an answer means and level-screen decides what to say. One tab is mounted at a
// time and the tab survives a language switch.
import { keyMapFor } from "../input/computer-keys.js";
import { initCheck, lessonOf, lessonScore, reduceCheck } from "../practice/lessons.js";
import { handSteps } from "../practice/hands.js";
import { readPracticeProgress, withCheck, writePracticeProgress } from "../practice/progress.js";
import { createScore } from "../score/render.js";
import { TABS, checkModel, defaultTab } from "./level-screen.js";
import { el } from "./dom.js";
import { cardModel, docArticle } from "./practice-doc.js";
import { createLanguageSelect } from "./language-select.js";
import { createLearnKeyboard } from "./learn-keyboard.js";
import { createPracticeInputs } from "./practice-inputs.js";
import { createExercisePage } from "./practice-run.js";

// A question may ask for a note in either clef, in any octave: the check keyboard spans C3 to B5.
const CHECK_REGION = Object.freeze({ low: 48, high: 83 });
const WHITE = new Set([0, 2, 4, 5, 7, 9, 11]);
const isWhite = (midi) => WHITE.has(((midi % 12) + 12) % 12);
const widthOf = (win, slot) => Math.max(280, Math.min((slot.clientWidth ?? 0) > 0 ? slot.clientWidth : (win.innerWidth ?? 1024) - 32, 1168));

// A score of a timeline in a slot, drawn at its start (it never plays: the lesson shows the music, the practice plays it).
function mountScore(slot, timeline, title, doc) {
  const score = createScore(slot, { timeline, title, doc });
  score.resize?.();
  score.render?.(0);
  return score;
}

// The lesson tab: the concepts, the score of the level and the first keys of the exercise on a keyboard to look at.
function lessonTab({ i18n, win, exercise, onCheck }) {
  const t = i18n.t;
  const doc = win.document ?? globalThis.document;
  const lesson = lessonOf(exercise.id);
  const steps = handSteps(exercise.id, { key: "C" });
  const concepts = el("div", { class: "level-concepts" });
  const scoreSlot = el("div", { class: "level-score" });
  const keyboardMount = el("div", { class: "learn-keyboard-slot" });
  const next = el("div", { class: "learn-actions" });
  const fold = el("details", { class: "practice-fold" });
  const element = el("section", { class: "level-lesson" }, concepts, scoreSlot, keyboardMount, fold, next);
  const score = mountScore(scoreSlot, lessonScore(exercise.id), t(`ex.${exercise.id}.title`), doc);
  const keyboard = createLearnKeyboard({ mount: keyboardMount, i18n, bus: null, doc });
  const midis = steps.flatMap((s) => s.keys.map((k) => k.midi));
  let low = Math.min(...midis) - 1;
  let high = Math.max(...midis) + 1;
  while (!isWhite(low)) low -= 1;
  while (!isWhite(high)) high += 1;
  keyboard.setKeyContext({ tonic: "C", mode: "major" });
  keyboard.setRegion({ low, high });
  keyboard.setStepKeys(steps[0].keys.map((k) => ({ midi: k.midi, finger: k.finger, hand: k.hand })));
  function paint() {
    concepts.replaceChildren(...lesson.concepts.map((c) => el("article", { class: "panel level-concept" }, el("h3", {}, t(c.title)), el("p", {}, t(c.text)))));
    const b = el("button", { type: "button", class: "btn learn-action learn-primary", "data-action": "TO_CHECK" }, t("level.toCheck"));
    b.addEventListener("click", onCheck);
    next.replaceChildren(b);
    fold.replaceChildren(el("summary", {}, t("practice.card.show")), docArticle(cardModel({ exercise, i18n })));
    keyboard.fit({ width: widthOf(win, keyboardMount), height: 220, portrait: false });
  }
  paint();
  return { element, paint, dispose: () => (score.dispose?.(), keyboard.dispose()) };
}

// The check tab: one question at a time, the options or the keyboard to answer on, and the result at the end.
function checkTab({ i18n, win, storage, makeEngine, exercise, onPractice }) {
  const t = i18n.t;
  const doc = win.document ?? globalThis.document;
  let state = initCheck(exercise.id);
  let progress = readPracticeProgress(storage);
  const inputs = createPracticeInputs({ i18n, win, storage, makeEngine });
  const { bus, panel } = inputs;
  const progressLine = el("p", { class: "learn-progress meta level-progress" });
  const prompt = el("p", { class: "learn-instruction level-prompt" });
  const sub = el("p", { class: "learn-sub meta" });
  const chip = el("span", { class: "learn-chip", hidden: true });
  const reveal = el("p", { class: "level-reveal meta" });
  const scoreSlot = el("div", { class: "level-score" });
  const options = el("div", { class: "ear-options", role: "group" });
  const actions = el("div", { class: "learn-actions" });
  const keyboardMount = el("div", { class: "learn-keyboard-slot" });
  const card = el("section", { class: "learn-card practice-card level-check" }, progressLine, prompt, sub, el("div", { class: "learn-feedback" }, chip), reveal, scoreSlot, options, actions);
  const element = el("section", { class: "level-check-tab" }, card, keyboardMount, panel.element);
  const keyboard = createLearnKeyboard({ mount: keyboardMount, i18n, bus, doc });
  keyboard.setKeyContext({ tonic: "C", mode: "major" });
  keyboard.setRegion(CHECK_REGION);
  const map = keyMapFor(CHECK_REGION, 59);
  inputs.setKeyMap(map);
  let score = null;
  let scoreSig = "";

  function paint() {
    const m = checkModel(state, { i18n });
    card.setAttribute("data-phase", m.phase);
    progressLine.textContent = m.progress;
    prompt.textContent = m.heading;
    sub.textContent = m.sub;
    chip.hidden = !m.chip;
    chip.textContent = m.chip?.text ?? "";
    chip.setAttribute("data-kind", m.chip?.kind ?? "");
    reveal.textContent = m.reveal;
    reveal.hidden = m.reveal === "";
    const sig = JSON.stringify(m.score);
    if (sig !== scoreSig) {
      scoreSig = sig;
      score?.dispose?.();
      score = null;
      scoreSlot.replaceChildren();
      if (m.score) score = mountScore(scoreSlot, lessonScore(m.score), m.heading, doc);
    }
    scoreSlot.hidden = !m.score;
    options.hidden = m.options.length === 0;
    options.setAttribute("aria-label", t("check.pickHint"));
    options.replaceChildren(
      ...m.options.map((o) => {
        const b = el("button", { type: "button", class: "btn ear-option", "data-option": o.id, "data-status": o.status }, el("span", { class: "ear-option-name" }, o.label));
        b.addEventListener("click", () => dispatch({ type: "ANSWER", id: o.id }));
        return b;
      }),
    );
    actions.replaceChildren(
      ...m.actions.map((a) => {
        const b = el("button", { type: "button", class: `btn learn-action${a.primary ? " learn-primary" : ""}`, "data-action": a.id }, a.label);
        b.addEventListener("click", () => (a.id === "TO_PRACTICE" ? onPractice() : dispatch({ type: a.id })));
        return b;
      }),
    );
    keyboard.fit({ width: widthOf(win, keyboardMount), height: 200, portrait: false });
    keyboard.setLetters(new Map([...map].map(([code, midi]) => [midi, inputs.legend().get(code) ?? ""])));
  }
  function dispatch(action) {
    const r = reduceCheck(state, action);
    state = r.state;
    for (const e of r.effects) {
      if (e.type === "record") {
        progress = withCheck(progress, exercise.id, e.correct);
        writePracticeProgress(storage, progress);
      } else if (e.type === "announce") {
        if (e.kind === "wrong" && action.type === "NOTE_ON") keyboard.flashWrong(action.midi);
        keyboard.announce(e.kind === "correct" ? t("common.correct") : t("common.tryAgain"));
      }
    }
    if (r.effects.length === 0 && action.type === "NOTE_ON") return;
    paint();
  }
  const offs = [bus.on("noteOn", (e) => dispatch({ type: "NOTE_ON", midi: e.midi }))];
  const offLegend = inputs.onLegend(() => paint());
  paint();
  return {
    element,
    paint,
    dispose() {
      for (const off of offs) off();
      offLegend();
      score?.dispose?.();
      bus.releaseAll();
      keyboard.dispose();
      inputs.dispose();
    },
  };
}

/**
 * createLevelPage({ i18n, win, storage, exercise, makeEngine, seed }) -> { element, dispose() }, or null for an exercise
 * without a lesson. Opens on the lesson for a learner new to the level, else on the practice.
 */
export function createLevelPage({ i18n, win, storage, exercise, makeEngine, seed }) {
  if (!lessonOf(exercise.id)) return null;
  const t = i18n.t;
  const langSelect = createLanguageSelect({ i18n });
  const top = el("div", { class: "learn-top practice-top" });
  const tabs = el("div", { class: "seg level-tabs", role: "group" });
  const body = el("div", { class: "level-body" });
  const view = el("section", { class: "practice practice-level", "data-exercise": exercise.id }, top, tabs, body);
  let tab = defaultTab(readPracticeProgress(storage), exercise.id);
  let child = null;

  function mount(next) {
    tab = next;
    child?.dispose();
    child = null;
    if (tab === "lesson") child = lessonTab({ i18n, win, exercise, onCheck: () => mount("check") });
    else if (tab === "check") child = checkTab({ i18n, win, storage, makeEngine, exercise, onPractice: () => mount("practice") });
    else child = createExercisePage({ i18n, win, storage, exercise, makeEngine, seed, titleBar: false });
    body.replaceChildren(child.element);
    // The page has its own language selector, like every practice page, so the header one hides on this route. The
    // practice tab removes the mark when it closes: it is set again after each tab.
    win.document?.body?.setAttribute("data-route", "practice-run");
    paintChrome();
  }
  function paintChrome() {
    top.replaceChildren(el("a", { class: "button button-secondary learn-back", href: "#/practice" }, t("practice.back")), el("h2", { class: "learn-title practice-title" }, t(`ex.${exercise.id}.title`)), langSelect.element);
    tabs.setAttribute("aria-label", t(`ex.${exercise.id}.title`));
    tabs.replaceChildren(
      ...TABS.map((name) => {
        const b = el("button", { type: "button", class: "btn", "data-tab": name, "aria-pressed": String(name === tab) }, t(`level.tab.${name}`));
        b.addEventListener("click", () => name !== tab && mount(name));
        return b;
      }),
    );
  }
  // The practice page repaints itself on a language switch; the lesson and the check are repainted here.
  const offLang = i18n.onChange(() => {
    paintChrome();
    child?.paint?.();
  });
  mount(tab);
  return {
    element: view,
    dispose() {
      win.document?.body?.removeAttribute("data-route");
      offLang();
      child?.dispose();
      langSelect.dispose();
    },
  };
}
