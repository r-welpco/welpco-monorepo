import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AccountDeletionService } from './account-deletion.service';

/** Erases deleted accounts once their wait is over. Safe to run more than once. */
@Injectable()
export class AccountDeletionScheduler {
  private readonly logger = new Logger(AccountDeletionScheduler.name);
  private running = false;

  constructor(private readonly accountDeletion: AccountDeletionService) {}

  @Cron('50 * * * *')
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { erased, failed } = await this.accountDeletion.eraseDue();
      if (erased > 0) this.logger.log(`Account deletion: ${erased} erased`);
      if (failed > 0) this.logger.warn(`Account deletion: ${failed} could not be erased`);
    } catch (error) {
      this.logger.error(`Account deletion run failed: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
