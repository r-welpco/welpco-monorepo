import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Not, Repository } from 'typeorm';
import Stripe from 'stripe';
import { ConfigService } from '@nestjs/config';
import { PayoutBatch } from './entities/payout-batch.entity';
import { WelperPayoutLedger } from './entities/welper-payout-ledger.entity';
import { PayoutBatchStatus, WelperPayoutLedgerStatus } from './entities/payout-ledger-status.enum';
import { WelperPayoutLedgerService } from './welper-payout-ledger.service';
import { StripeConnectService } from './stripe-connect.service';
import { createStripeClient } from './stripe-client';
import {
  assertBuildablePayoutDate,
  formatDateInPayoutTz,
  getUpcomingPayoutDate,
  isBookingPayable,
  isEligibleForPayout,
  isPayoutDateReached,
} from './payout-eligibility';
import { WelperProfile } from '../profile-management/entities/welper-profile.entity';
import { UserAccount } from '../user-management/entities/user-account.entity';
import { BookingRequest, BookingRequestStatus } from '../booking/entities/booking-request.entity';
import { PayoutMethodChoice } from '../profile-management/entities/payout-method-choice.enum';
import { E2E_STRIPE_CONNECT_ACCOUNT_PREFIX } from '../../common/signup-e2e-bypass';
import { buildTransferIdempotencyKey } from './payout-idempotency.util';
import { computeTotalsFromLines } from './payout-batch-totals.util';
import { StripeOperationsService } from './stripe-operations.service';
import { NotificationService } from '../notification/notification.service';
import { NotificationCategory } from '../notification/entities';
import {
  buildDashboardActionUrl,
  getFrontendBaseUrl,
} from '../notification/notification-locale.helper';
import { getSmsBody } from '@welpco/sms';

export type PayoutBatchLineDto = {
  ledgerId: string;
  bookingId: string;
  customerId: string;
  paymentReleasedAt: string;
  customerSubtotalCents: number;
  originalSubtotalCents: number;
  discountCents: number;
  customerTaxCents: number;
  customerTotalCents: number;
  welperGrossCents: number;
  welperRefundCents: number;
  welperNetCents: number;
  platformGrossCents: number;
  stripeFeeCents: number;
  platformNetCents: number;
  status: WelperPayoutLedgerStatus;
  exclusionReason: string | null;
  stripeTransferId: string | null;
};

export type PayoutWelperRollupDto = {
  welperId: string;
  welperEmail: string | null;
  welperName: string | null;
  stripeConnectAccountId: string | null;
  connectReady: boolean;
  blockedReason?: string;
  bookingCount: number;
  welperNetCents: number;
  platformGrossCents: number;
  stripeFeeCents: number;
  platformNetCents: number;
  customerCapturedCents: number;
  lines: PayoutBatchLineDto[];
};

export type PayoutBatchSummaryDto = {
  id: string;
  payoutDate: string;
  status: PayoutBatchStatus;
  bookingCount: number;
  welperCount: number;
  totalWelperNetCents: number;
  totalPlatformGrossCents: number;
  totalStripeFeeCents: number;
  totalCustomerCapturedCents: number;
  totalPlatformNetCents: number;
  approvedBy: string | null;
  approvedAt: string | null;
  executedAt: string | null;
  /** True when the batch is `executing` and its transfer run has stalled, so an admin may resume it. */
  resumable: boolean;
};

export type PayoutBatchReviewDto = PayoutBatchSummaryDto & {
  reviewKey: string;
  transferredCents: number;
  readyCents: number;
  blockedCents: number;
  executionSummary: Record<string, unknown> | null;
  welpers: PayoutWelperRollupDto[];
};

export type PayoutUpcomingPreviewDto = {
  payoutDate: string;
  eligiblePendingCount: number;
  eligibleWelperCount: number;
  eligibleWelperNetCents: number;
  existingBatchId: string | null;
  existingBatchStatus: PayoutBatchStatus | null;
  welpers: PayoutWelperRollupDto[];
};

// Compare the same decision inputs at review and under the batch lock, regardless of row order.
function reviewKey(batch: PayoutBatch, lines: WelperPayoutLedger[], welpers: PayoutWelperRollupDto[]) {
  const ledger = lines.map((l) => [
    l.id, l.bookingId, l.welperId, l.status, l.paymentReleasedAt, l.welperNetCents, l.welperRefundCents,
    l.platformGrossCents, l.stripeFeeCents, l.customerTotalCents, l.stripeTransferId, l.exclusionReason,
  ]).sort();
  const destinations = welpers.map((w) => [w.welperId, w.stripeConnectAccountId, w.connectReady, w.blockedReason]).sort();
  return createHash('sha256').update(JSON.stringify([
    batch.id, batch.payoutDate, batch.status, ledger, destinations,
  ])).digest('hex');
}

type TransferResult = {
  welperId: string;
  amountCents: number;
  transferId?: string;
  error?: string;
  /** The transfer already existed in Stripe when a resumed run reached this welper. */
  adopted?: boolean;
  /** Set when an adopted transfer needs a manual look in Stripe. */
  note?: 'amount_mismatch' | 'reversed';
};

/** A run with no recorded progress for this long is treated as interrupted. */
export const PAYOUT_BATCH_RESUME_AFTER_MINUTES = 10;

function isExecutionStalled(batch: Pick<PayoutBatch, 'status' | 'updatedAt'>, now = Date.now()): boolean {
  if (batch.status !== PayoutBatchStatus.EXECUTING) return false;
  const lastProgressMs = batch.updatedAt ? new Date(batch.updatedAt).getTime() : 0;
  return now - lastProgressMs >= PAYOUT_BATCH_RESUME_AFTER_MINUTES * 60 * 1000;
}

@Injectable()
export class PayoutBatchService {
  private readonly logger = new Logger(PayoutBatchService.name);
  private readonly stripe: Stripe | null;

  constructor(
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
    @InjectRepository(PayoutBatch)
    private readonly batchRepo: Repository<PayoutBatch>,
    @InjectRepository(WelperPayoutLedger)
    private readonly ledgerRepo: Repository<WelperPayoutLedger>,
    @InjectRepository(WelperProfile)
    private readonly welperProfileRepo: Repository<WelperProfile>,
    @InjectRepository(UserAccount)
    private readonly userRepo: Repository<UserAccount>,
    @InjectRepository(BookingRequest)
    private readonly bookingRepo: Repository<BookingRequest>,
    private readonly ledgerService: WelperPayoutLedgerService,
    private readonly stripeConnect: StripeConnectService,
    private readonly stripeOperationsService: StripeOperationsService,
    private readonly notificationService: NotificationService,
  ) {
    const key = this.config.get<string>('STRIPE_SECRET_KEY');
    this.stripe = key ? createStripeClient(key) : null;
  }

  async getUpcomingPreview(selectedDate?: string): Promise<PayoutUpcomingPreviewDto> {
    const payoutDate = selectedDate ?? getUpcomingPayoutDate();
    this.assertBuildableDate(payoutDate);
    const existing = await this.batchRepo.findOne({
      where: {
        payoutDate,
        status: In([PayoutBatchStatus.REVIEW, PayoutBatchStatus.APPROVED, PayoutBatchStatus.EXECUTING]),
      },
      order: { createdAt: 'DESC' },
    });

    if (existing?.status === PayoutBatchStatus.REVIEW) {
      const review = await this.getBatchReview(existing.id);
      return {
        payoutDate,
        eligiblePendingCount: review.bookingCount,
        eligibleWelperCount: review.welperCount,
        eligibleWelperNetCents: review.totalWelperNetCents,
        existingBatchId: existing.id,
        existingBatchStatus: existing.status,
        welpers: review.welpers,
      };
    }

    const eligible = await this.findEligiblePendingLines(payoutDate);
    const welperIds = new Set(eligible.map((l) => l.welperId));
    const welpers = await this.rollupWelpersFromLedgerLines(eligible, false);

    return {
      payoutDate,
      eligiblePendingCount: eligible.length,
      eligibleWelperCount: welperIds.size,
      eligibleWelperNetCents: eligible.reduce((s, l) => s + l.welperNetCents, 0),
      existingBatchId: existing?.id ?? null,
      existingBatchStatus: existing?.status ?? null,
      welpers,
    };
  }

  private async findEligiblePendingLines(
    payoutDate: string,
    manager?: EntityManager,
  ): Promise<WelperPayoutLedger[]> {
    const ledgerRepo = manager ? manager.getRepository(WelperPayoutLedger) : this.ledgerRepo;
    const bookingRepo = manager ? manager.getRepository(BookingRequest) : this.bookingRepo;
    const pending = manager
      ? await ledgerRepo
          .createQueryBuilder('ledger')
          .setLock('pessimistic_write')
          .where('ledger.status IN (:...statuses)', {
            statuses: [WelperPayoutLedgerStatus.PENDING, WelperPayoutLedgerStatus.FAILED],
          })
          .andWhere('ledger.stripe_transfer_id IS NULL')
          .orderBy('ledger.payment_released_at', 'ASC')
          .getMany()
      : await ledgerRepo.find({
          where: {
            status: In([WelperPayoutLedgerStatus.PENDING, WelperPayoutLedgerStatus.FAILED]),
            stripeTransferId: IsNull(),
          },
          order: { paymentReleasedAt: 'ASC' },
        });
    const candidateLines = pending.filter(
      (line) =>
        line.welperNetCents > 0 &&
        line.exclusionReason !== 'stripe_fee_pending' &&
        formatDateInPayoutTz(line.paymentReleasedAt) <= payoutDate &&
        isEligibleForPayout(line.paymentReleasedAt),
    );
    if (candidateLines.length === 0) return [];

    const bookingIds = [...new Set(candidateLines.map((line) => line.bookingId))];
    const bookings = manager
      ? await bookingRepo
          .createQueryBuilder('booking')
          .setLock('pessimistic_read')
          .where('booking.id IN (:...bookingIds)', { bookingIds })
          .getMany()
      : await bookingRepo.find({
          where: {
            id: In(bookingIds),
          },
        });
    const bookingById = new Map(bookings.map((booking) => [booking.id, booking]));
    return candidateLines.filter((line) => isBookingPayable(bookingById.get(line.bookingId)));
  }

  /** Only reset failed rows confirmed to have no Stripe transfer id. */
  private async resetRetryableFailedLines(): Promise<void> {
    await this.ledgerRepo.update(
      {
        status: WelperPayoutLedgerStatus.FAILED,
        stripeTransferId: IsNull(),
      },
      {
        status: WelperPayoutLedgerStatus.PENDING,
        payoutBatchId: null,
      },
    );
  }

  private assertBuildableDate(date: string): void {
    try {
      assertBuildablePayoutDate(date);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
  }

  /** Serialize creation/date changes so a date cannot gain competing review batches. */
  private async lockBatchScheduling(manager: EntityManager): Promise<void> {
    await manager.query("SELECT pg_advisory_xact_lock(hashtext('welpco:payout-batch-scheduling'))");
  }

  async buildDraftBatch(payoutDate?: string): Promise<PayoutBatchReviewDto> {
    const date = payoutDate ?? getUpcomingPayoutDate();
    this.assertBuildableDate(date);

    // A line whose Stripe fee was not known when it was charged waits as
    // excluded. Pick those up now, so building does not depend on the admin
    // having run the refresh first. Stripe being unreachable must not block the build.
    try {
      await this.ledgerService.refreshPendingStripeFees();
    } catch (e) {
      this.logger.warn(`Could not refresh pending Stripe fees before building ${date}: ${(e as Error).message}`);
    }

    const batchId = await this.dataSource.transaction(async (manager) => {
      await this.lockBatchScheduling(manager);
      await manager.update(
        WelperPayoutLedger,
        { status: WelperPayoutLedgerStatus.FAILED, stripeTransferId: IsNull() },
        { status: WelperPayoutLedgerStatus.PENDING, payoutBatchId: null },
      );

      const batchRepo = manager.getRepository(PayoutBatch);
      const ledgerRepo = manager.getRepository(WelperPayoutLedger);

      const existing = await batchRepo.findOne({
        where: {
          payoutDate: date,
          status: In([PayoutBatchStatus.REVIEW, PayoutBatchStatus.APPROVED, PayoutBatchStatus.EXECUTING]),
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (existing) {
        if (existing.status !== PayoutBatchStatus.REVIEW) {
          throw new BadRequestException(`A batch for ${date} is already ${existing.status} and cannot be rebuilt`);
        }
        await ledgerRepo.update(
          {
            payoutBatchId: existing.id,
            status: WelperPayoutLedgerStatus.SCHEDULED,
          },
          { status: WelperPayoutLedgerStatus.PENDING, payoutBatchId: null },
        );
        await batchRepo.remove(existing);
      }

      const eligible = await this.findEligiblePendingLines(date, manager);

      const totals = computeTotalsFromLines(eligible);
      const batch = batchRepo.create({
        payoutDate: date,
        status: PayoutBatchStatus.REVIEW,
        ...totals,
      });
      const saved = await batchRepo.save(batch);

      for (const line of eligible) {
        line.status = WelperPayoutLedgerStatus.SCHEDULED;
        line.payoutBatchId = saved.id;
        await ledgerRepo.save(line);
      }

      return saved.id;
    });

    return this.getBatchReview(batchId);
  }

  async changePayoutDate(batchId: string, payoutDate: string): Promise<{
    previousPayoutDate: string;
    batch: PayoutBatchReviewDto;
  }> {
    this.assertBuildableDate(payoutDate);

    const previousPayoutDate = await this.dataSource.transaction(async (manager) => {
      await this.lockBatchScheduling(manager);
      const batchRepo = manager.getRepository(PayoutBatch);
      const ledgerRepo = manager.getRepository(WelperPayoutLedger);
      const bookingRepo = manager.getRepository(BookingRequest);
      const batch = await batchRepo.findOne({
        where: { id: batchId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!batch) throw new NotFoundException('Payout batch not found');
      if (
        batch.status !== PayoutBatchStatus.REVIEW ||
        batch.approvedAt || batch.approvedBy || batch.executedAt || batch.executionSummary
      ) {
        throw new BadRequestException('Only unexecuted review batches can change payout date');
      }

      const conflicting = await batchRepo.findOne({
        where: {
          id: Not(batchId),
          payoutDate,
          status: In([PayoutBatchStatus.REVIEW, PayoutBatchStatus.APPROVED, PayoutBatchStatus.EXECUTING]),
        },
      });
      if (conflicting) {
        throw new BadRequestException(
          `Batch ${conflicting.id} already uses ${payoutDate} and is ${conflicting.status}. Resolve that batch before changing this date.`,
        );
      }

      // Inspect every attached line, including excluded/previously transferred lines.
      const lines = await ledgerRepo.find({
        where: { payoutBatchId: batchId },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const bookings = lines.length ? await bookingRepo.find({
        where: { id: In([...new Set(lines.map((line) => line.bookingId))]) },
      }) : [];
      const bookingById = new Map(bookings.map((booking) => [booking.id, booking]));
      const now = new Date();
      const blocked = lines.flatMap((line) => {
        let reason: string | null = null;
        if (line.stripeTransferId) reason = 'already has a Stripe transfer';
        else if (line.status !== WelperPayoutLedgerStatus.SCHEDULED || line.exclusionReason || line.welperNetCents <= 0) {
          reason = 'is no longer eligible for payout';
        } else if (formatDateInPayoutTz(line.paymentReleasedAt) > payoutDate) {
          reason = `payment was released after ${payoutDate}`;
        } else if (!isEligibleForPayout(line.paymentReleasedAt, now)) {
          reason = 'has not completed the 24-hour hold';
        } else if (!isBookingPayable(bookingById.get(line.bookingId))) {
          reason = 'is disputed, missing, or no longer payable';
        }
        return reason ? [`Booking ${line.bookingId}: ${reason}`] : [];
      });
      if (blocked.length) {
        throw new BadRequestException(`Cannot change payout date. ${blocked.join('; ')}`);
      }

      const previous = batch.payoutDate;
      batch.payoutDate = payoutDate;
      await batchRepo.save(batch);
      return previous;
    });

    return { previousPayoutDate, batch: await this.getBatchReview(batchId) };
  }

  async listBatchSummaries(limit = 20, payoutDate?: string): Promise<PayoutBatchSummaryDto[]> {
    const rows = await this.batchRepo.find({
      where: payoutDate ? { payoutDate } : {},
      order: { payoutDate: 'DESC' },
      take: Math.min(limit, 100),
    });
    return rows.map((batch) => this.toBatchSummaryDto(batch));
  }

  async listBatches(limit = 20, payoutDate?: string): Promise<PayoutBatchSummaryDto[]> {
    return this.listBatchSummaries(limit, payoutDate);
  }

  async refreshPendingStripeFees() {
    return this.ledgerService.refreshPendingStripeFees();
  }

  private toBatchSummaryDto(batch: PayoutBatch): PayoutBatchSummaryDto {
    return {
      id: batch.id,
      payoutDate: batch.payoutDate,
      status: batch.status,
      bookingCount: batch.bookingCount,
      welperCount: batch.welperCount,
      totalWelperNetCents: batch.totalWelperNetCents,
      totalPlatformGrossCents: batch.totalPlatformGrossCents,
      totalStripeFeeCents: batch.totalStripeFeeCents,
      totalCustomerCapturedCents: batch.totalCustomerCapturedCents,
      totalPlatformNetCents: batch.totalPlatformGrossCents - batch.totalStripeFeeCents,
      approvedBy: batch.approvedBy,
      approvedAt: batch.approvedAt?.toISOString() ?? null,
      executedAt: batch.executedAt?.toISOString() ?? null,
      resumable: isExecutionStalled(batch),
    };
  }

  async getBatchReview(batchId: string, options?: { liveConnectCheck?: boolean }): Promise<PayoutBatchReviewDto> {
    const liveConnectCheck = options?.liveConnectCheck ?? false;
    const batch = await this.batchRepo.findOne({ where: { id: batchId } });
    if (!batch) throw new NotFoundException('Payout batch not found');

    const lines = await this.ledgerRepo.find({
      where: { payoutBatchId: batchId },
      order: { paymentReleasedAt: 'ASC' },
    });

    const welpers = await this.rollupWelpersFromLedgerLines(lines, liveConnectCheck);
    // Failed lines can be assigned to a later batch. Keep the original approved totals on the historical run.
    const totals = batch.approvedAt ? batch : computeTotalsFromLines(lines);
    const recorded = this.recordedTransferResults(batch);

    return {
      ...this.toBatchSummaryDto(batch),
      reviewKey: reviewKey(batch, lines, welpers),
      transferredCents: recorded.filter(t => t.transferId && !t.error && !t.note).reduce((sum, t) => sum + t.amountCents, 0),
      readyCents: welpers.filter((w) => w.connectReady).reduce((sum, w) => sum + w.welperNetCents, 0),
      blockedCents: welpers.filter((w) => !w.connectReady).reduce((sum, w) => sum + w.welperNetCents, 0),
      bookingCount: totals.bookingCount,
      welperCount: totals.welperCount,
      totalWelperNetCents: totals.totalWelperNetCents,
      totalPlatformGrossCents: totals.totalPlatformGrossCents,
      totalStripeFeeCents: totals.totalStripeFeeCents,
      totalCustomerCapturedCents: totals.totalCustomerCapturedCents,
      totalPlatformNetCents: totals.totalPlatformGrossCents - totals.totalStripeFeeCents,
      executionSummary: batch.executionSummary,
      welpers,
    };
  }

  private async rollupWelpersFromLedgerLines(
    lines: WelperPayoutLedger[],
    liveConnectCheck: boolean,
  ): Promise<PayoutWelperRollupDto[]> {
    const welperIds = [...new Set(lines.map((l) => l.welperId))];
    const [users, profiles] = await Promise.all([
      welperIds.length ? this.userRepo.find({ where: { id: In(welperIds) } }) : Promise.resolve([] as UserAccount[]),
      welperIds.length
        ? this.welperProfileRepo.find({ where: { welperId: In(welperIds) } })
        : Promise.resolve([] as WelperProfile[]),
    ]);
    const userById = new Map(users.map((u) => [u.id, u]));
    const profileByWelperId = new Map(profiles.map((p) => [p.welperId, p]));

    const connectStatusByWelper = new Map<string, Awaited<ReturnType<StripeConnectService['getStatus']>>>();
    if (liveConnectCheck) {
      for (let start = 0; start < welperIds.length; start += 5) {
        await Promise.all(
          welperIds.slice(start, start + 5).map(async (welperId) => {
            try {
              connectStatusByWelper.set(welperId, await this.stripeConnect.getStatus(welperId));
            } catch {
              // An unavailable Stripe check is distinct from incomplete onboarding.
              connectStatusByWelper.delete(welperId);
            }
          }),
        );
      }
    }

    const welperMap = new Map<string, PayoutWelperRollupDto>();
    for (const line of lines) {
      let rollup = welperMap.get(line.welperId);
      if (!rollup) {
        const user = userById.get(line.welperId);
        const profile = profileByWelperId.get(line.welperId);
        const connectId = profile?.stripeConnectAccountId ?? null;
        const connectStatus = liveConnectCheck ? connectStatusByWelper.get(line.welperId) : null;
        const blockedReason = !connectId ? 'No Stripe account linked'
          : profile?.payoutMethodChoice !== PayoutMethodChoice.STRIPE ? 'Stripe payouts not selected'
          : !liveConnectCheck ? undefined
          : !connectStatus ? 'Stripe readiness unavailable'
          : !connectStatus.onboardingComplete ? 'Stripe onboarding incomplete'
          : !connectStatus.payoutsEnabled ? 'Stripe payouts disabled' : undefined;
        rollup = {
          welperId: line.welperId,
          welperEmail: user?.email ?? null,
          welperName: user?.email?.split('@')[0] ?? null,
          stripeConnectAccountId: connectId,
          connectReady: !blockedReason,
          blockedReason,
          bookingCount: 0,
          welperNetCents: 0,
          platformGrossCents: 0,
          stripeFeeCents: 0,
          platformNetCents: 0,
          customerCapturedCents: 0,
          lines: [],
        };
        welperMap.set(line.welperId, rollup);
      }
      const lineDto: PayoutBatchLineDto = {
        ledgerId: line.id,
        bookingId: line.bookingId,
        customerId: line.customerId,
        paymentReleasedAt: line.paymentReleasedAt.toISOString(),
        customerSubtotalCents: line.customerSubtotalCents,
        originalSubtotalCents: line.originalSubtotalCents ?? line.customerSubtotalCents,
        discountCents: line.discountCents ?? 0,
        customerTaxCents: line.customerTaxCents,
        customerTotalCents: line.customerTotalCents,
        welperGrossCents: line.welperGrossCents,
        welperRefundCents: line.welperRefundCents,
        welperNetCents: line.welperNetCents,
        platformGrossCents: line.platformGrossCents,
        stripeFeeCents: line.stripeFeeCents ?? 0,
        platformNetCents: line.platformGrossCents - (line.stripeFeeCents ?? 0),
        status: line.status,
        exclusionReason: line.exclusionReason,
        stripeTransferId: line.stripeTransferId,
      };
      rollup.lines.push(lineDto);
      rollup.bookingCount += 1;
      rollup.welperNetCents += line.welperNetCents;
      rollup.platformGrossCents += line.platformGrossCents;
      rollup.stripeFeeCents += line.stripeFeeCents ?? 0;
      rollup.platformNetCents += line.platformGrossCents - (line.stripeFeeCents ?? 0);
      rollup.customerCapturedCents += line.customerTotalCents;
    }

    return [...welperMap.values()].sort((a, b) => b.welperNetCents - a.welperNetCents);
  }

  async approveAndExecute(batchId: string, adminUserId: string, expectedReviewKey: string): Promise<PayoutBatchReviewDto> {
    if (!this.stripe) {
      throw new BadRequestException('Stripe is not configured');
    }

    const batch = await this.batchRepo.findOne({ where: { id: batchId } });
    if (!batch) throw new NotFoundException('Payout batch not found');
    if (batch.status !== PayoutBatchStatus.REVIEW) {
      throw new BadRequestException(`Batch is ${batch.status}; only review batches can be approved`);
    }
    if (!isPayoutDateReached(batch.payoutDate)) {
      throw new BadRequestException(
        `Transfers are only allowed on or after the payout date (${batch.payoutDate}, America/Toronto)`,
      );
    }

    const review = await this.getBatchReview(batchId, {
      liveConnectCheck: true,
    });
    if (review.reviewKey !== expectedReviewKey) {
      throw new ConflictException('The batch, amounts or destinations changed. Review the latest batch before approving.');
    }
    if (!review.welpers.some((w) => w.welperNetCents > 0)) {
      throw new BadRequestException('No payable lines remain in this batch');
    }
    // A welper whose Stripe account cannot receive payouts must not hold up
    // everyone else: their lines go back to pending for the next batch.
    const owed = review.welpers.filter((w) => w.welperNetCents > 0);
    const notReady = owed.filter((w) => !w.connectReady);
    if (notReady.length > 0 && notReady.length === owed.length) {
      throw new BadRequestException(
        `None of the ${owed.length} welper(s) in this batch can be paid: Stripe payouts are not enabled on their accounts`,
      );
    }

    const lockedLines = await this.dataSource.transaction(async (manager) => {
      const batchRepo = manager.getRepository(PayoutBatch);
      const ledgerRepo = manager.getRepository(WelperPayoutLedger);
      const bookingRepo = manager.getRepository(BookingRequest);

      const lockedBatch = await batchRepo.findOne({
        where: { id: batchId, status: PayoutBatchStatus.REVIEW },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedBatch) {
        throw new BadRequestException('Batch is no longer in review status');
      }
      // A concurrent date change may have happened after the initial review read.
      if (!isPayoutDateReached(lockedBatch.payoutDate)) {
        throw new BadRequestException(
          `Transfers are only allowed on or after the payout date (${lockedBatch.payoutDate}, America/Toronto)`,
        );
      }

      const current = await ledgerRepo.find({
        where: { payoutBatchId: batchId }, lock: { mode: 'pessimistic_write' },
      });
      if (current.some((l) => l.status !== WelperPayoutLedgerStatus.SCHEDULED) ||
          reviewKey(lockedBatch, current, review.welpers) !== expectedReviewKey) {
        throw new ConflictException('Payout lines changed during approval. Review the batch again.');
      }
      const ready = owed.filter((w) => w.connectReady);
      lockedBatch.executionSummary = {
        ...lockedBatch.executionSummary,
        destinations: Object.fromEntries(ready.map((w) => [w.welperId, w.stripeConnectAccountId])),
        approvedCents: Object.fromEntries(ready.map((w) => [w.welperId, w.welperNetCents])),
      };

      if (notReady.length > 0) {
        await ledgerRepo.update(
          {
            payoutBatchId: batchId,
            status: WelperPayoutLedgerStatus.SCHEDULED,
            welperId: In(notReady.map((w) => w.welperId)),
          },
          { status: WelperPayoutLedgerStatus.PENDING, payoutBatchId: null },
        );
        lockedBatch.executionSummary = {
          ...(lockedBatch.executionSummary ?? {}),
          leftOut: notReady.map((w) => ({
            welperId: w.welperId,
            amountCents: w.welperNetCents,
            reason: 'payouts_not_enabled',
          })),
        };
        this.logger.warn(
          `Payout batch ${batchId}: ${notReady.length} welper(s) left out, Stripe payouts not enabled; their lines stay pending`,
        );
      }

      const excluded = new Set(notReady.map(w => w.welperId));
      const lines = current.filter(l => !excluded.has(l.welperId));
      Object.assign(lockedBatch, computeTotalsFromLines(lines));

      for (const line of lines) {
        if (line.welperNetCents <= 0) {
          throw new BadRequestException(`Ledger line ${line.id} has zero welper net`);
        }
        if (line.stripeTransferId) {
          throw new BadRequestException(`Ledger line ${line.id} already has a Stripe transfer`);
        }
        if (
          formatDateInPayoutTz(line.paymentReleasedAt) > lockedBatch.payoutDate ||
          !isEligibleForPayout(line.paymentReleasedAt)
        ) {
          throw new BadRequestException(
            `Booking ${line.bookingId} has not met the 24-hour hold for ${lockedBatch.payoutDate}`,
          );
        }
        const booking = await bookingRepo.findOne({
          where: { id: line.bookingId },
        });
        if (!booking || booking.status === BookingRequestStatus.DISPUTED) {
          throw new BadRequestException(`Booking ${line.bookingId} is disputed or missing`);
        }
      }

      lockedBatch.status = PayoutBatchStatus.EXECUTING;
      lockedBatch.approvedBy = adminUserId;
      lockedBatch.approvedAt = new Date();
      await batchRepo.save(lockedBatch);
      Object.assign(batch, lockedBatch);

      return lines;
    });

    const transferResults = await this.executeTransfers(batch, lockedLines, []);
    await this.finishExecution(batch, transferResults);

    return this.getBatchReview(batchId);
  }

  /**
   * Continue a batch whose transfer run was interrupted (crash, deploy or
   * request time limit) and left it in `executing`. Only lines that are still
   * scheduled and have no transfer are handled. Stripe is asked first for the
   * transfers already made for this batch, so a transfer that went through but
   * was never recorded here is adopted instead of being sent a second time.
   */
  async resumeExecution(batchId: string, adminUserId: string): Promise<PayoutBatchReviewDto> {
    if (!this.stripe) {
      throw new BadRequestException('Stripe is not configured');
    }

    const current = await this.batchRepo.findOne({ where: { id: batchId } });
    if (!current) throw new NotFoundException('Payout batch not found');
    this.assertResumable(current);

    // Read-only, and done before the run is claimed: if Stripe cannot be
    // reached nothing has changed and the admin can simply try again.
    const existingTransfers = await this.findStripeTransfersForBatch(batchId);

    const { batch, lines } = await this.dataSource.transaction(async (manager) => {
      const batchRepo = manager.getRepository(PayoutBatch);
      const locked = await batchRepo.findOne({
        where: { id: batchId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked) throw new NotFoundException('Payout batch not found');
      this.assertResumable(locked);

      // Claim the run. Fresh progress on the batch makes a second resume, or a
      // double click, fail the stalled check above.
      const previousResumes = Array.isArray(locked.executionSummary?.resumes)
        ? (locked.executionSummary.resumes as unknown[])
        : [];
      locked.executionSummary = {
        ...(locked.executionSummary ?? {}),
        resumes: [...previousResumes, { at: new Date().toISOString(), by: adminUserId }],
      };
      locked.updatedAt = new Date();
      await batchRepo.update(locked.id, {
        executionSummary: locked.executionSummary as object,
        updatedAt: locked.updatedAt,
      });

      const remaining = await manager.getRepository(WelperPayoutLedger).find({
        where: {
          payoutBatchId: batchId,
          status: WelperPayoutLedgerStatus.SCHEDULED,
          stripeTransferId: IsNull(),
        },
      });
      return { batch: locked, lines: remaining };
    });

    this.logger.warn(
      `Resuming payout batch ${batchId} by admin ${adminUserId}: ${lines.length} line(s) left, ` +
        `${existingTransfers.size} transfer(s) already in Stripe`,
    );

    const transferResults = await this.executeTransfers(
      batch,
      lines,
      this.recordedTransferResults(batch),
      existingTransfers,
    );
    await this.finishExecution(batch, transferResults);

    return this.getBatchReview(batchId);
  }

  private assertResumable(batch: PayoutBatch): void {
    if (batch.status !== PayoutBatchStatus.EXECUTING) {
      throw new BadRequestException(`Batch is ${batch.status}; only a batch left in executing can be resumed`);
    }
    if (!isExecutionStalled(batch)) {
      throw new BadRequestException(
        `Transfers for this batch are still running, or stopped less than ${PAYOUT_BATCH_RESUME_AFTER_MINUTES} minutes ago. Try again in a few minutes.`,
      );
    }
  }

  private recordedTransferResults(batch: PayoutBatch): TransferResult[] {
    const recorded = batch.executionSummary?.transfers;
    if (!Array.isArray(recorded)) return [];
    return recorded.filter(
      (r): r is TransferResult => !!r && typeof r === 'object' && typeof (r as TransferResult).welperId === 'string',
    );
  }

  /** Transfers Stripe already holds for this batch, by welper. Throws if Stripe cannot be asked. */
  private async findStripeTransfersForBatch(batchId: string): Promise<Map<string, Stripe.Transfer>> {
    const byWelper = new Map<string, Stripe.Transfer>();
    try {
      for await (const transfer of this.stripe!.transfers.list({ transfer_group: batchId, limit: 100 })) {
        const welperId = transfer.metadata?.welperId;
        if (!welperId) continue;
        const known = byWelper.get(welperId);
        // One transfer per welper is expected. If there are several, prefer one that still stands.
        if (!known || (known.reversed && !transfer.reversed)) {
          byWelper.set(welperId, transfer);
        }
      }
    } catch (err) {
      this.logger.error(`Could not list Stripe transfers for batch ${batchId}: ${(err as Error).message}`);
      throw new BadRequestException(
        'Could not check Stripe for transfers already made for this batch. Nothing was transferred. Try again.',
      );
    }
    return byWelper;
  }

  /**
   * Pay each welper once, recording progress on the batch after every welper.
   * `priorResults` are the outcomes an earlier, interrupted run recorded.
   */
  private async executeTransfers(
    batch: PayoutBatch,
    lines: WelperPayoutLedger[],
    priorResults: TransferResult[],
    transfersOnResume?: Map<string, Stripe.Transfer>,
  ): Promise<TransferResult[]> {
    const linesByWelper = new Map<string, WelperPayoutLedger[]>();
    for (const line of lines) {
      const group = linesByWelper.get(line.welperId) ?? [];
      group.push(line);
      linesByWelper.set(line.welperId, group);
    }

    const results = new Map<string, TransferResult>(priorResults.map((r) => [r.welperId, r]));

    for (const [welperId, welperLines] of linesByWelper) {
      const result = await this.payWelper(batch, welperId, welperLines, transfersOnResume);
      if (!result) continue;
      results.set(welperId, result);
      await this.recordExecutionProgress(batch, [...results.values()]);
    }

    return [...results.values()];
  }

  private async payWelper(
    batch: PayoutBatch,
    welperId: string,
    lines: WelperPayoutLedger[],
    transfersOnResume?: Map<string, Stripe.Transfer>,
  ): Promise<TransferResult | null> {
    const welperNetCents = lines.reduce((s, l) => s + l.welperNetCents, 0);
    if (welperNetCents <= 0) return null;

    if (lines.some((l) => l.stripeTransferId)) {
      return {
        welperId,
        amountCents: welperNetCents,
        transferId: lines.find((l) => l.stripeTransferId)?.stripeTransferId ?? undefined,
      };
    }

    const existingTransfer = transfersOnResume?.get(welperId);
    if (existingTransfer) {
      try {
        return await this.adoptExistingTransfer(batch, welperId, lines, existingTransfer);
      } catch (err) {
        // The money has left: never mark these lines failed, or the next batch would pay them again.
        this.logger.error(
          `Could not record existing transfer ${existingTransfer.id} welper=${welperId} batch=${batch.id}: ${(err as Error).message}`,
        );
        return {
          welperId,
          amountCents: welperNetCents,
          transferId: existingTransfer.id,
          error: `Transfer ${existingTransfer.id} exists in Stripe but could not be recorded: ${(err as Error).message}`,
        };
      }
    }

    // A resumed run reloads the ledger, so compare with the original approval as well.
    const approvedCents = batch.executionSummary?.approvedCents as Record<string, number> | undefined;
    if (approvedCents && approvedCents[welperId] !== welperNetCents) {
      await this.markWelperLinesFailed(batch.id, welperId);
      return { welperId, amountCents: welperNetCents, error: 'amount_changed' };
    }

    const profile = await this.welperProfileRepo.findOne({
      where: { welperId },
    });
    const accountId = profile?.stripeConnectAccountId;
    const destinations = batch.executionSummary?.destinations as Record<string, string> | undefined;
    if (destinations && (destinations[welperId] !== accountId || profile?.payoutMethodChoice !== PayoutMethodChoice.STRIPE)) {
      await this.markWelperLinesFailed(batch.id, welperId);
      return { welperId, amountCents: welperNetCents, error: 'destination_changed' };
    }
    if (!accountId) {
      await this.markWelperLinesFailed(batch.id, welperId);
      return { welperId, amountCents: welperNetCents, error: 'missing_connect_account' };
    }

    try {
      // Approval already checked Connect. A stalled run can outlive that check.
      if (transfersOnResume) {
        const status = await this.stripeConnect.getAccountStatus(accountId);
        if (!status.onboardingComplete || !status.payoutsEnabled) {
          await this.markWelperLinesFailed(batch.id, welperId);
          return { welperId, amountCents: welperNetCents, error: 'payouts_disabled' };
        }
      }
      const transfer = await this.transferWelperLinesAtomically(batch, welperId, lines, accountId);
      await this.notifyWelperPayoutSent(welperId);
      return { welperId, amountCents: transfer.amountCents, transferId: transfer.transferId };
    } catch (err) {
      this.logger.error(`Transfer failed welper=${welperId} batch=${batch.id}: ${(err as Error).message}`);
      await this.markWelperLinesFailed(batch.id, welperId);
      return { welperId, amountCents: welperNetCents, error: (err as Error).message };
    }
  }

  /**
   * Record a transfer Stripe already made on the welper's open lines. No
   * booking check here: the money has been sent, so the lines must say so.
   */
  private async adoptExistingTransfer(
    batch: PayoutBatch,
    welperId: string,
    expectedLines: WelperPayoutLedger[],
    transfer: Stripe.Transfer,
  ): Promise<TransferResult> {
    const lineIds = expectedLines.map((line) => line.id).sort();
    const amountCents = await this.dataSource.transaction(async (manager) => {
      const ledgerRepo = manager.getRepository(WelperPayoutLedger);
      const lines = await ledgerRepo
        .createQueryBuilder('ledger')
        .setLock('pessimistic_write')
        .where('ledger.id IN (:...lineIds)', { lineIds })
        .orderBy('ledger.id', 'ASC')
        .getMany();
      const open = lines.filter(
        (line) =>
          line.payoutBatchId === batch.id &&
          line.welperId === welperId &&
          line.status === WelperPayoutLedgerStatus.SCHEDULED &&
          !line.stripeTransferId,
      );
      const transferredAt = new Date();
      for (const line of open) {
        line.status = WelperPayoutLedgerStatus.TRANSFERRED;
        line.stripeTransferId = transfer.id;
        line.transferredAt = transferredAt;
        await ledgerRepo.save(line);
      }
      return open.reduce((sum, line) => sum + line.welperNetCents, 0);
    });

    const result: TransferResult = { welperId, amountCents, transferId: transfer.id, adopted: true };
    if (transfer.reversed) {
      result.note = 'reversed';
    } else if (transfer.amount !== amountCents) {
      result.note = 'amount_mismatch';
    }
    if (result.note) {
      this.logger.warn(
        `Adopted transfer ${transfer.id} needs review (${result.note}): Stripe amount ${transfer.amount}, lines ${amountCents}, welper=${welperId} batch=${batch.id}`,
      );
    }

    try {
      await this.stripeOperationsService.syncTransfer(transfer);
    } catch (err) {
      this.logger.warn(`Could not sync adopted transfer ${transfer.id}: ${(err as Error).message}`);
    }
    if (!transfer.reversed) {
      await this.notifyWelperPayoutSent(welperId);
    }
    return result;
  }

  /** Keeps the run's outcomes on the batch; the fresh timestamp also shows the run is alive. */
  private async recordExecutionProgress(batch: PayoutBatch, results: TransferResult[]): Promise<void> {
    batch.executionSummary = { ...(batch.executionSummary ?? {}), transfers: results };
    try {
      await this.batchRepo.update(batch.id, {
        executionSummary: batch.executionSummary as object,
        updatedAt: new Date(),
      });
    } catch (err) {
      this.logger.warn(`Could not record progress for batch ${batch.id}: ${(err as Error).message}`);
    }
  }

  /**
   * Close the run. The final status looks at every line of the batch, not only
   * the welpers this run handled, so a resumed batch counts what an earlier run
   * (or the Stripe webhook) already paid.
   */
  private async finishExecution(batch: PayoutBatch, runResults: TransferResult[]): Promise<void> {
    const results = new Map<string, TransferResult>(runResults.map((r) => [r.welperId, r]));

    const batchLines = (await this.ledgerRepo.find({ where: { payoutBatchId: batch.id } })) ?? [];
    const linesByWelper = new Map<string, WelperPayoutLedger[]>();
    for (const line of batchLines) {
      const counts =
        !!line.stripeTransferId ||
        line.status === WelperPayoutLedgerStatus.SCHEDULED ||
        line.status === WelperPayoutLedgerStatus.FAILED ||
        line.status === WelperPayoutLedgerStatus.TRANSFERRED;
      if (!counts) continue;
      const group = linesByWelper.get(line.welperId) ?? [];
      group.push(line);
      linesByWelper.set(line.welperId, group);
    }
    for (const [welperId, welperLines] of linesByWelper) {
      const known = results.get(welperId);
      const amountCents = welperLines.reduce((sum, line) => sum + line.welperNetCents, 0);
      const transferId = welperLines.find((line) => line.stripeTransferId)?.stripeTransferId ?? undefined;
      const allPaid = welperLines.every((line) => !!line.stripeTransferId);
      if (allPaid) {
        // The lines are the record: they win over an older failure note.
        if (!known || known.error) results.set(welperId, { welperId, amountCents, transferId });
      } else if (!known) {
        results.set(welperId, { welperId, amountCents, error: 'not_transferred' });
      }
    }

    const transferResults = [...results.values()];
    const failures = transferResults.filter((r) => r.error);
    const successes = transferResults.filter((r) => r.transferId && !r.error);
    batch.executedAt = new Date();
    batch.executionSummary = { ...(batch.executionSummary ?? {}), transfers: transferResults };
    if (failures.length === 0) {
      batch.status = PayoutBatchStatus.COMPLETED;
    } else if (successes.length === 0) {
      batch.status = PayoutBatchStatus.FAILED;
    } else {
      batch.status = PayoutBatchStatus.PARTIAL;
    }
    await this.batchRepo.save(batch);
  }

  /**
   * Keep the booking and ledger locks until Stripe accepts the transfer and the
   * transfer id is persisted. Dispute creation locks these rows in the same
   * order, so exactly one side can cross the payout boundary first.
   */
  private async transferWelperLinesAtomically(
    batch: PayoutBatch,
    welperId: string,
    expectedLines: WelperPayoutLedger[],
    accountId: string,
  ): Promise<{ transferId: string; amountCents: number }> {
    if (!this.stripe) {
      throw new BadRequestException('Stripe is not configured');
    }

    const expectedLineIds = expectedLines.map((line) => line.id).sort();
    const bookingIds = [...new Set(expectedLines.map((line) => line.bookingId))].sort();

    return this.dataSource.transaction(async (manager) => {
      const bookingRepo = manager.getRepository(BookingRequest);
      const ledgerRepo = manager.getRepository(WelperPayoutLedger);

      const bookings = await bookingRepo
        .createQueryBuilder('booking')
        .setLock('pessimistic_write')
        .where('booking.id IN (:...bookingIds)', { bookingIds })
        .orderBy('booking.id', 'ASC')
        .getMany();
      if (bookings.length !== bookingIds.length) {
        throw new BadRequestException('A payout booking is missing');
      }
      if (bookings.some((booking) => !isBookingPayable(booking))) {
        throw new BadRequestException('A payout booking is disputed or no longer payable');
      }

      const lines = await ledgerRepo
        .createQueryBuilder('ledger')
        .setLock('pessimistic_write')
        .where('ledger.id IN (:...lineIds)', { lineIds: expectedLineIds })
        .orderBy('ledger.id', 'ASC')
        .getMany();
      if (
        lines.length !== expectedLineIds.length ||
        lines.some(
          (line) =>
            line.payoutBatchId !== batch.id ||
            line.welperId !== welperId ||
            line.status !== WelperPayoutLedgerStatus.SCHEDULED ||
            !!line.stripeTransferId,
        )
      ) {
        throw new BadRequestException('Payout lines changed before transfer');
      }

      const amountCents = lines.reduce((sum, line) => sum + line.welperNetCents, 0);
      if (amountCents !== expectedLines.reduce((sum, line) => sum + line.welperNetCents, 0)) {
        throw new ConflictException('The transfer amount changed after approval');
      }
      if (amountCents <= 0) {
        throw new BadRequestException('Payout amount must be positive');
      }

      const idempotencyKey = buildTransferIdempotencyKey(
        welperId,
        lines.map((line) => line.id),
      );
      const transferId =
        process.env.NODE_ENV !== 'production' && accountId.startsWith(E2E_STRIPE_CONNECT_ACCOUNT_PREFIX)
          ? `e2e_tr_${batch.id}_${welperId}`
          : (
              await this.stripe!.transfers.create(
                {
                  amount: amountCents,
                  currency: 'cad',
                  destination: accountId,
                  transfer_group: batch.id,
                  metadata: {
                    batchId: batch.id,
                    welperId,
                    payoutDate: batch.payoutDate,
                  },
                },
                { idempotencyKey },
              )
            ).id;

      const transferredAt = new Date();
      for (const line of lines) {
        line.status = WelperPayoutLedgerStatus.TRANSFERRED;
        line.stripeTransferId = transferId;
        line.transferredAt = transferredAt;
        await ledgerRepo.save(line);
      }

      return { transferId, amountCents };
    });
  }

  private async markWelperLinesTransferred(batchId: string, welperId: string, transferId: string): Promise<void> {
    await this.ledgerRepo.update(
      {
        payoutBatchId: batchId,
        welperId,
        status: In([WelperPayoutLedgerStatus.SCHEDULED, WelperPayoutLedgerStatus.FAILED]),
        stripeTransferId: IsNull(),
      },
      {
        status: WelperPayoutLedgerStatus.TRANSFERRED,
        stripeTransferId: transferId,
        transferredAt: new Date(),
      },
    );
  }

  private async markWelperLinesFailed(batchId: string, welperId: string): Promise<void> {
    await this.ledgerRepo.update(
      {
        payoutBatchId: batchId,
        welperId,
        status: WelperPayoutLedgerStatus.SCHEDULED,
        stripeTransferId: IsNull(),
      },
      { status: WelperPayoutLedgerStatus.FAILED },
    );
  }

  private async notifyWelperPayoutSent(welperId: string): Promise<void> {
    try {
      const locale =
        (await this.notificationService.resolveLocaleForUser(welperId)) === 'fr'
          ? 'fr'
          : 'en';
      const accountUrl = buildDashboardActionUrl(
        getFrontendBaseUrl(),
        '/dashboard/profile',
        locale,
      );
      await this.notificationService.send({
        userId: welperId,
        category: NotificationCategory.PAYMENT,
        title: locale === 'fr' ? 'Votre paiement est en route' : 'Your payment is on its way',
        body:
          locale === 'fr'
            ? 'Votre paiement a été traité et est en route vers votre compte bancaire via Stripe.'
            : 'Your payment has been processed and is on its way to your bank account through Stripe.',
        smsBody: getSmsBody('welper_payment_sent', locale),
        payoutSentEmail: { accountUrl },
        metadata: { kind: 'payout_transferred', actionUrl: accountUrl },
      });
    } catch (err) {
      this.logger.warn(
        `Failed to emit payout-sent SMS/notification for welper ${welperId}: ${(err as Error).message}`,
      );
    }
  }

  async exportBatchCsv(batchId: string): Promise<string> {
    const review = await this.getBatchReview(batchId);
    const header =
      'welper_id,welper_email,booking_id,customer_total_cents,welper_net_cents,platform_gross_cents,stripe_fee_cents,platform_net_cents,stripe_transfer_id,payment_released_at,original_subtotal_cents,discount_cents';
    const rows: string[] = [header];
    const csv = (value: string | number | null | undefined) => {
      const text = value == null ? '' : String(value);
      return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    for (const welper of review.welpers) {
      for (const line of welper.lines) {
        rows.push(
          [
            welper.welperId,
            welper.welperEmail ?? '',
            line.bookingId,
            line.customerTotalCents,
            line.welperNetCents,
            line.platformGrossCents,
            line.stripeFeeCents,
            line.platformNetCents,
            line.stripeTransferId ?? '',
            line.paymentReleasedAt,
            line.originalSubtotalCents,
            line.discountCents,
          ].map(csv).join(','),
        );
      }
    }
    return rows.join('\n');
  }

  async handleTransferWebhook(transfer: Stripe.Transfer): Promise<void> {
    await this.stripeOperationsService.syncTransfer(transfer);
    const batchId = transfer.transfer_group ?? transfer.metadata?.batchId;
    const welperId = transfer.metadata?.welperId;
    if (!batchId || !welperId) return;
    await this.markWelperLinesTransferred(batchId, welperId, transfer.id);
  }

  async handleTransferReversed(transfer: Stripe.Transfer): Promise<void> {
    await this.stripeOperationsService.syncTransfer(transfer);
    const batchId = transfer.transfer_group ?? transfer.metadata?.batchId;
    const welperId = transfer.metadata?.welperId;
    this.logger.warn(
      `Transfer reversed: transfer=${transfer.id} batch=${batchId ?? 'unknown'} welper=${welperId ?? 'unknown'}`,
    );
  }
}
