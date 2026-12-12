import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
  SignupCompletedGuard,
  customerWelperRoleForAuthUser,
} from '../../common/auth';
import { EmailVerifiedGuard } from '../../common/guards/email-verified.guard';
import { BookingSeriesService } from './booking-series.service';
import { AcceptBookingSeriesDto, CreateBookingSeriesDto, StopBookingSeriesDto } from './dto/booking-series.dto';

interface AuthUser {
  userId: string;
  email: string;
  accountType: string;
  effectiveRole?: string;
}

@ApiTags('Recurring bookings')
@Controller('booking-series')
@UseGuards(JwtAuthGuard, SignupCompletedGuard)
@ApiBearerAuth('JWT-auth')
export class BookingSeriesController {
  constructor(private readonly seriesService: BookingSeriesService) {}

  @Post()
  @UseGuards(RolesGuard, EmailVerifiedGuard)
  @Roles('customer')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Request a booking that repeats every week or every two weeks' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateBookingSeriesDto) {
    return this.seriesService.create(user.userId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'A recurring booking and its coming visits' })
  @ApiParam({ name: 'id', description: 'Series ID' })
  async getById(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.seriesService.getForUser(id, user.userId);
  }

  @Post(':id/accept')
  @UseGuards(RolesGuard, EmailVerifiedGuard)
  @Roles('welper')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Welper accepts the series, optionally leaving some dates out' })
  async accept(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptBookingSeriesDto,
  ) {
    return this.seriesService.accept(id, user.userId, customerWelperRoleForAuthUser(user), dto.excludedDates);
  }

  @Post(':id/stop')
  @UseGuards(EmailVerifiedGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Customer or Welper ends the series' })
  async stop(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StopBookingSeriesDto,
  ) {
    return this.seriesService.stop(id, user.userId, customerWelperRoleForAuthUser(user), dto.reason);
  }

  @Post(':id/confirm')
  @UseGuards(RolesGuard, EmailVerifiedGuard)
  @Roles('customer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Customer keeps the series going for another three months' })
  async confirm(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.seriesService.confirm(id, user.userId);
  }
}
