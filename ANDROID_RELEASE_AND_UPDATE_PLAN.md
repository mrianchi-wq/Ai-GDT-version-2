# AI GDT Version 2 — Direct APK Release and In-App Update Plan

## Approved product decisions

- Distribution: direct APK from the official AI GDT release channel.
- Public release authority: Master Owner approval is mandatory.
- Beta: optional opt-in channel. Stable users never receive beta builds.
- Preserve the existing application ID, user data, backend sessions, observation history, and approved overlay work.

## Release pipeline

1. A developer change is committed to a feature branch and reviewed through a pull request.
2. CI runs web checks, backend tests, Android compilation, unit tests, emulator security tests, and malware scanning.
3. The Master Owner starts a manual Android release workflow and approves the protected `android-release` environment.
4. The workflow builds a signed release APK, verifies its signature, computes SHA-256, and publishes it as a GitHub Release asset.
5. Stable releases are normal releases. Beta releases are marked prerelease and use a beta version suffix.
6. The Android client checks the public GitHub Releases API. Stable installations consider stable releases only. Beta participants may receive beta releases.
7. Before installation, the client verifies the downloaded APK digest and Android validates the package signing certificate during installation. The user confirms installation through Android's package installer.

## Signing key — audit and owner custody

The repository currently has release-signing environment-variable hooks, but the actual keystore and its custody have not been established. Do not create a second key until the existing installed APK and any existing owner backups have been checked.

If no permanent key exists:
- The Master Owner creates the keystore locally using Android's `keytool`.
- The private keystore and passwords are never committed to Git or pasted into chat.
- The owner keeps an encrypted offline backup in at least two separately protected locations.
- CI receives the keystore as a protected GitHub Actions secret (base64) and the passwords/alias as separate secrets.
- A certificate fingerprint is recorded as public metadata; the private key remains secret.

Required GitHub Actions secrets:
- `AI_GDT_RELEASE_KEYSTORE_BASE64`
- `AI_GDT_RELEASE_STORE_PASSWORD`
- `AI_GDT_RELEASE_KEY_ALIAS`
- `AI_GDT_RELEASE_KEY_PASSWORD`

The release workflow also requires a protected GitHub environment named `android-release`. Configure required reviewers so only the Master Owner can approve production release jobs. Do not assume the environment exists until the owner configures it.

## Versioning and release assets

- Android `versionCode` must increase for every published APK.
- Android `versionName` is supplied to the manual release workflow.
- The release includes `ai-gdt-<versionName>.apk` and `SHA256SUMS.txt`.
- Release notes identify channel, version, changes, known issues, and minimum supported version.
- The release API's asset digest is used by the updater. If a trusted SHA-256 digest is unavailable, installation is blocked rather than silently skipping verification.

## In-app updater behavior

The implementation must:
- show installed version and selected channel;
- offer stable by default and optional Join Beta / Leave Beta;
- check for releases without requiring a login or exposing a token;
- show release notes and download size;
- download only the matching APK asset over HTTPS;
- verify SHA-256 before opening Android's package installer;
- explain the Android "install unknown apps" permission when needed;
- never silently install, downgrade, or replace an incompatible application;
- retain app data and offer a clear retry path after download failure.

## Rollout and rollback

- Owner approves each stable release.
- Beta is opt-in and visibly labelled as potentially unstable.
- Use a small beta cohort before stable publication.
- A rollback is a new, higher-versionCode corrected APK; Android does not permit a lower versionCode update.
- Keep prior signed release assets and release notes for recovery.

## Current implementation gates

- [ ] Confirm the signing certificate of the installed APK and determine whether a permanent release key already exists.
- [ ] Owner creates/recovers the permanent signing key and configures protected GitHub secrets.
- [ ] Configure required reviewers on the `android-release` GitHub environment.
- [ ] Add and test the native in-app update checker, digest-verified download, and installer handoff.
- [ ] Test stable/beta channel separation, interrupted downloads, signature mismatch, and data preservation on physical devices.
- [ ] Publish a first owner-approved signed release only after all gates pass.

A debug APK is not a production update. A successful CI build is not proof of signing continuity or physical-device compatibility.
