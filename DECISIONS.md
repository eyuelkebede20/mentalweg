# Decisions and open items

Defaults the app uses today, and the questions only the owner can answer.
Each default is a setting or constant, so it can be changed without rewriting the app.
Spec references are to `CLAUDE.md`.

## Needs an owner decision

| # | Question | What the app does now | Where to change it |
|---|----------|-----------------------|--------------------|
| D1 | **Do approved patient-portal accounts pay the scheduling fee?** The spec says verified (weekly) clients never book extra sessions; `booking.md` asks for patient logins that can book. | Approving a portal account also marks the client as *verified*, which waives the fee. Every booking they make from the portal is confirmed at once, with no payment. | `POST /api/admin/patients/:id/approve` (`src/routes/admin.ts`) sets `isVerified: true`; `POST /api/patient/book` (`src/routes/patient.ts`) confirms directly. To charge them, keep `isVerified` separate from portal approval and send portal bookings through the hold → pay flow. |
| D2 | Money paid after a hold expired (§15 #1) | Recorded as an unapplied payment, shown in her needs-attention list. Never confirms a booking. | `src/routes/public.ts` payment routes |
| D3 | Verified-client reschedule: apply at once or wait for her approval? (§15 #2) | Applies at once if the slot is valid. She gets a push, the client gets an email, and the change is logged in `session_changes`. | `POST /api/m/:token/sessions/:id/reschedule` |
| D4 | Late-booking notice wording and threshold (§15 #3; her wording was cut off) | **Not built yet.** The spec default is a prominent notice within 3 hours of the start: "Only book if you can arrive on time. The fee is non-refundable." | Public booking page (`public-app`) |
| D5 | Full address before payment, or only after confirmation? (§15 #4) | There is one location text (`locationText`). It appears on the landing page, the confirmation page, the confirmation email and the calendar file. A separate "area only" text before payment is not built. | Settings → location |
| D6 | Client email verification (§15 #5) | None. | — |
| D7 | Morning summary time (§15 #6) | 07:00 Addis time, push only. | `src/cron.ts` |
| D8 | Anti-abuse on holds (§15 #7) | Per-IP rate limits on slots, holds and booking; at most 2 unpaid holds per phone number at once. Turnstile is **not built** (`TURNSTILE_SECRET` is read but unused). | `src/utils/rateLimit.ts`, `MAX_ACTIVE_HOLDS_PER_PHONE` in `src/services/hold.service.ts` |
| D9 | Receipt screenshot retention (§15 #8) | 90 days after the payment is recorded, verified payments only. Screenshots still awaiting review are kept. The payment row is never deleted. | Setting `receiptRetentionDays`; job in `src/services/retention.service.ts` |

## Platform limits (iPhone Safari)

- **Web push on iOS** works only after the admin app is added to the Home Screen and opened from there, and only after she taps "Turn on notifications" (Settings screen). Safari in a normal tab cannot receive push. The Settings screen detects this and shows the Add to Home Screen steps. The same prompts always appear on the Today screen, so reminders never depend on push alone.
- **Push keys:** if `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` are not set, the server generates them once and saves them in `DATA_DIR/vapid.json`. If that file or the env keys change, she must turn notifications on again.
- **SMS reminder link:** the server builds `sms:+2519XXXXXXXX?&body=<url-encoded text>` (`POST /api/admin/sessions/:id/notify`). The `?&` form is accepted by both iOS Messages and Android. She presses Send herself; the app never sends SMS. Not yet tested on her actual iPhone: do that before go-live.
- **Offline:** the admin app shows the last saved copy of its data (Today, Calendar, Clients, Money, Settings) when there is no connection, with a banner. Nothing can be changed offline, and nothing is queued. The copy is kept in the browser's cache storage for up to 14 days and is deleted when she signs out. iOS may clear it if the app is not opened for several weeks.

## Decided by the owner (from §15)

All verifier providers (telebirr, cbe, cbebirr, dashen, abyssinia); 20-minute hold; no payment accepted after a hold expires; no minimum notice; fee shown, not hourly rate; 90-minute sessions scale the fee; verified clients only reschedule; no receipts; attendance tracking on; Latin month names; week starts Monday; offline read-only view; nightly encrypted backups; editable branding; no clinical data on the server; 4-hour reminder plus morning summary.

## Technical defaults

- Backups are written only when `BACKUP_KEY` is set. Copying them off the server is a host task (see `docs/BACKUP.md`).
- Weekly series are extended every night at 02:00 up to the booking horizon. A date she cancelled is never recreated. Holiday or block clashes are counted in the log and skipped, not forced.
- Content-Security-Policy allows scripts only from the site itself and Google sign-in (`accounts.google.com/gsi`). Inline styles are allowed because the React UI uses style attributes.
