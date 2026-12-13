import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../../common/auth/guards/jwt-auth.guard';
import { CurrentUser, CurrentUserData } from '../../common/auth/decorators/current-user.decorator';
import { EmailVerifiedGuard } from '../../common/guards/email-verified.guard';
import { RateLimitGuard } from '../../domains/user-management/auth/guards/rate-limit.guard';
import { RateLimit } from '../../domains/user-management/auth/decorators/rate-limit.decorator';
import {
  ConfirmEmailChangeDto,
  UpdateUserDto,
} from '../../domains/user-management/users/dto/update-user.dto';
import { UserResponseDto } from '../../domains/user-management/users/dto/user-response.dto';
import { BlockedUser, UserBlockService } from '../../domains/user-management/users/user-block.service';

@ApiTags('Users')
@Controller('users')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly userBlockService: UserBlockService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user' })
  @ApiResponse({ status: 200, description: 'User retrieved successfully', type: UserResponseDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getCurrentUser(@CurrentUser() user: CurrentUserData): Promise<UserResponseDto> {
    return this.usersService.findById(user.userId);
  }

  @Put('me')
  @UseGuards(EmailVerifiedGuard, RateLimitGuard)
  // Each request sends two emails and is a guess at the current password.
  @RateLimit({ ttl: 900, limit: 5, keyGenerator: (req) => `email-change:${req.user?.userId || req.ip}` })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request an email change',
    description:
      'Needs the current password. The account keeps its current address; a code is sent to the new one and `POST /users/me/email/confirm` applies the change.',
  })
  @ApiResponse({ status: 200, description: 'Code sent to the new address; the account is unchanged', type: UserResponseDto })
  @ApiResponse({ status: 400, description: 'Current password is incorrect' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Email not verified, or email already in use' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  async updateCurrentUser(
    @CurrentUser() user: CurrentUserData,
    @Body() updateDto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.updateAccount(user.userId, updateDto);
  }

  @Post('me/email/confirm')
  @UseGuards(RateLimitGuard)
  // Five tries per 15 minutes keeps the 6-digit code out of guessing reach.
  @RateLimit({ ttl: 900, limit: 5, keyGenerator: (req) => `email-change-confirm:${req.user?.userId || req.ip}` })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm an email change with the code sent to the new address' })
  @ApiResponse({ status: 200, description: 'Email changed', type: UserResponseDto })
  @ApiResponse({ status: 400, description: 'No change pending, or the code is wrong or expired' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Email already in use' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  async confirmEmailChange(
    @CurrentUser() user: CurrentUserData,
    @Body() dto: ConfirmEmailChangeDto,
  ): Promise<UserResponseDto> {
    return this.usersService.confirmEmailChange(user.userId, dto.code);
  }

  @Delete('me')
  @RateLimit({ ttl: 900, limit: 5, keyGenerator: (req) => `account-delete:${req.user?.userId || req.ip}` })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete the current account',
    description:
      'Deactivates the account at once and erases its personal data 30 days later. Refused while bookings, payments, payouts or disputes are open.',
  })
  @ApiResponse({ status: 200, description: 'Account deactivated; personal data is erased on `eraseAfter`' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 409, description: 'Open business in the way; `blockers` lists what' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  async deleteCurrentUser(@CurrentUser() user: CurrentUserData) {
    const eraseAfter = await this.usersService.deleteAccount(user.userId);
    return { message: 'Account deactivated successfully', eraseAfter: eraseAfter.toISOString() };
  }

  @Get('me/blocks')
  @ApiOperation({ summary: 'People the current user has blocked' })
  @ApiResponse({ status: 200, description: 'Blocked people, newest first' })
  async listBlocks(@CurrentUser() user: CurrentUserData): Promise<BlockedUser[]> {
    return this.userBlockService.listMine(user.userId);
  }

  @Post(':id/block')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Block a person',
    description:
      'Closes contact both ways: no new booking, job application or chat message between the two. Existing bookings are not cancelled. The other person is not told.',
  })
  @ApiResponse({ status: 204, description: 'Blocked (also when already blocked)' })
  @ApiResponse({ status: 400, description: 'Own account' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async block(
    @CurrentUser() user: CurrentUserData,
    @Param('id', new ParseUUIDPipe()) otherUserId: string,
  ): Promise<void> {
    await this.userBlockService.block(user.userId, otherUserId);
  }

  @Delete(':id/block')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unblock a person' })
  @ApiResponse({ status: 204, description: 'Unblocked (also when not blocked)' })
  async unblock(
    @CurrentUser() user: CurrentUserData,
    @Param('id', new ParseUUIDPipe()) otherUserId: string,
  ): Promise<void> {
    await this.userBlockService.unblock(user.userId, otherUserId);
  }
}
