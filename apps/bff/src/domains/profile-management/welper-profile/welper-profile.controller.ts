import {
  Controller,
  Get,
  Put,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { WelperProfileService } from './welper-profile.service';
import { UpdateWelperProfileDto } from './dto/update-welper-profile.dto';
import { WelperProfileResponseDto } from './dto/welper-profile-response.dto';
import { CalendarPaletteDto } from './dto/calendar-palette.dto';
import { CurrentUser, JwtAuthGuard, Roles, RolesGuard } from '../../../common/auth';
import { ProfileVisibility } from '../entities/profile-visibility.enum';
import { SignupOrchestratorService } from '../../user-management/auth/signup-orchestrator.service';

@ApiTags('Welper Profile')
@Controller('profiles/welper')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class WelperProfileController {
  private readonly logger = new Logger(WelperProfileController.name);

  constructor(
    private readonly welperProfileService: WelperProfileService,
    private readonly moduleRef: ModuleRef,
  ) {}

  @Get('me/calendar-palette')
  @UseGuards(RolesGuard)
  @Roles('welper')
  getCalendarPalette(@CurrentUser() user: { userId: string }) {
    return this.welperProfileService.getCalendarPalette(user.userId);
  }

  @Put('me/calendar-palette')
  @UseGuards(RolesGuard)
  @Roles('welper')
  setCalendarPalette(@CurrentUser() user: { userId: string }, @Body() dto: CalendarPaletteDto) {
    return this.welperProfileService.setCalendarPalette(user.userId, dto.palette);
  }

  @Put(':welperId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update Welper profile' })
  @ApiParam({ name: 'welperId', description: 'Welper ID' })
  @ApiResponse({
    status: 200,
    description: 'Welper profile updated successfully',
    type: WelperProfileResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Welper profile not found' })
  @ApiResponse({ status: 403, description: 'Forbidden - not your profile' })
  async updateWelperProfile(
    @Param('welperId') welperId: string,
    @Body() updateDto: UpdateWelperProfileDto,
    @CurrentUser() user: { userId: string },
  ) {
    const updated = await this.welperProfileService.update(welperId, updateDto, user.userId);
    if (updateDto.profileVisibility !== ProfileVisibility.PUBLIC) return updated;
    // The owner lifted their opt-out. Publish only if setup and guardian approval allow it.
    // Resolved lazily: the auth module already depends on this one.
    try {
      await this.moduleRef
        .get(SignupOrchestratorService, { strict: false })
        .refreshWelperDiscoverability(user.userId);
      return await this.welperProfileService.findByWelperId(welperId);
    } catch (error) {
      this.logger.warn(`Visibility refresh failed for welper ${welperId}: ${error instanceof Error ? error.message : String(error)}`);
      return updated;
    }
  }

  @Put(':welperId/onboarding-complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark onboarding as complete' })
  @ApiParam({ name: 'welperId', description: 'Welper ID' })
  @ApiResponse({
    status: 200,
    description: 'Onboarding marked as complete',
    type: WelperProfileResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Welper profile not found' })
  @ApiResponse({ status: 403, description: 'Forbidden - not your profile' })
  async markOnboardingComplete(
    @Param('welperId') welperId: string,
    @CurrentUser() user: { userId: string },
  ) {
    return this.welperProfileService.markOnboardingComplete(
      welperId,
      user.userId,
    );
  }
}

