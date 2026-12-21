// The theory of the exercise on screen: one line on what it is, its notes as chips with their degrees, the rule behind
// it, and where each hand goes. The model is plain data (testable without a DOM); the panel is a <details> that is open
// until the learner closes it.
import { noteLabel } from "../learn/instructions.js";
import { el } from "./dom.js";

const tonicName = (t, key, lang) => noteLabel(t, `${key}4`, lang);

/**
 * theoryText(theory, position, { i18n }) -> { title, lead, chips: [string], rules: [string], hands: [string], legend } or
 * null when there is no theory. `position` is handPosition(steps). A `song` theory ({ kind: "song" }) has only the hands.
 */
export function theoryText(theory, position, { i18n }) {
  if (!theory) return null;
  const t = i18n.t;
  const lang = i18n.lang();
  const tonic = tonicName(t, theory.key, lang);
  const note = (pitch) => noteLabel(t, pitch, lang);
  const quality = (q) => t(`quality.${q}`).toLowerCase();
  const out = { title: t("theory.title"), lead: "", chips: [], rules: [], hands: [], legend: "" };
  if (theory.kind === "scale") {
    out.lead = t("theory.scale.lead", { tonic });
    out.chips = theory.notes.map((n) => `${n.degree} ${note(n.pitch)}`);
    out.rules = [t("theory.scale.rule", { pattern: theory.pattern.map((s) => (s === "T" || s === "S" ? t(`theory.step.${s}`) : s)).join(" ") })];
    const sig = theory.signature;
    out.rules.push(sig.count === 0 ? t("theory.signature.none") : t(`theory.signature.${sig.kind}`, { count: sig.count, letters: sig.letters.map((l) => `${l}${sig.kind === "sharp" ? "#" : "b"}`).join(", ") }));
  } else if (theory.kind === "fiveFinger") {
    out.lead = t("theory.five.lead", { tonic, quality: quality(theory.quality) });
    out.chips = theory.notes.map((n) => `${n.degree} ${note(n.pitch)}`);
    if (theory.third) out.rules = [t("theory.five.rule", { n: theory.third, quality: quality(theory.quality) })];
  } else if (theory.kind === "triad" || theory.kind === "arpeggio") {
    const c = theory.chord;
    if (c) {
      const name = (letter) => note(`${letter}4`);
      out.lead = t("theory.triad.lead", { tonic, quality: quality(c.quality), root: name(c.root), third: name(c.third), fifth: name(c.fifth) });
      out.chips = [`1 ${name(c.root)}`, `3 ${name(c.third)}`, `5 ${name(c.fifth)}`];
    }
    out.rules = [t(theory.kind === "triad" ? "theory.triad.rule" : "theory.arpeggio.rule")];
  } else if (theory.kind === "progression") {
    out.lead = t("theory.progression.lead", { numerals: theory.chords.map((c) => c.numeral).join("-"), tonic });
    const seen = new Set();
    out.chips = theory.chords.filter((c) => !seen.has(c.numeral) && seen.add(c.numeral)).map((c) => t("theory.chord", { numeral: c.numeral, symbol: c.symbol, fn: t(`theory.fn.${c.fn}`) }));
  } else if (theory.kind === "song") {
    // a phrase of a song: no generated theory yet, only where the hands go
    out.title = t("theory.hands");
  } else if (theory.kind === "level") {
    out.lead = t(theory.concepts[0].title);
    out.rules = theory.concepts.map((c) => t(c.text));
  }
  for (const hand of ["L", "R"]) {
    const fingers = position.filter((p) => p.hand === hand);
    if (fingers.length) out.hands.push(t(`theory.hand.${hand}`, { fingers: fingers.map((p) => t("theory.fingerOn", { finger: p.finger, note: note(p.pitch) })).join(", ") }));
  }
  if (out.hands.length) out.legend = t("theory.fingers");
  return out;
}

/** createTheoryPanel() -> { element, set(text) }: hidden when `text` is null; stays open or closed as the learner left it. */
export function createTheoryPanel() {
  const element = el("details", { class: "theory panel", open: true });
  return {
    element,
    set(text) {
      element.hidden = !text;
      if (!text) return element.replaceChildren();
      const parts = [
        el("summary", { class: "theory-title" }, text.lead ? `${text.title}: ${text.lead}` : text.title),
        text.chips.length ? el("ul", { class: "theory-chips" }, text.chips.map((c) => el("li", { class: "theory-chip" }, c))) : null,
        ...text.rules.map((r) => el("p", { class: "theory-rule" }, r)),
        text.hands.length ? el("div", { class: "theory-hands" }, ...text.hands.map((h) => el("p", { class: "theory-hand" }, h)), el("p", { class: "meta theory-legend" }, text.legend)) : null,
      ];
      element.replaceChildren(...parts.filter(Boolean));
    },
  };
}
