import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { BookingService } from './booking.service';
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
import { S3UrlPresignerService } from '../../clients/s3';
import { BackgroundCheckService } from '../safety-verification/background-check.service';
import { StripeConnectService } from '../payment/stripe-connect.service';
import { PayoutMethodChoice } from '../profile-management/entities/payout-method-choice.enum';
import { QuestionType } from '../content-management/entities/question.entity';
import { JobPostingService } from '../job-posting/job-posting.service';

describe('BookingService', () => {
  let service: BookingService;
  let bookingRepo: Repository<BookingRequest>;
  let serviceOfferingService: ServiceOfferingService;
  let serviceQuestionsService: ServiceQuestionsService;
  let availabilityService: AvailabilityService;
  let dataSource: DataSource;

  const mockBookingRepo = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const mockServiceOfferingService = {
    findById: jest.fn(),
  };

  const mockServiceQuestionsService = {
    findByServiceCategory: jest.fn(),
  };

  const mockAvailabilityService = {
    isSlotAvailable: jest.fn(),
  };

  const mockNotificationService = {
    send: jest.fn().mockResolvedValue(undefined),
    resolveLocaleForUser: jest.fn().mockResolvedValue('en'),
  };

  const mockServiceReceiptRepo = {
    findOne: jest.fn().mockResolvedValue(null),
    find: jest.fn().mockResolvedValue([]),
    save: jest.fn(),
    delete: jest.fn(),
    create: jest.fn(),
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
    create: jest.Mock;
    save: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    txQueryBuilder.getOne.mockResolvedValue(null);
    txQueryBuilder.getCount.mockResolvedValue(0);

    txBookingRepo = {
      create: jest.fn(),
      save: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(txQueryBuilder),
    };
    mockQueryRunner.manager.getRepository.mockReturnValue(txBookingRepo);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingService,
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
    bookingRepo = module.get<Repository<BookingRequest>>(getRepositoryToken(BookingRequest));
    serviceOfferingService = module.get<ServiceOfferingService>(ServiceOfferingService);
    serviceQuestionsService = module.get<ServiceQuestionsService>(ServiceQuestionsService);
    availabilityService = module.get<AvailabilityService>(AvailabilityService);
    dataSource = module.get<DataSource>(DataSource);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    const customerId = 'customer-1';
    const welperId = 'welper-1';
    const offeringId = 'offering-1';
    const dto = {
      welperId,
      offeringId,
      answers: {},
      scheduledDate: '2026-06-15',
      scheduledStartTime: '09:00',
      scheduledEndTime: '11:00',
      durationMinutes: 120,
    };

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

    it('accepts when the persisted payout flag marks Stripe onboarding complete', async () => {
      mockWelperProfileService.findByWelperId.mockResolvedValue({
        firstName: 'Test',
        lastName: 'Welper',
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
      });
      const booking = makePendingBooking();
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation(async (b: unknown) => b);

      const result = await service.accept('b1', 'w1', 'welper');

      expect(result.status).toBe(BookingRequestStatus.ACCEPTED);
      expect(mockPaymentService.prepareAuthorizationForAcceptance).toHaveBeenCalledWith('b1');
      // Persisted flag short-circuits; no live Stripe lookup needed.
      expect(mockStripeConnectService.isOnboardingComplete).not.toHaveBeenCalled();
    });

    it('accepts when the live Stripe Connect check reports onboarding complete', async () => {
      mockWelperProfileService.findByWelperId.mockResolvedValue({
        firstName: 'Test',
        lastName: 'Welper',
        payoutMethodChoice: null,
      });
      mockStripeConnectService.isOnboardingComplete.mockResolvedValue(true);
      const booking = makePendingBooking();
      txQueryBuilder.getOne.mockResolvedValue(booking);
      txBookingRepo.save.mockImplementation(async (b: unknown) => b);

      const result = await service.accept('b1', 'w1', 'welper');

      expect(result.status).toBe(BookingRequestStatus.ACCEPTED);
      expect(mockStripeConnectService.isOnboardingComplete).toHaveBeenCalledWith('w1');
    });
  });

  describe('cancel', () => {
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
    it('attaches welperEarningsCents from receipts for completed bookings', async () => {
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
        { bookingId: 'b-done', subtotalCents: 12500 },
      ]);

      const result = await service.findAll('w1', 'Welper', { page: 1, limit: 20 });

      const done = result.data.find((d) => d.id === 'b-done');
      const open = result.data.find((d) => d.id === 'b-pending');
      expect(done?.welperEarningsCents).toBe(10000);
      expect(open?.welperEarningsCents).toBeNull();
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
});
