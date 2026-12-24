# Tasks for Gemini

You are fixing a live-bound booking app. Claude reviewed it and will review every commit you make.
Read `CLAUDE.md` (the spec), then `issues.md` (the defects, IDs `I-..`), then this file.
The earlier build tracker that was in this file is in git history.

## How we work (updated 2026-12-24)

You have **no shell access** in this setup. Running any command ends your session, so use only your file tools to read, search and edit. You write the code and tests for one task per session. Claude reviews the diff, runs the checks and commits it, or sends it back to you. Where the rules below say to run or commit something, Claude does that step.

## Rules

1. **Do only the tasks named in your prompt**, in order. One task, one commit.
2. **Never run** `git push`, `git reset`, `git checkout -- <file>`, `git rebase`, `git commit --amend`, any deploy script, or `gh workflow`. A push to `main` deploys to production.
3. **Never read, print, edit or commit** `.env`, `data/`, `data.db`, `uploads/`, `logs/`.
4. **No network in tests.** Never call the real verifier, SMTP, push or Google. Stub `fetch`.
5. Stay on the current branch. Stage files by name (`git add <path> ...`), never `git add -A` or `.`.
6. Never log names, phones, emails, notes or receipt contents (§0.4). Money is integer santim. No floats.
7. Collect no health information (§10).
8. Write the test first and see it fail for the stated reason. Then fix.
9. Do not weaken, skip or delete a test to make it pass. If a behaviour change makes an old test wrong, update it and say why in the commit body.
10. Schema changes go in `src/db/index.ts` (the single source), plus `src/db/schema.ts`, then `npm run db:schema`. Existing databases must upgrade without data loss.
11. Do not refactor beyond the task. Do not add dependencies unless the task says so.
12. If a task conflicts with the spec or cannot be done as written, stop, explain why, and commit nothing for it.

## Before every commit

```
npx tsc --noEmit -p .
npx vitest run
```
If you touched a frontend: `npm run build --prefix admin` and/or `npm run build --prefix public-app`.
All must pass. Then commit with the message given in the task, and add this trailer:

`Co-Authored-By: Gemini <noreply@google.com>`

End your run with a short report: for each task, the commit hash, what changed, what you verified, and anything you could not verify.

---

## Batch 1: safety net and accounts

### T00. Tests can never reach the network (I-27)
- Add a vitest `setupFiles` entry that replaces `globalThis.fetch` with a function that throws `Error('Network is blocked in tests')`. Tests that need a response stub it themselves.
- Set `testTimeout: 30000` and `hookTimeout: 120000` in `vitest.config.ts` (this machine is slow; two tests timed out).
- Accept: all tests pass; a test proves an unstubbed `fetch` throws.
- Commit: `test: block outbound network in tests and raise timeouts`

### T01. Close account takeover and free bookings (I-01, I-02)
Today `POST /api/patient/signup` writes a password onto an existing client matched by phone, and guest clients default to `approval_status='approved'`, so forgot-password turns any guest into a portal user.

Required behaviour:
- New approval state `none` means "no portal account". Public booking, admin-created clients and series clients get `none`. Set it explicitly on every insert and change the column default for new databases.
- One-time upgrade: clients with no `password_hash`, no `google_id`, not verified and status `approved` become `none`.
- Signup whose phone **or** email matches an existing client must not modify that client: no password, no email, no status, no token. Return the same success body as a new signup, so the response reveals nothing about who is a client. Store the request (new table `account_requests`: id, client_id, email, created_at; no password).
- She sees these requests in the pending list, labelled as matching an existing client `C-....`. Approving one sends a set-password link to the email **already stored on the client record**, never the typed one. If the record has no email, the API returns a clear message telling her to confirm identity by phone and add the email first. Rejecting deletes the request.
- Forgot-password and reset work only for clients that have an approved portal account, or for a set-password link issued by that approval. The response stays generic.
- `POST /api/patient/sessions/book` requires status `approved` AND `is_verified`, and gets a rate limit.
- Google sign-in must not link to, or unlock, a client whose status is `none`; treat it like signup above.
- Show the new request type in the admin app (Today and Clients).
- Tests: the takeover sequence fails; guest + forgot-password + login fails; normal new signup, approval and login still work; approved matched request sends to the stored email only.
- Commit: `fix(auth): stop portal signup and password reset from taking over clients`

### T02. Revocable patient sessions (I-06)
- Add `patient_sessions` (like `admin_sessions`), store only the session id in the signed cookie, check expiry server-side.
- Every patient route also requires the client to be not deleted and `approved`.
- Revoke on logout, password reset, reject and delete. Old cookies simply become invalid.
- Tests: after reject, reset and delete, `/api/patient/dashboard` returns 401.
- Commit: `fix(auth): server-side patient sessions that can be revoked`

## Batch 2: booking and money

### T03. Hold-first booking, server side (I-03, I-10, I-16)
- `POST /api/public/holds` requires `consentAccepted: true` and `feeNonRefundableAccepted: true`, accepts `guardianName` and `durationMin`, records consent version and time.
- `GET /api/public/holds/:id` with the hold secret in an `x-hold-secret` header returns status, amount paid, amount due, expiry. Wrong secret: 403. No personal data.
- Payment goes only through `POST /api/public/booking/:id/payment`. Remove the pay-first `POST /api/public/booking` and update its tests.
- A failed or rejected payment never deletes the session; the hold stays until it expires.
- When a payment is rejected only because of its date, but the receiver matched (the money reached her), record it as unapplied instead of discarding it.
- `/api/public/config` returns the fee per offered duration, computed by `computeSchedulingFeeCents`.
- Tests: two simultaneous holds on one slot give one success; partial then second payment confirms; replay rejected; consent missing gives 400; an admin re-verify of a `needs_review` booking succeeds.
- Commit: `fix(booking): hold the slot before payment on the server`

### T04. Hold-first booking page (I-03, I-04, I-10, I-25)
- Steps: slot and duration (60/90 when both offered) → details (name, phone, email, guardian if booking for someone under 18, both required checkboxes) → hold → payment → result.
- Payment screen: fee for the chosen duration, accounts with holder name, a countdown to hold expiry, provider, reference, optional screenshot.
- Short payment: show "paid X of Y, send Z" and a form for the next reference, on the same screen.
- Keep `sessionId` and hold secret in `sessionStorage` so returning from a banking app resumes the payment screen.
- Expired hold: say so plainly and offer to pick a new time.
- Late-booking notice when the slot starts within `lateNoticeHours` (new setting, default 3): start time, full address, and "Only book if you can arrive on time. The fee is non-refundable." Show before payment.
- If no active payment account exists, say booking is unavailable and show the contact details.
- No new dependencies. Keep wording neutral and short. Update `DECISIONS.md` D4.
- Commit: `fix(booking): hold-first booking page with countdown and partial payments`

### T05. Never lose money, never lock slots forever (I-05, I-14, I-17)
- Add `payments.client_id` and fill it for existing rows from their session.
- One function expires holds, used by cron and by the inline expiry path: verified payments on an expiring session become unapplied (`session_id` null, original session id kept).
- Today shows unapplied payments with the client name. Add admin actions: apply to a chosen session (confirms it when the sum covers the fee) and mark resolved with a short reason. Audit both.
- `needs_review` counts toward the per-phone hold cap. A `needs_review` session whose start time has passed stays in needs-attention and no longer blocks anything.
- A screenshot can only be submitted while the hold is valid.
- Tests: partial payment then expiry appears in needs-attention; apply confirms; resolve removes it; the cap counts `needs_review`.
- Commit: `fix(payments): keep expired-hold money visible and resolvable`

## Batch 3: correctness

### T06. Stop HTML-encoding stored text (I-07)
- `sanitizeText` strips null bytes, control characters and tags, and trims. No entity encoding. React already escapes output.
- One-time upgrade decodes `&#x27; &quot; &lt; &gt; &amp;` (ampersand last) in client names and notes, block reasons, holiday names, posts, materials and workshop text. It must run only once (`PRAGMA user_version`).
- Check every place text goes into HTML email and escape it there.
- Commit: `fix(data): store text as typed and escape at output`

### T07. Settings tell the truth (I-08, I-09, I-26)
- `updateSettings` never rewrites `workingHours` from shift fields. The admin page edits each weekday directly.
- Validate: `HH:MM` with start before end, rate > 0, fee percent 0-100, buffer 0-120, horizon 1-365, notice >= 0, hold 5-60, durations a non-empty subset of 60 and 90.
- Add controls for both durations, booking horizon, minimum notice, consent text (bump `consentVersion` when it changes), receipt retention, late-notice hours.
- Calendar buffer uses `bufferMin`; resize snaps to 30 minutes between 60 and 180 while drag stays at 15.
- Commit: `fix(settings): keep weekday hours and expose every setting`

### T08. Proxy and log privacy (I-11, I-12)
- Env `TRUST_PROXY_HOPS`, default 1 in production and 0 otherwise, passed to Fastify `trustProxy`. Document it in `.env.example`.
- Redact `/m/<token>`, `?m=`, `token=` and `resetToken=` in logged URLs. Do not log `remoteAddress`.
- Prune expired rate-limit buckets.
- Tests for the redaction and for two forwarded IPs having separate limits.
- Commit: `fix(security): real client IPs for limits and no tokens in logs`

### T09. Receiver check fails closed (I-13)
- No active account for the chosen provider means the payment is not auto-confirmed.
- Default settings ship an empty `paymentAccounts` list. Existing saved settings are not changed.
- Name-only matching requires the full configured holder name, ignoring case and spacing, or goes to manual review.
- Admin Settings shows a warning while no account is active.
- Commit: `fix(payments): require a configured receiving account`

## Batch 4: her daily use

### T10. Stop and list weekly series (I-15)
- `GET /api/admin/series?clientId=`, `PATCH /api/admin/series/:id` (end date or active=false, with an option to cancel future occurrences). Show and stop series on the client page.
- Commit: `feat(series): list, end and stop weekly series`

### T11. Delete and export are complete (I-22)
- Delete: cancel future sessions, deactivate series, delete receipt images, clear `raw_response_json` of that client's payments, unverify, revoke sessions, remove account requests. Payment amounts stay so income is unchanged.
- Export: add reschedule history, series, reminders. Escape CSV fields and neutralise leading `= + - @`.
- Commit: `fix(privacy): complete client deletion and export`

### T12. Reminders and neutral wording (I-23, I-24)
- Moving a session clears its push reminder so a new one fires.
- New setting `senderName` (default `Appointments`) signs all client emails.
- Today hides `expired` sessions. Morning summary adds the needs-attention count and uses a `morningSummaryTime` setting (default 07:00).
- A tapped notification opens that session with the Email and SMS buttons.
- Commit: `fix(reminders): re-remind moved sessions and keep wording neutral`

## Batch 5: ship-ready

### T13. Lighter pages (I-18)
- Add `@fastify/compress`. Long cache for hashed assets, no-cache for HTML and service workers.
- Lazy-load the landing page, portal and client portal so `/book` loads only the booking code.
- Report before and after transferred sizes for `/book`. Target under 150 KB.
- Commit: `perf: compress responses and split the public bundle`

### T14. Build, deploy and housekeeping (I-19, I-20, I-21, I-28, I-29, I-30)
- Remove the `drizzle/` copy from `Dockerfile` and check the workspace install steps make sense.
- Workflow runs typecheck and tests before deploy; FTP protocol defaults to `ftps`.
- `npm audit fix` without `--force`. Report what remains.
- Seed holidays on first boot only.
- Backup also covers receipts, uploads and `vapid.json`, encrypted; update restore and `docs/BACKUP.md`.
- `git rm --cached` the `dev-dist` folders and `logs/`, and ignore them.
- Commit: one per bullet is fine here.

---

## Review log

Claude appends findings here after each batch. A `REWORK` entry must be fixed before the next batch.

---

## T15 (URGENT, do before T02): nothing hard-coded, everything from the backend

Owner's words: "zero hard coded items, all controlled from the backend, no more Dr. Hana, no more quotes added". The client reviews this next.

**Forbidden in any shipped source** (src/, admin/src, public-app/src, both index.html and vite.config.ts): the practitioner's or practice's name ("Hana", "Almaz", "YerasWEg", "YW" initials), demo phone/account numbers as data, unsplash URLs, the address ("Bulgaria", "African Union"), prices used as fallbacks (1200, 300, 25%), the verifier URL, and any invented quote or testimonial. Input placeholders such as "0911234567" or "Hana Girma" become neutral ("09XXXXXXXX", "Full name").

**Backend (single source of truth)**
1. `settings.service.ts` defaults become neutral placeholders: practiceName "My Practice"; practitionerName, credentials, quote, quoteAuthor, bio, locationText, verifierBaseUrl empty; trainingPosters [] and paymentAccounts []. `normalizeVerifierBaseUrl` falls back to `env.VERIFIER_BASE_URL` or '' (env only). With no receiving account or verifier URL, verification fails closed into manual review.
2. New `siteContent` object in settings holding EVERY piece of marketing text on the public site: hero headline, bio fallback, trust line, concern cards (list of title/text), "approach" section (heading, body, pillar list), how-it-works steps, location and confidentiality text, pricing strip, FAQ (list of question/answer), call-to-action bands, headings and subtitles of the workshops/articles/resources pages, footer tagline, late-booking and booking-form notes, portal notices, page title suffix and meta description, and `city`. Defaults are short and neutral. Support tokens {practice}, {practitioner}, {city}, {location}, {duration}, {rate}, {fee}, {providers}, filled in by one shared helper. An empty string or empty list hides that element or section. Do not ship the Amharic "weg" essay or the Amharic trust line as defaults.
3. Validate `siteContent` with zod (length limits) and return it from GET /api/public/config. Remove every `|| 'literal'` fallback for settings values in routes and services. `feeEtb` comes from the server's fee function only.
4. All emails and server messages use practiceName / practitionerName / locationText from settings (empty practitioner: "the practice"). Keep wording neutral as CLAUDE.md section 10 requires.
5. `app.ts`: inject title, description, og tags, theme colour and app name into both served index.html files from settings (HTML-escaped), and serve `/manifest.webmanifest` and the admin manifest dynamically from settings. Source index.html and vite.config.ts carry only neutral placeholders; JSON-LD is built from settings or removed.
6. Remove demo article/material seeding in `src/db/seedContent.ts` (seed nothing).
7. One-time upgrade (`PRAGMA user_version = 2`, inside `runDbUpgrades`): in the stored settings row, replace a value ONLY if it exactly equals an old stock default (names, credentials, quote, quoteAuthor, bio, location, the two demo payment accounts, the three unsplash posters). Set `published = 0` for the three demo post slugs when authorName is the old demo name (do not delete). Never touch a value the owner has edited.

**Frontends**
8. public-app and admin render only what the API returns: no name fallbacks, no default config object with personal data (neutral empty state while loading). Brand initials derive from practiceName. Quote card renders only when she has set a quote.
9. Admin Settings: a "Website text" tab to edit every `siteContent` field, including adding and removing list items. New content author defaults to practitionerName from settings.

**Tests**: config returns neutral defaults; editing siteContent and names changes /api/public/config, the served index.html title and the manifest; the upgrade replaces stock values and keeps edited ones; a test that scans src/, admin/src, public-app/src and the html/vite config files and fails on "Hana", "Almaz", "YerasWEg", "unsplash", "Bulgaria" (allow only the upgrade's list of old values, in one file `src/db/legacyDefaults.ts`).

Commit message: `feat(content): take all practice details and website text from settings`

### 2026-12-24 review: T01, responsive fixes, T15 (all committed, 67 tests passing)
- Fixed in review: T15 broke the public-app build (payment account type); backup pruning would have deleted new backups first after the file prefix change; the `.org` verifier typo correction was dropped; portal wording still said "therapist"/"Sanctuary".
- Deploy note: `SMTP_HOST` and `VERIFIER_BASE_URL` no longer have built-in defaults. The server's environment must set them (or set the verifier URL in admin Settings) before the next deploy, or emails and automatic verification stop.
- Still open: check pages in a real browser; approved portal users created before T01 are reset to "none" and need re-approval.

### 2026-12-24: T03 and T04 finished by Claude (Gemini hit its quota)
- Gemini wrote most of the T03 server changes. Claude wrote the hold-first booking page, 60/90 picker, terms, guardian field, countdown, part payment, late notice, and the tests. 72 tests pass.
- Not checked in a real browser. `DECISIONS.md` D4 not yet updated.
