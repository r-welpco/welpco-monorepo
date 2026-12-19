import { BookingReschedule } from './entities/booking-reschedule.entity';
import { dueRequest, listStatus, requestExpired } from './request-expiry';
import { addDays, todayIn } from './booking-series-schedule';
import { isWelperAccountMarketplaceEligible } from '../service-discovery/welper-marketplace-eligibility.util';
import { ProfileVisibility } from '../profile-management/entities/profile-visibility.enum';
import { ProfileCompletionStatus } from '../profile-management/entities/profile-completion-status.enum';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Inject,
  ServiceUnavailableException,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, EntityManager, In, IsNull, QueryRunner, Repository } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from './entities/booking-request.entity';
import { BookingServiceReceipt } from './entities/booking-service-receipt.entity';
import { CreateBookingRequestDto } from './dto/create-booking-request.dto';
import {
  BOOKING_GROUPS,
  BOOKING_GROUP_NAMES,
  BookingListQueryDto,
  type BookingGroup,
} from './dto/booking-list-query.dto';
import { BookingResponseDto } from './dto/booking-response.dto';
import { computeWelperGrossCentsFromCustomerSubtotal } from './booking-pricing';
import { assertSchedule, isValidIanaTimeZone, scheduledTimeToUtcMs, serviceTimeZone } from './booking-schedule-time';
import { SubmitServiceReceiptDto } from './dto/submit-service-receipt.dto';
import {
  ConfirmServiceReceiptResponseDto,
  ServiceReceiptDraftDto,
} from './dto/service-receipt.dto';
import { ServiceReceiptDto, ReceiptEvidenceFileDto } from './dto/service-receipt-summary.dto';
import { S3UrlPresignerService } from '../../clients/s3';
import { newReceiptEvidenceKey, receiptEvidenceFiles } from './receipt-evidence';
import type {
  ReceiptEvidencePresignRequestDto,
  ReceiptEvidencePresignResponseDto,
} from './dto/receipt-evidence-presign.dto';
import { ServiceOfferingService } from '../profile-management/service-offering/service-offering.service';
import { ServiceQuestionsService } from '../content-management/service-questions/service-questions.service';
import { Question, QuestionType } from '../content-management/entities/question.entity';
import { AvailabilityService, excludeTime } from '../profile-management/availability/availability.service';
import { NotificationService } from '../notification/notification.service';
import { NotificationCategory } from '../notification/entities';
import { PaymentService } from '../payment/payment.service';
import { CustomerProfileService } from '../profile-management/customer-profile/customer-profile.service';
import { WelperProfileService } from '../profile-management/welper-profile/welper-profile.service';
import { formatWelperDisplayNameForCustomer } from '../../common/display-name.util';
import { UsersService } from '../user-management/users/users.service';
import { UserBlockService } from '../user-management/users/user-block.service';
import { BackgroundCheckService } from '../safety-verification/background-check.service';
import { StripeConnectService } from '../payment/stripe-connect.service';
import { PayoutMethodChoice } from '../profile-management/entities/payout-method-choice.enum';
import { ApplicationSettingsService } from '../payment/application-settings.service';
import { BookingTaxService } from '../payment/booking-tax.service';
import type { BookingTaxContext } from '../payment/booking-tax.types';
import { validateTransition, getValidTransitions } from './booking-state-machine';
import type { ServiceQuestion } from '../content-management/entities/service-question.entity';
import {
  MIN_BOOKING_DURATION_MINUTES,
  RECEIPT_CHECKOUT_FUTURE_GRACE_MINUTES,
  snapReceiptBillingWindow,
  customerHourlyChargeFromWelperRate,
} from './booking-pricing';
import { getDisputeReportDeadlineAt } from './dispute-report-window';
import { customerProfileAddressToBookingRecord } from './booking-address.util';
import { resolveServiceTaxAddress } from '../payment/booking-tax-address.util';
import type { Address } from '../../common/types';
import { getBookingNotificationCopy, type BookingEmailType, type BookingEmailVariables } from '@welpco/email';
import { getSmsBody, type SmsTemplateType } from '@welpco/sms';
import {
  buildBookingActionUrl,
  buildDashboardActionUrl,
  getFrontendBaseUrl,
} from '../notification/notification-locale.helper';
import { JobPostingService } from '../job-posting/job-posting.service';
import { PromotionsService } from '../promotions/promotions.service';
import { promoPricing } from '../promotions/promo-pricing';

/** Hours before scheduled time when free cancellation is no longer possible */
const FREE_CANCELLATION_HOURS = 24;
const BUSY_STATUSES = [BookingRequestStatus.PENDING, BookingRequestStatus.ACCEPTED, BookingRequestStatus.IN_PROGRESS];
const MAX_RECEIPT_BILLING_MINUTES = 720;
/** Check-in opens this long before service; late check-in remains supported. */
const SERVICE_START_EARLY_WINDOW_MINUTES = 60;
const RECEIPT_SCHEDULE_GRACE_AFTER_MINUTES = 120;
const MAX_BOOKING_ANSWER_KEYS = 100;
const MAX_BOOKING_ANSWER_STRING_LENGTH = 2000;
const MAX_BOOKING_ANSWERS_JSON_LENGTH = 20000;

type BookingAnswerValue = string | number | boolean;

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    private readonly promotionsService: PromotionsService,
    @InjectRepository(BookingRequest)
    private readonly bookingRepo: Repository<BookingRequest>,
    @InjectRepository(BookingServiceReceipt)
    private readonly serviceReceiptRepo: Repository<BookingServiceReceipt>,
    private readonly dataSource: DataSource,
    private readonly serviceOfferingService: ServiceOfferingService,
    private readonly serviceQuestionsService: ServiceQuestionsService,
    private readonly availabilityService: AvailabilityService,
    private readonly notificationService: NotificationService,
    private readonly paymentService: PaymentService,
    private readonly applicationSettings: ApplicationSettingsService,
    private readonly bookingTaxService: BookingTaxService,
    private readonly customerProfileService: CustomerProfileService,
    private readonly welperProfileService: WelperProfileService,
    private readonly usersService: UsersService,
    private readonly s3Presigner: S3UrlPresignerService,
    private readonly backgroundCheckService: BackgroundCheckService,
    private readonly stripeConnectService: StripeConnectService,
    @Inject(forwardRef(() => JobPostingService))
    private readonly jobPostingService: JobPostingService,
    private readonly userBlockService: UserBlockService,
  ) {}

  // ─── Helpers ──────────────────────────────────────────────────────────

  /** Home services are always at the customer's profile address. */
  private async resolveCustomerServiceAddress(customerId: string): Promise<Record<string, string>> {
    const profile = await this.customerProfileService.findByCustomerId(customerId);
    const profileAddress = profile?.address as Address | null | undefined;
    if (!profileAddress) {
      throw new BadRequestException(
        'Add a complete home address in Settings before booking.',
      );
    }

    const bookingAddress = customerProfileAddressToBookingRecord(profileAddress);
    if (!resolveServiceTaxAddress(bookingAddress, null)) {
      throw new BadRequestException(
        'Your profile address must include street, city, province, and postal code before booking.',
      );
    }

    return bookingAddress;
  }

  private isServiceQuestionVisible(
    sq: ServiceQuestion,
    answers: Record<string, BookingAnswerValue>,
  ): boolean {
    const cl = sq.conditionalLogic;
    if (!cl?.showIf) return true;
    return answers[cl.showIf.questionId] === cl.showIf.value;
  }

  private isEmptyAnswer(value: BookingAnswerValue | undefined): boolean {
    if (value === undefined || value === null) return true;
    if (typeof value === 'string') return value.trim() === '';
    return false;
  }

  private assertAnswersPayloadReasonable(
    answers: Record<string, BookingAnswerValue>,
  ): void {
    if (Object.keys(answers).length > MAX_BOOKING_ANSWER_KEYS) {
      throw new BadRequestException('Too many booking question answers');
    }

    let serializedLength = 0;
    try {
      serializedLength = JSON.stringify(answers).length;
    } catch {
      throw new BadRequestException('Invalid booking question answers');
    }
    if (serializedLength > MAX_BOOKING_ANSWERS_JSON_LENGTH) {
      throw new BadRequestException('Booking question answers are too large');
    }
  }

  private normalizeAnswerValue(
    value: BookingAnswerValue | undefined,
    question?: Question | null,
  ): BookingAnswerValue | undefined {
    if (this.isEmptyAnswer(value)) return undefined;
    if (!question) return value;

    if (question.type === QuestionType.NUMBER) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new BadRequestException(`Invalid answer for: ${question.label}`);
      }
      const rules = question.validationRules;
      if (rules?.min !== undefined && value < rules.min) {
        throw new BadRequestException(`Invalid answer for: ${question.label}`);
      }
      if (rules?.max !== undefined && value > rules.max) {
        throw new BadRequestException(`Invalid answer for: ${question.label}`);
      }
      return value;
    }

    if (question.type === QuestionType.BOOLEAN) {
      if (typeof value !== 'boolean') {
        throw new BadRequestException(`Invalid answer for: ${question.label}`);
      }
      return value;
    }

    if (typeof value !== 'string') {
      throw new BadRequestException(`Invalid answer for: ${question.label}`);
    }

    const stringValue = value.trim();
    if (stringValue.length > MAX_BOOKING_ANSWER_STRING_LENGTH) {
      throw new BadRequestException(`Answer is too long for: ${question.label}`);
    }

    if (question.type === QuestionType.CHOICE) {
      const allowed = question.options?.some((opt) => opt.value === stringValue);
      if (!allowed) {
        throw new BadRequestException(`Invalid answer for: ${question.label}`);
      }
      return stringValue;
    }

    if (question.type === QuestionType.DATE) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(stringValue);
      if (!match) {
        throw new BadRequestException(`Invalid date answer for: ${question.label}`);
      }
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
      if (month < 1 || month > 12 || day < 1 || day > daysInMonth) {
        throw new BadRequestException(`Invalid date answer for: ${question.label}`);
      }
      return stringValue;
    }

    if (question.type === QuestionType.TIME) {
      if (!/^\d{2}:\d{2}$/.test(stringValue)) {
        throw new BadRequestException(`Invalid time answer for: ${question.label}`);
      }
      const [hoursRaw, minutesRaw] = stringValue.split(':');
      const hours = Number(hoursRaw);
      const minutes = Number(minutesRaw);
      if (hours > 23 || minutes > 59) {
        throw new BadRequestException(`Invalid time answer for: ${question.label}`);
      }
      return stringValue;
    }

    if (question.validationRules?.pattern) {
      try {
        if (!new RegExp(question.validationRules.pattern).test(stringValue)) {
          throw new BadRequestException(`Invalid answer for: ${question.label}`);
        }
      } catch (error) {
        if (error instanceof BadRequestException) throw error;
        // Ignore admin-configured invalid regexes instead of blocking bookings.
      }
    }

    return stringValue;
  }

  private buildValidatedBookingAnswers(
    serviceQuestions: ServiceQuestion[],
    answers: Record<string, BookingAnswerValue>,
  ): Record<string, BookingAnswerValue> {
    this.assertAnswersPayloadReasonable(answers);
    const sanitized: Record<string, BookingAnswerValue> = {};

    for (const sq of serviceQuestions) {
      if (!this.isServiceQuestionVisible(sq, answers)) continue;

      const label = sq.question?.label ?? sq.questionId;
      const normalized = this.normalizeAnswerValue(answers[sq.questionId], sq.question);

      if (normalized === undefined) {
        if (sq.isRequired) {
          throw new BadRequestException(`Missing required answer for: ${label}`);
        }
        continue;
      }

      sanitized[sq.questionId] = normalized;
    }

    return sanitized;
  }

  /** Public wrapper for marketplace job posting question validation. */
  async validateServiceQuestionAnswers(
    serviceQuestionCategoryId: string,
    answers: Record<string, BookingAnswerValue>,
  ): Promise<Record<string, BookingAnswerValue>> {
    const serviceQuestions = await this.serviceQuestionsService.findByServiceCategory(
      serviceQuestionCategoryId,
    );
    return this.buildValidatedBookingAnswers(serviceQuestions, answers);
  }

  /** Normalize time to HH:mm for consistent API contract */
  private normalizeTime(t: string | null | undefined): string | null {
    if (t == null) return null;
    const s = String(t);
    return s.length >= 5 ? s.slice(0, 5) : s;
  }

  private toResponse(
    booking: BookingRequest,
    userId: string,
    userRole: 'customer' | 'welper',
  ): BookingResponseDto {
    if (requestExpired(booking)) {
      booking = Object.assign(new BookingRequest(), booking, {
        status: BookingRequestStatus.CANCELLED, cancellationSource: 'request_expired',
        cancelledAt: booking.requestExpiresAt,
      });
    }
    const actions = this.getAvailableActions(booking, userId, userRole);
    const checkInAvailableAt =
      booking.status === BookingRequestStatus.ACCEPTED
        ? this.getCheckInAvailableAt(booking)?.toISOString() ?? null
        : null;
    return {
      id: booking.id,
      customerId: booking.customerId,
      welperId: booking.welperId,
      serviceOfferingId: booking.serviceOfferingId,
      status: booking.status,
      answers: booking.answers,
      scheduledDate: booking.scheduledDate,
      scheduledStartTime: this.normalizeTime(booking.scheduledStartTime),
      scheduledEndTime: this.normalizeTime(booking.scheduledEndTime),
      durationMinutes: booking.durationMinutes,
      timezoneName: booking.timezoneName,
      hourlyRate: booking.hourlyRate ? Number(booking.hourlyRate) : null,
      promo: booking.promo ?? null,
      totalPrice: booking.totalPrice ? Number(booking.totalPrice) : null,
      welperEstimatedEarningsCents:
        booking.hourlyRate && booking.durationMinutes
          ? computeWelperGrossCentsFromCustomerSubtotal(
              Math.round((Math.round(Number(booking.hourlyRate) * 100) * booking.durationMinutes) / 60),
            )
          : null,
      address: booking.address,
      notes: booking.notes,
      cancellationReason: booking.cancellationReason,
      cancelledBy: booking.cancelledBy,
      requestExpiresAt: booking.requestExpiresAt?.toISOString() ?? null,
      cancellationSource: booking.cancellationSource,
      cancellationFeeCents: booking.cancellationFeeCents ?? 0,
      declineReason: booking.declineReason,
      acceptedAt: booking.acceptedAt,
      welperSeenAt: booking.welperSeenAt ?? null,
      seriesId: booking.seriesId ?? null,
      declinedAt: booking.declinedAt,
      cancelledAt: booking.cancelledAt,
      checkedInAt: booking.checkedInAt,
      checkedOutAt: booking.checkedOutAt,
      completedAt: booking.completedAt,
      paymentAuthorizationStatus: booking.paymentAuthorizationStatus,
      paymentAuthorizationDueAt: booking.paymentAuthorizationDueAt?.toISOString() ?? null,
      paymentAuthorizationDeadlineAt: booking.paymentAuthorizationDeadlineAt?.toISOString() ?? null,
      paymentAuthorizationExpiresAt: booking.paymentAuthorizationExpiresAt?.toISOString() ?? null,
      paymentAuthorizationRiskCode: booking.paymentAuthorizationRiskCode,
      paymentAuthorizationLastAttemptAt: booking.paymentAuthorizationLastAttemptAt?.toISOString() ?? null,
      paymentAuthorizationAttemptCount: booking.paymentAuthorizationAttemptCount,
      paymentAuthorizationFailureCode: booking.paymentAuthorizationFailureCode,
      paymentAuthorizationFailureMessage: booking.paymentAuthorizationFailureMessage,
      createdAt: booking.createdAt,
      updatedAt: booking.updatedAt,
      availableActions: actions,
      checkInAvailableAt,
    };
  }

  private getAvailableActions(
    booking: BookingRequest,
    userId: string,
    userRole: 'customer' | 'welper',
  ): string[] {
    const validNextStatuses = getValidTransitions(booking.status);
    const actions: string[] = [];

    for (const next of validNextStatuses) {
      if (next === BookingRequestStatus.ACCEPTED && userRole === 'welper' && booking.welperId === userId) {
        actions.push('accept');
      }
      if (next === BookingRequestStatus.DECLINED && userRole === 'welper' && booking.welperId === userId) {
        actions.push('decline');
      }
      if (next === BookingRequestStatus.CANCELLED && booking.status !== BookingRequestStatus.DISPUTED) {
        // The participant decides, not the account mode: a Welper declines a pending request instead.
        const welperPendingRequest =
          booking.welperId === userId &&
          booking.status === BookingRequestStatus.PENDING;
        if (!welperPendingRequest) {
          actions.push('cancel');
        }
      }
      if (
        next === BookingRequestStatus.IN_PROGRESS &&
        userRole === 'welper' &&
        booking.welperId === userId &&
        this.isCheckInAvailable(booking)
      ) {
        actions.push('check-in');
      }
      if (
        next === BookingRequestStatus.COMPLETED &&
        userRole === 'welper' &&
        booking.welperId === userId &&
        booking.status === BookingRequestStatus.IN_PROGRESS
      ) {
        actions.push('check-out');
      }
    }

    return actions;
  }

  private getCheckInAvailableAt(booking: BookingRequest): Date | null {
    if (
      !booking.scheduledDate ||
      !booking.scheduledStartTime ||
      (booking.timezoneName && !isValidIanaTimeZone(booking.timezoneName))
    ) {
      return null;
    }

    const scheduledStartMs = scheduledTimeToUtcMs(
      booking.scheduledDate,
      booking.scheduledStartTime,
      booking.timezoneOffsetMinutes ?? null,
      booking.timezoneName ?? null,
    );
    if (!Number.isFinite(scheduledStartMs)) {
      return null;
    }

    return new Date(
      scheduledStartMs - SERVICE_START_EARLY_WINDOW_MINUTES * 60 * 1000,
    );
  }

  private isCheckInAvailable(booking: BookingRequest, now = new Date()): boolean {
    const availableAt = this.getCheckInAvailableAt(booking);
    return availableAt !== null && now.getTime() >= availableAt.getTime();
  }

  private assertCheckInAvailable(booking: BookingRequest, now: Date): void {
    const availableAt = this.getCheckInAvailableAt(booking);
    if (!availableAt) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'BOOKING_SCHEDULE_UNAVAILABLE',
        message: 'This booking does not have a valid schedule for check-in.',
      });
    }

    if (now.getTime() < availableAt.getTime()) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'CHECK_IN_TOO_EARLY',
        message: 'Check-in is not available yet.',
        availableAt: availableAt.toISOString(),
      });
    }
  }

  private computeReceiptSubtotalCents(checkIn: Date, checkOut: Date, hourlyRate: number): number {
    const ms = checkOut.getTime() - checkIn.getTime();
    if (ms <= 0) {
      throw new BadRequestException('Billing check-out must be after check-in');
    }
    const hours = ms / (1000 * 60 * 60);
    return Math.round(hours * Math.round(hourlyRate * 100));
  }

  private assertReceiptBillingWindowReasonable(
    booking: BookingRequest,
    checkIn: Date,
    checkOut: Date,
  ): void {
    const ms = checkOut.getTime() - checkIn.getTime();
    if (ms <= 0) {
      throw new BadRequestException('Billing check-out must be after check-in');
    }

    const durationMinutes = ms / (1000 * 60);
    if (durationMinutes < MIN_BOOKING_DURATION_MINUTES) {
      throw new BadRequestException(
        `Billing duration must be at least ${MIN_BOOKING_DURATION_MINUTES / 60} hour`,
      );
    }
    if (durationMinutes > MAX_RECEIPT_BILLING_MINUTES) {
      throw new BadRequestException(
        `Billing duration cannot exceed ${MAX_RECEIPT_BILLING_MINUTES / 60} hours`,
      );
    }

    const futureGraceMs = RECEIPT_CHECKOUT_FUTURE_GRACE_MINUTES * 60 * 1000;
    if (checkOut.getTime() > Date.now() + futureGraceMs) {
      throw new BadRequestException(
        'Billing check-out cannot be more than 1 hour in the future',
      );
    }

    if (booking.scheduledDate && booking.scheduledStartTime && booking.scheduledEndTime) {
      const offset = booking.timezoneOffsetMinutes ?? null;
      const scheduledStartMs = scheduledTimeToUtcMs(
        booking.scheduledDate,
        booking.scheduledStartTime,
        offset,
        booking.timezoneName ?? null,
      );
      const scheduledEndMs = scheduledTimeToUtcMs(
        booking.scheduledDate,
        booking.scheduledEndTime,
        offset,
        booking.timezoneName ?? null,
      );
      const earliestMs =
        scheduledStartMs - SERVICE_START_EARLY_WINDOW_MINUTES * 60 * 1000;
      const latestMs =
        scheduledEndMs + RECEIPT_SCHEDULE_GRACE_AFTER_MINUTES * 60 * 1000;

      if (checkIn.getTime() < earliestMs) {
        throw new BadRequestException('Billing check-in is too far before the scheduled start');
      }
      if (checkOut.getTime() > latestMs) {
        throw new BadRequestException('Billing check-out is too far after the scheduled end');
      }
    }
  }

  /**
   * Check-out time to propose when the welper has not picked one. Normally
   * "now". When the receipt is prepared long after the service (for example
   * after a problem report was closed), "now" is outside the allowed window,
   * so propose the scheduled end instead.
   */
  private defaultReceiptCheckOut(booking: BookingRequest, checkIn: Date, now: Date): Date {
    if (!booking.scheduledDate || !booking.scheduledEndTime) return now;
    const scheduledEndMs = scheduledTimeToUtcMs(
      booking.scheduledDate,
      booking.scheduledEndTime,
      booking.timezoneOffsetMinutes ?? null,
      booking.timezoneName ?? null,
    );
    const latestMs = scheduledEndMs + RECEIPT_SCHEDULE_GRACE_AFTER_MINUTES * 60 * 1000;
    if (now.getTime() <= latestMs) return now;
    return new Date(Math.max(scheduledEndMs, checkIn.getTime()));
  }

  /**
   * Wave 2: presigns each evidence file's S3 key and returns the DTO shape the
   * client consumes. `evidenceFiles` is always an array (never undefined).
   * `signedUrl` is `null` when the presigner isn't configured (local dev / no
   * AWS creds) or signing failed — the metadata still flows so the client can
   * surface filename/icon UI even when downloads aren't available.
   */
  private async toServiceReceiptDto(r: BookingServiceReceipt): Promise<ServiceReceiptDto> {
    const sourceFiles = Array.isArray(r.evidenceFiles) ? r.evidenceFiles : [];
    const evidenceFiles: ReceiptEvidenceFileDto[] = await Promise.all(
      sourceFiles
        .filter((f) => f && typeof f.key === 'string' && f.key.length > 0)
        .map(async (f) => ({
          ...(f.id != null ? { id: f.id } : {}),
          key: f.key,
          signedUrl: await this.s3Presigner.presignGet(f.key),
        })),
    );

    return {
      id: r.id,
      bookingId: r.bookingId,
      billingCheckInAt: r.billingCheckInAt.toISOString(),
      billingCheckOutAt: r.billingCheckOutAt.toISOString(),
      hourlyRate: Number(r.hourlyRate),
      subtotalCents: r.subtotalCents ?? Math.max(0, r.totalCents - (r.taxCents ?? 0)),
      originalSubtotalCents: r.originalSubtotalCents ?? r.subtotalCents,
      discountCents: r.discountCents ?? 0,
      taxCents: r.taxCents ?? 0,
      taxRateBps: r.taxRateBps ?? 0,
      totalCents: r.totalCents,
      currency: r.currency,
      notes: r.notes,
      confirmedAt: r.confirmedAt.toISOString(),
      sentToCustomerAt: r.sentToCustomerAt?.toISOString() ?? null,
      stripeTaxTransactionId: r.stripeTaxTransactionId,
      stripeTaxTransactionStatus: r.stripeTaxTransactionStatus,
      stripeTaxTransactionError: r.stripeTaxTransactionError,
      evidenceFiles,
    };
  }

  private async attachCustomerDisplayInfo(dto: BookingResponseDto): Promise<void> {
    const info = await this.customerProfileService.findDisplayInfoByCustomerId(dto.customerId);
    dto.customerFirstName = info?.displayName ?? null;
    dto.customerPhotoUrl = info?.photoUrl ?? null;
  }

  private async attachCustomerDisplayInfoForList(
    dtos: BookingResponseDto[],
    role: 'customer' | 'welper' | 'admin',
  ): Promise<void> {
    if (role === 'customer' || dtos.length === 0) return;
    const displayByCustomerId = await this.customerProfileService.findDisplayInfoByCustomerIds(
      dtos.map((d) => d.customerId),
    );
    for (const dto of dtos) {
      const info = displayByCustomerId.get(dto.customerId);
      dto.customerFirstName = info?.displayName ?? null;
      dto.customerPhotoUrl = info?.photoUrl ?? null;
    }
  }

  /**
   * Welper identity and offering label for customer-facing booking screens
   * (also set for welper callers; harmless). Constant query count for any
   * number of bookings: one welper-profile query, two offering/category
   * queries.
   */
  private async attachWelperAndOfferingDisplay(dtos: BookingResponseDto[]): Promise<void> {
    if (dtos.length === 0) return;
    const [welperDisplayById, offeringLabelById] = await Promise.all([
      this.welperProfileService.findDisplayInfoByWelperIds(dtos.map((d) => d.welperId)),
      this.serviceOfferingService.findCategoryLabelsByIds(dtos.map((d) => d.serviceOfferingId)),
    ]);
    for (const dto of dtos) {
      const welper = welperDisplayById.get(dto.welperId);
      dto.welperDisplayName = welper?.displayName ?? null;
      dto.welperPhotoUrl = welper?.photoUrl ?? null;
      dto.offeringLabel = offeringLabelById.get(dto.serviceOfferingId) ?? null;
    }
  }

  private async attachPaymentAndReceipt(dto: BookingResponseDto, bookingId: string): Promise<void> {
    const pay = await this.paymentService.getBookingPaymentSummary(bookingId);
    if (pay) {
      dto.paymentPhase = pay.phase;
      dto.refundSummary = pay.refundSummary;
      dto.captureEligibleAt = pay.captureEligibleAt;
    }
    const receipt = await this.serviceReceiptRepo.findOne({ where: { bookingId } });
    dto.serviceReceipt = receipt ? await this.toServiceReceiptDto(receipt) : null;
    if (
      receipt &&
      (dto.status === BookingRequestStatus.COMPLETED ||
        dto.status === BookingRequestStatus.PAYMENT_RELEASED)
    ) {
      dto.welperEarningsCents = computeWelperGrossCentsFromCustomerSubtotal(receipt.originalSubtotalCents ?? receipt.subtotalCents);
    } else {
      dto.welperEarningsCents = null;
    }
  }

  /**
   * Batch-populate `welperEarningsCents` for list responses. Detail fetches
   * already call {@link attachPaymentAndReceipt}; list did not, so the welper
   * dashboard "Total earnings" tile stayed at $0.00.
   */
  private async attachWelperEarningsForList(dtos: BookingResponseDto[]): Promise<void> {
    if (dtos.length === 0) return;

    for (const dto of dtos) {
      dto.welperEarningsCents = null;
    }

    const earningEligible = dtos.filter(
      (d) =>
        d.status === BookingRequestStatus.COMPLETED ||
        d.status === BookingRequestStatus.PAYMENT_RELEASED,
    );
    if (earningEligible.length === 0) return;

    const receipts = await this.serviceReceiptRepo.find({
      where: { bookingId: In(earningEligible.map((d) => d.id)) },
      select: {
        bookingId: true,
        subtotalCents: true,
        originalSubtotalCents: true
      },
    });
    const subtotalByBookingId = new Map(
      receipts.map((r) => [r.bookingId, r.originalSubtotalCents ?? r.subtotalCents] as const),
    );

    for (const dto of earningEligible) {
      const subtotalCents = subtotalByBookingId.get(dto.id);
      if (typeof subtotalCents === 'number') {
        dto.welperEarningsCents = computeWelperGrossCentsFromCustomerSubtotal(subtotalCents);
      }
    }
  }

  private async attachDisputeReportWindow(
    dto: BookingResponseDto,
    booking: BookingRequest,
  ): Promise<void> {
    const windowMinutes = await this.applicationSettings.getDisputeReportWindowMinutes();
    const deadline = getDisputeReportDeadlineAt(booking, windowMinutes);
    dto.disputeReportDeadlineAt = deadline?.toISOString() ?? null;
  }

  private async withTransaction<T>(fn: (queryRunner: QueryRunner) => Promise<T>): Promise<T> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const result = await fn(queryRunner);
      await queryRunner.commitTransaction();
      return result;
    } catch (e) {
      await queryRunner.rollbackTransaction();
      throw e;
    } finally {
      await queryRunner.release();
    }
  }

  async openWindows(customerId: string, welperId: string, from?: string, moving?: BookingRequest) {
    if (from !== undefined && (typeof from !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
        !Number.isFinite(Date.parse(from)) || addDays(from, 0) !== from ||
        from > '2100-01-01')) {
      throw new BadRequestException('Invalid start date');
    }
    await this.userBlockService.assertNotBlocked(customerId, welperId);
    const [profile, account, customer] = await Promise.all([
      this.welperProfileService.findByWelperId(welperId),
      this.usersService.findById(welperId),
      this.customerProfileService.findByCustomerId(customerId),
    ]);
    if (profile.profileVisibility !== ProfileVisibility.PUBLIC ||
        profile.profileCompletionStatus !== ProfileCompletionStatus.COMPLETE ||
        !isWelperAccountMarketplaceEligible(account)) {
      throw new NotFoundException('Welper profile not found');
    }
    const zone = moving?.timezoneName ?? serviceTimeZone(customer.address?.state);
    const today = todayIn(zone);
    const first = from && from > today ? from : today;
    const dates = Array.from({ length: 14 }, (_, i) => addDays(first, i));
    const [schedule, busy] = await Promise.all([
      this.availabilityService.workingHours(profile, dates),
      this.bookingRepo.find({
        where: { welperId, status: In(BUSY_STATUSES), scheduledDate: Between(first, dates[13]) },
        select: { id: true, scheduledDate: true, scheduledStartTime: true, scheduledEndTime: true, status: true, requestExpiresAt: true, paymentAuthorizationLeaseUntil: true },
      }),
    ]);

    // Only return open time. A visit ending exactly at the requested start is fine.
    for (const day of schedule.days) {
      for (const visit of busy) {
        if ((moving && moving.id === visit.id) || requestExpired(visit) || visit.scheduledDate !== day.date || !visit.scheduledStartTime || !visit.scheduledEndTime) continue;
        const start = visit.scheduledStartTime.slice(0, 5);
        const end = visit.scheduledEndTime.slice(0, 5);
        day.windows = excludeTime(day.windows, start, end);
      }
    }
    return { ...schedule, zone };
  }

  // ─── Create ───────────────────────────────────────────────────────────

  async create(
    customerId: string,
    dto: CreateBookingRequestDto,
    kind: 'direct' | 'series' = 'direct',
  ): Promise<BookingResponseDto> {
    if (dto.timezoneName && !isValidIanaTimeZone(dto.timezoneName)) {
      throw new BadRequestException('timezoneName must be a valid IANA timezone');
    }
    const offering = await this.serviceOfferingService.findById(dto.offeringId);
    if (offering.welperId !== dto.welperId) {
      throw new BadRequestException('Offering does not belong to the specified welper');
    }
    if (!offering.active) {
      throw new BadRequestException('Cannot book an inactive offering');
    }
    if (customerId === dto.welperId) {
      throw new BadRequestException('Cannot book your own service');
    }
    await this.userBlockService.assertNotBlocked(customerId, dto.welperId);

    const hasJobLinkage = !!(dto.jobPostingId && dto.jobApplicationId);
    if (!!dto.promoCode !== !!dto.promoRevision) {
      throw new BadRequestException({ code: 'PROMO_CHANGED', message: 'Apply the promo code again before booking.' });
    }
    if ((dto.jobPostingId && !dto.jobApplicationId) || (!dto.jobPostingId && dto.jobApplicationId)) {
      throw new BadRequestException('jobPostingId and jobApplicationId must both be provided');
    }

    const serviceAddress = await this.resolveCustomerServiceAddress(customerId);
    const timezoneName = serviceTimeZone(serviceAddress.region, dto.timezoneName);
    const timezoneOffsetMinutes = assertSchedule(
      dto.scheduledDate, dto.scheduledStartTime, dto.scheduledEndTime, dto.durationMinutes, timezoneName,
    );
    await this.paymentService.assertCustomerHasDefaultPaymentMethod(customerId);

    // Validate service question answers
    const answers = dto.answers ?? {};
    const allowedQuestionCategoryIds = new Set([
      offering.serviceCategoryId,
      ...(Array.isArray(offering.subcategoryIds) ? offering.subcategoryIds : []),
    ]);
    const serviceQuestionCategoryId =
      dto.serviceQuestionCategoryId ?? offering.serviceCategoryId;
    if (!allowedQuestionCategoryIds.has(serviceQuestionCategoryId)) {
      throw new BadRequestException('Question category does not belong to this offering');
    }
    const serviceQuestions = await this.serviceQuestionsService.findByServiceCategory(
      serviceQuestionCategoryId,
    );
    const validatedAnswers = this.buildValidatedBookingAnswers(serviceQuestions, answers);

    // Calculate pricing
    let hourlyRate: number | null = null;
    let totalPrice: number | null = null;
    if (offering.hourlyRate) {
      hourlyRate = customerHourlyChargeFromWelperRate(Number(offering.hourlyRate));
      if (dto.durationMinutes && !dto.promoCode) {
        const pricingPreview: BookingTaxContext = {
          id: 'pricing-preview',
          customerId,
          hourlyRate: String(hourlyRate),
          address: serviceAddress,
        };
        const { totalDollars } = await this.bookingTaxService.quoteScheduledJobTotal(
          pricingPreview,
          dto.durationMinutes,
        );
        totalPrice = totalDollars;
      }
    }

    const saved = await this.withTransaction(async (queryRunner) => {
      const promo = dto.promoCode ? await this.promotionsService.claim(
        queryRunner.manager, customerId, dto.promoCode, hourlyRate ?? 0, dto.promoRevision, true,
      ) : null;
      if (promo && hourlyRate && dto.durationMinutes) {
        const amounts = promoPricing(Math.round(Math.round(hourlyRate * 100) * dto.durationMinutes / 60), promo.percentage);
        const tax = await this.bookingTaxService.quoteServiceReceipt(
          { id: 'pricing-preview', customerId, hourlyRate, address: serviceAddress }, amounts.subtotalCents, 'promo-estimate',
        );
        totalPrice = tax.totalCents / 100;
      }
      await this.availabilityService.lockSchedule(queryRunner.manager, dto.welperId);
      const available = await this.availabilityService.isSlotAvailable(
        dto.welperId,
        dto.scheduledDate,
        dto.scheduledStartTime,
        dto.scheduledEndTime,
        queryRunner.manager,
      );
      if (!available) {
        throw new BadRequestException(
          'The requested date and time are not available in the welper\'s schedule',
        );
      }
      await this.checkConflictsInTransaction(
        queryRunner,
        dto.welperId,
        dto.scheduledDate,
        dto.scheduledStartTime,
        dto.scheduledEndTime,
      );

      const bookingRepo = queryRunner.manager.getRepository(BookingRequest);
      const direct = kind === 'direct' && !hasJobLinkage;
      const expires = direct && (!process.env.VERCEL || process.env.CRON_SECRET);
      const request = bookingRepo.create({
        requestExpiresAt: expires ? new Date(Math.min(
          Date.now() + 24 * 60 * 60_000,
          scheduledTimeToUtcMs(dto.scheduledDate, dto.scheduledStartTime, timezoneOffsetMinutes, timezoneName),
        )) : null,
        customerId,
        welperId: dto.welperId,
        serviceOfferingId: dto.offeringId,
        answers: validatedAnswers,
        status: BookingRequestStatus.PENDING,
        scheduledDate: dto.scheduledDate,
        scheduledStartTime: dto.scheduledStartTime,
        scheduledEndTime: dto.scheduledEndTime,
        durationMinutes: dto.durationMinutes,
        timezoneOffsetMinutes,
        timezoneName,
        hourlyRate,
        promo,
        totalPrice,
        address: serviceAddress,
        notes: dto.notes ?? null,
      });

      const savedBooking = await bookingRepo.save(request);
      if (promo) await this.promotionsService.reserve(queryRunner.manager, savedBooking.id, customerId, promo);

      if (hasJobLinkage && dto.jobPostingId && dto.jobApplicationId) {
        await this.jobPostingService.linkBookingFromMarketplace(queryRunner.manager, {
          customerId,
          jobPostingId: dto.jobPostingId,
          jobApplicationId: dto.jobApplicationId,
          bookingId: savedBooking.id,
          welperId: dto.welperId,
          offeringId: dto.offeringId,
        });
      }

      return savedBooking;
    });

    if (hasJobLinkage && dto.jobPostingId && dto.jobApplicationId) {
      await this.jobPostingService.notifyAfterBookingLinked({
        jobPostingId: dto.jobPostingId,
        jobApplicationId: dto.jobApplicationId,
        bookingId: saved.id,
        customerId,
        welperId: dto.welperId,
      });
    }

    this.logger.log(`Booking ${saved.id} created by customer ${customerId} for welper ${dto.welperId}`);
    const customerName = await this.resolvePersonDisplayName('customer', customerId);
    await this.notifyBookingEvent(
      saved,
      dto.welperId,
      'booking_created',
      customerName ? { customerName } : {},
      offering,
      'booking_created',
    );
    // Customer confirmation: their request went out, no charge until the job is done.
    const welperName = await this.resolvePersonDisplayName('welper', dto.welperId);
    await this.notifyBookingEvent(
      saved,
      customerId,
      'booking_request_sent',
      welperName ? { welperName } : {},
      offering,
      'booking_request_sent',
    );
    return this.toResponse(saved, customerId, 'customer');
  }

  // ─── Read ─────────────────────────────────────────────────────────────

  async findById(
    bookingId: string,
    userId: string,
    accountType: string,
  ): Promise<BookingResponseDto> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    // Only the customer or welper involved can view the booking
    if (booking.customerId !== userId && booking.welperId !== userId) {
      throw new ForbiddenException('You are not authorized to view this booking');
    }
    const role = accountType.toLowerCase() === 'welper' ? 'welper' as const : 'customer' as const;
    if (role === 'welper' && booking.welperId === userId && !booking.welperSeenAt) {
      await this.markSeenByWelper(booking);
    }
    const dto = this.toResponse(booking, userId, role);
    await this.attachCustomerDisplayInfo(dto);
    await this.attachWelperAndOfferingDisplay([dto]);
    await this.attachPaymentAndReceipt(dto, bookingId);
    await this.attachDisputeReportWindow(dto, booking);
    if (role === 'customer' && dto.paymentPhase === 'requires_action') {
      dto.paymentClientSecret = await this.paymentService.getClientSecretForReceiptDeltaIfRequired(
        bookingId,
        userId,
      );
    }
    return dto;
  }

  /**
   * Records the Welper's first look at a request. A plain statement so the
   * booking's updated time is left alone; a failure never blocks the read.
   */
  private async markSeenByWelper(booking: BookingRequest): Promise<void> {
    const seenAt = new Date();
    try {
      await this.bookingRepo.query(
        'UPDATE booking_requests SET welper_seen_at = $2 WHERE id = $1 AND welper_seen_at IS NULL',
        [booking.id, seenAt],
      );
      booking.welperSeenAt = seenAt;
    } catch (error) {
      this.logger.warn(`Could not record welper_seen_at for booking ${booking.id}: ${String(error)}`);
    }
  }

  /** Read-only booking detail for platform admins (support). */
  async findByIdForAdmin(bookingId: string): Promise<BookingResponseDto> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    const dto = this.toResponse(booking, booking.customerId, 'customer');
    dto.availableActions = [];
    await Promise.all([
      this.attachPaymentAndReceipt(dto, bookingId),
      this.attachCustomerDisplayInfoForList([dto], 'admin'),
      this.attachWelperAndOfferingDisplay([dto]),
    ]);
    dto.reschedules = await this.dataSource.manager.find(BookingReschedule, {
      where: { bookingId }, order: { createdAt: 'DESC' },
    });
    const evidence = await this.paymentService.getAdminAuthorizationEvidence(bookingId);
    dto.stripePaymentIntentId = evidence.stripePaymentIntentId;
    dto.stripeDashboardUrl = evidence.stripeDashboardUrl;
    dto.stripeChargeId = evidence.stripeChargeId;
    dto.paymentCardBrand = evidence.cardBrand;
    dto.paymentCaptureReason = evidence.captureReason;
    return dto;
  }

  async refreshPaymentForAdmin(bookingId: string): Promise<BookingResponseDto> {
    await this.paymentService.refreshBookingAuthorizationFromStripe(bookingId);
    return this.findByIdForAdmin(bookingId);
  }

  async createPaymentIntentForBooking(
    bookingId: string,
    userId: string,
    accountType: string,
  ) {
    return this.paymentService.createBookingAuthorizationIntent(bookingId, userId, accountType);
  }

  async findAll(
    userId: string,
    accountType: string,
    query: BookingListQueryDto,
  ): Promise<{
    data: BookingResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    groupCounts?: Record<BookingGroup, number>;
  }> {
    // Always derive role from the authenticated user's accountType — never trust query param
    const role = accountType.toLowerCase() === 'welper' ? 'welper' : 'customer';
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const qb = this.bookingRepo.createQueryBuilder('b');

    if (role === 'welper') {
      qb.where('b.welper_id = :userId', { userId });
    } else {
      qb.where('b.customer_id = :userId', { userId });
    }

    if (query.dateFrom) {
      qb.andWhere('b.scheduled_date >= :dateFrom', { dateFrom: query.dateFrom });
    }
    if (query.dateTo) {
      qb.andWhere('b.scheduled_date <= :dateTo', { dateTo: query.dateTo });
    }

    // Counts for every group, before the status filters narrow the list.
    let groupCounts: Record<BookingGroup, number> | undefined;
    if (query.group) {
      const rows = await qb
        .clone()
        .select(listStatus, 'status')
        .addSelect('COUNT(*)', 'count')
        .groupBy(listStatus)
        .getRawMany<{ status: BookingRequestStatus; count: string }>();
      groupCounts = { upcoming: 0, past: 0, cancelled: 0 };
      for (const row of rows) {
        const name = BOOKING_GROUP_NAMES.find((g) =>
          (BOOKING_GROUPS[g] as readonly BookingRequestStatus[]).includes(row.status),
        );
        if (name) groupCounts[name] += Number(row.count);
      }
      qb.andWhere(`${listStatus} IN (:...groupStatuses)`, {
        groupStatuses: BOOKING_GROUPS[query.group],
      });
    }

    if (query.status) {
      qb.andWhere(`${listStatus} = :status`, { status: query.status });
    }

    if (query.order === 'visit' && (!query.group || query.group === 'upcoming')) {
      // Rank before LIMIT so older live visits cannot be stranded on a later page.
      // Use the service zone (or the recorded UTC offset on legacy requests).
      const instant = (clock: string) => {
        const local = `(b.scheduled_date + ${clock})`;
        return `CASE WHEN b.timezone_name IS NOT NULL THEN ${local} AT TIME ZONE b.timezone_name
          ELSE (${local} AT TIME ZONE 'UTC') - COALESCE(b.timezone_offset_minutes, 0) * INTERVAL '1 minute' END`;
      };
      const start = instant("COALESCE(b.scheduled_start_time, TIME '00:00')");
      const end = instant("COALESCE(b.scheduled_end_time, TIME '24:00')");
      const open = "b.status IN ('pending', 'accepted')";
      qb.orderBy(`CASE WHEN b.status = 'in_progress' THEN 0
        WHEN ${open} AND (${end}) > CURRENT_TIMESTAMP THEN 1
        WHEN ${open} AND b.scheduled_date IS NULL THEN 2
        WHEN ${open} THEN 3 ELSE 4 END`, 'ASC');
      qb.addOrderBy(`CASE WHEN ${open} AND (${end}) > CURRENT_TIMESTAMP THEN ${start} END`, 'ASC');
      qb.addOrderBy(`CASE WHEN ${open} THEN ${start} END`, 'DESC', 'NULLS LAST');
      qb.addOrderBy('b.created_at', 'DESC');
      qb.addOrderBy('b.id', 'ASC');
    } else if (query.group) {
      // Upcoming: soonest first. Past and cancelled: most recent first.
      qb.orderBy('b.scheduled_date', query.group === 'upcoming' ? 'ASC' : 'DESC');
      qb.addOrderBy('b.created_at', 'DESC');
    } else {
      qb.orderBy('b.created_at', 'DESC');
    }
    qb.skip(skip).take(limit);

    const [data, total] = await qb.getManyAndCount();

    const userRole = role as 'customer' | 'welper';
    const dtos = data.map((b) => this.toResponse(b, userId, userRole));
    await this.attachCustomerDisplayInfoForList(dtos, userRole);
    await this.attachWelperAndOfferingDisplay(dtos);
    if (userRole === 'welper') {
      await this.attachWelperEarningsForList(dtos);
    } else {
      // Read only the amount. Evidence and payment information belong to detail.
      const finished = dtos.filter(({ status }) =>
        status === BookingRequestStatus.COMPLETED ||
        status === BookingRequestStatus.PAYMENT_RELEASED ||
        status === BookingRequestStatus.DISPUTED,
      );
      if (finished.length) {
        const receipts = await this.serviceReceiptRepo.find({
          where: { bookingId: In(finished.map(({ id }) => id)) },
          select: { bookingId: true, totalCents: true },
        });
        const totals = new Map(receipts.map(row => [row.bookingId, row.totalCents]));
        for (const dto of finished) dto.receiptTotalCents = totals.get(dto.id);
      }
    }
    return {
      data: dtos,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      ...(groupCounts ? { groupCounts } : {}),
    };
  }

  async findAllForAdmin(query: {
    page?: number;
    limit?: number;
    customerId?: string;
    welperId?: string;
    status?: BookingRequestStatus;
    dateFrom?: string;
    dateTo?: string;
    paymentIssue?: boolean;
    reference?: string;
    sortBy?: 'createdAt' | 'updatedAt' | 'scheduledDate';
    sortDir?: 'asc' | 'desc';
    includeDisplay?: boolean;
  }): Promise<{ data: BookingResponseDto[]; total: number; page: number; limit: number; totalPages: number }> {
    const page = Number.isFinite(query.page) && (query.page ?? 0) > 0 ? query.page! : 1;
    const limit =
      Number.isFinite(query.limit) && (query.limit ?? 0) > 0
        ? Math.min(query.limit!, 100)
        : 20;
    const skip = (page - 1) * limit;

    const qb = this.bookingRepo.createQueryBuilder('b');

    if (query.reference) {
      const ref = query.reference.trim();
      if (/^[\da-f]{8}$/i.test(ref)) {
        // Keep the indexed UUID column uncast for short references.
        qb.andWhere('b.id BETWEEN :first AND :last', {
          first: ref + '-0000-0000-0000-000000000000',
          last: ref + '-ffff-ffff-ffff-ffffffffffff',
        });
      } else if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(ref)) {
        qb.andWhere('b.id = :reference', { reference: ref });
      } else {
        throw new BadRequestException('Enter the full booking ID or its first eight characters.');
      }
    }
    if (query.customerId?.trim()) {
      qb.andWhere('b.customer_id = :cid', { cid: query.customerId.trim() });
    }
    if (query.welperId?.trim()) {
      qb.andWhere('b.welper_id = :wid', { wid: query.welperId.trim() });
    }
    if (query.status) {
      qb.andWhere(`${listStatus} = :status`, { status: query.status });
    }
    if (query.dateFrom) {
      qb.andWhere('b.scheduled_date >= :dateFrom', { dateFrom: query.dateFrom });
    }
    if (query.dateTo) {
      qb.andWhere('b.scheduled_date <= :dateTo', { dateTo: query.dateTo });
    }
    if (query.paymentIssue) {
      qb.andWhere('b.status = :paymentIssueBookingStatus', {
        paymentIssueBookingStatus: BookingRequestStatus.ACCEPTED,
      });
      qb.andWhere(
        `(
          b.payment_authorization_status IN (:...paymentIssueStatuses)
          OR b.payment_authorization_risk_code IS NOT NULL
        )`,
        { paymentIssueStatuses: ['failed', 'requires_action', 'canceled'] },
      );
    }

    const direction = query.sortDir === 'asc' ? 'ASC' : 'DESC';
    if (query.sortBy === 'scheduledDate') {
      qb.orderBy('b.scheduled_date', direction, 'NULLS LAST')
        .addOrderBy('b.scheduled_start_time', direction, 'NULLS LAST');
    } else {
      qb.orderBy(query.sortBy === 'updatedAt' ? 'b.updated_at' : 'b.created_at', direction);
    }
    qb.addOrderBy('b.id', direction).skip(skip).take(limit);

    const [rows, total] = await qb.getManyAndCount();
    const data = rows.map((b) => {
      const dto = this.toResponse(b, b.customerId, 'customer');
      dto.availableActions = [];
      return dto;
    });
    if (query.includeDisplay) {
      await Promise.all([
        this.attachCustomerDisplayInfoForList(data, 'admin'),
        this.attachWelperAndOfferingDisplay(data),
      ]);
    }

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async cancelByAdmin(
    bookingId: string,
    adminUserId: string,
    reason?: string,
  ): Promise<BookingResponseDto> {
    const saved = await this.withTransaction(async (queryRunner) => {
      const bookingRepo = queryRunner.manager.getRepository(BookingRequest);
      const booking = await bookingRepo
        .createQueryBuilder('b')
        .setLock('pessimistic_write')
        .where('b.id = :id', { id: bookingId })
        .getOne();
      if (!booking) {
        throw new NotFoundException('Booking not found');
      }
      this.assertRequestOpen(booking);
      if (booking.status === BookingRequestStatus.DISPUTED) {
        throw new BadRequestException(
          'Resolve the dispute instead of cancelling the booking directly.',
        );
      }
      if (
        ![
          BookingRequestStatus.PENDING,
          BookingRequestStatus.ACCEPTED,
          BookingRequestStatus.IN_PROGRESS,
        ].includes(booking.status)
      ) {
        throw new BadRequestException(
          `Cannot admin-cancel a booking in "${booking.status}" status`,
        );
      }

      if (booking.status === BookingRequestStatus.ACCEPTED) {
        await queryRunner.manager.update(BookingReschedule, { bookingId, status: 'pending' }, {
          status: 'expired', resolvedAt: new Date(),
        });
      }
      booking.status = BookingRequestStatus.CANCELLED;
      if (booking.promo) await this.promotionsService.transition(queryRunner.manager, booking.id, 'released');
      booking.cancelledBy = adminUserId;
      booking.cancelledAt = new Date();
      booking.cancellationSource = 'admin';
      booking.cancellationFeeCents = 0;
      booking.cancellationReason = reason?.trim() || 'Cancelled by support';

      return bookingRepo.save(booking);
    });

    await this.paymentService.onBookingCanceled(saved.id);
    await Promise.all([
      this.notifyBookingEvent(saved, saved.customerId, 'booking_cancelled', {
        cancellationReason: saved.cancellationReason ?? undefined,
        cancelledByRole: 'admin',
        cancelRecipientRole: 'customer',
        cancelWithinFreeWindow: 'true',
        welperName: await this.resolvePersonDisplayName('welper', saved.welperId),
        customerName: await this.resolvePersonDisplayName('customer', saved.customerId),
      }, undefined, 'booking_cancelled'),
      this.notifyBookingEvent(saved, saved.welperId, 'booking_cancelled', {
        cancellationReason: saved.cancellationReason ?? undefined,
        cancelledByRole: 'admin',
        cancelRecipientRole: 'welper',
        cancelWithinFreeWindow: 'true',
        welperName: await this.resolvePersonDisplayName('welper', saved.welperId),
        customerName: await this.resolvePersonDisplayName('customer', saved.customerId),
      }, undefined, 'booking_cancelled'),
    ]);

    const dto = this.toResponse(saved, saved.customerId, 'customer');
    dto.availableActions = [];
    await this.attachPaymentAndReceipt(dto, saved.id);
    await this.attachDisputeReportWindow(dto, saved);
    return dto;
  }

  // ─── Welper Actions ───────────────────────────────────────────────────

  /**
   * Adoption report item 13 / risk D3 — a welper must have somewhere for the
   * money to go before they can accept a paid booking. Discovery stays open
   * without a payout account; only the PENDING→ACCEPTED transition (which
   * places the customer's payment hold) is gated.
   */
  private async assertPayoutAccountReady(welperId: string): Promise<void> {
    const profile = await this.welperProfileService
      .findByWelperId(welperId)
      .catch(() => null);
    if (!(await this.isPayoutAccountReady(welperId, profile))) {
      throw new BadRequestException({
        code: 'PAYOUT_ACCOUNT_REQUIRED',
        message: 'Connect your payout account to accept bookings.',
      });
    }
  }

  /**
   * With a Connect account, Stripe decides (live): the stored
   * `payoutMethodChoice` is only ever set, never cleared, so it can't tell
   * that an account was restricted after onboarding (B11). If Stripe can't be
   * reached, the stored choice decides, so an outage doesn't stop welpers
   * working. Without an account id there is nothing to ask; the stored
   * choice decides as before.
   */
  private async isPayoutAccountReady(
    welperId: string,
    profile: { payoutMethodChoice?: PayoutMethodChoice | null; stripeConnectAccountId?: string | null } | null,
  ): Promise<boolean> {
    const storedChoice = profile?.payoutMethodChoice === PayoutMethodChoice.STRIPE;
    if (!profile?.stripeConnectAccountId) return storedChoice;
    try {
      return await this.stripeConnectService.isOnboardingComplete(welperId);
    } catch (err) {
      this.logger.warn(
        `Live payout check failed for welper ${welperId}; using the stored choice: ${(err as Error).message}`,
      );
      return storedChoice;
    }
  }

  private assertRequestOpen(booking: BookingRequest): void {
    if (requestExpired(booking)) throw new ConflictException('This request has expired.');
  }

  async expireDueRequests(): Promise<number> {
    const expired = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(BookingRequest);
      const due = await repo.createQueryBuilder('b')
        .where(dueRequest('b'))
        .orderBy('b.request_expires_at')
        .limit(50)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getMany();
      for (const booking of due) {
        if (booking.promo) await this.promotionsService.transition(manager, booking.id, 'released');
        await repo.update(booking.id, {
          status: BookingRequestStatus.CANCELLED,
          cancellationSource: 'request_expired',
          cancelledAt: booking.requestExpiresAt,
          cancellationFeeCents: 0,
          paymentAuthorizationLeaseUntil: null,
        });
      }
      return due;
    });

    for (const booking of expired) {
      // A crashed acceptance may have left an authorization behind.
      if (booking.paymentAuthorizationLeaseUntil || booking.paymentAuthorizationStatus) {
        await this.paymentService.onBookingCanceled(booking.id, { chargeLateCancellationFee: false })
          .catch(error => this.logger.error('Failed to release hold for expired request ' + booking.id, error));
      }
      for (const userId of [booking.customerId, booking.welperId]) {
        await this.notifyBookingEvent(booking, userId, 'booking_expired', {
          cancelRecipientRole: userId === booking.welperId ? 'welper' : 'customer',
        })
          .catch(error => this.logger.warn('Failed to notify for expired request ' + booking.id, error));
      }
    }
    return expired.length;
  }

  async checkMoveSlot(manager: EntityManager, target: BookingRequest): Promise<void> {
    await this.checkPendingSchedule(manager, target);
    await this.checkConflictsInTransaction({ manager }, target.welperId, target.scheduledDate!,
      target.scheduledStartTime!, target.scheduledEndTime!, target.id);
  }

  private async checkPendingSchedule(manager: EntityManager, booking: BookingRequest): Promise<void> {
    const { welperId, scheduledDate, scheduledStartTime, scheduledEndTime } = booking;
    if (!scheduledDate || !scheduledStartTime || !scheduledEndTime) return;
    await this.availabilityService.lockSchedule(manager, welperId);
    const start = scheduledTimeToUtcMs(
      scheduledDate, scheduledStartTime, booking.timezoneOffsetMinutes, booking.timezoneName,
    );
    if (start <= Date.now() || !(await this.availabilityService.isSlotAvailable(
      welperId, scheduledDate, scheduledStartTime, scheduledEndTime, manager,
    ))) {
      throw new BadRequestException('This requested time is no longer available');
    }
  }

  async accept(bookingId: string, welperId: string, _accountType: string): Promise<BookingResponseDto> {
    await this.backgroundCheckService.assertCanAcceptBookings(welperId);
    await this.assertPayoutAccountReady(welperId);

    const leaseUntil = new Date(Date.now() + 5 * 60_000);
    const alreadyAccepted = await this.dataSource.transaction(async (manager) => {
      const booking = await this.getBookingForWelperLocked({ manager }, bookingId, welperId);
      if (booking.status === BookingRequestStatus.ACCEPTED) return booking;
      this.assertRequestOpen(booking);
      validateTransition(booking.status, BookingRequestStatus.ACCEPTED);
      if (booking.paymentAuthorizationLeaseUntil && booking.paymentAuthorizationLeaseUntil.getTime() > Date.now()) {
        throw new ConflictException('This booking is already being accepted.');
      }

      await this.checkPendingSchedule(manager, booking);
      if (booking.scheduledDate && booking.scheduledStartTime && booking.scheduledEndTime) {
        await this.checkConflictsInTransaction(
          { manager },
          welperId,
          booking.scheduledDate,
          booking.scheduledStartTime,
          booking.scheduledEndTime,
          bookingId,
        );
      }
      // Claim payment preparation while the row is locked. Stripe runs outside this transaction.
      await manager.getRepository(BookingRequest).update(bookingId, { paymentAuthorizationLeaseUntil: leaseUntil });
      return null;
    });

    if (alreadyAccepted) return this.toResponse(alreadyAccepted, welperId, 'welper');

    let saved: BookingRequest;
    let releaseHoldOnFailure = false;
    let acceptedHere = false;
    try {
      await this.paymentService.prepareAuthorizationForAcceptance(bookingId);
      releaseHoldOnFailure = true;
      saved = await this.withTransaction(async (queryRunner) => {
        const booking = await this.getBookingForWelperLocked(queryRunner, bookingId, welperId);
        if (booking.status === BookingRequestStatus.ACCEPTED) return booking;
        if (booking.status === BookingRequestStatus.PENDING && booking.paymentAuthorizationLeaseUntil &&
            booking.paymentAuthorizationLeaseUntil.getTime() !== leaseUntil.getTime()) {
          releaseHoldOnFailure = false;
          throw new ConflictException('Another acceptance is in progress.');
        }
        if (booking.status !== BookingRequestStatus.PENDING) {
          releaseHoldOnFailure = booking.status === BookingRequestStatus.CANCELLED || booking.status === BookingRequestStatus.DECLINED;
          throw new BadRequestException(
            'This booking is no longer pending (it may have been cancelled). Payment hold was released if applicable.',
          );
        }
        validateTransition(booking.status, BookingRequestStatus.ACCEPTED);

        // Hours or time off may have changed while the authorization was prepared.
        this.assertRequestOpen(booking);
        await this.checkPendingSchedule(queryRunner.manager, booking);
        booking.status = BookingRequestStatus.ACCEPTED;
        booking.acceptedAt = new Date();
        booking.paymentAuthorizationLeaseUntil = null;

        acceptedHere = true;
        return queryRunner.manager.getRepository(BookingRequest).save(booking);
      });
    } catch (e) {
      try {
        if (releaseHoldOnFailure) await this.paymentService.onBookingCanceled(bookingId);
      } finally {
        await this.bookingRepo.update(
          { id: bookingId, paymentAuthorizationLeaseUntil: leaseUntil },
          { paymentAuthorizationLeaseUntil: null },
        );
      }
      throw e;
    }

    if (!acceptedHere) return this.toResponse(saved, welperId, 'welper');
    this.logger.log(`Booking ${bookingId} accepted by welper ${welperId}`);
    const welperName = await this.resolvePersonDisplayName('welper', saved.welperId);
    const customerName = await this.resolvePersonDisplayName('customer', saved.customerId);
    await this.notifyBookingEvent(
      saved,
      saved.customerId,
      'booking_accepted',
      welperName ? { welperName } : {},
      undefined,
      'booking_accepted',
    );
    await this.notifyBookingEvent(
      saved,
      saved.welperId,
      'booking_accepted_welper',
      customerName ? { customerName } : {},
      undefined,
      'booking_accepted_welper',
    );
    return this.toResponse(saved, welperId, 'welper');
  }

  async decline(bookingId: string, welperId: string, reason?: string): Promise<BookingResponseDto> {
    const saved = await this.withTransaction(async (queryRunner) => {
      const booking = await this.getBookingForWelperLocked(queryRunner, bookingId, welperId);
      this.assertRequestOpen(booking);
      validateTransition(booking.status, BookingRequestStatus.DECLINED);

      booking.status = BookingRequestStatus.DECLINED;
      if (booking.promo) await this.promotionsService.transition(queryRunner.manager, booking.id, 'released');
      booking.declinedAt = new Date();
      booking.declineReason = reason ?? null;

      return queryRunner.manager.getRepository(BookingRequest).save(booking);
    });
    this.logger.log(`Booking ${bookingId} declined by welper ${welperId}`);
    await this.paymentService.onBookingCanceled(saved.id);
    await this.notifyBookingEvent(saved, saved.customerId, 'booking_declined', {
      declineReason: reason ?? undefined,
      welperName: await this.resolvePersonDisplayName('welper', saved.welperId),
    }, undefined, 'booking_declined');
    return this.toResponse(saved, welperId, 'welper');
  }

  async checkIn(bookingId: string, welperId: string): Promise<BookingResponseDto> {
    const saved = await this.withTransaction(async (queryRunner) => {
      const booking = await this.getBookingForWelperLocked(queryRunner, bookingId, welperId);
      validateTransition(booking.status, BookingRequestStatus.IN_PROGRESS);
      const checkedInAt = new Date();
      this.assertCheckInAvailable(booking, checkedInAt);

      booking.status = BookingRequestStatus.IN_PROGRESS;
      booking.checkedInAt = checkedInAt;

      return queryRunner.manager.getRepository(BookingRequest).save(booking);
    });
    this.logger.log(`Booking ${bookingId} checked in by welper ${welperId}`);
    const welperNameIn = await this.resolvePersonDisplayName('welper', saved.welperId);
    await this.notifyBookingEvent(
      saved,
      saved.customerId,
      'booking_checked_in',
      welperNameIn ? { welperName: welperNameIn } : {},
      undefined,
      'booking_checked_in',
    );
    return this.toResponse(saved, welperId, 'welper');
  }

  async checkOut(bookingId: string, welperId: string): Promise<BookingResponseDto> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking || booking.welperId !== welperId) {
      throw new ForbiddenException('You are not authorized to manage this booking');
    }
    if (booking.status !== BookingRequestStatus.IN_PROGRESS) {
      throw new BadRequestException(
        'Check-out is only available when the booking is in progress. Disputed bookings must be resolved by support.',
      );
    }
    const now = new Date();
    const checkedInAt = booking.checkedInAt ?? now;
    const billingCheckInAt = checkedInAt.toISOString();
    const billingCheckOutAt = this.defaultReceiptCheckOut(booking, checkedInAt, now).toISOString();
    const result = await this.submitServiceReceipt(bookingId, welperId, {
      billingCheckInAt,
      billingCheckOutAt,
    });
    return result.booking;
  }

  async getServiceReceiptDraft(
    bookingId: string,
    userId: string,
    accountType: string,
    preview?: { billingCheckInAt?: string; billingCheckOutAt?: string },
  ): Promise<ServiceReceiptDraftDto> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    if (booking.customerId !== userId && booking.welperId !== userId) {
      throw new ForbiddenException('You are not authorized to view this booking');
    }
    const isWelper = accountType.toLowerCase() === 'welper' && booking.welperId === userId;

    const hourly = booking.hourlyRate != null ? Number(booking.hourlyRate) : null;
    if (hourly == null || hourly <= 0) {
      throw new BadRequestException('This booking has no hourly rate for billing');
    }

    const confirmed = await this.serviceReceiptRepo.findOne({ where: { bookingId } });
    const holdCents = await this.paymentService.getAuthorizedHoldCents(bookingId);
    const now = new Date();
    let suggestedIn: Date;
    let suggestedOut: Date;

    if (confirmed) {
      return {
        bookingId, hourlyRate: Number(confirmed.hourlyRate),
        suggestedBillingCheckInAt: confirmed.billingCheckInAt.toISOString(),
        suggestedBillingCheckOutAt: confirmed.billingCheckOutAt.toISOString(),
        computedTotalCents: confirmed.totalCents, subtotalCents: confirmed.subtotalCents,
        originalSubtotalCents: confirmed.originalSubtotalCents ?? confirmed.subtotalCents,
        discountCents: confirmed.discountCents ?? 0, currency: confirmed.currency,
        authorizedHoldCents: holdCents, confirmedReceipt: await this.toServiceReceiptDto(confirmed),
      };
    } else if (isWelper && booking.status === BookingRequestStatus.IN_PROGRESS) {
      if (!!preview?.billingCheckInAt !== !!preview?.billingCheckOutAt) throw new BadRequestException('Both billing times are required for a preview');
      suggestedIn = preview?.billingCheckInAt ? new Date(preview.billingCheckInAt) : booking.checkedInAt ?? now;
      suggestedOut = preview?.billingCheckOutAt
        ? new Date(preview.billingCheckOutAt)
        : this.defaultReceiptCheckOut(booking, suggestedIn, now);
      if (preview?.billingCheckInAt) this.assertReceiptBillingWindowReasonable(booking, suggestedIn, suggestedOut);
    } else if (!isWelper && confirmed === null) {
      throw new NotFoundException('Service receipt is not available yet');
    } else {
      throw new BadRequestException(
        'Receipt can only be prepared while the booking is in progress',
      );
    }

    const snapped = snapReceiptBillingWindow(suggestedIn, suggestedOut);
    suggestedIn = snapped.checkIn;
    suggestedOut = snapped.checkOut;

    const pricing = promoPricing(this.computeReceiptSubtotalCents(suggestedIn, suggestedOut, hourly), booking.promo?.percentage);
    const subtotalCents = pricing.subtotalCents;
    const taxQuote = await this.bookingTaxService.quoteServiceReceipt(
      booking,
      subtotalCents,
      `draft-${bookingId}`,
    );
    const computedTotalCents = taxQuote.totalCents;

    return {
      bookingId,
      hourlyRate: hourly,
      suggestedBillingCheckInAt: suggestedIn.toISOString(),
      suggestedBillingCheckOutAt: suggestedOut.toISOString(),
      computedTotalCents,
      ...pricing,
      currency: 'cad',
      authorizedHoldCents: holdCents,
      confirmedReceipt: confirmed ? await this.toServiceReceiptDto(confirmed) : null,
    };
  }

  /**
   * Presigned PUT for a receipt photo. Only the booking's welper, only while
   * the job is in progress (the receipt can't change after it's submitted).
   * The key is namespaced by welper and booking; `submitServiceReceipt`
   * accepts nothing outside that namespace.
   */
  async presignReceiptEvidenceUpload(
    bookingId: string,
    welperId: string,
    dto: ReceiptEvidencePresignRequestDto,
  ): Promise<ReceiptEvidencePresignResponseDto> {
    if (!this.s3Presigner.isConfigured()) {
      throw new ServiceUnavailableException('Photo upload is not available right now. Try again in a few minutes.');
    }
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.welperId !== welperId) {
      throw new ForbiddenException('You are not authorized to manage this booking');
    }
    if (booking.status !== BookingRequestStatus.IN_PROGRESS) {
      throw new BadRequestException('You can only add photos while the job is in progress.');
    }
    const key = newReceiptEvidenceKey(welperId, bookingId, dto.contentType);
    const uploadUrl = await this.s3Presigner.presignPut(key, dto.contentType);
    if (!uploadUrl) {
      throw new ServiceUnavailableException('Could not prepare the upload. Try again in a few minutes.');
    }
    return { uploadUrl, key, contentType: dto.contentType, ttlSeconds: this.s3Presigner.getTtlSeconds() };
  }

  async submitServiceReceipt(
    bookingId: string,
    welperId: string,
    dto: SubmitServiceReceiptDto,
  ): Promise<ConfirmServiceReceiptResponseDto> {
    const billingCheckInAtRaw = new Date(dto.billingCheckInAt);
    const billingCheckOutAtRaw = new Date(dto.billingCheckOutAt);
    if (
      Number.isNaN(billingCheckInAtRaw.getTime()) ||
      Number.isNaN(billingCheckOutAtRaw.getTime())
    ) {
      throw new BadRequestException('Invalid billing date values');
    }

    const { checkIn: billingCheckInAt, checkOut: billingCheckOutAt } = snapReceiptBillingWindow(
      billingCheckInAtRaw,
      billingCheckOutAtRaw,
    );

    const existingReceipt = await this.serviceReceiptRepo.findOne({ where: { bookingId } });
    if (existingReceipt) {
      const bookingEntity = await this.bookingRepo.findOne({ where: { id: bookingId } });
      if (!bookingEntity) {
        throw new NotFoundException('Booking not found');
      }
      if (bookingEntity.welperId !== welperId) {
        throw new ForbiddenException('You are not authorized to manage this booking');
      }
      if (bookingEntity.status === BookingRequestStatus.COMPLETED && !existingReceipt.sentToCustomerAt) {
        return this.captureAndDeliverServiceReceipt(bookingEntity, existingReceipt);
      }
      const resDto = this.toResponse(bookingEntity, welperId, 'welper');
      await this.attachPaymentAndReceipt(resDto, bookingId);
      return {
        booking: resDto,
        receipt: await this.toServiceReceiptDto(existingReceipt),
      };
    }

    const bookingForTax = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!bookingForTax) {
      throw new NotFoundException('Booking not found');
    }
    if (bookingForTax.welperId !== welperId) {
      throw new ForbiddenException('You are not authorized to manage this booking');
    }
    if (bookingForTax.status !== BookingRequestStatus.IN_PROGRESS) {
      throw new BadRequestException(
        'You can only submit a service receipt while the booking is in progress.',
      );
    }
    const hourlyForTax = bookingForTax.hourlyRate != null ? Number(bookingForTax.hourlyRate) : null;
    if (hourlyForTax == null || hourlyForTax <= 0) {
      throw new BadRequestException('This booking has no hourly rate for billing');
    }
    this.assertReceiptBillingWindowReasonable(bookingForTax, billingCheckInAt, billingCheckOutAt);
    const evidenceFiles = receiptEvidenceFiles(dto.evidenceKeys, welperId, bookingId);
    const receiptOriginalSubtotalCents = this.computeReceiptSubtotalCents(
      billingCheckInAt,
      billingCheckOutAt,
      hourlyForTax,
    );
    const taxQuote = await this.bookingTaxService.quoteServiceReceipt(
      bookingForTax,
      promoPricing(receiptOriginalSubtotalCents, bookingForTax.promo?.percentage).subtotalCents,
      `receipt-${bookingId}`,
    );

    const row = await this.withTransaction(async (queryRunner) => {
      const booking = await this.getBookingForWelperLocked(queryRunner, bookingId, welperId);
      if (booking.status !== BookingRequestStatus.IN_PROGRESS) {
        throw new BadRequestException(
          'You can only submit a service receipt while the booking is in progress.',
        );
      }
      const hourlyNum = booking.hourlyRate != null ? Number(booking.hourlyRate) : null;
      if (hourlyNum == null || hourlyNum <= 0) {
        throw new BadRequestException('This booking has no hourly rate for billing');
      }
      validateTransition(booking.status, BookingRequestStatus.COMPLETED);

      const receiptRepo = queryRunner.manager.getRepository(BookingServiceReceipt);
      const receipt = receiptRepo.create({
        bookingId,
        billingCheckInAt,
        billingCheckOutAt,
        hourlyRate: String(hourlyNum),
        subtotalCents: taxQuote.subtotalCents,
        originalSubtotalCents: receiptOriginalSubtotalCents,
        discountCents: receiptOriginalSubtotalCents - taxQuote.subtotalCents,
        taxCents: taxQuote.taxCents,
        taxRateBps: taxQuote.taxRateBps,
        totalCents: taxQuote.totalCents,
        stripeTaxCalculationId: taxQuote.stripeTaxCalculationId || null,
        currency: 'cad',
        notes: dto.notes?.trim() ? dto.notes.trim() : null,
        evidenceFiles,
        confirmedAt: new Date(),
        sentToCustomerAt: null,
      });
      const persistedReceipt = await receiptRepo.save(receipt);

      booking.status = BookingRequestStatus.COMPLETED;
      booking.checkedInAt = billingCheckInAt;
      booking.checkedOutAt = billingCheckOutAt;
      booking.completedAt = new Date();
      booking.totalPrice = Math.round(taxQuote.totalCents) / 100;

      const bookingRepo = queryRunner.manager.getRepository(BookingRequest);
      const persistedBooking = await bookingRepo.save(booking);
      return { receipt: persistedReceipt, booking: persistedBooking, totalCents: taxQuote.totalCents };
    });
    const savedReceipt = row.receipt;
    const savedBooking = row.booking;

    return this.captureAndDeliverServiceReceipt(savedBooking, savedReceipt);
  }

  private async captureAndDeliverServiceReceipt(
    savedBooking: BookingRequest,
    savedReceipt: BookingServiceReceipt,
  ): Promise<ConfirmServiceReceiptResponseDto> {
    const bookingId = savedBooking.id;
    const welperId = savedBooking.welperId;
    const totalCents = savedReceipt.totalCents;

    let capture: {
      primaryCapturedCents: number;
      deltaPayment?: { clientSecret: string | null; paymentIntentId: string; requiresAction: boolean };
    };
    try {
      capture = await this.paymentService.captureForServiceReceipt({
        bookingId,
        customerId: savedBooking.customerId,
        welperId: savedBooking.welperId,
        receiptTotalCents: totalCents,
        receiptId: savedReceipt.id,
      });
    } catch (err) {
      this.logger.error(
        `Payment capture failed after receipt persisted for booking ${bookingId}: ${(err as Error).message}`,
      );
      // Never discard confirmed amounts after an ambiguous Stripe failure.
      // The same receipt/PaymentIntent is reconciled on the next retry.
      await this.notificationService.emitForUser(savedBooking.customerId, {
        category: NotificationCategory.PAYMENT,
        paymentEmailType: 'payment_failed',
        paymentEmailVariables: {
          failureReason: err instanceof Error ? err.message : String(err),
        },
        metadata: {
          bookingId,
          kind: 'receipt_capture_failed',
        },
      });
      throw err;
    }

    savedReceipt.sentToCustomerAt = new Date();
    // Claim delivery without overwriting tax/payment fields refreshed during capture.
    const delivery = await this.serviceReceiptRepo.update(
      { id: savedReceipt.id, sentToCustomerAt: IsNull() },
      { sentToCustomerAt: savedReceipt.sentToCustomerAt },
    );

    if (delivery.affected) {
      this.logger.log(`Booking ${bookingId} completed with service receipt by welper ${welperId}`);
      const totalDollars = (totalCents / 100).toFixed(2);
      const [customerName, welperName] = await Promise.all([
        this.resolvePersonDisplayName('customer', savedBooking.customerId),
        this.resolvePersonDisplayName('welper', savedBooking.welperId),
      ]);
      await this.notifyBookingEvent(
        savedBooking,
        savedBooking.customerId,
        'booking_service_receipt',
        {
          totalPrice: totalDollars,
          welperName,
          ...(savedBooking.promo ? { promoCode: savedBooking.promo.code, promoPercentage: String(savedBooking.promo.percentage), promoDiscountAmount: (savedReceipt.discountCents / 100).toFixed(2) } : {}),
        },
        undefined,
        'booking_service_receipt',
      );
      await this.notifyBookingEvent(
        savedBooking,
        savedBooking.welperId,
        'booking_service_submitted',
        { totalPrice: totalDollars, customerName },
        undefined,
        'booking_service_submitted',
      );
    }

    const resDto = this.toResponse(savedBooking, welperId, 'welper');
    await this.attachPaymentAndReceipt(resDto, bookingId);
    await this.attachDisputeReportWindow(resDto, savedBooking);

    return {
      booking: resDto,
      receipt: await this.toServiceReceiptDto(savedReceipt),
      deltaPayment: capture.deltaPayment,
    };
  }

  // ─── Shared Actions ───────────────────────────────────────────────────

  async cancel(
    bookingId: string,
    userId: string,
    _accountType: string,
    reason?: string,
    timezoneOffsetMinutes?: number,
    options: { silent?: boolean } = {},
  ): Promise<BookingResponseDto> {
    const saved = await this.withTransaction(async (queryRunner) => {
      const bookingRepo = queryRunner.manager.getRepository(BookingRequest);
      const booking = await bookingRepo
        .createQueryBuilder('b')
        .setLock('pessimistic_write')
        .where('b.id = :id', { id: bookingId })
        .getOne();
      if (!booking) {
        throw new NotFoundException('Booking not found');
      }
      if (booking.customerId !== userId && booking.welperId !== userId) {
        throw new ForbiddenException('You are not authorized to cancel this booking');
      }
      this.assertRequestOpen(booking);
      // A Welper can switch modes. The participant on this booking determines the fee.
      const role = booking.welperId === userId ? ('welper' as const) : ('customer' as const);
      if (role === 'welper' && booking.status === BookingRequestStatus.PENDING) {
        throw new BadRequestException(
          'Pending booking requests must be declined by the welper, not cancelled.',
        );
      }
      if (booking.status === BookingRequestStatus.DISPUTED) {
        throw new BadRequestException(
          'This booking is under dispute. It cannot be cancelled by participants until support resolves the dispute.',
        );
      }

      validateTransition(booking.status, BookingRequestStatus.CANCELLED);

      const offset = timezoneOffsetMinutes ?? booking.timezoneOffsetMinutes ?? null;
      let chargeLateCancellationFee = false;
      if (
        role === 'customer' &&
        booking.status !== BookingRequestStatus.PENDING &&
        booking.scheduledDate &&
        booking.scheduledStartTime
      ) {
        const scheduledUtcMs = scheduledTimeToUtcMs(
          booking.scheduledDate,
          booking.scheduledStartTime,
          offset,
          booking.timezoneName ?? null,
        );
        const hoursUntil = (scheduledUtcMs - Date.now()) / (1000 * 60 * 60);
        if (hoursUntil < FREE_CANCELLATION_HOURS && hoursUntil >= 0) {
          chargeLateCancellationFee = true;
          this.logger.warn(
            `Late cancellation for booking ${bookingId} (${hoursUntil.toFixed(1)}h before service) — one-hour fee applies`,
          );
        }
      }

      if (booking.status === BookingRequestStatus.ACCEPTED) {
        await queryRunner.manager.update(BookingReschedule, { bookingId, status: 'pending' }, {
          status: 'expired', resolvedAt: new Date(),
        });
      }
      booking.status = BookingRequestStatus.CANCELLED;
      booking.cancelledBy = userId;
      booking.cancelledAt = new Date();
      booking.cancellationSource = role;
      if (booking.promo) await this.promotionsService.transition(queryRunner.manager, booking.id, 'released');
      booking.cancellationFeeCents = 0;
      booking.cancellationReason = reason ?? null;

      return { booking: await bookingRepo.save(booking), chargeLateCancellationFee, role };
    });
    const { role } = saved;
    this.logger.log(`Booking ${bookingId} cancelled by ${role} ${userId}`);
    const cancelPayment = await this.paymentService.onBookingCanceled(saved.booking.id, {
      chargeLateCancellationFee: saved.chargeLateCancellationFee,
    });
    const savedBooking = saved.booking;
    const lateFeeCents = cancelPayment?.lateFeeCents ?? 0;
    if (lateFeeCents > 0) savedBooking.cancellationFeeCents = lateFeeCents;
    const paymentSummary = await this.paymentService.getBookingPaymentSummary(savedBooking.id);
    if (paymentSummary?.phase === 'captured' && !saved.chargeLateCancellationFee) {
      this.logger.warn(
        `Booking ${savedBooking.id} cancelled after card capture; funds were not auto-refunded. Use admin dispute resolution with refund if the customer should be reimbursed.`,
      );
    }
    if (options.silent) return this.toResponse(savedBooking, userId, role);
    const notifyUserId = userId === savedBooking.customerId ? savedBooking.welperId : savedBooking.customerId;
    const cancelRecipientRole =
      notifyUserId === savedBooking.customerId ? ('customer' as const) : ('welper' as const);
    // A customer's cancellation is "late" in the notices only when the fee was
    // really captured: they tell the customer it is retained and the welper
    // that a share reaches their payout. A welper's own late cancel stays time-based.
    const withinFreeWindow =
      role === 'customer' ? lateFeeCents <= 0 : !this.isLateCancellation(savedBooking, timezoneOffsetMinutes);
    const [customerName, welperName] = await Promise.all([
      this.resolvePersonDisplayName('customer', savedBooking.customerId),
      this.resolvePersonDisplayName('welper', savedBooking.welperId),
    ]);
    const cancelNotice: BookingEmailVariables = {
      cancellationReason: reason ?? undefined,
      cancelledByRole: role,
      cancelWithinFreeWindow: withinFreeWindow ? 'true' : 'false',
      customerName,
      welperName,
    };
    await this.notifyBookingEvent(
      savedBooking,
      notifyUserId,
      'booking_cancelled',
      { ...cancelNotice, cancelRecipientRole },
      undefined,
      'booking_cancelled',
    );
    // The person who cancelled gets a confirmation too: for a customer charged
    // the late fee it is the only written notice of that charge.
    await this.notifyBookingEvent(
      savedBooking,
      userId,
      'booking_cancelled',
      { ...cancelNotice, cancelRecipientRole: role },
      undefined,
      'booking_cancelled',
    );
    return this.toResponse(savedBooking, userId, role);
  }

  // ─── Recurring series ──────────────────────────────────────────────────

  /**
   * Creates one later visit of an accepted series: a normal accepted booking
   * whose card hold is scheduled like any other. Returns why when the date
   * cannot be booked.
   */
  async createSeriesVisit(input: {
    seriesId: string;
    customerId: string;
    welperId: string;
    offeringId: string;
    answers: Record<string, string | number | boolean>;
    notes: string | null;
    date: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    timezoneOffsetMinutes: number | null;
    timezoneName: string | null;
  }): Promise<{ booking: BookingRequest } | { skipped: 'unavailable' | 'conflict' | 'inactive' | 'payment' | 'exists' }> {
    let offering: Awaited<ReturnType<ServiceOfferingService['findById']>>;
    try {
      offering = await this.serviceOfferingService.findById(input.offeringId);
    } catch {
      return { skipped: 'inactive' };
    }
    if (!offering.active || offering.welperId !== input.welperId) return { skipped: 'inactive' };

    const startTime = input.startTime.slice(0, 5);
    const endTime = input.endTime.slice(0, 5);
    const serviceAddress = await this.resolveCustomerServiceAddress(input.customerId);
    let offset = input.timezoneOffsetMinutes;
    if (input.timezoneName) {
      try {
        offset = assertSchedule(input.date, startTime, endTime, input.durationMinutes, input.timezoneName);
      } catch (error) {
        if (error instanceof BadRequestException) return { skipped: 'unavailable' };
        throw error;
      }
    }
    const pricing = await this.quoteSeriesVisit(input.customerId, offering, input.durationMinutes, serviceAddress);

    let saved: BookingRequest;
    try {
      const result = await this.withTransaction(async (queryRunner) => {
        await this.availabilityService.lockSchedule(queryRunner.manager, input.welperId);
        // Another scheduler may have filled this occurrence since we read the series.
        const repo = queryRunner.manager.getRepository(BookingRequest);
        if (await repo.existsBy([
          { seriesId: input.seriesId, seriesOccurrenceDate: input.date },
          { seriesId: input.seriesId, scheduledDate: input.date },
        ])) return 'exists' as const;
        const available = await this.availabilityService.isSlotAvailable(
          input.welperId, input.date, startTime, endTime, queryRunner.manager,
        );
        if (!available) return 'unavailable' as const;
        if ((await this.countConflicts(repo, input.welperId, input.date, startTime, endTime)) > 0) {
          return 'conflict' as const;
        }
        return repo.save(
          repo.create({
            seriesId: input.seriesId,
            customerId: input.customerId,
            welperId: input.welperId,
            serviceOfferingId: input.offeringId,
            answers: input.answers,
            status: BookingRequestStatus.PENDING,
            scheduledDate: input.date,
            scheduledStartTime: startTime,
            scheduledEndTime: endTime,
            durationMinutes: input.durationMinutes,
            timezoneOffsetMinutes: offset,
            timezoneName: input.timezoneName,
            hourlyRate: pricing.hourlyRate,
            promo: null,
            totalPrice: pricing.totalPrice,
            address: serviceAddress,
            notes: input.notes,
          }),
        );
      });
      if (typeof result === 'string') return { skipped: result };
      saved = result;
    } catch (error) {
      // The unique (series, date) index: another run already created this visit.
      if ((error as { code?: string }).code === '23505') return { skipped: 'exists' };
      throw error;
    }

    const pending = { id: saved.id, status: BookingRequestStatus.PENDING };
    try {
      await this.paymentService.prepareAuthorizationForAcceptance(saved.id);
    } catch (error) {
      this.logger.warn(`Series visit ${saved.id} could not be authorised: ${String(error)}`);
      const cancelled = await this.bookingRepo.update(pending, {
        status: BookingRequestStatus.CANCELLED,
        cancelledAt: new Date(),
        cancellationSource: 'payment_authorization_deadline',
        cancellationReason: 'Payment authorization could not be prepared for this visit',
      });
      if (cancelled.affected) {
        await this.paymentService.onBookingCanceled(saved.id);
        return { skipped: 'payment' };
      }
      return this.settleChangedSeriesVisit(saved.id);
    }

    const accepted = await this.bookingRepo.update(pending, { status: BookingRequestStatus.ACCEPTED, acceptedAt: new Date() });
    if (!accepted.affected) return this.settleChangedSeriesVisit(saved.id);
    this.logger.log(`Series ${input.seriesId}: visit ${saved.id} created for ${input.date}`);
    return { booking: { ...saved, status: BookingRequestStatus.ACCEPTED } as BookingRequest };
  }

  private async settleChangedSeriesVisit(id: string): Promise<{ skipped: 'exists' }> {
    // A cancellation may have finished before its new hold was recorded.
    const visit = await this.bookingRepo.findOne({ where: { id }, select: { status: true } });
    if (visit?.status === BookingRequestStatus.CANCELLED || visit?.status === BookingRequestStatus.DECLINED) {
      await this.paymentService.onBookingCanceled(id);
    }
    return { skipped: 'exists' };
  }

  /**
   * Moves a far-off series visit to the Welper's current rate. Only visits
   * with no card hold yet are touched. Returns the new hourly charge when it changed.
   */
  async repriceSeriesVisit(bookingId: string, expectedDate: string): Promise<number | null> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (
      !booking ||
      !booking.seriesId || booking.scheduledDate !== expectedDate || !booking.scheduledStartTime || booking.hourlyRate == null ||
      booking.promo ||
      booking.status !== BookingRequestStatus.ACCEPTED ||
      booking.paymentAuthorizationStatus !== 'scheduled' ||
      !booking.durationMinutes
    ) {
      return null;
    }
    let offering: Awaited<ReturnType<ServiceOfferingService['findById']>>;
    try {
      offering = await this.serviceOfferingService.findById(booking.serviceOfferingId);
    } catch {
      return null;
    }
    const pricing = await this.quoteSeriesVisit(
      booking.customerId,
      offering,
      booking.durationMinutes,
      booking.address ?? (await this.resolveCustomerServiceAddress(booking.customerId)),
    );
    if (pricing.hourlyRate == null || Number(booking.hourlyRate) === pricing.hourlyRate) return null;
    return this.withTransaction(async ({ manager }) => {
      const changed = await manager.update(BookingRequest, {
        id: booking.id, status: BookingRequestStatus.ACCEPTED, paymentAuthorizationStatus: 'scheduled',
        scheduledDate: expectedDate, scheduledStartTime: booking.scheduledStartTime!,
        hourlyRate: booking.hourlyRate!,
      }, { hourlyRate: pricing.hourlyRate, totalPrice: pricing.totalPrice });
      if (!changed.affected) return null;
      await manager.update(BookingReschedule, { bookingId, status: 'pending' }, {
        status: 'expired', resolvedAt: new Date(),
      });
      return pricing.hourlyRate;
    });
  }

  /** True when the Welper works then and has no other booking in the way. */
  async isWelperFree(welperId: string, date: string, startTime: string, endTime: string): Promise<boolean> {
    const start = startTime.slice(0, 5);
    const end = endTime.slice(0, 5);
    if (!(await this.availabilityService.isSlotAvailable(welperId, date, start, end))) return false;
    return (await this.countConflicts(this.bookingRepo, welperId, date, start, end)) === 0;
  }

  private async quoteSeriesVisit(
    customerId: string,
    offering: { hourlyRate?: number | string | null },
    durationMinutes: number,
    address: Record<string, string>,
  ): Promise<{ hourlyRate: number | null; totalPrice: number | null }> {
    if (!offering.hourlyRate) return { hourlyRate: null, totalPrice: null };
    const hourlyRate = customerHourlyChargeFromWelperRate(Number(offering.hourlyRate));
    const context: BookingTaxContext = { id: 'pricing-preview', customerId, hourlyRate: String(hourlyRate), address };
    const { totalDollars } = await this.bookingTaxService.quoteScheduledJobTotal(context, durationMinutes);
    return { hourlyRate, totalPrice: totalDollars };
  }

  // ─── Notifications ─────────────────────────────────────────────────────

  private async notifyBookingEvent(
    booking: BookingRequest,
    userId: string,
    emailType: BookingEmailType,
    extraVars: BookingEmailVariables = {},
    offering?: { serviceDescription?: string; hourlyRate?: number | null },
    kind?: string,
  ): Promise<void> {
    const locale = await this.notificationService.resolveLocaleForUser(userId);
    const baseUrl = getFrontendBaseUrl();
    const actionUrl = buildBookingActionUrl(baseUrl, booking.id, locale);
    const searchUrl = buildDashboardActionUrl(baseUrl, '/dashboard/marketplace', locale);
    let serviceName = offering?.serviceDescription?.slice(0, 80) || 'Service';
    if (!offering && booking.serviceOfferingId) {
      try {
        const off = await this.serviceOfferingService.findById(booking.serviceOfferingId);
        serviceName = off.serviceDescription?.slice(0, 80) || 'Service';
      } catch {
        serviceName = 'Service';
      }
    }
    const addressStr = booking.address && typeof booking.address === 'object'
      ? [booking.address.street, booking.address.city, booking.address.region, booking.address.postalCode].filter(Boolean).join(', ')
      : undefined;
    const firstName = await this.resolvePersonFirstName(
      userId === booking.customerId ? 'customer' : 'welper',
      userId,
    );
    const variables: BookingEmailVariables = {
      serviceName,
      scheduledDate: booking.scheduledDate ?? undefined,
      startTime: booking.scheduledStartTime ? this.normalizeTime(booking.scheduledStartTime) ?? undefined : undefined,
      endTime: booking.scheduledEndTime ? this.normalizeTime(booking.scheduledEndTime) ?? undefined : undefined,
      totalPrice: booking.totalPrice != null ? String(booking.totalPrice) : undefined,
      bookingUrl: actionUrl,
      searchUrl,
      reviewUrl: actionUrl,
      address: addressStr,
      firstName,
      ...extraVars,
    };
    const copy = getBookingNotificationCopy(emailType, locale, variables);
    const smsType = this.resolveBookingSmsType(emailType, userId, booking);
    const smsBody = smsType
      ? getSmsBody(smsType, locale === 'fr' ? 'fr' : 'en', {
          welperName: variables.welperName,
          customerName: variables.customerName,
        })
      : undefined;
    try {
      await this.notificationService.send({
        userId,
        category: NotificationCategory.BOOKING,
        title: copy.title,
        body: copy.body,
        metadata: { bookingId: booking.id, actionUrl, kind: kind ?? emailType },
        bookingEmailType: emailType,
        bookingEmailVariables: variables,
        smsBody,
      });
    } catch (err) {
      this.logger.warn(`Failed to send booking notification: ${(err as Error).message}`);
    }
  }

  /**
   * Map booking email events to SMS templates from the Welpco SMS flow.
   * Cancellation SMS: customer receives when welper cancels; welper when customer cancels.
   * Whoever cancelled gets none (they get the email and in-app confirmation).
   */
  private resolveBookingSmsType(
    emailType: BookingEmailType,
    recipientUserId: string,
    booking: BookingRequest,
  ): SmsTemplateType | undefined {
    switch (emailType) {
      case 'booking_request_sent':
        return 'customer_booking_request_sent';
      case 'booking_created':
        return 'welper_booking_request';
      case 'booking_accepted':
        return 'customer_booking_accepted';
      case 'booking_accepted_welper':
        return undefined;
      case 'booking_declined':
        return 'customer_booking_declined';
      case 'booking_checked_in':
        return 'customer_booking_checked_in';
      case 'booking_cancelled':
        // No text message to the person who just cancelled.
        if (recipientUserId === booking.cancelledBy) return undefined;
        if (recipientUserId === booking.welperId) {
          return 'welper_booking_cancelled';
        }
        if (recipientUserId === booking.customerId) {
          return 'customer_booking_cancelled';
        }
        return undefined;
      default:
        return undefined;
    }
  }
  // ─── Conflict Detection ───────────────────────────────────────────────

  /**
   * Check if the welper has overlapping accepted/in-progress bookings
   * for the given date and time window.
   */
  private async checkConflicts(
    welperId: string,
    date: string,
    startTime: string,
    endTime: string,
    excludeBookingId?: string,
  ): Promise<void> {
    const count = await this.countConflicts(this.bookingRepo, welperId, date, startTime, endTime, excludeBookingId);
    if (count > 0) {
      throw new BadRequestException(
        'The welper has a scheduling conflict for the requested time slot',
      );
    }
  }

  /** Same as checkConflicts but using a repository from a transaction (e.g. queryRunner.manager). */
  private async checkConflictsInTransaction(
    queryRunner: { manager: { getRepository: (entity: any) => Repository<BookingRequest> } },
    welperId: string,
    date: string,
    startTime: string,
    endTime: string,
    excludeBookingId?: string,
  ): Promise<void> {
    const repo = queryRunner.manager.getRepository(BookingRequest);
    const count = await this.countConflicts(repo, welperId, date, startTime, endTime, excludeBookingId);
    if (count > 0) {
      throw new BadRequestException(
        'The welper has a scheduling conflict for the requested time slot',
      );
    }
  }

  private async countConflicts(
    repo: Repository<BookingRequest>,
    welperId: string,
    date: string,
    startTime: string,
    endTime: string,
    excludeBookingId?: string,
  ): Promise<number> {
    const qb = repo
      .createQueryBuilder('b')
      .where('b.welper_id = :welperId', { welperId })
      .andWhere('b.scheduled_date = :date', { date })
      .andWhere('b.status IN (:...activeStatuses)', {
        activeStatuses: BUSY_STATUSES,
      })
      .andWhere(`NOT ${dueRequest('b')}`)
      .andWhere('b.scheduled_start_time < :endTime', { endTime })
      .andWhere('b.scheduled_end_time > :startTime', { startTime });

    if (excludeBookingId) {
      qb.andWhere('b.id != :excludeId', { excludeId: excludeBookingId });
    }
    return qb.getCount();
  }

  // ─── Private Helpers ──────────────────────────────────────────────────

  /** Fetch a booking with a pessimistic write lock inside a transaction — used by welper state transitions. */
  private async getBookingForWelperLocked(
    queryRunner: { manager: { getRepository: (entity: any) => Repository<BookingRequest> } },
    bookingId: string,
    welperId: string,
  ): Promise<BookingRequest> {
    const repo = queryRunner.manager.getRepository(BookingRequest);
    const booking = await repo
      .createQueryBuilder('b')
      .setLock('pessimistic_write')
      .where('b.id = :id', { id: bookingId })
      .getOne();
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    if (booking.welperId !== welperId) {
      throw new ForbiddenException('You are not authorized to manage this booking');
    }
    return booking;
  }

  private isLateCancellation(
    booking: BookingRequest,
    timezoneOffsetMinutes?: number,
  ): boolean {
    if (!booking.scheduledDate || !booking.scheduledStartTime) {
      return false;
    }
    const offset = timezoneOffsetMinutes ?? booking.timezoneOffsetMinutes ?? null;
    const scheduledUtcMs = scheduledTimeToUtcMs(
      booking.scheduledDate,
      booking.scheduledStartTime,
      offset,
      booking.timezoneName ?? null,
    );
    const hoursUntil = (scheduledUtcMs - Date.now()) / (1000 * 60 * 60);
    return hoursUntil < FREE_CANCELLATION_HOURS && hoursUntil >= 0;
  }

  private async resolvePersonFirstName(
    role: 'customer' | 'welper',
    id: string,
  ): Promise<string | undefined> {
    try {
      if (role === 'customer') {
        const p = await this.customerProfileService.findByCustomerId(id);
        return p.firstName?.trim() || undefined;
      }
      const p = await this.welperProfileService.findByWelperId(id);
      return p.firstName?.trim() || undefined;
    } catch {
      return undefined;
    }
  }

  async resolvePersonDisplayName(
    role: 'customer' | 'welper',
    id: string,
  ): Promise<string | undefined> {
    try {
      if (role === 'customer') {
        const p = await this.customerProfileService.findByCustomerId(id);
        const n = [p.firstName, p.lastName].filter(Boolean).join(' ').trim();
        if (n) return n;
      } else {
        const p = await this.welperProfileService.findByWelperId(id);
        const n = formatWelperDisplayNameForCustomer(p.firstName, p.lastName, '');
        if (n.trim()) return n;
      }
    } catch {
      /* try email local-part */
    }
    try {
      const u = await this.usersService.findById(id);
      const local = u.email?.split('@')[0]?.trim();
      if (local) return local;
    } catch {
      /* no name */
    }
    return undefined;
  }
}
