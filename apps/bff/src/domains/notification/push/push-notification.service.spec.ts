import { In } from 'typeorm';
import { PushNotificationService } from './push-notification.service';
import { isExpoPushToken } from './expo-push.client';

const TOKEN_A = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]';
const TOKEN_B = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]';

describe('PushNotificationService', () => {
  function setup(flag: string | null = 'true') {
    const deviceRepo = {
      upsert: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      find: jest.fn().mockResolvedValue([{ token: TOKEN_A }, { token: TOKEN_B }]),
    };
    const client = { send: jest.fn(), getReceipts: jest.fn() };
    const config = { get: jest.fn(() => flag) };
    const service = new PushNotificationService(deviceRepo as never, client as never, config as never);
    return { service, deviceRepo, client };
  }

  it('recognises Expo push tokens only', () => {
    expect(isExpoPushToken(TOKEN_A)).toBe(true);
    expect(isExpoPushToken('ExpoPushToken[abcdefgh12]')).toBe(true);
    expect(isExpoPushToken('fcm-token-123')).toBe(false);
    expect(isExpoPushToken('ExponentPushToken[]')).toBe(false);
  });

  it('upserts a device on its token, so the token moves to the latest user', async () => {
    const { service, deviceRepo } = setup();
    await service.registerDevice('u2', { token: ` ${TOKEN_A} `, platform: 'ios', locale: 'fr' });
    expect(deviceRepo.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u2', token: TOKEN_A, platform: 'ios', locale: 'fr', appVersion: null }),
      { conflictPaths: ['token'] },
    );
  });

  it('only lets the owner unregister a token', async () => {
    const { service, deviceRepo } = setup();
    await service.unregisterDevice('u1', TOKEN_A);
    expect(deviceRepo.delete).toHaveBeenCalledWith({ userId: 'u1', token: TOKEN_A });
  });

  it('sends to every device and prunes tokens Expo reports as gone', async () => {
    const { service, deviceRepo, client } = setup();
    client.send.mockResolvedValue([
      { status: 'ok', id: 'ticket-1' },
      { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } },
    ]);
    await service.sendToUser('u1', { title: 'T', body: 'B', data: { bookingId: 'b1' }, threadId: 'b1' });
    expect(client.send).toHaveBeenCalledWith([
      expect.objectContaining({ to: TOKEN_A, title: 'T', body: 'B', data: { bookingId: 'b1' }, threadId: 'b1', sound: 'default' }),
      expect.objectContaining({ to: TOKEN_B }),
    ]);
    expect(deviceRepo.delete).toHaveBeenCalledWith({ token: In([TOKEN_B]) });
  });

  it('prunes tokens from receipts and forgets checked tickets', async () => {
    const { service, deviceRepo, client } = setup();
    client.send.mockResolvedValue([{ status: 'ok', id: 't1' }, { status: 'ok', id: 't2' }]);
    await service.sendToUser('u1', { title: 'T', body: 'B', data: {} });

    client.getReceipts.mockResolvedValue({
      t1: { status: 'ok' },
      t2: { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } },
    });
    await service.checkReceipts();
    expect(client.getReceipts).toHaveBeenCalledWith(['t1', 't2']);
    expect(deviceRepo.delete).toHaveBeenCalledWith({ token: In([TOKEN_B]) });

    client.getReceipts.mockClear();
    await service.checkReceipts();
    expect(client.getReceipts).not.toHaveBeenCalled();
  });

  it('sends nothing when disabled', async () => {
    const { service, client } = setup('false');
    await service.sendToUser('u1', { title: 'T', body: 'B', data: {} });
    expect(client.send).not.toHaveBeenCalled();
  });

  it('is off by default under Jest so tests never call Expo', () => {
    expect(setup(null).service.isEnabled()).toBe(false);
  });
});
