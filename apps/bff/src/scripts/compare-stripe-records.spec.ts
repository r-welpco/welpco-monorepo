import type Stripe from 'stripe';
import { compareStripeRecords } from './compare-stripe-records';

const capture = { id: 'pi_test', currency: 'cad', status: 'captured', captured: 2070, refunded: 500, confirmed: 500 };
const transfer = { id: 'tr_test', amount: 2000, total: 2000, reversed: 300, destination: 'acct_test' };

function stripeStub() {
  return {
    paymentIntents: {
      retrieve: jest.fn().mockResolvedValue({
        status: 'succeeded', latest_charge: { amount_captured: 2070, amount_refunded: 500, currency: 'cad' },
      }),
    },
    transfers: {
      retrieve: jest.fn().mockResolvedValue({ amount: 2000, amount_reversed: 300, destination: 'acct_test' }),
    },
  };
}

describe('read-only Stripe audit', () => {
  it('compares the gross capture separately from refunds and transfer reversals', async () => {
    const result = await compareStripeRecords(stripeStub() as unknown as Stripe, {
      captures: [capture], transfers: [transfer],
    });
    expect(result).toEqual({ captures: 1, transfers: 1, issues: [] });
  });

  it('reports stale status, missing refund records and inconsistent transfer amounts', async () => {
    const result = await compareStripeRecords(stripeStub() as unknown as Stripe, {
      captures: [{ ...capture, status: 'authorized', confirmed: 0 }],
      transfers: [{ ...transfer, total: 2300, reversed: 0 }],
    });
    expect(result.issues.map(issue => issue.field)).toEqual(['status', 'confirmed refunds', 'ledger total', 'reversals']);
    expect(result.issues[0]).toEqual({ id: 'pi_test', field: 'status', local: 'authorized', stripe: 'succeeded' });
  });

  it('reports unavailable Stripe data and continues checking other records', async () => {
    const stripe = stripeStub();
    stripe.paymentIntents.retrieve.mockRejectedValueOnce(new Error('timeout'));
    stripe.paymentIntents.retrieve.mockResolvedValueOnce({ latest_charge: null });
    const result = await compareStripeRecords(stripe as unknown as Stripe, {
      captures: [capture, { ...capture, id: 'pi_other' }], transfers: [transfer],
    });
    expect(result.issues).toEqual([
      { id: 'pi_test', field: 'payment lookup failed' },
      { id: 'pi_other', field: 'missing charge' },
    ]);
    expect(stripe.transfers.retrieve).toHaveBeenCalledWith('tr_test');
  });
});
