import { Test, TestingModule } from '@nestjs/testing';
import { PromotionsService } from '../promotions/promotions.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BookingService } from './booking.service';
import { scheduledTimeToUtcMs } from './booking-schedule-time';
import { BookingRequest, BookingRequestStatus } from './entities/booking-request.entity';
import { BookingServiceReceipt } from './entities/booking-service-receipt.entity';
import { ServiceOfferingService } from '../profile-management/service-offering/service-offering.service';
import { ServiceQuestionsService } from '../content-management/service-questions/service-questions.service';
import { AvailabilityService } from '../profile-management/availability/availability.service';
import { NotificationService } from '../notification/notification.service';
import { PaymentService } from '../payment/payment.service';
import { ApplicationSettingsService } from '../payment/application-settings.service';
import { BookingTaxService } from '../payment/booking-tax.service';
import { CustomerProfileService } from '../profile-management/customer-profile/customer-profile.service';
import { WelperProfileService } from '../profile-management/welper-profile/welper-profile.service';
import { UsersService } from '../user-management/users/users.service';
import { UserBlockService } from '../user-management/users/user-block.service';
import { S3UrlPresignerService } from '../../clients/s3';
import { BackgroundCheckService } from '../safety-verification/background-check.service';
import { StripeConnectService } from '../payment/stripe-connect.service';
import { PayoutMethodChoice } from '../profile-management/entities/payout-method-choice.enum';
import { QuestionType } from '../content-management/entities/question.entity';
import { JobPostingService } from '../job-posting/job-posting.service';

describe('BookingService', () => {
  let service: BookingService;

  const mockBookingRepo = {
    update: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const mockServiceOfferingService = {
    findById: jest.fn(),
    findCategoryLabelsByIds: jest.fn().mockResolvedValue(new Map()),
  };

  const mockServiceQuestionsService = {
    findByServiceCategory: jest.fn(),
  };

  const mockAvailabilityService = {
    isSlotAvailable: jest.fn(),
    lockSchedule: jest.fn(),
  };

  const mockNotificationService = {
    emitForUser: jest.fn().mockResolvedValue(null),
    send: jest.fn().mockResolvedValue(undefined),
    resolveLocaleForUser: jest.fn().mockResolvedValue('en'),
  };

  const mockServiceReceiptRepo = {
    findOne: jest.fn().mockResolvedValue(null),
    find: jest.fn().mockResolvedValue([]),
    save: jest.fn(),
    delete: jest.fn(),
    create: jest.fn(),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };

  const mockPaymentService = {
    assertCustomerHasDefaultPaymentMethod: jest.fn().mockResolvedValue(undefined),
    getBookingPaymentSummary: jest.fn().mockResolvedValue(null),
    getAuthorizedHoldCents: jest.fn().mockResolvedValue(null),
    captureForServiceReceipt: jest.fn().mockResolvedValue({ primaryCapturedCents: 0 }),
    onBookingServiceCompleted: jest.fn().mockResolvedValue(undefined),
    onBookingCanceled: jest.fn().mockResolvedValue(undefined),
    authorizeHoldBeforeWelperAccept: jest.fn().mockResolvedValue(undefined),
    prepareAuthorizationForAcceptance: jest.fn().mockResolvedValue(undefined),
  };

  const mockApplicationSettingsService = {
    getBookingTaxRateBps: jest.fn().mockResolvedValue(0),
    getDisputeReportWindowMinutes: jest.fn().mockResolvedValue(1440),
  };

  const mockBookingTaxService = {
    quoteScheduledJobTotal: jest.fn().mockResolvedValue({ totalDollars: 0, quote: null }),
    quoteServiceReceipt: jest.fn().mockResolvedValue({
      subtotalCents: 0,
      taxCents: 0,
      totalCents: 0,
      taxRateBps: 0,
      stripeTaxCalculationId: '',
    }),
  };

  const mockCustomerProfileService = {
    findByCustomerId: jest.fn().mockResolvedValue({
      firstName: 'Test',
      lastName: 'Customer',
      address: {
        streetAddress: '123 Main St',
        city: 'Montreal',
        state: 'QC',
        zipCode: 'H2X 1Y4',
        country: 'CA',
      },
    }),
    findDisplayInfoByCustomerId: jest.fn().mockResolvedValue({
      displayName: 'Test Customer',
      photoUrl: null,
    }),
    findDisplayInfoByCustomerIds: jest.fn().mockResolvedValue(new Map()),
  };

  const mockWelperProfileService = {
    findByWelperId: jest.fn().mockResolvedValue({ firstName: 'Test', lastName: 'Welper' }),
    findDisplayInfoByWelperIds: jest.fn().mockResolvedValue(new Map()),
  };

  const mockUsersService = {
    findById: jest.fn().mockResolvedValue({ email: 'user@example.com' }),
  };

  const mockBackgroundCheckService = {
    assertCanAcceptBookings: jest.fn().mockResolvedValue(undefined),
  };

  const mockStripeConnectService = {
    isOnboardingComplete: jest.fn().mockResolvedValue(false),
  };

  const mockQueryRunner = {
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
    manager: {
      update: jest.fn(),
      getRepository: jest.fn(),
    },
  };

  const mockDataSource = {
    createQueryRunner: jest.fn(() => mockQueryRunner),
    transaction: jest.fn(async (cb: (manager: unknown) => Promise<unknown>) =>
      cb(mockQueryRunner.manager),
    ),
  };

  /** Query builder returned inside transaction repo (conflict check + pessimistic lock reads). */
  const txQueryBuilder = {
    setLock: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(null),
    getCount: jest.fn().mockResolvedValue(0),
  };

  let txBookingRepo: {
    update: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockServiceReceiptRepo.findOne.mockResolvedValue(null);
    txQueryBuilder.getOne.mockResolvedValue(null);
    txQueryBuilder.getCount.mockResolvedValue(0);

    txBookingRepo = {
      update: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(txQueryBuilder),
    };
    mockQueryRunner.manager.getRepository.mockReturnValue(txBookingRepo);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingService,
        { provide: PromotionsService, useValue: { transition: jest.fn(), claim: jest.fn(), reserve: jest.fn() } },
        { provide: getRepositoryToken(BookingRequest), useValue: mockBookingRepo },
        { provide: getRepositoryToken(BookingServiceReceipt), useValue: mockServiceReceiptRepo },
        { provide: DataSource, useValue: mockDataSource },
        { provide: ServiceOfferingService, useValue: mockServiceOfferingService },
        { provide: ServiceQuestionsService, useValue: mockServiceQuestionsService },
        { provide: AvailabilityService, useValue: mockAvailabilityService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: PaymentService, useValue: mockPaymentService },
        { provide: ApplicationSettingsService, useValue: mockApplicationSettingsService },
        { provide: BookingTaxService, useValue: mockBookingTaxService },
        { provide: CustomerProfileService, useValue: mockCustomerProfileService },
        { provide: WelperProfileService, useValue: mockWelperProfileService },
        { provide: UsersService, useValue: mockUsersService },
        {
          provide: UserBlockService,
          useValue: {
            assertNotBlocked: async () => undefined,
            stateBetween: async () => ({ blocked: false, blockedByMe: false }),
          },
        },
        { provide: BackgroundCheckService, useValue: mockBackgroundCheckService },
        { provide: StripeConnectService, useValue: mockStripeConnectService },
        { provide: JobPostingService, useValue: {} },
        {
          provide: S3UrlPresignerService,
          useValue: {
            // Tests don't exercise S3; default to "no presigner configured" so
            // evidenceFiles[].signedUrl resolves to null without hitting AWS.
            isConfigured: () => false,
            getTtlSeconds: () => 900,
            presignGet: jest.fn().mockResolvedValue(null),
            presignGetMany: jest.fn().mockResolvedValue([]),
          },
        },
      ],
    }).compile();

    service = module.get<BookingService>(BookingService);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('persisted service receipt retries', () => {
    it('keeps the exact receipt after capture failure and retries without recalculating or changing its ID', async () => {
      const booking = { id: 'receipt-retry', customerId: 'c1', welperId: 'w1', status: BookingRequestStatus.IN_PROGRESS,
        hourlyRate: 100, promo: { percentage: 10 }, createdAt: new Date(), updatedAt: new Date() } as BookingRequest;
      let persisted: BookingServiceReceipt | null = null;
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockServiceReceiptRepo.findOne.mockImplementation(async () => persisted);
      mockServiceReceiptRepo.create.mockImplementation(row => ({ id: 'same-receipt', ...row }));
      mockServiceReceiptRepo.save.mockImplementation(async row => { persisted = row; return row; });
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation(async row => row);
      mockQueryRunner.manager.getRepository.mockImplementation((entity: unknown) => entity === BookingServiceReceipt ? mockServiceReceiptRepo : txBookingRepo);
      jest.spyOn(service as never, 'assertReceiptBillingWindowReasonable' as never).mockReturnValue(undefined as never);
      jest.spyOn(service as never, 'toResponse' as never).mockReturnValue({ id: booking.id } as never);
      jest.spyOn(service as never, 'attachPaymentAndReceipt' as never).mockResolvedValue(undefined as never);
      jest.spyOn(service as never, 'attachDisputeReportWindow' as never).mockResolvedValue(undefined as never);
      jest.spyOn(service as never, 'toServiceReceiptDto' as never).mockImplementation((async (receipt: unknown) => receipt) as never);
      jest.spyOn(service as never, 'notifyBookingEvent' as never).mockResolvedValue(undefined as never);
      mockBookingTaxService.quoteServiceReceipt.mockResolvedValue({ subtotalCents: 9000, taxCents: 1170, totalCents: 10170, taxRateBps: 1300, stripeTaxCalculationId: 'saved-tax' });
      mockPaymentService.captureForServiceReceipt.mockRejectedValueOnce(new Error('capture timeout'))
        .mockResolvedValue({ primaryCapturedCents: 10170 });
      const dto = { billingCheckInAt: '2026-10-13T10:00:00Z', billingCheckOutAt: '2026-10-13T11:00:00Z' };
      await expect(service.submitServiceReceipt(booking.id, 'w1', dto)).rejects.toThrow('capture timeout');
      expect(booking.status).toBe(BookingRequestStatus.COMPLETED);
      expect(mockServiceReceiptRepo.delete).not.toHaveBeenCalled();
      expect(persisted).toMatchObject({ id: 'same-receipt', originalSubtotalCents: 10000, discountCents: 1000, subtotalCents: 9000, totalCents: 10170 });
      await service.submitServiceReceipt(booking.id, 'w1', { ...dto, billingCheckOutAt: '2026-10-13T15:00:00Z' });
      expect(mockBookingTaxService.quoteServiceReceipt).toHaveBeenCalledTimes(1);
      expect(mockServiceReceiptRepo.create).toHaveBeenCalledTimes(1);
      expect(mockPaymentService.captureForServiceReceipt).toHaveBeenLastCalledWith(expect.objectContaining({ receiptId: 'same-receipt', receiptTotalCents: 10170 }));
      await service.submitServiceReceipt(booking.id, 'w1', dto);
      expect(mockPaymentService.captureForServiceReceipt).toHaveBeenCalledTimes(2);
      const draft = await service.getServiceReceiptDraft(booking.id, 'c1', 'customer');
      expect(draft).toMatchObject({ computedTotalCents: 10170, originalSubtotalCents: 10000, discountCents: 1000 });
      expect(mockBookingTaxService.quoteServiceReceipt).toHaveBeenCalledTimes(1);
      expect(mockServiceReceiptRepo.update).toHaveBeenCalledWith(expect.objectContaining({ id: 'same-receipt' }), expect.objectContaining({ sentToCustomerAt: expect.any(Date) }));
    });
  });

  describe('default receipt check-out', () => {
    const booking = {
      scheduledDate: '2026-10-13',
      scheduledStartTime: '10:00',
      scheduledEndTime: '12:00',
      timezoneOffsetMinutes: 0,
      timezoneName: null,
    } as unknown as BookingRequest;
    const scheduledEnd = new Date(scheduledTimeToUtcMs('2026-10-13', '12:00', 0, null));
    const checkIn = new Date(scheduledEnd.getTime() - 2 * 60 * 60 * 1000);
    const propose = (b: BookingRequest, checkedIn: Date, now: Date): Date =>
      (service as unknown as { defaultReceiptCheckOut(b: BookingRequest, i: Date, n: Date): Date })
        .defaultReceiptCheckOut(b, checkedIn, now);

    it('proposes now while the receipt is prepared around the service', () => {
      const now = new Date(scheduledEnd.getTime() + 30 * 60 * 1000);
      expect(propose(booking, checkIn, now)).toEqual(now);
    });

    it('proposes the scheduled end when the receipt is prepared days later (after a closed report)', () => {
      const now = new Date(scheduledEnd.getTime() + 3 * 24 * 60 * 60 * 1000);
      expect(propose(booking, checkIn, now)).toEqual(scheduledEnd);
    });

    it('never proposes a check-out before the check-in', () => {
      const lateCheckIn = new Date(scheduledEnd.getTime() + 60 * 60 * 1000);
      const now = new Date(scheduledEnd.getTime() + 3 * 24 * 60 * 60 * 1000);
      expect(propose(booking, lateCheckIn, now)).toEqual(lateCheckIn);
    });

    it('falls back to now when the booking has no schedule', () => {
      const now = new Date('2026-10-20T00:00:00Z');
      expect(propose({} as BookingRequest, checkIn, now)).toEqual(now);
    });
  });

  describe('create', () => {
    const customerId = 'customer-1';
    const welperId = 'welper-1';
    const offeringId = 'offering-1';
    const dto = {
      welperId,
      offeringId,
      answers: {},
      scheduledDate: '2030-06-15',
      scheduledStartTime: '09:00',
      scheduledEndTime: '11:00',
      durationMinutes: 120,
    };

    it('validates, snapshots, and reserves the promo in the booking transaction', async () => {
      const promo = { id: 'promo', code: 'SAVE10', percentage: 10, revision: 'revision', usageType: 'once_per_customer' as const };
      const promotions = (service as unknown as { promotionsService: PromotionsService }).promotionsService;
      jest.spyOn(promotions, 'claim').mockResolvedValue(promo);
      mockServiceOfferingService.findById.mockResolvedValue({ id: offeringId, welperId, serviceCategoryId: 'cat-1', active: true, hourlyRate: 50 });
      mockServiceQuestionsService.findByServiceCategory.mockResolvedValue([]);
      mockAvailabilityService.isSlotAvailable.mockResolvedValue(true);
      txBookingRepo.create.mockImplementation(input => ({ ...input, id: 'promo-booking', createdAt: new Date(), updatedAt: new Date() }));
      txBookingRepo.save.mockImplementation(async booking => booking);
      mockBookingTaxService.quoteServiceReceipt.mockResolvedValueOnce({ subtotalCents: 11250, taxCents: 1463, totalCents: 12713, taxRateBps: 1300, stripeTaxCalculationId: 'taxcalc_promo' });
      const result = await service.create(customerId, { ...dto, promoCode: 'SAVE10', promoRevision: 'revision' });
      expect(result.promo).toEqual(promo);
      expect(result.hourlyRate).toBe(62.5);
      expect(result.totalPrice).toBe(127.13);
      expect(promotions.claim).toHaveBeenCalledWith(mockQueryRunner.manager, customerId, 'SAVE10', 62.5, 'revision', true);
      expect(promotions.reserve).toHaveBeenCalledWith(mockQueryRunner.manager, 'promo-booking', customerId, promo);
      expect(mockBookingTaxService.quoteServiceReceipt).toHaveBeenCalledWith(expect.anything(), 11250, 'promo-estimate');
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });

    it('should throw when offering does not belong to welper', async () => {
      mockServiceOfferingService.findById.mockResolvedValue({
        id: offeringId,
        welperId: 'other-welper',
        serviceCategoryId: 'cat-1',
        active: true,
      });
      mockServiceQuestionsService.findByServiceCategory.mockResolvedValue([]);

      await expect(service.create(customerId, dto)).rejects.toThrow(BadRequestException);
      await expect(service.create(customerId, dto)).rejects.toThrow(
        'Offering does not belong to the specified welper',
      );
    });

    it('should throw when offering is inactive', async () => {
      mockServiceOfferingService.findById.mockResolvedValue({
        id: offeringId,
        welperId,
        serviceCategoryId: 'cat-1',
        active: false,
      });
      mockServiceQuestionsService.findByServiceCategory.mockResolvedValue([]);

      await expect(service.create(customerId, dto)).rejects.toThrow(BadRequestException);
      await expect(service.create(customerId, dto)).rejects.toThrow('Cannot book an inactive offering');
    });

    it('should throw when customer books own service', async () => {
      mockServiceOfferingService.findById.mockResolvedValue({
        id: offeringId,
        welperId: customerId,
        serviceCategoryId: 'cat-1',
        active: true,
      });
      mockServiceQuestionsService.findByServiceCategory.mockResolvedValue([]);

      await expect(service.create(customerId, { ...dto, welperId: customerId })).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.create(customerId, { ...dto, welperId: customerId })).rejects.toThrow(
        'Cannot book your own service',
      );
    });

    it('should throw when slot is not available in welper schedule', async () => {
      mockServiceOfferingService.findById.mockResolvedValue({
        id: offeringId,
        welperId,
        serviceCategoryId: 'cat-1',
        active: true,
        hourlyRate: 25,
      });
      mockServiceQuestionsService.findByServiceCategory.mockResolvedValue([]);
      mockAvailabilityService.isSlotAvailable.mockResolvedValue(false);

      await expect(service.create(customerId, dto)).rejects.toThrow(BadRequestException);
      await expect(service.create(customerId, dto)).rejects.toThrow(
        /not available in the welper's schedule/,
      );
    });

    it('should create booking when valid and slot available', async () => {
      mockServiceOfferingService.findById.mockResolvedValue({
        id: offeringId,
        welperId,
        serviceCategoryId: 'cat-1',
        active: true,
        hourlyRate: 25,
      });
      mockServiceQuestionsService.findByServiceCategory.mockResolvedValue([]);
      mockAvailabilityService.isSlotAvailable.mockResolvedValue(true);
      const savedBooking = {
        id: 'booking-1',
        customerId,
        welperId,
        serviceOfferingId: offeringId,
        status: BookingRequestStatus.PENDING,
        scheduledDate: dto.scheduledDate,
        scheduledStartTime: dto.scheduledStartTime,
        scheduledEndTime: dto.scheduledEndTime,
        durationMinutes: dto.durationMinutes,
        hourlyRate: 25,
        totalPrice: 50,
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      txBookingRepo.create.mockReturnValue(savedBooking);
      txBookingRepo.save.mockResolvedValue(savedBooking);

      const result = await service.create(customerId, dto);

      expect(result).toHaveProperty('id', 'booking-1');
      expect(result.status).toBe(BookingRequestStatus.PENDING);
      expect(mockAvailabilityService.isSlotAvailable).toHaveBeenCalledWith(
        welperId,
        dto.scheduledDate,
        dto.scheduledStartTime,
        dto.scheduledEndTime,
        mockQueryRunner.manager,
      );
      expect(txBookingRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          address: {
            street: '123 Main St',
            city: 'Montreal',
            region: 'QC',
            postalCode: 'H2X 1Y4',
            country: 'CA',
          },
        }),
      );
    });

    it('still rejects a conflicting request when the slot check passes (ad-hoc-only welper, W1)', async () => {
      // AvailabilityService skips the weekly-slot rule for ad-hoc-only welpers; the conflict
      // check against their pending/accepted/in_progress bookings must still run.
      mockServiceOfferingService.findById.mockResolvedValue({
        id: offeringId,
        welperId,
        serviceCategoryId: 'cat-1',
        active: true,
        hourlyRate: 25,
      });
      mockServiceQuestionsService.findByServiceCategory.mockResolvedValue([]);
      mockAvailabilityService.isSlotAvailable.mockResolvedValue(true);
      txQueryBuilder.getCount.mockResolvedValue(1);

      await expect(service.create(customerId, dto)).rejects.toThrow(
        'The welper has a scheduling conflict for the requested time slot',
      );
      expect(txQueryBuilder.andWhere).toHaveBeenCalledWith('b.status IN (:...activeStatuses)', {
        activeStatuses: [
          BookingRequestStatus.PENDING,
          BookingRequestStatus.ACCEPTED,
          BookingRequestStatus.IN_PROGRESS,
        ],
      });
      expect(txBookingRepo.create).not.toHaveBeenCalled();
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    });

    it('should throw when customer profile has no service address', async () => {
      mockCustomerProfileService.findByCustomerId.mockResolvedValueOnce({
        firstName: 'Test',
        lastName: 'Customer',
        address: null,
      });
      mockServiceOfferingService.findById.mockResolvedValue({
        id: offeringId,
        welperId,
        serviceCategoryId: 'cat-1',
        active: true,
        hourlyRate: 25,
      });
      mockServiceQuestionsService.findByServiceCategory.mockResolvedValue([]);

      await expect(service.create(customerId, dto)).rejects.toThrow(
        'Add a complete home address in Settings before booking.',
      );
    });

    it('should reject badly typed service question answers before saving', async () => {
      mockServiceOfferingService.findById.mockResolvedValue({
        id: offeringId,
        welperId,
        serviceCategoryId: 'cat-1',
        active: true,
        hourlyRate: 25,
      });
      mockServiceQuestionsService.findByServiceCategory.mockResolvedValue([
        {
          id: 'sq-count',
          questionId: 'count-q',
          isRequired: true,
          conditionalLogic: null,
          displayOrder: 0,
          question: {
            id: 'count-q',
            type: QuestionType.NUMBER,
            label: 'How many children',
            validationRules: { min: 1 },
          },
        },
      ]);

      await expect(
        service.create(customerId, {
          ...dto,
          answers: { 'count-q': 'two' as unknown as number },
        }),
      ).rejects.toThrow('Invalid answer for: How many children');
      expect(mockAvailabilityService.isSlotAvailable).not.toHaveBeenCalled();
      expect(txBookingRepo.create).not.toHaveBeenCalled();
    });

    it('should save only visible configured service question answers', async () => {
      mockServiceOfferingService.findById.mockResolvedValue({
        id: offeringId,
        welperId,
        serviceCategoryId: 'cat-1',
        active: true,
        hourlyRate: 25,
      });
      mockServiceQuestionsService.findByServiceCategory.mockResolvedValue([
        {
          id: 'sq-frequency',
          questionId: 'frequency-q',
          isRequired: true,
          conditionalLogic: null,
          displayOrder: 0,
          question: {
            id: 'frequency-q',
            type: QuestionType.CHOICE,
            label: 'One-time or recurring?',
            options: [
              { value: 'one-time', label: 'One time' },
              { value: 'recurring', label: 'Recurring' },
            ],
          },
        },
        {
          id: 'sq-recurrence',
          questionId: 'recurrence-q',
          isRequired: true,
          conditionalLogic: { showIf: { questionId: 'frequency-q', value: 'recurring' } },
          displayOrder: 1,
          question: {
            id: 'recurrence-q',
            type: QuestionType.TEXT,
            label: 'Recurrence',
          },
        },
      ]);
      mockAvailabilityService.isSlotAvailable.mockResolvedValue(true);
      txBookingRepo.create.mockImplementation((booking) => ({
        ...booking,
        id: 'booking-1',
        createdAt: new Date(),
        updatedAt: new Date(),
      }));
      txBookingRepo.save.mockImplementation((booking) => Promise.resolve(booking));

      await service.create(customerId, {
        ...dto,
        answers: {
          'frequency-q': 'one-time',
          'recurrence-q': 'stale weekly answer',
          'unknown-q': 'should not be saved',
        },
      });

      expect(txBookingRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          answers: { 'frequency-q': 'one-time' },
        }),
      );
    });
  });

  describe('findById', () => {
    it('should throw NotFound when booking does not exist', async () => {
      mockBookingRepo.findOne.mockResolvedValue(null);

      await expect(service.findById('missing', 'user-1', 'customer')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw Forbidden when user is not customer or welper', async () => {
      mockBookingRepo.findOne.mockResolvedValue({
        id: 'b1',
        customerId: 'c1',
        welperId: 'w1',
        status: BookingRequestStatus.PENDING,
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await expect(service.findById('b1', 'other-user', 'customer')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should offer welper accept and decline (not cancel) on pending requests', async () => {
      mockBookingRepo.findOne.mockResolvedValue({
        id: 'b1',
        customerId: 'c1',
        welperId: 'w1',
        status: BookingRequestStatus.PENDING,
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.findById('b1', 'w1', 'welper');

      expect(result.availableActions).toEqual(expect.arrayContaining(['accept', 'decline']));
      expect(result.availableActions).not.toContain('cancel');
    });

    it('should offer welper cancel (not accept/decline) after accepting', async () => {
      mockBookingRepo.findOne.mockResolvedValue({
        id: 'b1',
        customerId: 'c1',
        welperId: 'w1',
        status: BookingRequestStatus.ACCEPTED,
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.findById('b1', 'w1', 'welper');

      expect(result.availableActions).toContain('cancel');
      expect(result.availableActions).not.toContain('accept');
      expect(result.availableActions).not.toContain('decline');
    });

    it('should hide check-in until 60 minutes before the scheduled start', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-06-20T12:29:00.000Z'));
      mockBookingRepo.findOne.mockResolvedValue({
        id: 'b1',
        customerId: 'c1',
        welperId: 'w1',
        status: BookingRequestStatus.ACCEPTED,
        scheduledDate: '2026-06-20',
        scheduledStartTime: '09:30',
        scheduledEndTime: '11:30',
        timezoneOffsetMinutes: -240,
        timezoneName: 'America/Toronto',
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.findById('b1', 'w1', 'welper');

      expect(result.availableActions).not.toContain('check-in');
      expect(result.checkInAvailableAt).toBe('2026-06-20T12:30:00.000Z');
    });

    it('should show check-in at the 60-minute boundary', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-06-20T12:30:00.000Z'));
      mockBookingRepo.findOne.mockResolvedValue({
        id: 'b1',
        customerId: 'c1',
        welperId: 'w1',
        status: BookingRequestStatus.ACCEPTED,
        scheduledDate: '2026-06-20',
        scheduledStartTime: '09:30',
        scheduledEndTime: '11:30',
        timezoneOffsetMinutes: -240,
        timezoneName: 'America/Toronto',
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.findById('b1', 'w1', 'welper');

      expect(result.availableActions).toContain('check-in');
      expect(result.checkInAvailableAt).toBe('2026-06-20T12:30:00.000Z');
    });

    it('should still offer customer cancel on pending requests', async () => {
      mockBookingRepo.findOne.mockResolvedValue({
        id: 'b1',
        customerId: 'c1',
        welperId: 'w1',
        status: BookingRequestStatus.PENDING,
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.findById('b1', 'c1', 'customer');

      expect(result.availableActions).toContain('cancel');
      expect(result.availableActions).not.toContain('accept');
      expect(result.availableActions).not.toContain('decline');
    });
  });

  describe('checkIn', () => {
    const makeAcceptedBooking = () => ({
      id: 'b1',
      customerId: 'c1',
      welperId: 'w1',
      serviceOfferingId: 'offering-1',
      status: BookingRequestStatus.ACCEPTED,
      scheduledDate: '2026-06-20',
      scheduledStartTime: '09:30',
      scheduledEndTime: '11:30',
      durationMinutes: 120,
      timezoneOffsetMinutes: -240,
      timezoneName: 'America/Toronto',
      answers: {},
      checkedInAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    it('rejects check-in more than 60 minutes before the scheduled start', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-06-20T12:29:00.000Z'));
      const booking = makeAcceptedBooking();
      txQueryBuilder.getOne.mockResolvedValue(booking);

      const error = await service.checkIn('b1', 'w1').then(
        () => {
          throw new Error('checkIn() should have rejected');
        },
        (reason: unknown) => reason,
      );

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        statusCode: 400,
        code: 'CHECK_IN_TOO_EARLY',
        message: 'Check-in is not available yet.',
        availableAt: '2026-06-20T12:30:00.000Z',
      });
      expect(booking.status).toBe(BookingRequestStatus.ACCEPTED);
      expect(booking.checkedInAt).toBeNull();
      expect(txBookingRepo.save).not.toHaveBeenCalled();
      expect(mockNotificationService.send).not.toHaveBeenCalled();
    });

    it('allows check-in at the 60-minute boundary', async () => {
      const now = new Date('2026-06-20T12:30:00.000Z');
      jest.useFakeTimers().setSystemTime(now);
      const booking = makeAcceptedBooking();
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation(async (value: unknown) => value);

      const result = await service.checkIn('b1', 'w1');

      expect(result.status).toBe(BookingRequestStatus.IN_PROGRESS);
      expect(booking.checkedInAt).toEqual(now);
      expect(txBookingRepo.save).toHaveBeenCalledWith(booking);
    });

    it('continues to allow a late check-in', async () => {
      const now = new Date('2026-06-20T16:00:00.000Z');
      jest.useFakeTimers().setSystemTime(now);
      const booking = makeAcceptedBooking();
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation(async (value: unknown) => value);

      const result = await service.checkIn('b1', 'w1');

      expect(result.status).toBe(BookingRequestStatus.IN_PROGRESS);
      expect(booking.checkedInAt).toEqual(now);
    });

    it('rejects check-in when an accepted legacy booking has no schedule', async () => {
      const booking = {
        ...makeAcceptedBooking(),
        scheduledDate: null,
        scheduledStartTime: null,
      };
      txQueryBuilder.getOne.mockResolvedValue(booking);

      const error = await service.checkIn('b1', 'w1').then(
        () => {
          throw new Error('checkIn() should have rejected');
        },
        (reason: unknown) => reason,
      );

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        statusCode: 400,
        code: 'BOOKING_SCHEDULE_UNAVAILABLE',
      });
      expect(txBookingRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('accept', () => {
    const makePendingBooking = () => ({
      id: 'b1',
      customerId: 'c1',
      welperId: 'w1',
      status: BookingRequestStatus.PENDING,
      answers: {},
      scheduledDate: null,
      scheduledStartTime: null,
      scheduledEndTime: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    it('rejects with PAYOUT_ACCOUNT_REQUIRED when the welper has no completed payout account', async () => {
      mockWelperProfileService.findByWelperId.mockResolvedValue({
        firstName: 'Test',
        lastName: 'Welper',
        payoutMethodChoice: null,
      });
      mockStripeConnectService.isOnboardingComplete.mockResolvedValue(false);

      const err = await service.accept('b1', 'w1', 'welper').then(
        () => {
          throw new Error('accept() should have rejected');
        },
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(BadRequestException);
      expect((err as BadRequestException).getResponse()).toMatchObject({
        code: 'PAYOUT_ACCOUNT_REQUIRED',
        message: 'Connect your payout account to accept bookings.',
      });

      // Gate fires before any transition or payment hold.
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
      expect(mockPaymentService.prepareAuthorizationForAcceptance).not.toHaveBeenCalled();
    });

    it.each([false, true])('rechecks time off before accepting (changed during hold: %s)', async (duringHold) => {
      mockWelperProfileService.findByWelperId.mockResolvedValue({ payoutMethodChoice: PayoutMethodChoice.STRIPE });
      txQueryBuilder.getOne.mockResolvedValue({
        ...makePendingBooking(), scheduledDate: '2030-06-15', scheduledStartTime: '09:00', scheduledEndTime: '11:00',
      });
      if (duringHold) mockAvailabilityService.isSlotAvailable.mockResolvedValueOnce(true);
      mockAvailabilityService.isSlotAvailable.mockResolvedValueOnce(false);
      await expect(service.accept('b1', 'w1', 'welper')).rejects.toThrow('no longer available');
      expect(mockPaymentService.prepareAuthorizationForAcceptance).toHaveBeenCalledTimes(Number(duringHold));
      expect(mockPaymentService.onBookingCanceled).toHaveBeenCalledTimes(Number(duringHold));
      expect(txBookingRepo.save).not.toHaveBeenCalled();
    });

    it('keeps the winning acceptance and hold when another accept finishes during authorization', async () => {
      mockWelperProfileService.findByWelperId.mockResolvedValue({ payoutMethodChoice: PayoutMethodChoice.STRIPE });
      const pending = makePendingBooking();
      txQueryBuilder.getOne.mockResolvedValueOnce(pending)
        .mockResolvedValueOnce({ ...pending, status: BookingRequestStatus.ACCEPTED });

      await expect(service.accept('b1', 'w1', 'welper')).resolves.toMatchObject({ status: 'accepted' });
      expect(mockPaymentService.onBookingCanceled).not.toHaveBeenCalled();
      expect(txBookingRepo.save).not.toHaveBeenCalled();
      expect(mockNotificationService.emitForUser).not.toHaveBeenCalled();
    });

    it('leaves a newer authorization attempt alone if the original lease expired', async () => {
      mockWelperProfileService.findByWelperId.mockResolvedValue({ payoutMethodChoice: PayoutMethodChoice.STRIPE });
      const pending = makePendingBooking();
      txQueryBuilder.getOne.mockResolvedValueOnce(pending)
        .mockResolvedValueOnce({ ...pending, paymentAuthorizationLeaseUntil: new Date(Date.now() + 600_000) });
      await expect(service.accept('b1', 'w1', 'welper')).rejects.toMatchObject({ status: 409 });
      expect(mockPaymentService.onBookingCanceled).not.toHaveBeenCalled();
      expect(txBookingRepo.save).not.toHaveBeenCalled();
    });

    it.each([BookingRequestStatus.CANCELLED, BookingRequestStatus.DECLINED])(
      'releases the hold when the booking was %s during authorization', async (status) => {
        mockWelperProfileService.findByWelperId.mockResolvedValue({ payoutMethodChoice: PayoutMethodChoice.STRIPE });
        const pending = makePendingBooking();
        txQueryBuilder.getOne.mockResolvedValueOnce(pending).mockResolvedValueOnce({ ...pending, status });

        await expect(service.accept('b1', 'w1', 'welper')).rejects.toThrow('no longer pending');
        expect(mockPaymentService.onBookingCanceled).toHaveBeenCalledWith('b1');
        expect(txBookingRepo.save).not.toHaveBeenCalled();
      },
    );

    it('trusts the stored payout choice when there is no Connect account to ask', async () => {
      mockWelperProfileService.findByWelperId.mockResolvedValue({
        firstName: 'Test',
        lastName: 'Welper',
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
        stripeConnectAccountId: null,
      });
      const booking = makePendingBooking();
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation(async (b: unknown) => b);

      const result = await service.accept('b1', 'w1', 'welper');

      expect(result.status).toBe(BookingRequestStatus.ACCEPTED);
      expect(mockPaymentService.prepareAuthorizationForAcceptance).toHaveBeenCalledWith('b1');
      expect(mockStripeConnectService.isOnboardingComplete).not.toHaveBeenCalled();
    });

    it('accepts when the live Stripe Connect check reports onboarding complete', async () => {
      mockWelperProfileService.findByWelperId.mockResolvedValue({
        firstName: 'Test',
        lastName: 'Welper',
        payoutMethodChoice: null,
        stripeConnectAccountId: 'acct_1',
      });
      mockStripeConnectService.isOnboardingComplete.mockResolvedValue(true);
      const booking = makePendingBooking();
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation(async (b: unknown) => b);

      const result = await service.accept('b1', 'w1', 'welper');

      expect(result.status).toBe(BookingRequestStatus.ACCEPTED);
      expect(mockStripeConnectService.isOnboardingComplete).toHaveBeenCalledWith('w1');
    });

    it('rejects when Stripe says the account is no longer ready, even with the stored choice (B11)', async () => {
      mockWelperProfileService.findByWelperId.mockResolvedValue({
        firstName: 'Test',
        lastName: 'Welper',
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
        stripeConnectAccountId: 'acct_1',
      });
      mockStripeConnectService.isOnboardingComplete.mockResolvedValue(false);

      await expect(service.accept('b1', 'w1', 'welper')).rejects.toMatchObject({
        response: { code: 'PAYOUT_ACCOUNT_REQUIRED' },
      });
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('falls back to the stored choice when Stripe cannot be reached', async () => {
      mockWelperProfileService.findByWelperId.mockResolvedValue({
        firstName: 'Test',
        lastName: 'Welper',
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
        stripeConnectAccountId: 'acct_1',
      });
      mockStripeConnectService.isOnboardingComplete.mockRejectedValue(new Error('Stripe down'));
      const booking = makePendingBooking();
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation(async (b: unknown) => b);

      const result = await service.accept('b1', 'w1', 'welper');

      expect(result.status).toBe(BookingRequestStatus.ACCEPTED);
    });
  });

  describe('cancel', () => {
    it('releases a reserved promo in the cancellation transaction', async () => {
      const booking = { id: 'promo-cancel', customerId: 'c1', welperId: 'w1', status: BookingRequestStatus.PENDING, promo: { code: 'SAVE10' }, createdAt: new Date(), updatedAt: new Date() };
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation(async value => value);
      await service.cancel('promo-cancel', 'c1', 'customer');
      expect((service as unknown as { promotionsService: PromotionsService }).promotionsService.transition).toHaveBeenCalledWith(mockQueryRunner.manager, 'promo-cancel', 'released');
    });
    it('should throw NotFound when booking does not exist', async () => {
      txQueryBuilder.getOne.mockResolvedValue(null);

      await expect(
        service.cancel('missing', 'user-1', 'customer', undefined, undefined),
      ).rejects.toThrow(NotFoundException);
    });

    it('should cancel and use timezone offset when provided', async () => {
      const booking = {
        id: 'b1',
        customerId: 'c1',
        welperId: 'w1',
        status: BookingRequestStatus.ACCEPTED,
        scheduledDate: '2026-12-01',
        scheduledStartTime: '14:00',
        scheduledEndTime: '16:00',
        timezoneOffsetMinutes: null,
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation((b) => Promise.resolve({ ...b }));

      const result = await service.cancel('b1', 'c1', 'customer', 'Reason', -300);

      expect(txBookingRepo.save).toHaveBeenCalled();
      expect(result.status).toBe(BookingRequestStatus.CANCELLED);
    });

    it('cancels a pending duplicate booking without requesting a cancellation fee', async () => {
      const booking = {
        id: 'duplicate-booking',
        customerId: 'c1',
        welperId: 'w1',
        status: BookingRequestStatus.PENDING,
        scheduledDate: '2026-12-01',
        scheduledStartTime: '14:00',
        scheduledEndTime: '16:00',
        timezoneOffsetMinutes: -300,
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation((value) => Promise.resolve({ ...value }));

      const result = await service.cancel(
        booking.id,
        booking.customerId,
        'customer',
        'Duplicate booking',
        -300,
      );

      expect(result.status).toBe(BookingRequestStatus.CANCELLED);
      expect(txBookingRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ cancellationFeeCents: 0, cancellationSource: 'customer' }),
      );
      expect(mockPaymentService.onBookingCanceled).toHaveBeenCalledWith(booking.id, {
        chargeLateCancellationFee: false,
      });
    });

    describe('late cancellation notices', () => {
      /** An accepted booking that starts in three hours (UTC). */
      function startingSoon() {
        const start = new Date(Date.now() + 3 * 60 * 60 * 1000);
        const booking = {
          id: 'late-b1',
          customerId: 'c1',
          welperId: 'w1',
          status: BookingRequestStatus.ACCEPTED,
          scheduledDate: start.toISOString().slice(0, 10),
          scheduledStartTime: start.toISOString().slice(11, 16),
          scheduledEndTime: '23:59',
          timezoneOffsetMinutes: 0,
          answers: {},
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        txQueryBuilder.getOne.mockResolvedValue(booking);
        txBookingRepo.save.mockImplementation((value) => Promise.resolve({ ...value }));
        return booking;
      }
      const notice = () =>
        jest.spyOn(service as never, 'notifyBookingEvent' as never).mockResolvedValue(undefined as never) as unknown as jest.Mock;

      afterEach(() => {
        mockPaymentService.onBookingCanceled.mockResolvedValue(undefined);
      });

      it.each([
        ['w1', 'customer', 'welper', false],
        ['c1', 'welper', 'customer', true],
      ] as const)('uses the booking role when %s cancels in %s mode', async (id, mode, role, charge) => {
        const booking = startingSoon();
        const notify = notice();
        await service.cancel(booking.id, id, mode);
        expect(mockPaymentService.onBookingCanceled).toHaveBeenCalledWith(booking.id, { chargeLateCancellationFee: charge });
        expect(booking).toMatchObject({ cancellationSource: role });
        expect(notify.mock.calls[0][3]).toMatchObject({ cancelledByRole: role });
      });

      it.each([[0, true], [1439, true], [1440, false], [-1, false]] as const)(
        'applies the fee rule %i minutes before the scheduled start', async (minutes, charge) => {
          jest.useFakeTimers().setSystemTime(new Date('2030-06-01T14:00:00Z').getTime() - minutes * 60_000);
          Object.assign(startingSoon(), {
            scheduledDate: '2030-06-01', scheduledStartTime: '10:00', timezoneName: 'America/Toronto',
          });
          notice();
          await service.cancel('late-b1', 'c1', 'customer');
          expect(mockPaymentService.onBookingCanceled).toHaveBeenCalledWith('late-b1', { chargeLateCancellationFee: charge });
        },
      );

      it('says a fee is retained when the customer cancels late and the fee was captured', async () => {
        startingSoon();
        mockPaymentService.onBookingCanceled.mockResolvedValue({ lateFeeCents: 5650 });
        const notify = notice();

        const result = await service.cancel('late-b1', 'c1', 'customer', 'Change of plans', 0);

        expect(mockPaymentService.onBookingCanceled).toHaveBeenCalledWith('late-b1', {
          chargeLateCancellationFee: true,
        });
        expect(result.cancellationFeeCents).toBe(5650);
        expect(notify.mock.calls[0]?.[3]).toEqual(expect.objectContaining({ cancelWithinFreeWindow: 'false' }));
        // The customer who was charged is told so too.
        expect(notify.mock.calls[1]?.[1]).toBe('c1');
        expect(notify.mock.calls[1]?.[3]).toEqual(
          expect.objectContaining({ cancelRecipientRole: 'customer', cancelledByRole: 'customer', cancelWithinFreeWindow: 'false' }),
        );
      });

      it('sends the normal notice when the late fee could not be captured', async () => {
        startingSoon();
        mockPaymentService.onBookingCanceled.mockResolvedValue({ lateFeeCents: 0 });
        const notify = notice();

        await service.cancel('late-b1', 'c1', 'customer', 'Change of plans', 0);

        // Nothing was charged, so nobody is told a fee is retained or will be paid out.
        expect(notify.mock.calls[0]?.[3]).toEqual(expect.objectContaining({ cancelWithinFreeWindow: 'true' }));
        expect(notify.mock.calls[1]?.[3]).toEqual(
          expect.objectContaining({ cancelRecipientRole: 'customer', cancelWithinFreeWindow: 'true' }),
        );
      });

      it('keeps the late wording when the welper cancels at short notice', async () => {
        startingSoon();
        const notify = notice();

        await service.cancel('late-b1', 'w1', 'welper', 'Emergency', 0);

        expect(notify.mock.calls[0]?.[3]).toEqual(expect.objectContaining({ cancelWithinFreeWindow: 'false' }));
        expect(notify.mock.calls[1]?.[1]).toBe('w1');
        expect(notify.mock.calls[1]?.[3]).toEqual(
          expect.objectContaining({ cancelRecipientRole: 'welper', cancelledByRole: 'welper', cancelWithinFreeWindow: 'false' }),
        );
      });

      it('confirms a free cancellation to the customer by email and in-app, without a text message', async () => {
        const booking = startingSoon();
        const later = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
        booking.scheduledDate = later.toISOString().slice(0, 10);
        mockPaymentService.onBookingCanceled.mockResolvedValue({ lateFeeCents: 0 });
        mockNotificationService.send.mockClear();

        await service.cancel('late-b1', 'c1', 'customer', 'Change of plans', 0);

        const sent = mockNotificationService.send.mock.calls.map(([arg]) => arg);
        expect(sent.map((n) => n.userId)).toEqual(['w1', 'c1']);
        // The welper is alerted by text; the customer who cancelled is not.
        expect(sent[0].smsBody).toEqual(expect.any(String));
        expect(sent[1].smsBody).toBeUndefined();
        expect(sent[1].bookingEmailType).toBe('booking_cancelled');
        expect(sent[1].bookingEmailVariables).toEqual(
          expect.objectContaining({ cancelRecipientRole: 'customer', cancelledByRole: 'customer', cancelWithinFreeWindow: 'true' }),
        );
      });
    });

    it('should reject welper cancel on a pending request', async () => {
      const booking = {
        id: 'b1',
        customerId: 'c1',
        welperId: 'w1',
        status: BookingRequestStatus.PENDING,
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      txQueryBuilder.getOne.mockResolvedValue(booking);

      await expect(
        service.cancel('b1', 'w1', 'welper', undefined, undefined),
      ).rejects.toThrow('Pending booking requests must be declined by the welper');
      expect(txBookingRepo.save).not.toHaveBeenCalled();
    });

    it('should reject cancel when booking is disputed', async () => {
      const booking = {
        id: 'b1',
        customerId: 'c1',
        welperId: 'w1',
        status: BookingRequestStatus.DISPUTED,
        answers: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      txQueryBuilder.getOne.mockResolvedValue(booking);

      await expect(service.cancel('b1', 'c1', 'customer', undefined, undefined)).rejects.toThrow(
        BadRequestException,
      );
      expect(txBookingRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('findAll — welper earnings for dashboard', () => {
    it('ranks live work before pending requests for the Welper Today feed', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      };
      mockBookingRepo.createQueryBuilder.mockReturnValue(qb);
      await service.findAll('w1', 'Welper', { page: 1, limit: 20, order: 'visit' });
      expect(qb.orderBy).toHaveBeenCalledWith(expect.stringContaining("b.status = 'in_progress' THEN 0"), 'ASC');
      expect(qb.addOrderBy).toHaveBeenLastCalledWith('b.id', 'ASC');
    });

    it('uses the receipt total for customers and earnings for Welpers on finished visits', async () => {
      const completed = {
        id: 'b-done',
        customerId: 'c1',
        welperId: 'w1',
        serviceOfferingId: 'so1',
        status: BookingRequestStatus.COMPLETED,
        answers: {},
        scheduledDate: '2026-05-01',
        scheduledStartTime: '10:00',
        scheduledEndTime: '12:00',
        durationMinutes: 120,
        hourlyRate: 40,
        totalPrice: 100,
        address: null,
        notes: null,
        cancellationReason: null,
        cancelledBy: null,
        cancellationSource: null,
        cancellationFeeCents: 0,
        declineReason: null,
        acceptedAt: new Date(),
        declinedAt: null,
        cancelledAt: null,
        checkedInAt: new Date(),
        checkedOutAt: new Date(),
        completedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const pending = {
        ...completed,
        id: 'b-pending',
        status: BookingRequestStatus.PENDING,
        completedAt: null,
        checkedInAt: null,
        checkedOutAt: null,
      };

      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[completed, pending], 2]),
      };
      mockBookingRepo.createQueryBuilder.mockReturnValue(qb);
      mockServiceReceiptRepo.find.mockResolvedValue([
        { bookingId: 'b-done', subtotalCents: 12500, totalCents: 14125 },
      ]);

      const result = await service.findAll('w1', 'Welper', { page: 1, limit: 20 });

      const done = result.data.find((d) => d.id === 'b-done');
      const open = result.data.find((d) => d.id === 'b-pending');
      expect(done?.welperEarningsCents).toBe(10000);
      expect(open?.welperEarningsCents).toBeNull();
      expect(done?.receiptTotalCents).toBeUndefined();
      const customer = await service.findAll('c1', 'Customer', { page: 1, limit: 20 });
      expect(customer.data[0].receiptTotalCents).toBe(14125);
      expect(customer.data[1].receiptTotalCents).toBeUndefined();
      expect(mockServiceReceiptRepo.find).toHaveBeenCalled();
    });

    it('does not load receipts for customer list views', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      };
      mockBookingRepo.createQueryBuilder.mockReturnValue(qb);

      await service.findAll('c1', 'Customer', { page: 1, limit: 20 });

      expect(mockServiceReceiptRepo.find).not.toHaveBeenCalled();
    });
  });
  describe('admin record search', () => {
    function query(rows: unknown[] = []) {
      const qb = {
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([rows, rows.length]),
      };
      mockBookingRepo.createQueryBuilder.mockReturnValueOnce(qb);
      return qb;
    }

    it('combines a short reference with payment filters and a stable date order', async () => {
      const qb = query();
      await service.findAllForAdmin({
        reference: 'ac209de3', paymentIssue: true, page: 2, limit: 25,
        sortBy: 'scheduledDate', sortDir: 'asc',
      });
      expect(qb.andWhere).toHaveBeenCalledWith('b.id BETWEEN :first AND :last', {
        first: 'ac209de3-0000-0000-0000-000000000000',
        last: 'ac209de3-ffff-ffff-ffff-ffffffffffff',
      });
      expect(qb.andWhere).toHaveBeenCalledWith('b.status = :paymentIssueBookingStatus', {
        paymentIssueBookingStatus: BookingRequestStatus.ACCEPTED,
      });
      expect(qb.orderBy).toHaveBeenCalledWith('b.scheduled_date', 'ASC', 'NULLS LAST');
      expect(qb.addOrderBy).toHaveBeenCalledWith('b.id', 'ASC');
      expect(qb.skip).toHaveBeenCalledWith(25);
    });

    it('matches the full reference exactly and only loads names for the interactive list', async () => {
      const reference = 'ac209de3-1234-4a67-9230-1d5b4aecc325';
      const row = { id: reference, status: BookingRequestStatus.PENDING, customerId: 'c', welperId: 'w', serviceOfferingId: 's' };
      const qb = query([row]);
      const csv = await service.findAllForAdmin({ reference });
      expect(qb.andWhere).toHaveBeenCalledWith('b.id = :reference', { reference });
      expect(csv.data[0].offeringLabel).toBeUndefined();
      expect(mockCustomerProfileService.findDisplayInfoByCustomerIds).not.toHaveBeenCalled();
      mockCustomerProfileService.findDisplayInfoByCustomerIds.mockResolvedValueOnce(new Map([['c', { displayName: 'Mia' }]]));
      mockWelperProfileService.findDisplayInfoByWelperIds.mockResolvedValueOnce(new Map([['w', { displayName: 'Jay L.' }]]));
      mockServiceOfferingService.findCategoryLabelsByIds.mockResolvedValueOnce(new Map([['s', 'Cleaning']]));
      query([row, row]);
      const list = await service.findAllForAdmin({ reference, includeDisplay: true });
      expect(mockCustomerProfileService.findDisplayInfoByCustomerIds).toHaveBeenCalledTimes(1);
      expect(list.data[0]).toMatchObject({ customerFirstName: 'Mia', welperDisplayName: 'Jay L.', offeringLabel: 'Cleaning' });
    });

    it('rejects malformed references rather than returning an unfiltered list', async () => {
      const qb = query();
      await expect(service.findAllForAdmin({ reference: 'abcdefg%' })).rejects.toThrow(BadRequestException);
      expect(qb.getManyAndCount).not.toHaveBeenCalled();
    });
  });

  describe('welper and offering display info (customer views)', () => {
    const baseBooking = {
      id: 'b1',
      customerId: 'c1',
      welperId: 'w1',
      serviceOfferingId: 'so1',
      status: BookingRequestStatus.PENDING,
      answers: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    beforeEach(() => {
      mockWelperProfileService.findDisplayInfoByWelperIds.mockResolvedValue(
        new Map([
          ['w1', { displayName: 'Jane D.', photoUrl: 'https://cdn.example/jane.jpg' }],
          ['w2', { displayName: 'Sam K.', photoUrl: null }],
        ]),
      );
      mockServiceOfferingService.findCategoryLabelsByIds.mockResolvedValue(
        new Map([
          ['so1', 'Care · Babysitter'],
          ['so2', 'Cleaning'],
        ]),
      );
    });

    afterEach(() => {
      mockWelperProfileService.findDisplayInfoByWelperIds.mockResolvedValue(new Map());
      mockServiceOfferingService.findCategoryLabelsByIds.mockResolvedValue(new Map());
    });

    const listQb = (rows: unknown[]) => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([rows, rows.length]),
    });

    it('findById sets welperDisplayName, welperPhotoUrl and offeringLabel for the customer', async () => {
      mockBookingRepo.findOne.mockResolvedValue(baseBooking);

      const result = await service.findById('b1', 'c1', 'Customer');

      expect(result.welperDisplayName).toBe('Jane D.');
      expect(result.welperPhotoUrl).toBe('https://cdn.example/jane.jpg');
      expect(result.offeringLabel).toBe('Care · Babysitter');
      expect(mockWelperProfileService.findDisplayInfoByWelperIds).toHaveBeenCalledWith(['w1']);
      expect(mockServiceOfferingService.findCategoryLabelsByIds).toHaveBeenCalledWith(['so1']);
      // Existing customer display fields are unchanged.
      expect(result.customerFirstName).toBe('Test Customer');
    });

    it('findById returns nulls when the welper profile or offering is unknown', async () => {
      mockBookingRepo.findOne.mockResolvedValue({
        ...baseBooking,
        welperId: 'w-missing',
        serviceOfferingId: 'so-missing',
      });

      const result = await service.findById('b1', 'c1', 'customer');

      expect(result.welperDisplayName).toBeNull();
      expect(result.welperPhotoUrl).toBeNull();
      expect(result.offeringLabel).toBeNull();
    });

    it('findAll batch-loads display info once for all customer rows', async () => {
      mockBookingRepo.createQueryBuilder.mockReturnValue(
        listQb([
          baseBooking,
          { ...baseBooking, id: 'b2', welperId: 'w2', serviceOfferingId: 'so2' },
          { ...baseBooking, id: 'b3' },
        ]),
      );

      const result = await service.findAll('c1', 'Customer', { page: 1, limit: 20 });

      expect(mockWelperProfileService.findDisplayInfoByWelperIds).toHaveBeenCalledTimes(1);
      expect(mockServiceOfferingService.findCategoryLabelsByIds).toHaveBeenCalledTimes(1);
      expect(mockWelperProfileService.findDisplayInfoByWelperIds).toHaveBeenCalledWith(['w1', 'w2', 'w1']);
      expect(mockServiceOfferingService.findCategoryLabelsByIds).toHaveBeenCalledWith(['so1', 'so2', 'so1']);
      expect(
        result.data.map((d) => [d.id, d.welperDisplayName, d.welperPhotoUrl, d.offeringLabel]),
      ).toEqual([
        ['b1', 'Jane D.', 'https://cdn.example/jane.jpg', 'Care · Babysitter'],
        ['b2', 'Sam K.', null, 'Cleaning'],
        ['b3', 'Jane D.', 'https://cdn.example/jane.jpg', 'Care · Babysitter'],
      ]);
      // Customer lists still skip welper-only enrichments.
      expect(mockCustomerProfileService.findDisplayInfoByCustomerIds).not.toHaveBeenCalled();
      expect(mockServiceReceiptRepo.find).not.toHaveBeenCalled();
    });

    it('findAll skips the lookups for an empty page', async () => {
      mockBookingRepo.createQueryBuilder.mockReturnValue(listQb([]));

      await service.findAll('c1', 'Customer', { page: 1, limit: 20 });

      expect(mockWelperProfileService.findDisplayInfoByWelperIds).not.toHaveBeenCalled();
      expect(mockServiceOfferingService.findCategoryLabelsByIds).not.toHaveBeenCalled();
    });
  });
});
