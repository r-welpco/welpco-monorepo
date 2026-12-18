import { Controller, Delete, Get, Header, Post, Query, UseGuards } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { CurrentUser, JwtAuthGuard, Roles, RolesGuard, SignupCompletedGuard } from '../../common/auth';
import { CalendarSubscriptionService } from './calendar-subscription.service';

const manage = UseGuards(JwtAuthGuard, SignupCompletedGuard, RolesGuard);
const noCache = Header('Cache-Control', 'private, no-store');

@ApiTags('Calendar')
@Controller('calendar')
@Roles('customer', 'welper')
export class CalendarSubscriptionController {
  constructor(private readonly subscriptions: CalendarSubscriptionService) {}

  @Get('subscription')
  @manage
  @noCache
  get(@CurrentUser() user: { userId: string }) {
    return this.subscriptions.get(user.userId);
  }

  @Post('subscription')
  @manage
  @noCache
  enable(@CurrentUser() user: { userId: string }) {
    return this.subscriptions.enable(user.userId);
  }

  @Delete('subscription')
  @manage
  @noCache
  revoke(@CurrentUser() user: { userId: string }) {
    return this.subscriptions.revoke(user.userId);
  }

  // Calendar readers cannot send a session. Query values are redacted in our HTTP logs.
  @Get('visits.ics')
  @ApiExcludeEndpoint()
  @noCache
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  feed(@Query('key') key: unknown) {
    return this.subscriptions.feed(key);
  }
}
