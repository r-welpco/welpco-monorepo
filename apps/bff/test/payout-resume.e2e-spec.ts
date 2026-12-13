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
import { CustomerProfile } from '../src/domains/profile-management/entities/customer-profile.entity';
import { ServiceOffering } from '../src/domains/profile-management/entities/service-offering.entity';
import { WelperProfile } from '../src/domains/profile-management/entities/welper-profile.entity';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { E2E_STRIPE_CONNECT_ACCOUNT_PREFIX } from '../src/common/signup-e2e-bypass';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * Resuming a payout batch that an interrupted transfer run left in
 * `executing`, against the real app and database. Stripe is replaced by a
 * stub: the welpers use e2e Connect accounts, so no transfer is ever sent.
 */
describe('Payout batch resume (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const run = randomUUID().slice(0, 8);
  let customer: UserAccount;
  let paidWelper: UserAccount;
  let unpaidWelper: UserAccount;
  let admin: UserAccount;
  let categoryId: string;
  const offeringIds: string[] = [];
  const bookingIds: string[] = [];
  const batchIds: string[] = [];
  /** Transfers the Stripe stub reports for a batch. */
  let stripeTransfers: unknown[] = [];
  const transfersCreate = jest.fn();
  const http = () => request(app.getHttpServer());

  const resume = (batchId: string, user: UserAccount) =>
    http().post(`/api/admin/payouts/batches/${batchId}/resume`).set('Authorization', bearer(user));

  async function ledgerLine(
    batchId: string,
    welper: UserAccount,
    offeringId: string,
    transferId: string | null,
  ): Promise<WelperPayoutLedger> {
    const bookings = dataSource.getRepository(BookingRequest);
    const booking = await bookings.save(
      bookings.create({
        customerId: customer.id,
        welperId: welper.id,
        serviceOfferingId: offeringId,
        status: BookingRequestStatus.PAYMENT_RELEASED,
        answers: {},
      }),
    );
    bookingIds.push(booking.id);
    const ledger = dataSource.getRepository(WelperPayoutLedger);
    return ledger.save(
      ledger.create({
        bookingId: booking.id,
        welperId: welper.id,
        customerId: customer.id,
        paymentReleasedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
        customerSubtotalCents: 12500,
        originalSubtotalCents: 12500,
        customerTaxCents: 1625,
        customerTotalCents: 14125,
        welperGrossCents: 10000,
        welperNetCents: 10000,
        platformGrossCents: 2500,
        stripeFeeCents: 150,
        status: transferId ? WelperPayoutLedgerStatus.TRANSFERRED : WelperPayoutLedgerStatus.SCHEDULED,
        payoutBatchId: batchId,
        stripeTransferId: transferId,
        transferredAt: transferId ? new Date() : null,
      }),
    );
  }

  /** A batch stuck in `executing`: one welper paid, one not. */
  async function stuckBatch(minutesSinceProgress: number) {
    const batches = dataSource.getRepository(PayoutBatch);
    // Only one unfinished batch may exist per payout date, so each gets its own (long past) date.
    const payoutDate = `2001-01-${String(batchIds.length + 1).padStart(2, '0')}`;
    const batch = await batches.save(
      batches.create({
        payoutDate,
        status: PayoutBatchStatus.EXECUTING,
        approvedBy: admin.id,
        approvedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      }),
    );
    batchIds.push(batch.id);
    const paid = await ledgerLine(batch.id, paidWelper, offeringIds[0]!, `tr_first_run_${batch.id}`);
    const unpaid = await ledgerLine(batch.id, unpaidWelper, offeringIds[1]!, null);
    await dataSource.query(`UPDATE payout_batches SET updated_at = now() - make_interval(mins => $2) WHERE id = $1`, [
      batch.id,
      minutesSinceProgress,
    ]);
    return { batchId: batch.id, paid, unpaid };
  }

  const reloadLine = (id: string) => dataSource.getRepository(WelperPayoutLedger).findOneByOrFail({ id });
  const reloadBatch = (id: string) => dataSource.getRepository(PayoutBatch).findOneByOrFail({ id });

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    customer = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-pr-${run}`);
    paidWelper = await seedUser(dataSource, AccountType.WELPER, `e2e-pr-a-${run}`);
    unpaidWelper = await seedUser(dataSource, AccountType.WELPER, `e2e-pr-b-${run}`);
    admin = await seedUser(dataSource, AccountType.ADMIN, `e2e-pr-${run}`);
    const customerProfiles = dataSource.getRepository(CustomerProfile);
    await customerProfiles.save(
      customerProfiles.create({ customerId: customer.id, firstName: 'Casey', lastName: 'Customer' }),
    );
    const welperProfiles = dataSource.getRepository(WelperProfile);
    const categories = dataSource.getRepository(ServiceCategory);
    categoryId = (await categories.save(categories.create({ name: `E2E PR ${run}`, level: 1, isActive: true }))).id;
    const offerings = dataSource.getRepository(ServiceOffering);
    for (const welper of [paidWelper, unpaidWelper]) {
      await welperProfiles.save(
        welperProfiles.create({
          welperId: welper.id,
          firstName: 'Wren',
          lastName: 'Welper',
          stripeConnectAccountId: `${E2E_STRIPE_CONNECT_ACCOUNT_PREFIX}${welper.id}`,
        }),
      );
      const offering = await offerings.save(
        offerings.create({
          welperId: welper.id,
          serviceCategoryId: categoryId,
          subcategoryIds: [],
          serviceDescription: 'e2e payout resume offering',
          hourlyRate: 30,
          experienceYears: 1,
          active: true,
        }),
      );
      offeringIds.push(offering.id);
    }

    // No call leaves the machine: the list returns what the test sets, and a
    // create would be a bug (e2e Connect accounts get a local transfer id).
    (app.get(PayoutBatchService) as unknown as { stripe: unknown }).stripe = {
      transfers: {
        create: transfersCreate,
        list: () =>
          (async function* () {
            for (const transfer of stripeTransfers) yield transfer;
          })(),
      },
    };
  }, 30000);

  beforeEach(() => {
    stripeTransfers = [];
    transfersCreate.mockReset();
  });

  afterAll(async () => {
    try {
      if (!dataSource?.isInitialized) return;
      const userIds = [customer, paidWelper, unpaidWelper, admin].filter(Boolean).map((u) => u.id);
      if (bookingIds.length) {
        await dataSource.query('DELETE FROM welper_payout_ledger WHERE booking_id = ANY($1)', [bookingIds]);
      }
      if (batchIds.length) {
        await dataSource.query('DELETE FROM stripe_transfer_states WHERE payout_batch_id = ANY($1)', [batchIds]);
        await dataSource.query('DELETE FROM payout_batches WHERE id = ANY($1)', [batchIds]);
      }
      if (bookingIds.length) await dataSource.getRepository(BookingRequest).delete(bookingIds);
      if (offeringIds.length) await dataSource.getRepository(ServiceOffering).delete(offeringIds);
      if (categoryId) await dataSource.getRepository(ServiceCategory).delete(categoryId);
      if (userIds.length) {
        await dataSource.query('DELETE FROM admin_audit_logs WHERE actor_user_id = ANY($1)', [userIds]);
        await dataSource.getRepository(WelperProfile).delete({ welperId: In(userIds) });
        await dataSource.getRepository(CustomerProfile).delete({ customerId: In(userIds) });
        await dataSource.query('DELETE FROM notifications WHERE user_id = ANY($1)', [userIds]);
        await dataSource.getRepository(UserAccount).delete(userIds);
      }
    } finally {
      // Always close, or a failed cleanup leaves the run hanging.
      await app?.close();
    }
  });

  it('lets only an admin resume, and only once the run has stalled', async () => {
    const fresh = await stuckBatch(2);
    await resume(fresh.batchId, customer).expect(403);
    await resume(fresh.batchId, unpaidWelper).expect(403);

    const refused = await resume(fresh.batchId, admin).expect(400);
    expect(String(refused.body.message)).toMatch(/still running/i);
    expect((await reloadLine(fresh.unpaid.id)).status).toBe(WelperPayoutLedgerStatus.SCHEDULED);
    expect((await reloadBatch(fresh.batchId)).status).toBe(PayoutBatchStatus.EXECUTING);

    const review = await http()
      .get(`/api/admin/payouts/batches/${fresh.batchId}`)
      .set('Authorization', bearer(admin))
      .expect(200);
    expect(review.body.resumable).toBe(false);
  });

  it('pays the welper left unpaid, leaves the paid one alone and completes the batch', async () => {
    const { batchId, paid, unpaid } = await stuckBatch(30);
    const before = await http()
      .get(`/api/admin/payouts/batches/${batchId}`)
      .set('Authorization', bearer(admin))
      .expect(200);
    expect(before.body.status).toBe('executing');
    expect(before.body.resumable).toBe(true);

    const resumed = await resume(batchId, admin).expect(200);
    expect(resumed.body.status).toBe('completed');
    expect(resumed.body.resumable).toBe(false);

    const paidAfter = await reloadLine(paid.id);
    expect(paidAfter.stripeTransferId).toBe(`tr_first_run_${batchId}`);
    const unpaidAfter = await reloadLine(unpaid.id);
    expect(unpaidAfter.status).toBe(WelperPayoutLedgerStatus.TRANSFERRED);
    expect(unpaidAfter.stripeTransferId).toBe(`e2e_tr_${batchId}_${unpaidWelper.id}`);
    expect(transfersCreate).not.toHaveBeenCalled();

    const batch = await reloadBatch(batchId);
    expect(batch.executedAt).not.toBeNull();
    const summary = batch.executionSummary as { transfers: Array<Record<string, unknown>>; resumes: unknown[] };
    expect(summary.resumes).toEqual([expect.objectContaining({ by: admin.id })]);
    expect(summary.transfers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ welperId: paidWelper.id, transferId: `tr_first_run_${batchId}` }),
        expect.objectContaining({ welperId: unpaidWelper.id, transferId: unpaidAfter.stripeTransferId }),
      ]),
    );

    // A finished batch cannot be resumed again.
    await resume(batchId, admin).expect(400);
  });

  it('records a transfer Stripe already made instead of sending a second one', async () => {
    const { batchId, unpaid } = await stuckBatch(30);
    stripeTransfers = [
      {
        id: `tr_in_stripe_${batchId}`,
        amount: 10000,
        amount_reversed: 0,
        reversed: false,
        destination: `${E2E_STRIPE_CONNECT_ACCOUNT_PREFIX}${unpaidWelper.id}`,
        transfer_group: batchId,
        metadata: { batchId, welperId: unpaidWelper.id },
      },
    ];

    const resumed = await resume(batchId, admin).expect(200);
    expect(resumed.body.status).toBe('completed');

    const line = await reloadLine(unpaid.id);
    expect(line.status).toBe(WelperPayoutLedgerStatus.TRANSFERRED);
    expect(line.stripeTransferId).toBe(`tr_in_stripe_${batchId}`);
    expect(transfersCreate).not.toHaveBeenCalled();

    const summary = (await reloadBatch(batchId)).executionSummary as { transfers: Array<Record<string, unknown>> };
    expect(summary.transfers).toContainEqual(
      expect.objectContaining({ welperId: unpaidWelper.id, transferId: `tr_in_stripe_${batchId}`, adopted: true }),
    );
  });
});
