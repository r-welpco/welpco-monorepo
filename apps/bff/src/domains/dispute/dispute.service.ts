import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { BookingPayment, BookingPaymentRecordStatus } from '../payment/entities/booking-payment.entity';
import { DataSource, EntityManager, In, IsNull, Not, Repository } from 'typeorm';
import { Dispute } from './entities/dispute.entity';
import { Resolution } from './entities/resolution.entity';
import { BookingRequest, BookingRequestStatus } from '../booking/entities/booking-request.entity';
import { BookingServiceReceipt } from '../booking/entities/booking-service-receipt.entity';
import { validateTransition } from '../booking/booking-state-machine';
import { CreateDisputeDto } from './dto/create-dispute.dto';
import {
  DisputeEvidencePresignRequestDto,
  DisputeEvidencePresignResponseDto,
} from './dto/dispute-evidence-presign.dto';
import { DisputeResponseDto, DisputeStatusApi } from './dto/dispute-response.dto';
import { DISPUTE_ALREADY_ANSWERED, DISPUTE_NOT_OPEN, RespondToDisputeDto } from './dto/respond-to-dispute.dto';
import { CreateResolutionDto } from './dto/create-resolution.dto';
import { DisputeParticipantSummaryDto } from './dto/dispute-participant-summary.dto';
import { DisputeResolutionSummaryDto } from './dto/dispute-resolution-summary.dto';
import { PaymentService } from '../payment/payment.service';
import type { RefundDecisionSnapshot } from '../payment/stripe-operations.service';
import { WelperPayoutLedgerService } from '../payment/welper-payout-ledger.service';
import { ApplicationSettingsService } from '../payment/application-settings.service';
import { majorCurrencyUnitsToCents } from '../payment/money';
import { AdminAuditService } from '../user-management/admin/admin-audit.service';
import { S3UrlPresignerService } from '../../clients/s3';
import { UserAccount } from '../user-management/entities/user-account.entity';
import { CustomerProfile } from '../profile-management/entities/customer-profile.entity';
import { WelperProfile } from '../profile-management/entities/welper-profile.entity';
import type { PhoneNumber } from '../../common/types';
import { NotificationService } from '../notification/notification.service';
import { NotificationCategory } from '../notification/entities';
import { isDisputeReportWindowOpen } from '../booking/dispute-report-window';
import {
  getBookingNotificationCopy,
  getDisputeResolutionSummary,
  type BookingEmailType,
  type DisputeEmailType,
  type DisputeEmailVariables,
} from '@welpco/email';
import { getSmsBody } from '@welpco/sms';
import { buildBookingActionUrl, getFrontendBaseUrl } from '../notification/notification-locale.helper';
import { Message } from '../communication/entities';
import { PromoRedemption } from '../promotions/promo.entities';

const OPEN_STATUSES: string[] = ['open', 'in_review', 'escalated'];
const RESOLVABLE_STATUSES: string[] = ['open', 'in_review'];
const EVIDENCE_KEY_PREFIX = 'disputes/';
const EVIDENCE_ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'pdf']);
/**
 * Wave 2 (BFF): a dispute can be withdrawn by its filer only while it sits in
 * one of these statuses. Once admin starts work (`escalated`) or finalises
 * (`resolved` / `closed`), the participant loses the unilateral exit.
 *
 * This is a safety contract — the filer cannot retroactively
 * delete an investigation that staff have already touched.
 */
const WITHDRAWABLE_STATUSES: string[] = ['open', 'in_review'];

export type StripeRefundOutcome = {
  status: 'pending' | 'succeeded' | 'failed' | 'partial' | 'skipped' | 'not_applicable';
  refundsCreated?: number;
  message?: string;
};

@Injectable()
export class DisputeService {
  private readonly logger = new Logger(DisputeService.name);

  constructor(
    @InjectRepository(Dispute)
    private readonly disputeRepo: Repository<Dispute>,
    @InjectRepository(Resolution)
    private readonly resolutionRepo: Repository<Resolution>,
    @InjectRepository(BookingRequest)
    private readonly bookingRepo: Repository<BookingRequest>,
    @InjectRepository(UserAccount)
    private readonly userAccountRepo: Repository<UserAccount>,
    @InjectRepository(CustomerProfile)
    private readonly customerProfileRepo: Repository<CustomerProfile>,
    @InjectRepository(WelperProfile)
    private readonly welperProfileRepo: Repository<WelperProfile>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    private readonly dataSource: DataSource,
    private readonly paymentService: PaymentService,
    private readonly welperPayoutLedgerService: WelperPayoutLedgerService,
    private readonly applicationSettings: ApplicationSettingsService,
    private readonly adminAuditService: AdminAuditService,
    private readonly s3Presigner: S3UrlPresignerService,
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * Emit a localized dispute notification per recipient.
   */
  private async emitDisputeNotifications(
    recipientIds: ReadonlyArray<string | null | undefined>,
    emailType: DisputeEmailType,
    variables: DisputeEmailVariables,
    metadata: {
      disputeId: string;
      bookingId: string;
      status: string;
      kind?: string;
    },
    options?: { smsWelperId?: string },
  ): Promise<void> {
    const seen = new Set<string>();
    for (const id of recipientIds) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      try {
        const locale = await this.notificationService.resolveLocaleForUser(id);
        const smsBody =
          emailType === 'dispute_filed' && options?.smsWelperId === id
            ? getSmsBody('welper_dispute_opened', locale === 'fr' ? 'fr' : 'en')
            : undefined;
        await this.notificationService.emitForUser(id, {
          category: NotificationCategory.DISPUTE,
          disputeEmailType: emailType,
          disputeEmailVariables: variables,
          smsBody,
          metadata: {
            ...metadata,
            kind: metadata.kind ?? emailType,
          },
        });
      } catch (err) {
        this.logger.warn(
          `Failed to emit dispute notification for ${id} (${metadata.status}): ${(err as Error).message}`,
        );
      }
    }
  }

  private async emitDisputeResolvedNotifications(
    recipientIds: ReadonlyArray<string | null | undefined>,
    resolutionType: string,
    refundStatus: string,
    metadata: { disputeId: string; bookingId: string; status: string },
    options?: { smsWelperId?: string },
  ): Promise<void> {
    const seen = new Set<string>();
    for (const id of recipientIds) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      try {
        const locale = await this.notificationService.resolveLocaleForUser(id);
        await this.notificationService.emitForUser(id, {
          category: NotificationCategory.DISPUTE,
          disputeEmailType: 'dispute_resolved',
          disputeEmailVariables: {
            resolutionSummary: getDisputeResolutionSummary(locale, resolutionType, refundStatus),
          },
          smsBody:
            options?.smsWelperId === id
              ? getSmsBody('welper_dispute_resolved', locale === 'fr' ? 'fr' : 'en')
              : undefined,
          metadata: { ...metadata, kind: 'dispute_resolved' },
        });
      } catch (err) {
        this.logger.warn(`Failed to emit dispute resolved notification for ${id}: ${(err as Error).message}`);
      }
    }
  }

  private async emitBookingLifecycleNotifications(
    booking: BookingRequest,
    emailType: BookingEmailType,
    kind: string,
  ): Promise<void> {
    for (const userId of [booking.customerId, booking.welperId]) {
      try {
        const locale = await this.notificationService.resolveLocaleForUser(userId);
        const actionUrl = buildBookingActionUrl(getFrontendBaseUrl(), booking.id, locale);
        const variables = {
          serviceName: 'Service',
          bookingUrl: actionUrl,
          cancelledByRole: 'admin' as const,
          cancelRecipientRole:
            userId === booking.customerId
              ? ('customer' as const)
              : ('welper' as const),
          cancelWithinFreeWindow: 'true' as const,
        };
        const copy = getBookingNotificationCopy(emailType, locale, variables);
        await this.notificationService.send({
          userId,
          category: NotificationCategory.BOOKING,
          title: copy.title,
          body: copy.body,
          metadata: { bookingId: booking.id, actionUrl, kind },
          bookingEmailType: emailType,
          bookingEmailVariables: variables,
        });
      } catch (err) {
        this.logger.warn(`Failed to emit booking ${emailType} after dispute for ${userId}: ${(err as Error).message}`);
      }
    }
  }

  /**
   * Where a disputed booking goes when the report ends without a cancellation.
   * A booking is only ever completed by a service receipt, so no receipt means
   * the report was filed mid-service: it returns to in progress and the welper
   * can still submit the receipt. Sending it to completed would leave it with
   * nothing to capture and nothing to pay out.
   */
  private async statusAfterDisputeWithoutCancellation(
    manager: EntityManager,
    bookingId: string,
  ): Promise<BookingRequestStatus.COMPLETED | BookingRequestStatus.IN_PROGRESS> {
    const hasReceipt = (await manager.getRepository(BookingServiceReceipt).count({ where: { bookingId } })) > 0;
    return hasReceipt ? BookingRequestStatus.COMPLETED : BookingRequestStatus.IN_PROGRESS;
  }

  /** Tell the welper the report is closed and the receipt is still owed. */
  private async emitReceiptNeededNotification(booking: BookingRequest): Promise<void> {
    try {
      const locale = await this.notificationService.resolveLocaleForUser(booking.welperId);
      const actionUrl = buildBookingActionUrl(getFrontendBaseUrl(), booking.id, locale);
      const variables = { serviceName: 'Service', bookingUrl: actionUrl };
      const copy = getBookingNotificationCopy('booking_receipt_needed', locale, variables);
      await this.notificationService.send({
        userId: booking.welperId,
        category: NotificationCategory.BOOKING,
        title: copy.title,
        body: copy.body,
        metadata: { bookingId: booking.id, actionUrl, kind: 'dispute_receipt_needed' },
        bookingEmailType: 'booking_receipt_needed',
        bookingEmailVariables: variables,
      });
    } catch (err) {
      this.logger.warn(
        `Failed to emit receipt-needed notice after dispute for booking ${booking.id}: ${(err as Error).message}`,
      );
    }
  }

  /** Map DB status to API status (in_review -> in-review) */
  private toStatusApi(status: string): DisputeStatusApi {
    if (status === 'in_review') return 'in-review';
    if (status === 'awaiting_refund') return 'awaiting-refund';
    if (status === 'awaiting_recovery') return 'awaiting-recovery';
    return status as DisputeStatusApi;
  }

  /**
   * Wave 2: presigns the `key` on each `file`-typed evidence item. `message`
   * items pass through unchanged. Returns the dto-friendly shape.
   *
   * Signing failures fall through as `signedUrl: null` (logged inside the
   * presigner) so a transient AWS hiccup doesn't take down the whole dispute
   * read.
   */
  private async signEvidence(evidence: Dispute['evidence']): Promise<DisputeResponseDto['evidence']> {
    if (!evidence || !Array.isArray(evidence) || evidence.length === 0) {
      return evidence ?? undefined;
    }
    return Promise.all(
      evidence.map(async (item) => {
        const base: {
          type: string;
          key?: string;
          id?: string;
          signedUrl?: string | null;
        } = {
          type: item.type,
        };
        if (item.key !== undefined) base.key = item.key;
        if (item.id !== undefined) base.id = item.id;
        if (
          item.type === 'file' &&
          typeof item.key === 'string' &&
          item.key.startsWith(EVIDENCE_KEY_PREFIX) &&
          item.key.length > 0
        ) {
          base.signedUrl = await this.s3Presigner.presignGet(item.key);
        }
        return base;
      }),
    );
  }

  private async toDto(
    d: Dispute,
    opts?: {
      booking?: BookingRequest | null;
      includeStaffFlags?: boolean;
    },
  ): Promise<DisputeResponseDto> {
    const evidence = await this.signEvidence(d.evidence);
    const dto: DisputeResponseDto = {
      id: d.id,
      bookingId: d.bookingId,
      filerId: d.filerId,
      filerType: d.filerType,
      category: d.category,
      subject: d.subject,
      description: d.description ?? undefined,
      status: this.toStatusApi(d.status),
      evidence,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
    if (d.respondedAt && d.responseText) {
      dto.response = {
        message: d.responseText,
        evidence: await this.signEvidence(d.responseEvidence),
        respondedAt: d.respondedAt.toISOString(),
      };
    }

    const booking = opts?.booking;
    if (opts?.includeStaffFlags && booking) {
      dto.bookingStatus = booking.status;
      dto.bookingCancelledWithOpenDispute =
        booking.status === BookingRequestStatus.CANCELLED && OPEN_STATUSES.includes(d.status);
    }

    return dto;
  }

  private formatPhoneDisplay(phone: PhoneNumber | null | undefined): string | undefined {
    if (!phone) return undefined;
    if (phone.formatted?.trim()) return phone.formatted.trim();
    const parts = [phone.countryCode ? `+${phone.countryCode}` : '', phone.number?.trim() ?? ''].filter(
      (p) => p.length > 0,
    );
    return parts.length > 0 ? parts.join(' ') : undefined;
  }

  private async buildParticipantSummary(
    userId: string,
    role: 'customer' | 'welper',
  ): Promise<DisputeParticipantSummaryDto> {
    const summary: DisputeParticipantSummaryDto = { userId, role };
    const account = await this.userAccountRepo.findOne({
      where: { id: userId },
    });
    if (account?.email) summary.email = account.email;

    if (role === 'customer') {
      const profile = await this.customerProfileRepo.findOne({
        where: { customerId: userId },
      });
      if (profile) {
        if (profile.firstName) summary.firstName = profile.firstName;
        if (profile.lastName) summary.lastName = profile.lastName;
        const phone = this.formatPhoneDisplay(profile.phoneNumber ?? undefined);
        if (phone) summary.phoneDisplay = phone;
      }
    } else {
      const profile = await this.welperProfileRepo.findOne({
        where: { welperId: userId },
      });
      if (profile) {
        if (profile.firstName) summary.firstName = profile.firstName;
        if (profile.lastName) summary.lastName = profile.lastName;
        const phone = this.formatPhoneDisplay(profile.phoneNumber ?? undefined);
        if (phone) summary.phoneDisplay = phone;
      }
    }
    return summary;
  }

  private assertEvidenceBelongsToFiler(userId: string, evidence: CreateDisputeDto['evidence']): void {
    if (!evidence) return;
    const ownedPrefix = `${EVIDENCE_KEY_PREFIX}${userId}/`;

    for (const item of evidence) {
      if (item.type === 'file') {
        if (!item.key?.trim()) {
          throw new BadRequestException('File evidence must include an uploaded evidence key');
        }
        const key = item.key.trim();
        if (!key.startsWith(ownedPrefix) || key.includes('..')) {
          throw new BadRequestException('Evidence file key does not belong to the current user');
        }
        const ext = key.split('.').pop()?.toLowerCase();
        if (!ext || !EVIDENCE_ALLOWED_EXTENSIONS.has(ext)) {
          throw new BadRequestException('Evidence file type is not allowed');
        }
      }

      if (item.type === 'message' && !item.id?.trim()) {
        throw new BadRequestException('Message evidence must include a message id');
      }
    }
  }

  private async assertMessageEvidenceBelongsToBooking(
    bookingId: string,
    evidence: CreateDisputeDto['evidence'],
  ): Promise<void> {
    const messageIds = [
      ...new Set(
        (evidence ?? [])
          .filter((item) => item.type === 'message')
          .map((item) => item.id?.trim())
          .filter((id): id is string => !!id),
      ),
    ];
    if (messageIds.length === 0) return;

    const rows = await this.messageRepo
      .createQueryBuilder('m')
      .innerJoin('m.chatThread', 'thread')
      .select('m.id', 'id')
      .where('m.id IN (:...messageIds)', { messageIds })
      .andWhere('thread.booking_id = :bookingId', { bookingId })
      .getRawMany<{ id: string }>();

    const found = new Set(rows.map((row) => row.id));
    if (messageIds.some((id) => !found.has(id))) {
      throw new BadRequestException('Message evidence must belong to this booking');
    }
  }

  private resolutionToSummary(r: Resolution): DisputeResolutionSummaryDto {
    return {
      id: r.id,
      resolutionType: r.resolutionType,
      notes: r.notes ?? null,
      refundAmount: r.refundAmount != null ? Number(r.refundAmount) : null,
      resolvedAt: r.resolvedAt!.toISOString(),
      resolvedById: r.resolvedById ?? null,
      refundStatus: r.refundStatus,
      refundMessage: r.refundMessage,
      refundsCreated: r.refundsCreated,
      refundAttemptedAt: r.refundAttemptedAt?.toISOString() ?? null,
      workflowStatus: r.workflowStatus,
      refundBaselineCents: r.refundBaselineCents,
      refundTargetCents: r.refundTargetCents,
      refundConfirmedCents: r.refundConfirmedCents,
      pendingBookingOutcome: r.pendingBookingOutcome,
      refundException: r.refundException,
      recommendedRefundAllocation: r.recommendedRefundAllocation,
      stripeLastSyncedAt: r.stripeLastSyncedAt?.toISOString() ?? null,
    };
  }

  async create(
    bookingId: string,
    userId: string,
    accountType: string,
    dto: CreateDisputeDto,
  ): Promise<DisputeResponseDto> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const bookingRepo = queryRunner.manager.getRepository(BookingRequest);
      const disputeRepo = queryRunner.manager.getRepository(Dispute);

      const booking = await bookingRepo
        .createQueryBuilder('b')
        .setLock('pessimistic_write')
        .where('b.id = :id', { id: bookingId })
        .getOne();
      if (!booking) {
        throw new NotFoundException('Booking not found');
      }
      if (booking.customerId !== userId && booking.welperId !== userId) {
        throw new ForbiddenException('You are not authorized to file a dispute for this booking');
      }
      const filerType = booking.customerId === userId ? ('customer' as const) : ('welper' as const);
      validateTransition(booking.status, BookingRequestStatus.DISPUTED);

      const reportWindowMinutes = await this.applicationSettings.getDisputeReportWindowMinutes();
      if (!isDisputeReportWindowOpen(booking, reportWindowMinutes)) {
        throw new BadRequestException(
          `Problem reports must be filed within ${reportWindowMinutes} minutes of service completion`,
        );
      }

      const existingOpen = await disputeRepo
        .createQueryBuilder('d')
        .where('d.booking_id = :bookingId', { bookingId })
        .andWhere('d.status IN (:...statuses)', { statuses: OPEN_STATUSES })
        .getOne();
      if (existingOpen) {
        throw new ConflictException('This booking already has an open dispute');
      }
      this.assertEvidenceBelongsToFiler(userId, dto.evidence);
      await this.assertMessageEvidenceBelongsToBooking(bookingId, dto.evidence);

      const dispute = disputeRepo.create({
        bookingId,
        filerId: userId,
        filerType,
        category: dto.category,
        subject: dto.subject,
        description: dto.description ?? null,
        status: 'open',
        evidence: dto.evidence ?? null,
      });
      const savedDispute = await disputeRepo.save(dispute);

      booking.status = BookingRequestStatus.DISPUTED;
      await bookingRepo.save(booking);

      const detachedBatchId = await this.welperPayoutLedgerService.excludeForDispute(bookingId, queryRunner.manager);

      await queryRunner.commitTransaction();

      if (detachedBatchId) {
        await this.welperPayoutLedgerService.recalculateBatchTotals(detachedBatchId);
      }

      // NOTIFICATIONS-001: notify the OTHER party that a problem report was
      // filed. Filer already knows; we don't ping them. Body keeps the
      // dispute subject in plain language so the recipient can triage from
      // the bell without opening the page.
      const counterpartyId = booking.customerId === userId ? booking.welperId : booking.customerId;
      await this.emitDisputeNotifications(
        [counterpartyId],
        'dispute_filed',
        { subject: dto.subject },
        {
          disputeId: savedDispute.id,
          bookingId: savedDispute.bookingId,
          status: 'open',
        },
        { smsWelperId: booking.welperId },
      );

      return await this.toDto(savedDispute);
    } catch (e) {
      await queryRunner.rollbackTransaction();
      throw e;
    } finally {
      await queryRunner.release();
    }
  }

  async findByBooking(bookingId: string, userId: string): Promise<DisputeResponseDto | null> {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
    });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    if (booking.customerId !== userId && booking.welperId !== userId) {
      throw new ForbiddenException('You are not authorized to view this booking');
    }
    const dispute = await this.disputeRepo.findOne({
      where: { bookingId },
      order: { createdAt: 'DESC' },
    });
    return dispute ? await this.toDto(dispute) : null;
  }

  async findMine(
    userId: string,
    accountType: string,
    page = 1,
    limit = 20,
    /** DB dispute status (e.g. in_review). Only applied for admin list when provided. */
    statusDb?: string,
  ): Promise<{
    data: DisputeResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    page = Math.max(1, page);
    limit = Math.min(Math.max(1, limit), 100);
    const oldestFirst = accountType.toLowerCase() === 'admin' && statusDb === 'open';
    const qb = this.disputeRepo
      .createQueryBuilder('d')
      // Property name, not column name: with a join plus skip/take TypeORM
      // resolves ORDER BY through entity metadata, and `d.created_at` threw
      // "Cannot read properties of undefined (reading 'databaseName')".
      .orderBy('d.createdAt', oldestFirst ? 'ASC' : 'DESC')
      .addOrderBy('d.id', oldestFirst ? 'ASC' : 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (accountType.toLowerCase() === 'admin' && statusDb) {
      qb.andWhere('d.status = :disputeStatus', { disputeStatus: statusDb });
    }

    if (accountType.toLowerCase() !== 'admin') {
      qb.innerJoin(BookingRequest, 'b', 'b.id = d.booking_id').where(
        '(b.customer_id = :userId OR b.welper_id = :userId)',
        { userId },
      );
    }

    const [disputes, total] = await qb.getManyAndCount();
    const totalPages = Math.ceil(total / limit) || 1;

    const isAdmin = accountType.toLowerCase() === 'admin';
    let bookingById = new Map<string, BookingRequest>();
    if (isAdmin && disputes.length > 0) {
      const ids = [...new Set(disputes.map((d) => d.bookingId))];
      const bookings = await this.bookingRepo.find({ where: { id: In(ids) } });
      bookingById = new Map(bookings.map((b) => [b.id, b]));
    }

    const data = await Promise.all(
      disputes.map((d) =>
        this.toDto(d, {
          booking: bookingById.get(d.bookingId),
          includeStaffFlags: isAdmin,
        }),
      ),
    );

    return {
      data,
      total,
      page,
      limit,
      totalPages,
    };
  }

  async findById(disputeId: string, userId: string, accountType?: string): Promise<DisputeResponseDto> {
    const dispute = await this.disputeRepo.findOne({
      where: { id: disputeId },
      relations: {},
    });
    if (!dispute) {
      throw new NotFoundException('Dispute not found');
    }
    const booking = await this.bookingRepo.findOne({
      where: { id: dispute.bookingId },
    });
    if (accountType?.toLowerCase() === 'admin') {
      const dto = await this.toDto(dispute, {
        booking,
        includeStaffFlags: true,
      });
      if (booking) {
        const [customer, welper, resolutionRow, captured] = await Promise.all([
          this.buildParticipantSummary(booking.customerId, 'customer'),
          this.buildParticipantSummary(booking.welperId, 'welper'),
          this.resolutionRepo.findOne({ where: { disputeId: dispute.id } }),
          this.paymentService.getTotalCapturedForBooking(booking.id),
        ]);
        dto.customer = customer;
        dto.welper = welper;
        if (resolutionRow) {
          dto.resolution = this.resolutionToSummary(resolutionRow);
          dto.recoveryTask = await this.paymentService.getRecoveryTaskForResolution(resolutionRow.id);
        }
        if (captured) dto.capturedPayment = captured;
      }
      return dto;
    }
    if (!booking || (booking.customerId !== userId && booking.welperId !== userId)) {
      throw new ForbiddenException('You are not authorized to view this dispute');
    }
    const dto = await this.toDto(dispute);
    const resolution = await this.resolutionRepo.findOne({ where: { disputeId: dispute.id } });
    // Only a finished resolution is an outcome; one still waiting on a refund is not.
    if (resolution?.resolvedAt && resolution.workflowStatus === 'completed') {
      const isRefund =
        resolution.resolutionType === 'refund' || resolution.resolutionType === 'partial_refund';
      dto.outcome = {
        resolutionType: resolution.resolutionType,
        refundStatus: isRefund ? resolution.refundStatus : null,
        refundAmount:
          isRefund && booking.customerId === userId && resolution.refundAmount != null
            ? Number(resolution.refundAmount)
            : null,
        resolvedAt: resolution.resolvedAt.toISOString(),
      };
    }
    return dto;
  }

  /**
   * The other party's side of a dispute. Only the participant who did not file
   * it, only while it is open, and only once: the admin reads what was sent,
   * not a later edit.
   */
  async respond(disputeId: string, userId: string, dto: RespondToDisputeDto): Promise<DisputeResponseDto> {
    const dispute = await this.disputeRepo.findOne({ where: { id: disputeId } });
    if (!dispute) {
      throw new NotFoundException('Dispute not found');
    }
    const booking = await this.bookingRepo.findOne({ where: { id: dispute.bookingId } });
    if (!booking || (booking.customerId !== userId && booking.welperId !== userId)) {
      throw new ForbiddenException('You are not authorized to view this dispute');
    }
    if (dispute.filerId === userId) {
      throw new ForbiddenException('Only the other person on the booking can answer this report');
    }
    if (dispute.respondedAt) {
      throw new ConflictException({
        message: 'This report has already been answered',
        code: DISPUTE_ALREADY_ANSWERED,
      });
    }
    if (dispute.status !== 'open') {
      throw new ConflictException({
        message: 'This report is no longer open for an answer',
        code: DISPUTE_NOT_OPEN,
      });
    }
    this.assertEvidenceBelongsToFiler(userId, dto.evidence);
    await this.assertMessageEvidenceBelongsToBooking(dispute.bookingId, dto.evidence);

    // Conditional update: two requests at once, or a resolution landing in
    // between, leave exactly one answer on an open dispute.
    const result = await this.disputeRepo
      .createQueryBuilder()
      .update(Dispute)
      .set({
        responseText: dto.message,
        responseEvidence: dto.evidence?.length ? dto.evidence : null,
        respondedAt: new Date(),
      })
      .where('id = :id', { id: disputeId })
      .andWhere('responded_at IS NULL')
      .andWhere('status = :status', { status: 'open' })
      .execute();
    if (!result.affected) {
      throw new ConflictException({
        message: 'This report has already been answered',
        code: DISPUTE_ALREADY_ANSWERED,
      });
    }

    await this.emitDisputeNotifications(
      [dispute.filerId],
      'dispute_answered',
      { subject: dispute.subject },
      { disputeId: dispute.id, bookingId: dispute.bookingId, status: dispute.status },
    );

    return this.findById(disputeId, userId);
  }

  /**
   * DISPUTES-001 (Day 16): mints a 15-min presigned PUT URL for evidence
   * upload. The FE PUTs bytes directly to S3, then submits the returned `key`
   * as part of `evidence[]` on dispute create.
   *
   * Key shape: `disputes/<userId>/<uuid>.<ext>` — namespaced by user so a
   * stolen key can't reach another user's evidence; uuid prevents collisions
   * across reports; the original extension preserved for content sniffing.
   *
   * Validation already happened in the DTO (whitelisted contentType, sane
   * sizeBytes); we still defend against a missing extension and a degraded
   * presigner. Returns 503 when the presigner isn't configured — better than
   * a hopeful URL that won't actually upload.
   */
  async presignEvidenceUpload(
    userId: string,
    dto: DisputeEvidencePresignRequestDto,
  ): Promise<DisputeEvidencePresignResponseDto> {
    if (!this.s3Presigner.isConfigured()) {
      throw new ServiceUnavailableException('Evidence upload is not available right now. Try again in a few minutes.');
    }

    // Pull a clean extension. The DTO `fileName` is a hint — we sanitise; if
    // there's no usable extension we fall back to a content-type-derived one.
    const ext = this.extensionFor(dto.fileName, dto.contentType);
    const key = `disputes/${userId}/${randomUUID()}.${ext}`;

    const uploadUrl = await this.s3Presigner.presignPut(key, dto.contentType);
    if (!uploadUrl) {
      throw new ServiceUnavailableException('Could not generate an upload URL. Try again in a few minutes.');
    }

    return {
      uploadUrl,
      key,
      contentType: dto.contentType,
      ttlSeconds: this.s3Presigner.getTtlSeconds(),
    };
  }

  private extensionFor(fileName: string, contentType: string): string {
    const lower = fileName.toLowerCase();
    const dot = lower.lastIndexOf('.');
    if (dot !== -1 && dot < lower.length - 1) {
      const ext = lower.slice(dot + 1).replace(/[^a-z0-9]/g, '');
      if (ext.length > 0 && ext.length <= 8) return ext;
    }
    switch (contentType) {
      case 'image/jpeg':
        return 'jpg';
      case 'image/png':
        return 'png';
      case 'image/webp':
        return 'webp';
      case 'image/heic':
        return 'heic';
      case 'application/pdf':
        return 'pdf';
      default:
        return 'bin';
    }
  }

  async refundPreview(disputeId: string) {
    const dispute = await this.disputeRepo.findOne({ where: { id: disputeId } });
    if (!dispute) throw new NotFoundException('Dispute not found');
    if (!RESOLVABLE_STATUSES.includes(dispute.status)) {
      throw new ConflictException('This dispute is no longer open for a decision. Refresh the case.');
    }
    return this.paymentService.getRefundPreview(dispute.bookingId);
  }

  /** Admin/support: create a resolution, resolve dispute, and transition booking out of disputed. */
  async createResolution(
    disputeId: string,
    adminUserId: string,
    dto: CreateResolutionDto,
  ): Promise<{
    id: string;
    disputeId: string;
    resolutionType: string;
    notes: string | null;
    refundAmount: number | null;
    resolvedAt: string;
    bookingId: string;
    bookingStatus: 'completed' | 'cancelled' | 'disputed' | 'in_progress';
    stripeRefund: StripeRefundOutcome;
    workflowStatus?: string;
    stripeDashboardActions?: Array<Record<string, unknown>>;
  }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    let transactionCommitted = false;
    try {
      const disputeRepo = queryRunner.manager.getRepository(Dispute);
      const resolutionRepo = queryRunner.manager.getRepository(Resolution);
      const bookingRepo = queryRunner.manager.getRepository(BookingRequest);

      const dispute = await disputeRepo
        .createQueryBuilder('d')
        .setLock('pessimistic_write')
        .where('d.id = :id', { id: disputeId })
        .getOne();
      if (!dispute) {
        throw new NotFoundException('Dispute not found');
      }
      if (!RESOLVABLE_STATUSES.includes(dispute.status)) {
        throw new BadRequestException('Dispute is not in a resolvable status');
      }
      const existing = await resolutionRepo.findOne({ where: { disputeId } });
      if (existing) {
        throw new ConflictException('This dispute already has a resolution');
      }

      const booking = await bookingRepo
        .createQueryBuilder('b')
        .setLock('pessimistic_write')
        .where('b.id = :id', { id: dispute.bookingId })
        .getOne();
      if (!booking) {
        throw new NotFoundException('Booking not found for this dispute');
      }
      if ((dto.expectedUpdatedAt && dispute.updatedAt.toISOString() !== dto.expectedUpdatedAt) ||
          (dto.expectedBookingStatus && booking.status !== dto.expectedBookingStatus)) {
        throw new ConflictException('The case or booking changed. Review the latest evidence and booking status.');
      }
      const canResolveAfterParticipantCancel =
        booking.status === BookingRequestStatus.CANCELLED && RESOLVABLE_STATUSES.includes(dispute.status);

      if (booking.status !== BookingRequestStatus.DISPUTED && !canResolveAfterParticipantCancel) {
        throw new BadRequestException(
          'Booking must be in disputed status to apply a dispute resolution (unless cancelled while the dispute is still open)',
        );
      }

      if (dto.resolutionType !== 'partial_refund' && dto.refundAmount !== undefined) {
        throw new BadRequestException('Only partial refunds accept a custom amount');
      }
      let refundSnapshot: RefundDecisionSnapshot | null = null;
      if (dto.resolutionType === 'refund' || dto.resolutionType === 'partial_refund') {
        if (!Number.isSafeInteger(dto.expectedRefundableCents) || !dto.expectedCurrency) {
          throw new BadRequestException('Review the available refund balance first');
        }
        let requestedTargetCents: number | undefined;
        if (dto.resolutionType === 'partial_refund') {
          try {
            requestedTargetCents = majorCurrencyUnitsToCents(dto.refundAmount!);
            if (!Number.isSafeInteger(requestedTargetCents) || requestedTargetCents / 100 !== dto.refundAmount) {
              throw new Error('Invalid precision');
            }
          } catch {
            throw new BadRequestException('Invalid partial refund amount');
          }
        }
        refundSnapshot = await this.paymentService.getRefundDecisionSnapshot(booking.id, requestedTargetCents);
        const remaining = refundSnapshot.capturedTotalCents - refundSnapshot.refundedBaselineCents;
        if (remaining !== dto.expectedRefundableCents || refundSnapshot.currency.toUpperCase() !== dto.expectedCurrency) {
          throw new ConflictException('The refundable balance changed. Review the current balance before confirming.');
        }
        if (canResolveAfterParticipantCancel && dto.bookingOutcome !== 'cancelled') {
          throw new ConflictException('This booking was cancelled. Refresh the case before confirming.');
        }
      }

      // Cancelling without a refund would keep the customer charged and never pay the Welper.
      if (!refundSnapshot && dto.bookingOutcome === 'cancelled' && booking.status !== BookingRequestStatus.CANCELLED) {
        const captured = await queryRunner.manager.getRepository(BookingPayment).count({
          where: [
            { bookingId: booking.id, status: BookingPaymentRecordStatus.CAPTURED },
            { bookingId: booking.id, capturedAt: Not(IsNull()) },
          ],
        });
        if (captured > 0) {
          throw new BadRequestException(
            'This booking has a captured payment. Record a refund decision to cancel it, or keep the booking.',
          );
        }
      }

      const now = new Date();
      const resolution = resolutionRepo.create({
        disputeId,
        resolutionType: dto.resolutionType,
        notes: dto.notes ?? null,
        refundAmount: dto.refundAmount ?? null,
        resolvedById: adminUserId,
        resolvedAt: now,
        workflowStatus: refundSnapshot ? 'awaiting_refund' : 'completed',
        refundBaselineCents: refundSnapshot?.refundedBaselineCents ?? null,
        refundTargetCents: refundSnapshot?.additionalRefundTargetCents ?? null,
        refundConfirmedCents: 0,
        pendingBookingOutcome: refundSnapshot ? (dto.bookingOutcome ?? 'completed') : null,
        refundException: null,
        recommendedRefundAllocation: refundSnapshot?.allocation ?? null,
        stripeLastSyncedAt: refundSnapshot ? now : null,
        refundStatus: refundSnapshot ? 'pending' : 'not_applicable',
        refundMessage: refundSnapshot
          ? 'Issue the recommended refund in Stripe Dashboard. Welpco will close this dispute after confirmation.'
          : null,
        refundsCreated: 0,
        refundAttemptedAt: refundSnapshot ? now : null,
      });
      const saved = await resolutionRepo.save(resolution);

      if (refundSnapshot) {
        dispute.status = 'awaiting_refund';
        await disputeRepo.save(dispute);
        await queryRunner.commitTransaction();
        transactionCommitted = true;
        await this.adminAuditService.record(adminUserId, 'dispute.refund_decision', {
          disputeId,
          bookingId: booking.id,
          resolutionType: dto.resolutionType,
          bookingOutcome: canResolveAfterParticipantCancel ? 'cancelled' : dto.bookingOutcome ?? 'completed',
          refundBaselineCents: refundSnapshot.refundedBaselineCents,
          refundTargetCents: refundSnapshot.additionalRefundTargetCents,
        });
        await this.emitDisputeNotifications(
          [booking.customerId, booking.welperId],
          'refund_decision_recorded',
          { subject: 'Refund decision recorded' },
          {
            disputeId,
            bookingId: booking.id,
            status: 'awaiting_refund',
            kind: 'refund_decision_recorded',
          },
        );
        return {
          id: saved.id,
          disputeId: saved.disputeId,
          resolutionType: saved.resolutionType,
          notes: saved.notes ?? null,
          refundAmount: saved.refundAmount != null ? Number(saved.refundAmount) : null,
          resolvedAt: saved.resolvedAt!.toISOString(),
          bookingId: booking.id,
          bookingStatus: canResolveAfterParticipantCancel ? 'cancelled' : 'disputed',
          stripeRefund: {
            status: 'pending',
            message: saved.refundMessage ?? undefined,
          },
          workflowStatus: saved.workflowStatus,
          stripeDashboardActions: refundSnapshot.allocation,
        };
      }

      dispute.status = 'resolved';
      await disputeRepo.save(dispute);

      if (booking.status === BookingRequestStatus.CANCELLED) {
        await queryRunner.commitTransaction();
        transactionCommitted = true;
        const stripeRefund: StripeRefundOutcome = { status: 'not_applicable' };
        await this.adminAuditService.record(adminUserId, 'dispute.resolution', {
          disputeId,
          bookingId: booking.id,
          resolutionType: dto.resolutionType,
          bookingStatus: 'cancelled',
          stripeRefundStatus: stripeRefund.status,
        });

        // NOTIFICATIONS-001: resolution lands on BOTH parties. Voice:
        // concrete, action-oriented. If a refund is in flight, surface that
        // fact so the customer doesn't refresh the page wondering.
        await this.emitDisputeResolvedNotifications(
          [booking.customerId, booking.welperId],
          dto.resolutionType,
          stripeRefund.status,
          { disputeId, bookingId: booking.id, status: 'resolved' },
          { smsWelperId: booking.welperId },
        );
        await this.emitBookingLifecycleNotifications(booking, 'booking_cancelled', 'dispute_cancelled');

        return {
          id: saved.id,
          disputeId: saved.disputeId,
          resolutionType: saved.resolutionType,
          notes: saved.notes ?? null,
          refundAmount: saved.refundAmount != null ? Number(saved.refundAmount) : null,
          resolvedAt: saved.resolvedAt!.toISOString(),
          bookingId: booking.id,
          bookingStatus: 'cancelled',
          stripeRefund,
        };
      }

      const nextStatus =
        dto.bookingOutcome === 'cancelled'
          ? BookingRequestStatus.CANCELLED
          : await this.statusAfterDisputeWithoutCancellation(queryRunner.manager, booking.id);
      const bookingOutcome =
        nextStatus === BookingRequestStatus.CANCELLED
          ? ('cancelled' as const)
          : nextStatus === BookingRequestStatus.IN_PROGRESS
            ? ('in_progress' as const)
            : ('completed' as const);
      validateTransition(booking.status, nextStatus);

      booking.status = nextStatus;
      if (nextStatus === BookingRequestStatus.CANCELLED) {
        if (booking.promo) await queryRunner.manager.getRepository(PromoRedemption).update({ bookingId: booking.id, state: 'reserved' }, { state: 'released' });
        booking.cancelledAt = now;
        booking.cancelledBy = adminUserId;
        booking.cancellationReason = 'Resolved as cancelled (dispute)';
      }
      await bookingRepo.save(booking);

      await queryRunner.commitTransaction();
      transactionCommitted = true;
      if (nextStatus === BookingRequestStatus.COMPLETED) {
        // The decision is saved. A failure here must not hide it or skip the steps below;
        // the payment sweep settles the booking later.
        try {
          await this.paymentService.tryCompletePaymentReleasedForBooking(booking.id);
        } catch (err) {
          this.logger.error(`Could not settle booking ${booking.id} after dispute resolution: ${(err as Error).message}`);
        }
      }
      if (nextStatus === BookingRequestStatus.CANCELLED) {
        // Release a card hold that was never captured; captured rows are left alone.
        try {
          await this.paymentService.onBookingCanceled(booking.id);
        } catch (err) {
          this.logger.warn(
            `Could not release the card hold for booking ${booking.id} after dispute cancellation: ${(err as Error).message}`,
          );
        }
      }
      const stripeRefund: StripeRefundOutcome = { status: 'not_applicable' };
      await this.adminAuditService.record(adminUserId, 'dispute.resolution', {
        disputeId,
        bookingId: booking.id,
        resolutionType: dto.resolutionType,
        bookingStatus: bookingOutcome,
        stripeRefundStatus: stripeRefund.status,
      });

      // NOTIFICATIONS-001: notify both parties about the resolution outcome.
      // The body adapts to whether a refund is involved so the customer
      // immediately understands their card situation.
      await this.emitDisputeResolvedNotifications(
        [booking.customerId, booking.welperId],
        dto.resolutionType,
        stripeRefund.status,
        { disputeId, bookingId: booking.id, status: 'resolved' },
        { smsWelperId: booking.welperId },
      );
      if (nextStatus === BookingRequestStatus.COMPLETED) {
        await this.emitBookingLifecycleNotifications(booking, 'booking_completed', 'dispute_completed');
      } else if (nextStatus === BookingRequestStatus.IN_PROGRESS) {
        await this.emitReceiptNeededNotification(booking);
      } else {
        await this.emitBookingLifecycleNotifications(booking, 'booking_cancelled', 'dispute_cancelled');
      }

      if (nextStatus === BookingRequestStatus.COMPLETED) {
        await this.welperPayoutLedgerService.restoreAfterDisputeResolved(booking.id);
      }

      return {
        id: saved.id,
        disputeId: saved.disputeId,
        resolutionType: saved.resolutionType,
        notes: saved.notes ?? null,
        refundAmount: saved.refundAmount != null ? Number(saved.refundAmount) : null,
        resolvedAt: saved.resolvedAt!.toISOString(),
        bookingId: booking.id,
        bookingStatus: bookingOutcome,
        stripeRefund,
      };
    } catch (e) {
      if (!transactionCommitted) {
        await queryRunner.rollbackTransaction();
      }
      throw e;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Wave 2 (BFF): the original filer withdraws their own dispute before
   * admin resolves it. Soft-status change — the dispute row stays, status
   * flips to `withdrawn`, and the booking is sent back to a normal
   * post-service state (COMPLETED) so the welper can still receive payment.
   *
   * Authorization contract:
   *  - Only the filer (`dispute.filerId`) may withdraw. Not the other party.
   *    Not admins (admins use `createResolution` instead).
   *  - Only when the dispute is in `WITHDRAWABLE_STATUSES`. Once admin has
   *    escalated or finalised, the participant loses the unilateral exit.
   *  - Returns 404 to non-participants so we don't reveal dispute existence.
   *
   * Audit emission: emits a `dispute.withdrawn` admin-audit row so support
   * can see the trail even though the actor is a participant (the actor id
   * is the filer, not staff). This matches the pattern used by
   * `createResolution`'s `dispute.resolution` record.
   */
  async withdraw(disputeId: string, userId: string): Promise<DisputeResponseDto> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    let committed = false;
    try {
      const disputeRepo = queryRunner.manager.getRepository(Dispute);
      const bookingRepo = queryRunner.manager.getRepository(BookingRequest);

      const dispute = await disputeRepo
        .createQueryBuilder('d')
        .setLock('pessimistic_write')
        .where('d.id = :id', { id: disputeId })
        .getOne();
      if (!dispute) {
        throw new NotFoundException('Dispute not found');
      }
      if (dispute.filerId !== userId) {
        // Not the filer — could be the counter-party or someone unrelated.
        // Both get 403; we don't enumerate "you're a participant but not the
        // filer" vs "you're nothing to this booking".
        throw new ForbiddenException('Only the dispute filer can withdraw it');
      }
      if (!WITHDRAWABLE_STATUSES.includes(dispute.status)) {
        throw new BadRequestException(
          `This dispute is in status "${dispute.status}" and can no longer be withdrawn. Contact support if needed.`,
        );
      }
      // Capture the pre-withdraw status BEFORE mutating, so the audit row
      // records what the participant withdrew FROM (open vs in_review).
      const previousStatus = dispute.status;

      const booking = await bookingRepo
        .createQueryBuilder('b')
        .setLock('pessimistic_write')
        .where('b.id = :id', { id: dispute.bookingId })
        .getOne();

      dispute.status = 'withdrawn';
      const savedDispute = await disputeRepo.save(dispute);

      // If the booking is still in DISPUTED, send it back to where it was:
      // completed when a service receipt exists, otherwise in progress so the
      // welper can still submit the receipt and be paid. If the booking is in
      // another state (already cancelled, etc.), leave it alone — we don't
      // want to silently change a participant-cancelled booking back to
      // active.
      if (booking && booking.status === BookingRequestStatus.DISPUTED) {
        const restoredStatus = await this.statusAfterDisputeWithoutCancellation(queryRunner.manager, booking.id);
        validateTransition(booking.status, restoredStatus);
        booking.status = restoredStatus;
        if (restoredStatus === BookingRequestStatus.COMPLETED && booking.completedAt == null) {
          booking.completedAt = new Date();
        }
        await bookingRepo.save(booking);
      }

      await queryRunner.commitTransaction();
      committed = true;
      if (booking?.status === BookingRequestStatus.COMPLETED) {
        await this.paymentService.tryCompletePaymentReleasedForBooking(dispute.bookingId);
        await this.welperPayoutLedgerService.restoreAfterDisputeResolved(dispute.bookingId);
      }

      // Audit log: keep a trail even though the actor isn't staff. Same audit
      // table the resolution flow writes to — search by `action =
      // 'dispute.withdrawn'` for the full history.
      await this.adminAuditService.record(userId, 'dispute.withdrawn', {
        disputeId,
        bookingId: dispute.bookingId,
        previousStatus,
        bookingRestoredToCompleted: booking?.status === BookingRequestStatus.COMPLETED,
        bookingRestoredToInProgress: booking?.status === BookingRequestStatus.IN_PROGRESS,
      });

      // NOTIFICATIONS-001 (Wave 2 withdraw path): the COUNTERPARTY needs to
      // know the report was retracted — they may have been preparing a
      // response. Filer doesn't get pinged for their own action.
      if (booking) {
        const counterpartyId = booking.customerId === userId ? booking.welperId : booking.customerId;
        await this.emitDisputeNotifications(
          [counterpartyId],
          'dispute_withdrawn',
          { subject: dispute.subject ?? undefined },
          { disputeId, bookingId: dispute.bookingId, status: 'withdrawn' },
        );
        if (booking.status === BookingRequestStatus.COMPLETED) {
          await this.emitBookingLifecycleNotifications(booking, 'booking_completed', 'dispute_withdrawn_completed');
        } else if (booking.status === BookingRequestStatus.IN_PROGRESS) {
          await this.emitReceiptNeededNotification(booking);
        }
      }

      return await this.toDto(savedDispute);
    } catch (e) {
      if (!committed) await queryRunner.rollbackTransaction();
      throw e;
    } finally {
      await queryRunner.release();
    }
  }

  async reconcileResolutionRefund(disputeId: string, adminUserId: string): Promise<DisputeResolutionSummaryDto> {
    const dispute = await this.disputeRepo.findOne({ where: { id: disputeId } });
    if (!dispute) throw new NotFoundException('Dispute not found');
    const resolution = await this.resolutionRepo.findOne({ where: { disputeId } });
    if (!resolution) throw new NotFoundException('Resolution not found');
    if (resolution.resolutionType !== 'refund' && resolution.resolutionType !== 'partial_refund') {
      throw new BadRequestException('This resolution does not include a refund');
    }
    await this.paymentService.reconcileExternalRefunds(dispute.bookingId);
    const refreshed = await this.resolutionRepo.findOne({ where: { id: resolution.id } });
    if (!refreshed) throw new NotFoundException('Resolution not found after reconciliation');
    await this.adminAuditService.record(adminUserId, 'dispute.refund_reconcile', {
      disputeId,
      bookingId: dispute.bookingId,
      resolutionId: resolution.id,
      workflowStatus: refreshed.workflowStatus,
      refundStatus: refreshed.refundStatus,
      refundConfirmedCents: refreshed.refundConfirmedCents,
    });
    return this.resolutionToSummary(refreshed);
  }

  /** Records the amount Stripe actually refunded as the decision, to clear an over-refund exception. */
  async acceptConfirmedRefund(disputeId: string, adminUserId: string, expectedConfirmedCents: number): Promise<DisputeResolutionSummaryDto> {
    const dispute = await this.disputeRepo.findOne({ where: { id: disputeId } });
    if (!dispute) throw new NotFoundException('Dispute not found');
    const resolution = await this.resolutionRepo.findOne({ where: { disputeId } });
    if (!resolution) throw new NotFoundException('Resolution not found');
    await this.paymentService.reconcileExternalRefunds(dispute.bookingId);
    const change = await this.paymentService.acceptConfirmedRefund(dispute.bookingId, disputeId, expectedConfirmedCents);
    const refreshed = await this.resolutionRepo.findOne({ where: { id: resolution.id } });
    if (!refreshed) throw new NotFoundException('Resolution not found after reconciliation');
    await this.adminAuditService.record(adminUserId, 'dispute.refund_decision.amended', {
      disputeId,
      bookingId: dispute.bookingId,
      resolutionId: resolution.id,
      previousRefundTargetCents: change.previousTargetCents,
      refundTargetCents: change.targetCents,
      workflowStatus: refreshed.workflowStatus,
    });
    return this.resolutionToSummary(refreshed);
  }
}
