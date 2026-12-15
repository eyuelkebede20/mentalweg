# Technical and Product Audit: Practice Scheduler (YerasWEg)

- **Date:** 2026-12-13
- **Commit audited:** `30aae33` (branch `main`, clean tree)
- **Scope:** the whole repository: `src/` (Fastify API), `admin/` (React PWA), `public-app/` (React public site), tests, deployment config, and docs.
- **Method:** I read all server code line by line and read the frontends for their API calls and key flows. I compared everything against the build spec in `CLAUDE.md` and the owner notes in `booking.md` and `workflow.md`. Critical findings were then reproduced at runtime with an in-process app instance against a **throwaway SQLite database** in a temp folder. The project's `data/data.db` was not read or modified.
- **Source changes:** none. This file is the only change.

Evidence labels used below:

- **[RUN]**: reproduced at runtime (probe script, isolated DB)
- **[CODE]**: confirmed by reading the code path end to end
- **[INFER]**: likely, but not exercised

---

## Remediation status (updated 2026-12-15)

Most fixes were made in the working tree after this audit; the rest were finished on 2026-12-15. None of it is committed yet. The rest of this report describes the code **as audited at `30aae33`**. The table below records what is now fixed and how each fix was checked.

**Verification:** `npx vitest run` with a temp `DATA_DIR`: **10 files, 44 tests, all passing**; `tsc --noEmit` clean; both frontends build. The original runtime probe was re-run against the new code with all outbound network blocked. Every attack in it now fails: admin API 401 without a session, `TEST` reference rejected, Sunday 03:00 and past-date bookings rejected (400), forged Google token 401, unauthenticated upload 401, case-changed replay rejected, downgrade via `/booking/:id/payment` rejected. Tests now use a temp database (`tests/globalSetup.ts`), so `npm test` no longer wipes `data/data.db`.

| Item | Status | Evidence |
|---|---|---|
| P0-0 | **Owner action.** Rotate secrets and check live data if `main` was deployed | — |
| P0-1 Admin auth, session table, login screen, forgot/reset, boot refusal, field redaction | Done | [RUN] probe; `security_audit.test.ts` |
| P0-2 `TEST`/`MOCK` bypass test-only | Done | [RUN] probe; test |
| P0-3 Google token verification | Done. Also, on 2026-12-15, `GOOGLE_CLIENT_ID` became **required**: Google sign-in is refused if it is not set. The portal now gets the client ID from `/api/public/config` (it was a hard-coded dummy) and hides the Google button when none is set. The browser fallback that built an unsigned token was removed | [RUN] probe; [CODE] |
| P0-4 Uploads (type checks, private receipts, admin-only serving, nosniff) | Done | test |
| P0-5 Slot rules on all write paths | Done | [RUN] probe; tests |
| P0-6 Payment rules (provider enum, global duplicate, receiver, receipt date) | Done | test |
| P0-7 Hold secret on `/booking/:id/payment` | Done | [RUN] probe; test |
| P1-1 State machine, payment status | Done | [CODE] `sessionState.service.ts` |
| P1-2 Unapplied payments, overpayment flag | Done | test |
| P1-3 Transactions, reschedule status | Done | tests |
| P1-4 Do approved patients pay? | **Owner decision.** See `DECISIONS.md` D1 | — |
| P1-5 Rate limits, Origin check, security headers | Done. Added 2026-12-15: strict **CSP** and HSTS in production, and a cap of 2 unpaid holds per phone. **Turnstile not built** | test |
| P1-6 Logging scrub, `/api/m/:token` redaction | Done | [CODE] |
| P1-7 Neutral wording | Client-facing text done: emails, push, and the `.ics` file (2026-12-15). Landing-page marketing copy and default branding still say "psychology", which the spec allows for the landing page; she can edit them in Settings | test (`.ics`) |
| P1-8 Client export, delete clears auth fields | Done | [CODE] |
| P1-9 Nightly encrypted backup and restore procedure | **Done 2026-12-15.** `backup.service.ts`, `npm run backup:now` / `backup:restore`, `docs/BACKUP.md`. Copying off the server is a host task | [RUN] backup, restore (`integrity_check=ok`) and wrong-key rejection; test |
| P1-10 `foreign_keys` on, one schema source | Done. **Re-checked 2026-12-16:** three schema sources had drifted. The boot SQL in `src/db/index.ts` is now the only source. `schema.sql` is generated from it (`npm run db:schema`) and no longer seeds a default `admin123` login. The stale Drizzle migration, `drizzle.config.ts` and the `db:push`/`db:generate` scripts were removed | [RUN] generated schema matches boot DB |
| P1-11 Test isolation, tests for P0 items | Done | test run |
| P1-12 Dockerfile | Done (`verifier-api` copy removed). The deploy target is still the owner's choice | [CODE] |
| P1-13 Duplicate calendar events | **Re-checked 2026-12-16:** fixed (one row per session). The route also loaded every payment ever made on each calendar fetch; now only payments for sessions in the visible range | [CODE] |
| P2-1 Push end to end | **Done 2026-12-15.** VAPID keys come from env or are saved once to `DATA_DIR/vapid.json`; public-key, subscribe (upsert), unsubscribe and test routes; dead subscriptions removed; SW `push` and `notificationclick` handlers (`admin/public/push-sw.js`); Settings → "Appointment notifications", with iOS Add to Home Screen guidance | test (routes); **not yet tested on a real iPhone** |
| P2-2 Morning summary | Done (counts and times, no names) | [CODE] |
| P2-3 Offline read-only snapshot | **Done 2026-12-15.** Workbox `NetworkFirst` cache of admin GET data and `/auth/me` (14 days, receipts excluded); offline banner; cache cleared on sign-out | [CODE] built `sw.js` checked; **not yet tested on a device** |
| P2-4 Series rolling materialisation | **Done 2026-12-15.** `series.service.ts`, nightly at 02:00 Addis. Never recreates cancelled dates; clashes are skipped and counted | test |
| P2-5 60/90, guardian, consent | Server side done. **Late-booking notice and area-only address not built** (`DECISIONS.md` D4, D5) | [CODE] |
| P2-6 Confirmation and reschedule emails with `.ics` | **Done 2026-12-15.** Sent on auto confirm, admin confirm, re-verify, patient-portal booking, and verified-client reschedule. The signed `/api/ics/:id` route is not built (the confirmation page builds the `.ics` in the browser) | test (`.ics` content) |
| P2-7 Screenshot retention | **Done 2026-12-15.** Setting `receiptRetentionDays` (90); nightly; keeps pending-review receipts and payment rows | test |
| P2-8 Money by Addis date | **Re-checked 2026-12-16.** Addis day/month boundaries were correct, but the Ethiopian toggle only reformatted dates and the "30-day" chart showed all days. Added monthly totals in both calendars (`src/utils/calendarMonth.ts`), current Ethiopian-month total, a real 30-day window, Addis-time dates in the log, and a CSV export that no longer breaks on `#` or commas | test (`calendarMonth.test.ts`); [RUN] screenshots |
| P2-9 Calendar `firstDay: 1` | Done | [CODE] |
| P2-10 `DECISIONS.md` | **Done 2026-12-15** | — |

---

## 0. Executive summary

The app has a lot of working UI and a reasonable core design: Fastify, SQLite, a slot engine, a payment verifier wrapper, and an admin PWA with a FullCalendar calendar. **It is not safe to use with real clients in its current state.** If the `main` branch is deployed (`.github/workflows/deploy.yml` deploys every push to `main` to cPanel), the live system is exposed right now.

The six problems that matter most, all reproduced at runtime:

| # | Problem | Impact |
|---|---|---|
| 1 | **The admin API has no authentication.** Every `/api/admin/*` route answers anyone. The admin SPA has no login screen. `/auth/login` sets a cookie that nothing ever checks. | Anyone can read every client's name, phone, email, password hash and reset token. They can change settings (payment account numbers, verifier key), confirm payments, cancel sessions and delete clients. **[RUN]** |
| 2 | **Payment bypass:** any reference starting with `TEST` or `MOCK` is auto-verified as 300 ETB, in production too. | Free confirmed bookings for anyone. **[RUN]** |
| 3 | **Forgeable Google login:** if Google's tokeninfo check fails, the server decodes an *unsigned* JWT and trusts it. It also auto-links accounts by email. | Account takeover of any approved patient by email address. **[RUN]** |
| 4 | **Arbitrary file upload served from the site's own origin:** `/api/admin/upload-file` (unauthenticated) and the public booking screenshot both accept attacker-chosen extensions such as `.html`. The files are served from `/uploads/`. | Stored XSS and phishing pages on the practice's domain. **[RUN]** for admin upload; **[CODE]** for public booking. |
| 5 | **The server does not validate bookings against working hours, holidays, blocks, the horizon or past times.** It only checks overlap. | A booking at 03:00 on a Sunday, or 5 days in the past, is accepted and confirmed. **[RUN]** |
| 6 | **Payment checks the spec requires are missing:** no receiver-account check, no receipt-date check, and the replay check can be bypassed by changing the provider string's letter case. | Any old receipt, including a transfer to someone else, can confirm a booking. The same receipt can be used twice. **[RUN]** for the replay case. |

Beyond security, three of the owner's stated core needs are **not met**:

- **Offline:** the admin PWA caches only the app shell. No data is stored on the device, so offline every screen loads but shows nothing. This is "partially cached", not offline-capable.
- **Reminders:** push notifications cannot work end to end. Nothing in the admin app subscribes to push, the service worker has no `push` handler, and the VAPID keys are regenerated on every restart unless set in the environment. The **Today** screen's reminder prompts *do* work when online.
- **Recurring sessions** are created once, for 30 days ahead, and then silently stop.

The test suite passes: 8 files, 28 tests, run against an isolated DB. None of the tests cover any of the issues above. **`npm test` as configured deletes all sessions and clients from `data/data.db`** (see §11).

---

## 1. Architecture map

```
public-app/ (React 19 + Vite SPA, PWA)        admin/ (React 19 + Vite SPA, PWA, served at /adminme/)
  LandingPage, CalendarTimelinePicker,           TodayPage, CalendarPage (FullCalendar), IntakePage,
  BookingPaymentForm, BookingConfirmation,       ClientsPage, ContentPage (CMS), MoneyPage, SettingsPage,
  ClientPortal (/m/:token), PatientAuthPage,     PaymentReviewModal
  PatientDashboard
        │  fetch /api/public/*, /api/m/*, /api/patient/*          │ fetch /api/admin/*  (no auth)
        ▼                                                         ▼
src/app.ts (Fastify 5) ── routes/public.ts ── services/hold.service.ts ─┐
                       ── routes/patient.ts ─ services/slot.service.ts ─┤
                       ── routes/admin.ts ─── services/verifier.service.ts ── external verifier (HTTP, x-api-key)
                       ── routes/auth.ts      services/settings.service.ts (single JSON row)
                       ── /uploads static     services/email.service.ts (nodemailer)
                       ── SPA static + fallback services/notification.service.ts (web-push)
src/cron.ts (node-cron, every minute, in-process)
src/db/index.ts ── better-sqlite3 (WAL) at $DATA_DIR/data.db; schema created by hand-written SQL on boot
```

**Stack as built:** Node 22, TypeScript 7, Fastify 5, zod 4, Drizzle ORM 0.45 on better-sqlite3, argon2, node-cron, nodemailer, web-push. The admin uses FullCalendar 6 and vite-plugin-pwa. Tests use Vitest 5.

**Not in the spec, but present:** patient accounts with password and Google login, an approval workflow and a patient dashboard (requested in `booking.md`); a blog/materials/workshops CMS (`posts`, `materials` tables, `ContentPage.tsx`); a verifier-settings UI.

**In the spec, but absent:** an admin auth guard, admin forgot/reset, rate limits, Turnstile, helmet/CSP, origin checks, audit logging, the `payment_accounts` table (accounts live in the settings JSON instead), unapplied payments, client export, `/api/ics`, backups, screenshot retention, `DECISIONS.md`, and any use of the notes-encryption key.

**Interactions:** a public booking creates a client (or matches one by phone) and a session in one transaction (`createHold`). It then calls the verifier outside any transaction, inserts a payment and updates the session status. The admin reads and writes sessions directly with no rule checks. Verified clients (`booking_token`) and approved patients reschedule through `/api/m/:token`. Cron expires `held` sessions and sends the 4-hour push.

---

## 2. Product requirements discovery

| Question | Answer from the code | Evidence |
|---|---|---|
| Who uses it? | One admin (the practitioner), guest clients, "verified" clients with a token link, and approved patient accounts | `routes/admin.ts`, `public.ts`, `patient.ts` |
| Only the psychologist? | No. Clients use the public app; patient accounts exist | `patient.ts` |
| Can clients book themselves? | Yes. Guests book by paying. Approved patients book **instantly, confirmed, with no payment** | `public.ts:81`, `patient.ts:521` |
| Can the psychologist create appointments manually? | Yes (`/sessions/self-book`, `/sessions`, `/series`) | `admin.ts:170,239,1241` |
| In-person or online? | In person only (consent text, location) | `settings.service.ts` |
| Different service types? | No | |
| Configurable durations? | The `durationsOffered` setting exists, but public booking always uses the first entry, and the UI hardcodes 60 | `public.ts:156`, `BookingPaymentForm.tsx:201` |
| Payment before confirmation? | Guests: yes. Approved patients: no. Admin bookings: no (fee waived) | |
| Advance payment? | Payment is part of the booking request itself; there is no separate hold-then-pay step | `public.ts:81` |
| Clients reschedule? | Verified/approved clients only, via token, more than 7 days ahead, within 4 weeks | `public.ts:627` |
| Clients cancel? | Only if `allowClientCancellation` (default false) | `public.ts:741` |
| Recurring appointments? | Yes, but materialised once for 30 days | `admin.ts:1241` |
| Multiple providers? | No | |
| One device or many? | Server-authoritative; any number of browsers; no device sync | |

**Spec conflict that needs an owner decision:** `CLAUDE.md` §7b says verified clients "cannot book extra sessions". `booking.md` (the owner's later notes) asks for patient logins that can book additional sessions. The implementation goes further than either: **approving a patient also sets `is_verified = true`** (`admin.ts:483`), and approved patients' bookings are `confirmed` with `fee_waived = true` (`patient.ts:562-571`). In effect, approval means unlimited free bookings. Neither document states that.

### Requirements matrix

| Area | Requirement (source) | Status |
|---|---|---|
| Auth | Admin login + 30-day sessions + forgot/reset (§10) | **Broken**: login sets a cookie nobody checks; forgot/reset are `TODO` stubs (`auth.ts:57-65`) |
| Slots | Working hours, holidays, blocks, buffer, notice, horizon (§7) | **Partial**: correct in the slot *list*, not enforced on hold, admin move, or series |
| Holds | Race-safe single-transaction hold (§7.4) | **Partial**: the overlap check is in a sync transaction (safe in one process); no rule validation; no hold-then-pay flow |
| Durations | 60/90 with scaled fee (§6) | **Missing** on the public side (always the first duration) |
| Intake | Guardian name, consent and non-refundable checkboxes (§7.3) | **Missing**: no fields; `consent_*` columns never written |
| Late-booking notice (§7) | | **Missing** |
| Verification | Replay, receiver, date, sum, overpay, expired-hold → unapplied (§8) | **Partial**: sum yes; replay weak; receiver/date/overpay/unapplied missing |
| Manual confirm | Admin confirm with screenshot (§8) | **Implemented** (review modal); unauthenticated |
| Confirmation | Page + `.ics` + email (§7.8) | **Partial**: page and client-side `.ics`; no email; no `/api/ics` |
| Verified clients | Token link, reschedule rules, notify her, email client (§7b) | **Partial**: rules enforced; no notification or email; not transactional; can confirm unpaid sessions |
| Calendar | Drag/resize, buffer, rule rejection, guest preview, Ethiopian dates (§9) | **Partial**: UI done; **no rule rejection** (backend accepts anything); week starts Sunday (no `firstDay`) |
| Series | Rolling materialisation, clash flagging (§9) | **Partial**: one-shot for 30 days, no clash check |
| Clients | List, page, note, verified toggle, export, delete (§9) | **Partial**: no export; delete leaves `password_hash`/`google_id` |
| Money | Log, totals, chart, Ethiopian month toggle, CSV (§9) | **Mostly done**: daily buckets use UTC, not Addis dates |
| Reminders | 4h push, Today prompts, email/SMS, morning summary (§11) | **Partial**: Today prompts and email/SMS work; push not functional; summary is placeholder text |
| PWA | Install onboarding, offline read-only (§11, §15) | **Partial**: install prompt exists; offline read-only missing |
| Privacy | Neutral wording, no PII in logs, screenshots private (§10) | **Violated** (see §8) |
| Ops | Backups, Docker, restore doc (§3, §10) | **Missing / broken** |

---

## 3. Appointment booking system

### 3.1 Creation paths

| Path | Validates rules? | Transaction? | Notes |
|---|---|---|---|
| `POST /api/public/booking` → `createHold` (`hold.service.ts`) | **Overlap only.** No working hours, holidays, blocks, horizon, notice or past check | Overlap check + insert in one sync transaction | **[RUN]** Sunday 03:00 EAT and a date 5 days in the past were both accepted and confirmed |
| `POST /api/patient/sessions/book` | Yes, via `getAvailableSlots` | **No**: `await` between check and insert | Two concurrent requests can both pass **[INFER]**. `durationMin` is any integer |
| `POST /api/m/:token/sessions/:id/reschedule` | Yes, via `getAvailableSlots` | **No** | Sets status to `confirmed` whatever it was before (`public.ts:717`), so a `needs_review`/`awaiting_payment` session becomes confirmed |
| `POST /api/admin/sessions/self-book`, `/sessions` | **None** | No | Can double-book over anything |
| `PATCH /api/admin/sessions/:id` (drag/resize) | **None** | No | Status is a free string. The spec requires rejecting clashes, out-of-hours moves and holidays; the calendar only reverts on HTTP error, and the backend never errors |
| `POST /api/admin/series` | **None** | No | Uses the server's local `getDay()`/`getDate()` (`admin.ts:1271-1279`), so it is only correct on a server set to UTC. Generated once for 30 days |

**Fix (one change, many paths):** move the rule check into a single synchronous `assertSlotBookable(tx, start, duration, {excludeSessionId})` that runs *inside* the same `db.transaction` as the insert or update. Call it from all six paths. Admin paths may pass `override: true` explicitly, and that choice gets audited. better-sqlite3 transactions are synchronous, so this is race-safe as long as there is one process (§10, Vercel).

### 3.2 Booking flow vs spec

The spec's flow is hold → show fee and countdown → pay → submit proof. The implementation does **pay first, then a single request that holds and verifies**. Consequences:

- If the slot is taken between payment and submission, the request fails with "Slot is no longer available" and **no payment row is written**. The client has paid, and the practice has no record (`public.ts:159-169`). This breaks acceptance criterion "a paid booking is never lost".
- No countdown and no hold UI exist, so `hold_expires_at` is effectively meaningless. After the request the status is never `held`; it is `confirmed`, `awaiting_payment` or `needs_review`.
- **`awaiting_payment` and `needs_review` never expire.** Cron expires only `held` (`cron.ts:15`). A 1-birr partial payment, or any junk reference with an image attached, blocks a slot forever until the admin acts. Combined with no rate limits, this lets one person fill the calendar.

### 3.3 Lifecycle and state transitions

The statuses are defined as free text. **No state machine exists.**

- `PATCH /api/admin/sessions/:id` accepts any string as `status`.
- `POST /api/public/booking/:id/payment` (unauthenticated, sequential IDs) sets `needs_review` on **any** session, including `confirmed` and `attended`. **[RUN]** A confirmed booking was downgraded to `needs_review` with a junk reference and a fake PNG.
- `POST /api/admin/sessions/:id/attendance` with `confirmed` marks **every** payment on the session `verified` with `paid_at = now` (`admin.ts:982-987`). This turns unreviewed or bogus receipts into income.
- `POST /api/admin/payments/:id/reject` cancels the whole session even when other payments on it are valid.
- Missing states from the brief: `rescheduled` is tracked as `session_changes` rows, which is fine. `rejected` is stored as `payments.method = 'rejected'`, which overloads the method column.

**Recommendation:** add a `transition(session, to, actor)` helper with an allow-list (e.g. `held→awaiting_payment|confirmed|needs_review|expired`, `confirmed→attended|no_show|cancelled`, and so on), used by every route. Add a `payments.status` column (`pending|verified|rejected`) instead of overloading `method`.

### 3.4 Rescheduling and cancellation

- History: `session_changes` is written for admin moves, admin cancels, client reschedules and client cancels. ✓ `original_start_utc` is set. ✓ Cancellations reuse the row with `from = to`; there is no reason field.
- Cancelling frees the slot (status `cancelled` is excluded from overlap). ✓
- No notification to the admin when a client reschedules (spec: push + Today item; it shows up in `recentChanges` on Today ✓, but there is no push). No email to the client.
- Lead time is measured in exact days from *now* (`diffDays >= 7`). This is consistent between the GET and POST routes. ✓
- Refunds: none, by design (non-refundable fee). ✓

---

## 4. Offline-first functionality

**Classification: partially cached shell, online-only data.**

| Evidence | |
|---|---|
| `admin/vite.config.ts` | `generateSW` with precache and `navigateFallback` only. **No `runtimeCaching`** for `/api/*` |
| `admin/src/**` | No IndexedDB. `localStorage` holds only theme/accent. No `navigator.onLine` handling, no queue, no sync |
| `admin/dist/sw.js` | No `push` or `sync` handlers |

| Capability (offline) | Works? |
|---|---|
| View today's / upcoming appointments | ✗ (fetch fails; empty screen) |
| View client contacts / details / history | ✗ |
| Create / edit / reschedule / cancel | ✗ (and must not be auto-accepted; see below) |
| Record payment checked | ✗ |
| Calendar / search clients | ✗ (shell renders, no data) |
| Local reminders | ✗ (not possible in an iOS PWA; see §5) |

**Recommended strategy (fits the existing architecture and the owner's decision "offline read-only view", §15):**

1. **Read-only snapshot, no offline writes.** After every successful load of `/api/admin/today` and the calendar range, write a snapshot to IndexedDB: today plus the next 14 days of sessions, with only display name, phone, time, status, and fee paid yes/no. Show a "Offline – last updated 08:12" banner from the snapshot timestamp.
2. **Disable mutating actions while offline**, with a clear message. This avoids the hardest problem: an offline-created or moved appointment colliding with a public booking made online meanwhile. The server is the only place where slot truth exists.
3. If offline writes are wanted later, allow them only for **non-slot actions** (mark attended or no-show, "reminder sent"). Use an idempotency key per action and an `updated_at`/`version` precondition, and have the server reject stale writes. Slot-affecting actions should never be replayed automatically. Queue them as "pending – needs confirmation", revalidate on reconnect, and show any conflict to her.
4. **Device data security:** keep no notes offline (the spec has no clinical notes anyway). Clear the IndexedDB snapshot on logout and on a 401. Rely on the iPhone passcode and Face ID. Cap the snapshot to 14 days to limit exposure if the phone is stolen.

Dependency: needs real admin auth (P0-1) first, so the snapshot is tied to a session and can be wiped.

---

## 5. Reminders and notifications

| Feature | Status | Evidence |
|---|---|---|
| 4-hour reminder push to her | **Not functional end to end** | Cron sends (`cron.ts:29-53`), but: (a) nothing in `admin/src` calls `pushManager.subscribe` or `/api/admin/push/subscribe`; (b) the SW has no `push` handler; (c) VAPID keys are random per boot when the env is unset (`notification.service.ts:13`); (d) `toLocaleTimeString` has no `timeZone`, so the time shows in server time (UTC → 3 hours early); (e) the body contains the client's name, against the neutral-push rule and visible on the lock screen; (f) a 1-minute window with no persistence or dedupe means a restart or missed tick skips that reminder |
| Today-screen prompts | **Works** (online) | `admin.ts:849` `isReminderDue` covers the window from 1 hour after start to 4 hours before |
| Send email reminder | Works if SMTP is configured | `admin.ts:1046`. Subject is neutral ✓ |
| Send SMS (sms: link) | Implemented: `sms:+251…?&body=…` | `admin.ts:1078`. The format generally works on iOS, but **not verified on a device**; the spec asks for it to be documented |
| Morning summary | **Placeholder**: static "You have appointments today." | `cron.ts:57-66`. 04:00 UTC = 07:00 EAT ✓ |
| Booking confirmation email | **Missing** | No `sendEmail` call in `public.ts` |
| Reschedule confirmation email | **Missing** | |
| Obsolete reminders on reschedule/cancel | Mostly OK by accident: cron queries live session state each minute, and cancelled sessions are excluded. `reminders` rows only record sends | |
| Delivery log | Only sends are recorded (`reminders.sent_at`); no failures, no push log | |

**Platform limits:**

- **iOS** delivers web push only to a Home-Screen-installed PWA (iOS 16.4+) after a user-initiated permission prompt. With that in place, server push arrives with the app closed and after a reboot. **The phone must be online.**
- **No PWA can schedule a local notification to fire offline on iOS.** There is no shipped trigger API, and the SW cannot run on a timer.
- If notifications are denied, only the Today screen remains.
- Guaranteed offline reminders need a native app, or a fallback channel such as an SMS gateway or email to her. Don't promise more than "push when online, plus the Today list".

---

## 6. Payment submission and verification

**Methods:** bank transfer or mobile money via an external verifier (telebirr, cbe, cbebirr, dashen, abyssinia; the code also maps awash and mpesa). Manual admin confirmation is supported. No cash entry, gateway, deposits or refunds. Money is stored as integer santim ✓, but parsed with floats from the verifier (`Math.round(x*100)`), which is acceptable.

**Trace:** the client pays in their bank app, then submits `/api/public/booking` (name, phone, slot, provider, reference, optional base64 screenshot). In that one request: hold → `verifyReceipt` → insert payment → set status. If unverified and a screenshot is present, the session goes to `needs_review` and the admin reviews it in `PaymentReviewModal` (confirm, reject, or re-verify).

### Spec §8 checklist

| Step | Status |
|---|---|
| 1. Reject existing `(provider, reference)` | **Weak.** The duplicate check filters `WHERE provider = <user string>` (`public.ts:118-122`). `provider` is free text and not lowercased, so **`telebirr` vs `TELEBIRR` bypasses it** **[RUN]**. The DB `UNIQUE(provider, reference)` has the same hole. The near-duplicate Levenshtein check is O(n) over all payments per request and only works within the same provider string |
| 2. Call the verifier with a 10 s timeout | ✓ (`AbortSignal.timeout(10000)`). But **`TEST*`/`MOCK*` references short-circuit to verified 300 ETB in every environment** (`verifier.service.ts:195`) **[RUN]** |
| 3. Receiver must match an active account | **Missing.** `receiverAccount` from the verifier is stored, never compared |
| 4. Receipt date ≥ hold creation | **Missing.** And when the verifier returns no date, `parseVerifierResponse` substitutes *now* (`verifier.service.ts:430`), so a date check would pass anyway |
| 5–6. Sum verified payments, short/confirmed | ✓ Implemented. The short message gives the exact remainder ✓ |
| Overpayment flagged | **Missing** (no flag or column) |
| 7. Expired hold → unapplied payment | **Missing.** Nothing ever inserts `session_id = NULL`. `/booking/:id/payment` does not check `hold_expires_at` at all, so it will confirm after expiry |
| Verifier down → `needs_review` + screenshot | ✓ when a screenshot is present. Without one, the session is deleted and the client is told to upload one |
| Thin `verifyReceipt` interface | ✓ |

**Other payment issues**

- `/api/public/booking/:id/payment` has no authentication or ownership token, so anyone can attach payments to any session by its integer ID (see §3.3).
- An unverified payment is stored with `amount_cents = fee due` (`public.ts:255`). Manual confirm then counts the *expected* amount, not the paid amount, as income.
- `verifyReceipt` is called outside the transaction, and the payment insert is not wrapped together with the status update. A crash between them leaves inconsistent rows.
- The fee is computed three different ways: the public config rounds to birr for 60 minutes only; `createHold` rounds to santim; patient booking rounds to birr. The spec says round to the nearest birr.
- Two concurrent submissions of the same reference both pass the pre-check. The second fails on the UNIQUE index with an unhandled 500, *after* its session was created, leaving an orphan session that blocks the slot until it expires.

---

## 7. Authentication and authorization

| Item | Finding |
|---|---|
| Admin API guard | **None.** **[RUN]** `GET /api/admin/clients`, `/settings`, `/today`, `/money/dashboard` and `PATCH /api/admin/settings` all return 200 with no cookie |
| Admin data exposure | `GET /api/admin/clients` returns full rows, including `password_hash`, `reset_token`, `google_id` and `booking_token` (`admin.ts:364`). `GET /api/admin/settings` returns `verifierApiKey` |
| Admin login | Cookie `admin_session` is signed with `SESSION_SECRET`; nothing verifies it. It is stateless, so logout cannot revoke it |
| Default credentials | Seeds `admin@example.com` / `admin123` when the env vars are unset (`seed.ts:9-10`) |
| `SESSION_SECRET` | Has a hard-coded default (`env.ts:33`), so production can boot with a public secret |
| Admin forgot/reset | Stubs returning success (`auth.ts:57-65`) |
| Patient Google login | Falls back to decoding an **unsigned** JWT (`patient.ts:51-64`); does not check `aud` or `email_verified`; auto-links by email. **[RUN]** A forged token created an account and, after approval, received a session cookie |
| Patient signup | Signing up with an existing guest client's phone **overwrites that client's name and email** before any approval (`patient.ts:112-119`) |
| Rate limiting | None, anywhere (login, signup, reset, booking, slots) |
| CSRF / Origin | No origin checks. Mitigated somewhat by `SameSite=Lax`, but JSON POSTs from other origins with `text/plain` are not blocked by Fastify's default parser **[INFER]** |
| Admin path | "Security by obscurity" (`/adminme/`) is not access control |

---

## 8. Privacy, security and compliance

- **Uploads:** everything is written to `$DATA_DIR/uploads` and served publicly at `/uploads/*` with no auth (`app.ts:51-56`). Receipt screenshots are not private, contrary to spec §10. File type is not validated:
  - the public booking accepts `data:image/<anything>` and uses `<anything>` as the extension (`public.ts:140-142`), so `data:image/html;base64,…` writes an `.html` file **[CODE]**;
  - `upload-file` takes its extension from the filename **[RUN: `.html` served as `text/html`]**.
- **No security headers:** no CSP, X-Frame-Options or nosniff **[RUN]**, and no helmet.
- **Body limit:** 15 MB on every route, including public ones, so large base64 bodies are accepted by unauthenticated endpoints. Screenshot size and type are not checked against the spec's 5 MB jpeg/png.
- **Logging rule violated:**
  - `email.service.ts:38-39` logs the recipient address and the **full email body**, including password-reset links (live tokens) and approval emails;
  - the Fastify request logger logs URLs, including `/api/m/<booking_token>`;
  - `console.error('Error sending push:', err)` may include endpoint URLs.
- **Neutral wording violated:** email subjects like "Your Patient Portal Access has been Approved"; email text "Psychology Practice", "clinical approval by Dr. Hana"; manifest "Clinical CMS"; seeded settings "Licensed Clinical Psychologist", "Therapy & Insights".
- **Client delete:** anonymises name, phone, email, note, guardian and token, but **keeps `password_hash`, `google_id` and `reset_token`** (`admin.ts:1139-1150`).
- **Client export:** not implemented. There is no `/clients/:id/export` route, and the client page only imports the Download icon.
- **No health data collected:** ✓ No reason-for-visit field. The CMS seeds "Clinical Worksheet" materials, which is content, not client data.
- **Audit log:** the table exists, but **nothing writes to it**.
- **Backups:** none. There is no `.backup` job, no encryption, no restore doc.
- **Deploy secrets:** the FTP deploy defaults to plain `ftp` (`deploy.yml`, `protocol: … || 'ftp'`), which sends credentials and the app in clear text unless the secret overrides it.

---

## 9. Data model and persistence

- **Three schema sources of truth:**
  - `src/db/schema.ts` (Drizzle);
  - `src/db/index.ts` (hand-written `CREATE TABLE IF NOT EXISTS` + `ALTER … try/catch` on boot);
  - `schema.sql`.

  `drizzle/0000_*.sql` is a stale snapshot. Defaults differ: `schema.ts` uses `CURRENT_TIMESTAMP` (a text value) for integer-timestamp columns, while `index.ts` uses `strftime('%s')`. A DB created through `drizzle-kit push` would hold text in `created_at`, which Drizzle would read as an invalid date **[INFER]**. **Pick one:** Drizzle migrations, run on boot.
- `PRAGMA foreign_keys` is never turned on, so the declared `ON DELETE` behaviour is not enforced by SQLite **[CODE]**.
- `payment_accounts` table unused (accounts are in the settings JSON). `audit_log` unused. `admin.notes_key_*` unused.
- `public_id` generation is inconsistent: `count + 1` in `hold.service.ts` and `admin.ts`, `max + 1` in `patient.ts`. Any hard delete (the tests do this) causes UNIQUE collisions that surface as 500s.
- `GET /api/admin/sessions` left-joins payments, so a session with two payments (the partial-payment flow) appears **twice** on the calendar.
- Google-created clients get a fake phone `+251900xxxxxx` from `Date.now()`, which can collide and occupies the real-number namespace.
- Settings are one JSON blob, read on every request with no cache. That's fine at this scale.

---

## 10. Deployment, configuration, operations

- **Docker build is broken:** `Dockerfile` has `COPY verifier-api/ ./verifier-api/`, but the directory was removed (commit `cfb8c24`). `npm run dev` also starts `verifier-api/src/standalone.ts`.
- **Four deployment targets:** Docker/Railway, Vercel, cPanel (the active CI path), and docker-compose.
  - **Vercel is unsafe** for this app: SQLite in `/tmp` is ephemeral and per-instance. Data is lost and the single-process race safety assumption breaks.
  - The cron never runs on Vercel.
  - Recommend keeping **one** target (the spec says a single Docker container with a volume) and deleting the others.
- `npm start` runs TypeScript through `tsx` at runtime. That works but is slower to boot; `build:server` (`tsc`) exists but is unused.
- Committed artefacts that should be ignored: `admin/dev-dist/`, `public-app/dev-dist/`, `logs/*.json`.
- The env defaults point to third-party hosts (`mail.senaycreatives.com`, `verifier.senaycreatives.com`), so a misconfigured deploy silently talks to them.
- No health check of the DB or verifier beyond `/health` returning `ok`.
- `DECISIONS.md` is required by `CLAUDE.md` §0.3 and does not exist.

---

## 11. Tests

- 8 files, 28 tests. **All pass** when run with `DATA_DIR` pointed at a temp folder.
- **Danger:** the tests import the real `src/db`, which opens `$DATA_DIR/data.db`, defaulting to `./data/data.db`. `tests/hold.test.ts` and `tests/slot.test.ts` run `db.delete(sessionsTable)`, `db.delete(clientsTable)` and `db.delete(settingsTable)`. **Running `npm test` locally wipes the dev database.** Fix: have `vitest.config.ts` set `DATA_DIR` to a temp dir, or use `:memory:`.
- No tests cover: admin authorization, rule enforcement in `createHold`, receiver/date checks, replay across provider case, the TEST bypass, the state machine, Google token verification, uploads, cron reminders, or series materialisation. Acceptance criteria in `CLAUDE.md` §16 are mostly untested.

---

## 12. Code quality and technical debt

- `routes/admin.ts` is 1,658 lines and mixes CMS, payments, sessions and clients. Payment logic is copy-pasted between `public.ts:81-286` and `public.ts:289-455`. Extract a `paymentService.applyReceipt(sessionId, receipt)` used by both routes and by admin re-verify.
- Business rules live in route handlers. They should move to services: slot validation, state transitions and fee calculation.
- The verifier client contains provider-inference heuristics (`inferProviderFromReference`) and a server-side "telebirr bounce". Per `CLAUDE.md` §0.2, these must be checked against the verifier's actual README; I did not fetch external docs in this audit.
- Several large frontend files (`CalendarPage.tsx` 2,031 lines, `SettingsPage.tsx` 1,792, `ContentPage.tsx` 1,524).
- `any` is used widely on request bodies (`req.body as any` in settings update): `updateSettings` accepts arbitrary keys, validated only by `SettingsSchema.parse`.

---

## 13. Prioritised remaining work

Priority reflects operational impact. "Depends on" lists hard prerequisites.

### P0: before any real client uses it (or immediately, if it is live)

| ID | Task | Depends on |
|---|---|---|
| P0-0 | **If deployed:** take `/api/admin/*` offline or put basic auth in front at the web server *today*. Rotate `SESSION_SECRET`, the verifier API key and SMTP password. Check the uploads folder for non-image files. Check sessions for `TEST*`/`MOCK*` references and out-of-hours bookings | — |
| P0-1 | Admin auth: `preHandler` on `/api/admin/*` that verifies the signed cookie against a server-side session table (revocable); admin login screen; real forgot/reset (single use, 30 min); refuse to boot in production with the default `SESSION_SECRET` or seeded password; stop returning `password_hash`/`reset_token`/`google_id`/`verifierApiKey` | — |
| P0-2 | Remove the `TEST`/`MOCK` short-circuit (or allow it only when `NODE_ENV === 'test'`) | — |
| P0-3 | Google login: verify the signature against Google JWKS, check `aud` = your client ID, `iss`, `exp`, and `email_verified`; remove the unsigned fallback; don't auto-link by email without verification | — |
| P0-4 | Uploads: allow only jpeg/png (check magic bytes); 5 MB limit; store receipts outside the static root; serve them only through an authenticated admin route; `X-Content-Type-Options: nosniff`; restrict CMS uploads to an allow-list | P0-1 |
| P0-5 | Slot rules enforced server-side in a single shared sync check inside the write transaction, for all six write paths (§3.1) | — |
| P0-6 | Payment rules: provider as a `z.enum`, lowercased; duplicate check on the normalised reference across all providers plus a unique index on it; receiver-account match; receipt date ≥ hold `created_at` (and treat a missing date as unverified); never let a junk proof downgrade a confirmed session | — |
| P0-7 | `/booking/:id/payment`: require a per-hold secret returned at booking, and allow it only in `held`/`awaiting_payment` before expiry | P0-6 |

### P1: needed for reliable day-to-day use

| ID | Task | Depends on |
|---|---|---|
| P1-1 | Session state machine helper; payment `status` column; fix the attendance→verified side effect and reject→cancel-session logic | P0-6 |
| P1-2 | Booking flow: hold first (fee, account, countdown), then submit proof; expire `awaiting_payment` and `needs_review` holds too, or give them their own timeout; record the receipt as **unapplied** if the hold expired or the slot was lost; overpayment flag; show both in needs-attention | P0-5, P0-6, P1-1 |
| P1-3 | Wrap patient booking and token reschedule in transactions (with the P0-5 check); stop reschedule forcing `confirmed` | P0-5 |
| P1-4 | **Owner decision:** do approved patients pay? Separate "approved portal account" from "verified (fee-waived) client" | — |
| P1-5 | Rate limits (`@fastify/rate-limit`) on login, signup, reset, booking, slots and payment; per-phone/IP active-hold cap; optional Turnstile; `@fastify/helmet` with strict CSP; Origin check on state-changing requests; lower body limit on public routes | — |
| P1-6 | Logging scrub: no recipients, bodies or tokens in logs; redact `/api/m/:token` in the request logger | — |
| P1-7 | Neutral wording in all emails, push text, manifest and seeded defaults | — |
| P1-8 | Client export (JSON/CSV); delete also clears auth fields and reset tokens | P0-1 |
| P1-9 | Nightly encrypted `.backup` copied off the server, plus a written restore procedure and a tested restore | — |
| P1-10 | One schema/migration path; enable `PRAGMA foreign_keys = ON` | — |
| P1-11 | Test isolation (temp `DATA_DIR`); tests for every P0 item and the `CLAUDE.md` §16 acceptance criteria | — |
| P1-12 | Fix the Dockerfile; choose one deploy target; FTPS/SFTP only, if cPanel stays | — |
| P1-13 | Fix the duplicate calendar events from the payments join | — |

### P2: completes the owner's core needs

| ID | Task | Depends on |
|---|---|---|
| P2-1 | Push end to end: fixed VAPID keys required in env; a subscribe flow in the admin onboarding; `injectManifest` SW with `push` and `notificationclick` handlers; neutral push text; Addis-time formatting; dedupe and catch-up through the `reminders` table (mark `notified_at`; send any confirmed session that entered the 4h window and isn't notified yet) | P0-1 |
| P2-2 | Morning summary with real content (count and times, no names) | P2-1 |
| P2-3 | Offline read-only snapshot (§4) | P0-1 |
| P2-4 | Series: rolling materialisation in cron up to the horizon; clash and holiday flags instead of silent inserts; Addis-based date math | P0-5 |
| P2-5 | 60/90-minute choice in public booking; guardian field; consent and non-refundable checkboxes stored as `consent_accepted_at`/`version`; late-booking notice; area-only address before payment | P1-2 |
| P2-6 | Confirmation email with `.ics`; reschedule confirmation email; push to her on client reschedule; signed `/api/ics/:id` | — |
| P2-7 | Screenshot retention job (90 days after confirmation) | P0-4 |
| P2-8 | Money: bucket by Addis date; Ethiopian month grouping server-side | — |
| P2-9 | Calendar `firstDay: 1` (Monday); show backend rule errors in plain language | P0-5 |
| P2-10 | Write `DECISIONS.md` (the open items in §15 of the spec, plus P1-4) | — |

### P3: optional

Split `admin.ts` into modules; extract `paymentService`; server-compile instead of `tsx`; device-test and document the `sms:` URL; check the verifier client against the upstream README; remove committed `dev-dist/` and `logs/`; review the holiday list with the owner each year.

---

## 14. Assumptions and limits of this audit

- I did not run either frontend in a browser, did not test on an iPhone, and did not measure page weight or 3G load time. No performance figures are claimed.
- I did not contact the external verifier. All probe traffic was pointed at a dead local port.
- I did not inspect the production server or the local `.env`. Whether `main` is currently live, and whether a real admin password and `SESSION_SECRET` are set there, is unknown.
- The audit brief I was given was cut off partway through its payment-verification section. Any later sections or required deliverable names were not visible, so this report covers the visible parts plus security, data, operations and tests.
