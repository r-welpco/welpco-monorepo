import { ConfigService } from '@nestjs/config';
import { createStripeClient } from './stripe-client';
import { StripeWebhookController } from './stripe-webhook.controller';

describe('Stripe webhook destinations', () => {
  const config = {
    STRIPE_SECRET_KEY: 'sk_test_example',
    STRIPE_WEBHOOK_SECRET: 'whsec_platform',
    STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_connected',
  };
  const stripe = createStripeClient(config.STRIPE_SECRET_KEY);
  const payments = { processWebhookEvent: jest.fn() };
  const controller = new StripeWebhookController(
    new ConfigService(config), payments as never, {} as never, {} as never,
  );

  function delivery(type: string, secret: string, account?: string) {
    const payload = JSON.stringify({ id: 'evt_test', type, account, data: { object: { id: 'po_test' } } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
    return [{ rawBody: Buffer.from(payload) } as never, signature] as const;
  }

  beforeEach(() => jest.clearAllMocks());

  it('accepts a connected payout failure only with its own signing secret', async () => {
    const args = delivery('payout.failed', config.STRIPE_CONNECT_WEBHOOK_SECRET, 'acct_test');
    await expect(controller.handleStripe(...args)).rejects.toThrow('Invalid webhook signature');
    await expect(controller.handleConnect(...delivery('payout.failed', config.STRIPE_WEBHOOK_SECRET, 'acct_test')))
      .rejects.toThrow('Invalid webhook signature');
    expect(payments.processWebhookEvent).not.toHaveBeenCalled();
    await expect(controller.handleConnect(...args)).resolves.toEqual({ received: true });
    expect(payments.processWebhookEvent).toHaveBeenCalledWith(expect.objectContaining({ account: 'acct_test' }));
  });

  it('keeps connected payment events out of the platform handlers', async () => {
    await controller.handleConnect(...delivery('charge.refunded', config.STRIPE_CONNECT_WEBHOOK_SECRET, 'acct_test'));
    await controller.handleConnect(...delivery('payout.failed', config.STRIPE_CONNECT_WEBHOOK_SECRET));
    expect(payments.processWebhookEvent).not.toHaveBeenCalled();
    await controller.handleStripe(...delivery('charge.refunded', config.STRIPE_WEBHOOK_SECRET));
    expect(payments.processWebhookEvent).toHaveBeenCalledTimes(1);
  });
});
