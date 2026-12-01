# AI GDT V2 — Smart Vision & Intelligence Upgrade

Status: implementation plan / acceptance contract. This document does not claim that visual card recognition or predictive accuracy is already implemented.

## Product requirement

The companion must observe the user-authorized visible game screen, recognize completed Dragon/Tiger/Tie rounds from the actual visual result (including card faces when the UI does not print outcome words), record each round once, and feed verified observations into the existing analysis pipeline. Manual D/T/Tie entry remains an optional fallback and must be visibly labelled MANUAL, never AUTO.

## Confirmed source findings (main branch audit)

- `ResultRecognitionEngine.kt` currently runs ML Kit text OCR and matches literal strings such as DRAGON, TIGER, TIE, DRAW. It does not classify card-face artwork/ranks/suits.
- The parser marks a frame insufficient when no recognized keyword or multiple keywords are present. A normal card-only result screen therefore cannot be recognized by this parser.
- `ObservationForegroundService.kt` creates a MediaProjection capture pipeline and samples frames, then calls that OCR engine. This proves code exists, not that the device permission, frame geometry, game screen, or result pipeline works end-to-end.
- `MainActivity.kt` includes explicit manual-entry callbacks which record `RecordSource.MANUAL`. These must remain separate from automatic observations.
- Earlier web UI observation controls must not be treated as proof that native MediaProjection is active. UI status must be driven by native service state.

## Required implementation work

1. **Capture diagnostics**
   - Expose permission granted, projection active, frame received, frame dimensions, last frame timestamp, recognizer running, last recognition status, and last error.
   - Do not show OBSERVING/SCANNING as healthy until a real frame has arrived.
   - Handle projection revocation, null frames, capture exceptions, pause/resume, and Android lifecycle correctly.
2. **Game-specific visual recognition**
   - Add configurable regions of interest for the result area and the two card areas; do not assume the entire screen is OCR text.
   - Recognize card rank/suit or the game's explicit result badge using image features/model inference, not guessed keyword matches.
   - Use a labelled, consented set of screenshots from the actual supported game layout for evaluation. Do not hard-code a single screen coordinate without calibration.
   - Return outcome, per-class confidence, evidence/region, and a reason when uncertain. Keep OCR as a secondary signal.
3. **Round state machine**
   - Detect round transitions and wait until the result is visibly settled.
   - Emit one result per round; deduplicate using round transition plus visual/result fingerprint, not only “same outcome within four seconds” (consecutive same outcomes are valid separate rounds).
   - Never count an uncertain frame as a result. Provide a manual correction path with provenance.
4. **Analysis integration**
   - Route only confirmed AUTO observations to the existing record API with `RecordSource.OBSERVED`; preserve MANUAL provenance.
   - Verify backend acknowledgement and synchronize local stats/history with the backend; surface failures.
   - Learning mode collects observations without showing a directional suggestion while active, consistent with the existing product rule. When learning ends, analysis may show a calibrated experimental estimate or NO CLEAR SIGNAL.
5. **Prediction quality and honesty**
   - Separate historical frequencies from next-round estimates.
   - Use walk-forward/backtesting on held-out sessions, calibration and baseline comparisons before presenting a model as useful.
   - Show sample size, uncertainty, and model status. Do not promise certainty or claim a random game can be reliably predicted.
6. **Overlay and user experience**
   - Display distinct states: SCREEN PERMISSION, WAITING FOR FRAME, SCANNING RESULT, AUTO RESULT CONFIRMED, UNCERTAIN — NEEDS REVIEW, and OBSERVATION ERROR.
   - Show last result source (AUTO/MANUAL), timestamp, and whether it reached the analysis engine.
   - Never present a simulated UI timer or mock result as live recognition.

## Acceptance tests (must pass before claiming completion)

- Card-only Dragon, Tiger and Tie screenshots are recognized from the supported game layout with documented per-class precision/recall.
- Screens with no result, animations, transitions, menus, and ambiguous/multiple cards do not create a round.
- Two consecutive rounds with the same outcome are both recorded exactly once.
- A single round sampled across many frames is recorded exactly once.
- Permission denial/revocation and frame-capture failure show actionable errors, not a false ON state.
- AUTO and MANUAL provenance remain distinct end-to-end.
- Learning mode suppresses suggestions but continues collecting verified observations.
- After learning, the overlay displays a suggestion only when the evaluated model's configured evidence threshold is met; otherwise it displays NO CLEAR SIGNAL.
- Unit, integration, and on-device tests pass on the actual target Android device and supported game screen.

## Dependencies / blockers to resolve before model implementation

- Obtain representative screenshots (or short screen recordings) from the exact supported Dragon vs Tiger game UI, covering Dragon/Tiger/Tie, transitions, and different card faces.
- Confirm Android capture permission and frame geometry on the target phone.
- Inspect existing model/backend APIs and Gradle dependencies before selecting an on-device vision model. Do not add a heavyweight dependency or replace protected components without review.
