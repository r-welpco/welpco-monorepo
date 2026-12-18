import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { CommunicationService } from './communication.service';
import { ChatThread } from './entities/chat-thread.entity';
import { Message } from './entities/message.entity';
import { BookingRequest, BookingRequestStatus } from '../booking/entities/booking-request.entity';
import { WelperProfile } from '../profile-management/entities/welper-profile.entity';
import { CustomerProfile } from '../profile-management/entities/customer-profile.entity';
import { BookingService } from '../booking/booking.service';
import { ApplicationSettingsService } from '../payment/application-settings.service';
import { UsersService } from '../user-management/users/users.service';
import { UserBlockService } from '../user-management/users/user-block.service';
import { WelperProfileService } from '../profile-management/welper-profile/welper-profile.service';
import { CustomerProfileService } from '../profile-management/customer-profile/customer-profile.service';
import { ServiceOfferingService } from '../profile-management/service-offering/service-offering.service';
import { NotificationService } from '../notification/notification.service';
import { NotificationCategory } from '../notification/entities';

const BOOKING_ID = '00000000-0000-0000-0000-000000000001';
const CUSTOMER_ID = '00000000-0000-0000-0000-000000000002';
const WELPER_ID = '00000000-0000-0000-0000-000000000003';
const THREAD_ID = '00000000-0000-0000-0000-000000000010';
const OTHER_USER_ID = '00000000-0000-0000-0000-000000000099';

describe('CommunicationService', () => {
  let service: CommunicationService;
  let threadRepo: jest.Mocked<Repository<ChatThread>>;
  let messageRepo: jest.Mocked<Repository<Message>>;
  let bookingService: jest.Mocked<BookingService>;

  const assertNotBlocked = jest.fn();
  const mockThreadRepo = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };

  const mockServiceOfferingService = {
    findCategoryLabelsByIds: jest.fn().mockResolvedValue(new Map<string, string>()),
  };

  const mockMessageRepo = {
    insert: jest.fn(),
    findOne: jest.fn(),
    query: jest.fn().mockResolvedValue([]),
    create: jest.fn(),
    save: jest.fn(),
    findAndCount: jest.fn(),
  };

  const mockBookingRepo = {
    find: jest.fn().mockResolvedValue([]),
    // Wave 2: communicationService now resolves the requesting user's chat
    // side from the booking row. Default to a stub where both customer + welper
    // ids match so resolveChatSide() picks "customer" for CUSTOMER_ID and
    // "welper" for WELPER_ID. Individual tests can override per-call.
    findOne: jest.fn().mockResolvedValue({
      id: BOOKING_ID,
      customerId: CUSTOMER_ID,
      welperId: WELPER_ID,
      status: BookingRequestStatus.IN_PROGRESS,
    }),
  };

  const mockApplicationSettings = {
    getDisputeReportWindowMinutes: jest.fn().mockResolvedValue(1440),
  };

  const mockWelperProfileRepo = {
    find: jest.fn().mockResolvedValue([]),
  };

  const mockCustomerProfileRepo = {
    find: jest.fn().mockResolvedValue([]),
  };

  const mockBookingService = {
    findById: jest.fn(),
  };

  const mockUsersService = {
    findById: jest.fn(),
  };

  const mockWelperProfileService = {
    findByWelperId: jest.fn(),
  };

  const mockCustomerProfileService = {
    findByCustomerId: jest.fn(),
  };

  // NOTIFICATIONS-001 + NOTIFICATIONS-002 (Day 16 dispatch 2): sendMessage
  // emits a MESSAGE notification (with S3 branded email) to the OTHER party.
  const mockNotificationService = {
    emitForUser: jest.fn().mockResolvedValue(null),
    send: jest.fn().mockResolvedValue(null),
    resolveLocaleForUser: jest.fn().mockResolvedValue('en'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockWelperProfileService.findByWelperId.mockRejectedValue(new Error('not welper'));
    mockCustomerProfileService.findByCustomerId.mockRejectedValue(new Error('not customer'));
    mockBookingRepo.findOne.mockResolvedValue({
      id: BOOKING_ID,
      customerId: CUSTOMER_ID,
      welperId: WELPER_ID,
      status: BookingRequestStatus.IN_PROGRESS,
    });
    mockApplicationSettings.getDisputeReportWindowMinutes.mockResolvedValue(1440);
    mockNotificationService.resolveLocaleForUser.mockResolvedValue('en');
    mockNotificationService.send.mockResolvedValue(null);
    mockNotificationService.emitForUser.mockResolvedValue(null);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommunicationService,
        { provide: getRepositoryToken(BookingRequest), useValue: mockBookingRepo },
        { provide: getRepositoryToken(WelperProfile), useValue: mockWelperProfileRepo },
        { provide: getRepositoryToken(CustomerProfile), useValue: mockCustomerProfileRepo },
        { provide: getRepositoryToken(ChatThread), useValue: mockThreadRepo },
        { provide: getRepositoryToken(Message), useValue: mockMessageRepo },
        { provide: BookingService, useValue: mockBookingService },
        { provide: UsersService, useValue: mockUsersService },
        {
          provide: UserBlockService,
          useValue: {
            assertNotBlocked,
            stateBetween: async () => ({ blocked: false, blockedByMe: false }),
          },
        },
        { provide: WelperProfileService, useValue: mockWelperProfileService },
        { provide: CustomerProfileService, useValue: mockCustomerProfileService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: ApplicationSettingsService, useValue: mockApplicationSettings },
        { provide: ServiceOfferingService, useValue: mockServiceOfferingService },
      ],
    }).compile();

    service = module.get<CommunicationService>(CommunicationService);
    threadRepo = module.get(getRepositoryToken(ChatThread));
    messageRepo = module.get(getRepositoryToken(Message));
    bookingService = module.get(BookingService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('getOrCreateThread', () => {
    it('should create thread when missing and return it', async () => {
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue(null);
      const newThread = {
        id: THREAD_ID,
        bookingId: BOOKING_ID,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockThreadRepo.create.mockReturnValue(newThread);
      mockThreadRepo.save.mockResolvedValue(newThread);

      const result = await service.getOrCreateThread(
        BOOKING_ID,
        CUSTOMER_ID,
        'Customer',
      );

      expect(bookingService.findById).toHaveBeenCalledWith(
        BOOKING_ID,
        CUSTOMER_ID,
        'Customer',
      );
      expect(threadRepo.findOne).toHaveBeenCalledWith({
        where: { bookingId: BOOKING_ID },
      });
      expect(threadRepo.create).toHaveBeenCalledWith({ bookingId: BOOKING_ID });
      expect(threadRepo.save).toHaveBeenCalledWith(newThread);
      expect(result.id).toBe(THREAD_ID);
      expect(result.bookingId).toBe(BOOKING_ID);
    });

    it('should return existing thread when found', async () => {
      const existingThread = {
        id: THREAD_ID,
        bookingId: BOOKING_ID,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue(existingThread);

      const result = await service.getOrCreateThread(
        BOOKING_ID,
        WELPER_ID,
        'Welper',
      );

      expect(threadRepo.create).not.toHaveBeenCalled();
      expect(threadRepo.save).not.toHaveBeenCalled();
      expect(result.id).toBe(THREAD_ID);
    });

    it('should throw when user is not a participant', async () => {
      mockBookingService.findById.mockRejectedValue(
        new ForbiddenException('You are not authorized to view this booking'),
      );

      await expect(
        service.getOrCreateThread(BOOKING_ID, OTHER_USER_ID, 'Customer'),
      ).rejects.toThrow(ForbiddenException);
      expect(threadRepo.findOne).not.toHaveBeenCalled();
    });
  });

  describe('getMessages', () => {
    it('rejects a stranger before querying the shared history', async () => {
      await expect(service.getMessages(BOOKING_ID, OTHER_USER_ID, 'customer', { scope: 'conversation' }))
        .rejects.toThrow(ForbiddenException);
    });

    it('should return empty list when no thread exists', async () => {
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue(null);

      const result = await service.getMessages(
        BOOKING_ID,
        CUSTOMER_ID,
        'Customer',
        { page: 1, limit: 20 },
      );

      expect(result.data).toEqual([]);
      expect(result.total).toBe(0);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(messageRepo.findAndCount).not.toHaveBeenCalled();
    });

    it('should return messages when thread exists and user is participant', async () => {
      const thread = {
        id: THREAD_ID,
        bookingId: BOOKING_ID,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const msgEntity = {
        id: '00000000-0000-0000-0000-000000000020',
        chatThreadId: THREAD_ID,
        senderId: CUSTOMER_ID,
        content: 'Hello',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue(thread);
      mockMessageRepo.findAndCount.mockResolvedValue([[msgEntity], 1]);
      mockUsersService.findById.mockResolvedValue({
        id: CUSTOMER_ID,
        email: 'customer@example.com',
      });

      const result = await service.getMessages(
        BOOKING_ID,
        CUSTOMER_ID,
        'Customer',
        { page: 1, limit: 50 },
      );

      expect(result.data).toHaveLength(1);
      expect(result.data[0].content).toBe('Hello');
      expect(result.data[0].senderDisplayName).toBe('customer@example.com');
      expect(result.total).toBe(1);
    });

    it("returns the other participant's read time, not the caller's", async () => {
      const customerRead = new Date('2026-12-01T10:00:00.000Z');
      const welperRead = new Date('2026-12-02T11:00:00.000Z');
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue({
        id: THREAD_ID,
        bookingId: BOOKING_ID,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastReadAtCustomer: customerRead,
        lastReadAtWelper: welperRead,
      });
      mockMessageRepo.findAndCount.mockResolvedValue([[], 0]);

      const forCustomer = await service.getMessages(BOOKING_ID, CUSTOMER_ID, 'Customer', {});
      const forWelper = await service.getMessages(BOOKING_ID, WELPER_ID, 'Welper', {});

      expect(forCustomer.otherLastReadAt).toBe(welperRead.toISOString());
      expect(forWelper.otherLastReadAt).toBe(customerRead.toISOString());
    });

    it('should throw when user is not a participant', async () => {
      mockBookingService.findById.mockRejectedValue(
        new ForbiddenException('You are not authorized to view this booking'),
      );

      await expect(
        service.getMessages(BOOKING_ID, OTHER_USER_ID, 'Customer', {}),
      ).rejects.toThrow(ForbiddenException);
      expect(threadRepo.findOne).not.toHaveBeenCalled();
    });
  });

  describe('listChatInbox', () => {
    const OFFERING_A = '00000000-0000-0000-0000-0000000000a1';
    const OFFERING_B = '00000000-0000-0000-0000-0000000000b2';
    const inboxBooking = (id: string, serviceOfferingId: string) => ({
      id,
      customerId: CUSTOMER_ID,
      welperId: WELPER_ID,
      serviceOfferingId,
      status: BookingRequestStatus.ACCEPTED,
      scheduledDate: '2026-12-12',
      scheduledStartTime: '10:00:00',
      updatedAt: new Date('2026-12-01T10:00:00Z'),
    });

    beforeEach(() => {
      mockThreadRepo.find.mockResolvedValue([]);
      mockMessageRepo.query.mockResolvedValue([]);
      mockServiceOfferingService.findCategoryLabelsByIds.mockResolvedValue(new Map());
      mockWelperProfileRepo.find.mockResolvedValue([]);
      mockCustomerProfileRepo.find.mockResolvedValue([]);
      mockBookingRepo.find.mockResolvedValue([
        inboxBooking(BOOKING_ID, OFFERING_A),
        inboxBooking('00000000-0000-0000-0000-000000000004', OFFERING_B),
        inboxBooking('00000000-0000-0000-0000-000000000005', OFFERING_A),
      ]);
    });

    it('shows ten bookings as one conversation and opens the latest messageable context', async () => {
      const visits = Array.from({ length: 10 }, (_, i) => inboxBooking(String(i), OFFERING_A));
      visits[0].status = BookingRequestStatus.IN_PROGRESS;
      mockBookingRepo.find.mockResolvedValueOnce(visits);
      mockThreadRepo.find.mockResolvedValueOnce([{ id: 'thread', bookingId: '9' }]);
      mockMessageRepo.query.mockResolvedValueOnce([{ chat_thread_id: 'thread', content: 'Monday?',
        created_at: new Date(), incoming: new Date(), sender_id: WELPER_ID }]);
      const result = await service.listChatInbox(CUSTOMER_ID, 'customer', true);
      expect(result).toHaveLength(1);
      expect(result[0].bookings).toHaveLength(10);
      expect(result[0]).toMatchObject({ bookingId: '9', lastMessagePreview: 'Monday?', unread: true });
    });

    it('groups repeat bookings, keeps closed history and preserves unread across bookings', async () => {
      const closed = { ...inboxBooking('old', OFFERING_B), status: BookingRequestStatus.DECLINED };
      const active = inboxBooking(BOOKING_ID, OFFERING_A);
      mockBookingRepo.find.mockResolvedValueOnce([closed, active, { ...active, id: 'reverse', customerId: WELPER_ID, welperId: CUSTOMER_ID }]);
      mockThreadRepo.find.mockResolvedValueOnce([{ id: 't', bookingId: 'old' }]);
      mockMessageRepo.query.mockResolvedValueOnce([{ chat_thread_id: 't', content: 'History',
        created_at: new Date(), incoming: new Date(), sender_id: CUSTOMER_ID }]);
      const result = await service.listChatInbox(CUSTOMER_ID, 'customer', true);
      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({ bookingId: BOOKING_ID, unread: true, lastMessagePreview: 'History',
        bookings: [expect.objectContaining({ bookingId: 'old', open: false }), expect.objectContaining({ bookingId: BOOKING_ID, open: true })] });
      expect(result[1].myRole).toBe('welper');
    });

    it('sets offeringLabel per booking from one batched lookup, null when unknown', async () => {
      mockServiceOfferingService.findCategoryLabelsByIds.mockResolvedValue(
        new Map([[OFFERING_A, 'Pet Care · Dog Walks']]),
      );

      const result = await service.listChatInbox(CUSTOMER_ID, 'customer');

      expect(mockServiceOfferingService.findCategoryLabelsByIds).toHaveBeenCalledTimes(1);
      expect(mockServiceOfferingService.findCategoryLabelsByIds).toHaveBeenCalledWith([
        OFFERING_A,
        OFFERING_B,
        OFFERING_A,
      ]);
      expect(new Map(result.map((i) => [i.bookingId, i.offeringLabel]))).toEqual(
        new Map([
          [BOOKING_ID, 'Pet Care · Dog Walks'],
          ['00000000-0000-0000-0000-000000000004', null],
          ['00000000-0000-0000-0000-000000000005', 'Pet Care · Dog Walks'],
        ]),
      );
      expect(result[0]).toMatchObject({ myRole: 'customer', otherPartyId: WELPER_ID });
    });

    it('still returns the inbox with null labels when the label lookup fails', async () => {
      mockServiceOfferingService.findCategoryLabelsByIds.mockRejectedValue(new Error('boom'));

      const result = await service.listChatInbox(CUSTOMER_ID, 'customer');

      expect(result).toHaveLength(3);
      expect(result.every((i) => i.offeringLabel === null)).toBe(true);
    });

    it('does not look up labels when the user has no bookings', async () => {
      mockBookingRepo.find.mockResolvedValue([]);

      await expect(service.listChatInbox(CUSTOMER_ID, 'customer')).resolves.toEqual([]);
      expect(mockServiceOfferingService.findCategoryLabelsByIds).not.toHaveBeenCalled();
    });
  });

  describe('sendMessage', () => {
    it('returns the original message after a lost response without notifying again', async () => {
      const dto = { clientMessageId: '158df27b-d550-4b92-9468-dc7912047808', content: 'Hello' };
      const saved = { id: dto.clientMessageId, chatThreadId: THREAD_ID, senderId: CUSTOMER_ID,
        content: dto.content, createdAt: new Date() };
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue({ id: THREAD_ID, bookingId: BOOKING_ID });
      mockMessageRepo.create.mockImplementation((data) => ({ ...data, createdAt: saved.createdAt }));
      mockMessageRepo.insert.mockResolvedValueOnce({}).mockRejectedValueOnce({ code: '23505' })
        .mockRejectedValueOnce({ code: '23505' }).mockRejectedValueOnce({ code: '23505' });
      mockMessageRepo.findOne.mockResolvedValueOnce(saved).mockResolvedValueOnce(saved).mockResolvedValueOnce(null);
      const send = (content = dto.content) => service.sendMessage(BOOKING_ID, CUSTOMER_ID, 'customer', { ...dto, content });
      const first = await send();
      expect(first.id).toBe(dto.clientMessageId);
      await expect(send()).resolves.toEqual(first);
      expect(mockMessageRepo.findOne).toHaveBeenCalledWith({
        where: { id: dto.clientMessageId, chatThreadId: THREAD_ID, senderId: CUSTOMER_ID },
      });
      await expect(send('Changed')).rejects.toThrow('Message ID already used');
      await expect(send()).rejects.toThrow('Message ID already used');
      expect(mockNotificationService.send).toHaveBeenCalledTimes(1);
      expect(mockMessageRepo.save).not.toHaveBeenCalled();
    });

    it('refuses a blocked pair before writing any message', async () => {
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      assertNotBlocked.mockRejectedValueOnce(new Error('blocked'));
      await expect(service.sendMessage(BOOKING_ID, CUSTOMER_ID, 'customer', { content: 'hello' }))
        .rejects.toThrow('blocked');
      expect(messageRepo.save).not.toHaveBeenCalled();
    });

    it('should create message when user is participant', async () => {
      const thread = {
        id: THREAD_ID,
        bookingId: BOOKING_ID,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const savedMessage = {
        id: '00000000-0000-0000-0000-000000000021',
        chatThreadId: THREAD_ID,
        senderId: CUSTOMER_ID,
        content: 'Hi there',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue(thread);
      mockMessageRepo.create.mockReturnValue(savedMessage);
      mockMessageRepo.save.mockResolvedValue(savedMessage);
      mockUsersService.findById.mockResolvedValue({
        id: CUSTOMER_ID,
        email: 'customer@example.com',
      });

      const result = await service.sendMessage(
        BOOKING_ID,
        CUSTOMER_ID,
        'Customer',
        { content: 'Hi there' },
      );

      expect(messageRepo.create).toHaveBeenCalledWith({
        chatThreadId: THREAD_ID,
        senderId: CUSTOMER_ID,
        content: 'Hi there',
      });
      expect(messageRepo.save).toHaveBeenCalled();
      expect(result.content).toBe('Hi there');
      expect(result.senderId).toBe(CUSTOMER_ID);
    });

    it('should reject whitespace-only messages before creating a thread/message', async () => {
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });

      await expect(
        service.sendMessage(BOOKING_ID, CUSTOMER_ID, 'Customer', { content: '   ' }),
      ).rejects.toThrow('Message content cannot be empty');
      expect(threadRepo.findOne).not.toHaveBeenCalled();
      expect(messageRepo.create).not.toHaveBeenCalled();
    });

    it('should create thread and then message when thread does not exist', async () => {
      const newThread = {
        id: THREAD_ID,
        bookingId: BOOKING_ID,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const savedMessage = {
        id: '00000000-0000-0000-0000-000000000022',
        chatThreadId: THREAD_ID,
        senderId: WELPER_ID,
        content: 'Confirmed',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue(null);
      mockThreadRepo.create.mockReturnValue(newThread);
      mockThreadRepo.save.mockResolvedValue(newThread);
      mockMessageRepo.create.mockReturnValue(savedMessage);
      mockMessageRepo.save.mockResolvedValue(savedMessage);
      mockUsersService.findById.mockResolvedValue({
        id: WELPER_ID,
        email: 'welper@example.com',
      });

      const result = await service.sendMessage(
        BOOKING_ID,
        WELPER_ID,
        'Welper',
        { content: 'Confirmed' },
      );

      expect(threadRepo.create).toHaveBeenCalledWith({ bookingId: BOOKING_ID });
      expect(threadRepo.save).toHaveBeenCalledWith(newThread);
      expect(result.content).toBe('Confirmed');
    });

    it('should throw when user is not a participant', async () => {
      mockBookingService.findById.mockRejectedValue(
        new ForbiddenException('You are not authorized to view this booking'),
      );

      await expect(
        service.sendMessage(BOOKING_ID, OTHER_USER_ID, 'Customer', {
          content: 'Hello',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(messageRepo.create).not.toHaveBeenCalled();
    });

    it('NOTIFICATIONS-001 + 002: emits a MESSAGE notification to the OTHER party (welper) when customer sends', async () => {
      const thread = {
        id: THREAD_ID,
        bookingId: BOOKING_ID,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const savedMessage = {
        id: 'msg-1',
        chatThreadId: THREAD_ID,
        senderId: CUSTOMER_ID,
        content: 'Need a hand at 3?',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue(thread);
      mockMessageRepo.create.mockReturnValue(savedMessage);
      mockMessageRepo.save.mockResolvedValue(savedMessage);

      await service.sendMessage(BOOKING_ID, CUSTOMER_ID, 'Customer', {
        content: 'Need a hand at 3?',
      });

      expect(mockNotificationService.send).toHaveBeenCalledTimes(1);
      const [params] = mockNotificationService.send.mock.calls[0]!;
      expect(params.userId).toBe(WELPER_ID); // OTHER party
      expect(params.category).toBe(NotificationCategory.MESSAGE);
      expect(params.title).toBe('New message');
      expect(params.body).toBe('Need a hand at 3?');
      expect(params.newMessageEmail?.messagesUrl).toContain(`/dashboard/messages/${BOOKING_ID}`);
      expect(params.metadata).toMatchObject({
        bookingId: BOOKING_ID,
        threadId: THREAD_ID,
      });
    });

    it('NOTIFICATIONS-001: recipient flips to customer when WELPER sends', async () => {
      const thread = { id: THREAD_ID, bookingId: BOOKING_ID, createdAt: new Date(), updatedAt: new Date() };
      const savedMessage = {
        id: 'msg-2',
        chatThreadId: THREAD_ID,
        senderId: WELPER_ID,
        content: 'On my way',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue(thread);
      mockMessageRepo.create.mockReturnValue(savedMessage);
      mockMessageRepo.save.mockResolvedValue(savedMessage);

      await service.sendMessage(BOOKING_ID, WELPER_ID, 'Welper', { content: 'On my way' });

      const [params] = mockNotificationService.send.mock.calls[0]!;
      expect(params.userId).toBe(CUSTOMER_ID);
    });

    it('throws BadRequestException when the post-completion messaging window has closed', async () => {
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockBookingRepo.findOne.mockResolvedValue({
        id: BOOKING_ID,
        customerId: CUSTOMER_ID,
        welperId: WELPER_ID,
        status: BookingRequestStatus.COMPLETED,
        completedAt: new Date('2026-05-30T10:00:00.000Z'),
        updatedAt: new Date('2026-05-30T10:00:00.000Z'),
      });

      // Window mock is 1440 minutes (24h); close the window just after that.
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-05-31T10:01:00.000Z'));

      await expect(
        service.sendMessage(BOOKING_ID, CUSTOMER_ID, 'Customer', { content: 'Hello' }),
      ).rejects.toThrow(BadRequestException);
      expect(messageRepo.create).not.toHaveBeenCalled();

      jest.useRealTimers();
    });
  });

  // Wave 2 (BFF): per-side lastReadAt cursor.
  describe('markThreadRead', () => {
    function existingThread() {
      return {
        id: THREAD_ID,
        bookingId: BOOKING_ID,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastReadAtCustomer: null,
        lastReadAtWelper: null,
      };
    }

    it('updates lastReadAtCustomer (and only that column) when caller is the customer', async () => {
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      const thread = existingThread();
      mockThreadRepo.findOne.mockResolvedValue(thread);
      mockThreadRepo.save.mockImplementation((t) => Promise.resolve(t));

      const result = await service.markThreadRead(BOOKING_ID, CUSTOMER_ID, 'Customer');

      expect(thread.lastReadAtCustomer).toBeInstanceOf(Date);
      expect(thread.lastReadAtWelper).toBeNull();
      expect(result.lastReadAt).not.toBeNull();
    });

    it('updates lastReadAtWelper (and only that column) when caller is the welper', async () => {
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      const thread = existingThread();
      mockThreadRepo.findOne.mockResolvedValue(thread);
      mockThreadRepo.save.mockImplementation((t) => Promise.resolve(t));

      const result = await service.markThreadRead(BOOKING_ID, WELPER_ID, 'Welper');

      expect(thread.lastReadAtWelper).toBeInstanceOf(Date);
      expect(thread.lastReadAtCustomer).toBeNull();
      expect(result.lastReadAt).not.toBeNull();
    });

    it('creates the thread when missing (idempotent first-read)', async () => {
      mockBookingService.findById.mockResolvedValue({ id: BOOKING_ID });
      mockThreadRepo.findOne.mockResolvedValue(null);
      const newThread = {
        id: THREAD_ID,
        bookingId: BOOKING_ID,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastReadAtCustomer: null,
        lastReadAtWelper: null,
      };
      mockThreadRepo.create.mockReturnValue(newThread);
      mockThreadRepo.save.mockImplementation((t) => Promise.resolve(t));

      const result = await service.markThreadRead(BOOKING_ID, CUSTOMER_ID, 'Customer');

      expect(threadRepo.create).toHaveBeenCalledWith({ bookingId: BOOKING_ID });
      expect(result.lastReadAt).not.toBeNull();
    });

    it('throws when caller is not a participant', async () => {
      mockBookingService.findById.mockRejectedValue(
        new ForbiddenException('You are not authorized to view this booking'),
      );

      await expect(
        service.markThreadRead(BOOKING_ID, OTHER_USER_ID, 'Customer'),
      ).rejects.toThrow(ForbiddenException);
      expect(threadRepo.save).not.toHaveBeenCalled();
    });
  });
});
