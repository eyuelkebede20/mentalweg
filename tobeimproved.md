# To be improved

Not bugs. Changes that would make the app simpler, safer to maintain or nicer to use. Defects are in `issues.md`.

## Simplify the product

The spec asks for one practitioner and a light app (§0, §1). The repo has grown a patient portal, Google sign-in, a blog, a materials library, workshop posters and a large landing page. Each adds attack surface (both critical account bugs are in the portal) and weight.

- Decide whether the portal is still wanted. The private `/m/:token` link already covers the spec's verified-client rescheduling. Removing the portal removes passwords, resets, OAuth and approvals.
- Consider hiding blog and materials until she has content for them.
- Replace seeded sample articles, posters, names and stock photos with obvious placeholders, so invented clinical content can never appear under her name.

## Code structure

- Split `routes/admin.ts` (~1,970 lines) by resource: sessions, clients, payments, series, content, settings.
- Split the large pages: `CalendarPage.tsx` (~2,000), `SettingsPage.tsx` (~1,800), `LandingPage.tsx` (~1,600), `LandingPage.css` (~6,200).
- One payment service for submit, reverify and confirm. The sum-and-confirm logic is written three times.
- One place for Addis time. `+3 * 60 * 60 * 1000` is repeated across routes and services.
- One client-facing eligibility function, shared by `/api/m/:token` and `/api/patient/dashboard`.
- Use one shared API types file for server and both apps in place of `any`.
- Replace the `try { ALTER TABLE } catch {}` block with numbered migrations tracked by `PRAGMA user_version`.
- Drop unused schema: `payment_accounts` table (accounts live in settings), `notes_key_salt`, `notes_key_check`.

## Performance

- Filter in SQL, not in memory: reference duplicate check, client session counts, reminders, session changes, money totals.
- Add indexes on `sessions(start_utc)`, `sessions(client_id)`, `payments(session_id)`.
- Subset icons and lazy-load landing sections.

## User experience

- Replace `alert()` and `confirm()` with in-app dialogs.
- Money: daily and weekly toggles to match §9.
- Today: tap a push notification to open that session with the Email and SMS buttons.
- Remove technical wording from client screens ("Verifier microservice", "inputs are sanitized, encrypted"). The "encrypted" claim is not true of the database.
- Use the practitioner's configured name everywhere; "Dr. Hana" is hard-coded in messages.
- Amharic is out of scope (§2: English only), but the Ethiopian-clock toggle shows Amharic text. Confirm that is wanted.

## Testing

- Add end-to-end tests for the booking flow (Playwright) once it is hold-first.
- Test concurrent hold and payment submissions.
- Test on her iPhone: Add to Home Screen, push, `sms:` link, offline view.
- Run lint and tests for all three apps in CI.

## Operations

- Copy backups off the server automatically and rehearse a restore.
- Add an uptime check on `/health`.
- Alert her when SMTP or the verifier keeps failing; today it only logs.
