# Card Round Screen Reader & Analytics (Python)

A read-only observation utility for Dragon-vs-Tiger-style card-round interfaces. It captures screenshots only when explicitly run, crops configured regions of interest (ROIs), extracts visible text with optional Tesseract OCR, records operator-confirmed/visible round results, and produces descriptive summaries.

## Safety and scope

- Observation only: no taps, clicks, wagers, game-control automation, prediction, or outcome recommendation.
- Capture is user-initiated. Android capture uses `adb exec-out screencap -p`; desktop capture uses MSS.
- OCR is fallible. Keep uncertain frames in the review queue; never treat OCR confidence as certainty.
- This tool cannot determine hidden cards, server-side state, or outcomes not visibly rendered. Animations, scaling, themes, overlays, and lighting can invalidate ROI calibration.
- Use only with permission and in compliance with the game/service terms and local law.

## Setup

Python 3.10+ is recommended.

```bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate
source .venv/bin/activate
pip install -r requirements.txt
cp config/config.example.yaml config/config.yaml
```

For desktop capture install the optional MSS dependency (included in requirements). For OCR install the Tesseract executable separately and ensure it is on PATH. For Android, enable USB debugging and verify `adb devices` shows the intended device.

## Calibrate ROIs

Edit `config/config.yaml`. ROI coordinates are normalized fractions (0.0–1.0) relative to the captured frame, in `x, y, width, height` order. Capture a screenshot and adjust the left card, right card, history strip, and status areas to the actual UI. Do not assume coordinates transfer between devices or orientations.

## Run

```bash
python -m card_round_analytics.cli --config config/config.yaml --source adb --once
python -m card_round_analytics.cli --config config/config.yaml --source desktop --once
python -m card_round_analytics.cli --config config/config.yaml --source adb --watch --interval 1.2
```

The prototype stores observations in SQLite (default: `data/rounds.sqlite3`) and can export CSV:

```bash
python -m card_round_analytics.cli --config config/config.yaml --export-csv data/rounds.csv
python -m card_round_analytics.cli --config config/config.yaml --stats
```

## Review and limitations

The first version records only a round when a transition from a non-revealed state to a revealed state is detected and the visible text yields a usable result label. Duplicate suppression uses a stable content fingerprint. Inspect OCR text and confidence before relying on any record. Card rank/suit recognition is intentionally a pluggable template/OCR boundary; this prototype does not claim robust visual card recognition across arbitrary skins.

## Data fields

Each round stores timestamp, round ID, left/right card text, visible winner label (Dragon/Tiger/Tie/Unknown), raw OCR/history text, confidence, source, and review status. Analytics are descriptive counts, percentages, streak distributions, and session summaries only.

## Tests

```bash
python -m unittest discover -s tests -v
```
