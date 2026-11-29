import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  Res,
  DefaultValuePipe,
  ParseBoolPipe,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam, ApiQuery } from '@nestjs/swagger';
import {
  AdminService,
  ADMIN_WELPER_DISTRIBUTION_SCOPES,
  type AdminWelperDistributionScope,
} from './admin.service';
import {
  AdminWebAnalyticsReportService,
  WEB_ANALYTICS_ENVIRONMENTS,
  type WebAnalyticsEnvironmentFilter,
} from './admin-web-analytics-report.service';
import {
  AdminResendEmailsReportService,
  RESEND_EMAIL_LAST_EVENTS,
  type ResendEmailLastEvent,
} from './admin-resend-emails-report.service';
import { JwtAuthGuard, RolesGuard, Roles } from '../../../common/auth';
import { AccountType, AccountStatus, UserAccount } from '../entities/user-account.entity';
import { BackgroundCheckStatus } from '../entities/verification-status.entity';
import { CurrentUser, CurrentUserData } from '../../../common/auth/decorators/current-user.decorator';
import { AdminAuditService } from './admin-audit.service';
import { CreatePromoDto, UpdatePromoDto } from '../../promotions/promo.dto';
import { PromotionsService } from '../../promotions/promotions.service';
import { AdminWelperAnnualReportService } from './admin-welper-annual-report.service';
import { AdminOperationsReportsService } from './admin-operations-reports.service';

function sanitizeAdminUser(user: UserAccount): Omit<UserAccount, 'passwordHash'> {
  const { passwordHash: _passwordHash, ...safe } = user;
  return safe;
}

function parseOptionalBoolean(value?: string): boolean | undefined {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return undefined;
}
@ApiTags('Admin')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
@Roles(AccountType.ADMIN)
export class AdminReportsController {
  constructor(
    private readonly adminWelperAnnualReportService: AdminWelperAnnualReportService,
    private readonly adminOperationsReportsService: AdminOperationsReportsService,
    private readonly adminService: AdminService,
    private readonly adminWebAnalyticsReportService: AdminWebAnalyticsReportService,
    private readonly adminResendEmailsReportService: AdminResendEmailsReportService,
    private readonly adminAuditService: AdminAuditService,
    private readonly promotionsService: PromotionsService,
  ) {}

  @Get('reports/operations/:report')
  @ApiOperation({
    summary: 'Operational report: revenue, booking-funnel, welper-onboarding, welper-reliability or supply-demand',
  })
  async getOperationsReport(
    @CurrentUser() actor: CurrentUserData,
    @Param('report') report: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('groupBy') groupBy?: string,
  ) {
    const result = await this.adminOperationsReportsService.get(report, { from, to, groupBy });
    // These two list named people, so opening them is recorded.
    if (report === 'welper-onboarding' || report === 'welper-reliability') {
      await this.adminAuditService.record(actor.userId, 'admin.report.operations.view', {
        report,
        from: result.from,
        to: result.to,
      });
    }
    return result;
  }

  @Get('reports/welper-annual/export')
  @ApiOperation({ summary: 'Export annual Welper records for accounting review (not a T4A)' })
  async exportWelperAnnualReport(
    @CurrentUser() actor: CurrentUserData,
    @Res() res: Response,
    @Query('year') year?: string,
    @Query('activeOnly', new DefaultValuePipe(false), ParseBoolPipe) activeOnly = false,
  ) {
    const report = await this.adminWelperAnnualReportService.export(year, activeOnly);
    await this.adminAuditService.record(actor.userId, 'admin.report.welper_annual.export', {
      year: report.year, activeOnly, welperCount: report.welperCount, bookingCount: report.bookingCount,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="welpco-welper-annual-${report.year}.xlsx"`);
    res.send(report.buffer);
  }

  @Post('promo-codes')
  async createPromoCode(@CurrentUser() actor: CurrentUserData, @Body() dto: CreatePromoDto) {
    const promo = await this.promotionsService.create(dto);
    await this.adminAuditService.record(actor.userId, 'admin.promo.create', { promoId: promo.id, code: promo.code, percentage: promo.percentage, usageType: promo.usageType, active: promo.active, expiresAt: promo.expiresAt });
    return promo;
  }

  @Patch('promo-codes/:id')
  async updatePromoCode(@CurrentUser() actor: CurrentUserData, @Param('id') id: string, @Body() dto: UpdatePromoDto) {
    const promo = await this.promotionsService.update(id, dto);
    await this.adminAuditService.record(actor.userId, 'admin.promo.update', { promoId: id, ...dto });
    return promo;
  }

  @Get('reports/emails')
  @ApiOperation({
    summary: 'List recent transactional emails from Resend with delivery stats',
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({
    name: 'after',
    required: false,
    description: 'Cursor id for next page (Resend pagination)',
  })
  @ApiQuery({
    name: 'before',
    required: false,
    description: 'Cursor id for previous page (Resend pagination)',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    description: 'Filter current page by recipient substring (case-insensitive)',
  })
  @ApiQuery({
    name: 'lastEvent',
    required: false,
    enum: RESEND_EMAIL_LAST_EVENTS,
  })
  @ApiResponse({
    status: 200,
    description: 'Paginated sent emails plus stats from the latest 100 sends',
  })
  @ApiResponse({
    status: 503,
    description: 'RESEND_API_KEY missing or Resend unreachable',
  })
  async getResendEmailsReport(
    @Query('limit') limitRaw?: string,
    @Query('after') after?: string,
    @Query('before') before?: string,
    @Query('to') to?: string,
    @Query('lastEvent') lastEvent?: string,
  ) {
    const parsedLimit =
      limitRaw != null && limitRaw.trim() !== ''
        ? Number.parseInt(limitRaw, 10)
        : undefined;
    const resolvedLastEvent = RESEND_EMAIL_LAST_EVENTS.includes(
      lastEvent as ResendEmailLastEvent,
    )
      ? (lastEvent as ResendEmailLastEvent)
      : undefined;

    return this.adminResendEmailsReportService.getEmailsReport({
      limit: parsedLimit,
      after: after?.trim() || undefined,
      before: before?.trim() || undefined,
      to: to?.trim() || undefined,
      lastEvent: resolvedLastEvent,
    });
  }

  @Get('reports/emails/:id')
  @ApiOperation({
    summary: 'Retrieve a sent Resend email including HTML for preview',
  })
  @ApiParam({ name: 'id', description: 'Resend email id' })
  @ApiResponse({ status: 200, description: 'Email detail with html/text body' })
  @ApiResponse({ status: 404, description: 'Email not found in Resend' })
  @ApiResponse({
    status: 503,
    description: 'RESEND_API_KEY missing or Resend unreachable',
  })
  async getResendEmailDetail(@Param('id') id: string) {
    return this.adminResendEmailsReportService.getEmailDetail(id);
  }

  @Get('reports/web-analytics')
  @ApiOperation({
    summary: 'Marketing web analytics report from Vercel Web Analytics',
  })
  @ApiQuery({
    name: 'since',
    required: false,
    description: 'Start date (YYYY-MM-DD). Defaults to 6 days before until.',
  })
  @ApiQuery({
    name: 'until',
    required: false,
    description: 'End date (YYYY-MM-DD). Defaults to today (UTC).',
  })
  @ApiQuery({
    name: 'environment',
    required: false,
    enum: WEB_ANALYTICS_ENVIRONMENTS,
    description: 'Deployment environment filter. Defaults to production.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Visitors/pageviews summary, daily trend, and top pages/referrers/countries/devices',
  })
  @ApiResponse({
    status: 503,
    description: 'Vercel Web Analytics is not configured or unreachable',
  })
  async getWebAnalyticsReport(
    @Query('since') since?: string,
    @Query('until') until?: string,
    @Query('environment') environment?: string,
  ) {
    const resolvedEnvironment = WEB_ANALYTICS_ENVIRONMENTS.includes(
      environment as WebAnalyticsEnvironmentFilter,
    )
      ? (environment as WebAnalyticsEnvironmentFilter)
      : undefined;

    return this.adminWebAnalyticsReportService.getWebAnalyticsReport({
      since: since?.trim() || undefined,
      until: until?.trim() || undefined,
      environment: resolvedEnvironment,
    });
  }

  @Get('reports/welper-distribution')
  @ApiOperation({ summary: 'Aggregate welper distribution by service area' })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: ADMIN_WELPER_DISTRIBUTION_SCOPES,
  })
  @ApiQuery({ name: 'status', enum: AccountStatus, required: false })
  @ApiQuery({ name: 'signupCompleted', type: Boolean, required: false })
  @ApiQuery({ name: 'emailVerified', type: Boolean, required: false })
  @ApiQuery({
    name: 'backgroundCheckStatus',
    enum: BackgroundCheckStatus,
    required: false,
  })
  @ApiQuery({ name: 'serviceCategoryId', required: false })
  @ApiQuery({ name: 'serviceSubcategoryId', required: false })
  @ApiQuery({ name: 'provinceCode', required: false })
  @ApiQuery({ name: 'city', required: false })
  @ApiResponse({
    status: 200,
    description: 'Welper distribution summary and aggregate area buckets',
  })
  async getWelperDistributionReport(
    @Query('scope') scope?: string,
    @Query('status') status?: AccountStatus,
    @Query('signupCompleted') signupCompleted?: string,
    @Query('emailVerified') emailVerified?: string,
    @Query('backgroundCheckStatus')
    backgroundCheckStatus?: BackgroundCheckStatus,
    @Query('serviceCategoryId') serviceCategoryId?: string,
    @Query('serviceSubcategoryId') serviceSubcategoryId?: string,
    @Query('provinceCode') provinceCode?: string,
    @Query('city') city?: string,
  ) {
    const resolvedScope = ADMIN_WELPER_DISTRIBUTION_SCOPES.includes(
      scope as AdminWelperDistributionScope,
    )
      ? (scope as AdminWelperDistributionScope)
      : undefined;
    const resolvedStatus =
      status && Object.values(AccountStatus).includes(status) ? status : undefined;
    const resolvedBackgroundCheckStatus =
      backgroundCheckStatus &&
      Object.values(BackgroundCheckStatus).includes(backgroundCheckStatus)
        ? backgroundCheckStatus
        : undefined;

    return this.adminService.getWelperDistributionReport({
      scope: resolvedScope,
      status: resolvedStatus,
      signupCompleted: parseOptionalBoolean(signupCompleted),
      emailVerified: parseOptionalBoolean(emailVerified),
      backgroundCheckStatus: resolvedBackgroundCheckStatus,
      serviceCategoryId: serviceCategoryId?.trim() || undefined,
      serviceSubcategoryId: serviceSubcategoryId?.trim() || undefined,
      provinceCode: provinceCode?.trim() || undefined,
      city: city?.trim() || undefined,
    });
  }
}
