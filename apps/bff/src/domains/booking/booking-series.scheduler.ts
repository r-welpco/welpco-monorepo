import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BookingSeriesService } from './booking-series.service';

/** Keeps every recurring booking four weeks ahead. Safe to run more than once. */
@Injectable()
export class BookingSeriesScheduler {
  private readonly logger = new Logger(BookingSeriesScheduler.name);
  private running = false;

  constructor(private readonly seriesService: BookingSeriesService) {}

  @Cron('20 * * * *')
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { checked, failed } = await this.seriesService.reconcileAll();
      if (failed > 0) this.logger.warn(`Recurring bookings: ${failed} of ${checked} could not be updated`);
    } catch (error) {
      this.logger.error(`Recurring bookings upkeep failed: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
