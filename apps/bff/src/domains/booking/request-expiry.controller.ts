import { BookingRescheduleService } from './booking-reschedule.service';
import { Controller, HttpCode, NotFoundException, Post, UnauthorizedException, Headers } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Cron } from '@nestjs/schedule';
import { timingSafeEqual } from 'node:crypto';
import { BookingService } from './booking.service';

@ApiExcludeController()
@Controller('internal')
export class RequestExpiryController {
  constructor(private readonly bookings: BookingService, private readonly moves: BookingRescheduleService) {}

  @Cron('*/5 * * * *', { disabled: !!process.env.VERCEL || process.env.NODE_ENV === 'test' })
  async localSweep() {
    await this.bookings.expireDueRequests();
    await this.moves.expire();
  }

  @Post('expire-direct-requests')
  @HttpCode(200)
  async sweep(@Headers('authorization') authorization?: string) {
    const secret = process.env.CRON_SECRET;
    if (!secret) throw new NotFoundException();
    const expected = Buffer.from('Bearer ' + secret);
    const actual = Buffer.from(authorization ?? '');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new UnauthorizedException();
    return { expired: await this.bookings.expireDueRequests(), proposals: await this.moves.expire() };
  }
}
