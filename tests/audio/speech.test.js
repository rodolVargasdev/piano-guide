import { test } from "node:test";
import assert from "node:assert/strict";
import { createSpeaker } from "../../src/audio/speech.js";

function fakeWin({ voices = [] } = {}) {
  const log = [];
  class Utterance {
    constructor(text) {
      this.text = text;
    }
  }
  return { log, SpeechSynthesisUtterance: Utterance, speechSynthesis: { cancel: () => log.push("cancel"), speak: (u) => log.push(u), getVoices: () => voices } };
}

test("a sentence is spoken in the learner's language, replacing the one being said", () => {
  const win = fakeWin({ voices: [{ lang: "en-GB", name: "A" }, { lang: "es-MX", name: "B" }] });
  const s = createSpeaker({ win, lang: "es" });
  assert.equal(s.say("Toque la frase tres veces."), true);
  const u = win.log.find((x) => typeof x === "object");
  assert.deepEqual([win.log[0], u.text, u.lang, u.voice.name], ["cancel", "Toque la frase tres veces.", "es-ES", "B"]);
  s.setLang("en");
  s.say("Again.");
  assert.equal(win.log.at(-1).lang, "en-US");
});

test("turned off, or without speech synthesis, nothing is said and nothing throws", () => {
  const win = fakeWin();
  const s = createSpeaker({ win });
  s.setOn(false);
  assert.equal(s.say("Hello"), false);
  assert.equal(s.on(), false);
  assert.equal(win.log.filter((x) => typeof x === "object").length, 0);
  const none = createSpeaker({ win: {} });
  assert.equal(none.available, false);
  assert.equal(none.say("Hello"), false);
  none.stop();
});

test("a browser that throws while speaking does not break the session", () => {
  const s = createSpeaker({ win: { SpeechSynthesisUtterance: class {}, speechSynthesis: { cancel() {}, speak() { throw new Error("blocked"); } } } });
  assert.equal(s.say("Hi"), false);
});
