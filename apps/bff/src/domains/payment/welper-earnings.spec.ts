import { WelperPayoutLedgerStatus as S } from './entities/payout-ledger-status.enum';
import { expectedPayoutDate, summarizeWelperEarnings, toWelperEarningStatus, type WelperEarningLine } from './welper-earnings';

// Wednesday 2 December 2026, noon in Toronto. The next payout Monday is 7 December.
const NOW = new Date('2026-12-02T17:00:00.000Z');

const line = (over: Partial<WelperEarningLine>): WelperEarningLine => ({
  status: S.PENDING,
  welperNetCents: 10_000,
  paymentReleasedAt: new Date('2026-11-30T15:00:00.000Z'),
  batchPayoutDate: null,
  ...over,
});

describe('welper earnings', () => {
  it('maps ledger statuses to what the Welper sees', () => {
    expect(toWelperEarningStatus(S.TRANSFERRED)).toBe('paid');
    expect(toWelperEarningStatus(S.SCHEDULED)).toBe('scheduled');
    expect(toWelperEarningStatus(S.PENDING)).toBe('pending');
    expect(toWelperEarningStatus(S.FAILED)).toBe('delayed');
    expect(toWelperEarningStatus(S.EXCLUDED)).toBe('on_hold');
  });

  it('expects a pending row on the next Monday', () => {
    expect(expectedPayoutDate(line({}), NOW)).toBe('2026-12-07');
  });

  it('pushes a row still inside the 24-hour hold on payout day to the Monday after', () => {
    const monday = new Date('2026-12-07T15:00:00.000Z');
    const released = new Date('2026-12-07T14:00:00.000Z');
    expect(expectedPayoutDate(line({ paymentReleasedAt: released }), monday)).toBe('2026-12-14');
  });

  it('uses the batch date for a scheduled row, or the next Monday once that date has passed', () => {
    expect(expectedPayoutDate(line({ status: S.SCHEDULED, batchPayoutDate: '2026-12-07' }), NOW)).toBe('2026-12-07');
    expect(expectedPayoutDate(line({ status: S.SCHEDULED, batchPayoutDate: '2026-11-30' }), NOW)).toBe('2026-12-07');
  });

  it('has no expected date for paid or on-hold rows', () => {
    expect(expectedPayoutDate(line({ status: S.TRANSFERRED }), NOW)).toBeNull();
    expect(expectedPayoutDate(line({ status: S.EXCLUDED }), NOW)).toBeNull();
  });

  it('totals paid, upcoming and on-hold money and picks the next payout', () => {
    const summary = summarizeWelperEarnings(
      [
        line({ status: S.TRANSFERRED, welperNetCents: 5_000 }),
        line({ welperNetCents: 4_000 }),
        line({ status: S.SCHEDULED, batchPayoutDate: '2026-12-07', welperNetCents: 3_000 }),
        line({ status: S.FAILED, welperNetCents: 2_000 }),
        line({ status: S.EXCLUDED, welperNetCents: 1_000 }),
        line({ status: S.EXCLUDED, welperNetCents: -500 }),
      ],
      NOW,
    );
    expect(summary).toEqual({
      paidCents: 5_000,
      upcomingCents: 9_000,
      onHoldCents: 1_000,
      nextPayoutDate: '2026-12-07',
      nextPayoutCents: 9_000,
    });
  });

  it('reports nothing upcoming for an empty ledger', () => {
    expect(summarizeWelperEarnings([], NOW)).toEqual({
      paidCents: 0,
      upcomingCents: 0,
      onHoldCents: 0,
      nextPayoutDate: null,
      nextPayoutCents: 0,
    });
  });
});
