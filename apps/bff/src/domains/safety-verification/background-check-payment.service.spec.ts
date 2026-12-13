import type Stripe from 'stripe';
import { BackgroundCheckPaymentStatus } from './entities/background-check-order.entity';
import {
  BACKGROUND_CHECK_CHECKOUT_PURPOSE,
  BackgroundCheckPaymentService,
} from './background-check-payment.service';

describe('BackgroundCheckPaymentService.handleCheckoutSessionCompleted', () => {
  const order = () => ({
    id: 'order-1',
    userId: 'user-1',
    paymentStatus: BackgroundCheckPaymentStatus.PENDING,
    paidAt: null as Date | null,
  });

  const build = () => {
    const saved = order();
    const orderRepo = {
      findOne: jest.fn().mockResolvedValue(saved),
      save: jest.fn().mockImplementation(async (o) => o),
    };
    const backgroundCheckService = { onPaymentSucceeded: jest.fn().mockResolvedValue(undefined) };
    const service = new BackgroundCheckPaymentService(
      { get: jest.fn() } as never,
      {} as never,
      orderRepo as never,
      {} as never,
      backgroundCheckService as never,
    );
    return { service, orderRepo, backgroundCheckService, saved };
  };

  const session = (payment_status: Stripe.Checkout.Session['payment_status']) =>
    ({
      id: 'cs_test_1',
      payment_status,
      payment_intent: 'pi_1',
      metadata: { purpose: BACKGROUND_CHECK_CHECKOUT_PURPOSE, userId: 'user-1', orderId: 'order-1' },
    }) as unknown as Stripe.Checkout.Session;

  it('marks the order paid when the session is paid', async () => {
    const { service, orderRepo, backgroundCheckService, saved } = build();
    await service.handleCheckoutSessionCompleted(session('paid'));
    expect(saved.paymentStatus).toBe(BackgroundCheckPaymentStatus.PAID);
    expect(orderRepo.save).toHaveBeenCalledTimes(1);
    expect(backgroundCheckService.onPaymentSucceeded).toHaveBeenCalledWith('order-1');
  });

  it('marks the order paid when a promotion code covered the whole price', async () => {
    const { service, backgroundCheckService, saved } = build();
    await service.handleCheckoutSessionCompleted(session('no_payment_required'));
    expect(saved.paymentStatus).toBe(BackgroundCheckPaymentStatus.PAID);
    expect(backgroundCheckService.onPaymentSucceeded).toHaveBeenCalledWith('order-1');
  });

  it('leaves the order alone while a delayed payment is still unpaid', async () => {
    const { service, orderRepo, backgroundCheckService, saved } = build();
    await service.handleCheckoutSessionCompleted(session('unpaid'));
    expect(saved.paymentStatus).toBe(BackgroundCheckPaymentStatus.PENDING);
    expect(orderRepo.findOne).not.toHaveBeenCalled();
    expect(orderRepo.save).not.toHaveBeenCalled();
    expect(backgroundCheckService.onPaymentSucceeded).not.toHaveBeenCalled();
  });

  it('ignores a session for something else', async () => {
    const { service, orderRepo } = build();
    await service.handleCheckoutSessionCompleted({
      ...session('paid'),
      metadata: { purpose: 'other' },
    } as unknown as Stripe.Checkout.Session);
    expect(orderRepo.findOne).not.toHaveBeenCalled();
  });
});
