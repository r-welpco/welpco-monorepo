import { scheduledTimeToUtcMs } from '../../domains/booking/booking-schedule-time';
import { DataSource } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from '../../domains/booking/entities/booking-request.entity';
import { ServiceOffering } from '../../domains/profile-management/entities/service-offering.entity';
import { UserAccount } from '../../domains/user-management/entities/user-account.entity';

export const E2E_CUSTOMER_EMAIL = 'e2e-customer@welpco.com';
export const E2E_WELPER_EMAIL = 'e2e-welper@welpco.com';
/** Marks the booking this seed owns, so it never touches any other. */
export const E2E_FIXTURE_TAG = 'e2e-fixture:in-progress-booking';

function torontoDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Data the browser e2e tests need beyond the accounts `pnpm seed:users`
 * creates: one in-progress booking between the e2e customer and the e2e
 * welper, which is what makes "Report a problem" available.
 *
 * Safe to run repeatedly: it resets its own booking to a fresh in-progress
 * state (the most recent finished time slot, no disputes) instead of adding another.
 */
export async function seedE2eFixtures(dataSource: DataSource): Promise<{ bookingId: string }> {
  const users = dataSource.getRepository(UserAccount);
  const customer = await users.findOne({ where: { email: E2E_CUSTOMER_EMAIL } });
  const welper = await users.findOne({ where: { email: E2E_WELPER_EMAIL } });
  if (!customer || !welper) {
    throw new Error(`Expected ${E2E_CUSTOMER_EMAIL} and ${E2E_WELPER_EMAIL}; run pnpm seed:users first.`);
  }
  const offering = await dataSource.getRepository(ServiceOffering).findOne({ where: { welperId: welper.id } });
  if (!offering) {
    throw new Error(`${E2E_WELPER_EMAIL} has no service offering; run pnpm seed:users first.`);
  }

  const bookings = dataSource.getRepository(BookingRequest);
  const existing = await bookings
    .createQueryBuilder('b')
    .where('b.customer_id = :customerId', { customerId: customer.id })
    .andWhere('b.welper_id = :welperId', { welperId: welper.id })
    .andWhere('b.notes = :tag', { tag: E2E_FIXTURE_TAG })
    .getOne();

  if (existing) {
    // A previous checkout can leave this test visit with a confirmed receipt.
    // Reset only the tagged booking owned by the two fixture accounts.
    await dataSource.query('DELETE FROM booking_service_receipts WHERE booking_id = $1', [existing.id]);
    await dataSource.query(
      'DELETE FROM resolutions WHERE dispute_id IN (SELECT id FROM disputes WHERE booking_id = $1)',
      [existing.id],
    );
    await dataSource.query('DELETE FROM disputes WHERE booking_id = $1', [existing.id]);
  }

  const now = new Date();
  // Keep the test check-in inside its service window even on evening CI runs.
  const today = torontoDate(now);
  const scheduledDate = now.getTime() >= scheduledTimeToUtcMs(today, '11:00:00', null, 'America/Toronto')
    ? today
    : torontoDate(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  const start = scheduledTimeToUtcMs(scheduledDate, '09:00:00', null, 'America/Toronto');
  const hourlyRate = Number(offering.hourlyRate) || 30;
  const booking = await bookings.save(
    bookings.merge(existing ?? bookings.create({ customerId: customer.id, welperId: welper.id }), {
      serviceOfferingId: offering.id,
      answers: {},
      status: BookingRequestStatus.IN_PROGRESS,
      scheduledDate,
      scheduledStartTime: '09:00:00',
      scheduledEndTime: '11:00:00',
      durationMinutes: 120,
      timezoneName: 'America/Toronto',
      hourlyRate,
      totalPrice: hourlyRate * 2,
      address: {
        line1: '123 Fixture Street',
        city: 'Toronto',
        province: 'ON',
        postalCode: 'M5V 2T6',
        country: 'CA',
      },
      notes: E2E_FIXTURE_TAG,
      acceptedAt: new Date(start - 24 * 60 * 60 * 1000),
      checkedInAt: new Date(start),
      checkedOutAt: null,
      completedAt: null,
      cancelledAt: null,
      paymentReleasedAt: null,
    }),
  );
  return { bookingId: booking.id };
}
