// What the page of one exercise says and offers at each moment, as plain data (so it is testable without a DOM).
// The rule is the one of Learn: one thing at a time, plain words, only the actions that make sense now. The view
// turns this model into elements and never decides what to say.
import { noteLabel, renderInstruction } from "../learn/instructions.js";
import { nextStage, stepInstruction } from "../practice/runner.js";
import { spellMidi } from "./keyboard-labels.js";

/**
 * mistakeText(mistake, { i18n, steps, key }) -> "Note 3 of 8: you played F, it was E." The keys are named as the steps
 * spell them, else in the major key of the exercise; a chord joins its notes with "+".
 */
export function mistakeText(mistake, { i18n, steps = [], key = null }) {
  if (!mistake) return "";
  const t = i18n.t;
  const lang = i18n.lang();
  const spelled = new Map(steps.flatMap((s) => s.keys.map((k) => [k.midi, k.pitch])));
  const name = (midi) => noteLabel(t, spelled.get(midi) ?? spellMidi(midi, key ? { tonic: key, mode: "major" } : null), lang);
  const params = { step: mistake.step, total: mistake.total, played: name(mistake.midi), expected: mistake.keys.map(name).join(" + ") };
  return t(`practice.mistake.${mistake.reason}`, params);
}

// The line under the instruction: the chord of the step, the count to say aloud and the key to keep down (hand
// independence), or the plain hint when the step has none of them.
function stepLine(step, t) {
  if (!step) return t("learn.hintKeys");
  const count = step.count ? t("practice.count", { count: step.count.and ? t("practice.count.and", { beat: step.count.beat }) : String(step.count.beat) }) : "";
  const parts = [step.label ? t("practice.chord", { symbol: step.label }) : "", count, step.hold?.length ? t("practice.holdLine") : ""].filter(Boolean);
  return parts.length ? parts.join(" | ") : t("learn.hintKeys");
}

/**
 * screenModel(state, { i18n, feedback }) ->
 *   { phase, heading, sub, progress, tempo, chip, suggested, actions: [{ id, label, primary }] }.
 * `feedback` is the transient { kind: "correct" } the view holds for a moment; `state.mistake` (the mistake that started
 * the attempt over) shows as the chip "From the top" with the key played and the key expected. Action ids are
 * session actions: START, STOP, LISTEN, AGAIN, FASTER, NEXT_KEY, NEXT_STAGE.
 */
export function screenModel(state, { i18n, feedback = null }) {
  const t = i18n.t;
  const lang = i18n.lang();
  const action = (id, label, primary = false) => ({ id, label, primary });
  const base = { phase: state.phase, heading: "", sub: "", progress: "", tempo: t("practice.tempoNow", { bpm: state.bpm }), chip: null, suggested: state.suggested, actions: [] };

  if (state.phase === "ready") {
    return { ...base, heading: t(`ex.${state.exerciseId}.goal`), sub: `${t("practice.ready")} ${t("practice.hearFirst")}`, actions: [action("START", t("common.start"), true), action("LISTEN", t("common.listen"))] };
  }
  if (state.phase === "listening") {
    return { ...base, heading: t("learn.listening"), actions: [action("STOP", t("practice.stop"), true)] };
  }
  if (state.phase === "running") {
    const step = state.run.steps[state.run.index];
    // A mistake already started the attempt over: the chip says so and names the key, until the attempt ends.
    const restart = state.mistake ? { kind: "restart", text: t("practice.restart"), detail: mistakeText(state.mistake, { i18n, steps: state.steps, key: state.options.key }) } : null;
    const chip = feedback?.kind === "correct" ? { kind: "correct", text: t("common.correct"), detail: "" } : restart;
    return {
      ...base,
      heading: step ? renderInstruction(t, stepInstruction(step), lang) : "",
      sub: stepLine(step, t),
      progress: [t("learn.step", { n: state.run.index + 1, total: state.run.steps.length }), state.streak > 0 ? t("practice.streak", { count: state.streak }) : ""].filter(Boolean).join(" | "),
      chip,
      actions: [action("STOP", t("practice.stop"))],
    };
  }
  // done: the result in one sentence, the tempo to try next, and what to do now
  const { clean, wrong } = state.result;
  const s = state.suggestion;
  const hand = nextStage(state.options.hand);
  const canStage = clean && hand !== null && state.exercise.choices.hand?.includes(hand);
  const suggestion = clean && s ? (s.top ? t("practice.top") : t("practice.done.suggest", { bpm: s.bpm })) : "";
  return {
    ...base,
    heading: clean ? t("practice.done.clean") : t("practice.done.unclean", { count: wrong }),
    sub: suggestion,
    progress: "",
    chip: clean ? { kind: "correct", text: t("common.correct"), detail: "" } : null,
    actions: [
      action("AGAIN", t("practice.again"), !(clean && (s && !s.top || canStage))),
      ...(clean && s && !s.top ? [action("FASTER", t("practice.faster", { bpm: s.bpm }), true)] : []),
      ...(canStage ? [action("NEXT_STAGE", t("practice.nextHand", { hand: t(`hand.${hand}.lower`) }), !(s && !s.top))] : []),
      ...(state.exercise.keyed && state.rotation.kind !== "same" ? [action("NEXT_KEY", t("practice.nextKey"))] : []),
      action("LISTEN", t("common.listen")),
    ],
  };
}

/** The one-line announcement of an effect for the polite live region ("Next key: G major"), or "" when there is none. */
export function announcement(effect, { i18n }) {
  const t = i18n.t;
  if (effect.kind === "nextKey") return t("practice.announce.nextKey", { key: t("key.major", { tonic: effect.key }) });
  if (effect.kind === "stage") return t("practice.announce.hand", { hand: t(`hand.${effect.hand}.lower`) });
  if (effect.kind === "restart") return `${mistakeText(effect, { i18n, steps: effect.steps, key: effect.key })} ${t("practice.restart")}.`;
  if (effect.kind === "done") return effect.clean ? t("practice.done.clean") : "";
  return "";
}

/** The choices the card offers as segments: [{ name, values: [{ value, label }] }], in the order of the exercise. */
export function choiceModel(state, { i18n }) {
  const t = i18n.t;
  const labelOf = {
    hand: (v) => t(`hand.${v}`),
    octaves: (v) => t("practice.octaves", { count: v }),
    quality: (v) => t(`quality.${v}`),
    direction: (v) => t(`practice.direction.${v}`),
    lead: (v) => t(`practice.lead.${v}`),
    eighths: (v) => t(`practice.eighths.${v}`),
    figure: (v) => t(`practice.figure.${v}`),
    motion: (v) => t(`practice.motion.${v}`),
    range: (v) => t(`practice.range.${v}`),
    style: (v) => t(`practice.style.${v}`),
  };
  return Object.entries(state.exercise.choices)
    .filter(([, values]) => values.length > 1)
    .map(([name, values]) => ({ name, label: t(`practice.choice.${name}`), current: state.options[name], values: values.map((value) => ({ value, label: labelOf[name](value) })) }));
}
