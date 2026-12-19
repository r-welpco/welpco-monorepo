import { BookingSeriesService } from './booking-series.service';
import { BookingRequestStatus } from './entities/booking-request.entity';
import type { BookingSeries } from './entities/booking-series.entity';

const NOW = new Date('2026-12-12T15:00:00Z');

function makeSeries(overrides: Partial<BookingSeries> = {}): BookingSeries {
  return {
    id: 'series-1',
    customerId: 'customer-1',
    welperId: 'welper-1',
    serviceOfferingId: 'offering-1',
    firstBookingId: 'visit-1',
    answers: {},
    notes: null,
    intervalWeeks: 1,
    startDate: '2026-12-21',
    startTime: '10:00:00',
    endTime: '11:00:00',
    durationMinutes: 60,
    timezoneOffsetMinutes: -300,
    timezoneName: 'America/Toronto',
    endDate: null,
    maxVisits: null,
    status: 'pending',
    excludedDates: [],
    skippedDates: [],
    confirmedThrough: '2027-03-22',
    confirmReminderSentAt: null,
    acceptedAt: null,
    endedAt: null,
    endedBy: null,
    endReason: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function visit(id: string, date: string, status: BookingRequestStatus, extra: Record<string, unknown> = {}) {
  return {
    id,
    seriesId: 'series-1',
    scheduledDate: date,
    scheduledStartTime: '10:00:00',
    timezoneOffsetMinutes: -300,
    timezoneName: 'America/Toronto',
    status,
    cancellationSource: null,
    acceptedAt: NOW,
    ...extra,
  };
}

function setup(series: BookingSeries, visits: ReturnType<typeof visit>[]) {
  const seriesRepo = {
    findOne: jest.fn().mockResolvedValue(series),
    save: jest.fn().mockImplementation(async (row) => row),
    find: jest.fn().mockResolvedValue([{ id: series.id }]),
  };
  const bookingRepo = {
    find: jest.fn().mockImplementation(async ({ where }) =>
      where.status ? visits.filter((row) => where.status._value.includes(row.status)) : visits,
    ),
    findOne: jest.fn(),
    count: jest.fn().mockImplementation(async ({ where }) =>
      visits.filter((row) => where.status._value.includes(row.status)).length,
    ),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const bookingService = {
    createSeriesVisit: jest.fn().mockImplementation(async ({ date }) => ({ booking: { id: `new-${date}` } })),
    repriceSeriesVisit: jest.fn().mockResolvedValue(null),
    cancel: jest.fn().mockResolvedValue({}),
    decline: jest.fn().mockResolvedValue({}),
    isWelperFree: jest.fn().mockResolvedValue(true),
    resolvePersonDisplayName: jest.fn().mockResolvedValue('Jane D.'),
  };
  const notificationService = {
    resolveLocaleForUser: jest.fn().mockResolvedValue('en'),
    send: jest.fn().mockResolvedValue(null),
  };
  const service = new BookingSeriesService(
    seriesRepo as never,
    bookingRepo as never,
    bookingService as never,
    notificationService as never,
  );
  return { service, seriesRepo, bookingRepo, bookingService, notificationService };
}

describe('BookingSeriesService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    process.env.FRONTEND_URL = process.env.FRONTEND_URL ?? 'http://localhost:8081';
  });
  afterEach(() => jest.useRealTimers());

  it('waits while the first request is pending', async () => {
    const series = makeSeries();
    const { service, bookingService } = setup(series, [visit('visit-1', '2026-12-21', BookingRequestStatus.PENDING)]);
    await service.reconcile(series.id);
    expect(series.status).toBe('pending');
    expect(bookingService.createSeriesVisit).not.toHaveBeenCalled();
  });

  it('becomes active when the first request is accepted and books the next four weeks', async () => {
    const series = makeSeries({ excludedDates: ['2027-01-04'] });
    const { service, bookingService } = setup(series, [visit('visit-1', '2026-12-21', BookingRequestStatus.ACCEPTED)]);
    await service.reconcile(series.id);
    expect(series.status).toBe('active');
    // Today is December 12: the window ends January 9, and January 4 was left out.
    expect(bookingService.createSeriesVisit.mock.calls.map(([input]) => input.date)).toEqual(['2026-12-28']);
  });

  it.each([BookingRequestStatus.ACCEPTED, BookingRequestStatus.CANCELLED, BookingRequestStatus.COMPLETED])(
    'never generates or lists the original slot again for a moved %s visit', async status => {
      const series = makeSeries({ status: 'active', maxVisits: 2 });
      const { service, bookingService } = setup(series, [
        visit('visit-1', '2026-12-21', BookingRequestStatus.ACCEPTED),
        visit('visit-2', '2026-12-30', status, { seriesOccurrenceDate: '2026-12-28', scheduledEndTime: '11:00:00' }),
      ]);
      await service.reconcile(series.id);
      await service.reconcile(series.id);
      expect(bookingService.createSeriesVisit).not.toHaveBeenCalled();
      const result = await service.getForUser(series.id, series.customerId);
      expect(result.visits.map(v => v.date)).toEqual(['2026-12-21', '2026-12-30']);
    },
  );

  it('follows a declined first request', async () => {
    const series = makeSeries();
    const { service } = setup(series, [visit('visit-1', '2026-12-21', BookingRequestStatus.DECLINED)]);
    await service.reconcile(series.id);
    expect(series.status).toBe('declined');
    expect(series.endedBy).toBe('welper');
  });

  it('records a date that could not be booked and tells both sides', async () => {
    const series = makeSeries({ status: 'active' });
    const { service, bookingService, notificationService } = setup(series, [
      visit('visit-1', '2026-12-21', BookingRequestStatus.ACCEPTED),
    ]);
    bookingService.createSeriesVisit.mockResolvedValue({ skipped: 'conflict' });
    await service.reconcile(series.id);
    expect(series.skippedDates).toEqual([
      { date: '2026-12-28', reason: 'conflict' },
      { date: '2027-01-04', reason: 'conflict' },
    ]);
    expect(notificationService.send).toHaveBeenCalledTimes(4);
  });

  it('ends after two visits in a row are lost, and cancels what is left', async () => {
    const series = makeSeries({ status: 'active', startDate: '2026-11-23' });
    const lost = { cancellationSource: 'payment_authorization_deadline' };
    const { service, bookingService } = setup(series, [
      visit('visit-1', '2026-11-23', BookingRequestStatus.COMPLETED),
      visit('visit-2', '2026-11-30', BookingRequestStatus.CANCELLED, lost),
      visit('visit-3', '2026-12-07', BookingRequestStatus.CANCELLED, lost),
      visit('visit-4', '2026-12-14', BookingRequestStatus.ACCEPTED),
    ]);
    await service.reconcile(series.id);
    expect(series.status).toBe('ended');
    expect(series.endReason).toBe('missed_visits');
    expect(bookingService.cancel).toHaveBeenCalledWith('visit-4', 'welper-1', 'welper', undefined, undefined, { silent: true });
    expect(bookingService.createSeriesVisit).not.toHaveBeenCalled();
  });

  it('does not count a visit the customer skipped as lost', async () => {
    const series = makeSeries({ status: 'active', startDate: '2026-11-23' });
    const { service } = setup(series, [
      visit('visit-1', '2026-11-30', BookingRequestStatus.CANCELLED, { cancellationSource: 'payment_authorization_deadline' }),
      visit('visit-2', '2026-12-07', BookingRequestStatus.CANCELLED, { cancellationSource: 'customer' }),
    ]);
    await service.reconcile(series.id);
    expect(series.status).toBe('active');
  });

  it('ends when every planned visit is over', async () => {
    const series = makeSeries({ status: 'active', startDate: '2026-11-23', maxVisits: 2 });
    const { service } = setup(series, [
      visit('visit-1', '2026-11-23', BookingRequestStatus.COMPLETED),
      visit('visit-2', '2026-11-30', BookingRequestStatus.COMPLETED),
    ]);
    await service.reconcile(series.id);
    expect(series.status).toBe('ended');
    expect(series.endReason).toBe('completed');
  });

  it('asks the customer to confirm two weeks before the limit, once', async () => {
    const series = makeSeries({ status: 'active', startDate: '2026-09-21', confirmedThrough: '2026-12-21' });
    const { service, notificationService } = setup(series, [
      visit('visit-1', '2026-12-14', BookingRequestStatus.ACCEPTED),
    ]);
    await service.reconcile(series.id);
    await service.reconcile(series.id);
    const kinds = notificationService.send.mock.calls.map(([params]) => params.metadata.kind);
    expect(kinds.filter((kind: string) => kind.startsWith('series_confirm_needed'))).toHaveLength(1);
  });

  it('stops for the customer but keeps a visit less than 24 hours away', async () => {
    const series = makeSeries({ status: 'active' });
    const { service, bookingService, notificationService } = setup(series, [
      visit('soon', '2026-12-13', BookingRequestStatus.ACCEPTED, { scheduledStartTime: '08:00:00' }),
      visit('later', '2026-12-21', BookingRequestStatus.ACCEPTED),
    ]);
    const result = await service.stop(series.id, 'customer-1', 'customer', 'moving');
    expect(result.status).toBe('ended');
    expect(result.keptBookingIds).toEqual(['soon']);
    expect(bookingService.cancel).toHaveBeenCalledTimes(1);
    expect(bookingService.cancel.mock.calls[0][0]).toBe('later');
    expect(notificationService.send.mock.calls[0][0].userId).toBe('welper-1');
  });

  it('refuses a stranger', async () => {
    const series = makeSeries({ status: 'active' });
    const { service } = setup(series, []);
    await expect(service.getForUser(series.id, 'someone-else')).rejects.toThrow('not part of');
  });
});
