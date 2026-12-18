import { ConfigService } from '@nestjs/config';
import { payoutBankAccount, StripeConnectService } from './stripe-connect.service';
import { createStripeClient } from './stripe-client';

jest.mock('./stripe-client', () => ({ createStripeClient: jest.fn() }));

describe('Stripe Connect payout readiness', () => {
  it('blocks an errored default CAD bank until it is replaced, even if Stripe still enables payouts', async () => {
    const service = new StripeConnectService(
      new ConfigService({ STRIPE_SECRET_KEY: 'sk_test_example' }), {} as never, {} as never,
    );
    const failed = {
      object: 'bank_account', currency: 'cad', last4: '1113', default_for_currency: true, status: 'errored',
    };
    const replacement = { ...failed, last4: '6789', status: 'new' };
    const account = { payouts_enabled: true, charges_enabled: true, details_submitted: true };
    const retrieve = jest.fn()
      .mockResolvedValueOnce({ ...account, external_accounts: { data: [failed] } })
      .mockResolvedValueOnce({
        ...account,
        external_accounts: { data: [{ ...failed, default_for_currency: false }, { ...failed, currency: 'usd' }, replacement] },
      });
    (createStripeClient as jest.Mock).mockReturnValue({ accounts: { retrieve } });

    await expect(service.getAccountStatus('acct_test')).resolves.toMatchObject({
      onboardingComplete: true, payoutsEnabled: false,
    });
    await expect(service.getAccountStatus('acct_test')).resolves.toMatchObject({ payoutsEnabled: true });
  });
});

describe('payoutBankAccount', () => {
  it('picks the default bank account and ignores cards', () => {
    expect(
      payoutBankAccount([
        { object: 'card', last4: '4242' },
        { object: 'bank_account', bank_name: 'TD', last4: '1111' },
        { object: 'bank_account', bank_name: ' RBC ', last4: '6789', default_for_currency: true },
      ]),
    ).toEqual({ bankName: 'RBC', last4: '6789' });
  });

  it('is null without a bank account', () => {
    expect(payoutBankAccount(undefined)).toBeNull();
    expect(payoutBankAccount([{ object: 'card', last4: '4242' }])).toBeNull();
  });
});
