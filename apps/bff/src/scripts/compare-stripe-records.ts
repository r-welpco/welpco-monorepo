import type Stripe from 'stripe';

export type Capture = {
  id: string; currency: string; status: string; captured: number; refunded: number; confirmed: number;
};
export type Transfer = {
  id: string; amount: number | null; reversed: number | null; destination: string | null; total: number | null;
};

export async function compareStripeRecords(
  stripe: Stripe,
  snapshot: { captures: Capture[]; transfers: Transfer[] },
) {
  type Value = number | string | null;
  const issues: { id: string; field: string; local?: Value; stripe?: Value }[] = [];
  function compare(id: string, field: string, local: Value, remote: Value) {
    if (local !== remote) issues.push({ id, field, local, stripe: remote });
  }
  for (const row of snapshot.captures) {
    try {
      const intent = await stripe.paymentIntents.retrieve(row.id, { expand: ['latest_charge'] });
      const charge = intent.latest_charge;
      if (!charge || typeof charge === 'string') {
        issues.push({ id: row.id, field: 'missing charge' });
        continue;
      }
      if (intent.status !== 'succeeded' || row.status !== 'captured') {
        issues.push({ id: row.id, field: 'status', local: row.status, stripe: intent.status });
      }
      compare(row.id, 'currency', row.currency, charge.currency);
      compare(row.id, 'captured', row.captured, charge.amount_captured);
      compare(row.id, 'refunded', row.refunded, charge.amount_refunded);
      compare(row.id, 'confirmed refunds', row.confirmed, charge.amount_refunded);
    } catch {
      issues.push({ id: row.id, field: 'payment lookup failed' });
    }
  }
  for (const row of snapshot.transfers) {
    try {
      const transfer = await stripe.transfers.retrieve(row.id);
      const destination = typeof transfer.destination === 'string' ? transfer.destination : transfer.destination?.id;
      compare(row.id, 'transfer amount', row.amount, transfer.amount);
      compare(row.id, 'ledger total', row.total, transfer.amount);
      compare(row.id, 'reversals', row.reversed, transfer.amount_reversed);
      compare(row.id, 'destination', row.destination, destination ?? null);
    } catch {
      issues.push({ id: row.id, field: 'transfer lookup failed' });
    }
  }
  return { captures: snapshot.captures.length, transfers: snapshot.transfers.length, issues };
}
