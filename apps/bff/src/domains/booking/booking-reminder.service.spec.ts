import { BookingReminderService, customerReminderCopy, isReminderDue, welperReminderCopy } from './booking-reminder.service';
import { NotificationChannel } from '../notification/entities';

// 14:00 in Toronto (EST) on 2026-11-12 = 19:00 UTC.
const START = Date.parse('2026-11-12T19:00:00Z');
const booking = (over: Record<string, unknown> = {}) => ({
  id: 'b1',
  welperId: 'w1',
  customerId: 'c1',
  status: 'accepted',
  scheduledDate: '2026-11-12',
  scheduledStartTime: '14:00:00',
  timezoneName: 'America/Toronto',
  timezoneOffsetMinutes: -300,
  acceptedAt: new Date('2026-11-10T12:00:00Z'),
  reminderSentAt: null,
  ...over,
});

describe('isReminderDue', () => {
  it('sends within the hour before the start', () => {
    expect(isReminderDue(START, START - 59 * 60_000, null)).toBe('send');
    expect(isReminderDue(START, START - 60 * 60_000, null)).toBe('send');
  });
  it('waits when the start is further out', () => {
    expect(isReminderDue(START, START - 61 * 60_000, null)).toBe('wait');
  });
  it('skips jobs that already started, and bookings accepted inside the hour', () => {
    expect(isReminderDue(START, START + 60_000, null)).toBe('skip');
    expect(isReminderDue(START, START - 30 * 60_000, new Date(START - 40 * 60_000))).toBe('skip');
  });
});

describe('reminder copy', () => {
  it('names the other side when known, in both languages', () => {
    expect(welperReminderCopy('en', '2:00 p.m.', 'Maya').body).toBe('With Maya. Check in from the app when you arrive.');
    expect(customerReminderCopy('en', '2:00 p.m.', 'Marie').title).toBe('Marie arrives at 2:00 p.m.');
    expect(customerReminderCopy('fr', '14 h 00', null).title).toBe('Votre Welper arrive à 14 h 00');
    expect(welperReminderCopy('fr', '14 h 00', null).title).toBe('Votre service commence à 14 h 00');
  });
});

describe('BookingReminderService', () => {
  function setup(rows: unknown[], claimAffected = 1) {
    const bookingRepo = {
      find: jest.fn().mockResolvedValue(rows),
      update: jest.fn().mockResolvedValue({ affected: claimAffected }),
    };
    const notificationService = {
      resolveLocaleForUser: jest.fn().mockResolvedValue('en'),
      send: jest.fn().mockResolvedValue(null),
    };
    const welpers = { findByWelperId: jest.fn().mockResolvedValue({ firstName: 'Marie' }) };
    const customers = { findByCustomerId: jest.fn().mockResolvedValue({ firstName: 'Maya' }) };
    const service = new BookingReminderService(
      bookingRepo as never,
      notificationService as never,
      welpers as never,
      customers as never,
    );
    return { service, bookingRepo, notificationService };
  }

  it('reminds both sides by push and in-app only, at the job local time', async () => {
    const { service, notificationService, bookingRepo } = setup([booking()]);
    const sent = await service.sendDueReminders(START - 55 * 60_000);
    expect(sent).toBe(1);
    expect(bookingRepo.update).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }), expect.any(Object));
    expect(notificationService.send).toHaveBeenCalledTimes(2);
    expect(notificationService.send).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'w1',
        title: 'Your job starts at 2:00 p.m.',
        body: 'With Maya. Check in from the app when you arrive.',
        channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
        metadata: expect.objectContaining({ bookingId: 'b1', kind: 'booking_reminder' }),
      }),
    );
    expect(notificationService.send).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'c1', title: 'Marie arrives at 2:00 p.m.' }),
    );
  });

  it('does nothing when another run already claimed the booking', async () => {
    const { service, notificationService } = setup([booking()], 0);
    expect(await service.sendDueReminders(START - 55 * 60_000)).toBe(0);
    expect(notificationService.send).not.toHaveBeenCalled();
  });

  it('leaves bookings that are not due yet unclaimed', async () => {
    const { service, bookingRepo } = setup([booking()]);
    await service.sendDueReminders(START - 3 * 60 * 60_000);
    expect(bookingRepo.update).not.toHaveBeenCalled();
  });

  it('claims but does not send for a booking accepted inside the hour', async () => {
    const { service, bookingRepo, notificationService } = setup([
      booking({ acceptedAt: new Date(START - 20 * 60_000) }),
    ]);
    await service.sendDueReminders(START - 10 * 60_000);
    expect(bookingRepo.update).toHaveBeenCalled();
    expect(notificationService.send).not.toHaveBeenCalled();
  });
});
