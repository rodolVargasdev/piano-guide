// The notes of a run on screen: a basic grand staff and the falling notes over the keyboard, with a choice of Staff,
// Falling notes or Both that is kept in the browser. It owns no rule: the page tells it the steps, the current step and
// the step that failed, and the keyboard's region and key width so the bars land on their keys. SVG built from the
// nodes of notation-draw.js; positions are attributes, never inline styles (the page CSP forbids them).
import { notationModel, rainModel } from "../practice/notation.js";
import { build } from "../score/render.js";
import { drawRain, drawStaff } from "./notation-draw.js";
import { el } from "./dom.js";

export const NOTATION_MODES = Object.freeze(["both", "staff", "rain"]);
const STORAGE_KEY = "piano-guide:notation:v1";
const NS = "http://www.w3.org/2000/svg";

/** The saved view, "both" when nothing (or something unknown) is saved or storage is blocked. */
export function readNotationMode(storage) {
  try {
    const v = storage?.getItem?.(STORAGE_KEY);
    return NOTATION_MODES.includes(v) ? v : "both";
  } catch {
    return "both";
  }
}

export function writeNotationMode(storage, mode) {
  try {
    storage?.setItem?.(STORAGE_KEY, mode);
  } catch {
    // storage blocked: the choice lasts for this page only
  }
}

/**
 * createNotationView({ doc, i18n, storage }) -> { element, rain, set({ steps, index, failedStep, key }),
 * setKeyboard({ region, keyW, scroller }), mode(), dispose() }. `element` holds the choice and the staff; `rain` is the
 * strip the page puts right above the keyboard. `scroller` is the keyboard element, whose sideways scroll the rain follows.
 */
export function createNotationView({ doc = globalThis.document, i18n, storage = null }) {
  const t = i18n.t;
  let mode = readNotationMode(storage);
  let data = { steps: [], index: 0, failedStep: null, key: null };
  let board = null;
  let lastIndex = -1;
  let scroller = null;
  const choice = el("div", { class: "seg notation-choice", role: "group" });
  const staff = el("div", { class: "nt-staff" });
  const element = el("section", { class: "notation" }, choice, staff);
  const rain = el("div", { class: "rain-wrap", "aria-hidden": "true" });

  const svg = (cls, width, height, nodes, label) => {
    const s = doc.createElementNS(NS, "svg");
    s.setAttribute("class", cls);
    s.setAttribute("viewBox", `0 0 ${width} ${height}`);
    s.setAttribute("width", String(width));
    s.setAttribute("height", String(height));
    if (label) {
      s.setAttribute("role", "img");
      s.setAttribute("aria-label", label);
    } else s.setAttribute("aria-hidden", "true");
    for (const n of nodes) s.append(build(doc, n));
    return s;
  };

  function paintChoice() {
    choice.setAttribute("aria-label", t("notation.label"));
    choice.replaceChildren(
      ...NOTATION_MODES.map((m) => {
        const b = el("button", { type: "button", class: "btn", "aria-pressed": String(m === mode), "data-notation": m }, t(`notation.mode.${m}`));
        b.addEventListener("click", () => {
          mode = m;
          writeNotationMode(storage, m);
          paint();
        });
        return b;
      }),
    );
  }

  function paintStaff() {
    staff.hidden = mode === "rain" || data.steps.length === 0;
    if (staff.hidden) return staff.replaceChildren();
    const d = drawStaff(notationModel(data.steps, data), { index: data.index });
    staff.replaceChildren(svg("nt-svg", d.width, d.height, d.nodes, t("notation.staffLabel", { n: Math.min(data.index + 1, data.steps.length), total: data.steps.length })));
  }

  function paintRain() {
    rain.hidden = mode === "staff" || data.steps.length === 0 || !board;
    if (rain.hidden) return rain.replaceChildren();
    const d = drawRain(rainModel(data.steps, { index: data.index, region: board.region }), { keyW: board.keyW });
    const s = svg("rain-svg", d.width, d.height, d.nodes);
    // A step forward makes the bars fall one row; CSS turns the motion off under reduced motion.
    if (data.index > lastIndex && lastIndex >= 0) s.classList?.add("rain-fall");
    rain.replaceChildren(s);
    sync();
  }

  const sync = () => {
    if (scroller) rain.scrollLeft = scroller.scrollLeft ?? 0;
  };

  function paint() {
    paintChoice();
    paintStaff();
    paintRain();
    element.setAttribute("data-mode", mode);
    lastIndex = data.index;
  }

  return {
    element,
    rain,
    set(next) {
      data = { steps: next.steps ?? [], index: next.index ?? 0, failedStep: next.failedStep ?? null, key: next.key ?? null };
      paint();
    },
    setKeyboard(next) {
      if (scroller !== next.scroller) {
        scroller?.removeEventListener?.("scroll", sync);
        scroller = next.scroller ?? null;
        scroller?.addEventListener?.("scroll", sync);
      }
      board = { region: next.region, keyW: next.keyW };
      paintRain();
    },
    mode: () => mode,
    dispose() {
      scroller?.removeEventListener?.("scroll", sync);
      element.remove();
      rain.remove();
    },
  };
}
