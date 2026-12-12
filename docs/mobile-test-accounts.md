# Welpco local test accounts

These accounts are created by `pnpm seed:users` and exist only in the local
database. They are test values from `apps/bff/src/database/seeds/seed.ts`,
not real accounts. Do not create them on staging or production.

| Account | Email | Password | Use it for |
|---|---|---|---|
| Customer, setup finished | `e2e-customer@welpco.com` | `Customer123!` | Customer side of the app: search, booking, payments |
| Welper, setup finished | `e2e-welper@welpco.com` | `Welper123!` | Welper side: requests, jobs, availability, payouts |
| Customer, signup not finished | `customer@welpco.com` | `Customer123!` | Testing the sign-up steps for a customer |
| Welper, signup not finished | `welper@welpco.com` | `Welper123!` | Testing the sign-up steps for a welper |
| Admin | `admin@welpco.local` | `Admin123!` | Admin web app only, not the mobile app |

## Notes

- For the phone, start with `e2e-customer@welpco.com` and
  `e2e-welper@welpco.com`.
- Run `pnpm seed:e2e-fixtures` to give the e2e customer one in-progress
  booking with the e2e welper. That gives you something to open in Bookings,
  Jobs and chat. The script refuses any database that is not local.
- Emails the app sends locally (verification codes, reset links) appear in
  the mail catcher at http://localhost:8025.
