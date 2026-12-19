import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiQuery } from '@nestjs/swagger';
import { ServiceDiscoveryService } from './service-discovery.service';
import { ProfileViewsService } from '../profile-management/sharing/profile-views.service';
import { RecordProfileViewDto } from '../profile-management/sharing/dto';
import { SearchServicesQueryDto } from './dto/search-services-query.dto';
import { SearchServicesResponseDto } from './dto/search-result-item.dto';
import { PublicWelperProfileDto } from './dto/public-welper-profile.dto';
import { ReviewService } from '../review/review.service';
import { RateLimit } from '../user-management/auth/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../user-management/auth/guards/rate-limit.guard';

/** Reviews shown on a public profile: no booking or reviewer ids. */
const PUBLIC_REVIEWS_MAX_LIMIT = 50;

@ApiTags('Service Discovery')
@Controller('search')
export class ServiceDiscoveryController {
  constructor(
    private readonly serviceDiscoveryService: ServiceDiscoveryService,
    private readonly profileViewsService: ProfileViewsService,
    private readonly reviewService: ReviewService,
  ) {}

  @Get('services')
  @ApiOperation({ summary: 'Search for services and Welpers' })
  @ApiResponse({
    status: 200,
    description: 'Paginated search results',
    type: SearchServicesResponseDto,
  })
  async searchServices(@Query() query: SearchServicesQueryDto) {
    return this.serviceDiscoveryService.searchServices(query);
  }

  @Get('categories')
  @ApiOperation({ summary: 'List categories for browsing' })
  @ApiQuery({
    name: 'includeCounts',
    required: false,
    type: Boolean,
    description: 'Include welper/service counts per category (Phase 2)',
  })
  @ApiResponse({ status: 200, description: 'Categories list' })
  async getCategories(@Query('includeCounts') includeCounts?: string) {
    const include = includeCounts === 'true';
    return this.serviceDiscoveryService.getCategories(include);
  }

  /**
   * SHARE-002: vanity-handle resolve for `welpco.com/w/{handle}`. Declared
   * BEFORE `welpers/:welperId` so "by-handle" isn't consumed as a welper id.
   * Public — this controller carries no auth guard by design.
   */
  @Header('Cache-Control', 'no-store')
  @Get('welpers/by-handle/:handle')
  @ApiOperation({ summary: 'Get public Welper profile by vanity handle' })
  @ApiParam({ name: 'handle', description: 'Vanity handle (lowercase)' })
  @ApiResponse({
    status: 200,
    description: 'Public Welper profile with service offerings (same payload as by-id)',
    type: PublicWelperProfileDto,
  })
  @ApiResponse({ status: 404, description: 'Handle unknown, or profile not public' })
  async getPublicWelperProfileByHandle(@Param('handle') handle: string) {
    return this.serviceDiscoveryService.getPublicWelperProfileByHandle(handle);
  }

  @Header('Cache-Control', 'no-store')
  @Get('welpers/:welperId')
  @ApiOperation({ summary: 'Get public Welper profile with offerings' })
  @ApiParam({ name: 'welperId', description: 'Welper user ID' })
  @ApiResponse({
    status: 200,
    description: 'Public Welper profile with service offerings',
    type: PublicWelperProfileDto,
  })
  @ApiResponse({ status: 404, description: 'Welper profile not found or not public' })
  async getPublicWelperProfile(@Param('welperId', ParseUUIDPipe) welperId: string) {
    return this.serviceDiscoveryService.getPublicWelperProfile(welperId);
  }

  /**
   * Reviews for a public profile, readable without an account (guest
   * browsing in the mobile app). 404 when the profile isn't public, and the
   * items carry no booking or reviewer ids.
   */
  @Header('Cache-Control', 'no-store')
  @Get('welpers/:welperId/reviews')
  @ApiOperation({ summary: 'List reviews for a public Welper profile' })
  @ApiParam({ name: 'welperId', description: 'Welper user ID' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Paginated reviews' })
  @ApiResponse({ status: 404, description: 'Welper profile not found or not public' })
  async getPublicWelperReviews(
    @Param('welperId', ParseUUIDPipe) welperId: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    await this.serviceDiscoveryService.getPublicWelperProfile(welperId);
    const result = await this.reviewService.getReviewsForWelper(
      welperId,
      page,
      Math.min(limit, PUBLIC_REVIEWS_MAX_LIMIT),
    );
    return {
      ...result,
      data: result.data.map((review) => ({
        id: review.id,
        reviewerType: review.reviewerType,
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt,
      })),
    };
  }

  /**
   * SHARE-005: fire-and-forget public view ping. ALWAYS answers 204 — even
   * for unknown welper ids — so it can't be used to enumerate welpers. No
   * IP/UA is stored; `src` is whitelisted server-side. Rate limited per
   * caller address; views of profiles that are not public are not counted.
   */
  @Post('welpers/:welperId/view')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(RateLimitGuard)
  @RateLimit({ ttl: 60, limit: 30, keyGenerator: (req) => `profile-view:${req.ip ?? 'unknown'}` })
  @ApiOperation({ summary: 'Record a public profile view (fire-and-forget, no PII)' })
  @ApiParam({ name: 'welperId', description: 'Welper user ID' })
  @ApiResponse({ status: 204, description: 'Always — including for unknown welpers' })
  async recordProfileView(
    @Param('welperId', ParseUUIDPipe) welperId: string,
    @Body() dto: RecordProfileViewDto,
  ): Promise<void> {
    await this.profileViewsService.recordView(welperId, dto?.src);
  }
}
