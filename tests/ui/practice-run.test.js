import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeDoc, all } from "../score/fake-dom.js";
import { createI18n } from "../../src/i18n/i18n.js";
import { STRINGS } from "../../src/i18n/strings.js";
import { PRACTICE_KEY, readPracticeProgress } from "../../src/practice/progress.js";

const doc = fakeDoc();
const bodyAttrs = {};
globalThis.document = {
  createElement: (t) => doc.make(t),
  createElementNS: (ns, t) => doc.make(t),
  createTextNode: (text) => ({ tag: "#text", text, attrs: {}, children: [] }),
  body: { setAttribute: (k, v) => (bodyAttrs[k] = v), removeAttribute: (k) => delete bodyAttrs[k] },
};
const { practiceView } = await import("../../src/ui/practice-view.js");

const memory = () => {
  const data = {};
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v), removeItem: (k) => void delete data[k], data };
};
function fakeWin() {
  const listeners = {};
  const timers = [];
  return {
    document: globalThis.document,
    innerWidth: 1200,
    innerHeight: 800,
    navigator: { language: "en" },
    isSecureContext: true,
    listeners,
    timers,
    addEventListener: (t, f) => (listeners[t] ??= []).push(f),
    removeEventListener: (t, f) => void (listeners[t] = (listeners[t] ?? []).filter((x) => x !== f)),
    fire: (t, ev = {}) => (listeners[t] ?? []).forEach((f) => f(ev)),
    setTimeout: (fn, ms) => (timers.push({ fn, ms }), timers.length),
    clearTimeout: () => {},
    flush() {
      while (timers.length) timers.shift().fn();
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  };
}
function fakeEngine() {
  const calls = [];
  return {
    calls,
    startNote: (midi) => calls.push(["startNote", midi]),
    releaseNote: (midi) => calls.push(["releaseNote", midi]),
    playNotes: (notes) => calls.push(["playNotes", notes]),
    stopNotes: () => calls.push(["stopNotes"]),
    dispose: () => calls.push(["dispose"]),
  };
}

const textOfNode = (n) => (n.tag === "#text" ? n.text : n._text || n.children.map(textOfNode).join(""));
const hasClass = (n, cls) => (n.attrs.class ?? "").split(" ").includes(cls);

function open({ id = "scale-major", lang = "en", storage = memory(), engine = fakeEngine(), win = fakeWin() } = {}) {
  const i18n = createI18n({ table: STRINGS, navigatorLanguage: lang, warn: () => assert.fail("a missing string") });
  const root = doc.make("div");
  const handle = practiceView({ i18n, win, storage, makeEngine: () => engine })({ songId: id }, root);
  const q = (pred) => all(root, pred);
  const api = {
    root, win, engine, storage, i18n, handle,
    text: (cls) => textOfNode(q((n) => hasClass(n, cls))[0] ?? { tag: "#text", text: "" }),
    actions: () => q((n) => n.tag === "button" && n.attrs["data-action"]).map((n) => n.attrs["data-action"]),
    action: (a) => q((n) => n.tag === "button" && n.attrs["data-action"] === a)[0],
    click: (a) => api.action(a).click(),
    key: (midi) => q((n) => n.tag === "rect" && n.attrs["data-midi"] === String(midi))[0],
    expected: () => q((n) => n.tag === "rect" && hasClass(n, "lk-expected")).map((n) => Number(n.attrs["data-midi"])),
    down: (midi, pointerId = 1) => (api.key(midi).listeners.pointerdown ?? []).forEach((f) => f({ pointerId, button: 0, target: { releasePointerCapture() {} }, preventDefault() {} })),
    up: (midi, pointerId = 1) => (api.key(midi).listeners.pointerup ?? []).forEach((f) => f({ pointerId })),
    press(midi) {
      api.down(midi);
      api.up(midi);
    },
    phase: () => q((n) => n.attrs["data-phase"] && hasClass(n, "practice-run"))[0]?.attrs["data-phase"],
    choice: (name, value) => q((n) => n.tag === "div" && n.attrs["data-choice"] === name)[0].children.find((b) => b.attrs["data-value"] === String(value)),
    // A hand-independence level opens on its lesson for a new learner: go to its practice tab.
    toPractice: () => q((n) => n.tag === "button" && n.attrs["data-tab"] === "practice")[0].click(),
    pressAll() {
      let guard = 0;
      while (api.phase() === "running" && guard++ < 100) for (const m of api.expected()) api.press(m);
    },
  };
  return api;
}

test("a scale page starts ready: the goal in one sentence, Start and Listen, the first key shaded with its finger, the choices", () => {
  const v = open();
  assert.equal(v.phase(), "ready");
  assert.equal(v.text("learn-instruction"), "Play the notes of a major scale in order, with the standard fingering.");
  assert.deepEqual(v.actions(), ["START", "LISTEN"]);
  assert.deepEqual(v.expected(), [60], "the first key is shaded so the learner sees where to begin");
  assert.deepEqual(["hand", "octaves", "direction"].map((c) => v.choice(c, c === "hand" ? "R" : c === "octaves" ? 1 : "up").attrs["aria-pressed"]), ["true", "true", "true"]);
  assert.equal(bodyAttrs["data-route"], "practice-run");
});

test("Start shows one step at a time with its finger; each right key says Correct and moves on; a press sounds", () => {
  const v = open();
  v.click("START");
  assert.equal(v.phase(), "running");
  assert.equal(v.text("learn-instruction"), "Right hand: thumb on C (Do).");
  assert.equal(v.text("learn-progress"), "Step 1 of 8 | Tempo 50");
  assert.deepEqual(v.actions(), ["STOP"]);
  v.press(60);
  assert.equal(v.text("learn-chip"), "Correct");
  assert.equal(v.text("learn-instruction"), "Right hand: index finger on D (Re).");
  assert.deepEqual(v.expected(), [62]);
  assert.ok(v.engine.calls.some(([n, m]) => n === "startNote" && m === 60), "the learner's own press sounds");
});

test("a wrong key starts the attempt over at once: From the top, which key was played and which was expected, recorded as not clean", () => {
  const v = open();
  v.click("START");
  v.press(61);
  assert.equal(v.phase(), "running", "no button to press: the new attempt already runs");
  assert.equal(v.text("learn-chip"), "From the top");
  assert.equal(v.text("learn-chip-detail"), "Note 1 of 8: you played C# (Do#), it was C (Do).");
  assert.deepEqual(v.expected(), [60]);
  const entry = readPracticeProgress(v.storage).exercises["scale-major"].C;
  assert.deepEqual([entry.cleanStreak, entry.cleanRuns, entry.bestTempo], [0, 0, 0]);
  v.pressAll();
  assert.equal(v.phase(), "done");
  assert.equal(v.text("learn-instruction"), "Clean run: no wrong key. Well done.");
});

test("a clean run ends with Correct, the next tempo to try, and Again, Faster, Next hand, Next key and Listen; the run is saved", () => {
  const v = open();
  v.click("START");
  v.pressAll();
  assert.equal(v.phase(), "done");
  assert.equal(v.text("learn-instruction"), "Clean run: no wrong key. Well done.");
  assert.equal(v.text("learn-sub"), "Next tempo to try: 60.");
  assert.equal(v.text("learn-chip"), "Correct");
  assert.deepEqual(v.actions(), ["AGAIN", "FASTER", "NEXT_STAGE", "NEXT_KEY", "LISTEN"]);
  const entry = readPracticeProgress(v.storage).exercises["scale-major"].C;
  assert.deepEqual([entry.cleanStreak, entry.cleanRuns, entry.bestTempo], [1, 1, 50]);
});

test("Again restarts at step 1 in the same key and tempo; Faster starts at the suggested tempo", () => {
  const v = open();
  v.click("START");
  v.pressAll();
  v.click("AGAIN");
  assert.equal(v.text("learn-progress"), "Step 1 of 8 | 1 clean run in a row | Tempo 50");
  v.pressAll();
  v.click("FASTER");
  assert.equal(v.text("learn-progress"), "Step 1 of 8 | 2 clean runs in a row | Tempo 60");
});

test("Next key announces the next key in one line and shows its scale: G major with the F sharp", () => {
  const v = open();
  v.click("START");
  v.pressAll();
  v.click("NEXT_KEY");
  assert.equal(v.text("practice-notice"), "Next key: G major");
  assert.equal(v.text("learn-instruction"), "Right hand: thumb on G (Sol).");
  assert.deepEqual(v.expected(), [67]);
  v.pressAll();
  assert.equal(v.phase(), "done");
  assert.deepEqual(Object.keys(readPracticeProgress(v.storage).exercises["scale-major"]).sort(), ["C", "G"], "each key has its own record");
});

test("the next hand stage: after the right hand comes the left hand, and its first key is the left C with the little finger", () => {
  const v = open();
  v.click("START");
  v.pressAll();
  v.click("NEXT_STAGE");
  assert.equal(v.text("practice-notice"), "Now: left hand");
  assert.equal(v.text("learn-instruction"), "Left hand: little finger on C (Do).");
  assert.deepEqual(v.expected(), [48]);
});

test("Listen plays the generated notes through the engine one beat apart and returns to ready when it ends; Stop cancels it", () => {
  const v = open();
  v.click("LISTEN");
  assert.equal(v.phase(), "listening");
  assert.equal(v.text("learn-instruction"), "Listen.");
  assert.deepEqual(v.actions(), ["STOP"]);
  const [, notes] = v.engine.calls.find(([n]) => n === "playNotes");
  assert.equal(notes.length, 8);
  assert.deepEqual(notes.slice(0, 2).map((n) => [n.midi, n.at]), [[60, 0], [62, 1.2]]);
  v.win.flush();
  assert.equal(v.phase(), "ready");
  v.click("LISTEN");
  v.click("STOP");
  assert.equal(v.phase(), "ready");
  assert.ok(v.engine.calls.some(([n]) => n === "stopNotes"));
});

test("changing a choice generates the exercise again: two octaves have 15 steps, the left hand starts on its own C", () => {
  const v = open();
  v.choice("octaves", 2).click();
  v.click("START");
  assert.equal(v.text("learn-progress"), "Step 1 of 15 | Tempo 50");
  v.click("STOP");
  v.choice("hand", "L").click();
  assert.deepEqual(v.expected(), [48]);
  v.choice("hand", "T").click();
  assert.deepEqual(v.expected(), [48, 60], "hands together: both hands' first keys are shaded");
  v.click("START");
  assert.equal(v.text("learn-instruction"), "Both hands: thumb on C (Do) right, little finger on C (Do) left.");
  v.press(60);
  assert.deepEqual(v.expected(), [48, 60], "one hand is not the whole step");
  v.press(48);
  assert.deepEqual(v.expected(), [50, 62]);
});

test("a chord exercise asks for the keys together: three keys, in any order, then the next chord", () => {
  const v = open({ id: "triads" });
  v.click("START");
  assert.equal(v.text("learn-instruction"), "Right hand: thumb on C (Do). Press these 3 keys together.");
  assert.deepEqual(v.expected(), [60, 64, 67]);
  v.press(67);
  v.press(60);
  assert.deepEqual(v.expected(), [60, 64, 67], "still the same chord");
  v.press(64);
  assert.deepEqual(v.expected(), [64, 67, 72], "the first inversion");
});

test("a progression shows its chord symbol and asks for the left hand root with the right hand chord", () => {
  const v = open({ id: "progression-i-v-vi-iv" });
  v.click("START");
  assert.equal(v.text("learn-sub"), "Chord: C");
  assert.deepEqual(v.expected(), [48, 60, 64, 67]);
  assert.match(v.text("learn-instruction"), /^Both hands: /);
});

test("Suggested fingering is shown only where the books disagree: left hand arpeggio over two octaves", () => {
  const v = open({ id: "arpeggios" });
  assert.equal(all(v.root, (n) => hasClass(n, "practice-flag"))[0].hidden, true, "hidden for the right hand");
  v.choice("hand", "L").click();
  v.choice("octaves", 2).click();
  const flag = all(v.root, (n) => hasClass(n, "practice-flag"))[0];
  assert.equal(flag.hidden, false);
  assert.match(textOfNode(flag), /Suggested fingering/);
  assert.match(textOfNode(flag), /Books do not agree/);
});

test("language switch in the middle of a scale keeps the step, the key and the pressed keys, and translates the text", () => {
  const v = open();
  v.choice("octaves", 2).click();
  v.click("START");
  v.press(60);
  v.press(62);
  const before = v.expected();
  v.i18n.setLang("es");
  assert.deepEqual(v.expected(), before);
  assert.equal(v.text("learn-progress"), "Paso 3 de 15 | Tempo 50");
  assert.equal(v.text("learn-instruction"), "Mano derecha: dedo medio en Mi (E).");
  assert.equal(v.text("practice-title"), "Escalas mayores");
  assert.equal(v.phase(), "running");
  v.press(64);
  assert.equal(v.text("learn-progress"), "Paso 4 de 15 | Tempo 50");
});

test("a chord in progress survives the language switch: the keys already pressed still count", () => {
  const v = open({ id: "triads" });
  v.click("START");
  v.press(60);
  v.i18n.setLang("es");
  v.press(64);
  v.press(67);
  assert.deepEqual(v.expected(), [64, 67, 72], "the chord was completed across the switch");
});

test("keys pressed before Start only sound; the run does not begin and nothing is recorded", () => {
  const v = open();
  v.press(60);
  assert.equal(v.phase(), "ready");
  assert.ok(v.engine.calls.some(([n]) => n === "startNote"));
  assert.equal(v.storage.getItem(PRACTICE_KEY), null);
});

test("leaving releases everything: the engine is disposed, the listeners are gone and a key afterwards does nothing", () => {
  const v = open();
  v.click("START");
  v.handle.dispose();
  assert.ok(v.engine.calls.some(([n]) => n === "dispose"));
  assert.equal(bodyAttrs["data-route"], undefined);
  assert.equal((v.win.listeners.resize ?? []).length, 0);
  assert.equal((v.win.listeners.keydown ?? []).length, 0);
});

test("the page text never uses innerHTML: the source is scanned (counter-proof for markup in the strings)", async () => {
  const { readFileSync } = await import("node:fs");
  for (const f of ["practice-run.js", "practice-screen.js", "practice-inputs.js", "practice-doc.js"]) {
    assert.equal(/innerHTML|insertAdjacentHTML|outerHTML/.test(readFileSync(new URL(`../../src/ui/${f}`, import.meta.url), "utf8")), false, f);
  }
});

test("hand independence: the held key stays shaded while the other hand moves; lifting it starts the attempt over and names the key", () => {
  const v = open({ id: "hands-hold" });
  v.toPractice();
  assert.deepEqual(["lead", "figure"].map((c) => v.choice(c, c === "lead" ? "R" : "whole").attrs["aria-pressed"]), ["true", "true"]);
  v.click("START");
  v.down(48, 1);
  v.down(60, 2);
  v.up(60, 2);
  assert.deepEqual(v.expected(), [48, 62], "the left C3 to keep down and the right D4 to play");
  assert.equal(v.text("learn-sub"), "Keep the held key down.");
  v.up(48, 1);
  assert.equal(v.text("learn-chip"), "From the top");
  assert.equal(v.text("learn-chip-detail"), "Note 2 of 9: you let go of C (Do); keep it down.");
  assert.deepEqual(v.expected(), [48, 60], "back at the first step");
  assert.equal(v.phase(), "running");
  v.handle.dispose();
});

test("hand independence: holding the left key as written gives a clean run, which is saved", () => {
  const v = open({ id: "hands-hold" });
  v.toPractice();
  v.click("START");
  // Strike C3 and hold it through each bar; lift it only where it is struck again.
  const steps = [[48, 60], [62], [64], [65], [48, 67], [65], [64], [62], [48, 60]];
  steps.forEach((keys) => {
    if (keys.includes(48)) v.up(48, 1);
    for (const midi of keys) v.down(midi, midi === 48 ? 1 : 2);
    if (keys.includes(60) || keys.length === 1 || keys.includes(67)) for (const midi of keys.filter((m) => m !== 48)) v.up(midi, 2);
  });
  assert.equal(v.phase(), "done");
  assert.equal(v.text("learn-instruction"), STRINGS["practice.done.clean"].en);
  assert.equal(readPracticeProgress(v.storage).exercises["hands-hold"].C.cleanRuns, 1);
  v.handle.dispose();
});

test("a level page hides the header language selector on every tab, also after leaving its practice tab", () => {
  const v = open({ id: "hands-hold" });
  assert.equal(bodyAttrs["data-route"], "practice-run");
  v.toPractice();
  const tab = (name) => all(v.root, (n) => n.tag === "button" && n.attrs["data-tab"] === name)[0];
  tab("lesson").click();
  assert.equal(bodyAttrs["data-route"], "practice-run", "the practice tab removed it when it closed; the level sets it again");
  v.handle.dispose();
  assert.equal(bodyAttrs["data-route"], undefined);
});

// ---- the notes view: a basic staff and the falling notes ------------------------------------------------------------
const stepState = (v) => all(v.root, (n) => n.tag === "g" && hasClass(n, "nt-step")).map((n) => n.attrs.class.replace("nt-step ", ""));
const rainNow = (v) => all(v.root, (n) => n.tag === "rect" && hasClass(n, "rain-now")).map((n) => Number(n.attrs["data-key"]));

test("the exercise is written on a staff, one column per step, and the current step follows the run", () => {
  const v = open();
  assert.deepEqual(stepState(v), ["nt-current", ...Array(7).fill("nt-next")], "before Start the first note is marked");
  v.click("START");
  v.press(60);
  v.press(62);
  assert.deepEqual(stepState(v).slice(0, 4), ["nt-played", "nt-played", "nt-current", "nt-next"]);
  assert.equal(all(v.root, (n) => n.tag === "svg" && hasClass(n, "nt-svg"))[0].attrs["aria-label"], "The notes on the staff, step 3 of 8");
});

test("the falling notes land on the key to press now, and the next ones fall from above", () => {
  const v = open();
  v.click("START");
  assert.deepEqual(rainNow(v), [60]);
  v.press(60);
  assert.deepEqual(rainNow(v), [62]);
  const rows = all(v.root, (n) => n.tag === "rect" && hasClass(n, "rain-next")).map((n) => Number(n.attrs["data-row"]));
  assert.deepEqual(rows, [1, 2, 3, 4]);
});

test("a mistake marks its step red on the staff while the new attempt starts at the first note", () => {
  const v = open();
  v.click("START");
  v.press(60);
  v.press(65);
  const states = stepState(v);
  assert.equal(states[0], "nt-current");
  assert.equal(states[1], "nt-failed");
  assert.deepEqual(rainNow(v), [60]);
});

test("Staff, Falling notes or Both: the choice hides the other view and is kept for the next page", () => {
  const v = open();
  const btn = (m) => all(v.root, (n) => n.tag === "button" && n.attrs["data-notation"] === m)[0];
  assert.equal(btn("both").attrs["aria-pressed"], "true");
  btn("staff").click();
  assert.equal(all(v.root, (n) => hasClass(n, "rain-wrap"))[0].hidden, true);
  assert.equal(all(v.root, (n) => n.tag === "rect" && hasClass(n, "rain-bar")).length, 0);
  v.handle.dispose();
  const again = open({ storage: v.storage });
  const pressed = all(again.root, (n) => n.tag === "button" && n.attrs["data-notation"] === "staff")[0];
  assert.equal(pressed.attrs["aria-pressed"], "true");
  assert.equal(all(again.root, (n) => hasClass(n, "nt-staff"))[0].hidden, false);
});

// ---- theory and hand position -----------------------------------------------------------------------------------------
test("the theory of the exercise is on the page, open: the scale's notes with degrees, its pattern and its key signature", () => {
  const v = open({ lang: "es" });
  const panel = all(v.root, (n) => n.tag === "details" && hasClass(n, "theory"))[0];
  assert.ok(panel && panel.attrs.open !== undefined, "open without a click");
  assert.equal(v.text("theory-title"), "Teoría: Escala mayor de Do (C): siete notas, grados del 1 al 7.");
  const chips = all(v.root, (n) => hasClass(n, "theory-chip")).map((n) => textOfNode(n));
  assert.deepEqual(chips.slice(0, 3), ["1 Do (C)", "2 Re (D)", "3 Mi (E)"]);
  const rules = all(v.root, (n) => hasClass(n, "theory-rule")).map((n) => textOfNode(n));
  assert.equal(rules[0], "Distancias entre las notas: T T S T T T S (T tono, S semitono). Toda escala mayor sigue este patrón.");
  assert.equal(rules[1], "Armadura: sin sostenidos ni bemoles.");
  assert.equal(v.text("theory-hand"), "Mano derecha: 1 en Do (C), 2 en Re (D), 3 en Mi (E).");
});

test("before Start the fingers of the starting position sit on their keys; once the run starts only the step is marked", () => {
  const v = open();
  const marked = () => all(v.root, (n) => n.tag === "rect" && hasClass(n, "lk-position")).map((n) => Number(n.attrs["data-midi"]));
  assert.deepEqual(marked(), [60, 62, 64]);
  v.click("START");
  assert.deepEqual(marked(), []);
});
