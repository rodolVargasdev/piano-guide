// What the practice session says and shows, as plain data (testable without a DOM): the title of each item, the
// sentence each `speak` effect turns into, and the model of the screen (the item, the repetition rings, the rail of the
// session, the help on offer, the summary). The page turns it into elements and never decides what to say.
import { renderInstruction } from "../learn/instructions.js";
import { stepInstruction } from "../practice/runner.js";
import { MASTER, itemBpm } from "../practice/coach.js";
import { mistakeText } from "./practice-screen.js";

/** The name of an item: "Scale: Major scales in G major", "Gymnopedie No. 1, phrase 3, right hand, slowly". */
export function itemTitle(item, t) {
  if (!item) return "";
  if (item.block === "song") {
    const params = { title: item.title, n: item.stage.phrase + 1, hand: t(`hand.${item.stage.hand}.lower`), tempo: t(`coach.tempo.${item.stage.tempo}`) };
    return t(item.stage.scope === "phrase" ? "coach.item.phrase" : item.stage.scope === "section" ? "coach.item.section" : "coach.item.whole", params);
  }
  const exercise = t(`ex.${item.exercise}.title`);
  const what = item.key ? t("routine.item", { exercise, key: t("key.major", { tonic: item.key }) }) : exercise;
  return `${t(`routine.block.${item.block}`)}: ${what}`;
}

/** What to do with an item, in one sentence. */
export const itemGoal = (item, t) => (item?.kind === "ear" ? t("coach.goal.ear") : t("coach.goal.run"));

/** The sentence a `speak` effect says (and shows) in the learner's language. */
export function sentence(effect, state, t) {
  switch (effect.kind) {
    case "intro": {
      const item = state.items[effect.index];
      return `${itemTitle(item, t)}. ${itemGoal(item, t)}`;
    }
    case "good":
      return t("coach.say.good", { count: effect.left });
    default:
      return t(`coach.say.${effect.kind}`);
  }
}

// The status of one rail entry from the items it stands for: current when one of them is being played, mastered when all
// were mastered, else the result of the last one that was reached (or pending).
function statusOf(state, indexes) {
  if (state.phase === "playing" && indexes.includes(state.index)) return "current";
  const results = indexes.map((i) => state.results[i]);
  if (results.every((r) => r === "mastered")) return "mastered";
  return results.filter((r) => r !== "pending").at(-1) ?? "pending";
}

/**
 * The rail of the session: one entry per routine block, then one per phrase of the song (its stages together: right
 * hand, left hand, both, at tempo), one for each section and one for the whole piece.
 */
export function railOf(state, t) {
  const groups = [];
  state.items.forEach((item, i) => {
    const id = item.block === "song" ? `${item.stage.scope}:${item.stage.phrase}` : `block:${item.block}`;
    const last = groups.at(-1);
    if (last?.id === id) last.indexes.push(i);
    else groups.push({ id, item, indexes: [i] });
  });
  return groups.map(({ item, indexes }) => {
    const song = item.block === "song";
    const label = !song ? t(`routine.block.${item.block}`) : item.stage.scope === "phrase" ? t("coach.rail.phrase", { n: item.stage.phrase + 1 }) : t(`coach.rail.${item.stage.scope}`);
    const status = statusOf(state, indexes);
    return { label, title: `${song ? `${item.title}: ${label}` : itemTitle(item, t)}`, status, group: song ? "song" : "routine" };
  });
}

/**
 * sessionModel(state, { i18n, said, feedback }) -> {
 *   phase, kicker, title, goal, said, reps: [true|false x3], repsLabel, step, hint, tempo, offer,
 *   rail: [{ label, status, current, group }], actions: [{ id, label, primary, pressed? }], summary? }.
 * `said` is the last sentence spoken (shown under the title); `feedback` the transient { kind } of the last press.
 */
export function sessionModel(state, { i18n, said = "", feedback = null, voice = true, metronome = false }) {
  const t = i18n.t;
  const lang = i18n.lang();
  const rail = railOf(state, t);
  if (state.phase === "ended") {
    const mastered = state.results.filter((r) => r === "mastered").length;
    return {
      phase: "ended",
      title: t("coach.summary.title"),
      goal: t("coach.summary.line", { count: mastered, total: state.items.length }),
      said,
      rail,
      summary: state.items.map((item, i) => ({ text: itemTitle(item, t), status: state.results[i], statusText: t(`coach.status.${state.results[i]}`) })),
      actions: [{ id: "AGAIN", label: t("coach.again"), primary: true }],
    };
  }
  if (state.phase === "ready") {
    const song = state.items.find((i) => i.block === "song");
    const goal = song ? t("coach.ready.sub", { song: song.title, n: song.stage.phrase + 1 }) : t("coach.ready.subNoSong");
    return { phase: "ready", title: t("coach.ready.title"), goal, said: "", rail, actions: [{ id: "START", label: t("coach.start"), primary: true }] };
  }
  const item = state.items[state.index];
  const run = state.run;
  const step = item.kind === "run" && run && !run.done ? run.steps[run.index] : null;
  const chip = feedback?.kind === "correct" ? { kind: "correct", text: t("common.correct") } : feedback ? { kind: "wrong", text: t("common.tryAgain") } : null;
  return {
    phase: "playing",
    kicker: t("coach.kicker", { n: state.index + 1, total: state.items.length }),
    title: itemTitle(item, t),
    goal: itemGoal(item, t),
    said,
    reps: Array.from({ length: MASTER }, (_, i) => (item.kind === "ear" ? i < Math.min(MASTER, Math.round((state.answered / 5) * MASTER)) : i < state.streak)),
    repsLabel: item.kind === "ear" ? t("coach.earCount", { n: state.answered, total: 5 }) : t("coach.reps", { n: state.streak, total: MASTER }),
    step: step ? t("learn.step", { n: run.index + 1, total: run.steps.length }) : "",
    hint: step ? [renderInstruction(t, stepInstruction(step), lang), step.hold?.length ? t("practice.holdLine") : ""].filter(Boolean).join(" | ") : item.kind === "ear" ? t("coach.goal.ear") : "",
    hold: Boolean(step?.hold?.length),
    tempo: item.kind === "run" ? t("practice.tempoNow", { bpm: itemBpm(state) }) : "",
    offer: state.offer,
    chip,
    mistake: item.kind === "run" && state.mistake ? mistakeText(state.mistake, { i18n, steps: item.steps, key: item.key ?? null }) : "",
    rail,
    actions: [
      { id: "LISTEN", label: t("common.listen"), primary: state.offer },
      ...(item.kind === "run" ? [{ id: "SLOWER", label: t("coach.slower"), primary: state.offer }] : []),
      { id: "SKIP", label: t("common.skip"), primary: false },
      { id: "VOICE", label: t("coach.voice"), primary: false, pressed: voice },
      ...(item.kind === "run" ? [{ id: "METRONOME", label: t("learn.metronome"), primary: false, pressed: metronome }] : []),
      { id: "STOP", label: t("coach.stop"), primary: false },
    ],
  };
}
