import { maskEmail, maskPhone } from './mask.util';

describe('mask.util', () => {
  it('keeps the first letter and the domain of an email', () => {
    expect(maskEmail('someone@example.com')).toBe('s•••@example.com');
    expect(maskEmail('not-an-email')).toBe('•••');
  });

  it('keeps the last two digits of a phone number', () => {
    expect(maskPhone('+1 (514) 555-0123')).toBe('•••23');
    expect(maskPhone('')).toBe('•••');
  });
});
