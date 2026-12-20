import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AvailabilityService, weeklyScheduleState } from './availability.service';
import { AvailabilityCalendar } from '../entities/availability-calendar.entity';
import { AvailabilityException } from '../entities/availability-exception.entity';
import { WelperProfile } from '../entities/welper-profile.entity';
import { EventPublisherService } from '../events/event-publisher.service';
import { DayOfWeek } from '../entities/day-of-week.enum';
import { RecurringPattern } from '../entities/recurring-pattern.enum';

describe('AvailabilityService', () => {
  let service: AvailabilityService;

  const mockAvailabilityRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    findAndCount: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  };

  const mockExceptionRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    createQueryBuilder: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  };

  const mockWelperProfileRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
  };

  const mockEventPublisher = {
    publishAvailabilityUpdated: jest.fn(),
  };

  beforeEach(async () => {
    const manager = {
      findOne: (_entity: unknown, options: unknown) => mockWelperProfileRepository.findOne(options),
      getRepository: (entity: unknown) => entity === AvailabilityCalendar ? mockAvailabilityRepository : mockExceptionRepository,
    };
    const transaction = (fn: (value: typeof manager) => unknown) => fn(manager);
    Object.assign(mockAvailabilityRepository, { manager: { transaction } });
    Object.assign(mockExceptionRepository, { manager: { transaction } });
    mockWelperProfileRepository.findOne.mockResolvedValue({ welperId: 'welper-1' });
    mockExceptionRepository.find.mockResolvedValue([]);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AvailabilityService,
        {
          provide: getRepositoryToken(AvailabilityCalendar),
          useValue: mockAvailabilityRepository,
        },
        {
          provide: getRepositoryToken(AvailabilityException),
          useValue: mockExceptionRepository,
        },
        {
          provide: getRepositoryToken(WelperProfile),
          useValue: mockWelperProfileRepository,
        },
        {
          provide: EventPublisherService,
          useValue: mockEventPublisher,
        },
      ],
    }).compile();

    service = module.get<AvailabilityService>(AvailabilityService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('weekly editor safety', () => {
    const row = {
      id: 'slot-1', dayOfWeek: DayOfWeek.MONDAY, startTime: '09:00:00', endTime: '17:00:00',
      recurringPattern: RecurringPattern.WEEKLY, available: true,
      effectiveDateStart: new Date('2027-04-12'), effectiveDateEnd: new Date('2027-05-01'),
    } as AvailabilityCalendar;
    const other = { ...row, id: 'slot-2', dayOfWeek: DayOfWeek.TUESDAY };

    it('compares all saved slots, independent of ordering and database time formatting', () => {
      const state = weeklyScheduleState([row, other]);
      expect(state.readOnly).toBe(false);
      expect(weeklyScheduleState([other, { ...row, startTime: '09:00' }])).toEqual(state);
      expect(weeklyScheduleState([row]).revision).not.toBe(state.revision);
    });

    it('rejects stale saves under the lock before touching any rows or publishing', async () => {
      mockAvailabilityRepository.find.mockResolvedValue([row, other]);
      const { revision } = weeklyScheduleState([row]);
      await expect(service.update('w', [], 'w', { revision })).rejects.toMatchObject({ status: 409 });
      expect(mockWelperProfileRepository.findOne).toHaveBeenCalledWith(expect.objectContaining({
        lock: { mode: 'pessimistic_write' },
      }));
      expect(mockAvailabilityRepository.remove).not.toHaveBeenCalled();
      expect(mockAvailabilityRepository.save).not.toHaveBeenCalled();
      expect(mockEventPublisher.publishAvailabilityUpdated).not.toHaveBeenCalled();
    });

    it.each([
      { available: false },
      { effectiveDateEnd: null },
      { recurringPattern: RecurringPattern.MONTHLY },
      { startTime: '09:00:30' },
    ])('protects metadata the weekly editor cannot represent (%p)', async (change) => {
      const rows = [row, { ...other, ...change }];
      mockAvailabilityRepository.find.mockResolvedValue(rows);
      expect(weeklyScheduleState(rows).readOnly).toBe(true);
      await expect(service.update('w', [], 'w', {})).rejects.toMatchObject({ status: 409 });
      expect(mockAvailabilityRepository.remove).not.toHaveBeenCalled();
    });

    it('retains date limits and slot IDs for an older client that omits dates', async () => {
      mockAvailabilityRepository.find.mockResolvedValue([row]);
      const result = await service.update('w', [{
        dayOfWeek: DayOfWeek.MONDAY, startTime: '09:00', endTime: '17:00',
        recurringPattern: RecurringPattern.WEEKLY, available: true,
      }], 'w', {});
      expect(result).toEqual([row]);
      expect(mockAvailabilityRepository.remove).not.toHaveBeenCalled();
      expect(mockAvailabilityRepository.save).not.toHaveBeenCalled();
    });

    it('reads every slot for the editor and prevents legacy partial replacements', async () => {
      const rows = Array.from({ length: 105 }, (_, i) => ({ ...row, id: String(i) }));
      mockAvailabilityRepository.findAndCount.mockResolvedValue([rows, rows.length]);
      const full = await service.findByWelperId('w', 1, null);
      expect(full.data).toHaveLength(105);
      expect(mockAvailabilityRepository.findAndCount.mock.calls[0][0]).not.toHaveProperty('take');
      mockAvailabilityRepository.find.mockResolvedValue(rows);
      await expect(service.update('w', [], 'w', {})).rejects.toMatchObject({ status: 409 });
      expect(mockAvailabilityRepository.remove).not.toHaveBeenCalled();
    });
  });

  describe('findByWelperId', () => {
    it('should return paginated availability calendars', async () => {
      const welperId = 'welper-1';
      const page = 1;
      const limit = 20;
      const data = [
        {
          id: 'calendar-1',
          welperId,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '09:00',
          endTime: '17:00',
          recurringPattern: RecurringPattern.WEEKLY,
          available: true,
        },
      ];
      const total = 1;

      mockAvailabilityRepository.findAndCount.mockResolvedValue([data, total]);

      const result = await service.findByWelperId(welperId, page, limit);

      expect(result.data).toEqual(data);
      expect(result.total).toBe(total);
      expect(result.page).toBe(page);
      expect(result.limit).toBe(limit);
      expect(mockAvailabilityRepository.findAndCount).toHaveBeenCalledWith({
        where: { welperId },
        order: { dayOfWeek: 'ASC', startTime: 'ASC' },
        skip: 0,
        take: limit,
      });
    });

    it('should filter by dayOfWeek and available', async () => {
      const welperId = 'welper-1';
      const dayOfWeek = DayOfWeek.MONDAY;
      const available = true;

      mockAvailabilityRepository.findAndCount.mockResolvedValue([[], 0]);

      await service.findByWelperId(welperId, 1, 20, dayOfWeek, available);

      expect(mockAvailabilityRepository.findAndCount).toHaveBeenCalledWith({
        where: { welperId, dayOfWeek, available: true },
        order: { dayOfWeek: 'ASC', startTime: 'ASC' },
        skip: 0,
        take: 20,
      });
    });
  });

  describe('update', () => {
    it('should update availability calendar', async () => {
      const welperId = 'welper-1';
      const userId = 'welper-1';
      const updateDto = [
        {
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '09:00',
          endTime: '17:00',
          recurringPattern: RecurringPattern.WEEKLY,
          available: true,
        },
      ];

      const welperProfile = { id: 'profile-1', welperId };
      const savedCalendars = [
        {
          id: 'calendar-1',
          welperId,
          ...updateDto[0],
          effectiveDateStart: null,
          effectiveDateEnd: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      mockWelperProfileRepository.findOne.mockResolvedValue(welperProfile);
      mockAvailabilityRepository.find.mockResolvedValue([]);
      mockAvailabilityRepository.create.mockReturnValue(savedCalendars[0]);
      mockAvailabilityRepository.save.mockResolvedValue(savedCalendars);
      mockEventPublisher.publishAvailabilityUpdated.mockResolvedValue(undefined);

      const result = await service.update(welperId, updateDto, userId);

      expect(result).toHaveLength(1);
      expect(mockAvailabilityRepository.find).toHaveBeenCalledWith({
        where: { welperId },
        order: { dayOfWeek: 'ASC', startTime: 'ASC' },
      });
      expect(mockAvailabilityRepository.save).toHaveBeenCalled();
      expect(mockEventPublisher.publishAvailabilityUpdated).toHaveBeenCalled();
    });

    it('should throw NotFoundException if welper profile not found', async () => {
      mockWelperProfileRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('welper-1', [], 'welper-1'),
      ).rejects.toThrow('Welper profile not found');
    });

    it('should throw ForbiddenException if updating another user availability', async () => {
      mockWelperProfileRepository.findOne.mockResolvedValue({ id: 'profile-1', welperId: 'welper-1' });

      await expect(
        service.update('welper-1', [], 'different-user'),
      ).rejects.toThrow('You can only update your own availability');
    });

    it('should preserve existing calendars and exceptions when adding a new slot (diff-based update)', async () => {
      const welperId = 'welper-1';
      const userId = 'welper-1';
      const existingCalendars = [
        {
          id: 'calendar-1',
          welperId,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '09:00',
          endTime: '17:00',
          recurringPattern: RecurringPattern.WEEKLY,
          available: true,
          effectiveDateStart: null,
          effectiveDateEnd: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];
      const updateDto = [
        { dayOfWeek: DayOfWeek.MONDAY, startTime: '09:00', endTime: '17:00', recurringPattern: RecurringPattern.WEEKLY, available: true },
        { dayOfWeek: DayOfWeek.TUESDAY, startTime: '10:00', endTime: '18:00', recurringPattern: RecurringPattern.WEEKLY, available: true },
      ];

      const welperProfile = { id: 'profile-1', welperId };
      const newCalendar = {
        id: 'calendar-2',
        welperId,
        ...updateDto[1],
        effectiveDateStart: null,
        effectiveDateEnd: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockWelperProfileRepository.findOne.mockResolvedValue(welperProfile);
      mockAvailabilityRepository.find.mockResolvedValue(existingCalendars);
      mockAvailabilityRepository.create.mockImplementation((dto: any) => ({ ...dto, id: 'calendar-2' }));
      mockAvailabilityRepository.save.mockResolvedValue([newCalendar]);
      mockEventPublisher.publishAvailabilityUpdated.mockResolvedValue(undefined);

      const result = await service.update(welperId, updateDto, userId);

      expect(result).toHaveLength(2);
      expect(mockAvailabilityRepository.remove).not.toHaveBeenCalled();
      expect(mockExceptionRepository.createQueryBuilder).not.toHaveBeenCalled();
      expect(mockAvailabilityRepository.save).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ dayOfWeek: DayOfWeek.TUESDAY })]),
      );
    });
  });

  describe('isSlotAvailable', () => {
    // 2026-11-09 is a Monday.
    const date = '2026-11-09';
    const welperId = 'welper-1';

    it('accepts a slot covered by a weekly row without looking at the ad-hoc flag', async () => {
      mockAvailabilityRepository.find
        .mockResolvedValueOnce([{ startTime: '09:00:00', endTime: '17:00:00', available: true }]);

      await expect(service.isSlotAvailable(welperId, date, '10:00', '12:00')).resolves.toBe(true);
      expect(mockAvailabilityRepository.find).toHaveBeenNthCalledWith(1, {
        where: { welperId, dayOfWeek: DayOfWeek.MONDAY, available: true },
      });
      expect(mockWelperProfileRepository.findOne).not.toHaveBeenCalled();
    });

    it('lets an ad-hoc-only welper with no calendar rows be booked (W1)', async () => {
      mockAvailabilityRepository.find
        .mockResolvedValueOnce([]);
      mockWelperProfileRepository.findOne.mockResolvedValue({ welperId, availabilityAdHocOnly: true });
      mockAvailabilityRepository.count.mockResolvedValue(0);

      await expect(service.isSlotAvailable(welperId, date, '10:00', '12:00')).resolves.toBe(true);
      expect(mockAvailabilityRepository.count).toHaveBeenCalledWith({
        where: { welperId, available: true },
      });
    });

    it('still blocks an ad-hoc-only welper on a blackout exception date', async () => {
      mockAvailabilityRepository.find.mockResolvedValueOnce([]);
      mockExceptionRepository.find.mockResolvedValueOnce([
        { welperId, date: '2026-11-08', endDate: '2026-11-10', available: false },
      ]);
      mockWelperProfileRepository.findOne.mockResolvedValue({ welperId, availabilityAdHocOnly: true });
      mockAvailabilityRepository.count.mockResolvedValue(0);

      await expect(service.isSlotAvailable(welperId, date, '10:00', '12:00')).resolves.toBe(false);
    });

    it('still rejects a welper without rows who is not ad-hoc-only', async () => {
      mockAvailabilityRepository.find.mockResolvedValueOnce([]);
      mockWelperProfileRepository.findOne.mockResolvedValue({ welperId, availabilityAdHocOnly: false });

      await expect(service.isSlotAvailable(welperId, date, '10:00', '12:00')).resolves.toBe(false);
      expect(mockAvailabilityRepository.count).not.toHaveBeenCalled();
    });

    it('keeps the weekly-slot rule for an ad-hoc-flagged welper who has weekly rows on other days', async () => {
      mockAvailabilityRepository.find.mockResolvedValueOnce([]);
      mockWelperProfileRepository.findOne.mockResolvedValue({ welperId, availabilityAdHocOnly: true });
      mockAvailabilityRepository.count.mockResolvedValue(3);

      await expect(service.isSlotAvailable(welperId, date, '10:00', '12:00')).resolves.toBe(false);
    });

    it('keeps the weekly-slot rule when same-day rows exist but do not cover the window', async () => {
      mockAvailabilityRepository.find.mockResolvedValueOnce([
        { startTime: '13:00:00', endTime: '17:00:00', available: true },
      ]);

      await expect(service.isSlotAvailable(welperId, date, '10:00', '12:00')).resolves.toBe(false);
      expect(mockWelperProfileRepository.findOne).not.toHaveBeenCalled();
    });
  });

  describe('findExceptionsByWelperId', () => {
    it('should return exceptions for a calendar when calendarId is provided', async () => {
      const welperId = 'welper-1';
      const calendarId = 'calendar-1';
      const exceptions = [
        { id: 'ex-1', calendarId, date: new Date('2025-01-15'), endDate: null, available: false, reason: null },
      ];

      const calendar = { id: calendarId, welperId };
      mockAvailabilityRepository.findOne.mockResolvedValue(calendar);
      mockExceptionRepository.find.mockResolvedValue(exceptions);

      const result = await service.findExceptionsByWelperId(welperId, calendarId);

      expect(result).toEqual(exceptions);
      expect(mockAvailabilityRepository.findOne).toHaveBeenCalledWith({ where: { id: calendarId, welperId } });
      expect(mockExceptionRepository.find).toHaveBeenCalledWith({ where: { welperId }, order: { date: 'DESC' } });
    });

    it('should return empty array when calendarId not found for welper', async () => {
      mockAvailabilityRepository.findOne.mockResolvedValue(null);

      const result = await service.findExceptionsByWelperId('welper-1', 'unknown-calendar');

      expect(result).toEqual([]);
    });

    it('lists time off without any weekly hours', async () => {
      mockExceptionRepository.find.mockResolvedValue([{ id: 'ex-1' }]);
      expect(await service.findExceptionsByWelperId('w1', 'w1')).toEqual([{ id: 'ex-1' }]);
      expect(mockExceptionRepository.find).toHaveBeenCalledWith({
        where: { welperId: 'w1' }, order: { date: 'DESC' },
      });
      expect(mockAvailabilityRepository.find).not.toHaveBeenCalled();
    });
  });

  describe('createException', () => {
    it('should create an availability exception', async () => {
      const welperId = 'welper-1';
      const dto = {
        calendarId: 'calendar-1',
        date: '2025-01-31',
        endDate: undefined as string | undefined,
        available: false,
        reason: 'Holiday',
      };
      const calendar = { id: dto.calendarId, welperId };
      const savedException = {
        id: 'ex-1',
        ...dto,
        date: new Date(dto.date),
        endDate: null,
        createdAt: new Date(),
      };

      mockAvailabilityRepository.findOne.mockResolvedValue(calendar);
      mockExceptionRepository.create.mockReturnValue(savedException);
      mockExceptionRepository.save.mockResolvedValue(savedException);

      const result = await service.createException(welperId, dto);

      expect(result).toEqual(savedException);
      expect(mockAvailabilityRepository.findOne).toHaveBeenCalledWith({ where: { id: dto.calendarId, welperId } });
      expect(mockExceptionRepository.save).toHaveBeenCalled();
    });

    it('stores the calendar day the welper picked, whatever the server time zone', async () => {
      mockAvailabilityRepository.findOne.mockResolvedValue({ id: 'calendar-1', welperId: 'welper-1' });
      mockExceptionRepository.create.mockImplementation((value: unknown) => value);
      mockExceptionRepository.save.mockImplementation(async (value: unknown) => value);

      await service.createException('welper-1', {
        calendarId: 'calendar-1',
        date: '2026-03-15',
        endDate: '2026-03-17T00:00:00-04:00',
        available: false,
      });

      const created = mockExceptionRepository.save.mock.calls.at(-1)[0];
      expect(created.date.toISOString()).toBe('2026-03-15T00:00:00.000Z');
      expect(created.endDate.toISOString()).toBe('2026-03-17T00:00:00.000Z');
    });

    it('rejects an end date before the start date', async () => {
      mockAvailabilityRepository.findOne.mockResolvedValue({ id: 'calendar-1', welperId: 'welper-1' });
      await expect(
        service.createException('welper-1', {
          calendarId: 'calendar-1',
          date: '2026-03-15',
          endDate: '2026-03-14',
          available: false,
        }),
      ).rejects.toThrow('The end date must be on or after the start date');
    });

    it('should throw NotFoundException when calendar not found', async () => {
      mockAvailabilityRepository.findOne.mockResolvedValue(null);

      await expect(
        service.createException('welper-1', {
          calendarId: 'unknown',
          date: '2025-01-31',
          available: false,
        }),
      ).rejects.toThrow('Availability calendar not found or access denied');
    });
  });

  describe('deleteException', () => {
    it('should delete an exception when it belongs to welper', async () => {
      const welperId = 'welper-1';
      const exception = { id: 'ex-1', welperId: 'welper-1', date: new Date(), endDate: null, available: false, reason: null };
      const calendar = { id: 'cal-1', welperId };

      mockExceptionRepository.findOne.mockResolvedValue(exception);
      mockAvailabilityRepository.findOne.mockResolvedValue(calendar);
      mockExceptionRepository.remove.mockResolvedValue(exception as any);

      await service.deleteException(welperId, 'ex-1');

      expect(mockExceptionRepository.remove).toHaveBeenCalledWith(exception);
    });

    it('should throw NotFoundException when exception not found', async () => {
      mockExceptionRepository.findOne.mockResolvedValue(null);

      await expect(service.deleteException('welper-1', 'ex-unknown')).rejects.toThrow(
        'Availability exception not found',
      );
    });

    it('should throw ForbiddenException when exception belongs to another welper', async () => {
      const exception = { id: 'ex-1', welperId: 'other', date: new Date(), endDate: null, available: false, reason: null };
      mockExceptionRepository.findOne.mockResolvedValue(exception);
      mockAvailabilityRepository.findOne.mockResolvedValue(null);

      await expect(service.deleteException('welper-1', 'ex-1')).rejects.toThrow(
        'You can only delete your own availability exceptions',
      );
    });
  });

  describe('getWeeklySummariesForWelpers', () => {
    it('returns Mon–Sun booleans and adHocOnly per welper', async () => {
      mockWelperProfileRepository.find.mockResolvedValue([
        { welperId: 'w1', availabilityAdHocOnly: true },
        { welperId: 'w2', availabilityAdHocOnly: true },
      ]);
      mockAvailabilityRepository.find.mockResolvedValue([
        { welperId: 'w1', dayOfWeek: DayOfWeek.MONDAY, startTime: '09:00', endTime: '17:00' },
        { welperId: 'w1', dayOfWeek: DayOfWeek.WEDNESDAY, startTime: '10:00', endTime: '14:00' },
        { welperId: 'w1', dayOfWeek: DayOfWeek.FRIDAY, startTime: '09:00', endTime: '12:00' },
      ]);

      const result = await service.getWeeklySummariesForWelpers(['w1', 'w2']);

      expect(result.get('w1')).toEqual({
        adHocOnly: false,
        days: [true, false, true, false, true, false, false],
        schedule: [
          { slots: [{ startTime: '09:00', endTime: '17:00' }] },
          { slots: [] },
          { slots: [{ startTime: '10:00', endTime: '14:00' }] },
          { slots: [] },
          { slots: [{ startTime: '09:00', endTime: '12:00' }] },
          { slots: [] },
          { slots: [] },
        ],
      });
      expect(result.get('w2')).toEqual({
        adHocOnly: true,
        days: [false, false, false, false, false, false, false],
        schedule: [
          { slots: [] },
          { slots: [] },
          { slots: [] },
          { slots: [] },
          { slots: [] },
          { slots: [] },
          { slots: [] },
        ],
      });
    });

    it('returns empty map when no welper ids are provided', async () => {
      const result = await service.getWeeklySummariesForWelpers([]);
      expect(result.size).toBe(0);
      expect(mockWelperProfileRepository.find).not.toHaveBeenCalled();
    });
  });
});

