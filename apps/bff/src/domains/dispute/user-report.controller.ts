import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/auth';
import { CurrentUser, CurrentUserData } from '../../common/auth/decorators/current-user.decorator';
import { RateLimitGuard } from '../user-management/auth/guards/rate-limit.guard';
import { RateLimit } from '../user-management/auth/decorators/rate-limit.decorator';
import { UserBlockService } from '../user-management/users/user-block.service';
import { SupportTicketService } from './support-ticket.service';
import { ReportUserDto } from './dto/report-user.dto';

@ApiTags('Users')
@Controller('users')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
export class UserReportController {
  constructor(
    private readonly supportTicketService: SupportTicketService,
    private readonly userBlockService: UserBlockService,
  ) {}

  @Post(':id/report')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ttl: 3600, limit: 5, keyGenerator: (req) => `user-report:${req.user?.userId || req.ip}` })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Report a person to Welpco',
    description:
      'Opens a high-priority support ticket for the admins. Nothing happens to the reported account automatically. `alsoBlock` blocks the person in the same call.',
  })
  @ApiParam({ name: 'id', description: 'User id of the person reported' })
  @ApiResponse({ status: 201, description: 'Report recorded' })
  @ApiResponse({ status: 400, description: 'Own account, or the booking is not between the two people' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({ status: 429, description: 'Too many reports' })
  async report(
    @CurrentUser() user: CurrentUserData,
    @Param('id', new ParseUUIDPipe()) reportedUserId: string,
    @Body() dto: ReportUserDto,
  ): Promise<{ ticketId: string; blocked: boolean }> {
    await this.userBlockService.assertCanTarget(user.userId, reportedUserId);
    const ticket = await this.supportTicketService.createUserReport(user.userId, reportedUserId, dto);
    if (dto.alsoBlock) {
      await this.userBlockService.block(user.userId, reportedUserId);
    }
    return { ticketId: ticket.id, blocked: dto.alsoBlock === true };
  }
}
