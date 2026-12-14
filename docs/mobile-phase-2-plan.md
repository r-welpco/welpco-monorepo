# Mobile Phase 2: Customer core

Status: Approved 2026-11-07 with the recommended decisions (D1–D10, B1; no map). The user asked for a native-first UX rather than the web's tab layout, so the shell is designed fresh (see D11). Implementation on `feat/mobile-phase-1`.

Builds on Phase 1 (`feat/mobile-phase-1`: auth, signup, verification, and the BFF fixes S1–S3). Parent plan: [mobile-app-plan.md](mobile-app-plan.md).

## Goal

A signed-in customer can find a welper, read their profile, book a service, save a card and approve the hold if their bank asks, follow the booking to completion, see the receipt, leave a review, and report a problem with photos. Everything is in English and French.

## What the code says

These findings come from the current BFF and web code. Several differ from what the parent plan assumed.

**No map, and no time-slot picker**
- Web search is a list or grid. Neither `apps/web` nor `packages/ui` uses a map library.
- The parent plan's "map + list" would be new product work, not a port.
- The web booking form takes a date plus free start and end times. The BFF has no slot-computation endpoint.
- Booking creation checks that the request fits one available weekly calendar row and doesn't overlap the welper's pending, accepted or in-progress bookings (`availability.service.ts:211-267`, `booking.service.ts:1780-1806`).
- Customers can't see blackout dates or other bookings, so a failed slot comes back as a 400 at submit time.

**The booking has no address step**
- The BFF always copies the customer's single home address (Canada only) onto the booking and ignores `dto.address` (`booking.service.ts:109-126`).
- Web collects the address and a default card *before* submit, through a "readiness gate" (`apps/web/lib/hooks/use-booking-readiness-gate.tsx`).
- Without them, `POST /bookings` returns 400 `PAYMENT_METHOD_REQUIRED`, or a 400 with no code when the address is missing.

**The card hold is mostly server-side**
- Saving a card is a SetupIntent:
  - `POST /payments/setup-intent` returns `{clientSecret}`.
  - The client confirms it with Stripe.
  - Then `POST /payments/setup-intent/complete {setupIntentId}`.
- When the welper accepts, the BFF places a one-hour hold off-session on the default card. A cron does it instead when the start is more than 72 h away.
- Only when the bank requires authentication does the customer act: `POST /bookings/:id/payment-intent` returns `{clientSecret, requiresAction, status}`, and the client confirms it.
  - `status` can be `requires_action` or `requires_confirmation` (`payment.service.ts:958-997`).
  - There is no "done" endpoint. Webhooks update the booking, or calling `/payment-intent` again reconciles it.
  - That route is rate-limited to **5 calls per hour per booking**, and web calls it twice per attempt.
- After the receipt, an extra charge can need authentication through `paymentClientSecret` on booking detail (`paymentPhase === 'requires_action'`).
- No ephemeral key and no publishable-key endpoint exist. Web reads `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.

**The customer bookings list has no welper info**
- `GET /bookings` attaches welper display data only for the welper's list (`booking.service.ts:554-567`).
- Booking detail has no welper name or photo either. Web fetches the public profile per booking.

**The receipt is print-only on web**
- `/dashboard/bookings/:id/receipt` renders HTML and calls `window.print()`. There's no PDF endpoint.
- The receipt data is `serviceReceipt` on booking detail, with amounts in cents. Booking `totalPrice` and `hourlyRate` are in dollars.

**Reviews and disputes**
- **Reviews:** `POST /bookings/:id/review {rating 1–5, comment ≤2000}`, once per reviewer, when the booking is `completed` or `payment_released`. Web additionally requires a non-empty comment to be at least 10 characters.
- **Disputes:**
  1. Presign each photo with `POST /disputes/evidence/presign {fileName, contentType, sizeBytes}`. Allowed types are jpeg, png, webp, heic and pdf, up to 10 MB.
  2. `PUT` the bytes to S3 with exactly that `Content-Type`.
  3. `POST /bookings/:id/disputes {subject 5–255, category, description ≤5000, evidence ≤5}`.
- Disputes are allowed while the booking is in progress, or for 24 h after completion.

**The guards matter for routing**
- `SIGNUP_COMPLETION_REQUIRED` applies to bookings, reviews and disputes.
- `EMAIL_VERIFICATION_REQUIRED` applies to booking create, cancel, `payment-intent`, setup-intent and promo validation.
- Mobile doesn't handle the 403 `EMAIL_VERIFICATION_REQUIRED` yet, although the Phase 1 plan listed it.
- Search, categories, service questions and public profiles need no login. The welper reviews list needs a login and finished signup.

**`@welpco/api-client` mostly works on React Native**
- React Native 0.88 implements `URLSearchParams`, and `AbortSignal.timeout` already works for the Phase 1 calls.
- The exception: `uploadDisputeEvidence` and `uploadFileToS3` take a browser `File`.

**Logic to share is still in `apps/web/lib`**
- Pricing: `booking/booking-pricing.ts`.
- Readiness rules: `apps/web/lib/booking/customer-booking-readiness.ts`.
- Dispute window: `booking/dispute-report-window.ts`.
- Display names: `display-name.ts`.
- Status colours: `apps/web/lib/constants/booking.ts`.
- Setup-checklist normalizing.
- The CAD formatter, re-implemented 5 times.
- The address, rating and dispute zod schemas, inside `@welpco/ui` components.

**Web bugs mobile should not copy** (logged below as follow-ups):
- The booking date minimum uses the UTC date, which blocks the local "today" in the evening.
- The bookings list address reads `line1`, which the BFF never sends, so it's always empty.
- Dispute photos are uploaded with their EXIF/GPS metadata.
- Favorites show hard-coded fake ratings.

## Scope

**In:**
- **Shell:**
  - Customer tabs: Home, Search, Bookings, Account.
  - Home shows the customer setup checklist (verify email, address, card).
- **Search:**
  - Category chips and a keyword.
  - Postal code or "use my location".
  - Filters: price, rating, verified only.
  - Paged results list.
- **Welper profile:** offerings, weekly availability, trust signals, recent reviews, portfolio photos.
- **Booking:**
  - Offering, service type, service questions, date and times, notes, promo code, price summary, confirm.
  - Readiness gate for the address and a card.
- **Payments:**
  - Save a card; list cards, set the default, remove one.
  - Approve a hold or extra charge when the bank requires authentication.
- **Bookings:**
  - List with status tabs.
  - Detail with timeline, answers, payment status and receipt.
  - Cancel, showing the late-cancellation rule.
- **Review:** leave or edit a review.
- **Dispute:**
  - Report a problem with up to 5 photos taken or picked, with metadata stripped.
  - Dispute status on the booking.
- **Profile basics:** name and home address. Phone and photo editing are deferred.
- The 403 `EMAIL_VERIFICATION_REQUIRED` and `SIGNUP_COMPLETION_REQUIRED` handling, app-wide.

**Out (later phases):**
- Chat and push (Phase 4).
- Opening `/w/[handle]` links in the app (Phase 4, needs universal links).
- Role switch for welper accounts acting as customers (Phase 3, which builds the welper tabs).
- Map view (see D3).
- Favorites (Release 2; web has no "add" button either).
- Marketplace job handoff (Release 2).
- Receipt as PDF (see D8).
- Account deletion (Phase 5).

## Decisions

Each one has a recommendation. Where the alternative is real, it's listed.

**D1. Payments: `@stripe/stripe-react-native` with PaymentSheet in setup mode.**
- *Card save:* the BFF creates the SetupIntent, PaymentSheet collects and confirms the card (3DS included), then the app calls `setup-intent/complete`.
  - PaymentSheet handles card entry, validation, 3DS, localization and accessibility.
  - Apple Pay and Google Pay can come later with no new screen.
  - It needs no ephemeral key, because we list cards through the BFF, not through the sheet.
- *Hold or extra charge approval:* `handleNextAction(clientSecret)` for `requires_action`. For `requires_confirmation`, `confirmPayment(clientSecret)` with the card already attached.
  - **To verify in 2a:** that the SDK confirms without new card data. If it can't, the BFF returns `paymentMethodId` with the intent (one-line change).
  - Then a single reconcile call to `/payment-intent`, respecting the 5-per-hour limit.
- *Config:*
  - `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` per app variant. The publishable key is not a secret.
  - `returnURL` = the variant's scheme (`welpco-dev://stripe-redirect`) for bank redirects.
- *Alternative:* `CardField` with our own form. More UI to build and test, and it gains nothing.

**D2. Dev builds become the default.** *(Revised during 2a: Expo Go stays the default for now. Stripe, image picker, image manipulator, location and NetInfo all ship in Expo Go, and Stripe documents an Expo Go return URL via `Linking.createURL`. Installing `expo-dev-client` would switch `expo start` to dev-client mode and break the current Expo Go workflow, so it waits until a module actually needs it.)*
- Stripe redirects back to the app need the app's own URL scheme, and image metadata stripping needs native modules. Expo Go can't fully test either.
- Add `expo-dev-client` and use the existing `development` profile in `eas.json`. Local builds go through `npx expo run:ios` and `run:android`.
- **To verify in 2a:** whether Stripe sheets work in Expo Go for the simple path. If they do, Expo Go stays usable for screens without payments.

**D3. Search is a list, as on web. No map in Phase 2.**
- A map is new product work: it needs a map provider and API keys, a decision on which pins to show, and privacy for exact welper locations, which aren't even in the search response.
- If it's wanted for Release 1, it should be its own small plan.

**D4. Booking is a 3-step flow, not one long form.**
1. *Service:* offering, then service type, then questions.
2. *When:*
   - The date uses the device's local date, not UTC.
   - Start and end times use 15-minute steps.
   - The welper's hours for the chosen weekday are shown, and times outside them are flagged before submit.
   - Duration is 1 to 12 h.
3. *Review:* price summary from the shared pricing helpers, promo code, notes, then the readiness gate (address sheet, then card sheet), then confirm.
- The BFF stays the judge: slot conflicts and blackouts come back as 400 and are shown on step 2.
- *Alternative:* the web's single page. It works on a phone, but the questions plus times plus summary make for a long scroll with a sticky button.

**D5. Shared logic moves to a new pure-TypeScript package, `@welpco/domain`.**
- Contents:
  - pricing
  - readiness rules
  - the dispute window
  - booking status groups and tones
  - display names
  - category helpers
  - setup-checklist normalizing
  - CAD and date-only formatting
- The address, rating, review and dispute zod schemas go into `@welpco/validation`, next to the auth ones.
- Web switches its `lib/` files to re-export from the package in the same PR. That's the pattern Phase 0 used for `@welpco/api-client`, with web behaviour unchanged.
  - It avoids two copies drifting apart.
  - Each move carries its unit tests.
- *Alternative:* mobile-only copies now and a web migration later (the Phase 1 D5 approach). Lower web risk, but the pricing and readiness rules must match the BFF, so two copies is the riskier choice here.

**D6. Uploads: `api-client` accepts a native file, and images are re-encoded before upload.**
- `uploadDisputeEvidence` and `uploadFileToS3` take `File | NativeUpload` (`{uri, name, type, size}`). For a native file the body is `await (await fetch(uri)).blob()`.
- Photos come from `expo-image-picker`: camera or library, up to 5.
- Each photo is re-encoded with `expo-image-manipulator` to JPEG, long edge at most 2048 px, which drops EXIF/GPS. That also turns HEIC into JPEG, so it avoids the BFF's HEIC/HEIF extension mismatch.
- PDF evidence stays web-only for now. Adding it means `expo-document-picker`; small, but not needed for Release 1.

**D7. Data layer: React Query hooks in `apps/mobile/src/data/`, keys matching web's** (`["bookings", params]`, `["booking", id]`, `["searchServices", params]` and so on).
- Wire React Query's focus and online managers to `AppState` and `@react-native-community/netinfo`, so screens refetch on return and pause offline.
- Booking detail polls every 30 s while the booking is pending or accepted with a hold that isn't placed yet, since there's no push before Phase 4.

**D8. The receipt is a native screen built from `serviceReceipt`.**
- No PDF in Phase 2.
- "Share receipt" via `expo-print` and `expo-sharing` is a small follow-up if wanted. The web print layout doesn't carry over.

**D9. `ui-native` additions, built for these screens:**
- `ListItem` (pressable row)
- `Badge` (status tones)
- `Avatar` (`expo-image`, initials fallback)
- `Skeleton`
- `EmptyState`
- `Select` (sheet with options)
- `SegmentedControl` (status tabs)
- `RatingStars` (display and input)
- `TimeField` (15-minute steps, built on DateField's picker)
- `ConfirmDialog` (RN `Alert` wrapper for destructive actions)
- `Toast` (simple top banner, no third-party library)
- Screens with lists use `FlatList` directly with `Screen scroll={false}`. FlashList isn't needed at these list sizes.

**D10. Translations: extend the sync script** (Phase 1 D5) with:
- `dashboard.search`
- `publicWelperProfile`
- `dashboard.bookingNew`
- `dashboard.questionField`
- `dashboard.promo`
- `dashboard.bookingReadiness`
- `dashboard.addPaymentMethod`
- `dashboard.bookings`
- `dashboard.bookingsDetail`
- `dashboard.paymentReceipt`
- `dashboard.disputes`
- `dashboard.profile.customer.form`
- `auth.register.categoryNames`

The French service-question copy (`apps/web/messages/service-question-copy.fr.json`) is synced as a file. Mobile-only strings go under `mobile.*`. Web strings that are hard-coded English (for example "Attached evidence") get mobile keys rather than being fixed on web in this phase.

**D11. Navigation: a native shell designed for the phone, not the web's tabs.**
- Three destinations in the system tab bar (`expo-router/unstable-native-tabs`, so iOS gets the native tab bar and Android the Material one):
  - **Explore:** search-first home. A large "What do you need help with?" search field, the next upcoming booking, setup progress until it's done, and category tiles.
  - **Bookings:** "Upcoming" and "Past" segments, with action-needed items pinned on top.
  - **Account:** profile, address, payment methods, language, sign out.
- Flows open as pushed screens or modal sheets on top of the tabs (welper profile, booking steps, report a problem), so the tab bar never competes with a task.

## BFF changes

Kept small. Each one also benefits web.

| # | Change | Why |
|---|---|---|
| B1 | Customer `GET /bookings` and `GET /bookings/:id` include `welperDisplayName`, `welperPhotoUrl` and `offeringLabel`. This mirrors what the welper list already gets (`booking.service.ts:554-567`). | Without it, the app makes one profile request per row, as web does on detail. |
| B2 | Only if the D1 check fails: `/bookings/:id/payment-intent` also returns `paymentMethodId`. | Needed to confirm `requires_confirmation` natively. |
| B3 | The error filter passes `availableAt` through (`CHECK_IN_TOO_EARLY`). | Not Phase 2, but it's the same file. Skip if you'd rather keep the diff focused. |

No change to auth, payments logic or guards.

## Change list

**Packages**
- **`@welpco/domain` (new):** the D5 helpers with Vitest tests. Web `lib/` files become re-exports.
- **`@welpco/validation`:** address (Canadian province and postal code), booking-times, review and dispute schema factories, with tests.
- **`@welpco/api-client`:**
  - native upload input (D6)
  - `getPublicWelperProfileByHandle` (for Phase 4, trivial)
  - `skipAuth` on public reads where the BFF allows it
- **`@welpco/ui-native`:** the D9 components, shown on the `dev/kit` screen.

**Mobile (`apps/mobile`)**
- **Dependencies** (via `npx expo install`):
  - payments: `@stripe/stripe-react-native`
  - images and files: `expo-image`, `expo-image-picker`, `expo-image-manipulator`
  - device: `expo-location`, `@react-native-community/netinfo`
  - dev build: `expo-dev-client`
- **`app.config.ts`:**
  - Stripe plugin, with merchant identifier left for later
  - EN/FR permission strings for camera, photos and location
  - publishable key in `extra`
- **`src/app/(app)/`** becomes:
  - `(tabs)/{home,search,bookings,account}` and `welper/[id]`
  - `book/{service,when,review}`
  - `bookings/[id]` with `receipt`, `review` and `report` children
  - `account/{profile,address,payment-methods}`
- **`src/data/`:** query hooks and mutations (D7).
- **`src/lib/errors.ts`:**
  - `EMAIL_VERIFICATION_REQUIRED` opens the verify-email screen.
  - `SIGNUP_COMPLETION_REQUIRED` re-reads the signup state.
  - `PAYMENT_METHOD_REQUIRED` opens the readiness gate.
  - `PROMO_*` and slot conflicts map to inline messages.
- **`src/payments/`:** Stripe provider, `useSaveCard()`, `useApproveCharge()`.
- **Tests:**
  - jest unit tests for hooks with mocked services, booking-flow state and error mapping
  - RN Testing Library for the booking steps and readiness gate

**BFF:** B1, plus B2 or B3 if chosen. Each comes with unit and e2e tests (using the real-UUID pattern from `test/auth-security.e2e-spec.ts`).

**Web:** only the D5 re-exports. Behaviour doesn't change; `type-check`, `lint`, `test` and `build` must pass.

## Suggested PR sequence

Everything lands on `feat/mobile-phase-1` as stacked commits, per the current one-branch preference. These are separate PRs if that changes.

1. **2a Foundations:**
   - `@welpco/domain` with web re-exports, and the new validation schemas
   - `ui-native` additions
   - the tabs shell
   - i18n sync
   - app-wide 403 handling
   - dev client
   - Stripe sanity check (D1) and B1
2. **2b Discover:** search, filters, location, welper profile and reviews.
3. **2c Book and pay:** booking steps, readiness gate (address and card), payment methods screen, promo code.
4. **2d After booking:** bookings list and detail, cancel, approving a hold or extra charge, receipt, review.
5. **2e Report a problem:** photo evidence and dispute status.

2b and 2c can overlap once 2a is in. 2d needs 2c only for test data.

## Verification

- **Local stack only:** local Postgres, Mailpit, and Stripe **test mode**. Never Neon.
- **Stripe test cards:**
  - `4242 4242 4242 4242`: no authentication
  - `4000 0027 6000 3184`: always requires authentication, which exercises approve-hold
  - `4000 0000 0000 9995`: declined
- **Booking lifecycle:** the welper side has no mobile UI until Phase 3, so drive accept, check-in and receipt through the web app as a seeded welper, or with API calls. The hold, extra charge, receipt, review and dispute paths can then be checked on the phone.
- **Simulator runs:** each slice runs on the iOS simulator and the Android emulator, in English and French, light and dark.
- **Before each commit:** BFF unit and e2e tests (new tests only, for the 34 stale ones see follow-ups); type-check, lint and test for web, api-client, domain and validation; mobile jest.

## Found along the way (not in scope, logged as follow-ups)

**BFF**
- Ad-hoc welpers look unbookable: `isSlotAvailable` is false when a welper has no calendar rows.
- The search price filter uses the raw welper rate, but displays the ×1.25 customer rate.
- `payment_capture_delay_minutes` is dead: its readers are never called.
- Withdrawing a dispute filed during `in_progress` marks the booking completed with no receipt, so the hold is never captured.
- `no_show` can never be set. `cancel` is offered in states where it fails.
- Path ids have no UUID validation, so a malformed id probably returns 500.
- A dispute photo named `.heif` can be presigned, then rejected at dispute create.
- The welper reviews list can include a dual-role user's customer-side reviews.

**Web**
- The booking date minimum uses UTC.
- The bookings list never shows the street.
- Dispute photos keep their EXIF/GPS data.
- Favorites show fake ratings.
- Reviews never load for signed-out visitors (the call doesn't pass `skipAuth`).
- The dashboard search keeps a stale GPS fix after a postal code is typed.

**Mobile, from Phase 1**
- No `EMAIL_VERIFICATION_REQUIRED` handling. Fixed in 2a.
- The Phase 1 doc refers to an `(auth)` route group that doesn't exist.

## Open questions

1. **D1, D2:** PaymentSheet and dev builds by default. OK?
2. **D3:** confirm "no map in Phase 2". If a map is a Release 1 must, say so and I'll scope it separately.
3. **D5:** move the shared logic now with web re-exports (recommended), or mobile-only copies first?
4. **B1:** OK to add welper display fields to the customer bookings responses?
5. **Stripe keys:** which Stripe account and test publishable key should the dev and staging app variants use? The BFF's local `.env.local` already has a test-mode secret key; the matching publishable key is needed.
