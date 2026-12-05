import { payoutBankAccount } from './stripe-connect.service';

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
