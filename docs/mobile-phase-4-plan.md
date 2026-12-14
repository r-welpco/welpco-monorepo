# Mobile Phase 4: Engagement

Status: Approved 2026-11-07. The user asked to plan and execute Phase 4 together with the open bug fixes, using the recommended decisions. Implementation is on `feat/mobile-phase-1`.

Builds on Phases 2 and 3 ([mobile-phase-3-plan.md](mobile-phase-3-plan.md)). Parent plan: [mobile-app-plan.md](mobile-app-plan.md) (Phase 4: push BFF-2, chat BFF-4, deep links BFF-3, notification preferences; BFF-8 leftovers).

## Goal

People hear about what matters without opening the app, can talk to the other side of a booking, and links from emails and pushes land on the right screen:
- push notifications for booking, payment, message, review and dispute events, plus a reminder an hour before a job
- chat for every booking, in both modes, with unread badges
- web links (`/dashboard/bookings/:id`, `/dashboard/messages/:id`, `/w/:handle`, …) open the matching screen
- per-category push and SMS preferences

And three bugs from Phase 3 are fixed (day-off dates, payout check on accept, receipt photos).

## What the code says

**Notifications**
- One choke point: `NotificationService.send()` (`domains/notification/notification.service.ts`). It dedups, reads preferences, saves the in-app row, sends email, then SMS. It's synchronous and swallows errors.
- Channels: `NotificationChannel { email, in_app, sms }`; preferences are 8 categories × 3 booleans, default on. Web only shows the SMS toggles.
- Dedup skips a whole notification when the same user + category + `bookingId` + `kind` fired in the last 5 minutes. Chat messages have no `kind`, so a burst of messages produces one notification.
- Every notification carries `metadata.bookingId` (or `disputeId`, `jobPostingId`), `kind` and a web `actionUrl`.
- No push code exists anywhere. `@nestjs/schedule` is installed; one cron runs today (payments, every 15 min). No reminders exist.

**Chat**
- One thread per booking (`chat_threads`, `messages`). Participants come from the booking (`customerId`, `welperId` are user ids).
- `GET /chat/inbox`, `GET|POST /bookings/:id/chat/messages`, `POST /bookings/:id/chat/read`. Text only, 4000 characters.
- Sending is allowed while pending, accepted, in progress or disputed, and for a window after completion (`canMessageBookingParticipant` in `@welpco/domain`).
- Messages come oldest first with offset paging, so the newest page is the last one. Web asks for 100 and misses anything newer.
- The inbox ignores the acting role, so a welper account sees both sides mixed. It doesn't say which side the caller is on.
- No unread endpoint; clients compare `lastReadAt` with `lastMessageAt`.

**Links**
- `apps/web/public/.well-known` doesn't exist. Dashboard routes are unprefixed; the BFF adds `/fr` for French and the web proxy redirects it.
- The app has no `associatedDomains`, `intentFilters` or `+native-intent`, and no route for chat, `/w/:handle` or unknown paths.

**Bugs**
- **Day-off dates:** `createException` stores `new Date("2026-03-15")`. TypeORM writes `date` columns with local-time parts, so a server west of UTC stores the 14th.
- **B11:** accept passes when `payout_method_choice = stripe`, without asking Stripe. Nothing listens to `account.updated`, so a restricted account still accepts jobs, and capture or payout fails later.
- **Receipt photos:** `booking_service_receipts.evidence_files` exists and is signed on read, but nothing writes it: no presign endpoint, no DTO field.

## Decisions

**P-D1. Push through Expo's push service, called over HTTPS from the BFF.**
- A small `ExpoPushClient` posts to `https://exp.host/--/api/v2/push/send` (chunks of 100) and reads receipts. No new dependency; `EXPO_ACCESS_TOKEN` is sent when set.
- Tokens that come back `DeviceNotRegistered` (in a ticket or a receipt) are deleted. Receipts are checked by a cron 15 minutes later; pending ticket ids live in memory (a restart loses at most one round of pruning).
- `PUSH_NOTIFICATIONS_ENABLED=false` turns sending off. It's off under Jest.
- Alternative: Firebase/APNs directly. More setup and credentials for no gain at this size.

**P-D2. Devices are a new table, registered by the app.**
- `push_devices`: `id`, `user_id` (cascade), `token` (unique), `platform` (ios/android), `locale`, `app_version`, `last_seen_at`.
- `POST /api/devices {token, platform, locale?, appVersion?}` upserts. A token registered by another user moves to the caller (shared phone, new login).
- `POST /api/devices/unregister {token}` removes it. The app calls it on logout before dropping its session.
- Only Expo push tokens (`ExponentPushToken[…]` / `ExpoPushToken[…]`) are accepted.

**P-D3. Push is a fourth channel inside `NotificationService.send()`.**
- `NotificationChannel.PUSH`, and `notification_preferences.push_enabled` (default true). The preference DTOs gain `pushEnabled`; web keeps working (it only sends SMS fields).
- The push uses the notification's localized title and body, and `data = {notificationId, category, kind, bookingId, disputeId, jobPostingId, url}`.
- Pushes go out without blocking the request (`void … .catch(log)`).
- **Chat carve-out:** a deduplicated message notification still sends the push (no in-app row, no email), so every message reaches the phone. The app hides the banner when that thread is open.
- `send()` gains `channels?: NotificationChannel[]` to restrict a notification (used by reminders: in-app + push only).

**P-D4. Job reminders, an hour ahead, push and in-app only.**
- A cron every 5 minutes finds accepted bookings starting in the next 60 minutes with `reminder_sent_at` null (new column), using `scheduledTimeToUtcMs`. It sends `booking_reminder` to the welper and the customer and stamps `reminder_sent_at` first, so a crash can't double-send.
- Bookings made less than an hour ahead get no reminder (the request push already went out).

**P-D5. Chat on mobile is a tab in both modes.**
- Customer tabs: Explore, Bookings, **Messages**, Account. Welper tabs: Today, Requests, Jobs, **Messages**, Account. Five is the iOS maximum; marketplace apps put the inbox in the tab bar.
- The tab badge shows unread threads for the current mode.
- **BFF (additive):** inbox items gain `myRole: "customer" | "welper"` so the app filters by mode; messages accept `order=desc` (default stays `asc` for web) so page 1 is the newest.
- **Thread screen** `messages/[bookingId]`, shared by both modes:
  - inverted list, newest at the bottom, older pages load on scroll
  - day separators, times, grouped bubbles
  - composer with a 4000-character limit; sending shows immediately, with a failed state and retry
  - header: the other person's name and photo, plus the booking date and status; tapping it opens the booking
  - closed bookings show why the composer is off
- **Freshness:** the open thread refetches every 5 s while the screen is focused and the app is active; the inbox every 30 s; a push refetches right away. Opening a thread or receiving a message in it marks it read.
- Entry points: a Message button on booking detail (customer) and job detail (welper) when messaging is open.
- Copy is mobile-specific (`features/chat.*.json`), not synced from web.

**P-D6. One link resolver for pushes, universal links and the custom scheme.**
- `+native-intent.ts` rewrites known web paths to `/open?to=<path>`, and leaves app paths (and `stripe-redirect`) alone. A `+not-found` screen sends anything else home.
- `/open` is a root route outside the auth guards:
  - signed out: keep the target, go to login, continue after sign-in
  - signed in: resolve and navigate
- Push taps (warm and cold start) go through the same resolver.
- **Targets:**

  | Link or push | Opens |
  |---|---|
  | `/dashboard/bookings/:id`, `…/receipt`; booking, payment, review, dispute pushes with a `bookingId` | the booking on the right side. The resolver loads the booking and compares `welperId` with the user: welper side opens `jobs/[id]`, customer side `bookings/[id]`. If the side isn't the current mode, it switches mode first (a welper account only) |
  | `/dashboard/messages/:id`, message pushes | `messages/[id]` |
  | `/dashboard/messages` | the Messages tab |
  | `/w/:handle`, `/welper/:id` | the welper's profile (customer side; switches mode if needed) |
  | `/dashboard/profile?tab=payout`, `payout_transferred` | Account → Payouts (welper) |
  | `/dashboard/settings?tab=notifications` | Account → Notifications |
  | `/verification` | Verify email (when signed in) |
  | `/dashboard`, anything else from a push | home |

- A `/fr` prefix is ignored.
- **Stays on the web:** password reset (it needs Turnstile and the web flow works), disputes (no mobile dispute screen), marketplace and guardian review. They are left out of the association files, so the OS keeps opening them in the browser.

**P-D7. Association files are served by the web app from environment variables.**
- Route handlers `apps/web/app/.well-known/apple-app-site-association/route.ts` and `apps/web/app/.well-known/assetlinks.json/route.ts`. They read `APPLE_TEAM_ID`, `MOBILE_IOS_BUNDLE_IDS` (default `com.welpco.app`), `MOBILE_ANDROID_PACKAGE` and `MOBILE_ANDROID_CERT_SHA256`, and return 404 when unset. Both are JSON with no redirect; the web proxy lets `/.well-known/*` through untouched.
- The app config adds `associatedDomains` and Android `intentFilters` (`autoVerify`) for the host of `EXPO_PUBLIC_WEB_URL` when it's https.
- This only works in a development or store build (Expo Go can't claim domains). In Expo Go the same paths can be tested with `exp://…/--/dashboard/bookings/:id`.

**P-D8. Stripe return URLs stay as they are (BFF-8).**
- The Connect return URL (`/dashboard/profile?tab=payout&connect=return`) is now a universal link handled by the app (P-D6). That covers onboarding finished in an outside browser, for example from a "resume" email.
- Inside the in-app browser the user still taps Done, and the app syncs on close (Phase 3).
- **Alternative:** an auth session with a custom-scheme return URL. Rejected: iOS shows a misleading "wants to use stripe.com to sign in" prompt before onboarding starts.

**P-D8b. Notification permission is asked when it's worth it, never at launch.**
- **Customer:** a card on the booking success screen ("Know when {name} replies").
- **Welper:** a card on Today ("Hear about new requests right away").
- Account → Notifications has the system permission row (turn on, or open Settings when it was denied).
- When permission is already granted, the app registers the token on every start and sign-in, since tokens can change.
- **Without an EAS project id** (Expo Go, local dev), token registration is skipped quietly. The settings screen still works.

**P-D9. Notification settings screen.**
- Account → Notifications, in both modes.
- **Push** section: Bookings, Messages, Payments, Reviews, Disputes, Job posts.
- **Text messages** section, matching web: Bookings, Payments, Disputes, Job posts.
- Toggles save right away (optimistic, rolled back on error). Email stays as on web (not editable).

## Bug fixes

**F1. Day-off dates.**
- `createException` normalizes `date` / `endDate` to `YYYY-MM-DD` and stores them as UTC dates. The `date` columns get `utc: true`.
- Unit test: a Toronto-zone server stores `2026-03-15` as `2026-03-15`.

**F2. B11, payout check on accept.**
- When the welper has a Connect account, accept asks Stripe live instead of trusting the stored choice. It uses the same rule as onboarding: details submitted, and charges or payouts enabled. It doesn't require `payoutsEnabled`: Stripe turns that off first when a new account is under review. Transfers still land on the account and pay out once the account is fixed.
- Without an account id, the stored choice decides as before.
- If Stripe can't be reached, it falls back to the stored choice and logs a warning, so a Stripe outage doesn't stop welpers working.
- E2E accounts (`E2E_STRIPE_CONNECT_ACCOUNT_PREFIX`) still pass.

**F3. Receipt photos.**
- **Presign:** `POST /api/bookings/:id/service-receipt/evidence/presign`. Only the booking's welper, while the booking is in progress. Images only (jpeg, png, webp, heic), 10 MB. Keys look like `receipts/{welperUserId}/{bookingId}/{uuid}.{ext}`.
- **Submit:** the receipt DTO accepts `evidenceKeys` (max 5). Each key must carry that prefix and an allowed extension; they're stored as `evidence_files`.
- **api-client:** `uploadReceiptEvidence(bookingId, file)`.
- **Mobile:** Finish job gets an optional Photos row. It reuses the dispute evidence picker and re-encoder (EXIF stripped, 2048 px, JPEG).
- The customer receipt already shows evidence on web; the mobile receipt screen shows the photos too.

## Out of scope (Phase 5 or later)

- An in-app notification list (the bell on web).
- Chat attachments, typing indicators, WebSocket/SSE.
- Native password reset.
- An app icon badge count.
- Notification categories with actions (Accept from the notification).
- Fixing the web chat's 100-message limit (`order=desc` makes it easy; noted as a follow-up).
- EAS project creation, APNs key and FCM setup. These need the user's Apple and Google accounts.

## Work items

**BFF**
1. F1, F2, F3 (BFF side), with unit tests.
2. `push_devices` entity, migration, `DevicesController`.
3. `ExpoPushClient`, `PushNotificationService`, receipt cron.
4. `PUSH` channel, `push_enabled` migration, preference DTOs, the `send()` push branch, chat carve-out, `channels` option.
5. Chat: `myRole` on the inbox, `order=desc` on messages.
6. Reminder cron and `reminder_sent_at` migration.
7. Unit tests, plus e2e for devices, preferences, inbox `myRole`/order and receipt evidence.

**Web**
8. `.well-known` route handlers and the proxy bypass.

**Packages**
9. api-client:
   - device register and unregister
   - `pushEnabled`
   - `ChatInboxItem.myRole`
   - `order` param
   - `uploadReceiptEvidence`
   - `evidenceKeys`
10. domain: `parseAppLink(path)` and `notificationTarget(data)`. Both are pure and tested.

**Mobile**
11. `expo-notifications` and `expo-device`; config plugin, associated domains, intent filters, EAS project id from the environment.
12. Push: registration, permission prompts, foreground handling, tap routing, unregister on logout.
13. Links: `+native-intent`, `/open` resolver, pending link through login, `+not-found`, `w/[handle]`.
14. Chat: data hooks, Messages tab in both modes with badge, thread screen, Message buttons.
15. Account → Notifications screen.
16. Finish job photos; receipt screen photos.

**Verification**
17. Simulator (Expo Go, local stack): chat between two accounts both ways, unread badges, links via `exp://…/--/…`, push taps simulated with `xcrun simctl push`, notification settings, day off, finish job with photos.
18. Full regression: BFF unit and e2e (against the known baseline), web type-check and build, packages, mobile.
