# Issues

Review of branch `fix/audit-remediation` at `ed467df`, 2026-12-24.
Spec references are to `CLAUDE.md`. Task numbers (T..) are in `tasks.md`.

**Evidence:** `[RUN]` reproduced on a temporary database with all outbound network blocked. `[CODE]` confirmed by reading the code path, not executed.

**State of the checks:** `tsc` is clean. `vitest` gave 38 passed, 1 failed, 8 skipped; both failures were timeouts on a slow run. Both frontends lint with warnings only. `npm audit --omit=dev` reports 11 advisories (1 critical, 4 high).

This is not a penetration test. Frontend screens were checked by searching and reading key files, not by using them in a browser or on a phone.

## Critical: fix before any real client uses it

| ID | Issue | Where | Evidence | Task |
|----|-------|-------|----------|------|
| I-01 | **Account takeover.** Signing up with another client's phone number attaches the attacker's password to that client. After she approves it, the attacker logs in with the victim's stored email, as a verified (no-fee) client. | `routes/patient.ts` signup | [RUN] | T01 |
| I-02 | **Free bookings without approval.** Guest clients get `approval_status = 'approved'` by default, and patient forgot-password works for any client with an email. Book once, reset the password, log in, then book unlimited sessions with no payment. | `db/index.ts`, `routes/patient.ts` | [CODE] | T01 |
| I-03 | **Payment is asked for before the slot is held.** The page never calls `/api/public/holds`. The hold is made only after the client has paid and typed the reference. A taken slot, a late submit (over 30 minutes) or a verifier rejection loses the money with no record. Spec §7 steps 4-7. | `BookingPaymentForm.tsx`, `routes/public.ts` | [CODE] | T03, T04 |
| I-04 | **A partial payment cannot be completed.** The second-payment endpoint exists, but no screen calls it. No countdown, no remaining amount flow. Spec §16. | `public-app` | [CODE] | T04 |
| I-05 | **Verified money disappears.** A partly paid session that expires keeps its payment attached to the expired session. It is not in Today or the unapplied list. | `cron.ts`, `/api/admin/today` | [RUN] | T05 |

## High

| ID | Issue | Where | Evidence | Task |
|----|-------|-------|----------|------|
| I-06 | A rejected patient keeps dashboard access for 30 days. Patient sessions cannot be revoked, including after a password reset. | `getPatientFromSession` | [RUN] | T02 |
| I-07 | Names are HTML-encoded into the database (`O'Neil` is stored as `O&#x27;Neil`) and show that way on screen, in emails and in SMS. | `utils/sanitize.ts` | [RUN] | T06 |
| I-08 | Saving Settings overwrites Monday-Friday custom hours with the global shift start and end. | `settings.service.ts` `updateSettings` | [RUN] | T07 |
| I-09 | Settings has no control for booking horizon, minimum notice, consent text, receipt retention, or offering both 60 and 90 minutes. Spec §6. | `SettingsPage.tsx` | [CODE] | T07 |
| I-10 | No terms or non-refundable checkbox, no consent recorded, no guardian field, no duration choice. The fee shown ignores duration. Spec §7 step 3. | `public-app` | [CODE] | T03, T04 |
| I-11 | `trustProxy` is off. Behind a proxy all visitors share one rate-limit bucket, so anyone can lock her out of login or block all bookings. | `app.ts`, `utils/rateLimit.ts` | [CODE] | T08 |
| I-12 | Private booking links (`/m/<token>`) and reset tokens in URLs are written to the request log. Only `/api/m/` is redacted. | `app.ts` `redactSensitiveUrl` | [CODE] | T08 |
| I-13 | The receiver check passes when no payment account is active. Default settings ship placeholder accounts (`0911234567`) that real clients would be told to pay. | `payment.service.ts`, `settings.service.ts` | [CODE] | T09 |
| I-14 | Anyone can block a slot for good: an uploaded image makes it `needs_review`, which never expires and does not count toward the per-phone cap. | `routes/public.ts`, `hold.service.ts` | [CODE] | T05 |
| I-15 | A weekly series cannot be stopped or ended. There is only a create route, and the nightly job keeps adding dates. | `routes/admin.ts` | [RUN] | T10 |
| I-16 | Re-verify always fails for a manual-review booking made by the current page, because the payment is older than the session ("predates this appointment hold"). | `/api/admin/payments/:id/reverify` | [CODE] | T03 |
| I-17 | Unapplied payments cannot be applied to a session or closed, so they stay in needs-attention. | `routes/admin.ts`, `TodayPage.tsx` | [CODE] | T05 |
| I-18 | No compression. The booking page sends about 500 KB of JS and CSS against a 150 KB target (§2, §16). The admin bundle is 820 KB. | `app.ts`, build | [RUN] no `content-encoding` | T13 |
| I-19 | `Dockerfile` copies `drizzle/`, which no longer exists, so the image cannot build. | `Dockerfile` | [CODE] | T14 |
| I-20 | A push to `main` deploys with no tests, and FTP defaults to unencrypted `ftp`. | `.github/workflows/deploy.yml` | [CODE] | T14 |
| I-21 | 11 dependency advisories, including direct ones: `fastify`, `zod`, `nodemailer`, `react-router-dom`. | `package-lock.json` | [RUN] | T14 |

## Medium

| ID | Issue | Where | Evidence | Task |
|----|-------|-------|----------|------|
| I-22 | Deleting a client keeps future sessions, their active series, receipt images, payer details in `raw_response_json`, and the verified flag. Export omits reschedule history, series and reminders. | `routes/admin.ts` | [CODE] | T11 |
| I-23 | A moved session gets no new 4-hour reminder (deduplicated by session ID only). | `cron.ts` | [CODE] | T12 |
| I-24 | The client reminder email is signed with the practice name, which defaults to "... Psychology Practice". Spec §10 requires neutral wording. | `/api/admin/sessions/:id/notify` | [CODE] | T12 |
| I-25 | The late-booking notice is not built (§7, `DECISIONS.md` D4). | `public-app` | [CODE] | T04 |
| I-26 | The calendar buffer is hard-coded to 10 minutes and resize snaps to 15 (spec: setting, 30-minute steps). | `CalendarPage.tsx` | [CODE] | T07 |
| I-27 | Tests can reach the real verifier: `.env` points to it and nothing blocks `fetch` during tests. | `tests/` | [CODE] | T00 |
| I-28 | Holidays are empty on a new install until she presses preload. | `server.ts` | [CODE] | T14 |
| I-29 | Encrypted backup covers the database only, not receipts, uploads or `vapid.json`. | `backup.service.ts` | [CODE] | T14 |
| I-30 | Dev service workers and log audit files are committed. | `admin/dev-dist`, `public-app/dev-dist`, `logs/` | [CODE] | T14 |

## Needs your decision (not assigned to Gemini)

- **Do approved portal patients pay the fee?** (`DECISIONS.md` D1.) Today approval makes them verified, so they pay nothing. The spec says verified clients never book extra sessions.
- **Is Vercel a real target?** `vercel.json` and `api/index.ts` run SQLite in `/tmp`, which loses data between instances. Do not deploy there.
- **Was `main` ever deployed with the earlier audit's P0 holes?** If so, rotate secrets and check live data (`docs/AUDIT.md` P0-0).
- **Agent permissions on this machine.** Your Antigravity global allow list includes `git push`, `git push -u origin master --force` and `deploy.sh`, so Gemini can run them without asking. Consider removing them.
