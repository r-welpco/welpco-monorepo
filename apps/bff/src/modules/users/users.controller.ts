import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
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

@ApiTags('Users')
@Controller('users')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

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
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Deactivate current account' })
  @ApiResponse({ status: 200, description: 'Account deactivated successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async deactivateCurrentUser(@CurrentUser() user: CurrentUserData) {
    await this.usersService.deactivateAccount(user.userId);
    return { message: 'Account deactivated successfully' };
  }
}
