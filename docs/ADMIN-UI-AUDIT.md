# Admin PWA: UI audit and fixes

- **Date:** 2026-12-16
- **Scope:** `admin/src` (Today, Calendar, Clients, Money, Settings, Resources, login, shell)
- **Method:** code review of tokens, components and pages; impeccable detector (regex pass, no findings); one batched visual round on a throwaway database (desktop 1366×860 light, phone 390×844 dark), then one confirmation round.

## Scores

| # | Dimension | Before | After | Notes |
|---|---|---|---|---|
| 1 | Accessibility | 1 | 3 | Labels linked, dialogs announced, keyboard reachable, reduced motion |
| 2 | Performance | 3 | 3 | Calendar no longer loads every payment ever recorded |
| 3 | Theming | 2 | 3 | Text on accent and status colours follow the theme; some decorative hex remains |
| 4 | Responsive | 1 | 3 | All five screens reachable on the phone; no iOS input zoom; 44px targets on touch |
| 5 | Implementation integrity | 2 | 3 | Tokens used instead of one-off colours; missing utility classes added |
| | **Total** | **9/20** | **15/20** | |

## Fixed

**P0**
- On a phone, **Calendar and Money could not be reached**: the bottom bar had Schedule, Patients, Resources and Practice, and nothing linked to either page. The bar now follows the spec order: Today, Calendar, Clients, Money, Settings. Resources moved to an icon in the top bar.
- **The admin build failed** (`tsc -b`: `self` is unknown in `vite.config.ts`). Fixed with `globalThis`, which is `self` inside the service worker.

**P1**
- **Dark mode contrast:** white text sat on the light-mint dark-mode accent (about 2:1) across the nav, primary buttons, tabs and badges, and white text sat on `var(--ink)` (invisible in dark mode, e.g. Money's Export button). New `--on-acc` token, computed at runtime from her chosen accent so it stays readable for any colour.
- **iPhone zoom:** form fields used 13.5px text, which makes iOS Safari zoom the page on every tap. Fields are 16px on phones.
- **Unlabelled fields:** about 60 inputs had a visible label that was not linked to them (screen readers read the placeholder, and tapping the label did nothing). Labels now use `htmlFor`/`id`, including the sign-in form.
- **Modals:** none could be closed with Escape and none were announced as dialogs. Escape now closes the topmost modal; every modal card has `role="dialog" aria-modal="true"`. The client search list keeps its own Escape.
- **Keyboard:** clickable `div`s (Clients summary cards, Calendar slot choices, Money channel filters, receipt zoom) are now buttons. Client table rows open with Enter or Space.
- **Reduced motion:** nothing respected it. Lifts and presses are now off under `prefers-reduced-motion`, while colour and state changes stay.
- **Tailwind classes without Tailwind:** markup used `w-4 h-4 mr-2.5` and similar, but the admin app does not ship Tailwind, so icons rendered at 24px and touched their labels. The used utilities are now defined in `index.css`.

**P2**
- Hard-coded light-mode status colours (amber, green, red, blue; 160+ uses) replaced with the semantic tokens, so pending, confirmed and error states read correctly in dark mode. Amber badges behind white text darkened to pass contrast.
- Theme switch overflowed the phone header and the sidebar; it is now a compact icon switch with labels for screen readers.
- Ethiopian dates showed an ICU era marker ("Tahsas 7, 2019 ERA1") on Today, Money and the calendar slot label.
- Placeholder text contrast raised; the smallest text (9–10.5px) raised to 11px outside the calendar grid; nav `aria-current` and labelled navigation landmarks.
- Offline banner uses the warning tokens.
- Money page: see `docs/AUDIT.md` P2-8.

## Still open

- Many inline styles remain; the token system is now used consistently for colour, but spacing and type sizes are still set per element. A later pass could move repeated patterns (cards, pills, tabs) into classes.
- The calendar grid keeps 10px meta text for density.
- Not tested on a physical iPhone: input zoom, the 44px touch targets and the safe-area insets should be checked on her phone before go-live.
