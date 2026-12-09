---
target: the front page
total_score: 20
max_score: 40
na_heuristics: 
p0_count: 2
p1_count: 3
target_identity: "file:D:\\Apps\\2019\\mentalweg\\public-app\\src\\LandingPage.tsx"
target_fingerprint: "sha256:47dc6beca9db00c365fe95d0b67d6cf0aff1c63b0c2618c5c51b6cd24b06b8fa"
target_path: "D:\\Apps\\2019\\mentalweg\\public-app\\src\\LandingPage.tsx"
timestamp: 2026-12-06T19-14-03Z
slug: public-app-src-landingpage-tsx
---
Method: dual-agent (A: 767fa31a-d98b-436b-830d-ee4b2c12f9d1 · B: 9513a160-42ab-493d-8a2a-f82ffe98402a)

## Design Critique: Mentalweg Front Page (`public-app/src/LandingPage.tsx`)

### Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 2 | Stepper displays 4 nodes (`App.tsx:395-429`) while subheaders say `Step 1/2/3 of 3`; no loading state for canvas receipt compression or `/api/public/posts` |
| 2 | Match System / Real World | 3 | Strong Ethiopian sunrise time (`ጥዋት 3:00`), Telebirr/CBE, and *Weg* framing; undermined by `.ics` jargon, `Git #...` commit tag in footer (`LandingPage.tsx:1174`), and unexplained `ETB 300 Deposit` terms in hero |
| 3 | User Control and Freedom | 2 | Modals support focus trapping & `Esc`, but Steps 1–4 share `/book` so browser Back from Step 3 jumps to `/` (`App.tsx:146`); clickable `<div role="button">` cards lack keyboard handlers |
| 4 | Consistency and Standards | 1 | `.landing-nav-bar` (`LandingPage.tsx:345`) mismatches `.landing-navbar` (`LandingPage.css:214`); `.ethos-pillars-grid` is overridden to flex (`1675`); white `.btn-banner-action` sits on a pale strip (`815`); 3 competing button families |
| 5 | Error Prevention | 2 | Ethiopian phone regex and file validation exist, but upload copy says `5MB` while check is `15MB` (`BookingPaymentForm.tsx:71,391`), empty `paymentAccounts` hides account details (`278`), and UTC `.toISOString()` shifts local date keys in UTC+3 (`CalendarTimelinePicker.tsx:112,125,163`) |
| 6 | Recognition Rather Than Recall | 2 | Dual-clock previews help, but Telebirr payment requires cross-app memory with no draft persistence, and `/client` patient portal is hidden (`App.tsx:101`) |
| 7 | Flexibility and Efficiency | 2 | Saves `time_pref` (`ethiopianTime.ts:24-45`), yet forces returning visitors back through Step 1 clock selection every time (`App.tsx:245`); no keyboard activation on card divs |
| 8 | Aesthetic and Minimalist Design | 2 | Calm palette is undermined by the unstyled 3-row header, 390px visual clipping, nested ethos cards (`2+1` stack), `icon-tile-stack` cards, and `3.8:1–3.9:1` terracotta crisis text |
| 9 | Error Recovery | 2 | Form errors preserve inputs (`BookingPaymentForm.tsx:194`) via top banner without field focus; `CalendarTimelinePicker.tsx:254` "Try Again" calls `window.location.reload()`, wiping state |
| 10 | Help and Documentation | 2 | Helpful Ethiopian clock guides and `907` crisis info, but zero first-visit FAQ, deposit refund/rescheduling policy, slip-approval SLA, or Bulgaria corridor landmark directions |
| **Total** | | **20/40** | **Acceptable (50% — borderline Poor; immediate fixes required)** |

*(Note on mode applicability: Although the landing page is a Persuade surface, it directly houses and launches a 4-step transactional booking flow with preference persistence and payment/clock help, so heuristics #7 and #10 are actively exercised and scored.)*

---

### Design Specificity Verdict

**Verdict: Thoughtful local clinical mechanics, undermined by category-interchangeable structure and broken CSS cascades.**

- **LLM Assessment**:
  - **Typography & Color**: `index.css:2-3` and `LandingPage.css:30-31` fall back to generic OS stacks (`Segoe UI` over default Times-style serif on Windows) with no webfont or Ethiopic font (`Noto Sans/Serif Ethiopic`). The warm parchment (`#fbfaf8`), forest (`#14241e` / `#214335`), and terracotta (`#b8623d`) palette fits clinical sanctuary positioning, yet `App.tsx:333` gates `.static-ambient-backdrop` behind `{step > 0}` (leaving the front page flat), and dark mode (`LandingPage.css:69, 1233-1235`) redefines `--forest-950` to `#ffffff` on `.public-sanctuary-footer` while setting text to `--forest-900` (`#f4f6f5`), creating white-on-white unreadable footer text.
  - **Imagery & Authorial Presence**: Both inspection and headless DOM metrics confirm **`imgCount: 0`** on the front page (`LandingPage.tsx:643-837`). For an **in-person** psychology practice in Addis Ababa's Bulgaria corridor where overcoming stigma and physical safety hesitation matter deeply, omitting Dr. Hana Almaz's portrait, credentials, and room photography is a critical miss. Meanwhile, the culturally resonant *"ወግ" (Weg)* framing sits below the fold (`LandingPage.tsx:712`) while the hero opens with a generic boxed quote.
  - **Structural Residue**: `LandingPage.css` (5,840 lines) carries orphaned scrollytelling CSS (`.landing-navbar`, `.stage-pane`, `.posters-deck`, `.ethos-pillars-grid` flex override) that collides directly with the active JSX.
- **Deterministic Scan**:
  - Static source scans (`impeccable detect --json` on `public-app/src/LandingPage.tsx`, `public-app/index.html`, `public-app/src/components`, `public-app/src`, and `public-app/src/LandingPage.css`) all returned `[]` (exit `0`) because `.tsx` files only run regex checks.
  - Rendered URL scans on `http://localhost:5173/` exited **`2`** with **11 findings on desktop (`1280x800`)** and **10 findings on mobile (`390x844`)** (**12 distinct findings, 0 false positives**):
    - `low-contrast` (5 distinct hits): `a.nav-crisis-pill > span` (`3.8:1` — `#b8623d` on `#fbeee8`, `LandingPage.tsx:428`), `div.crisis-text > strong` (`3.8:1` — `#b8623d` on `#fbeee8`, `827`), `a.crisis-link` on mobile (`3.8:1` — `#b8623d` on `#fbeee8`, `830`), `a.footer-crisis-link` (`3.9:1` — `#b8623d` on `#f5f3ef`, `1155`), and `p.footer-version-tag` (`3.1:1` — `#808d86` on `#f5f3ef`, `1173`).
    - `nested-cards` (3 hits): `div.ethos-pillar-card:nth-of-type(1..3)` nested inside `.ethos-card` (`LandingPage.tsx:706, 721-743`).
    - `icon-tile-stack` (3 hits): `div.sanctuary-feature-card:nth-of-type(1..3) > h3` (`38x38px` rounded-square icon tile stacked above `<h3>` at `LandingPage.tsx:774-799`).
    - `line-length` (1 hit): `div.ethos-header > p.section-desc` (`~89 chars` on 3 of 4 rendered lines at `LandingPage.css:1006`, because `72ch` in proportional type exceeds 80 characters).
  - **Synthesis Note**: Where Assessment A spotted the broken `2+1` ethos stair-step from CSS collision, the detector simultaneously exposed `nested-cards` on those same pillars—meaning flattening `.ethos-card` resolves both visual slop and layout collision. The detector also caught sub-AA `#b8623d` contrast across every `907` emergency crisis link/pill, plus the `icon-tile-stack` pattern on the sanctuary trio. Conversely, Assessment A's `390x844` visual capture showed right-clipped hero text while headless DOM metrics reported `scrollWidth: 390, overflowX: false`—because `.landing-viewport-wrap` sets `overflow-x: hidden`, silently clipping wide inner blocks instead of scrolling.
- **Visual Overlays**: No reliable user-visible `[Human]` overlay is active in the browser. Browser overlay injection failed/was skipped because this CLI harness exposes no interactive `[Human]` browser tab, and `impeccable live-server --background` terminated across standalone PowerShell invocations / deadlocked waiting on inherited stdout pipe handles in subexpressions. The rendered Puppeteer URL scan + headless Chrome CDP checks (`0` console exceptions, `0` failed requests, `imgCount: 0`) serve as the fallback signal.

---

### Overall Impression
Mentalweg's underlying clinical product choices—first-class Ethiopian sunrise time (`ጥዋት 3:00`), non-recording of clinical notes, `907` crisis access, and resilient Telebirr receipt compression—are genuinely thoughtful for Addis Ababa. Yet the front page currently looks visibly broken on first load: a class-name mismatch collapses the desktop navbar into 3 stacked rows, inner hero/pricing rules clip the right edge on 390px mobile, orphaned flex rules deform the ethos pillars into a `2+1` stack, dark mode turns the footer white-on-white, and clicking "Book" stalls anxious visitors on a 180-word clock-convention gate before showing any open slots.

**Single biggest opportunity**: Repair the CSS class/responsive cascade (`.landing-navbar`, mobile clipping, flattened ethos grid, dark-mode footer, crisis link contrast), lead the hero with Dr. Hana Almaz's human presence + *Weg* sanctuary context instead of an anonymous quote box, and route "Book" directly into the live calendar.

---

### What's Working
1. **First-Class Ethiopian & Gregorian Dual-Clock System** (`public-app/src/utils/ethiopianTime.ts`, `TimeConventionPicker.tsx`, `CalendarTimelinePicker.tsx:378-404`): Treating Ethiopian sunrise time (`ጥዋት 3:00`) and GMT+3 (`09:00 AM`) symmetrically across slot pills and `.ics` confirmation receipts prevents genuine scheduling errors.
2. **Stigma-Aware Confidentiality & Persistent `907` Crisis Lifeline** (`LandingPage.tsx:426-434, 584-596, 801, 823-835`, `BookingPaymentForm.tsx:422-427`): Explicitly stating *"Our booking system never records reasons for visits or clinical notes"* alongside persistent `tel:907` access establishes strong clinical ethics.
3. **Resilient Ethiopian Mobile Payment Handling** (`BookingPaymentForm.tsx:78-123, 286-297`): Copy-to-clipboard account numbers, SMS transaction reference capture, and client-side `<canvas>` receipt compression (`MAX_DIM = 1280`) address real-world Telebirr/CBE workflows on mobile networks.

---

### Cognitive Load & Emotional Journey
- **Cognitive Load Checklist (6 of 8 failures — High Cognitive Load)**:
  - **FAIL** — *Single focus*: Header exposes 8–9 controls; hero stacks quote box + 3 badges + 2 CTAs.
  - **FAIL** — *Chunking* & *Minimal choices (>4 visible options)*: Top Navbar (`8–9` items), Month Calendar (`30–35` day cells + `7` timeline day pills at `CalendarTimelinePicker.tsx:304-363`), and Step 3 Payment/Intake (`6–7` concurrent fields/actions at `BookingPaymentForm.tsx:263-436`).
  - **FAIL** — *Grouping*: Broken `.landing-nav-bar` splits header into 3 ragged rows; `.ethos-pillars-grid` breaks 3 sibling pillars into `2+1`.
  - **FAIL** — *Visual hierarchy*: Generic quote box outranks `<h1>`; white `.btn-banner-action` sits on a pale cream-mint strip (`LandingPage.tsx:815`).
  - **FAIL** — *One thing at a time* & *Working memory*: "Book" opens an abstract clock-config step before any slots; Telebirr payment requires leaving the app to transfer `ETB 300` and returning without `sessionStorage` draft persistence.
  - **PASS (partial)** — *Progressive disclosure*: Secondary tabs (`Workshops`, `Articles`, `Clinical Tools`) and reader modals separate cleanly.
- **Emotional Journey**: Anxious first-time visitors hit immediate trust friction at arrival (broken header, mobile right-edge clipping, zero practitioner/room photography), stall at Step 1 clock math, face peak anxiety at the `ETB 300` Telebirr deposit (no refund/rescheduling reassurance or review SLA; silently missing account box if `paymentAccounts` is empty), and only reach emotional payoff at `BookingConfirmation.tsx`.

---

### Priority Issues

1. **[P0] Broken Header Class (`.landing-nav-bar` vs `.landing-navbar`) & 390px Mobile Clipping**
   - **What**: `LandingPage.tsx:345` uses `className="landing-nav-bar"` while `LandingPage.css:214` styles `.landing-navbar`, breaking the desktop header into 3 unstyled left-aligned rows. On 390px mobile, `.pricing-info { min-width: 280px }` (`LandingPage.css:1088`) plus container/strip padding (`408px > 390px`) clips headlines, quotes, and CTAs behind `.landing-viewport-wrap { overflow-x: hidden }`.
   - **Why it matters**: First-time visitors immediately perceive a broken site and cannot read complete hero copy or pricing actions on 390px phones.
   - **Fix**: Rename `landing-nav-bar` to `landing-navbar` at `LandingPage.tsx:345`; remove `min-width: 280px` from `.pricing-info` (`LandingPage.css:1088`); enforce `box-sizing: border-box; max-width: 100%;` on `.sanctuary-container`, `.hero-quote-card`, `.ethos-card`, and `.sanctuary-pricing-strip`; add `@media (max-width: 768px)` padding/stacking overrides.
   - **Suggested command**: `/impeccable adapt`

2. **[P0] Ethos Flex/Nested-Card Collision, Dark-Mode Invisible Footer, & Light-on-Light CTA**
   - **What**: `LandingPage.css:1675` overrides `.ethos-pillars-grid` to `display: flex`, distorting the 3 ethos cards inside `.ethos-card` (also triggering 3 `nested-cards` detector findings). At `LandingPage.tsx:815`, white `.btn-banner-action` sits on a pale cream-mint strip. In dark mode (`LandingPage.css:69, 1233-1235`), `--forest-950` becomes `#ffffff` on `.public-sanctuary-footer` with `#f4f6f5` text.
   - **Why it matters**: Leaves the footer completely unreadable in dark mode, renders the mid-page booking CTA nearly invisible, and makes the ethos section look broken.
   - **Fix**: Delete the orphaned `.ethos-pillars-grid` flex block (`LandingPage.css:1675-1681`) and dead `.stage-*` CSS; flatten `.ethos-card` so the 3 ethos pillars sit cleanly on a 3-column grid (`1fr` below `900px`) without card-inside-card nesting; swap `btn-banner-action` at `LandingPage.tsx:815` to `btn-primary-action`; set `[data-theme="dark"] .public-sanctuary-footer { background: var(--sand-100); }`.
   - **Suggested command**: `/impeccable polish`

3. **[P1] Sub-AA Contrast (`3.8:1–3.9:1`) on `907` Crisis Callouts & Card/Line-Length Typography**
   - **What**: Terracotta `#b8623d` text fails WCAG AA (`4.5:1`) on `a.nav-crisis-pill > span` (`3.8:1`), `div.crisis-text > strong` (`3.8:1`), mobile `a.crisis-link` (`3.8:1`), and `a.footer-crisis-link` (`3.9:1`), plus `p.footer-version-tag` (`3.1:1`). Additionally, `.section-desc` (`72ch`) wraps at `~89` chars/line and `.sanctuary-feature-card` uses `38x38px` `icon-tile-stack` cards.
   - **Why it matters**: Users in acute distress or low-vision environments rely on high-contrast `907` emergency links, and long ethos lines / AI-template icon tiles dilute editorial craft.
   - **Fix**: Darken the terracotta text token used on light surfaces (e.g., `#934829` or `#8c4223`, achieving `>= 4.5:1` on `#fbeee8` and `#f5f3ef`), constrain `.section-desc` (`LandingPage.css:1006`) to `max-width: 58ch`, and place `.feature-icon-circle` inline next to `<h3>` (or drop the rounded-square tile wrapper) while adding Ethiopic + editorial webfonts in `public-app/index.html`.
   - **Suggested command**: `/impeccable typeset`

4. **[P1] Redundant Step 1 Clock-Picker Gate & UTC+3 Calendar Date-Key Drift**
   - **What**: Clicking "Book" routes to `TimeConventionPicker.tsx` (~180 words of clock setup before any slot is shown), steps mismatch (`4` stepper nodes vs `Step 1/2/3 of 3`), browser Back from Step 3 exits `/book` (`App.tsx:146`), and `CalendarTimelinePicker.tsx:112, 125, 163` uses `d.toISOString().split('T')[0]` on local midnight `Date`s—shifting keys back 1 day in `UTC+3` compared to `slotsByDate` (`line 80-82`).
   - **Why it matters**: First-time visitors bounce before seeing availability, and local-midnight UTC conversion can misalign slot counts by a full calendar day in Addis Ababa.
   - **Fix**: Route `handleStartBooking` straight to `CalendarTimelinePicker` with a compact inline `[Ethiopian | GMT+3]` toggle at the top; align stepper + headers to 3 steps (`Select Slot -> Details & Payment -> Confirmed`); sync `?step=` in `history.pushState`; replace `.toISOString().split('T')[0]` with local `YYYY-MM-DD` formatting (`getFullYear/getMonth+1/getDate`).
   - **Suggested command**: `/impeccable distill`

5. **[P1] Missing Practitioner/Clinic Trust Proof, Keyboard Traps, & Payment Edge Cases**
   - **What**: The front page has `imgCount: 0` (no Dr. Hana portrait, credentials, clinic space, or deposit/cancellation FAQ), `<div role="button" tabIndex={0}>` cards in `TimeConventionPicker.tsx`, `TimeConventionModal.tsx`, and `CalendarTimelinePicker.tsx` lack `onKeyDown`, `.mobile-nav-drawer` stays mounted with `aria-modal="true"` when closed (`LandingPage.tsx:510`), and empty `paymentAccounts` silently hides Telebirr details (`BookingPaymentForm.tsx:278`) with a `5MB` vs `15MB` copy mismatch (`71, 391`).
   - **Why it matters**: Stigma-sensitive clients need human proof before booking in person; keyboard users are blocked from selecting dates/times; and mobile app-switching or empty payment configs strand users at checkout.
   - **Fix**: Lead the hero with `<h1>` and a concise practitioner/sanctuary card (portrait, license, Bulgaria landmark cues) plus a 3-item deposit/what-to-expect FAQ; convert card `div`s to `<button type="button">` and conditionally mount `.mobile-nav-drawer`; add an explicit error/retry state when `paymentAccounts.length === 0`, align the `15MB` hint, and persist Step 3 drafts in `sessionStorage`.
   - **Suggested command**: `/impeccable harden`

---

### Persona Red Flags
- **Jordan (Confused First-Timer)**: Meets a 3-row stacked navbar and low-contrast white `"Select Consultation Slot"` button; sees `ETB 300 Deposit` with no refund/approval-SLA rules; hits a 180-word clock picker (`"Step 1 of 3"` inside a 4-step bar) before seeing any open times; sees `Practitioner Portal` and `v... · Git #...` in the footer while `/client` is invisible.
- **Riley (Deliberate Stress Tester)**: Triggers the `UTC+3` `.toISOString().split('T')[0]` off-by-one date-key drift in `CalendarTimelinePicker.tsx:112,125,163` vs `80-82`; loses all state on mid-flow refresh (`App.tsx:241-247`) or `window.location.reload()` (`CalendarTimelinePicker.tsx:254`); exits `/book` via Back at Step 3 (`App.tsx:146`); hits silent hidden bank instructions if `paymentAccounts` is `[]` (`BookingPaymentForm.tsx:278`); sees `5MB` copy vs `15MB` check (`71,391`) and apostrophe stripping in `clientSanitize` (`line 25`).
- **Casey (Distracted Mobile User)**: Sees wrapped 2-line mobile header and right-clipped hero copy/buttons at `390px`; hits a rigid 7-column `.week-buttons-row` (`CalendarTimelinePicker.tsx:342`, `LandingPage.css:3673`); loses entered intake/ref data if mobile OS suspends the tab during Telebirr transfer.
- **Sam (Accessibility-Dependent User)**: Cannot activate `<div role="button" tabIndex={0}>` slot/day/clock cards via `Enter`/`Space` (`TimeConventionPicker.tsx:47,106`, `TimeConventionModal.tsx:60,108`, `CalendarTimelinePicker.tsx:310,394`) or tab to `display: none` file input (`BookingPaymentForm.tsx:397`); reads `3.8:1–3.9:1` terracotta crisis links and invisible dark-mode footer text; encounters permanently mounted `aria-modal="true"` `.mobile-nav-drawer` (`LandingPage.tsx:510`).

---

### Minor Observations
- Navbar logo fallback derives `ME` from `practiceName` (`LandingPage.tsx:372`) while footer hardcodes `MW` (`1113`).
- `LandingPage.css` retains ~1,500+ lines of unused scrollytelling CSS and duplicate `@media (max-width: 960px)` blocks (`2436`, `4598`).
- `LandingPage.tsx:1174` exposes `v{appVersion.version} · Git #{appVersion.gitCommit}` (`3.1:1` contrast) in the patient-facing footer.

---

### Questions to Consider
1. What if clicking "Book an In-Person Consultation" opened live available slots immediately (with a single inline `[Ethiopian | GMT+3]` pill toggle) instead of gating visitors behind a 180-word clock-math page?
2. For an in-person clinical psychology practice in a stigma-sensitive context, why does the front page hide Dr. Hana Almaz's portrait, credentials, and room atmosphere behind an anonymous quote card?
3. Should developer Git commit metadata and the `Practitioner Portal` (`/admin/`) sit in the patient footer while the returning `Patient Portal` (`/client`) has no visible link?
4. What would a more distinctly Ethiopian Mentalweg feel like—giving *ወግ* (Weg) and Amharic warmth first-viewport presence rather than tucking them below the fold?
