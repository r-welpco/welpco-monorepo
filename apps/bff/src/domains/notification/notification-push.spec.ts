import { NotificationService } from './notification.service';
import { NotificationCategory, NotificationChannel } from './entities';

/** The push channel inside NotificationService.send (docs/mobile-phase-4-plan.md, P-D3). */
describe('NotificationService push channel', () => {
  function setup(opts: { duplicate?: boolean; prefs?: Record<string, boolean> | null } = {}) {
    const notificationRepo = {
      create: jest.fn((row) => row),
      save: jest.fn(async (row) => ({ ...row, id: 'n1' })),
      createQueryBuilder: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(opts.duplicate ? 1 : 0),
      })),
    };
    const preferenceRepo = { findOne: jest.fn().mockResolvedValue(opts.prefs ?? null) };
    const userRepo = { findOne: jest.fn().mockResolvedValue({ id: 'u1', preferredLocale: 'en' }) };
    const email = {
      sendNotificationEmail: jest.fn(),
      sendGenericNotificationEmail: jest.fn().mockResolvedValue(undefined),
      sendNewMessageEmailForUser: jest.fn().mockResolvedValue(undefined),
    };
    const sms = { sendNotificationSms: jest.fn().mockResolvedValue(undefined) };
    const push = { sendToUser: jest.fn().mockResolvedValue(undefined) };
    const service = new NotificationService(
      notificationRepo as never,
      preferenceRepo as never,
      userRepo as never,
      email as never,
      sms as never,
      push as never,
    );
    return { service, notificationRepo, email, sms, push };
  }

  it('pushes with the notification copy and the link data the app needs', async () => {
    const { service, push } = setup();
    await service.send({
      userId: 'u1',
      category: NotificationCategory.BOOKING,
      title: 'Booking accepted',
      body: 'Marie accepted your booking',
      metadata: { bookingId: 'b1', kind: 'booking_accepted', actionUrl: 'https://welpco.test/dashboard/bookings/b1', secret: 'x' },
    });
    expect(push.sendToUser).toHaveBeenCalledWith('u1', {
      title: 'Booking accepted',
      body: 'Marie accepted your booking',
      data: {
        category: 'booking',
        notificationId: 'n1',
        bookingId: 'b1',
        kind: 'booking_accepted',
        url: 'https://welpco.test/dashboard/bookings/b1',
      },
      threadId: 'b1',
    });
  });

  it('respects the push preference', async () => {
    const { service, push, notificationRepo } = setup({ prefs: { pushEnabled: false, inAppEnabled: true, emailEnabled: true } });
    await service.send({ userId: 'u1', category: NotificationCategory.BOOKING, title: 'T', body: 'B' });
    expect(push.sendToUser).not.toHaveBeenCalled();
    expect(notificationRepo.save).toHaveBeenCalled();
  });

  it('still pushes every chat message in a burst, without another in-app row or email', async () => {
    const { service, push, notificationRepo, email } = setup({ duplicate: true });
    const result = await service.send({
      userId: 'u1',
      category: NotificationCategory.MESSAGE,
      title: 'New message',
      body: 'Are you on your way?',
      metadata: { bookingId: 'b1' },
      newMessageEmail: { messagesUrl: 'https://welpco.test/dashboard/messages/b1' },
      push: { title: 'Maya' },
    });
    expect(result).toBeNull();
    expect(notificationRepo.save).not.toHaveBeenCalled();
    expect(email.sendNewMessageEmailForUser).not.toHaveBeenCalled();
    expect(push.sendToUser).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ title: 'Maya', body: 'Are you on your way?', data: { category: 'message', bookingId: 'b1' } }),
    );
  });

  it('skips duplicates of other categories entirely', async () => {
    const { service, push } = setup({ duplicate: true });
    await service.send({
      userId: 'u1',
      category: NotificationCategory.BOOKING,
      title: 'T',
      body: 'B',
      metadata: { bookingId: 'b1', kind: 'booking_accepted' },
    });
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('limits delivery to the requested channels', async () => {
    const { service, push, notificationRepo, email, sms } = setup();
    await service.send({
      userId: 'u1',
      category: NotificationCategory.BOOKING,
      title: 'Job in 1 hour',
      body: 'Cleaning at 14:00',
      smsBody: 'should not send',
      channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
    });
    expect(notificationRepo.save).toHaveBeenCalled();
    expect(push.sendToUser).toHaveBeenCalled();
    expect(email.sendGenericNotificationEmail).not.toHaveBeenCalled();
    expect(sms.sendNotificationSms).not.toHaveBeenCalled();
  });

  it('never fails the caller when the push fails', async () => {
    const { service, push } = setup();
    push.sendToUser.mockRejectedValue(new Error('Expo down'));
    await expect(
      service.send({ userId: 'u1', category: NotificationCategory.BOOKING, title: 'T', body: 'B' }),
    ).resolves.toMatchObject({ id: 'n1' });
  });
});
