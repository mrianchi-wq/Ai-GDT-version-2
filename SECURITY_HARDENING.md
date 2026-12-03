# AI GDT Security Hardening

## Scope and truthfulness

This workstream hardens the AI GDT source project on the isolated branch `security/virus-and-hack-hardening`. The original development branch and `main` remain untouched. Backups exist for the pre-audit working branch and the original `main` branch.

A clean automated scan is not proof that an application is immune to hacking, malware, account takeover, data loss, or denial of service. Security status requires repeatable tests, code review, deployment verification, and physical-device testing.

## Controls added

- npm dependency audit fails CI for high or critical advisories.
- Full Git history secret scanning with checksum-verified Gitleaks.
- GitHub CodeQL scans TypeScript/JavaScript and Kotlin/Java.
- Dependabot monitors npm, Gradle, and GitHub Actions dependencies weekly.
- API responses disable framework fingerprinting, set defensive headers, and mark API/authentication responses no-store.
- Backend bearer tokens are now stored as SHA-256 digests, not reusable plaintext tokens. Auth schema v4 rotates legacy tokens at startup.
- Android bearer tokens and session IDs are encrypted with AES-256-GCM using a key held by Android Keystore. Existing plaintext Android preferences are migrated and cleared.

## Findings and remediation status

1. **Historical committed bearer token.** The full-history scan found a legacy token in the old `data/gdt_database.json` file in commit `ea41ee66d3e96dc134fa2d7e7938f1b9ddf7e364`. The token value was redacted and is not repeated here. The exact Gitleaks fingerprint is allowlisted in `.gitleaksignore` only because the auth v4 migration rotates all legacy user tokens; backend smoke tests verify the old analyst and owner tokens are rejected and no raw tokens remain in the migrated database. The old token must still be treated as compromised until the security branch is merged/deployed and the deployed service is verified to reject it. The historical commit remains in Git history; this allowlist does not erase it.
2. **Account identity verification is incomplete.** Analyst profile creation accepts an email address without verifying control of that mailbox. Existing-account recovery explicitly says verified sign-in is not enabled. A production identity provider and recovery process are still required.
3. **Rate limiting is process-local.** Login and owner-setup attempt buckets disappear on restart and are not shared between instances. Production requires a persistent/shared rate-limit store and abuse monitoring.
4. **Database storage is local JSON.** This is not suitable for multi-instance production. It needs access-controlled durable storage, encryption at rest, atomic backups, and tested restore procedures.
5. **Production deployment boundary is not verified.** HTTPS, reverse-proxy trust, secret-manager configuration, WAF/rate controls, log retention, alerts, and backup restoration require environment-level verification.
6. **Android secure storage needs emulator and device verification.** An instrumentation test now covers migration, encrypted persistence, read-back, and clearing. The test must pass in CI; physical-device testing is also required.
7. **Malware protection is layered, not absolute.** Dependency scanning, source analysis, secret scanning, Android artifact scanning, signed release artifacts, least privilege, and post-release monitoring should be combined. No app can be guaranteed virus-proof or unhackable.

## Verification results

- Web TypeScript check, core tests, production build, and backend smoke tests passed on the security branch.
- npm audit reported zero vulnerabilities at the time of the successful run.
- The backend smoke test includes legacy token revocation, hash-only token persistence, authenticated /api/auth/me not echoing bearer credentials, cross-account isolation, and credential-free backup checks.
- Android Keystore instrumentation, Kotlin CodeQL, and the full security workflow remain subject to their latest CI run results.
- The Gitleaks history finding is a documented historical exception, not a claim that the historical credential was erased.

## Release acceptance gates

- [x] Web typecheck, core tests, production build, backend authentication/isolation smoke tests.
- [x] npm audit has no high/critical vulnerabilities in the recorded run.
- [ ] Gitleaks history scan passes with only the documented historical fingerprint exception; deployment must confirm old tokens are rejected.
- [ ] CodeQL findings are triaged; no unresolved critical/high findings.
- [ ] Android Keystore instrumentation tests pass and real-device checks are completed.
- [ ] Verified email/identity authentication, account recovery, session revocation, and owner MFA/security policy are tested.
- [ ] Persistent shared login/setup throttling and abuse alerts are tested.
- [ ] Database migration, encryption/access control, backup integrity, and restore drill pass.
- [ ] Production HTTPS, secure headers, trusted proxy configuration, secret management, and network restrictions are verified.
- [ ] Release APK/AAB signature and provenance are verified.
- [ ] Independent security review / penetration test is completed before public launch.

## Test reporting

A control is marked passed only with a successful CI run, reproducible test evidence, or documented environment verification. An unavailable scan, skipped job, unconfigured service, or untested assumption is not passed.