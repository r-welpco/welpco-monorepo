import { BookingRequestStatus, type BookingRequest } from './entities/booking-request.entity';

// A Welper who started accepting on time keeps the slot during payment preparation.
export function requestExpired(booking: BookingRequest, now = Date.now()): boolean {
  return booking.status === BookingRequestStatus.PENDING && !!booking.requestExpiresAt &&
    booking.requestExpiresAt.getTime() <= now && (booking.paymentAuthorizationLeaseUntil?.getTime() ?? 0) <= now;
}

// Keep list filters, counts and availability consistent between scheduled sweeps.
export function dueRequest(alias: string): string {
  return `(${alias}.status = 'pending' AND ${alias}.request_expires_at IS NOT NULL
    AND ${alias}.request_expires_at <= CURRENT_TIMESTAMP
    AND (${alias}.payment_authorization_lease_until IS NULL OR ${alias}.payment_authorization_lease_until <= CURRENT_TIMESTAMP))`;
}

export const listStatus = `(CASE WHEN ${dueRequest('b')} THEN 'cancelled' ELSE b.status END)`;
