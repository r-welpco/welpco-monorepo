import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/auth/guards/jwt-auth.guard';
import { CurrentUser, CurrentUserData } from '../../common/auth/decorators/current-user.decorator';
import { PushNotificationService } from '../../domains/notification/push/push-notification.service';
import { RegisterPushDeviceDto, UnregisterPushDeviceDto } from './dto';

/** Mobile app installs that receive pushes (docs/mobile-phase-4-plan.md, P-D2). */
@ApiTags('Notifications')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('devices')
export class DevicesController {
  constructor(private readonly push: PushNotificationService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Register this device for push (idempotent; moves the token to the caller)' })
  @ApiResponse({ status: 204 })
  async register(@CurrentUser() user: CurrentUserData, @Body() dto: RegisterPushDeviceDto): Promise<void> {
    await this.push.registerDevice(user.userId, dto);
  }

  @Post('unregister')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop pushes to this device (call before signing out)' })
  @ApiResponse({ status: 204 })
  async unregister(@CurrentUser() user: CurrentUserData, @Body() dto: UnregisterPushDeviceDto): Promise<void> {
    await this.push.unregisterDevice(user.userId, dto.token);
  }
}
