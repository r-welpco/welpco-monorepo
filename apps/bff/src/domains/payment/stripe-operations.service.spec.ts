import { ConfigService } from '@nestjs/config';
import type Stripe from 'stripe';
import { StripeOperationsService } from './stripe-operations.service';
import { BookingRequest } from '../booking/entities/booking-request.entity';
import { BookingServiceReceipt } from '../booking/entities/booking-service-receipt.entity';
import { StripeTransferState } from './entities/stripe-transfer-state.entity';
import { BookingPayment } from './entities/booking-payment.entity';
import { PromoRedemption } from '../promotions/promo.entities';

describe('StripeOperationsService', () => {
  const bookingPaymentRepo = {
    existsBy: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(async (value) => value),
  };
  const bookingRefundRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => value),
    createQueryBuilder: jest.fn(),
  };
  const recoveryTaskRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => value),
  };
  const transferStateRepo = {
    manager: { transaction: jest.fn() },
    findOne: jest.fn(),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => value),
  };
  const bookingRepo = { findOne: jest.fn(), save: jest.fn() };
  const receiptRepo = { findOne: jest.fn(), save: jest.fn(), createQueryBuilder: jest.fn() };
  const resolutionRepo = {
    update: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(async (value) => value),
    createQueryBuilder: jest.fn(),
  };
  const disputeRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (value) => value),
  };
  const ledgerRepo = { findOne: jest.fn() };
  const ledgerService = {
    upsertLedgerForReleasedBooking: jest.fn().mockResolvedValue({ welperNetCents: 5000 }),
    applyRefundDelta: jest.fn(),
    restoreRefund: jest.fn(),
    createLedgerForPaymentReleased: jest.fn(),
    restoreAfterDisputeResolved: jest.fn(),
  };
  const notificationService = {
    emitForUser: jest.fn(),
    resolveLocaleForUser: jest.fn().mockResolvedValue('en'),
  };
  let service: StripeOperationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    transferStateRepo.manager.transaction.mockImplementation(async work => work({
      query: jest.fn(),
      findOneBy: () => transferStateRepo.findOne(),
      getRepository: (entity: unknown) => entity === StripeTransferState ? transferStateRepo : recoveryTaskRepo,
    }));
    transferStateRepo.findOne.mockResolvedValue(null);
    service = new StripeOperationsService(
      { get: jest.fn().mockReturnValue(undefined) } as unknown as ConfigService,
      bookingPaymentRepo as never,
      bookingRefundRepo as never,
      recoveryTaskRepo as never,
      transferStateRepo as never,
      bookingRepo as never,
      receiptRepo as never,
      resolutionRepo as never,
      disputeRepo as never,
      ledgerRepo as never,
      ledgerService as never,
      notificationService as never,
    );
  });

  it.each([null, 'Prior participant reason'])('keeps pending staff notes private on reconciliation (prior reason %s)', async (cancellationReason) => {
    const notes = 'private-legacy-note-929';
    const booking = { id: 'b1', customerId: 'c1', welperId: 'w1', cancellationReason };
    bookingRepo.findOne.mockResolvedValue(booking);
    disputeRepo.findOne.mockResolvedValue({ id: 'd1', bookingId: 'b1', status: 'awaiting_refund' });
    resolutionRepo.findOne.mockResolvedValue({
      id: 'r1', disputeId: 'd1', notes, pendingBookingOutcome: 'cancelled', refundTargetCents: 2500,
    });
    bookingRefundRepo.find.mockResolvedValue([{ amountCents: 2500 }]);
    ledgerRepo.findOne.mockResolvedValue(null);
    await service.reconcileRefundWorkflow('b1');
    expect(booking.cancellationReason).toBe(cancellationReason ?? 'Resolved as cancelled (dispute)');
    expect(resolutionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ notes }));
    expect(notificationService.emitForUser).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(notificationService.emitForUser.mock.calls)).not.toContain(notes);
  });

  describe('acceptConfirmedRefund', () => {
    it('rejects a changed amount even when it still exceeds the prior decision', async () => {
      disputeRepo.findOne.mockResolvedValue({ id: 'd1' });
      resolutionRepo.findOne.mockResolvedValue({ id: 'r1', refundTargetCents: 2000, refundBaselineCents: 500 });
      bookingRefundRepo.find.mockResolvedValue([{ amountCents: 5000 }]);
      await expect(service.acceptConfirmedRefund('b1', 'd1', 4000)).rejects.toMatchObject({ status: 409 });
      expect(resolutionRepo.update).not.toHaveBeenCalled();
      expect(recoveryTaskRepo.save).not.toHaveBeenCalled();
    });

    it('refuses an amendment if another update won the race', async () => {
      disputeRepo.findOne.mockResolvedValue({ id: 'd1' });
      resolutionRepo.findOne.mockResolvedValue({ id: 'r1', refundTargetCents: 2000 });
      bookingRefundRepo.find.mockResolvedValue([{ amountCents: 4000 }]);
      resolutionRepo.update.mockResolvedValueOnce({ affected: 0 });
      await expect(service.acceptConfirmedRefund('b1', 'd1', 4000)).rejects.toMatchObject({ status: 409 });
      expect(resolutionRepo.update).toHaveBeenCalledWith(
        { id: 'r1', workflowStatus: 'exception', refundTargetCents: 2000, refundConfirmedCents: 4000 },
        expect.objectContaining({ refundTargetCents: 4000 }),
      );
      expect(recoveryTaskRepo.save).not.toHaveBeenCalled();
    });

    it.each([0, 600, 1600])('increases the existing recovery once and retains %i cents', async recoveredCents => {
      const dispute = { id: 'd1', bookingId: 'b1', status: 'awaiting_refund' };
      const resolution = { id: 'r1', refundTargetCents: 2000, refundBaselineCents: 500, workflowStatus: 'exception' };
      const task = { id: 't1', requiredReversalCents: 1600, recoveredCents,
        status: recoveredCents === 1600 ? 'completed' : recoveredCents ? 'partial' : 'open',
        completedAt: recoveredCents === 1600 ? new Date() : null };
      disputeRepo.findOne.mockResolvedValue(dispute);
      resolutionRepo.findOne.mockResolvedValue(resolution);
      resolutionRepo.update.mockImplementationOnce(async (_, patch) => {
        Object.assign(resolution, patch);
        return { affected: 1 };
      });
      bookingRefundRepo.find.mockResolvedValue([{ amountCents: 4500 }]);
      ledgerRepo.findOne.mockResolvedValue({ status: 'transferred', stripeTransferId: 'tr_1',
        discountCents: 0, customerSubtotalCents: 10000, customerTotalCents: 10000 });
      recoveryTaskRepo.findOne.mockResolvedValue(task);
      recoveryTaskRepo.find.mockResolvedValue([task, { recoveredCents: 200 }]);
      transferStateRepo.findOne.mockResolvedValue({ amountReversedCents: recoveredCents + 200 });
      await service.acceptConfirmedRefund('b1', 'd1', 4000);
      await service.reconcileRefundWorkflow('b1');
      expect(task).toMatchObject({ requiredReversalCents: 3200, recoveredCents,
        status: recoveredCents ? 'partial' : 'open', completedAt: null });
      expect(recoveryTaskRepo.save).toHaveBeenCalledTimes(1);
      expect(recoveryTaskRepo.create).not.toHaveBeenCalled();
      expect(dispute.status).toBe('awaiting_recovery');
      expect(bookingRepo.save).not.toHaveBeenCalled();
    });

    it('records the amount Stripe refunded as the decision and closes the case', async () => {
      const booking = { id: 'b1', customerId: 'c1', welperId: 'w1', cancellationReason: null };
      const resolution = {
        id: 'r1', disputeId: 'd1', resolutionType: 'partial_refund', pendingBookingOutcome: 'cancelled',
        refundBaselineCents: 0, refundTargetCents: 2500, refundAmount: 25,
        workflowStatus: 'exception', refundException: 'Confirmed refunds exceed the decision target by 1500 cents',
      };
      bookingRepo.findOne.mockResolvedValue(booking);
      disputeRepo.findOne.mockResolvedValue({ id: 'd1', bookingId: 'b1', status: 'awaiting_refund' });
      resolutionRepo.findOne.mockResolvedValue(resolution);
      bookingRefundRepo.find.mockResolvedValue([{ amountCents: 4000 }]);
      ledgerRepo.findOne.mockResolvedValue(null);

      resolutionRepo.update.mockImplementationOnce(async (_, patch) => {
        Object.assign(resolution, patch);
        return { affected: 1 };
      });
      await expect(service.acceptConfirmedRefund('b1', 'd1', 4000)).resolves.toEqual({ previousTargetCents: 2500, targetCents: 4000 });

      expect(resolution).toMatchObject({
        refundTargetCents: 4000, refundAmount: 40, refundException: null, workflowStatus: 'completed',
      });
      expect(disputeRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'resolved' }));
    });

    it('refuses when refunds do not exceed the decision', async () => {
      disputeRepo.findOne.mockResolvedValue({ id: 'd1', bookingId: 'b1', status: 'awaiting_refund' });
      resolutionRepo.findOne.mockResolvedValue({ id: 'r1', disputeId: 'd1', refundBaselineCents: 0, refundTargetCents: 2500 });
      bookingRefundRepo.find.mockResolvedValue([{ amountCents: 1000 }]);

      await expect(service.acceptConfirmedRefund('b1', 'd1', 1000)).rejects.toThrow('no longer exceed');
      expect(resolutionRepo.save).not.toHaveBeenCalled();
    });
  });

  it('takes a failed refund back out of the payment total and the Welper ledger', async () => {
    const payment = { id: 'p1', bookingId: 'b1', customerId: 'c1', stripePaymentIntentId: 'pi_1' };
    const locked = { id: 'p1', bookingId: 'b1', refundedAmountCents: 2500, capturedAmountCents: 2500, amountCents: 2500, fullyRefundedAt: new Date() };
    const paymentSave = jest.fn(async (value) => value);
    const tx = {
      getRepository: (entity: unknown) => entity === BookingPayment
        ? { findOneOrFail: jest.fn().mockResolvedValue(locked), save: paymentSave }
        : { findOneOrFail: jest.fn().mockResolvedValue({ id: 'b1' }) },
    };
    Object.assign(bookingPaymentRepo, { manager: { transaction: (work: (manager: unknown) => unknown) => work(tx) } });
    Object.assign(service, { stripe: { charges: { retrieve: jest.fn().mockResolvedValue({ id: 'ch_1', amount_refunded: 0 }) } } });
    bookingPaymentRepo.findOne.mockResolvedValue(payment);
    resolutionRepo.createQueryBuilder.mockReturnValue({
      innerJoin: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(), andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(), getOne: jest.fn().mockResolvedValue(null),
    });
    bookingRefundRepo.findOne.mockResolvedValue({ stripeRefundId: 're_1', status: 'pending', amountCents: 2500 });

    await service.syncRefund({
      id: 're_1', status: 'failed', failure_reason: 'lost_or_stolen_card', amount: 2500, currency: 'cad',
      payment_intent: 'pi_1', charge: 'ch_1', created: 1,
    } as never, { reconcile: false });

    expect(paymentSave).toHaveBeenCalledWith(expect.objectContaining({ refundedAmountCents: 0, fullyRefundedAt: null }));
    expect(ledgerService.restoreRefund).toHaveBeenCalledWith('b1', tx);
    // The customer was told about a refund; nothing announces one here.
    expect(notificationService.emitForUser).not.toHaveBeenCalled();
  });

  it('uses actual captured funds, subtracts prior refunds and never syncs during preview', async () => {
    const charge = { id: 'ch_1', amount: 12000, amount_captured: 10500, amount_refunded: 2000, currency: 'cad' };
    const list = jest.fn().mockResolvedValue({ data: [] });
    Object.assign(service, { stripe: {
      paymentIntents: { retrieve: jest.fn().mockResolvedValue({ latest_charge: charge }) },
      refunds: { list },
    } });
    bookingPaymentRepo.find.mockResolvedValue([{
      stripePaymentIntentId: 'pi_1', capturedAt: new Date(), createdAt: new Date(), currency: 'cad',
    }]);
    const full = await service.getRefundDecisionSnapshot('b1', undefined, 'preview');
    expect(full.additionalRefundTargetCents).toBe(8500);
    expect(list).not.toHaveBeenCalled();
    const partial = await service.getRefundDecisionSnapshot('b1', 2500);
    expect(partial.allocation[0].recommendedRefundCents).toBe(2500);
    expect(list).toHaveBeenCalledTimes(1);
    await expect(service.getRefundDecisionSnapshot('b1', 8501)).rejects.toThrow('exceeds');
    charge.amount_refunded = 10500;
    await expect(service.getRefundDecisionSnapshot('b1')).rejects.toThrow('No refundable balance');
  });

  it('waits for the matching automatic late-fee tax reversal without creating a second one', async () => {
    const refund = {
      bookingId: 'b1', stripePaymentIntentId: 'pi_fee', stripeRefundId: 're_fee',
      taxReversalStatus: 'pending', stripeTaxReversalId: null,
    };
    const query = {
      where: jest.fn().mockReturnThis(), andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(), take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([refund]),
    };
    bookingRefundRepo.createQueryBuilder.mockReturnValue(query);
    receiptRepo.findOne.mockResolvedValue(null);
    bookingPaymentRepo.existsBy.mockResolvedValue(true);
    const attempts = [
      { source: 'pi_fee', committed: { transaction: 'tax_charge' } },
      { source: 're_other', committed: { transaction: 'tax_other' } },
    ];
    const find = jest.fn().mockResolvedValue({ tax_transaction_attempts: attempts });
    const createReversal = jest.fn();
    Object.assign(service, { stripe: { tax: { associations: { find }, transactions: { createReversal } } } });
    expect((await service.retryPendingTaxReversals()).recovered).toBe(0);
    expect(refund.taxReversalStatus).toBe('pending');
    expect(bookingPaymentRepo.existsBy).toHaveBeenCalledWith({
      stripePaymentIntentId: 'pi_fee', captureReason: 'late_cancellation',
    });
    find.mockRejectedValueOnce(new Error('Tax lookup unavailable'));
    expect((await service.retryPendingTaxReversals()).recovered).toBe(0);
    expect(refund.taxReversalStatus).toBe('failed');
    attempts.push({ source: 're_fee', committed: { transaction: 'tax_reversal' } });
    expect((await service.retryPendingTaxReversals()).recovered).toBe(1);
    expect(find).toHaveBeenCalledWith({ payment_intent: 'pi_fee' });
    expect(refund.stripeTaxReversalId).toBe('tax_reversal');
    expect(createReversal).not.toHaveBeenCalled();
  });

  it('can complete a dispute with a receipt that has no Stripe Tax calculation', async () => {
    receiptRepo.findOne.mockResolvedValueOnce({ stripeTaxCalculationId: null });
    await expect(service.ensureTaxTransaction('b1')).resolves.toBe(false);
    expect(receiptRepo.save).not.toHaveBeenCalled();
  });

  it('keeps partial refunds open until the decision target is reached', async () => {
    const dispute = { id: 'd1', bookingId: 'b1', status: 'awaiting_refund' };
    const resolution = {
      id: 'r1',
      disputeId: 'd1',
      refundBaselineCents: 100,
      refundTargetCents: 1000,
    };
    disputeRepo.findOne.mockResolvedValue(dispute);
    resolutionRepo.findOne.mockResolvedValue(resolution);
    bookingRefundRepo.find.mockResolvedValue([{ amountCents: 600 }]);

    await service.reconcileRefundWorkflow('b1');

    expect(resolutionRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        refundConfirmedCents: 500,
        refundStatus: 'pending',
        workflowStatus: 'awaiting_refund',
      }),
    );
    expect(disputeRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'awaiting_refund' }));
  });

  it('records an over-refund as a finance exception and does not finalize the dispute', async () => {
    const dispute = { id: 'd1', bookingId: 'b1', status: 'awaiting_refund' };
    const resolution = {
      id: 'r1',
      disputeId: 'd1',
      refundBaselineCents: 0,
      refundTargetCents: 1000,
    };
    disputeRepo.findOne.mockResolvedValue(dispute);
    resolutionRepo.findOne.mockResolvedValue(resolution);
    bookingRefundRepo.find.mockResolvedValue([{ amountCents: 1200 }]);

    await service.reconcileRefundWorkflow('b1');

    expect(resolutionRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowStatus: 'exception',
        refundException: expect.stringContaining('200 cents'),
      }),
    );
    expect(bookingRepo.save).not.toHaveBeenCalled();
  });

  it('allocates transfer reversal deltas oldest-first and ignores duplicate events', async () => {
    let transferState: Record<string, unknown> | null = null;
    transferStateRepo.findOne.mockImplementation(async () => transferState);
    transferStateRepo.save.mockImplementation(async (value) => {
      transferState = value;
      return value;
    });
    const oldest = {
      id: 't1',
      resolutionId: 'r1',
      requiredReversalCents: 600,
      recoveredCents: 0,
      status: 'open',
      completedAt: null,
    };
    const newest = {
      id: 't2',
      resolutionId: 'r2',
      requiredReversalCents: 600,
      recoveredCents: 0,
      status: 'open',
      completedAt: null,
    };
    recoveryTaskRepo.find.mockResolvedValue([oldest, newest]);
    resolutionRepo.findOne.mockResolvedValue(null);
    const transfer = {
      id: 'tr_1',
      amount: 2000,
      amount_reversed: 900,
      destination: 'acct_1',
      metadata: {},
      transfer_group: null,
    } as unknown as Stripe.Transfer;

    await service.syncTransfer(transfer);
    // A delayed transfer.created must not make an already applied reversal count again.
    await service.syncTransfer({ ...transfer, amount_reversed: 0 });
    await service.syncTransfer(transfer);

    expect(oldest.recoveredCents).toBe(600);
    expect(oldest.status).toBe('completed');
    expect(newest.recoveredCents).toBe(300);
    expect(newest.status).toBe('partial');
    expect(recoveryTaskRepo.find).toHaveBeenCalledTimes(1);
  });

  it('counts a transfer reversal made before the recovery task existed', async () => {
    disputeRepo.findOne.mockResolvedValue({ id: 'd1', bookingId: 'b1', status: 'awaiting_refund' });
    resolutionRepo.findOne.mockResolvedValue({ id: 'r1', disputeId: 'd1', refundBaselineCents: 0, refundTargetCents: 14125 });
    bookingRefundRepo.find.mockResolvedValue([{ amountCents: 14125 }]);
    ledgerRepo.findOne.mockResolvedValue({ status: 'transferred', stripeTransferId: 'tr_1', discountCents: 0, customerSubtotalCents: 12500, customerTotalCents: 14125, welperGrossCents: 10000, welperRefundCents: 0, welperNetCents: 10000 });
    recoveryTaskRepo.findOne.mockResolvedValue(null);
    // Another case already claimed 2000 of the 9000 reversed on this transfer.
    recoveryTaskRepo.find.mockResolvedValue([{ recoveredCents: 2000 }]);
    transferStateRepo.findOne.mockResolvedValue({ stripeTransferId: 'tr_1', amountReversedCents: 9000 });
    await service.reconcileRefundWorkflow('b1');
    expect(recoveryTaskRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      requiredReversalCents: 10000, recoveredCents: 7000, status: 'partial', completedAt: null,
    }));
    expect(resolutionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ workflowStatus: 'awaiting_recovery' }));
  });

  it('requests recovery of original Welper earnings after a full discounted refund', async () => {
    disputeRepo.findOne.mockResolvedValue({ id: 'promo-dispute', bookingId: 'promo-booking', status: 'awaiting_refund' });
    resolutionRepo.findOne.mockResolvedValue({ id: 'promo-resolution', disputeId: 'promo-dispute', refundBaselineCents: 0, refundTargetCents: 5650 });
    bookingRefundRepo.find.mockResolvedValue([{ amountCents: 5650 }]);
    bookingPaymentRepo.find.mockResolvedValue([{ refundedAmountCents: 5650 }]);
    ledgerRepo.findOne.mockResolvedValue({ status: 'transferred', stripeTransferId: 'tr_promo', discountCents: 7500, customerSubtotalCents: 5000, customerTotalCents: 5650, welperGrossCents: 10000, welperRefundCents: 0, welperNetCents: 10000 });
    recoveryTaskRepo.find.mockResolvedValue([]);
    recoveryTaskRepo.findOne.mockResolvedValue(null);
    await service.reconcileRefundWorkflow('promo-booking');
    expect(recoveryTaskRepo.save).toHaveBeenCalledWith(expect.objectContaining({ requiredReversalCents: 10000, stripeTransferId: 'tr_promo' }));
    expect(resolutionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ workflowStatus: 'awaiting_recovery' }));
  });

  it('settles a fully paid promo booking after refund resolution and preserves its original payout date', async () => {
    const originalRelease = new Date('2026-10-01T12:00:00Z');
    const booking = { id: 'b1', customerId: 'c1', welperId: 'w1', status: 'disputed',
      promo: { percentage: 10 }, paymentReleasedAt: originalRelease };
    const receipt = { totalCents: 2000, currency: 'cad' };
    const redemptionUpdate = jest.fn().mockResolvedValue({ affected: 0 });
    const transaction = jest.fn(async (fn: (m: unknown) => unknown) => fn({ getRepository: (entity: unknown) => {
      if (entity === PromoRedemption) return { update: redemptionUpdate };
      const qb = { setLock: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: async () => entity === BookingRequest ? booking : receipt,
        getMany: async () => [{ status: 'captured', capturedAt: new Date(), capturedAmountCents: 2000 }],
      };
      if (![BookingRequest, BookingServiceReceipt, BookingPayment].includes(entity as never)) throw new Error('Unexpected repository');
      return { createQueryBuilder: () => qb, save: async (row: unknown) => row };
    } }));
    Object.assign(bookingRepo, { manager: { transaction } });
    bookingRepo.findOne.mockResolvedValue(booking);
    disputeRepo.findOne.mockResolvedValue({ id: 'd1', bookingId: 'b1', status: 'awaiting_refund' });
    resolutionRepo.findOne.mockResolvedValue({ id: 'r1', disputeId: 'd1', refundBaselineCents: 0, refundTargetCents: 1000, pendingBookingOutcome: 'completed' });
    bookingRefundRepo.find.mockResolvedValue([{ amountCents: 1000 }]);
    ledgerRepo.findOne.mockResolvedValue(null);
    await service.reconcileRefundWorkflow('b1');
    expect(booking.status).toBe('payment_released');
    expect(booking.paymentReleasedAt).toBe(originalRelease);
    expect(redemptionUpdate).toHaveBeenCalledWith({ bookingId: 'b1', state: 'reserved' }, { state: 'redeemed' });
    expect(ledgerService.upsertLedgerForReleasedBooking).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
