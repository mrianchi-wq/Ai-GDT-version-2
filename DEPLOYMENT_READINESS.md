# AI GDT deployment readiness

## Current runtime requirements

- Node.js 22 or later.
- Set `NODE_ENV=production` and allow the host to supply `PORT`.
- Build the web client with `npm run build`; run the API and static frontend with `npm start`.
- Set `GEMINI_API_KEY` only if Gemini-backed features are enabled.
- Set `AI_GDT_OWNER_EMAIL` to the exact Master Owner mailbox.
- Configure `RESEND_API_KEY`, `AI_GDT_FROM_EMAIL`, and a random `AI_GDT_RECOVERY_SECRET` of at least 32 bytes to enable email-only owner recovery.
- Configure `AI_GDT_BACKUP_FILE` only when an actual archive is present on the server.
- The Android release must use an HTTPS backend URL. Emulator-only HTTP is enabled only in debug builds.

## Important production blockers

The current backend persists users, sessions, and audit events in a local JSON file under `data/`. This is suitable only for a single-instance prototype with a durable writable disk. It is **not safe to deploy as a multi-instance or ephemeral serverless service**: local files may be lost on restart or diverge between instances. Before public launch, migrate this store and recovery challenge/rate-limit state to a managed shared database/TTL store, add backups and restore drills, and validate concurrency.

Email recovery currently holds one-time challenges and reset tickets in process memory. It requires a single server process for the complete request/verify/reset sequence. For a scaled or serverless deployment, move challenge state and rate limits to a shared TTL store before enabling production recovery.

The public analyst login still accepts an email address without proving mailbox ownership, and unauthenticated requests can resolve to the shared default analyst identity. Do not expose the web app to public multi-user traffic until analyst email verification (or another real authentication method) is implemented and every private data route requires a valid bearer session.

The native Android companion currently uses its configured session ID and does not yet perform independent device/account authentication against the API. Do not distribute it to multiple users against a shared production backend until device/user authentication and per-user session provisioning are completed.

A signed release keystore and production backend URL are owner-controlled setup items. Do not store signing keys, passwords, API keys, or database credentials in Git or chat.
