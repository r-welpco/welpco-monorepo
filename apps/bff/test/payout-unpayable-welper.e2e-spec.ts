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
import { PayoutMethodChoice } from '../src/domains/profile-management/entities/payout-method-choice.enum';
import { WelperProfile } from '../src/domains/profile-management/entities/welper-profile.entity';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { E2E_STRIPE_CONNECT_ACCOUNT_PREFIX } from '../src/common/signup-e2e-bypass';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * A welper whose Stripe account cannot receive payouts must not block the
 * batch: on approval the others are paid and that welper's lines go back to
 * pending for the next batch. Real database, Stripe is a stub.
 */
describe('Payout batch with an unpayable welper (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const run = randomUUID().slice(0, 8);
  let customer: UserAccount;
  let payable: UserAccount;
  let unpayable: UserAccount;
  let admin: UserAccount;
  let categoryId: string;
  const offeringIds: string[] = [];
  const bookingIds: string[] = [];
  const batchIds: string[] = [];
  const http = () => request(app.getHttpServer());
  const ledger = () => dataSource.getRepository(WelperPayoutLedger);

  /** A review batch for a past Monday holding one released booking per welper given. */
  async function reviewBatch(payoutDate: string, welpers: UserAccount[]) {
    const batches = dataSource.getRepository(PayoutBatch);
    const batch = await batches.save(batches.create({ payoutDate, status: PayoutBatchStatus.REVIEW }));
    batchIds.push(batch.id);
    const lines: Record<string, WelperPayoutLedger> = {};
    for (const welper of welpers) {
      const bookings = dataSource.getRepository(BookingRequest);
      const booking = await bookings.save(
        bookings.create({
          customerId: customer.id,
          welperId: welper.id,
          serviceOfferingId: offeringIds[0],
          status: BookingRequestStatus.PAYMENT_RELEASED,
          paymentReleasedAt: new Date('2000-12-20T15:00:00Z'),
          answers: {},
        }),
      );
      bookingIds.push(booking.id);
      lines[welper.id] = await ledger().save(
        ledger().create({
          bookingId: booking.id,
          welperId: welper.id,
          customerId: customer.id,
          paymentReleasedAt: new Date('2000-12-20T15:00:00Z'),
          customerSubtotalCents: 5000,
          customerTaxCents: 650,
          customerTotalCents: 5650,
          welperGrossCents: 4000,
          welperNetCents: 4000,
          platformGrossCents: 1000,
          stripeFeeCents: 0,
          status: WelperPayoutLedgerStatus.SCHEDULED,
          payoutBatchId: batch.id,
        }),
      );
    }
    return { batch, lines };
  }

  async function approve(batchId: string, expected: number) {
    const url = '/api/admin/payouts/batches/' + batchId;
    const { body } = await http().get(url).set('Authorization', bearer(admin)).expect(200);
    return http().post(url + '/approve').set('Authorization', bearer(admin)).send({ reviewKey: body.reviewKey }).expect(expected);
  }

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    customer = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-up-${run}`);
    payable = await seedUser(dataSource, AccountType.WELPER, `e2e-up-ok-${run}`);
    unpayable = await seedUser(dataSource, AccountType.WELPER, `e2e-up-no-${run}`);
    admin = await seedUser(dataSource, AccountType.ADMIN, `e2e-up-${run}`);
    const customerProfiles = dataSource.getRepository(CustomerProfile);
    await customerProfiles.save(
      customerProfiles.create({ customerId: customer.id, firstName: 'Casey', lastName: 'Customer' }),
    );
    const welperProfiles = dataSource.getRepository(WelperProfile);
    await welperProfiles.save([
      welperProfiles.create({
        welperId: payable.id,
        firstName: 'Paula',
        lastName: 'Payable',
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
        stripeConnectAccountId: `${E2E_STRIPE_CONNECT_ACCOUNT_PREFIX}${payable.id}`,
      }),
      // No Stripe account: the live check reports this welper as not ready.
      welperProfiles.create({
        welperId: unpayable.id,
        firstName: 'Nora',
        lastName: 'Notready',
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
      }),
    ]);
    const categories = dataSource.getRepository(ServiceCategory);
    categoryId = (await categories.save(categories.create({ name: `E2E UP ${run}`, level: 1, isActive: true }))).id;
    const offerings = dataSource.getRepository(ServiceOffering);
    offeringIds.push(
      (
        await offerings.save(
          offerings.create({
            welperId: payable.id,
            serviceCategoryId: categoryId,
            subcategoryIds: [],
            serviceDescription: 'e2e unpayable welper offering',
            hourlyRate: 40,
            experienceYears: 1,
            active: true,
          }),
        )
      ).id,
    );
    // No call leaves the machine: e2e Connect accounts get a local transfer id.
    (app.get(PayoutBatchService) as unknown as { stripe: unknown }).stripe = {
      transfers: { create: jest.fn(), list: () => (async function* () {})() },
    };
  }, 30000);

  afterAll(async () => {
    try {
      if (!dataSource?.isInitialized) return;
      const userIds = [customer, payable, unpayable, admin].filter(Boolean).map((u) => u.id);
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
      await app?.close();
    }
  });

  it('pays the payable welper and leaves the other one pending for the next batch', async () => {
    const { batch, lines } = await reviewBatch('2001-03-05', [payable, unpayable]);

    const res = await approve(batch.id, 200);

    expect(res.body.status).toBe('completed');
    expect(res.body.welperCount).toBe(1);
    expect(res.body.transferredCents).toBe(4000);
    expect(res.body.totalWelperNetCents).toBe(4000);
    expect(res.body.executionSummary.leftOut).toEqual([
      { welperId: unpayable.id, amountCents: 4000, reason: 'payouts_not_enabled' },
    ]);

    const audit = await http().get('/api/admin/audit-logs').query({ batchId: batch.id })
      .set('Authorization', bearer(admin)).expect(200);
    expect(audit.body.data).toEqual([expect.objectContaining({
      action: 'admin.payout_batch.approve', actorUserId: admin.id,
      metadata: expect.objectContaining({ batchId: batch.id, status: 'completed' }),
    })]);

    const paid = await ledger().findOneByOrFail({ id: lines[payable.id].id });
    expect(paid.status).toBe(WelperPayoutLedgerStatus.TRANSFERRED);
    expect(paid.stripeTransferId).toBe(`e2e_tr_${batch.id}_${payable.id}`);

    const waiting = await ledger().findOneByOrFail({ id: lines[unpayable.id].id });
    expect(waiting.status).toBe(WelperPayoutLedgerStatus.PENDING);
    expect(waiting.payoutBatchId).toBeNull();
    expect(waiting.stripeTransferId).toBeNull();

    // The stored totals on the batch match what was really paid.
    const stored = await dataSource.getRepository(PayoutBatch).findOneByOrFail({ id: batch.id });
    expect(stored.welperCount).toBe(1);
    expect(stored.totalWelperNetCents).toBe(4000);
  });

  it('refuses missing or stale reviews before any transfer', async () => {
    const { batch, lines } = await reviewBatch('2001-03-19', [payable]);
    const url = '/api/admin/payouts/batches/' + batch.id;
    const { body } = await http().get(url).set('Authorization', bearer(admin)).expect(200);
    await http().post(url + '/approve').set('Authorization', bearer(admin)).send({}).expect(400);
    await ledger().update(lines[payable.id].id, { welperNetCents: 3500 });
    await http().post(url + '/approve').set('Authorization', bearer(admin))
      .send({ reviewKey: body.reviewKey }).expect(409);
    expect((await ledger().findOneByOrFail({ id: lines[payable.id].id })).stripeTransferId).toBeNull();
  });

  it('refuses a batch in which nobody can be paid and changes nothing', async () => {
    const { batch, lines } = await reviewBatch('2001-03-12', [unpayable]);

    const res = await approve(batch.id, 400);
    expect(res.body.message).toMatch(/None of the 1 welper/);

    const line = await ledger().findOneByOrFail({ id: lines[unpayable.id].id });
    expect(line.status).toBe(WelperPayoutLedgerStatus.SCHEDULED);
    expect(line.payoutBatchId).toBe(batch.id);
    const stored = await dataSource.getRepository(PayoutBatch).findOneByOrFail({ id: batch.id });
    expect(stored.status).toBe(PayoutBatchStatus.REVIEW);
  });
});
