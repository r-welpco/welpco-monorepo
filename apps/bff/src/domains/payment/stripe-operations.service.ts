import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import Stripe from 'stripe';
import { createStripeClient } from './stripe-client';
import { BookingPayment, BookingPaymentCaptureReason } from './entities/booking-payment.entity';
import { BookingRefund } from './entities/booking-refund.entity';
import { PaymentRecoveryTask } from './entities/payment-recovery-task.entity';
import { StripeTransferState } from './entities/stripe-transfer-state.entity';
import { BookingRequest, BookingRequestStatus } from '../booking/entities/booking-request.entity';
import { BookingServiceReceipt } from '../booking/entities/booking-service-receipt.entity';
import { Resolution } from '../dispute/entities/resolution.entity';
import { Dispute } from '../dispute/entities/dispute.entity';
import { WelperPayoutLedger } from './entities/welper-payout-ledger.entity';
import { WelperPayoutLedgerStatus } from './entities/payout-ledger-status.enum';
import { computeWelperRefundShareCents } from '../booking/booking-pricing';
import { promoWelperRefundCents } from '../promotions/promo-pricing';
import { PromoRedemption } from '../promotions/promo.entities';
import { WelperPayoutLedgerService } from './welper-payout-ledger.service';
import { NotificationService } from '../notification/notification.service';
import { NotificationCategory } from '../notification/entities';
import { getDisputeResolutionSummary } from '@welpco/email';
import { recordRefundTotal, reverseRefundTotal, settleCapturedServicePayment } from './payment-settlement';

export type RefundAllocation = {
  paymentIntentId: string;
  chargeId: string;
  capturedCents: number;
  refundedCents: number;
  refundableCents: number;
  recommendedRefundCents: number;
  stripeDashboardUrl: string;
};

export type RefundDecisionSnapshot = {
  capturedTotalCents: number;
  refundedBaselineCents: number;
  additionalRefundTargetCents: number;
  currency: string;
  allocation: RefundAllocation[];
};

export type PaymentRecoveryTaskSummary = {
  id: string;
  bookingId: string;
  resolutionId: string;
  stripeTransferId: string;
  requiredReversalCents: number;
  recoveredCents: number;
  outstandingCents: number;
  status: string;
  stripeDashboardUrl: string;
  exceptionMessage: string | null;
  createdAt: string;
};

export type TaxFailureSummary = {
  id: string;
  kind: 'transaction' | 'refund_reversal';
  bookingId: string;
  refundId: string | null;
  status: string | null;
  error: string | null;
  stripeTaxCalculationId: string | null;
  stripeTaxTransactionId: string | null;
  stripeTaxReversalId: string | null;
  updatedAt: string;
};

@Injectable()
export class StripeOperationsService {
  private readonly logger = new Logger(StripeOperationsService.name);
  private readonly stripe: Stripe | null;
  private readonly liveMode: boolean;

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(BookingPayment)
    private readonly bookingPaymentRepo: Repository<BookingPayment>,
    @InjectRepository(BookingRefund)
    private readonly bookingRefundRepo: Repository<BookingRefund>,
    @InjectRepository(PaymentRecoveryTask)
    private readonly recoveryTaskRepo: Repository<PaymentRecoveryTask>,
    @InjectRepository(StripeTransferState)
    private readonly transferStateRepo: Repository<StripeTransferState>,
    @InjectRepository(BookingRequest)
    private readonly bookingRepo: Repository<BookingRequest>,
    @InjectRepository(BookingServiceReceipt)
    private readonly receiptRepo: Repository<BookingServiceReceipt>,
    @InjectRepository(Resolution)
    private readonly resolutionRepo: Repository<Resolution>,
    @InjectRepository(Dispute)
    private readonly disputeRepo: Repository<Dispute>,
    @InjectRepository(WelperPayoutLedger)
    private readonly ledgerRepo: Repository<WelperPayoutLedger>,
    private readonly ledgerService: WelperPayoutLedgerService,
    private readonly notificationService: NotificationService,
  ) {
    const key = this.config.get<string>('STRIPE_SECRET_KEY');
    this.stripe = key ? createStripeClient(key) : null;
    this.liveMode = key?.startsWith('sk_live_') === true;
  }

  private requireStripe(): Stripe {
    if (!this.stripe) throw new BadRequestException('Stripe is not configured');
    return this.stripe;
  }

  private paymentDashboardUrl(paymentIntentId: string): string {
    return `https://dashboard.stripe.com/${this.liveMode ? '' : 'test/'}payments/${paymentIntentId}`;
  }

  private transferDashboardUrl(transferId: string): string {
    return `https://dashboard.stripe.com/${this.liveMode ? '' : 'test/'}connect/transfers/${transferId}`;
  }

  async listOpenRecoveryTasks(): Promise<PaymentRecoveryTaskSummary[]> {
    const tasks = await this.recoveryTaskRepo.find({
      where: { status: In(['open', 'partial']) },
      order: { createdAt: 'ASC' },
    });
    return tasks.map((task) => ({
      id: task.id,
      bookingId: task.bookingId,
      resolutionId: task.resolutionId,
      stripeTransferId: task.stripeTransferId,
      requiredReversalCents: task.requiredReversalCents,
      recoveredCents: task.recoveredCents,
      outstandingCents: Math.max(0, task.requiredReversalCents - task.recoveredCents),
      status: task.status,
      stripeDashboardUrl: task.stripeDashboardUrl,
      exceptionMessage: task.exceptionMessage,
      createdAt: task.createdAt.toISOString(),
    }));
  }

  async listTaxFailures(limit = 100): Promise<TaxFailureSummary[]> {
    const take = Math.min(Math.max(limit, 1), 200);
    const [receiptFailures, refundFailures] = await Promise.all([
      this.receiptRepo.find({
        where: { stripeTaxTransactionStatus: 'failed' },
        order: { updatedAt: 'ASC' },
        take,
      }),
      this.bookingRefundRepo.find({
        where: { taxReversalStatus: 'failed' },
        order: { updatedAt: 'ASC' },
        take,
      }),
    ]);

    return [
      ...receiptFailures.map((receipt) => ({
        id: receipt.id,
        kind: 'transaction' as const,
        bookingId: receipt.bookingId,
        refundId: null,
        status: receipt.stripeTaxTransactionStatus,
        error: receipt.stripeTaxTransactionError,
        stripeTaxCalculationId: receipt.stripeTaxCalculationId,
        stripeTaxTransactionId: receipt.stripeTaxTransactionId,
        stripeTaxReversalId: null,
        updatedAt: receipt.updatedAt.toISOString(),
      })),
      ...refundFailures.map((refund) => ({
        id: refund.id,
        kind: 'refund_reversal' as const,
        bookingId: refund.bookingId,
        refundId: refund.stripeRefundId,
        status: refund.taxReversalStatus,
        error: refund.taxReversalError,
        stripeTaxCalculationId: null,
        stripeTaxTransactionId: null,
        stripeTaxReversalId: refund.stripeTaxReversalId,
        updatedAt: refund.updatedAt.toISOString(),
      })),
    ]
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
      .slice(0, take);
  }

  async getRecoveryTaskForResolution(resolutionId: string): Promise<PaymentRecoveryTaskSummary | null> {
    const task = await this.recoveryTaskRepo.findOne({ where: { resolutionId } });
    if (!task) return null;
    return {
      id: task.id,
      bookingId: task.bookingId,
      resolutionId: task.resolutionId,
      stripeTransferId: task.stripeTransferId,
      requiredReversalCents: task.requiredReversalCents,
      recoveredCents: task.recoveredCents,
      outstandingCents: Math.max(0, task.requiredReversalCents - task.recoveredCents),
      status: task.status,
      stripeDashboardUrl: task.stripeDashboardUrl,
      exceptionMessage: task.exceptionMessage,
      createdAt: task.createdAt.toISOString(),
    };
  }

  async getRefundDecisionSnapshot(
    bookingId: string,
    requestedTargetCents?: number,
    mode: 'preview' | 'record' = 'record',
  ): Promise<RefundDecisionSnapshot> {
    const stripe = this.requireStripe();
    const rows = await this.bookingPaymentRepo.find({
      where: { bookingId },
      order: { createdAt: 'ASC' },
    });
    const capturedRows = rows.filter((row) => row.capturedAt != null);
    if (capturedRows.length === 0) throw new BadRequestException('No captured payments exist for this booking');

    const chargeRows: Array<RefundAllocation & { createdAt: Date }> = [];
    for (const row of capturedRows) {
      const pi = await stripe.paymentIntents.retrieve(row.stripePaymentIntentId, {
        expand: ['latest_charge'],
      });
      const latestCharge = pi.latest_charge;
      const charge =
        typeof latestCharge === 'string'
          ? await stripe.charges.retrieve(latestCharge)
          : latestCharge && typeof latestCharge === 'object'
            ? latestCharge
            : null;
      if (!charge) throw new BadRequestException('Cannot verify all captured payments in Stripe');
      if (charge.currency !== capturedRows[0].currency.toLowerCase()) {
        throw new BadRequestException('Cannot combine payments in different currencies');
      }
      chargeRows.push({
        paymentIntentId: row.stripePaymentIntentId,
        chargeId: charge.id,
        capturedCents: charge.amount_captured,
        refundedCents: charge.amount_refunded,
        refundableCents: Math.max(0, charge.amount_captured - charge.amount_refunded),
        recommendedRefundCents: 0,
        stripeDashboardUrl: this.paymentDashboardUrl(row.stripePaymentIntentId),
        createdAt: row.createdAt,
      });
      if (mode === 'preview') continue;
      const refunds = await stripe.refunds.list({ charge: charge.id, limit: 100 });
      for (const refund of refunds.data) {
        await this.syncRefund(refund, { reconcile: false });
      }
    }

    const capturedTotalCents = chargeRows.reduce((sum, row) => sum + row.capturedCents, 0);
    const refundedBaselineCents = chargeRows.reduce((sum, row) => sum + row.refundedCents, 0);
    const remainingRefundable = chargeRows.reduce((sum, row) => sum + row.refundableCents, 0);
    const additionalRefundTargetCents = requestedTargetCents ?? remainingRefundable;
    if (additionalRefundTargetCents <= 0) {
      throw new BadRequestException('No refundable balance remains for this booking');
    }
    if (additionalRefundTargetCents > remainingRefundable) {
      throw new BadRequestException(`Refund target exceeds the remaining refundable amount (${remainingRefundable})`);
    }

    let remaining = additionalRefundTargetCents;
    const allocation = [...chargeRows]
      .sort((a, b) => +b.createdAt - +a.createdAt)
      .map(({ createdAt: _createdAt, ...row }) => {
        const recommendedRefundCents = Math.min(remaining, row.refundableCents);
        remaining -= recommendedRefundCents;
        return { ...row, recommendedRefundCents };
      });

    return {
      capturedTotalCents,
      refundedBaselineCents,
      additionalRefundTargetCents,
      currency: capturedRows[capturedRows.length - 1]?.currency ?? 'cad',
      allocation,
    };
  }

  async syncRefund(refund: Stripe.Refund, options?: { reconcile?: boolean }): Promise<BookingRefund | null> {
    const stripe = this.requireStripe();
    const paymentIntentId =
      typeof refund.payment_intent === 'string'
        ? refund.payment_intent
        : refund.payment_intent?.id ??
          (typeof refund.charge === 'string'
            ? ((await stripe.charges.retrieve(refund.charge)).payment_intent as string | null)
            : typeof refund.charge === 'object' && refund.charge
              ? typeof refund.charge.payment_intent === 'string'
                ? refund.charge.payment_intent
                : refund.charge.payment_intent?.id
              : null);
    if (!paymentIntentId) return null;

    const payment = await this.bookingPaymentRepo.findOne({
      where: { stripePaymentIntentId: paymentIntentId },
    });
    if (!payment) return null;
    const chargeId = typeof refund.charge === 'string' ? refund.charge : refund.charge?.id;
    if (!chargeId) return null;

    const activeResolution = await this.resolutionRepo
      .createQueryBuilder('resolution')
      .innerJoin(Dispute, 'dispute', 'dispute.id = resolution.dispute_id')
      .where('dispute.booking_id = :bookingId', { bookingId: payment.bookingId })
      .andWhere('resolution.workflow_status IN (:...statuses)', {
        statuses: ['awaiting_refund', 'awaiting_recovery', 'exception'],
      })
      .orderBy('resolution.created_at', 'DESC')
      .getOne();

    let row = await this.bookingRefundRepo.findOne({ where: { stripeRefundId: refund.id } });
    const previousStatus = row?.status;
    if (!row) {
      row = this.bookingRefundRepo.create({
        bookingId: payment.bookingId,
        resolutionId: activeResolution?.id ?? null,
        stripeRefundId: refund.id,
        stripeChargeId: chargeId,
        stripePaymentIntentId: paymentIntentId,
        amountCents: refund.amount,
        currency: refund.currency,
        status: refund.status ?? 'pending',
        failureReason: refund.failure_reason ?? null,
        initiatedAt: new Date(refund.created * 1000),
        succeededAt: refund.status === 'succeeded' ? new Date() : null,
        taxReversalStatus: null,
        stripeTaxReversalId: null,
        taxReversalError: null,
      });
    } else {
      row.resolutionId ??= activeResolution?.id ?? null;
      row.amountCents = refund.amount;
      row.status = refund.status ?? 'pending';
      row.failureReason = refund.failure_reason ?? null;
      if (refund.status === 'succeeded' && !row.succeededAt) row.succeededAt = new Date();
    }
    row = await this.bookingRefundRepo.save(row);

    if (row.status === 'succeeded') {
      const succeededForPayment = await this.bookingRefundRepo.find({
        where: { stripePaymentIntentId: paymentIntentId, status: 'succeeded' },
      });
      const confirmedForPayment = succeededForPayment.reduce((sum, item) => sum + item.amountCents, 0);
      // Retry even if the refund record survived an earlier ledger failure.
      const refundDelta = await recordRefundTotal(this.bookingPaymentRepo.manager, payment, confirmedForPayment, this.ledgerService);
      if (refundDelta > 0) {
        try {
          await this.notificationService.emitForUser(payment.customerId, {
            category: NotificationCategory.PAYMENT,
            paymentEmailType: 'payment_refund',
            paymentEmailVariables: {
              amount: (refundDelta / 100).toFixed(2),
              currency: 'CAD',
            },
            metadata: {
              bookingId: payment.bookingId,
              stripeRefundId: refund.id,
              amountCents: refundDelta,
              kind: 'refund',
            },
          });
        } catch (err) {
          this.logger.warn(`Failed to notify refund ${refund.id}: ${(err as Error).message}`);
        }
      }
      if (previousStatus !== 'succeeded' || !row.taxReversalStatus) await this.recordTaxReversal(row);
    }
    if (row.status === 'failed' || row.status === 'canceled') {
      // The charge event may already have counted this refund. Stripe's own total is the truth.
      const charge = await stripe.charges.retrieve(chargeId);
      const restored = await reverseRefundTotal(this.bookingPaymentRepo.manager, payment, charge.amount_refunded, this.ledgerService);
      if (restored > 0) {
        this.logger.error(
          `Refund ${refund.id} for booking ${payment.bookingId} ${row.status} after it was recorded: restored ${restored} cents (${row.failureReason ?? 'no reason given'})`,
        );
      }
    }
    if (options?.reconcile !== false) {
      await this.reconcileRefundWorkflow(payment.bookingId);
    }
    return row;
  }

  async syncChargeRefunds(charge: Stripe.Charge): Promise<void> {
    const stripe = this.requireStripe();
    const refunds = await stripe.refunds.list({ charge: charge.id, limit: 100 });
    for (const refund of refunds.data) {
      await this.syncRefund(refund, { reconcile: false });
    }
    const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
    if (!pi) return;
    const payment = await this.bookingPaymentRepo.findOne({ where: { stripePaymentIntentId: pi } });
    if (payment) await this.reconcileRefundWorkflow(payment.bookingId);
  }

  async reconcileBookingRefunds(bookingId: string): Promise<void> {
    const stripe = this.requireStripe();
    const payments = await this.bookingPaymentRepo.find({ where: { bookingId } });
    for (const payment of payments.filter((row) => row.capturedAt != null)) {
      const pi = await stripe.paymentIntents.retrieve(payment.stripePaymentIntentId, {
        expand: ['latest_charge'],
      });
      const charge =
        typeof pi.latest_charge === 'string'
          ? await stripe.charges.retrieve(pi.latest_charge)
          : pi.latest_charge && typeof pi.latest_charge === 'object'
            ? pi.latest_charge
            : null;
      if (charge) await this.syncChargeRefunds(charge);
    }
    await this.reconcileRefundWorkflow(bookingId);
  }

  /**
   * Finance exception exit: Stripe refunded more than the recorded decision. The money has
   * already left, so the operator can record the refunded amount as the decision; recovery
   * from the Welper and the closing steps then follow from that amount.
   */
  async acceptConfirmedRefund(bookingId: string, disputeId: string, expectedConfirmedCents: number) {
    const dispute = await this.disputeRepo.findOne({
      where: { id: disputeId, bookingId, status: 'awaiting_refund' },
    });
    const resolution = dispute && await this.resolutionRepo.findOne({ where: { disputeId: dispute.id } });
    if (!resolution?.refundTargetCents) throw new ConflictException('This case has no pending refund decision');
    const successful = await this.bookingRefundRepo.find({ where: { bookingId, status: 'succeeded' } });
    const confirmed = Math.max(
      0,
      successful.reduce((sum, row) => sum + row.amountCents, 0) - (resolution.refundBaselineCents ?? 0),
    );
    const previousTargetCents = resolution.refundTargetCents;
    if (confirmed <= previousTargetCents) {
      throw new ConflictException('Confirmed refunds no longer exceed the decision. Refresh the case.');
    }
    const changed = 'The confirmed refund changed. Refresh the case and review the amount again.';
    if (confirmed !== expectedConfirmedCents) throw new ConflictException(changed);
    // A concurrent webhook or another admin may have changed the case since the refresh.
    const result = await this.resolutionRepo.update(
      { id: resolution.id, workflowStatus: 'exception', refundTargetCents: previousTargetCents, refundConfirmedCents: confirmed },
      { refundTargetCents: confirmed, refundAmount: confirmed / 100, refundException: null, workflowStatus: 'awaiting_refund' },
    );
    if (result.affected !== 1) throw new ConflictException(changed);
    await this.reconcileRefundWorkflow(bookingId);
    return { previousTargetCents, targetCents: confirmed };
  }

  async reconcileRefundWorkflow(bookingId: string): Promise<void> {
    const dispute = await this.disputeRepo.findOne({
      where: { bookingId, status: In(['awaiting_refund', 'awaiting_recovery'] as never[]) },
      order: { createdAt: 'DESC' },
    });
    if (!dispute) return;
    const resolution = await this.resolutionRepo.findOne({ where: { disputeId: dispute.id } });
    if (!resolution || !resolution.refundTargetCents) return;

    const successful = await this.bookingRefundRepo.find({
      where: { bookingId, status: 'succeeded' },
    });
    const totalSucceeded = successful.reduce((sum, row) => sum + row.amountCents, 0);
    const confirmed = Math.max(0, totalSucceeded - (resolution.refundBaselineCents ?? 0));
    resolution.refundConfirmedCents = confirmed;
    resolution.refundStatus = confirmed >= resolution.refundTargetCents ? 'succeeded' : 'pending';
    resolution.stripeLastSyncedAt = new Date();
    resolution.refundException =
      confirmed > resolution.refundTargetCents
        ? `Confirmed refunds exceed the decision target by ${confirmed - resolution.refundTargetCents} cents`
        : null;

    if (resolution.refundException) {
      resolution.workflowStatus = 'exception';
      dispute.status = 'awaiting_refund';
      await Promise.all([this.resolutionRepo.save(resolution), this.disputeRepo.save(dispute)]);
      return;
    }

    if (confirmed < resolution.refundTargetCents) {
      resolution.workflowStatus = 'awaiting_refund';
      dispute.status = 'awaiting_refund';
      await Promise.all([this.resolutionRepo.save(resolution), this.disputeRepo.save(dispute)]);
      return;
    }

    const ledger = await this.ledgerRepo.findOne({ where: { bookingId } });
    if (ledger?.status === WelperPayoutLedgerStatus.TRANSFERRED && ledger.stripeTransferId) {
      let required = computeWelperRefundShareCents(
        resolution.refundTargetCents,
        ledger.customerSubtotalCents,
        ledger.customerTotalCents,
      );
      if (ledger.discountCents > 0) {
        const payments = await this.bookingPaymentRepo.find({ where: { bookingId } });
        const refundedCents = payments.reduce((sum, payment) => sum + (payment.refundedAmountCents ?? 0), 0);
        const recoveries = await this.recoveryTaskRepo.find({ where: { bookingId } });
        const previousRequired = recoveries.filter(task => task.resolutionId !== resolution.id)
          .reduce((sum, task) => sum + task.requiredReversalCents, 0);
        required = Math.min(ledger.welperNetCents, Math.max(0,
          promoWelperRefundCents(ledger.welperGrossCents, refundedCents, ledger.customerTotalCents)
          - ledger.welperRefundCents - previousRequired,
        ));
      }
      const transferId = ledger.stripeTransferId;
      const task = await this.transferStateRepo.manager.transaction(async manager => {
        // Share the webhook lock so a new reversal cannot be lost or credited twice.
        await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [transferId]);
        const tasks = manager.getRepository(PaymentRecoveryTask);
        const current = await tasks.findOne({ where: { resolutionId: resolution.id } });
        if (current && current.requiredReversalCents >= required) return current;

        const state = await manager.findOneBy(StripeTransferState, { stripeTransferId: transferId });
        const claimed = await tasks.find({ where: { stripeTransferId: transferId } });
        const unclaimed = Math.max(0, (state?.amountReversedCents ?? 0)
          - claimed.reduce((sum, other) => sum + other.recoveredCents, 0));
        const recovered = Math.min(required, (current?.recoveredCents ?? 0) + unclaimed);
        const done = recovered >= required;
        const task = current ?? tasks.create({
          bookingId, resolutionId: resolution.id, stripeTransferId: transferId,
          stripeDashboardUrl: this.transferDashboardUrl(transferId),
        });
        task.requiredReversalCents = required;
        task.recoveredCents = recovered;
        task.status = done ? 'completed' : recovered > 0 ? 'partial' : 'open';
        task.completedAt = done ? new Date() : null;
        return tasks.save(task);
      });
      if (task.status !== 'completed') {
        resolution.workflowStatus = 'awaiting_recovery';
        dispute.status = 'awaiting_recovery';
        await Promise.all([this.resolutionRepo.save(resolution), this.disputeRepo.save(dispute)]);
        return;
      }
    }

    await this.finalizeRefundResolution(dispute, resolution);
  }

  async syncTransfer(transfer: Stripe.Transfer): Promise<void> {
    const completed = await this.transferStateRepo.manager.transaction(async manager => {
      // Serialize even the first delivery, when there is no transfer row to lock yet.
      await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [transfer.id]);
      const states = manager.getRepository(StripeTransferState);
      const recoveries = manager.getRepository(PaymentRecoveryTask);
      const state = await states.findOne({ where: { stripeTransferId: transfer.id } });
      const previous = state?.amountReversedCents ?? 0;
      // Stripe reports a cumulative amount. A late creation event must never reset it.
      if (state && transfer.amount_reversed <= previous) return [];
      await states.save({
        ...state,
        stripeTransferId: transfer.id,
        amountCents: transfer.amount,
        amountReversedCents: transfer.amount_reversed,
        destinationAccountId: typeof transfer.destination === 'string' ? transfer.destination : transfer.destination?.id ?? null,
        payoutBatchId: state?.payoutBatchId ?? transfer.metadata?.batchId ?? transfer.transfer_group ?? null,
        welperId: state?.welperId ?? transfer.metadata?.welperId ?? null,
        lastEventAt: new Date(),
      });

      let delta = transfer.amount_reversed - previous;
      if (delta <= 0) return [];
      const tasks = await recoveries.find({
        where: { stripeTransferId: transfer.id, status: In(['open', 'partial']) },
        order: { createdAt: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const resolutionIds: string[] = [];
      for (const task of tasks) {
        if (delta <= 0) break;
        const outstanding = Math.max(0, task.requiredReversalCents - task.recoveredCents);
        const applied = Math.min(outstanding, delta);
        task.recoveredCents += applied;
        delta -= applied;
        if (task.recoveredCents >= task.requiredReversalCents) {
          task.status = 'completed';
          task.completedAt = new Date();
          resolutionIds.push(task.resolutionId);
        } else {
          task.status = 'partial';
        }
        await recoveries.save(task);
      }
      return resolutionIds;
    });

    for (const id of completed) {
      const resolution = await this.resolutionRepo.findOne({ where: { id } });
      // A larger refund may have arrived while the original reversal was outstanding.
      const dispute = resolution && await this.disputeRepo.findOne({ where: { id: resolution.disputeId } });
      if (dispute) await this.reconcileRefundWorkflow(dispute.bookingId);
    }
  }

  async reconcileTransferById(transferId: string): Promise<void> {
    const transfer = await this.requireStripe().transfers.retrieve(transferId);
    await this.syncTransfer(transfer);
  }

  async ensureTaxTransaction(bookingId: string): Promise<boolean> {
    const receipt = await this.receiptRepo.findOne({ where: { bookingId } });
    if (!receipt?.stripeTaxCalculationId) return false;
    if (receipt.stripeTaxTransactionStatus === 'succeeded' && receipt.stripeTaxTransactionId) return true;
    const stripe = this.requireStripe();
    receipt.stripeTaxTransactionStatus = 'pending';
    receipt.stripeTaxTransactionError = null;
    await this.receiptRepo.save(receipt);
    try {
      const transaction = await stripe.tax.transactions.createFromCalculation(
        {
          calculation: receipt.stripeTaxCalculationId,
          reference: `booking-${bookingId}`,
          metadata: { bookingId, receiptId: receipt.id },
          posted_at: Math.floor((receipt.confirmedAt ?? new Date()).getTime() / 1000),
        },
        { idempotencyKey: `tax-transaction-booking-${bookingId}` },
      );
      receipt.stripeTaxTransactionId = transaction.id;
      receipt.stripeTaxTransactionStatus = 'succeeded';
      await this.receiptRepo.save(receipt);
      return true;
    } catch (err) {
      receipt.stripeTaxTransactionStatus = 'failed';
      receipt.stripeTaxTransactionError = (err as Error).message;
      await this.receiptRepo.save(receipt);
      this.logger.warn(`Stripe Tax transaction failed for booking ${bookingId}: ${(err as Error).message}`);
      return false;
    }
  }

  async retryPendingTaxTransactions(limit = 50): Promise<{
    scanned: number;
    recovered: number;
    reversalScanned: number;
    reversalRecovered: number;
  }> {
    const receipts = await this.receiptRepo
      .createQueryBuilder('receipt')
      .where('receipt.stripe_tax_calculation_id IS NOT NULL')
      .andWhere(
        "(receipt.stripe_tax_transaction_status IS NULL OR receipt.stripe_tax_transaction_status != 'succeeded')",
      )
      .orderBy('receipt.updated_at', 'ASC')
      .take(Math.min(Math.max(limit, 1), 200))
      .getMany();
    let recovered = 0;
    for (const receipt of receipts) {
      if (await this.ensureTaxTransaction(receipt.bookingId)) {
        recovered += 1;
        await this.ledgerService.createLedgerForPaymentReleased(receipt.bookingId);
      }
    }
    const reversalResult = await this.retryPendingTaxReversals(limit);
    return {
      scanned: receipts.length,
      recovered,
      reversalScanned: reversalResult.scanned,
      reversalRecovered: reversalResult.recovered,
    };
  }

  async retryPendingTaxReversals(limit = 50): Promise<{ scanned: number; recovered: number }> {
    const refunds = await this.bookingRefundRepo
      .createQueryBuilder('refund')
      .where("refund.status = 'succeeded'")
      .andWhere(
        "(refund.tax_reversal_status IS NULL OR refund.tax_reversal_status != 'succeeded')",
      )
      .orderBy('refund.updated_at', 'ASC')
      .take(Math.min(Math.max(limit, 1), 200))
      .getMany();
    let recovered = 0;
    for (const refund of refunds) {
      await this.recordTaxReversal(refund);
      if (refund.taxReversalStatus === 'succeeded') recovered += 1;
    }
    return { scanned: refunds.length, recovered };
  }

  private async recordTaxReversal(refund: BookingRefund): Promise<void> {
    if (refund.taxReversalStatus === 'succeeded') return;
    const stripe = this.requireStripe();
    const receipt = await this.receiptRepo.findOne({ where: { bookingId: refund.bookingId } });
    if (!receipt?.stripeTaxTransactionId) {
      const lateFee = !receipt && await this.bookingPaymentRepo.existsBy({
        stripePaymentIntentId: refund.stripePaymentIntentId,
        captureReason: BookingPaymentCaptureReason.LATE_CANCELLATION,
      });
      if (!lateFee) {
        refund.taxReversalStatus = 'waiting_for_transaction';
      } else {
        // Stripe posts automatic reversals asynchronously. Only observe the matching refund.
        try {
          const association = await stripe.tax.associations.find({ payment_intent: refund.stripePaymentIntentId });
          const attempt = association.tax_transaction_attempts?.find(item => item.source === refund.stripeRefundId);
          if (attempt?.errored) throw new Error(attempt.errored.reason);
          refund.stripeTaxReversalId = attempt?.committed?.transaction ?? null;
          refund.taxReversalStatus = refund.stripeTaxReversalId ? 'succeeded' : 'pending';
          refund.taxReversalError = null;
        } catch (err) {
          refund.taxReversalStatus = 'failed';
          refund.taxReversalError = (err as Error).message;
        }
      }
      await this.bookingRefundRepo.save(refund);
      return;
    }
    refund.taxReversalStatus = 'pending';
    refund.taxReversalError = null;
    await this.bookingRefundRepo.save(refund);
    try {
      const fullRefund = refund.amountCents >= receipt.totalCents;
      const reversal = await stripe.tax.transactions.createReversal(
        {
          mode: fullRefund ? 'full' : 'partial',
          original_transaction: receipt.stripeTaxTransactionId,
          reference: `refund-${refund.stripeRefundId}`,
          ...(fullRefund ? {} : { flat_amount: -refund.amountCents }),
          metadata: {
            bookingId: refund.bookingId,
            stripeRefundId: refund.stripeRefundId,
          },
        },
        { idempotencyKey: `tax-reversal-${refund.stripeRefundId}` },
      );
      refund.stripeTaxReversalId = reversal.id;
      refund.taxReversalStatus = 'succeeded';
      await this.bookingRefundRepo.save(refund);
    } catch (err) {
      refund.taxReversalStatus = 'failed';
      refund.taxReversalError = (err as Error).message;
      await this.bookingRefundRepo.save(refund);
      this.logger.warn(`Stripe Tax reversal failed for refund ${refund.stripeRefundId}: ${(err as Error).message}`);
    }
  }

  private async finalizeRefundResolution(dispute: Dispute, resolution: Resolution): Promise<void> {
    const booking = await this.bookingRepo.findOne({ where: { id: dispute.bookingId } });
    if (!booking) throw new NotFoundException('Booking not found for refund resolution');
    const outcome = resolution.pendingBookingOutcome === 'cancelled' ? 'cancelled' : 'completed';
    booking.status =
      outcome === 'cancelled' ? BookingRequestStatus.CANCELLED : BookingRequestStatus.COMPLETED;
    if (outcome === 'cancelled') {
      booking.cancelledAt ??= new Date();
      booking.cancellationReason ??= 'Resolved as cancelled (dispute)';
    }
    dispute.status = 'resolved';
    resolution.workflowStatus = 'completed';
    resolution.refundStatus = 'succeeded';
    resolution.refundException = null;
    if (booking.promo && outcome === 'cancelled') {
      await this.bookingRepo.manager.transaction(async manager => {
        await manager.save(BookingRequest, booking);
        await manager.save(Dispute, dispute);
        await manager.save(Resolution, resolution);
        await manager.getRepository(PromoRedemption).update({ bookingId: booking.id, state: 'reserved' }, { state: 'released' });
      });
    } else {
      await Promise.all([
        this.bookingRepo.save(booking), this.disputeRepo.save(dispute), this.resolutionRepo.save(resolution),
      ]);
    }
    if (outcome === 'completed') {
      await this.bookingRepo.manager.transaction(manager => settleCapturedServicePayment(
        manager, booking.id, (...args) => this.ledgerService.upsertLedgerForReleasedBooking(...args),
      ));
      await this.ledgerService.restoreAfterDisputeResolved(booking.id);
    }
    for (const userId of [booking.customerId, booking.welperId]) {
      try {
        const locale =
          (await this.notificationService.resolveLocaleForUser(userId)) === 'fr'
            ? 'fr'
            : 'en';
        await this.notificationService.emitForUser(userId, {
          category: NotificationCategory.DISPUTE,
          disputeEmailType: 'dispute_resolved',
          disputeEmailVariables: {
            resolutionSummary: getDisputeResolutionSummary(
              locale,
              resolution.resolutionType ?? 'refund',
              'succeeded',
            ),
          },
          metadata: {
            bookingId: booking.id,
            disputeId: dispute.id,
            kind: 'external_refund_confirmed',
          },
        });
      } catch (err) {
        this.logger.warn(`Failed to notify refund finalization for ${userId}: ${(err as Error).message}`);
      }
    }
  }
}
