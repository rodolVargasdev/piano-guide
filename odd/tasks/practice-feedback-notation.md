# Feature: practice-feedback-notation

Objective: a mistake restarts the run at once with clear feedback; the exercise page and the practice session show the notes on a basic staff and as falling notes over the keys, show the music theory of what is played, and get a visual refresh.
Branch: feature-branch-chain `feat/practice-feedback-pr1-restart` and following, drafts; merge to `main` only with the user's approval (Pages deploys `main`). Runner: `node --test`. Gate before merge: full suite and `docker build` from a clean clone.

## Specs

- S1 Restart at once. "si me equivoqué al principio, aún así tengo que terminarla a pesar de que no la voy a pasar". A wrong key, a right note in the wrong octave, or letting go of a key that must stay down ends the attempt on that press: the attempt is recorded as an unclean run and the run starts again from the first step, with no button. Applies to the exercise page (`#/practice/<id>`, also inside the routine and the level pages) and to the practice session (`#/session`, routine items and song items).
- S2 Clear feedback on a mistake. "es un poco molesto el cómo te da feedback del intento de nuevo". The screen says where and what: the step number, the key played and the key expected (for example "Nota 5 de 16: tocó Fa, era Sol. Desde el principio."), the wrong key flashes red and the expected key stays marked. The clean streak is visible (attempts in a row without a mistake).
- S3 Basic staff. "para empezar la parte del pentagrama, digamos así un poco básico". The notes of the exercise on a treble and bass staff with the key signature, the current step marked, played steps green and the failed step red. Generated from the steps, no stored content.
- S4 Falling notes. "la parte de la lluvia de las teclas [...] como están los a veces los tutoriales de piano". The next steps fall as bars toward their keys, aligned with the keyboard, colored by hand; they wait for the learner (timing is never measured, decision A1 of the practice feature). A choice Staff / Falling notes / Both, saved in the browser.
- S5 Music theory visible. "sería bueno que me dieras como teoría musical, porque realmente no veo la teoría musical". The exercise page shows, without unfolding anything, a short theory panel generated from theory: what the exercise is, its notes with names and scale degrees, and the rule behind it (the tone and semitone pattern of a scale, the chord of each degree and its function). The session shows the same panel for the item being played.
- S6 Design refresh. "creo que podemos mejorar varias cosas. Quizás puedes darle ahí otro vistazo en el diseño. Te doy libertad creativa para hacer esto." The exercise page is reorganized around the play area (notation, keyboard, feedback) with the choices in a compact bar; same visual language as the session screen.
- S7 Bilingual EN/ES, MIDI, computer keys and touch keep working; reduced motion turns off the falling animation (bars still shown); i18n guards pass.

## Tasks

| ID | Specs | Content | Route | Status | Commit |
|----|-------|---------|-------|--------|--------|
| T1 | S1, S2 | Runner: a mistake ends the attempt; exercise session and coach restart at once and record it; mistake text with step, played and expected keys; streak shown | inline | done | see L4 |
| T2 | S3, S4, S7 | Notation strip (pure model + SVG staff + falling notes over the learn keyboard) in the exercise page and the session; view choice saved | inline | pending | |
| T3 | S5, S7 | Theory panel model from the steps and the key; shown in the exercise page and the session | inline | pending | |
| T4 | S6, S7 | Exercise page layout and styles refresh; browser check | inline | pending | |
| T5 | all | README, openspec spec, Docker gate, PR chain | inline | pending | |

Route evidence: one person writes, the units depend on each other (T2 and T3 mount in the page T4 reshapes), so no writer trigger fires.

## Log

- L1 (2026-12-17, user): "Fíjate que con el tema de el piano, pues hay una situación. Veo que cuando me equivoco, como que no me da feedback realmente como tal. Es como que, no sé, no puedo como, si en dado caso me equivoqué, me exige terminar la práctica, a pesar de que no la vaya a pasar. No sé si me entienden, como que, digamos, si me equivoqué al principio, aún así tengo que terminarla a pesar de que no la voy a pasar. Entonces, quizás, de nada me va a servir si llevo 2 seguidas, por ejemplo, en la práctica y me equivoco en la última al principio, pero entonces no se reinicia como tal. Entonces, igual, o sea, siento yo que es un poco molesto el cómo te da feedback del intento de nuevo, no sé qué, no sé cuándo. Y quizás sería bueno que me dieras como teoría musical, porque realmente no veo la teoría musical. Además, es el feedback que me da para tocar las notas. Pues estaría bien que tuviera para empezar la parte del pentagrama, digamos así un poco básico, y también la parte de la lluvia de las teclas, ¿verdad? Como que viniera en formato, así como están los a veces los tutoriales de piano. Entonces creo que eso podríamos mejorarlo. Y en términos generales creo que podemos mejorar varias cosas. Quizás puedes darle ahí otro vistazo en el diseño. Te doy libertad creativa para hacer esto."
- L2 (2026-12-17, verification of the complaint): `src/practice/runner.js` keeps a run going after a wrong key (`clean: false`, the step stays) until the last step; `src/practice/session.js` and `src/practice/coach.js` only react when the run finishes. Neither the exercise page nor the session draws a staff or falling notes (only `src/ui/learn-keyboard.js`); the 3D falling notes live in the song player only.
- L3 (2026-12-17, decisions under the creative freedom the user gave): restart on the mistake press, not after a pause; the staff and the falling notes are 2D (SVG and DOM), not the three.js scene, so they load fast and run on any device; the Learn song page keeps its step-by-step behavior (it has no pass or fail), the session's song items get the new view.
- L4 (2026-12-17, T1): RED first (6 failing tests in session and coach), then `mistakeOf` and `restartRun` in the runner; the exercise session and the coach restart on the mistake press and record the attempt as not clean; the chip says "From the top" / "Desde el principio" with "Nota 2 de 8: tocó Fa (F), era Re (D)."; the progress line shows the clean streak. Suite 1849/1849.
