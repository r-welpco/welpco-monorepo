import { WelperPayoutLedgerStatus } from './entities/payout-ledger-status.enum';
import {
  PAYOUT_HOLD_HOURS,
  formatDateInPayoutTz,
  getUpcomingPayoutDate,
  parsePayoutDate,
} from './payout-eligibility';

/** How a ledger row reads to the Welper it belongs to. */
export type WelperEarningStatus = 'paid' | 'scheduled' | 'pending' | 'delayed' | 'on_hold';

export interface WelperEarningLine {
  status: WelperPayoutLedgerStatus;
  welperNetCents: number;
  paymentReleasedAt: Date;
  /** Payout date (YYYY-MM-DD) of the batch the row sits in, when it has one. */
  batchPayoutDate: string | null;
}

export interface WelperEarningsSummary {
  /** Already sent to the Welper's bank. */
  paidCents: number;
  /** Earned and on its way: pending, scheduled or delayed rows. */
  upcomingCents: number;
  /** Held back (open dispute and the like); not counted in `upcomingCents`. */
  onHoldCents: number;
  /** Earliest date (YYYY-MM-DD) an upcoming row is expected to be paid. Null when nothing is upcoming. */
  nextPayoutDate: string | null;
  /** Sum of the upcoming rows expected on `nextPayoutDate`. */
  nextPayoutCents: number;
}

export function toWelperEarningStatus(status: WelperPayoutLedgerStatus): WelperEarningStatus {
  switch (status) {
    case WelperPayoutLedgerStatus.TRANSFERRED:
      return 'paid';
    case WelperPayoutLedgerStatus.SCHEDULED:
      return 'scheduled';
    case WelperPayoutLedgerStatus.FAILED:
      return 'delayed';
    case WelperPayoutLedgerStatus.EXCLUDED:
      return 'on_hold';
    default:
      return 'pending';
  }
}

/**
 * Expected payout date of a row that is not paid yet. A scheduled row goes out with its batch
 * (or the next Monday when that date has passed); anything else goes out the first Monday after
 * the 24-hour hold. Null for paid and on-hold rows.
 */
export function expectedPayoutDate(line: WelperEarningLine, now: Date = new Date()): string | null {
  const status = toWelperEarningStatus(line.status);
  if (status === 'paid' || status === 'on_hold') return null;
  const upcoming = getUpcomingPayoutDate(now);
  if (status === 'scheduled' && line.batchPayoutDate) {
    const today = parsePayoutDate(formatDateInPayoutTz(now));
    return parsePayoutDate(line.batchPayoutDate).getTime() >= today.getTime() ? line.batchPayoutDate : upcoming;
  }
  const eligibleAt = new Date(line.paymentReleasedAt.getTime() + PAYOUT_HOLD_HOURS * 60 * 60 * 1000);
  return getUpcomingPayoutDate(eligibleAt.getTime() > now.getTime() ? eligibleAt : now);
}

export function summarizeWelperEarnings(lines: WelperEarningLine[], now: Date = new Date()): WelperEarningsSummary {
  let paidCents = 0;
  let upcomingCents = 0;
  let onHoldCents = 0;
  const byDate = new Map<string, number>();
  for (const line of lines) {
    const status = toWelperEarningStatus(line.status);
    const net = Math.max(0, line.welperNetCents);
    if (status === 'paid') {
      paidCents += net;
    } else if (status === 'on_hold') {
      onHoldCents += net;
    } else {
      upcomingCents += net;
      const date = expectedPayoutDate(line, now);
      if (date) byDate.set(date, (byDate.get(date) ?? 0) + net);
    }
  }
  const nextPayoutDate = [...byDate.keys()].sort()[0] ?? null;
  return {
    paidCents,
    upcomingCents,
    onHoldCents,
    nextPayoutDate,
    nextPayoutCents: nextPayoutDate ? (byDate.get(nextPayoutDate) ?? 0) : 0,
  };
}
