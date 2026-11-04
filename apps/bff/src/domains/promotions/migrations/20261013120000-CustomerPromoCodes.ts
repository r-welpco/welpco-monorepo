import { MigrationInterface, QueryRunner } from "typeorm";

export class CustomerPromoCodes20261013120000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE promo_codes (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
      code varchar(32) NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_-]{3,32}$'),
      percentage integer NOT NULL CHECK (percentage BETWEEN 1 AND 99),
      usage_type varchar(32) NOT NULL CHECK (usage_type IN ('once_per_customer', 'reusable')),
      active boolean NOT NULL DEFAULT false, expires_at timestamptz, revision uuid NOT NULL
    )`);
    await q.query(`CREATE TABLE promo_redemptions (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
      promo_id uuid NOT NULL REFERENCES promo_codes(id), customer_id uuid NOT NULL REFERENCES user_accounts(id) ON DELETE CASCADE,
      booking_id uuid NOT NULL UNIQUE REFERENCES booking_requests(id) ON DELETE CASCADE,
      state varchar(16) NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved', 'redeemed', 'released'))
    )`);
    await q.query(
      "CREATE INDEX ON promo_redemptions(promo_id, customer_id, state)",
    );
    await q.query("ALTER TABLE booking_requests ADD COLUMN promo jsonb");
    for (const table of ["booking_service_receipts", "welper_payout_ledger"]) {
      await q.query(
        `ALTER TABLE ${table} ADD COLUMN original_subtotal_cents integer, ADD COLUMN discount_cents integer NOT NULL DEFAULT 0`,
      );
    }
  }
  async down(q: QueryRunner): Promise<void> {
    for (const table of ["booking_service_receipts", "welper_payout_ledger"]) {
      await q.query(
        `ALTER TABLE ${table} DROP COLUMN discount_cents, DROP COLUMN original_subtotal_cents`,
      );
    }
    await q.query("ALTER TABLE booking_requests DROP COLUMN promo");
    await q.query("DROP TABLE promo_redemptions");
    await q.query("DROP TABLE promo_codes");
  }
}
