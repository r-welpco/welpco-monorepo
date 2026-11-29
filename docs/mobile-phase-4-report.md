# Mobile Phase 4: report (2026-11-07)

Phase 4 (engagement) and the three Phase 3 bug fixes are on `feat/mobile-phase-1`. The plan is [mobile-phase-4-plan.md](mobile-phase-4-plan.md). Nothing is pushed.

## What's new

**Push notifications**
- **BFF:**
  - Expo push is a fourth channel next to in-app, email and SMS, with a per-category push preference (default on).
  - Every existing booking, payment, message, review and dispute notification now also goes to the phone, with the data the app needs to open the right screen.
  - Chat bursts still push every message; the in-app row and email stay deduplicated.
  - Tokens Expo reports as gone are removed.
- **Job reminders:** an hour before an accepted job, the welper and the customer get a push and an in-app notification, not email. Example: "Your job starts at 9:25 a.m. — With Maya. Check in from the app when you arrive."
- **App:**
  - Permission is asked when it helps: a card after booking and on the welper's Today, plus Account → Notifications.
  - The app registers the phone and unregisters on sign-out.
  - A tapped notification opens its screen, also when it launches the app.
  - Message notifications are silent while that conversation is open.

**Chat**
- A Messages tab in both modes, with an unread badge. Customer: Explore, Bookings, Messages, Account. Welper: Today, Requests, Jobs, Messages, Account.
- **Conversation screen:**
  - newest at the bottom; grouped bubbles and day separators
  - messages show at once while sending, and can be retried
  - refreshes every 5 s while open, and marks itself read
  - the header opens the booking; closed bookings say why you can't reply
- "Message {name}" on booking detail (customer) and job detail (welper).
- **BFF:** inbox items say which side you're on (`myRole`), so each mode shows its own conversations. Messages can be read newest first (`order=desc`); web is unchanged.

**Links**
- These web links open the matching screen, including after sign-in:
  - booking (`/dashboard/bookings/:id`, also `/fr/…`, and `/receipt`)
  - messages
  - profile share (`/w/:handle`, `/welper/:id`)
  - payouts (the Stripe return URL)
  - notification settings
  - email verification
- A booking link for the other side switches a welper account's mode first.
- **Web:** serves `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` from environment variables. Both return 404 until those are set.
- **App config:** claims the host of `EXPO_PUBLIC_WEB_URL` (https only). Password reset, disputes and marketplace links stay on the web.

**Notification settings**
- Account → Notifications in both modes: the phone's permission, then per-category switches for push and for text messages. Each switch saves immediately.

**Finish job photos**
- Up to 5 optional photos on Finish job, stored on the receipt. Location and camera details are stripped before upload. The customer's receipt already shows them.

## Bug fixes

1. **Day-off dates.** A day off saved on a server west of UTC was stored as the day before. Now the date the welper picked is stored.
2. **Payout check on accept (B11).** Accept used to trust the stored payout choice. It now asks Stripe live when the welper has a Connect account, and falls back to the stored choice if Stripe can't be reached.
3. **Receipt photos.** There was no way to save them; there is now (see above).

Found and fixed during the simulator run:
- **Link that launches the app:** it was lost, because the app restores the session before the navigator exists, and Expo Go doesn't pass the launch link to the link handler. It's now parked and opened once the session is known.
- **Mode switch then open:** a screen opened right after a mode switch could hang on a skeleton. The cache was cleared after the new mode was already visible; it's now cleared first.
- **Notification switches:** they couldn't be operated by touch or VoiceOver; each row is now one switch control.
- **Web build:** `app/.well-known` wasn't type-checked, because dot folders weren't in `tsconfig.json`; it is now.

## Checked end to end

Run on the local stack: local Postgres, Stripe test mode, local MinIO. The test BFF ran with `TZ=UTC` like production, push sending off, iOS simulator with Expo Go.

1. **Day off (F1):** created by API on a server in EST. Stored as 2026-11-20, the date sent.
2. **Chat, API:** Maya sent two messages. Marie's inbox showed `myRole: welper`; `order=desc` returned the newest message first; a bad `order` returned 400. The burst produced one in-app notification.
3. **Chat, simulator (as Marie):**
   - Messages tab badge 1; unread row in bold.
   - A cold-start link `…/dashboard/messages/:id` opened the conversation.
   - The reply sent at once; Maya's next message arrived within 5 s; the thread was marked read on the server.
4. **Booking from chat:** the header opened the job on the welper side, with "Message Maya T.".
5. **Payout check (F2):** accept returned `PAYOUT_ACCOUNT_REQUIRED`, because Marie's real Stripe test account isn't onboarded. Yesterday the same data accepted. The app showed "Set up payouts".
6. **Notification settings:**
   - opened from the `…/dashboard/settings?tab=notifications` link
   - turning Messages push off saved `push_enabled=false`
   - "Turn on" showed the system prompt; once allowed, the "off" banner disappeared
7. **Simulated pushes (`xcrun simctl push`):**
   - in the foreground: a banner; tapping it opened the conversation
   - with that conversation open: no banner
   - with the app in the background: tapping a booking push opened the job
8. **Mode switch through a link:** a French booking link and a plain booking link, opened while Marie was in customer mode, switched her to welper mode and opened the job.
9. **Reminder:** with booking A moved to start 50 minutes later, the 8:40 cron run sent both reminders (in-app rows, correct local time) and no email.
10. **Finish job with a photo:**
    - picked from the library; re-encoded to 2048 px with no GPS, camera or date metadata; uploaded to MinIO
    - completing captured $27.31 (`payment_released`) and stored the photo key on the receipt
    - the customer API returned a signed URL that downloads the photo
11. **Association files:** with test values set, both served 200 `application/json` with the right app IDs and paths.

## Regression checks

| Area | Result |
|---|---|
| BFF type-check, lint | pass |
| BFF unit tests | 897 pass (858 before Phase 4) |
| BFF e2e | the 34 failures are identical to the `main` baseline (none new, none fixed); the 9 new Phase 4 e2e tests pass |
| Web | type-check and production build pass; the `.well-known` routes are built |
| Packages | `domain` 123 tests (27 new link tests); `api-client` type-check passes |
| Mobile | type-check and lint clean; 315 tests pass (19 new) |

## Not done, and why

**Real push delivery to a phone** needs:
- an EAS project (`EAS_PROJECT_ID`)
- an APNs key and FCM credentials
- a development build on a device

Expo Go can't get a push token without the project id, so registration skipped itself. The BFF sending path is covered by unit tests, and test sending was off.

**Universal links in a real build** need:
- `APPLE_TEAM_ID` (and the Android signing fingerprint) on the web host
- a development or store build

The app-side handling was tested with Expo Go `exp://…/--/` links, which go through the same code.

**Push on Android in Expo Go:** not supported since SDK 53. It needs a development build.

## Follow-ups

- **Local timestamp shift.** `messages.created_at` (and other `timestamp without time zone` columns) read 5 hours off when the BFF process isn't in UTC, as on a Mac in EST. Production on UTC isn't affected. Running the local BFF with `TZ=UTC`, or migrating those columns to `timestamptz`, fixes it.
- **Web chat shows only the first 100 messages.** `order=desc` now makes the fix easy.
- **Push after a session expires.** A phone whose session expired, instead of the user signing out, keeps receiving that account's pushes until someone signs in on it. A BFF cleanup of devices whose refresh token is gone would close this.
- **Local test data:**
  - booking A (`094e2572…`) between Maya and Marie is completed with a receipt photo and chat messages
  - Marie's Expo Go has notification permission
  - the push prompt on Maya's side hasn't been seen yet
