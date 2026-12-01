# AI GDT Security Hardening

## Scope and truthfulness

This document tracks security work for the AI GDT application. A clean automated scan is not proof that an application is immune to hacking, malware, account takeover, data loss, or denial of service. Security status must be based on repeatable tests, code review, deployment configuration, and device testing.

All changes in this workstream are isolated on `security/virus-and-hack-hardening`. The pre-audit source snapshot is preserved on `backup/pre-virus-security-audit-2026-12-01`. Do not merge this branch or deploy it without the owner's approval.

## Automated controls added in this workstream

- npm dependency audit fails CI for high or critical advisories.
- Gitleaks scans the complete Git history for exposed credentials.
- GitHub CodeQL scans TypeScript/JavaScript and Kotlin/Java.
- Dependabot checks npm, Gradle, and GitHub Actions dependencies weekly.

## Findings from source review

These are real review findings, not claims of successful exploitation:

1. **Authentication is not production identity verification.** Analyst profile creation currently accepts an email address without verifying control of that mailbox. Existing-account recovery explicitly reports that verified sign-in is not enabled. This permits account impersonation and must be fixed before production.
2. **Guest/session tokens are stored as bearer values in the JSON database and Android preferences.** The Android client uses ordinary SharedPreferences. Production should use platform-protected encrypted storage and server-side hashed/revocable tokens, with migration and recovery tests.
3. **Rate limiting is process-local.** Login and owner-setup attempt buckets disappear on restart and are not shared between instances. Production needs a persistent/shared rate-limit store and abuse monitoring.
4. **The backend uses a local JSON file as its database.** This is not an appropriate multi-instance production database and needs access-controlled durable storage, atomic backups, restore drills, and encryption at rest.
5. **No verified production deployment boundary was present in the reviewed source.** HTTPS, reverse-proxy trust, secret-manager configuration, WAF/rate controls, log retention, alerting, and backup restoration need environment-level verification.
6. **Android real-device resilience remains unverified.** OCR/MediaProjection lifecycle, permission revocation, process death, token refresh, and network failure require physical-device tests.
7. **Malware protection is not a single code feature.** CI scanning, dependency hygiene, signed release artifacts, least privilege, protected build credentials, and post-release monitoring must be combined. No app can be guaranteed “virus-proof” or “unhackable.”

## Release acceptance gates

- [ ] npm audit has no high/critical vulnerabilities, or every exception is documented and approved.
- [ ] Gitleaks full-history scan is clean; any finding is investigated and exposed credentials are rotated.
- [ ] CodeQL reports are triaged; no unresolved critical/high findings.
- [ ] Verified email/identity authentication, account recovery, session revocation, and owner MFA/security policy are tested.
- [ ] Persistent shared login/setup throttling and abuse alerts are tested.
- [ ] Database migration, encryption/access control, backup integrity, and restore drill pass.
- [ ] Production HTTPS, secure headers, trusted proxy configuration, secret management, and network restrictions are verified.
- [ ] Android private credential storage, app permissions, exported components, and release signing are reviewed.
- [ ] Physical-device tests pass for supported Android versions and interrupted observation.
- [ ] Release APK/AAB signature and provenance are verified.
- [ ] Independent security review / penetration test is completed before public launch.

## Test reporting

A control is marked passed only with a successful CI run, reproducible test evidence, or documented environment verification. An unavailable scan, skipped job, unconfigured service, or untested assumption is **not passed**.
