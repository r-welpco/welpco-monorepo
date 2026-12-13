import { RateLimiterService } from './rate-limiter.service';

describe('RateLimiterService', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('never lets more than ten callers hold a slot, however they arrive', async () => {
    const limiter = new RateLimiterService();
    let granted = 0;
    for (let i = 0; i < 25; i++) {
      void limiter.waitForSlot().then(() => granted++);
    }

    await jest.advanceTimersByTimeAsync(5000);
    expect(granted).toBe(10);
    expect(limiter.getStats().activeRequests).toBe(10);

    for (let i = 0; i < 10; i++) limiter.releaseSlot();
    await jest.advanceTimersByTimeAsync(5000);
    expect(granted).toBe(20);
    expect(limiter.getStats().activeRequests).toBe(10);
  });

  it('spaces starts at least 100 ms apart', async () => {
    const limiter = new RateLimiterService();
    const startedAt: number[] = [];
    for (let i = 0; i < 4; i++) {
      void limiter.waitForSlot().then(() => startedAt.push(Date.now()));
    }
    await jest.advanceTimersByTimeAsync(1000);
    expect(startedAt).toHaveLength(4);
    for (let i = 1; i < startedAt.length; i++) {
      expect(startedAt[i] - startedAt[i - 1]).toBeGreaterThanOrEqual(100);
    }
  });
});
