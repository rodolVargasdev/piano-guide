// The page of a hand-independence level: three tabs (lesson, check, practice). The lesson shows two concepts, the level
// written as a score and its first keys on the keyboard; the check asks its questions, answered by a tap, the computer
// keys or MIDI, or by an option; the practice tab is the exercise page itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeDoc, all } from "../score/fake-dom.js";
import { createI18n } from "../../src/i18n/i18n.js";
import { STRINGS } from "../../src/i18n/strings.js";
import { readPracticeProgress, recordRun, emptyPracticeProgress, writePracticeProgress, withCheck } from "../../src/practice/progress.js";

const doc = fakeDoc();
globalThis.document = {
  createElement: (t) => doc.make(t),
  createElementNS: (ns, t) => doc.make(t),
  createTextNode: (text) => ({ tag: "#text", text, attrs: {}, children: [] }),
  body: { setAttribute() {}, removeAttribute() {} },
};
const { practiceView } = await import("../../src/ui/practice-view.js");
const { checkModel, defaultTab } = await import("../../src/ui/level-screen.js");
const { initCheck, reduceCheck } = await import("../../src/practice/lessons.js");

const memory = () => {
  const data = {};
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v), removeItem: (k) => void delete data[k], data };
};
const fakeWin = () => ({ document: globalThis.document, innerWidth: 1200, innerHeight: 800, navigator: { language: "en" }, isSecureContext: true, addEventListener() {}, removeEventListener() {}, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {} });
const quietEngine = () => ({ startNote() {}, releaseNote() {}, stopNotes() {}, playNotes() {}, dispose() {} });
const textOf = (n) => (n.tag === "#text" ? n.text : n._text || n.children.map(textOf).join(""));
const hasClass = (n, c) => (n.attrs.class ?? "").split(" ").includes(c);
const i18nIn = (lang) => createI18n({ table: STRINGS, navigatorLanguage: lang, warn: (k) => assert.fail(`missing string ${k}`) });

function open({ id = "hands-hold", lang = "en", storage = memory() } = {}) {
  const i18n = i18nIn(lang);
  const root = doc.make("div");
  const handle = practiceView({ i18n, win: fakeWin(), storage, makeEngine: quietEngine })({ songId: id }, root);
  const q = (pred) => all(root, pred);
  const api = {
    root, i18n, storage, handle, q,
    text: (cls) => textOf(q((n) => hasClass(n, cls))[0] ?? { tag: "#text", text: "" }),
    tab: (name) => q((n) => n.tag === "button" && n.attrs["data-tab"] === name)[0],
    current: () => q((n) => n.tag === "button" && n.attrs["data-tab"] && n.attrs["aria-pressed"] === "true")[0]?.attrs["data-tab"],
    option: (id) => q((n) => n.tag === "button" && n.attrs["data-option"] === id)[0],
    action: (a) => q((n) => n.tag === "button" && n.attrs["data-action"] === a)[0],
    key: (midi) => q((n) => n.tag === "rect" && n.attrs["data-midi"] === String(midi))[0],
    tap(midi) {
      (api.key(midi).listeners.pointerdown ?? []).forEach((f) => f({ pointerId: 1, button: 0, target: { releasePointerCapture() {} }, preventDefault() {} }));
      (api.key(midi).listeners.pointerup ?? []).forEach((f) => f({ pointerId: 1 }));
    },
  };
  return api;
}

test("a new learner opens level 1 on the lesson: two concepts, the score of the level and its first keys with fingers", () => {
  const v = open();
  assert.equal(v.current(), "lesson");
  assert.deepEqual(["lesson", "check", "practice"].map((t) => textOf(v.tab(t))), ["Lesson", "Check", "Practice"]);
  const headings = v.q((n) => n.tag === "h3" && hasClass(n.parent ?? { attrs: {} }, "level-concept")).map(textOf);
  assert.deepEqual(headings, ["Two clefs, two hands", "Whole, half and quarter notes"]);
  assert.ok(v.q((n) => n.tag === "svg").length >= 1, "the score is drawn");
  const shaded = v.q((n) => n.tag === "rect" && hasClass(n, "lk-expected")).map((n) => Number(n.attrs["data-midi"]));
  assert.deepEqual(shaded, [48, 60], "the first keys of the exercise: left C3, right C4");
  assert.ok(v.action("TO_CHECK"), "a button leads to the check");
  v.handle.dispose();
});

test("the check asks one question at a time; a tap answers a question to play, an option a question to pick; the best score is saved", () => {
  const v = open();
  v.action("TO_CHECK").click();
  assert.equal(v.current(), "check");
  assert.equal(v.text("level-progress"), "Question 1 of 3");
  assert.equal(v.text("level-prompt"), "Play the note on the second line of the treble clef.");
  assert.ok(v.q((n) => n.tag === "svg").length >= 1, "the note is shown on a staff");
  v.tap(67);
  assert.equal(v.text("learn-chip"), "Correct");
  v.action("NEXT").click();
  v.tap(52);
  assert.equal(v.text("learn-chip"), "Try again");
  v.tap(52);
  assert.equal(v.text("level-reveal"), "The answer: F (Fa)");
  v.action("NEXT").click();
  assert.equal(v.text("level-prompt"), "How many beats does a half note last?");
  v.option("2").click();
  v.action("NEXT").click();
  assert.equal(v.text("level-prompt"), "2 of 3 right on the first try.");
  assert.equal(readPracticeProgress(v.storage).checks["hands-hold"], 2);
  assert.ok(v.action("RESTART") && v.action("TO_PRACTICE"));
  v.handle.dispose();
});

test("the practice tab is the exercise page, with Start and the level's choices", () => {
  const v = open();
  v.tab("practice").click();
  assert.equal(v.current(), "practice");
  assert.ok(v.action("START"));
  assert.ok(v.q((n) => n.attrs["data-choice"] === "lead").length === 1);
  v.handle.dispose();
});

test("a learner who already practiced the level opens it on the practice tab", () => {
  const storage = memory();
  writePracticeProgress(storage, recordRun(emptyPracticeProgress(), { exerciseId: "hands-hold", key: "C", bpm: 40, clean: true, date: "2026-12-17" }));
  assert.equal(open({ storage }).current(), "practice");
  assert.equal(defaultTab(emptyPracticeProgress(), "hands-hold"), "lesson");
  assert.equal(defaultTab(withCheck(emptyPracticeProgress(), "hands-hold", 1), "hands-hold"), "practice");
});

test("switching language keeps the tab and the question, and translates", () => {
  const v = open();
  v.action("TO_CHECK").click();
  v.tap(67);
  v.action("NEXT").click();
  v.i18n.setLang("es");
  assert.equal(v.current(), "check");
  assert.equal(v.text("level-progress"), "Pregunta 2 de 3");
  assert.equal(v.text("level-prompt"), "Toque la nota de la cuarta línea de la clave de fa.");
  assert.equal(textOf(v.tab("lesson")), "Lección");
  v.handle.dispose();
});

test("the check model: options carry their status after a wrong pick and after the reveal", () => {
  const i18n = i18nIn("en");
  let s = initCheck("hands-motion");
  s = reduceCheck(s, { type: "ANSWER", id: "third" }).state;
  let m = checkModel(s, { i18n });
  assert.deepEqual(m.options.map((o) => [o.id, o.status]), [["third", "wrong"], ["fifth", ""], ["octave", ""]]);
  assert.equal(m.chip.kind, "wrong");
  s = reduceCheck(s, { type: "ANSWER", id: "octave" }).state;
  m = checkModel(s, { i18n });
  assert.deepEqual(m.options.map((o) => o.status), ["wrong", "answer", "wrong"]);
  assert.equal(m.reveal, "The answer: Fifth");
  assert.deepEqual(m.actions.map((a) => a.id), ["NEXT"]);
});
