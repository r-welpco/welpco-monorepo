import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PaymentService } from './payment.service';

/**
 * Deferred booking authorization and stale Stripe reconciliation.
 */
@Injectable()
export class PaymentCaptureScheduler {
  private readonly logger = new Logger(PaymentCaptureScheduler.name);

  constructor(private readonly paymentService: PaymentService) {}

  @Cron('*/15 * * * *')
  async runPaymentOperations(): Promise<void> {
    // Each step is independent: one that fails must not skip the others until the next run.
    const steps: Array<[string, () => Promise<unknown>]> = [
      ['deferred authorizations', () => this.paymentService.processDeferredAuthorizations()],
      ['expired authorizations', () => this.paymentService.cancelExpiredAuthorizationBookings()],
      ['stale payment rows', () => this.paymentService.reconcileStalePaymentRows()],
      ['completed service receipts', () => this.paymentService.reconcileCompletedServiceReceipts()],
      ['pending tax transactions', () => this.paymentService.retryPendingTaxTransactions()],
    ];
    for (const [name, run] of steps) {
      try {
        await run();
      } catch (e) {
        this.logger.warn(`payment operations scheduler, ${name}: ${(e as Error).message}`);
      }
    }
  }
}
