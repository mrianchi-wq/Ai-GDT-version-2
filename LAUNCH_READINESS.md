# AI GDT Version 2 — Launch Readiness

This checklist is the release gate for the web application and Android companion. A successful debug build alone does not mean the app is ready for public launch.

## Work completed in the launch-hardening branch

- [x] Added a dedicated `launch-hardening/ocr-recognition` branch; `main` remains unchanged.
- [x] Replaced substring-based OCR guesses (`HU`, `HE`, `LONG`) with conservative whole-word result parsing.
- [x] Added JVM unit tests for Dragon, Tiger, Tie/Draw, ambiguous labels, false-positive fragments, and CJK labels.
- [x] Changed automatic OCR de-duplication so a persistent result on screen cannot be counted again every four seconds. Consecutive identical results require manual confirmation because OCR alone cannot identify a round boundary.
- [x] Added GitHub Actions checks for web tests/build and Android debug build/unit tests.
- [x] Added an executable backend smoke test for guest isolation, session ownership, spoofed identity headers, unauthenticated API rejection, and first-owner bootstrap protection; CI runs it after the production web build.
- [x] Repaired the POSIX and Windows Gradle launcher invocation to call `org.gradle.wrapper.GradleWrapperMain` from the wrapper classpath.

## Release blockers — must be closed before public launch

### P0 — Authentication and account isolation

- [x] Removed `x-gdt-user-id` as an identity fallback. Server identity is now resolved from a valid bearer session; invalid/missing tokens fall back only to the public analyst role.
- [ ] Email-only analyst profile creation still does not prove control of the email address. Existing analyst profiles cannot be claimed by email alone, but add verified sign-in (for example, an established identity provider or verified email flow) before enabling cross-device account recovery.
- [x] New browser/device sessions now receive unique guest identities and private empty workspaces; the shared default analyst identity is no longer used for new guest workspaces.
- [x] Protected all workspace API routes with bearer-session authentication and enforced per-user session ownership on read, write, import, undo, clear, and delete operations.
- [x] Replaced short predictable session IDs with cryptographically random identifiers and scoped delete responses to the authenticated user's sessions.
- [x] Bound one-time backup download tickets to the authenticated owner session.
- [x] Replaced the hardcoded missing backup-file path with a generated gzip database snapshot that excludes session tokens and password hashes; download tickets are owner-bound.
- [x] Removed the runtime database file from source control and added ignore rules for database, admin-key, backup, and signing material.
- [x] Added Android companion bearer-session creation and private per-installation workspace storage; debug HTTP is allowed only in debug builds, while release cleartext traffic and Android app backup are disabled.
- [x] Server now honors the hosting platform's `PORT` environment variable.
- [x] Android Gradle release tasks now refuse to build without all four founder-controlled signing environment variables; no signing key or password is stored in the repository.
- [x] Raised Android `compileSdk` and `targetSdk` to API 36 and upgraded AGP/Gradle to supported versions for Android 16. Google Play requires API 36 for new app submissions from 31 August 2026 ([official policy](https://support.google.com/googleplay/android-developer/answer/11926878)).
- [ ] Implement secure pairing so the web dashboard and Android companion can share one authenticated user/session without copying bearer tokens between devices.
- [x] Removed fixed seeded session tokens, added a one-time auth-version migration that rotates committed seed tokens, and now generate cryptographically random session tokens.
- [x] First-time owner-key setup now requires the authorized owner email plus `AI_GDT_ADMIN_SETUP_TOKEN` from deployment secrets.
- [x] Added in-memory rate limits to login and first-time owner-key setup endpoints.
- [ ] Replace in-memory login/setup rate limits with persistent shared-store lockout/backoff before multi-instance production deployment.
- [x] New owner keys are stored with salted scrypt hashes; successful legacy SHA-256 key verification migrates the stored hash to scrypt.
- [x] Added a 30-day absolute lifetime to bearer sessions; expired tokens are invalidated, and owner logout revokes the prior owner token.

### P0 — Android observation reliability

- [ ] Add a user-selected capture region / calibration flow. Whole-screen OCR may see multiple outcome labels in menus, history, and game UI; ambiguous captures must remain `INSUFFICIENT_DATA`.
- [ ] Add an explicit round-boundary strategy. OCR must not silently infer a new round from the same persistent result label.
- [ ] Verify observation, pause, resume, stop, MediaProjection revocation, overlay permission denial, and device rotation on real Android devices.
- [ ] Verify capture image dimensions and memory handling across different screen sizes and densities.

### P1 — Production deployment and release

- [ ] Configure a production HTTPS API origin; the Android emulator default `10.0.2.2:3000` is development-only.
- [ ] Replace the local JSON runtime database with a durable shared production database (the current file store is development/single-instance only); test migrations, backups, restore, retention, and access controls.
- [ ] Complete privacy policy, terms, consent, and data-safety disclosures for screen capture and stored session data.
- [ ] Configure app signing using a founder-controlled keystore and secure CI secrets. Never commit signing keys or passwords.
- [ ] Set final application ID, version code/name, launcher assets, and release build configuration.
- [ ] Run web production build, core tests, Android unit tests, and release APK/AAB build with passing CI.
- [ ] Perform end-to-end testing on real devices and validate install, upgrade, uninstall, and data retention behavior.

## P0 — Distribution and legal policy review

- [ ] **Google Play distribution is blocked for the current product scope pending a formal policy determination.** Play policy expressly prohibits gambling or real-money-game support/companion functionality, including assistance with wagering, payouts, odds/performance tracking, or participation-fund management. Remove/reshape any prohibited functionality or obtain a documented policy-compliant scope determination before submission (https://support.google.com/googleplay/android-developer/answer/18265346).
- [ ] Obtain Indian gaming-law advice before any India distribution. The Promotion and Regulation of Online Gaming Act, 2025 and the 2026 Rules came into force on 1 May 2026; the Act prohibits online money games and their facilitation, promotion, and related advertising/transactions. Determine whether the app's Dragon/Tiger observation, analysis, overlay, and suggestions would amount to prohibited facilitation in the actual deployment context; if so, do not launch that functionality in India (official Act: https://www.indiacode.nic.in/indiacode/handle/123456789/22148; Rules commencement: https://www.pib.gov.in/PressReleasePage.aspx?PRID=2254606).
- [ ] Decide and document the intended launch channel (Google Play, private/internal distribution, or direct APK) and its corresponding compliance requirements.

## Product integrity

AI GDT is an experimental Dragon vs Tiger statistical analysis tool. Historical patterns and empirical estimates do not establish an edge or predict independent random outcomes. The app must not claim guaranteed accuracy, guaranteed returns, or guaranteed predictions. It must not place bets, automate taps, or bypass platform protections.

## Current release status

**Not approved for public launch yet.** The authentication/account-isolation and observation-reliability blockers above must be resolved and verified first. The current CI pipeline is being brought online; passing CI is required before preparing a signed release.
