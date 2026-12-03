# AI GDT Version 2

**Dragon vs Tiger — Tie Analysis & Observation Companion**

AI GDT is an experimental statistical analysis application for recording Dragon, Tiger, and Tie outcomes, reviewing historical sessions, and observing visible game results with explicit Android permissions. It does not guarantee or predict independent random outcomes.

## Components

- **Web dashboard:** session history, statistics, rolling windows, streak and pattern analysis, transition matrices, scenario analysis, learning evaluation, import/export, and protected administration.
- **Analysis engine:** ten deterministic statistical modules covering probability, statistical tests, mathematical measures, patterns, sequences, streaks, anomalies, scenarios, contradiction checks, and empirical learning.
- **Android companion:** visible MediaProjection observation, on-device ML Kit text recognition, manual result entry, pause/resume/stop controls, and a draggable floating overlay.
- **Learning Mode:** collects observations for a 30-minute minimum period while suppressing directional suggestions.

## Safety and limitations

- Screen observation starts only after Android's explicit MediaProjection permission and uses a visible foreground-service notification.
- The companion does not tap, click, place bets, or automate game controls.
- Ambiguous OCR results must be treated as insufficient data and can be entered manually.
- Historical frequencies and patterns do not establish a reliable predictive edge. No accuracy, winnings, or return guarantees are made. The intended Dragon/Tiger analysis and overlay features require a Google Play gambling-companion policy review before Play distribution; see `LAUNCH_READINESS.md`.

## Web development

Requirements: Node.js 22 or newer.

```bash
npm install
npm run dev
```

Validation commands:

```bash
npm run lint
npm test
npm run build
npm run test:server
```

## Android development

Requirements: JDK 17 and Android SDK 36 (Android 16).

```bash
cd android
./gradlew :app:assembleDebug :app:testDebugUnitTest
```

The debug APK is generated at:

`android/app/build/outputs/apk/debug/app-debug.apk`

## Account behavior

New browser/device sessions receive isolated guest workspaces. Analyst email profiles are not verified identities yet; an existing analyst profile cannot be claimed by entering its email on another device. Verified sign-in and account recovery remain launch requirements. The Android companion also creates its own isolated backend guest workspace; secure web-to-Android account pairing is not implemented yet.

## Environment configuration

Copy `.env.example` to `.env` for local development and configure secrets only in the deployment secret manager. The current JSON database is local/single-instance development storage only; configure a durable shared database before public launch. Do not commit `.env`, owner keys, bootstrap tokens, signing keys, or database credentials. First-time Owner/Admin setup requires `AI_GDT_ADMIN_SETUP_TOKEN` to be configured in the server environment. Android release builds additionally require `AI_GDT_RELEASE_STORE_FILE`, `AI_GDT_RELEASE_STORE_PASSWORD`, `AI_GDT_RELEASE_KEY_ALIAS`, and `AI_GDT_RELEASE_KEY_PASSWORD`; keep the keystore founder-controlled and the values in a secret manager.

## Release status

See [LAUNCH_READINESS.md](LAUNCH_READINESS.md) for the live release checklist. The current branch is still undergoing authentication, observation-reliability, build, and real-device verification; do not treat a debug APK as a production release.
