// What the page of a hand-independence level says, as plain data (testable without a DOM): which tab opens first and
// what the check shows at each moment. The view turns these models into elements and never decides what to say.
import { noteLabel } from "../learn/instructions.js";
import { checkOf, summaryOf } from "../practice/progress.js";

/** The three tabs of a level page, in order. */
export const TABS = Object.freeze(["lesson", "check", "practice"]);

/** The tab a level opens on: the lesson for a learner who has not touched the level yet, else the practice. */
export function defaultTab(progress, id) {
  return summaryOf(progress, id).keys > 0 || checkOf(progress, id) !== null ? "practice" : "lesson";
}

// The status of an option: picked and wrong, the right answer once it is revealed or found, or nothing.
function optionStatus(s, q, id) {
  if ((s.phase === "revealed" || s.phase === "answered") && id === q.answer) return s.phase === "answered" ? "correct" : "answer";
  return s.picked.includes(id) ? "wrong" : "";
}

/**
 * checkModel(state, { i18n }) -> { phase, progress, heading, sub, chip, options: [{ id, label, status }], reveal, score,
 * actions: [{ id, label, primary }] }. `score` is the note a question shows on the staff ([{ pitch, hand }] or null).
 * Action ids: NEXT, RESTART, TO_PRACTICE.
 */
export function checkModel(s, { i18n }) {
  const t = i18n.t;
  const lang = i18n.lang();
  const total = s.questions.length;
  const action = (id, label, primary = false) => ({ id, label, primary });
  if (s.phase === "done") {
    return { phase: "done", progress: "", heading: t("check.done", { correct: s.correct, total }), sub: "", chip: null, options: [], reveal: "", score: null, actions: [action("RESTART", t("practice.again")), action("TO_PRACTICE", t("level.toPractice"), true)] };
  }
  const q = s.questions[s.index];
  const answered = s.phase === "answered";
  const revealed = s.phase === "revealed";
  const chip = answered ? { kind: "correct", text: t("common.correct") } : s.attempts > 0 ? { kind: "wrong", text: t("common.tryAgain") } : null;
  const answerText = q.kind === "choice" ? t(q.options.find((o) => o.id === q.answer).label) : q.pitches.map((p) => noteLabel(t, p, lang)).join(", ");
  return {
    phase: s.phase,
    progress: t("check.progress", { n: s.index + 1, total }),
    heading: t(q.prompt),
    sub: q.kind === "play" ? t("check.playHint") : t("check.pickHint"),
    chip,
    options: q.kind === "choice" ? q.options.map((o) => ({ id: o.id, label: t(o.label), status: optionStatus(s, q, o.id) })) : [],
    reveal: revealed ? t("check.reveal", { answer: answerText }) : "",
    score: q.score ?? null,
    actions: answered || revealed ? [action("NEXT", t("common.next"), true)] : [],
  };
}
