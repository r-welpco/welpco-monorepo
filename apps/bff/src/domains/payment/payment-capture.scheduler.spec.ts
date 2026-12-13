import { PaymentCaptureScheduler } from './payment-capture.scheduler';
import { PaymentService } from './payment.service';

describe('PaymentCaptureScheduler', () => {
  const steps = [
    'processDeferredAuthorizations',
    'cancelExpiredAuthorizationBookings',
    'reconcileStalePaymentRows',
    'reconcileCompletedServiceReceipts',
    'retryPendingTaxTransactions',
  ] as const;

  function build() {
    const paymentService = Object.fromEntries(steps.map((step) => [step, jest.fn().mockResolvedValue(undefined)]));
    const scheduler = new PaymentCaptureScheduler(paymentService as unknown as PaymentService);
    return { scheduler, paymentService };
  }

  it('runs the five steps in order', async () => {
    const { scheduler, paymentService } = build();
    const order: string[] = [];
    for (const step of steps) paymentService[step].mockImplementation(async () => void order.push(step));

    await scheduler.runPaymentOperations();

    expect(order).toEqual([...steps]);
  });

  it.each(steps)('still runs the other steps when %s fails', async (failing) => {
    const { scheduler, paymentService } = build();
    paymentService[failing].mockRejectedValue(new Error('stripe is down'));

    await expect(scheduler.runPaymentOperations()).resolves.toBeUndefined();

    for (const step of steps) expect(paymentService[step]).toHaveBeenCalledTimes(1);
  });
});
