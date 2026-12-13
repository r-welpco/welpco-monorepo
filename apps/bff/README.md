# @welpco/bff

Backend API (NestJS, TypeORM, Postgres, Stripe). Runs on http://localhost:3000 with the global
prefix `/api`; Swagger is at `/api/docs`.

```bash
pnpm --filter @welpco/bff dev      # needs the local Postgres: `pnpm dev:docker`
```

- Working notes for this app: [CLAUDE.md](CLAUDE.md)
- Setup, migrations, seeds and tests: [documentation/development.md](../../documentation/development.md)
- Structure and authentication: [documentation/architecture.md](../../documentation/architecture.md)
- Booking, payment, payout and dispute rules: [documentation/domains/money.md](../../documentation/domains/money.md)
- Other domain rules: [documentation/domains/other.md](../../documentation/domains/other.md)
- Deployment and the payout runbook: [documentation/operations.md](../../documentation/operations.md)
