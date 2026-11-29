import { toUtcDateOnly } from './date-only.util';

describe('toUtcDateOnly', () => {
  it('reads a date-only string as UTC midnight', () => {
    expect(toUtcDateOnly('2026-03-15')?.toISOString()).toBe('2026-03-15T00:00:00.000Z');
  });

  it('keeps the calendar day written in a full timestamp', () => {
    expect(toUtcDateOnly('2026-03-15T23:30:00-05:00')?.toISOString()).toBe('2026-03-15T00:00:00.000Z');
    expect(toUtcDateOnly(' 2026-12-31T00:00:00Z ')?.toISOString()).toBe('2026-12-31T00:00:00.000Z');
  });

  it('rejects invalid dates', () => {
    expect(toUtcDateOnly('2026-02-30')).toBeNull();
    expect(toUtcDateOnly('15/03/2026')).toBeNull();
    expect(toUtcDateOnly('')).toBeNull();
  });
});
