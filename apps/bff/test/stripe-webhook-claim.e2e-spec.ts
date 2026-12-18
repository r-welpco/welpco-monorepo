import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type Stripe from 'stripe';
import { DataSource } from 'typeorm';
import { PaymentService } from '../src/domains/payment/payment.service';
import { StripeOperationsService } from '../src/domains/payment/stripe-operations.service';
import { PaymentRecoveryTask } from '../src/domains/payment/entities/payment-recovery-task.entity';
import { StripeTransferState } from '../src/domains/payment/entities/stripe-transfer-state.entity';
import { createE2EApp } from './helpers/e2e-app.helper';

/**
 * The Stripe event claim against the real database: an event whose handler did
 * not finish must be processed again, and one event is never handled twice.
 * The handler itself is replaced, so nothing is sent to Stripe.
 */
describe('Stripe webhook event claim (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let payments: PaymentService;
  let handler: jest.SpyInstance;
  const run = randomUUID().slice(0, 8);

  const event = (name: string) =>
    ({
      id: `evt_e2e_${run}_${name}`,
      type: 'payment_intent.succeeded',
      data: { object: { id: `pi_e2e_${run}_${name}`, object: 'payment_intent', status: 'succeeded' } },
    }) as unknown as Stripe.Event;

  const claimCount = async (e: Stripe.Event): Promise<number> =>
    Number(
      (await dataSource.query('SELECT count(*)::int AS n FROM processed_webhook_events WHERE event_id = $1', [e.id]))[0]
        .n,
    );

  /** A handler that stays busy until `release` is called. */
  function heldHandler() {
    let release!: () => void;
    let started!: () => void;
    const running = new Promise<void>((resolve) => (started = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    handler.mockImplementationOnce(async () => {
      started();
      await gate;
    });
    return { running, release };
  }

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    payments = app.get(PaymentService);
    handler = jest.spyOn(payments, 'syncPaymentIntentFromWebhook');
  }, 30000);

  beforeEach(() => {
    handler.mockReset();
    handler.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    try {
      if (dataSource?.isInitialized) {
        await dataSource.query('DELETE FROM processed_webhook_events WHERE event_id LIKE $1', [`evt_e2e_${run}_%`]);
      }
    } finally {
      await app?.close();
    }
  });

  it('applies concurrent transfer reversals once even if creation arrives late', async () => {
    const operations = app.get(StripeOperationsService);
    const tasks = dataSource.getRepository(PaymentRecoveryTask);
    const states = dataSource.getRepository(StripeTransferState);
    const stripeTransferId = `tr_e2e_${run}`;
    const task = await tasks.save({
      bookingId: randomUUID(),
      resolutionId: randomUUID(),
      stripeTransferId,
      requiredReversalCents: 500,
      stripeDashboardUrl: 'https://example.test',
    });
    try {
      const deliver = (amount: number) => operations.syncTransfer({
        id: stripeTransferId, amount: 500, amount_reversed: amount,
      } as Stripe.Transfer);
      await Promise.all([deliver(100), deliver(200), deliver(200), deliver(0)]);
      await deliver(100);
      expect(await states.findOneByOrFail({ stripeTransferId })).toMatchObject({ amountReversedCents: 200 });
      expect(await tasks.findOneByOrFail({ id: task.id })).toMatchObject({ status: 'partial', recoveredCents: 200 });
    } finally {
      await tasks.delete(task.id);
      await states.delete({ stripeTransferId });
    }
  });

  it('handles an event once and skips a repeated delivery', async () => {
    const e = event('once');

    await payments.processWebhookEvent(e);
    await payments.processWebhookEvent(e);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(await claimCount(e)).toBe(1);
  });

  it('processes the event again when the first delivery did not finish', async () => {
    const e = event('retry');
    handler.mockRejectedValueOnce(new Error('process stopped mid-way'));

    await expect(payments.processWebhookEvent(e)).rejects.toThrow('process stopped mid-way');
    expect(await claimCount(e)).toBe(0);

    await payments.processWebhookEvent(e);
    expect(handler).toHaveBeenCalledTimes(2);
    expect(await claimCount(e)).toBe(1);
  });

  it('makes a second delivery wait for the first, then skip the event', async () => {
    const e = event('concurrent');
    const first = heldHandler();
    const firstDelivery = payments.processWebhookEvent(e);
    await first.running;

    let secondSettled = false;
    const secondDelivery = payments.processWebhookEvent(e).then(() => (secondSettled = true));
    await new Promise((resolve) => setTimeout(resolve, 400));
    // Still waiting on the first delivery's uncommitted claim, which no one else can see yet.
    expect(secondSettled).toBe(false);
    expect(await claimCount(e)).toBe(0);

    first.release();
    await Promise.all([firstDelivery, secondDelivery]);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(await claimCount(e)).toBe(1);
  });

  it('lets a waiting delivery take over when the first one fails', async () => {
    const e = event('takeover');
    let fail!: (err: Error) => void;
    let started!: () => void;
    const running = new Promise<void>((resolve) => (started = resolve));
    handler.mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          fail = reject;
          started();
        }),
    );
    const firstDelivery = payments.processWebhookEvent(e).catch((err: Error) => err);
    await running;
    const secondDelivery = payments.processWebhookEvent(e);

    await new Promise((resolve) => setTimeout(resolve, 200));
    fail(new Error('first delivery crashed'));

    expect(await firstDelivery).toBeInstanceOf(Error);
    await secondDelivery;
    expect(handler).toHaveBeenCalledTimes(2);
    expect(await claimCount(e)).toBe(1);
  });

  it('fails fast instead of hanging behind a delivery that never ends', async () => {
    const e = event('stuck');
    const first = heldHandler();
    const firstDelivery = payments.processWebhookEvent(e);
    await first.running;

    const startedAt = Date.now();
    await expect(payments.processWebhookEvent(e)).rejects.toThrow(/lock timeout/i);
    expect(Date.now() - startedAt).toBeLessThan(9000);
    expect(handler).toHaveBeenCalledTimes(1);

    first.release();
    await firstDelivery;
    expect(await claimCount(e)).toBe(1);
  }, 20000);
});
