import { Logger } from '@nestjs/common';
import { RequestExpiryController } from './request-expiry.controller';

describe('Booking expiration sweep', () => {
  const previous = process.env.CRON_SECRET;
  const expireDueRequests = jest.fn();
  const expire = jest.fn();
  const controller = new RequestExpiryController({ expireDueRequests } as never, { expire } as never);
  const sweep = () => controller.sweep('Bearer test-secret');

  beforeEach(() => {
    process.env.CRON_SECRET = 'test-secret';
    expireDueRequests.mockReset().mockResolvedValue(0);
    expire.mockReset().mockResolvedValue(3);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  });

  it('reports genuine zero counts on success', async () => {
    await expect(sweep()).resolves.toEqual({ expired: 0, proposals: 3 });
  });

  it.each(['requests', 'proposals', 'both'])('reports 503 when %s fail and attempts both steps', async failure => {
    if (failure !== 'proposals') expireDueRequests.mockRejectedValue(new Error('request error'));
    if (failure !== 'requests') expire.mockRejectedValue(new Error('proposal error'));
    await expect(sweep()).rejects.toMatchObject({ status: 503 });
    expect(expireDueRequests).toHaveBeenCalledTimes(1);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(Logger.prototype.error).toHaveBeenCalledTimes(failure === 'both' ? 2 : 1);
  });

  it('rejects an invalid credential before running either step', async () => {
    await expect(controller.sweep('Bearer invalid')).rejects.toMatchObject({ status: 401 });
    expect(expireDueRequests).not.toHaveBeenCalled();
    expect(expire).not.toHaveBeenCalled();
  });
});
