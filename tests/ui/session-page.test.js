// The practice session screen: Start practice speaks and shows the first instruction, three clean runs fill the rings
// and move on by themselves, a mistake starts over without stopping, the voice can be turned off, Finish shows the
// summary and records the day; the song being learned is the one with the latest saved position.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fakeDoc, all } from "../score/fake-dom.js";
import { createI18n } from "../../src/i18n/i18n.js";
import { STRINGS } from "../../src/i18n/strings.js";
import { readPracticeProgress } from "../../src/practice/progress.js";
import { readProgress, withPosition, emptyProgress, writeProgress } from "../../src/learn/progress.js";

const doc = fakeDoc();
const bodyAttrs = {};
globalThis.document = {
  createElement: (t) => doc.make(t),
  createElementNS: (ns, t) => doc.make(t),
  createTextNode: (text) => ({ tag: "#text", text, attrs: {}, children: [] }),
  body: { setAttribute: (k, v) => (bodyAttrs[k] = v), removeAttribute: (k) => delete bodyAttrs[k] },
};
const { createSessionPage, pickSong, sessionView } = await import("../../src/ui/session-page.js");

const ode = JSON.parse(readFileSync(new URL("../../songs/ode-to-joy.json", import.meta.url), "utf8"));
const gym = JSON.parse(readFileSync(new URL("../../songs/satie-gymnopedie-1.json", import.meta.url), "utf8"));
const entries = [{ status: "ok", entry: { id: ode.id }, song: ode }, { status: "ok", entry: { id: gym.id }, song: gym }];
const memory = () => {
  const data = {};
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v), removeItem: (k) => void delete data[k], data };
};
function fakeWin() {
  const spoken = [];
  class Utterance {
    constructor(text) {
      this.text = text;
    }
  }
  return {
    spoken,
    document: globalThis.document,
    innerWidth: 1200,
    innerHeight: 800,
    navigator: { language: "en" },
    isSecureContext: true,
    addEventListener() {},
    removeEventListener() {},
    setTimeout: () => 0,
    clearTimeout() {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    SpeechSynthesisUtterance: Utterance,
    speechSynthesis: { cancel() {}, speak: (u) => spoken.push(u.text), getVoices: () => [] },
  };
}
const quietEngine = () => ({ startNote() {}, releaseNote() {}, stopNotes() {}, playNotes() {}, dispose() {} });
const textOf = (n) => (n.tag === "#text" ? n.text : n._text || n.children.map(textOf).join(""));
const hasClass = (n, c) => (n.attrs.class ?? "").split(" ").includes(c);

function open({ lang = "en", storage = memory(), picked = { song: ode, levelId: "beginner", phrase: 0 } } = {}) {
  const i18n = createI18n({ table: STRINGS, navigatorLanguage: lang, warn: (k) => assert.fail(`missing string ${k}`) });
  const win = fakeWin();
  const page = createSessionPage({ i18n, win, storage, makeEngine: quietEngine, date: "2026-12-17", picked });
  const root = page.element;
  const q = (pred) => all(root, pred);
  const api = {
    page, win, i18n, storage, q,
    text: (cls) => textOf(q((n) => hasClass(n, cls))[0] ?? { tag: "#text", text: "" }),
    click: (a) => q((n) => n.tag === "button" && n.attrs["data-action"] === a)[0].click(),
    has: (a) => q((n) => n.tag === "button" && n.attrs["data-action"] === a).length === 1,
    rings: () => q((n) => hasClass(n, "coach-ring")).map((n) => n.attrs["data-on"]),
    rail: () => q((n) => hasClass(n, "coach-rail-item")).map((n) => n.attrs["data-status"]),
    key: (midi) => q((n) => n.tag === "rect" && n.attrs["data-midi"] === String(midi))[0],
    down: (midi, id = 1) => (api.key(midi).listeners.pointerdown ?? []).forEach((f) => f({ pointerId: id, button: 0, target: { releasePointerCapture() {} }, preventDefault() {} })),
    up: (midi, id = 1) => (api.key(midi).listeners.pointerup ?? []).forEach((f) => f({ pointerId: id })),
    // Plays the current run once with taps, as written.
    playRun() {
      const st = page.state();
      for (const step of st.items[st.index].steps) {
        step.keys.forEach((k, i) => api.down(k.midi, i + 1));
        step.keys.forEach((k, i) => api.up(k.midi, i + 1));
      }
    },
  };
  return api;
}

test("ready: today's practice in one line, the rail of the session and one Start practice button", () => {
  const v = open();
  assert.equal(v.text("coach-title"), "Your practice for today");
  assert.deepEqual(v.q((n) => n.tag === "button").map((b) => b.attrs["data-action"]).filter(Boolean), ["START"]);
  assert.deepEqual(v.rail().slice(0, 5), ["pending", "pending", "pending", "pending", "pending"]);
  assert.ok(v.rail().length > 5, "the routine and then the song phrases");
  assert.equal(v.text("coach-goal"), "The routine first, then Ode to Joy from phrase 1. It guides you until you finish.");
  const labels = v.q((n) => hasClass(n, "coach-rail-label")).map(textOf);
  assert.deepEqual(labels.slice(0, 7), ["Warm-up", "Scale", "Hands", "Chords", "Ear", "Phrase 1", "Phrase 2"], "one entry per phrase, its stages together");
  assert.equal(bodyAttrs["data-route"], "session");
  v.page.dispose();
});

test("Start practice speaks the first instruction and shows it, with three empty rings and the keys shaded", () => {
  const v = open();
  v.click("START");
  assert.equal(v.text("coach-title"), "Warm-up: Five-finger patterns in C major");
  assert.equal(v.text("coach-goal"), "Play it three times in a row without a mistake.");
  assert.deepEqual(v.win.spoken, ["Let us practice. I will guide you step by step.", "Warm-up: Five-finger patterns in C major. Play it three times in a row without a mistake."]);
  assert.deepEqual(v.rings(), ["false", "false", "false"]);
  assert.equal(v.rail()[0], "current");
  assert.ok(v.q((n) => n.tag === "rect" && hasClass(n, "lk-expected")).length >= 1);
  v.page.dispose();
});

test("three clean runs fill the rings and the session moves on by itself to the scale", () => {
  const v = open();
  v.click("START");
  v.playRun();
  assert.deepEqual(v.rings(), ["true", "false", "false"]);
  assert.equal(v.win.spoken.at(-1), "Good. 2 more.");
  v.playRun();
  v.playRun();
  assert.equal(v.text("coach-title"), "Scale: Major scales in C major");
  assert.deepEqual(v.rail().slice(0, 2), ["mastered", "current"]);
  assert.deepEqual(v.rings(), ["false", "false", "false"]);
  assert.equal(readPracticeProgress(v.storage).exercises["five-finger"].C.cleanRuns, 3, "each clean run is saved");
  v.page.dispose();
});

test("a wrong key does not stop anything: Try again on that press, the run starts over, the rings empty, the key named", () => {
  const v = open();
  v.click("START");
  v.playRun();
  v.down(61);
  v.up(61);
  assert.equal(v.text("coach-chip"), "Try again");
  assert.equal(v.win.spoken.at(-1), "Again, from the start.", "said on the wrong press, without playing to the end");
  assert.match(v.text("coach-mistake"), /^Note 1 of \d+: you played C# \(Do#\), it was /);
  assert.deepEqual(v.rings(), ["false", "false", "false"]);
  v.playRun();
  assert.equal(v.text("coach-mistake"), "", "a clean attempt clears the mistake line");
  assert.equal(v.page.state().phase, "playing");
  v.page.dispose();
});

test("the voice can be turned off; the text stays on screen", () => {
  const v = open();
  v.click("START");
  v.click("VOICE");
  const before = v.win.spoken.length;
  v.playRun();
  assert.equal(v.win.spoken.length, before);
  assert.equal(v.text("coach-said"), "Good. 2 more.");
  v.page.dispose();
});

test("Finish practice shows the summary and records the day with the block that was mastered", () => {
  const v = open();
  v.click("START");
  for (let i = 0; i < 3; i += 1) v.playRun();
  v.click("STOP");
  assert.equal(v.text("coach-title"), "Practice finished");
  assert.match(v.text("coach-goal"), /^1 of \d+ steps mastered\.$/);
  const items = v.q((n) => hasClass(n, "coach-summary-item")).map((n) => n.attrs["data-status"]);
  assert.deepEqual(items.slice(0, 3), ["mastered", "stopped", "pending"]);
  const p = readPracticeProgress(v.storage);
  assert.deepEqual([p.routine.lastDate, p.routine.dayStreak, p.routine.lastWarmupKey], ["2026-12-17", 1, "C"]);
  assert.ok(v.has("AGAIN"));
  v.page.dispose();
});

test("in Spanish the session speaks and shows Spanish", () => {
  const v = open({ lang: "es" });
  v.click("START");
  assert.equal(v.text("coach-title"), "Calentamiento: Patrones de cinco dedos en Do mayor".replace("Do mayor", v.i18n.t("key.major", { tonic: "C" })));
  assert.equal(v.win.spoken[0], "Vamos a practicar. Le guío paso a paso.");
  v.page.dispose();
});

test("the song is the one with the latest saved position, from its phrase; with none, the first song from the start", () => {
  let learn = withPosition(emptyProgress(), { songId: ode.id, levelId: "beginner", tonic: "C", phrase: 1, date: "2026-12-10" });
  learn = withPosition(learn, { songId: gym.id, levelId: "beginner", tonic: "D", phrase: 4, date: "2026-12-16" });
  assert.deepEqual([pickSong(entries, learn).song.id, pickSong(entries, learn).phrase], [gym.id, 4]);
  assert.deepEqual([pickSong(entries, emptyProgress()).song.id, pickSong(entries, emptyProgress()).phrase], [ode.id, 0]);
  assert.equal(pickSong([], emptyProgress()), null);
});

test("through the router view: the catalog loads, the latest song is picked and leaving ends the session", async () => {
  const storage = memory();
  writeProgress(storage, withPosition(emptyProgress(), { songId: gym.id, levelId: "beginner", tonic: "D", phrase: 2, date: "2026-12-16" }));
  const i18n = createI18n({ table: STRINGS, navigatorLanguage: "en" });
  const root = doc.make("div");
  const handle = sessionView({ i18n, load: async () => ({ entries }), makeEngine: quietEngine, win: fakeWin(), storage, today: () => "2026-12-17" })({}, root);
  await new Promise((r) => setTimeout(r, 0));
  const titles = all(root, (n) => hasClass(n, "coach-rail-item")).map((n) => n.attrs.title);
  assert.ok(titles.some((x) => x.startsWith("Gymnopédie No. 1: Phrase 3:")), "the song continues from its saved phrase");
  assert.ok(!titles.some((x) => x.startsWith("Gymnopédie No. 1: Phrase 2:")));
  handle.dispose();
  assert.equal(readProgress(storage).songs[gym.id].beginner.D.phrase, 2, "nothing mastered, the position is unchanged");
});

test("during a run the staff and the falling notes show the item: the current note lands on its key, a mistake marks its step", () => {
  const v = open();
  assert.equal(v.q((n) => n.tag === "g" && hasClass(n, "nt-step")).length, 0, "nothing before Start");
  v.click("START");
  const now = () => v.q((n) => n.tag === "rect" && hasClass(n, "rain-now")).map((n) => Number(n.attrs["data-key"]));
  const states = () => v.q((n) => n.tag === "g" && hasClass(n, "nt-step")).map((n) => n.attrs.class.replace("nt-step ", ""));
  const first = v.page.state().items[0].steps[0].keys.map((k) => k.midi);
  assert.deepEqual(now(), first);
  assert.equal(states()[0], "nt-current");
  v.down(61);
  v.up(61);
  assert.equal(states()[0], "nt-current", "the new attempt starts at the first note");
  v.page.dispose();
});

test("the session shows the theory of the item and where the hands go; a song phrase shows only the hands", () => {
  const v = open({ lang: "es" });
  v.click("START");
  const item = v.page.state().items[0];
  const title = v.text("theory-title");
  if (item.block === "song") assert.equal(title, "Dónde van las manos");
  else assert.match(title, /^Teoría: /);
  assert.match(v.text("theory-hand"), /^Mano (derecha|izquierda): /);
  v.page.dispose();
});
