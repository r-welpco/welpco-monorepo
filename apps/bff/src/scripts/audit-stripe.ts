import { config } from 'dotenv';
import { Client } from 'pg';
import { postgresSslOption } from '../database/db-cli-options';
import { createStripeClient } from '../domains/payment/stripe-client';
import { compareStripeRecords, type Capture, type Transfer } from './compare-stripe-records';

// No Nest bootstrap (which starts scheduled jobs), no apply mode.
async function main() {
  // The database must be named on the command line: the env file may point at a hosted one.
  const explicit = !!process.env.DB_HOST && !!process.env.DB_DATABASE;
  config({ path: ['.env.local', '.env'], quiet: true });
  const env = process.env;
  if (!env.STRIPE_SECRET_KEY?.startsWith('sk_test_')) throw new Error('A Stripe test key is required');
  if (!explicit || !env.DB_HOST || !env.DB_DATABASE) throw new Error('Set DB_HOST and DB_DATABASE explicitly');
  const stripe = createStripeClient(env.STRIPE_SECRET_KEY);
  const db = new Client({
    host: env.DB_HOST, port: Number(env.DB_PORT ?? 5432), database: env.DB_DATABASE,
    user: env.DB_USERNAME, password: env.DB_PASSWORD, ssl: postgresSslOption(),
  });
  await db.connect();
  const snapshot = await readSnapshot(db).finally(() => db.end());
  const report = await compareStripeRecords(stripe, snapshot);
  console.log(JSON.stringify(report, null, 2));
  if (report.issues.length) process.exitCode = 2;
}

async function readSnapshot(db: Client) {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const captures = await db.query<Capture>(`
    SELECT p.stripe_payment_intent_id AS id, p.currency, p.status,
           COALESCE(p.captured_amount_cents, p.amount_cents) AS captured,
           COALESCE(p.refunded_amount_cents, 0) AS refunded,
           COALESCE((SELECT SUM(r.amount_cents) FROM booking_refunds r
                     WHERE r.stripe_payment_intent_id = p.stripe_payment_intent_id
                       AND r.status = 'succeeded'), 0)::int AS confirmed
    FROM booking_payments p WHERE p.captured_at IS NOT NULL ORDER BY p.id`);
  const transfers = await db.query<Transfer>(`
    SELECT stripe_transfer_id AS id, s.amount_cents AS amount, s.amount_reversed_cents AS reversed,
           s.destination_account_id AS destination, l.total
    FROM stripe_transfer_states s FULL JOIN (
      SELECT stripe_transfer_id, SUM(welper_net_cents)::int AS total
      FROM welper_payout_ledger WHERE stripe_transfer_id IS NOT NULL GROUP BY stripe_transfer_id
    ) l USING (stripe_transfer_id) ORDER BY stripe_transfer_id`);
  await db.query('ROLLBACK');
  return { captures: captures.rows, transfers: transfers.rows };
}

void main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
