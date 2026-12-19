import { BookingRescheduleService } from './booking-reschedule.service';
import { Controller, HttpCode, Logger, NotFoundException, OnModuleInit, Post, ServiceUnavailableException, UnauthorizedException, Headers } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Cron } from '@nestjs/schedule';
import { timingSafeEqual } from 'node:crypto';
import { BookingService } from './booking.service';

@ApiExcludeController()
@Controller('internal')
export class RequestExpiryController implements OnModuleInit {
  constructor(private readonly bookings: BookingService, private readonly moves: BookingRescheduleService) {}

  onModuleInit() {
    if (process.env.VERCEL && !process.env.CRON_SECRET) {
      new Logger(RequestExpiryController.name).warn(
        'CRON_SECRET is not set: direct requests get no deadline and time-change proposals never expire.',
      );
    }
  }

  @Cron('*/5 * * * *', { disabled: !!process.env.VERCEL || process.env.NODE_ENV === 'test' })
  async localSweep() {
    await this.run();
  }

  // One failing step must not stop the other.
  private async run() {
    const step = async (name: string, work: () => Promise<number>) => {
      try {
        return await work();
      } catch (error) {
        new Logger(RequestExpiryController.name).error(`${name} failed: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      }
    };
    const expired = await step('Request expiry', () => this.bookings.expireDueRequests());
    const proposals = await step('Time-change expiry', () => this.moves.expire());
    if (expired === null || proposals === null) {
      throw new ServiceUnavailableException('Booking expiration sweep incomplete');
    }
    return { expired, proposals };
  }

  @Post('expire-direct-requests')
  @HttpCode(200)
  async sweep(@Headers('authorization') authorization?: string) {
    const secret = process.env.CRON_SECRET;
    if (!secret) throw new NotFoundException();
    const expected = Buffer.from('Bearer ' + secret);
    const actual = Buffer.from(authorization ?? '');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new UnauthorizedException();
    return this.run();
  }
}
