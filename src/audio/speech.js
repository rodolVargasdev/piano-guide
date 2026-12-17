// Spoken instructions for the practice session, through the browser's own speech synthesis (Web Speech API, built into
// Chrome and Edge; no dependency). A new sentence replaces the one being said, so the voice never falls behind the
// session. Where the browser has no speech synthesis, or the learner turns the voice off, nothing is said and nothing
// breaks: the same text is always on screen. `win` is injectable for tests.

const VOICES = { en: "en-US", es: "es-ES" };

/**
 * createSpeaker({ win, lang }) -> { available, say(text), setLang(lang), setOn(on), on(), stop() }. `lang` is the
 * learner's language ("en" or "es"); the sentence is spoken with the first installed voice of that language when there
 * is one, else with the browser default for the language tag.
 */
export function createSpeaker({ win = globalThis, lang = "en" } = {}) {
  const synth = win.speechSynthesis ?? null;
  const Utterance = win.SpeechSynthesisUtterance ?? null;
  const available = Boolean(synth && Utterance);
  let current = VOICES[lang] ?? VOICES.en;
  let enabled = true;
  const voiceFor = (tag) => {
    try {
      return (synth.getVoices?.() ?? []).find((v) => v.lang?.toLowerCase().startsWith(tag.slice(0, 2))) ?? null;
    } catch {
      return null;
    }
  };
  return {
    available,
    say(text) {
      if (!available || !enabled || !text) return false;
      try {
        synth.cancel();
        const u = new Utterance(text);
        u.lang = current;
        u.rate = 1;
        const voice = voiceFor(current);
        if (voice) u.voice = voice;
        synth.speak(u);
        return true;
      } catch {
        return false;
      }
    },
    setLang(next) {
      current = VOICES[next] ?? VOICES.en;
    },
    setOn(on) {
      enabled = on === true;
      if (!enabled) this.stop();
    },
    on: () => enabled && available,
    stop() {
      try {
        synth?.cancel();
      } catch {
        // nothing to stop
      }
    },
  };
}
