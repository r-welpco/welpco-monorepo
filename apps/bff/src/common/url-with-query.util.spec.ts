import { appendQuery } from './url-with-query.util';

describe('appendQuery', () => {
  it('uses & when the URL already has a query string', () => {
    expect(appendQuery('https://welpco.ca/dashboard/profile?tab=payout', { connect: 'return' })).toBe(
      'https://welpco.ca/dashboard/profile?tab=payout&connect=return',
    );
  });

  it('uses ? when the URL has no query string', () => {
    expect(appendQuery('https://welpco.ca/dashboard', { connect: 'refresh' })).toBe(
      'https://welpco.ca/dashboard?connect=refresh',
    );
  });

  it('keeps Stripe placeholders unencoded and preserves order', () => {
    expect(
      appendQuery('https://welpco.ca/fr/dashboard/profile?tab=backgroundCheck', {
        payment: 'success',
        session_id: '{CHECKOUT_SESSION_ID}',
      }),
    ).toBe('https://welpco.ca/fr/dashboard/profile?tab=backgroundCheck&payment=success&session_id={CHECKOUT_SESSION_ID}');
  });

  it('keeps a hash fragment at the end', () => {
    expect(appendQuery('https://welpco.ca/p?tab=a#top', { x: '1' })).toBe('https://welpco.ca/p?tab=a&x=1#top');
  });

  it('parses back into the expected params', () => {
    const url = new URL(appendQuery('https://welpco.ca/dashboard/profile?tab=payout', { connect: 'return' }));
    expect(url.searchParams.get('tab')).toBe('payout');
    expect(url.searchParams.get('connect')).toBe('return');
  });
});
