# AI GDT V2 — Smart AI development status

**Overall Smart AI LIVE status: IN PROGRESS — NOT PASSED**

A successful Android compilation, unit-test run, or APK upload is a build/foundation result only. It is not evidence that the Smart AI live core is complete.

## Status definitions

- **PASS — FOUNDATION:** source compiles and the explicitly scoped foundation tests pass.
- **PASS — PARSER FOUNDATION:** card-text parser tests pass and the Android debug APK is produced. This does not verify card-image recognition or Smart AI learning.
- **PASS — SMART AI LIVE CORE:** only allowed after every acceptance item below is implemented and verified.
- **IN PROGRESS:** any required item is missing, unverified, or only partially implemented.
- **FAIL:** a required test fails or a verified runtime defect remains.

## Smart AI LIVE completion gate

1. Live screen capture and OCR run on the Android device with clear permission and pause/stop behavior.
2. Card regions are detected or calibrated from the actual game layout; no guessed screen coordinates.
3. Dragon and Tiger card sides are assigned correctly, with rank and suit confidence checks. Ambiguous OCR must abstain.
4. Ace is ranked lowest (A=1), then 2–10, J=11, Q=12, K=13.
5. Verified per-round outcome and card observations are stored and can be loaded as historical learning data. OCR candidates alone are not verified observations.
6. Standard learning evaluates historical rounds and individual card ranks/suits; no unapproved advanced sequence-learning scope.
7. A prediction is locked before the next verified result is revealed. Only that pre-result prediction is scored against the actual outcome.
8. Consecutive identical outcomes are not silently discarded; round transitions or explicit confirmation prevent duplicate capture.
9. The floating overlay remains draggable and compact (approximately 20% of screen), displays only the strongest candidate and its percentage, and preserves existing controls.
10. Unit tests cover core logic, OCR false positives, ambiguity/abstention, rank/suit mapping, pre-result scoring, and duplicate/round-transition handling.
11. Android debug APK is built from the exact tested commit and its contents are verified.
12. The APK is installed and exercised on a real Android device with actual game-screen samples. Live runtime behavior is not considered passed from CI alone.

## Current verified scope

- The existing historical-frequency estimator and pre-result scoring code are present in the Smart AI branch.
- A card rank/suit text parser is integrated into full-frame ML Kit OCR as a candidate preview.
- A pure standard card rank/suit learning engine is implemented and unit-tested for explicitly verified Dragon/Tiger card pairs, including Ace-low ranking; it is not yet connected to live verified card history.
- Candidate card text is deliberately not yet treated as verified per-round or Dragon/Tiger-side training data.
- Card image-region detection, side assignment, persistent card history, robust round-transition handling, and physical-device validation remain incomplete.

**Do not label Smart AI LIVE as PASS until all 12 completion-gate items have evidence.**

## Overlay-core repair branch

The repair branch adds a single `SmartAiCoordinator` decision point for overlay signal/WAIT behavior. It suppresses directional signals unless observation is actively running, Standard Learning is off, at least 30 verified rounds exist, and one historical leader is unambiguous. The displayed percentage is explicitly labeled as historical frequency, not a calibrated win probability.

Pre-result scoring now applies the same 30-round evidence gate as the overlay. A new `OutcomeRoundTransitionGate` requires stable OCR across two samples and requires three clear samples before counting a repeated identical outcome again. This removes the prior four-second-only duplicate heuristic, which could both discard legitimate same-result rounds and recount a persistent result banner.

Focused unit tests were added for WAIT conditions, unique-leader display, stable OCR, persistent banners, and consecutive identical outcomes. The branch CI workflow is configured to run on pushes to this repair branch and assemble a debug APK.

These repairs do **not** complete the Smart AI LIVE core. Full card-image localization/cropping, Dragon/Tiger card-side assignment, durable verified card-round storage, actual game-layout calibration, and real-device testing remain open. The transition gate is a conservative interim guard, not proof of reliable round recognition.
