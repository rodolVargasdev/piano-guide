# Feature: hand-independence-curriculum

Objective: a new practice group "Hand independence" (Independencia de manos): four levels, each with a short theory lesson, a 2 or 3 question check and a practice exercise with a tempo ramp, unlocked by clean practice, plus a block in the 10-minute routine.
Branch: feature-branch-chain `feat/hand-independence-pr1-runner` (PR #129, base main), `-pr2-catalog` (#130), `-pr3-lessons` (#131), `-pr4-routine` (#132); all drafts. Delivery: merge the chain in order only with the user's approval (Pages deploys `main`). Runner: `node --test`. Gate before merge: full suite and `docker build` from a clean clone.

## Specs

- S1 Group. A new group "Hand independence" / "Independencia de manos" in `#/practice`, after Technique, with four levels reachable at `#/practice/<id>`. Content generated from music theory, no stored content, no copyright: "generado por teoría musical (sin derechos de autor)".
- S2 Level 1, "Nota sostenida y mano que se mueve (izquierda sostiene, derecha cinco dedos; luego al revés)". Theory: "lectura en clave de sol y de fa; figuras redonda, blanca, negra."
- S3 Level 2, "Movimiento contrario y paralelo." Theory: "intervalos y escala mayor."
- S4 Level 3, "Ritmos distintos (izquierda en negras, derecha en corcheas, con metrónomo)." Theory: "compás, pulso, corcheas, contar en voz alta."
- S5 Level 4, "Acompañamiento real (bajo Alberti o acordes en la izquierda, melodía simple en la derecha)." Theory: "acordes, funciones I, IV, V, bajo Alberti."
- S6 Every level has: "lección teórica corta (concepto con partitura y teclado), comprobación de 2 o 3 preguntas (respondidas tocando en el piano o eligiendo opción) y ejercicio práctico con tempo progresivo."
- S7 Unlock: "cuatro niveles que se desbloquean con práctica limpia." Level 1 is always open. Confirmed by the user (L13): level N+1 opens after 3 clean runs of level N (any keys) with a best clean tempo of 50 BPM (the second step of the card) or more. Progress stores the clean-run count and the best clean tempo, not the tempo of each run, so "3 runs at 50" is read as these two figures.
- S8 Bilingual EN/ES like the rest of the app; the doc-card completeness test covers the four levels; lesson and check strings are complete in both languages.
- S9 Input by MIDI (USB piano), computer keyboard and taps, through the existing input bus.
- S10 Local progress (existing `localStorage` value, same corrupt/blocked tolerance); the unlock state is derived from it, not stored apart.
- S11 "un bloque nuevo en la rutina diaria de 10 minutos": a hands block in the routine; the block minutes still add up to 9 to 11.
- S12 Reuse catalog, session, runner, progress, doc cards, metronome and score (`src/practice/*`, `src/ui/practice-*.js`, `src/audio/metronome.js`, `src/score/render.js`).
- S13 What "clean" checks for independence: the order of the keys plus the held keys, no clock (user decision, L3): "Orden + sostener".
- S14 README, `openspec/specs/practice-exercises/spec.md` and docs updated; no new dependency (none planned).

- S15 Practice session mode, priority over the remaining polish: "todo debe de empezar desde el momento en que yo de empezar turno de práctica. Y mientras esto no se haya [apagado], debe de asumir que yo estoy en el piano". A "Start practice" button starts a session that runs until the learner turns it off.
- S16 The session gives the instruction and the repetitions, spoken aloud and written on screen (L9): "me gustaría que me dijera, vaya, hagamos esto y tal cosa, y repítelo tal y tal forma" (for example, play this phrase with the right hand, three times).
- S17 The app detects on the piano whether the step is done (mastered after 3 clean repetitions in a row, L10): "la misma aplicación debe poder detectar que ya lo terminé o no". Mistakes are corrected without stopping, and the session moves on by itself (the other hand, both hands, a faster tempo).
- S18 It works for Learn songs (the user felt the Gymnopedie No. 1 lesson "pausado") and for the hand-independence levels: "tiene que ayudarme hasta que finalice todo."
- S19 Level 1 (held note) is approved as the start of the route: "me parece la primera opción de [nota] sostener."

## Tasks

| ID | Specs | Content | Route | Status | Commit |
|----|-------|---------|-------|--------|--------|
| T1 | S2-S5, S13 | Pure generators of the four levels (`src/practice/hands.js`) with tests | inline | done | 4351ac4 |
| T2 | S13 | Runner: held keys (`hold`), release makes the run unclean | inline | done | 0ca5f6b |
| T3 | S1, S7, S8, S10 | Catalog group, four entries, cards EN/ES, unlock rule from progress, locked screen | inline | done | e13d174, dec378f |
| T4 | S2-S6, S8, S10 | Lesson and check models, score excerpt, best check score in progress | inline | done | 8103081 |
| T5 | S6, S9, S12 | Level page: Lesson, Check, Practice tabs | inline | done | a882be2 |
| T6 | S11 | Routine hands block, five blocks of 2 minutes | inline | done | 354b19d |
| T8 | S15-S18 | Map the pauses of the Learn reducer and the exercise page; write the session design | inline | done | L8, L11 |
| T9 | S15-S17 | Session reducer (pure): instruction, repetitions counted on the piano, auto-advance, no stop on mistakes | inline | done | coach core commit |
| T10 | S15, S18, S20 | Session screen `#/session`: routine then song, voice, rings, rail, entry buttons | inline | done | 231b739 |
| T11 | S15, S18 | Hand-independence levels inside the session (through the routine hands block) | inline | done | 231b739 |
| T7 | S14 | README, openspec spec, usability guide, this record; Docker build from a clean clone | inline | done | see L6 |

## Log

- L1 (2026-12-16, task from the parent session, request of the user by voice call): "En el repositorio `piano-guide`, agregar un grupo nuevo de ejercicios "Independencia de manos" (Hand independence) con una ruta integral de práctica y teoría, en cuatro niveles que se desbloquean con práctica limpia. Cada nivel tiene: lección teórica corta (concepto con partitura y teclado), comprobación de 2 o 3 preguntas (respondidas tocando en el piano o eligiendo opción) y ejercicio práctico con tempo progresivo." The user's own words: "Quiero que realmente sea un aprendizaje del piano integral". Requirements: theory-generated, bilingual, MIDI/computer keys/taps, local progress, a new routine block, reuse existing modules, ODD, TDD, Docker gate, chained PRs; GitHub Pages only with the user's approval.
- L2 (2026-12-16, exploration): USB MIDI exists (`src/input/midi.js`). `src/learn/matcher.js` drops every key-off and keeps no clock, and the practice spec says "Timing is not graded". So level 1 cannot check that the left hand keeps holding, and level 3 cannot check that the hands are in time, without a runner change. Asked the user which check they want (S13).
- L3 (2026-12-16, user answer): "Orden + sostener (Recomendado)": order of the keys as today, plus a run is not clean when the key it had to hold is let go; no clock, the metronome guides the pulse.
- L4 (2026-12-16, finding): GitHub Pages builds from `main` (legacy source, root) and the latest Pages build is the latest commit of `main`: merging any PR publishes the site. Nothing is merged without the user's approval; the four slices wait as draft PRs.
- L5 (2026-12-17, decisions made while building): the level 3 choice is named `eighths` (which hand plays the eighths), not `lead`; the lock is a `.chip-lock` badge, not a progress `.chip`; the locked screen also shows the doc card; the check of level 3 has no question to play (a rhythm played back would need the clock); a question staff is engraved without note names so it does not give the answer away; the lesson staff keeps the names.
- L6 (2026-12-17, verification): `node --test` 1825/1825 on the tip of the chain; browser checks on `tools/serve.mjs` (level 3 with the computer keys: lifting the held key says "Intente de nuevo / Mantenga abajo la tecla sombreada"; level 1 lesson score and keyboard; the check answered with the keys). Docker gate result recorded in PR #132.
- L7 (2026-12-16, user by voice call, relayed by the parent session; automatic transcript, two recognizer fixes in brackets): "me parece la primera opción de [nota] sostener. Pero, o sea, en este momento estoy probando cómo conectar el piano para tocar Gimnopedia número 1 y veo que como que todo es algo pausado, o sea, me gustaría que fuera como todo un poco más continuo en cuanto en las cosas que tenemos que ir haciendo. Por ejemplo, si en este momento estamos en la primera etapa en donde estamos aprendiendo a tocar algo, me gustaría que me dijera, vaya, hagamos esto y tal cosa, y repítelo tal y tal forma. Y la misma aplicación debe poder detectar que ya lo terminé o no, pero todo debe de empezar desde el momento en que yo de empezar turno de práctica. Y mientras esto no se haya [apagado], debe de asumir que yo estoy en el piano, pues, haciendo toda la práctica en general. O sea, tiene que ayudarme hasta que finalice todo." Reading agreed with the user: a continuous "Start practice" session that guides without pauses, counts correct repetitions on the piano, corrects without stopping, advances by itself and runs until turned off; for Learn songs and the hand-independence levels; prioritized.
- L8 (2026-12-17, exploration): Learn already has the stages the user describes (`src/learn/stages.js`: right hand slow, left hand slow, both slow, both at tempo, per phrase, then sections and the whole song), but `src/learn/lesson.js` stops between them and waits for a button (MY_TURN, NEXT_STAGE, CONTINUE): that is the "pausado". The session can drive those stages instead of the learner. Open product decision asked to the user, one at a time.
- L9 (2026-12-17, user answer): "En voz alta y en pantalla (Recomendado)": the session speaks each instruction with the browser speech synthesis in the selected language and also shows it written. No new dependency (Web Speech API of Chrome and Edge).
- L10 (2026-12-17, user answer): "3 limpias seguidas (Recomendado)": a step is mastered after three clean repetitions in a row; a mistake never stops the session, it is corrected at once and the count goes back to zero; after 5 unclean repetitions in a row the session offers a slower tempo or to hear the phrase.
- L11 (2026-12-17, user): "HAz lo recomendando, además, mejora el UX y UI debe de ser algo asombroso". Scope: one "Start practice" button runs the five routine blocks without pauses and then the song being learned from its saved phrase, until turned off; the session screen gets a new, polished design.
- S20 The session screen is a new, polished full-screen design (L11): large spoken-and-written instruction, repetition rings, a rail of the session, animated feedback that respects reduced motion.
- L12 (2026-12-17, verification): `node --test` 1848/1848; browser on `tools/serve.mjs`: the session opened from the catalog, the warm-up played with the computer keys said "Otra vez, desde el principio" after a wrong key, then "Bien. Faltan 2", "Bien. Una más" and moved by itself to the scale (rail: mastered, current). Fixed while checking: the rail had one pill per stage ("1 1 1 1"), now one per phrase; the page overflowed sideways; the computer-key map moved on every step, now it stays for the item.
- L13 (2026-12-17, user): "Confirmo la regla de 3 limpias a 50 BPM". A1 is confirmed; S7 no longer carries an assumption. Delivered: #129 to #133 merged into main (a72560c) and published on GitHub Pages with the user's approval.
