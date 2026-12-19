import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type Stripe from 'stripe';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { Resolution } from '../src/domains/dispute/entities/resolution.entity';
import { PaymentService } from '../src/domains/payment/payment.service';
import { StripeOperationsService } from '../src/domains/payment/stripe-operations.service';
import { WelperPayoutLedger } from '../src/domains/payment/entities/welper-payout-ledger.entity';
import { WelperPayoutLedgerStatus } from '../src/domains/payment/entities/payout-ledger-status.enum';
import { PaymentRecoveryTask } from '../src/domains/payment/entities/payment-recovery-task.entity';
import { StripeTransferState } from '../src/domains/payment/entities/stripe-transfer-state.entity';
import { BookingRefund } from '../src/domains/payment/entities/booking-refund.entity';
import { BookingRequest, BookingRequestStatus } from '../src/domains/booking/entities/booking-request.entity';
import { BookingServiceReceipt } from '../src/domains/booking/entities/booking-service-receipt.entity';
import { ServiceCategory } from '../src/domains/content-management/entities/service-category.entity';
import { CustomerProfile } from '../src/domains/profile-management/entities/customer-profile.entity';
import { ServiceOffering } from '../src/domains/profile-management/entities/service-offering.entity';
import { WelperProfile } from '../src/domains/profile-management/entities/welper-profile.entity';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * Filing and resolving a dispute against the real app and database: who may
 * do what, and what it does to the booking. Seeds its own accounts and
 * bookings and removes them afterwards.
 */
describe('Dispute flow (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const run = randomUUID().slice(0, 8);
  let customer: UserAccount;
  let welper: UserAccount;
  let admin: UserAccount;
  let categoryId: string;
  let offeringId: string;
  const bookingIds: string[] = [];
  const http = () => request(app.getHttpServer());

  async function inProgressBooking(): Promise<string> {
    const bookings = dataSource.getRepository(BookingRequest);
    const saved = await bookings.save(
      bookings.create({
        customerId: customer.id,
        welperId: welper.id,
        serviceOfferingId: offeringId,
        status: BookingRequestStatus.IN_PROGRESS,
        answers: {},
      }),
    );
    bookingIds.push(saved.id);
    return saved.id;
  }

  /** A booking the welper already closed out with a service receipt. */
  async function completedBookingWithReceipt(): Promise<string> {
    const bookings = dataSource.getRepository(BookingRequest);
    const saved = await bookings.save(
      bookings.create({
        customerId: customer.id,
        welperId: welper.id,
        serviceOfferingId: offeringId,
        status: BookingRequestStatus.COMPLETED,
        completedAt: new Date(),
        answers: {},
      }),
    );
    bookingIds.push(saved.id);
    const receipts = dataSource.getRepository(BookingServiceReceipt);
    await receipts.save(
      receipts.create({
        bookingId: saved.id,
        billingCheckInAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        billingCheckOutAt: new Date(Date.now() - 60 * 60 * 1000),
        hourlyRate: '37.50',
        subtotalCents: 3750,
        originalSubtotalCents: 3750,
        taxCents: 488,
        taxRateBps: 1300,
        totalCents: 4238,
        confirmedAt: new Date(),
      }),
    );
    return saved.id;
  }

  const bookingStatus = async (bookingId: string): Promise<string> =>
    (await http().get(`/api/bookings/${bookingId}`).set('Authorization', bearer(customer)).expect(200)).body.status;

  const fileDispute = (bookingId: string, body: Record<string, string>) =>
    http().post(`/api/bookings/${bookingId}/disputes`).set('Authorization', bearer(customer)).send(body);

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    customer = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-dp-${run}`);
    welper = await seedUser(dataSource, AccountType.WELPER, `e2e-dp-${run}`);
    admin = await seedUser(dataSource, AccountType.ADMIN, `e2e-dp-${run}`);
    const customerProfiles = dataSource.getRepository(CustomerProfile);
    await customerProfiles.save(
      customerProfiles.create({ customerId: customer.id, firstName: 'Casey', lastName: 'Customer' }),
    );
    const welperProfiles = dataSource.getRepository(WelperProfile);
    await welperProfiles.save(welperProfiles.create({ welperId: welper.id, firstName: 'Wren', lastName: 'Welper' }));
    const categories = dataSource.getRepository(ServiceCategory);
    categoryId = (await categories.save(categories.create({ name: `E2E DP ${run}`, level: 1, isActive: true }))).id;
    const offerings = dataSource.getRepository(ServiceOffering);
    offeringId = (
      await offerings.save(
        offerings.create({
          welperId: welper.id,
          serviceCategoryId: categoryId,
          subcategoryIds: [],
          serviceDescription: 'e2e dispute flow offering',
          hourlyRate: 30,
          experienceYears: 1,
          active: true,
        }),
      )
    ).id;
  }, 30000);

  afterAll(async () => {
    try {
      if (!dataSource?.isInitialized) return;
      if (bookingIds.length) {
        await dataSource.query(
          'DELETE FROM resolutions WHERE dispute_id IN (SELECT id FROM disputes WHERE booking_id = ANY($1))',
          [bookingIds],
        );
        await dataSource.query('DELETE FROM disputes WHERE booking_id = ANY($1)', [bookingIds]);
        await dataSource.query('DELETE FROM booking_service_receipts WHERE booking_id = ANY($1)', [bookingIds]);
        await dataSource.getRepository(BookingRequest).delete(bookingIds);
      }
      if (offeringId) await dataSource.getRepository(ServiceOffering).delete(offeringId);
      if (categoryId) await dataSource.getRepository(ServiceCategory).delete(categoryId);
      const userIds = [customer, welper, admin].filter(Boolean).map((u) => u.id);
      if (userIds.length) {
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

  it('opens a dispute and stops the welper from checking out the booking', async () => {
    const bookingId = await inProgressBooking();

    const dispute = await fileDispute(bookingId, {
      subject: 'Quality issue after visit',
      category: 'quality',
      description: 'Service did not meet expectations',
    }).expect(201);
    expect(dispute.body.status).toBe('open');

    const booking = await http().get(`/api/bookings/${bookingId}`).set('Authorization', bearer(customer)).expect(200);
    expect(booking.body.status).toBe('disputed');

    // A disputed booking is closed by a support resolution, not by the welper.
    await http().patch(`/api/bookings/${bookingId}/check-out`).set('Authorization', bearer(welper)).expect(400);
  });

  it('lets only an admin resolve a dispute; a mid-service booking goes back to in progress', async () => {
    const bookingId = await inProgressBooking();
    const dispute = await fileDispute(bookingId, {
      subject: 'Billing disagreement',
      category: 'overcharge',
      description: 'Charged more than quoted',
    }).expect(201);
    const resolve = (user: UserAccount) =>
      http()
        .post(`/api/disputes/${dispute.body.id}/resolution`)
        .set('Authorization', bearer(user))
        .send({ resolutionType: 'no_action' });

    await resolve(customer).expect(403);
    await resolve(welper).expect(403);

    const path = '/api/disputes/' + dispute.body.id;
    const { body: current } = await http().get(path).set('Authorization', bearer(admin)).expect(200);
    await http().post(path + '/resolution').set('Authorization', bearer(admin)).send({
      resolutionType: 'no_action', expectedUpdatedAt: '2000-01-01T00:00:00.000Z',
    }).expect(409);
    const resolution = await http().post(path + '/resolution').set('Authorization', bearer(admin)).send({
      resolutionType: 'no_action', expectedUpdatedAt: current.updatedAt, expectedBookingStatus: current.bookingStatus,
    }).expect(201);
    expect(resolution.body.bookingId).toBe(bookingId);
    // No receipt was submitted before the report, so "completed" would leave
    // nothing to charge and nothing to pay out. The welper gets the booking back.
    expect(resolution.body.bookingStatus).toBe('in_progress');
    const audit = await http().get('/api/admin/audit-logs').query({ disputeId: dispute.body.id })
      .set('Authorization', bearer(admin)).expect(200);
    expect(audit.body.data).toEqual([expect.objectContaining({
      action: 'dispute.resolution', actorUserId: admin.id,
      metadata: expect.objectContaining({ disputeId: dispute.body.id, bookingId }),
    })]);
    expect(await bookingStatus(bookingId)).toBe('in_progress');

    // The welper is past the "disputed" gate again: check-out now fails only
    // because this seeded booking has no hourly rate to bill.
    const checkOut = await http()
      .patch(`/api/bookings/${bookingId}/check-out`)
      .set('Authorization', bearer(welper))
      .expect(400);
    expect(String(checkOut.body.message)).toMatch(/hourly rate/i);
  });

  it('returns a mid-service booking to in progress when the filer withdraws the report', async () => {
    const bookingId = await inProgressBooking();
    const dispute = await fileDispute(bookingId, {
      subject: 'Reported by mistake',
      category: 'other',
      description: 'Withdrawn a moment later',
    }).expect(201);
    expect(await bookingStatus(bookingId)).toBe('disputed');

    // Only the filer may withdraw.
    await http().delete(`/api/disputes/${dispute.body.id}`).set('Authorization', bearer(welper)).expect(403);
    const withdrawn = await http()
      .delete(`/api/disputes/${dispute.body.id}`)
      .set('Authorization', bearer(customer))
      .expect(200);
    expect(withdrawn.body.status).toBe('withdrawn');

    expect(await bookingStatus(bookingId)).toBe('in_progress');
  });

  it('lets the other person answer once while the report is open, and shows the answer to both and to the admin', async () => {
    const outsider = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-dp-${run}`);
    const bookingId = await inProgressBooking();
    const filed = await fileDispute(bookingId, { subject: 'Left early', category: 'quality' }).expect(201);
    const answer = (user: UserAccount, body: Record<string, unknown>) =>
      http().post(`/api/disputes/${filed.body.id}/response`).set('Authorization', bearer(user)).send(body);
    const message = 'I stayed the full two hours; the check-in shows it.';

    // Not the reporter, not a stranger, not an admin.
    await answer(customer, { message }).expect(403);
    await answer(outsider, { message }).expect(403);
    await answer(admin, { message }).expect(403);
    await answer(welper, { message: 'too short' }).expect(400);
    // An attachment has to be one the answering person uploaded.
    await answer(welper, { message, evidence: [{ type: 'file', key: `disputes/${customer.id}/x.png` }] }).expect(400);

    const sent = await answer(welper, {
      message: `  ${message}  `,
      evidence: [{ type: 'file', key: `disputes/${welper.id}/${randomUUID()}.png` }],
    }).expect(200);
    expect(sent.body.response).toMatchObject({ message, respondedAt: expect.any(String) });
    expect(sent.body.response.evidence).toHaveLength(1);

    const again = await answer(welper, { message }).expect(409);
    expect(again.body.code).toBe('DISPUTE_ALREADY_ANSWERED');

    for (const reader of [customer, admin]) {
      const seen = await http().get(`/api/disputes/${filed.body.id}`).set('Authorization', bearer(reader)).expect(200);
      expect(seen.body.response.message).toBe(message);
    }
    // The report itself is untouched: still open, still the reporter's text.
    expect(sent.body).toMatchObject({ status: 'open', subject: 'Left early', filerId: customer.id });

    await dataSource.getRepository(UserAccount).delete({ id: outsider.id });
  });

  it('refuses an answer once the report is closed', async () => {
    const bookingId = await inProgressBooking();
    const filed = await fileDispute(bookingId, { subject: 'Changed my mind', category: 'other' }).expect(201);
    await http().delete(`/api/disputes/${filed.body.id}`).set('Authorization', bearer(customer)).expect(200);

    const late = await http()
      .post(`/api/disputes/${filed.body.id}/response`)
      .set('Authorization', bearer(welper))
      .send({ message: 'Here is what happened on my side.' })
      .expect(409);
    expect(late.body.code).toBe('DISPUTE_NOT_OPEN');
  });

  it('keeps a booking that already has a receipt completed after the report is resolved', async () => {
    const bookingId = await completedBookingWithReceipt();
    const dispute = await fileDispute(bookingId, {
      subject: 'Not happy with the result',
      category: 'quality',
      description: 'Reported after the receipt',
    }).expect(201);
    expect(await bookingStatus(bookingId)).toBe('disputed');

    const resolution = await http()
      .post(`/api/disputes/${dispute.body.id}/resolution`)
      .set('Authorization', bearer(admin))
      .send({ resolutionType: 'no_action' })
      .expect(201);
    expect(resolution.body.bookingStatus).toBe('completed');
    // No payment was captured for this seeded booking, so it stays completed.
    expect(await bookingStatus(bookingId)).toBe('completed');
  });

  it('applies concurrent transfer reversals once even if creation arrives late', async () => {
    const bookingId = await completedBookingWithReceipt();
    const dispute = await fileDispute(bookingId, { subject: 'Partial refund', category: 'quality' }).expect(201);
    const resolution = await dataSource.getRepository(Resolution).save({
      disputeId: dispute.body.id,
      resolutionType: 'partial_refund',
      refundAmount: 5,
    });
    const operations = app.get(StripeOperationsService);
    const tasks = dataSource.getRepository(PaymentRecoveryTask);
    const states = dataSource.getRepository(StripeTransferState);
    const stripeTransferId = `tr_e2e_${run}`;
    const task = await tasks.save({
      bookingId,
      resolutionId: resolution.id,
      stripeTransferId,
      requiredReversalCents: 500,
      stripeDashboardUrl: 'https://example.test',
    });
    try {
      const deliver = (amount: number) => operations.syncTransfer({
        id: stripeTransferId, amount: 500, amount_reversed: amount,
      } as Stripe.Transfer);
      await Promise.all([deliver(100), deliver(200), deliver(200), deliver(0)]);
      await deliver(100);
      expect(await states.findOneByOrFail({ stripeTransferId })).toMatchObject({ amountReversedCents: 200 });
      expect(await tasks.findOneByOrFail({ id: task.id })).toMatchObject({ status: 'partial', recoveredCents: 200 });
    } finally {
      await tasks.delete(task.id);
      await states.delete({ stripeTransferId });
    }
  });

  async function checkCancellationPrivacy(bookingId: string, disputeId: string, notes: string) {
    const read = (user: UserAccount, path: string) => http().get('/api/' + path).set('Authorization', bearer(user)).expect(200);
    const record = await read(admin, 'disputes/' + disputeId);
    expect(record.body.resolution.notes).toBe(notes);
    for (const user of [customer, welper]) {
      const booking = await read(user, 'bookings/' + bookingId);
      expect(booking.body.cancellationReason).toBe('Resolved as cancelled (dispute)');
      expect(booking.text).not.toContain(notes);
      expect((await read(user, 'disputes/' + disputeId)).text).not.toContain(notes);
    }
  }

  it.each([4500, 6000])('records one concurrent decision and checks refund confirmation at %i cents', async amountCents => {
    const bookingId = await inProgressBooking();
    const dispute = await fileDispute(bookingId, {
      subject: 'Refund review', category: 'other', description: 'Service was not delivered',
    }).expect(201);
    const path = '/api/disputes/' + dispute.body.id;
    const payment = app.get(PaymentService);
    const preview = jest.spyOn(payment, 'getRefundPreview').mockResolvedValue({ refundableCents: 8500, currency: 'CAD' });
    const snapshot = jest.spyOn(payment, 'getRefundDecisionSnapshot').mockResolvedValue({
      capturedTotalCents: 10500, refundedBaselineCents: 2000, additionalRefundTargetCents: 2500,
      currency: 'cad', allocation: [],
    });
    const notes = 'staff-only-' + run;
    try {
      await http().get(path + '/refund-preview').set('Authorization', bearer(customer)).expect(403);
      await http().get(path + '/refund-preview').set('Authorization', bearer(admin)).expect(200, {
        refundableCents: 8500, currency: 'CAD',
      });
      const resolve = (amount: number) => http().post(path + '/resolution').set('Authorization', bearer(admin)).send({
        resolutionType: 'partial_refund', refundAmount: amount, expectedRefundableCents: 8500,
        expectedCurrency: 'CAD', bookingOutcome: 'cancelled', notes,
      });
      await resolve(25.001).expect(400);
      const results = await Promise.all([resolve(25), resolve(25)]);
      expect(results.map(r => r.status).sort()).toEqual([201, 400]);
      expect(snapshot).toHaveBeenCalledTimes(1);
      expect(await bookingStatus(bookingId)).toBe('disputed');
      await dataSource.getRepository(BookingRefund).save({
        bookingId, stripeRefundId: 're_' + run, stripeChargeId: 'ch_' + run,
        stripePaymentIntentId: 'pi_' + run, amountCents, status: 'succeeded',
      });
      const operations = app.get(StripeOperationsService);
      await operations.reconcileRefundWorkflow(bookingId);
      if (amountCents > 4500) {
        const refresh = jest.spyOn(payment, 'reconcileExternalRefunds')
          .mockImplementation(id => operations.reconcileRefundWorkflow(id));
        try {
          const accept = () => http().post(path + '/resolution/refund/accept-confirmed').set('Authorization', bearer(admin));
          await accept().send({}).expect(400);
          await accept().send({ expectedConfirmedCents: 3000 }).expect(409);
          expect(await bookingStatus(bookingId)).toBe('disputed');
          const amended = await accept().send({ expectedConfirmedCents: 4000 }).expect(200);
          expect(amended.body).toMatchObject({ refundTargetCents: 4000, workflowStatus: 'completed' });
          await accept().send({ expectedConfirmedCents: 4000 }).expect(409);
        } finally {
          refresh.mockRestore();
        }
      }
      expect(await bookingStatus(bookingId)).toBe('cancelled');
      await checkCancellationPrivacy(bookingId, dispute.body.id, notes);
    } finally {
      preview.mockRestore();
      snapshot.mockRestore();
      await dataSource.getRepository(BookingRefund).delete({ bookingId });
    }
  });

  it('keeps a partially recovered transfer open until the amended amount is covered', async () => {
    const bookingId = await completedBookingWithReceipt();
    const { body } = await fileDispute(bookingId, { subject: 'Refund correction', category: 'quality' }).expect(201);
    const path = '/api/disputes/' + body.id + '/resolution';
    const payment = app.get(PaymentService);
    const operations = app.get(StripeOperationsService);
    const snapshot = jest.spyOn(payment, 'getRefundDecisionSnapshot').mockResolvedValue({
      capturedTotalCents: 10000, refundedBaselineCents: 0, additionalRefundTargetCents: 2000,
      currency: 'cad', allocation: [],
    });
    const refresh = jest.spyOn(payment, 'reconcileExternalRefunds').mockImplementation(id => operations.reconcileRefundWorkflow(id));
    const stripeTransferId = 'tr_amended_' + run;
    const tasks = dataSource.getRepository(PaymentRecoveryTask);
    const reverse = (amount: number) => operations.syncTransfer({
      id: stripeTransferId, amount: 8000, amount_reversed: amount,
    } as Stripe.Transfer);
    try {
      await http().post(path).set('Authorization', bearer(admin)).send({
        resolutionType: 'partial_refund', refundAmount: 20, expectedRefundableCents: 10000,
        expectedCurrency: 'CAD', bookingOutcome: 'cancelled', notes: 'Refund correction',
      }).expect(201);
      await dataSource.getRepository(WelperPayoutLedger).save({
        bookingId, customerId: customer.id, welperId: welper.id, paymentReleasedAt: new Date(),
        customerSubtotalCents: 10000, customerTaxCents: 0, customerTotalCents: 10000,
        welperGrossCents: 8000, welperNetCents: 8000, platformGrossCents: 2000,
        status: WelperPayoutLedgerStatus.TRANSFERRED, stripeTransferId,
      });
      const refund = (n: number) => dataSource.getRepository(BookingRefund).save({
        bookingId, stripeRefundId: 're_amend_' + n + run, stripeChargeId: 'ch_' + run,
        stripePaymentIntentId: 'pi_' + run, amountCents: 2000, status: 'succeeded',
      });
      await refund(1);
      await operations.reconcileRefundWorkflow(bookingId);
      const original = await tasks.findOneByOrFail({ bookingId });
      expect(original.requiredReversalCents).toBe(1600);
      await reverse(600);
      await refund(2);
      await http().post(path + '/refund/accept-confirmed').set('Authorization', bearer(admin))
        .send({ expectedConfirmedCents: 4000 }).expect(200);
      expect(await tasks.findBy({ bookingId })).toMatchObject([
        { id: original.id, requiredReversalCents: 3200, recoveredCents: 600, status: 'partial' },
      ]);
      await reverse(1600);
      await reverse(1600);
      expect(await bookingStatus(bookingId)).toBe('disputed');
      await reverse(3200);
      expect(await bookingStatus(bookingId)).toBe('cancelled');
    } finally {
      snapshot.mockRestore();
      refresh.mockRestore();
      await tasks.delete({ bookingId });
      await dataSource.getRepository(StripeTransferState).delete({ stripeTransferId });
      await dataSource.getRepository(BookingRefund).delete({ bookingId });
      await dataSource.getRepository(WelperPayoutLedger).delete({ bookingId });
    }
  });

  it('cancels the booking when the admin resolves the report as cancelled', async () => {
    const bookingId = await inProgressBooking();
    const dispute = await fileDispute(bookingId, {
      subject: 'Welper left early',
      category: 'other',
      description: 'Service was not delivered',
    }).expect(201);

    const resolution = await http()
      .post(`/api/disputes/${dispute.body.id}/resolution`)
      .set('Authorization', bearer(admin))
      .send({ resolutionType: 'no_action', bookingOutcome: 'cancelled', notes: 'private-' + run })
      .expect(201);
    expect(resolution.body.bookingStatus).toBe('cancelled');
    expect(await bookingStatus(bookingId)).toBe('cancelled');
    await checkCancellationPrivacy(bookingId, dispute.body.id, 'private-' + run);
  });
});
