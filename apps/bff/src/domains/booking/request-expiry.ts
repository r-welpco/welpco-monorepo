import { BookingRequestStatus, type BookingRequest } from './entities/booking-request.entity';

// A Welper who started accepting on time keeps the slot during payment preparation.
export function requestExpired(booking: BookingRequest, now = Date.now()): boolean {
  return booking.status === BookingRequestStatus.PENDING && !!booking.requestExpiresAt &&
    booking.requestExpiresAt.getTime() <= now && (booking.paymentAuthorizationLeaseUntil?.getTime() ?? 0) <= now;
}

export function stillBusy(alias: string): string {
  return `(${alias}.status <> 'pending' OR ${alias}.request_expires_at IS NULL OR
    ${alias}.request_expires_at > CURRENT_TIMESTAMP OR ${alias}.payment_authorization_lease_until > CURRENT_TIMESTAMP)`;
}
