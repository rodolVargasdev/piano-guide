# Feature: hand-independence-curriculum

Objective: a new practice group "Hand independence" (Independencia de manos): four levels, each with a short theory lesson, a 2 or 3 question check and a practice exercise with a tempo ramp, unlocked by clean practice, plus a block in the 10-minute routine.
Branch: `feat/hand-independence` (chained `feat/hand-independence-prN-<slug>` when a slice passes about 400 authored lines). Delivery: ask-on-risk. Runner: `node --test`. Gate before merge: full suite and `docker build` from a clean clone.

## Specs

- S1 Group. A new group "Hand independence" / "Independencia de manos" in `#/practice`, after Technique, with four levels reachable at `#/practice/<id>`. Content generated from music theory, no stored content, no copyright: "generado por teoría musical (sin derechos de autor)".
- S2 Level 1, "Nota sostenida y mano que se mueve (izquierda sostiene, derecha cinco dedos; luego al revés)". Theory: "lectura en clave de sol y de fa; figuras redonda, blanca, negra."
- S3 Level 2, "Movimiento contrario y paralelo." Theory: "intervalos y escala mayor."
- S4 Level 3, "Ritmos distintos (izquierda en negras, derecha en corcheas, con metrónomo)." Theory: "compás, pulso, corcheas, contar en voz alta."
- S5 Level 4, "Acompañamiento real (bajo Alberti o acordes en la izquierda, melodía simple en la derecha)." Theory: "acordes, funciones I, IV, V, bajo Alberti."
- S6 Every level has: "lección teórica corta (concepto con partitura y teclado), comprobación de 2 o 3 preguntas (respondidas tocando en el piano o eligiendo opción) y ejercicio práctico con tempo progresivo."
- S7 Unlock: "cuatro niveles que se desbloquean con práctica limpia." Level 1 is always open. Assumption (A1, to confirm with the user): level N+1 opens after 3 clean runs of level N at the second tempo step of its card or faster, in any key.
- S8 Bilingual EN/ES like the rest of the app; the doc-card completeness test covers the four levels; lesson and check strings are complete in both languages.
- S9 Input by MIDI (USB piano), computer keyboard and taps, through the existing input bus.
- S10 Local progress (existing `localStorage` value, same corrupt/blocked tolerance); the unlock state is derived from it, not stored apart.
- S11 "un bloque nuevo en la rutina diaria de 10 minutos": a hands block in the routine; the block minutes still add up to 9 to 11.
- S12 Reuse catalog, session, runner, progress, doc cards, metronome and score (`src/practice/*`, `src/ui/practice-*.js`, `src/audio/metronome.js`, `src/score/render.js`).
- S13 What "clean" checks for independence: OPEN DECISION (see L2). Today the matcher ignores key releases and has no clock.
- S14 README, `openspec/specs/practice-exercises/spec.md` and docs updated; no new dependency (none planned).

## Tasks

| ID | Specs | Content | Route | Status | Commit |
|----|-------|---------|-------|--------|--------|
| T1 | S2-S5, S13 | Pure generators of the four levels (`src/practice/hands.js`) with tests | inline | pending | |
| T2 | S13 | Runner support for what S13 decides (held keys, or timing) with tests | inline | blocked on S13 | |
| T3 | S1, S7, S8, S10 | Catalog group, four entries, cards EN/ES, unlock rule from progress | inline | pending | |
| T4 | S2-S6, S8 | Lesson and check models (pure): concept text, score excerpt, questions answered by key or option | inline | pending | |
| T5 | S6, S9, S12 | UI: level page with lesson, score, keyboard, check, then exercise; locked state | inline | pending | |
| T6 | S11 | Routine hands block, minutes rebalanced, spec scenario updated | inline | pending | |
| T7 | S14 | README, openspec spec, guide; Docker build from clean clone; chained PRs | inline | pending | |

## Log

- L1 (2026-12-16, task from the parent session, request of the user by voice call): "En el repositorio `piano-guide`, agregar un grupo nuevo de ejercicios "Independencia de manos" (Hand independence) con una ruta integral de práctica y teoría, en cuatro niveles que se desbloquean con práctica limpia. Cada nivel tiene: lección teórica corta (concepto con partitura y teclado), comprobación de 2 o 3 preguntas (respondidas tocando en el piano o eligiendo opción) y ejercicio práctico con tempo progresivo." The user's own words: "Quiero que realmente sea un aprendizaje del piano integral". Requirements: theory-generated, bilingual, MIDI/computer keys/taps, local progress, a new routine block, reuse existing modules, ODD, TDD, Docker gate, chained PRs; GitHub Pages only with the user's approval.
- L2 (2026-12-16, exploration): USB MIDI exists (`src/input/midi.js`). `src/learn/matcher.js` drops every key-off and keeps no clock, and the practice spec says "Timing is not graded". So level 1 cannot check that the left hand keeps holding, and level 3 cannot check that the hands are in time, without a runner change. Asked the user which check they want (S13).
