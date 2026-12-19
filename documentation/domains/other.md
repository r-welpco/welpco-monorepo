# Business rules: the other domains

Only rules a developer would not guess from the entities. Money rules are in [money.md](money.md).
Pointers are `path:line` under `apps/bff/src/domains/` unless they start with `apps/`. A bare `:line`
continues the file named just before it. The code is the source of truth.

## user-management

| Rule | Value | Pointer |
|---|---|---|
| Account types | `Customer`, `Welper`, `Guardian`, `Admin`. A `Guardian` account is refused on every request | `user-management/entities/user-account.entity.ts:14`, `apps/bff/src/common/auth/strategies/jwt.strategy.ts:73` |
| Account statuses | `Pending`, `Active`, `Suspended`, `Deactivated`. Suspended and deactivated accounts get 401 on every request | `user-management/entities/user-account.entity.ts:21`, `apps/bff/src/common/auth/strategies/jwt.strategy.ts:67` |
| Minimum age | 18 for customers and for welpers (code `MINOR_SIGNUP_UNAVAILABLE`) | `user-management/auth/signup-orchestrator.service.ts:996`, `:999` |
| Role choice | Locked once the identity step is done (code `ROLE_LOCKED`) | `user-management/auth/signup-orchestrator.service.ts:909` |
| Token lifetime | Access 15 minutes, refresh 7 days, unless `JWT_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` are set | `apps/bff/src/common/auth/jwt-module-options.factory.ts:19`, `:50` |
| Lockout | 5 failed logins lock the account for 15 minutes from the fifth failure. Each attempt is counted before the password check | `user-management/auth/account-lockout.service.ts:6` |
| Email verification link | Valid 24 hours | `user-management/auth/email-verification.service.ts:27` |
| Email change | Needs the current password. The address changes only once the 6-digit code sent to the new address is confirmed (valid 24 hours, 5 tries per 15 minutes); until then login and the verified status stay as they are. The current address gets a notice. The address is not reserved while it waits | `user-management/auth/email-verification.service.ts:213`, `:260`, `apps/bff/src/modules/users/users.controller.ts:51`, `:73` |
| Password reset | 5 requests per hour per email | `user-management/auth/password-reset.service.ts:19` |
| Password | 8 characters or more with upper case, lower case, digit and special character | `user-management/auth/validators/password.validator.ts:19` |

- **Session revocation.** Every token carries `authVersion`. A status change, a password reset and an
  account deletion increase it, which ends all sessions (`user-management/users/users.service.ts:41`,
  `user-management/users/account-deletion.service.ts`, `apps/bff/src/common/auth/strategies/jwt.strategy.ts:82`).
- **Account deletion takes two steps** (`user-management/users/account-deletion.service.ts`, the one
  place that decides what is kept and what is erased).
  - *Refused (409 `ACCOUNT_DELETION_BLOCKED`, with `blockers`)* while the person, as customer or
    welper, has a booking that is pending, accepted or in progress or a running series
    (`active_bookings`), a completed booking not yet paid (`payment_in_progress`), earnings not yet
    transferred (`pending_payout`) or a disputed booking or open dispute (`open_dispute`).
  - *At once:* status `Deactivated`, sessions revoked, push devices removed, open job posts cancelled,
    pending job applications withdrawn. The status reason is `user_requested` with no admin id, which
    is how the erase job recognises a self-service deletion.
  - *After 30 days* (`DELETION_GRACE_DAYS`): the hourly job erases the personal data. The email becomes
    `deleted-<id>@deleted.welpco.invalid` so the address can sign up again, the password is made
    unusable, both profiles lose name, phone, address, birth date, bio, handle, photo and location,
    portfolio photos and the files under `profiles/<id>/` and `portfolio/<id>/` are deleted, offerings
    are switched off, availability, favourites, notifications, their preferences and verification
    codes are deleted, saved cards are detached in Stripe, guardian contact details are cleared. The
    status reason becomes `data_erased`.
  - *Kept* on the now-anonymous account ("Deleted user"): bookings with their address, payments,
    refunds, receipts, the payout ledger, disputes and their evidence, reviews, messages, support
    tickets, promo redemptions, referrals, the Stripe customer and connected account ids.
  - *Restore:* during the 30 days an admin sets the account back to `Active`, which clears the reason,
    so the job skips it. After erasure there is nothing to restore.
  - *Screens:* web settings (classic and v2) and the mobile account screen
    (`apps/mobile/src/features/account/delete-account-screen.tsx`). All three show the refusal reasons.
- **Block** (`user-management/users/user-block.service.ts`, table `user_blocks`). Anyone signed in
  can block another customer or welper (not themselves, not an admin): `POST`/`DELETE
  users/:id/block`, list at `GET users/me/blocks`. While a block exists in either direction the two
  cannot send chat messages, create a booking (one-off, recurring or a hire from a job post) or
  apply to each other's job posts; the answer is 403 `USER_BLOCKED` with the same neutral message
  for both, so the blocked person is not told who blocked. Bookings they already share are not
  cancelled. Only the person who blocked can undo it. Erasing an account deletes its blocks.
- **Report a user** (`dispute/user-report.controller.ts`, `dispute/support-ticket.service.ts`).
  `POST users/:id/report` with a reason (`harassment`, `inappropriate`, `fraud`, `safety`, `other`),
  optional details, an optional booking (it must be between the two) and `alsoBlock`. It creates a
  support ticket with category `user_report`, priority `high`, `reported_user_id` and `booking_id`;
  the admin ticket page links to both people and the booking, and an admin suspends from the user
  page. Five reports an hour per account. The reported person is not notified.
  *Screens for both:* the "…" menu on the welper profile, the booking and the conversation in web
  v2 and mobile, and "Blocked people" in settings (web v2) and Account (mobile). Classic web has none.
- **Dual role.** A welper account can act as a customer for one request by sending the header
  `X-Welpco-Role: customer`. The reverse is impossible: a customer account can never act as a
  welper, and any other value is ignored (`apps/bff/src/common/auth/effective-role.util.ts:14`).
  Role guards check this effective role (`apps/bff/src/common/auth/guards/roles.guard.ts:25`).
- **Signup must be complete** on routes that use `SignupCompletedGuard`, such as bookings
  (`booking/booking.controller.ts:55`); admins are exempt.
- **Email must be verified** to act on bookings and series, manage cards, post a job or edit the
  account (code `EMAIL_VERIFICATION_REQUIRED`, `apps/bff/src/common/guards/email-verified.guard.ts:55`,
  applied per route, for example `booking/booking.controller.ts:158`). Signup itself does not need it.
- **Required setup tasks.** Welper: verified email, service area, one offering, availability and the
  profile step. Background check and payout setup are optional at signup, but a booking cannot be
  accepted without a payout account (`user-management/auth/signup-orchestrator.service.ts:244`).
  Customer: verified email and the profile step; a saved card is optional until the first booking.
- Lockouts, rate limits, reset grants and revoked refresh tokens use PostgreSQL with hashed keys and expiry.

## profile-management

- **Welper profile is `COMPLETE`** when it has first name, last name, phone, bio, photo and service
  area, and at least one active offering (`user-management/auth/signup-orchestrator.service.ts:1489`).
- **Visibility is computed, with an owner opt-out.** The profile is `PUBLIC` only when all required
  setup tasks are done, the profile is complete, a minor has guardian approval, and the owner has
  not hidden it (`hidden_by_owner`); otherwise it is `PRIVATE`
  (`user-management/auth/signup-orchestrator.service.ts`, `maybeRefreshWelperDiscoverability`).
  A profile update can hide the profile at once or lift the opt-out; it never publishes by itself.
- **Offerings.** Rate from $1 to $1000 per hour, at least one subcategory
  (`profile-management/service-offering/dto/create-service-offering.dto.ts:49`, `:98`). The stored
  rate is the welper's; customers always see it multiplied by 1.25
  (`service-discovery/service-discovery.service.ts:145`).
- **Slot availability** (`profile-management/availability/availability.service.ts:218`): the whole
  requested window must fit inside one weekly row for that weekday. A welper flagged ad-hoc-only with
  no weekly hours accepts any time (`:283`). A blackout exception on the date always wins (`:262`).
- **Service area.** The radius is 25 km when none is set
  (`profile-management/welper-profile/service-area-radius.util.ts:7`).
- **Portfolio photos.** At most 24 photos of 10 MB (`profile-management/sharing/dto/portfolio-presign.dto.ts:21`).
  A photo is `pending` on upload and public only after an admin sets it to `approved`; a `rejected`
  photo stays visible to its owner (`profile-management/entities/portfolio-photo-status.enum.ts:9`).
- **Public handle.** `^[a-z0-9][a-z0-9-]{2,29}$`, reserved words refused, and it can be set once only
  (`profile-management/sharing/handle.constants.ts:9`, `profile-management/sharing/handle.service.ts:58`).
  After the account is erased the handle stays reserved through a hash in `retired_welper_handles`,
  so nobody else can claim it.
- **Profile views** are counted for public profiles only, at most 30 per minute per caller address.
- **Public search** shows distance in whole kilometres, never under 1, and does not match on last
  names. Public reviews are those written by customers about the welper.
- **Calendar subscription links** stop working when the account's password changes or is reset.
- **Response time** is shown only with 5 or more bookings in the last 90 days
  (`profile-management/welper-profile/welper-profile-aggregates.service.ts:28`).

## service-discovery

A welper appears in search only when all of these hold
(`service-discovery/service-discovery.service.ts:260`,
`service-discovery/welper-marketplace-eligibility.util.ts:23`):

| Condition | Source |
|---|---|
| Profile completion `COMPLETE` and visibility `PUBLIC` | `welper_profiles` |
| At least one active offering | `service_offerings` |
| Account type `Welper`, status `Active`, signup completed, email verified | `user_accounts` |

- The background check is not required. `verifiedOnly=true` keeps welpers whose check is `Passed`
  (`service-discovery/service-discovery.service.ts:313`).
- **Location.** A search point matches when it lies inside the welper's own service radius. The
  `radiusKm` query parameter is ignored. Profiles without coordinates never match a located search
  (`:291`).
- **Category.** A level-1 category matches its subcategories too (`:186`).
- **Availability filter.** Same rules as booking: weekly hours covering the window, no blackout, no
  overlapping `pending`, `accepted` or `in_progress` booking (`:324`).
- **Price filter.** `minPrice` and `maxPrice` are customer prices: they compare against the welper's
  lowest stored rate times 1.25 (`:384`), the same rate the results show (`:585`).
- **Sort.** `price` (lowest rate first), `distance` (needs a search point); the default `relevance`
  is newest profile first (`:388`). `minRating` uses the stored average (`:306`).

## job-posting

Statuses and limits: `job-posting/entities/job-posting-status.enum.ts:1`. Transitions:
`job-posting/job-posting-state-machine.ts:4`. Bare `:line` is in `job-posting/job-posting.service.ts`.

| From | To | Trigger |
|---|---|---|
| `published` | `applications_open` | First application (`:567`) |
| `published`, `applications_open` | `cancelled` | Customer; pending applications become `rejected` (`:383`) |
| `published`, `applications_open` | `expired` | 30 days after creation (`:204`) |
| `applications_open` | `converted_to_booking` | Customer books one applicant (`:627`) |
| `converted_to_booking` | `completed` | The linked booking reaches `completed`, `payment_released`, `cancelled`, `declined` or `no_show` (`job-posting/job-status.helper.ts:6`) |

- **No job runs these.** Expiry and completion are applied when a job is next read
  (`job-posting/job-status.helper.ts:18`). Lists filter on `expires_at` directly (`:431`).
- **Posting** needs a verified email, a completed profile and a home address (`:811`, `:180`). The
  subcategory must be level 2 and belong to the chosen category (`:166`).
- **Applying** (`job-posting/job-eligibility.helper.ts:25`): one application per welper, job open and
  not expired, fewer than 20 applications, welper profile complete and public, and an active offering
  in the job's subcategory. Block codes: `ALREADY_APPLIED`, `JOB_EXPIRED`, `JOB_CLOSED`,
  `APPLICATION_CAP_REACHED`, `NOT_DISCOVERABLE`, `NO_MATCHING_OFFERING`.
- The application stores the welper's rate at that moment (`:563`). Withdrawing a pending
  application frees a slot (`:583`).
- **Conversion.** The booking is created through the normal booking flow with `jobPostingId` and
  `jobApplicationId` together (`booking/booking.service.ts:737`). The chosen application becomes
  `accepted`, all other pending ones `rejected` (`:680`). A converted job cannot be cancelled (`:391`),
  and a job whose booking is declined or cancelled still ends as `completed`; it does not reopen.

## review

Bare `:line` is in `review/review.service.ts`.

- **Who.** Only the two participants of the booking, each reviewing the other (`:45`).
- **When.** Only while the booking is `completed` or `payment_released` (`:39`). A disputed booking
  cannot be reviewed until the dispute ends.
- **One review per reviewer per booking** (`:100`). The author can edit it at any time under the same
  status rule; there is no edit window and no author delete (`:174`).
- **Rating.** Whole number from 1 to 5; comment up to 2000 characters (`review/dto/create-review.dto.ts:5`).
- **Welper score.** Plain average and count of customer-to-welper reviews only; reviews written by
  welpers about customers never count (`:57`). It is recomputed on each new review.
- **Admin delete** removes the row and does not recompute the stored average
  (`user-management/admin/admin.service.ts:1151`).

## communication

- Chat exists only inside a booking, between its customer and welper
  (`communication/communication.service.ts:97`).
- **Sending is time-limited** (`communication/communication.service.ts:105`,
  `booking/dispute-report-window.ts:58`): open while the booking is `pending`, `accepted`,
  `in_progress` or `disputed`; after completion only during the report window (24 hours by default).
  Reading history stays possible (`communication/communication.service.ts:189`).
- A block between the two closes sending both ways; the thread carries `blocked` and `blockedByMe`
  so the screens can say why (see Block under user-management).
- A message is at most 4000 characters (`communication/dto/send-message.dto.ts:4`).
- A burst of messages produces one in-app row and one email per 5 minutes, but a push for every
  message (`notification/notification.service.ts:315`).

## notification

Categories: `booking`, `payment`, `review`, `message`, `dispute`, `job`, `security`, `system`
(`notification/entities/notification-category.enum.ts:1`). Channels: `email`, `in_app`, `sms`, `push`.
Bare `:line` is in `notification/notification.service.ts`.

- **Preferences** are one row per user and category with a switch per channel. A missing row means
  every channel is on (`:312`, `:523`).
- **Duplicates.** A second notification for the same user, category, `bookingId` and `kind` within
  5 minutes is dropped (`:35`, `:449`). The check reads in-app rows, so it has no effect for a user
  who turned in-app off for that category.
- **SMS** is sent only when the caller supplies an SMS text and the profile has a valid phone number
  (`:406`, `notification/sms-notification.service.ts:28`).
- **Failures never fail the action.** Email, SMS and push errors are logged and swallowed (`:425`).
  Tokens that Expo reports as `DeviceNotRegistered` are deleted
  (`notification/push/push-notification.service.ts:103`).

## safety-verification

- **The background check is optional.** It does not gate search or accepting bookings; it only adds
  the verified badge and the `verifiedOnly` filter
  (`safety-verification/background-check.service.ts:299`, `:304`).
- Only adults can take it (`safety-verification/background-check-age.util.ts:14`). Status values:
  `Not Required`, `Pending`, `In Progress`, `Passed`, `Failed`, `Expired`
  (`user-management/entities/verification-status.entity.ts:12`).
- **Price** (`safety-verification/background-check-pricing.service.ts:30`). From application settings,
  1999 cents by default; a promo price applies when `background_check_promo_enabled` is `true`. It is
  paid through Stripe Checkout and confirmed by the Stripe webhook once the session is paid (or a
  promotion code covered it); a delayed payment is confirmed by `checkout.session.async_payment_succeeded`.
- **Certn webhook.** When `CERTN_WEBHOOK_SECRET` is set, the `Certn-Signature` header
  (`t=<seconds>,v1=<hex>`) must hold an HMAC-SHA256 of `<t>.<raw body>` made with that secret and be
  under five minutes old. Signing is switched on in Certn's partner settings. Without a secret,
  production rejects the call and other environments accept it unsigned
  (`safety-verification/certn-webhook.controller.ts:43`).
- An admin can set the status by hand (`user-management/admin/admin.controller.ts:222`).
- **Guardian consent** exists for welpers under 18: link valid 72 hours, 3 resends per hour; a revoked
  consent makes the profile private again (`safety-verification/guardian-consent.service.ts:27`,
  `:384`). Signup refuses under-18 users, so no new account reaches this flow.

## content-management

- **Two category levels.** The level is derived from the parent
  (`content-management/categories/categories.service.ts:63`). A category with subcategories cannot be
  deleted (`:145`). Jobs must use a level-2 category.
- **Level-1 categories** (`apps/bff/src/database/seeds/service-category-taxonomy.ts:11`): Care,
  Pet Care, Learning & Lessons, Exterior Maintenance, Health & Wellness, Events & Hospitality,
  Home Cleaning, Home Help.
- Subcategories removed from the taxonomy have their offerings moved to a named replacement (`:122`).
- Booking questions are attached per service category
  (`content-management/service-questions/service-questions.service.ts:54`); answers are validated when
  a booking is created (`booking/booking.service.ts:156`).

## geocode

- Google Geocoding API; the two lookup endpoints are public (`geocode/geocode.controller.ts:21`, `:30`).
- Results are cached in memory: reverse 24 hours, forward 7 days, 1000 entries
  (`geocode/google-maps-geocode.service.ts:26`). The limiter allows 10 concurrent calls and 100 ms
  between calls, per process, not shared between instances (`geocode/rate-limiter.service.ts:24`).
