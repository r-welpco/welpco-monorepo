import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from '../src/domains/booking/entities/booking-request.entity';
import { ServiceCategory } from '../src/domains/content-management/entities/service-category.entity';
import { PayoutBatch } from '../src/domains/payment/entities/payout-batch.entity';
import { PayoutBatchStatus, WelperPayoutLedgerStatus } from '../src/domains/payment/entities/payout-ledger-status.enum';
import { WelperPayoutLedger } from '../src/domains/payment/entities/welper-payout-ledger.entity';
import { PayoutBatchService } from '../src/domains/payment/payout-batch.service';
import { getUpcomingPayoutDate } from '../src/domains/payment/payout-eligibility';
import { WelperPayoutLedgerService } from '../src/domains/payment/welper-payout-ledger.service';
import { CustomerProfile } from '../src/domains/profile-management/entities/customer-profile.entity';
import { ServiceOffering } from '../src/domains/profile-management/entities/service-offering.entity';
import { WelperProfile } from '../src/domains/profile-management/entities/welper-profile.entity';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { E2E_STRIPE_CONNECT_ACCOUNT_PREFIX } from '../src/common/signup-e2e-bypass';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * The welper's share of a late cancellation fee, against the real database:
 * the payout line is created, counts as payable, and is transferred. A
 * cancelled booking without a captured fee is never paid. Stripe is a stub.
 */
describe('Late cancellation fee payout (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const run = randomUUID().slice(0, 8);
  let customer: UserAccount;
  let welper: UserAccount;
  let admin: UserAccount;
  let categoryId: string;
  let offeringId: string;
  const bookingIds: string[] = [];
  const batchIds: string[] = [];
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const http = () => request(app.getHttpServer());

  async function cancelledBooking(cancellationFeeCents: number): Promise<BookingRequest> {
    const bookings = dataSource.getRepository(BookingRequest);
    const saved = await bookings.save(
      bookings.create({
        customerId: customer.id,
        welperId: welper.id,
        serviceOfferingId: offeringId,
        status: BookingRequestStatus.CANCELLED,
        cancellationSource: 'customer',
        cancelledAt: threeDaysAgo,
        cancellationFeeCents,
        answers: {},
      }),
    );
    bookingIds.push(saved.id);
    return saved;
  }

  const feeLine = (booking: BookingRequest) =>
    app.get(WelperPayoutLedgerService).upsertLedgerForLateCancellationFee(booking, {
      subtotalCents: 5000,
      taxCents: 650,
      totalCents: 5650,
      capturedAt: threeDaysAgo,
    });

  /** A payout line on a cancelled booking that never had a fee captured. */
  async function strayLine(booking: BookingRequest): Promise<WelperPayoutLedger> {
    const ledger = dataSource.getRepository(WelperPayoutLedger);
    return ledger.save(
      ledger.create({
        bookingId: booking.id,
        welperId: welper.id,
        customerId: customer.id,
        paymentReleasedAt: threeDaysAgo,
        customerSubtotalCents: 5000,
        customerTaxCents: 650,
        customerTotalCents: 5650,
        welperGrossCents: 4000,
        welperNetCents: 4000,
        platformGrossCents: 1000,
        stripeFeeCents: 0,
        status: WelperPayoutLedgerStatus.PENDING,
      }),
    );
  }

  /** Put one line into a batch that an interrupted run left in `executing`, then resume it. */
  async function payThroughBatch(line: WelperPayoutLedger) {
    const batches = dataSource.getRepository(PayoutBatch);
    const batch = await batches.save(
      batches.create({
        payoutDate: `2001-02-${String(batchIds.length + 1).padStart(2, '0')}`,
        status: PayoutBatchStatus.EXECUTING,
        approvedBy: admin.id,
        approvedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      }),
    );
    batchIds.push(batch.id);
    await dataSource
      .getRepository(WelperPayoutLedger)
      .update(line.id, { status: WelperPayoutLedgerStatus.SCHEDULED, payoutBatchId: batch.id });
    await dataSource.query(`UPDATE payout_batches SET updated_at = now() - interval '30 minutes' WHERE id = $1`, [
      batch.id,
    ]);
    const resumed = await http()
      .post(`/api/admin/payouts/batches/${batch.id}/resume`)
      .set('Authorization', bearer(admin))
      .expect(200);
    return { batchId: batch.id, status: resumed.body.status as string };
  }

  const eligibleBookingIds = async (): Promise<string[]> => {
    const service = app.get(PayoutBatchService) as unknown as {
      findEligiblePendingLines: (payoutDate: string) => Promise<WelperPayoutLedger[]>;
    };
    return (await service.findEligiblePendingLines(getUpcomingPayoutDate())).map((line) => line.bookingId);
  };

  const reloadLine = (id: string) => dataSource.getRepository(WelperPayoutLedger).findOneByOrFail({ id });

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    customer = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-lf-${run}`);
    welper = await seedUser(dataSource, AccountType.WELPER, `e2e-lf-${run}`);
    admin = await seedUser(dataSource, AccountType.ADMIN, `e2e-lf-${run}`);
    const customerProfiles = dataSource.getRepository(CustomerProfile);
    await customerProfiles.save(
      customerProfiles.create({ customerId: customer.id, firstName: 'Casey', lastName: 'Customer' }),
    );
    const welperProfiles = dataSource.getRepository(WelperProfile);
    await welperProfiles.save(
      welperProfiles.create({
        welperId: welper.id,
        firstName: 'Wren',
        lastName: 'Welper',
        stripeConnectAccountId: `${E2E_STRIPE_CONNECT_ACCOUNT_PREFIX}${welper.id}`,
      }),
    );
    const categories = dataSource.getRepository(ServiceCategory);
    categoryId = (await categories.save(categories.create({ name: `E2E LF ${run}`, level: 1, isActive: true }))).id;
    const offerings = dataSource.getRepository(ServiceOffering);
    offeringId = (
      await offerings.save(
        offerings.create({
          welperId: welper.id,
          serviceCategoryId: categoryId,
          subcategoryIds: [],
          serviceDescription: 'e2e late fee offering',
          hourlyRate: 40,
          experienceYears: 1,
          active: true,
        }),
      )
    ).id;
    // No call leaves the machine: e2e Connect accounts get a local transfer id.
    (app.get(PayoutBatchService) as unknown as { stripe: unknown }).stripe = {
      transfers: { create: jest.fn(), list: () => (async function* () {})() },
    };
  }, 30000);

  afterAll(async () => {
    try {
      if (!dataSource?.isInitialized) return;
      const userIds = [customer, welper, admin].filter(Boolean).map((u) => u.id);
      if (bookingIds.length) {
        await dataSource.query('DELETE FROM welper_payout_ledger WHERE booking_id = ANY($1)', [bookingIds]);
      }
      if (batchIds.length) {
        await dataSource.query('DELETE FROM stripe_transfer_states WHERE payout_batch_id = ANY($1)', [batchIds]);
        await dataSource.query('DELETE FROM payout_batches WHERE id = ANY($1)', [batchIds]);
      }
      if (bookingIds.length) await dataSource.getRepository(BookingRequest).delete(bookingIds);
      if (offeringId) await dataSource.getRepository(ServiceOffering).delete(offeringId);
      if (categoryId) await dataSource.getRepository(ServiceCategory).delete(categoryId);
      if (userIds.length) {
        await dataSource.query('DELETE FROM admin_audit_logs WHERE actor_user_id = ANY($1)', [userIds]);
        await dataSource.getRepository(WelperProfile).delete({ welperId: In(userIds) });
        await dataSource.getRepository(CustomerProfile).delete({ customerId: In(userIds) });
        await dataSource.query('DELETE FROM notifications WHERE user_id = ANY($1)', [userIds]);
        await dataSource.getRepository(UserAccount).delete(userIds);
      }
    } finally {
      await app?.close();
    }
  });

  it('creates a payable line for a captured late fee and pays the welper their hour', async () => {
    const booking = await cancelledBooking(5650);

    // Supply the confirmed processing fee without requiring a Stripe key.
    jest.spyOn(app.get(WelperPayoutLedgerService), 'syncStripeFeesForBooking')
      .mockResolvedValueOnce({ totalFeeCents: 150, allSynced: true });
    const line = await feeLine(booking);
    expect(line).toEqual(
      expect.objectContaining({
        status: WelperPayoutLedgerStatus.PENDING,
        stripeFeeCents: 150,
        welperGrossCents: 4000,
        welperNetCents: 4000,
        platformGrossCents: 1000,
        customerTotalCents: 5650,
      }),
    );
    expect(await eligibleBookingIds()).toContain(booking.id);

    const paid = await payThroughBatch(line!);
    expect(paid.status).toBe('completed');
    const after = await reloadLine(line!.id);
    expect(after.status).toBe(WelperPayoutLedgerStatus.TRANSFERRED);
    expect(after.stripeTransferId).toBe(`e2e_tr_${paid.batchId}_${welper.id}`);
  });

  it('never pays a cancelled booking that has no captured fee', async () => {
    const booking = await cancelledBooking(0);
    const line = await strayLine(booking);

    expect(await eligibleBookingIds()).not.toContain(booking.id);

    const result = await payThroughBatch(line);
    expect(result.status).toBe('failed');
    const after = await reloadLine(line.id);
    expect(after.status).toBe(WelperPayoutLedgerStatus.FAILED);
    expect(after.stripeTransferId).toBeNull();
  });
});
