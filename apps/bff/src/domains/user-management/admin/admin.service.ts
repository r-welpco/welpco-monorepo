import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, SelectQueryBuilder } from 'typeorm';
import { UserAccount, AccountType, AccountStatus } from '../entities/user-account.entity';
import { VerificationStatus, BackgroundCheckStatus } from '../entities/verification-status.entity';
import { CustomerProfile } from '../../profile-management/entities/customer-profile.entity';
import { WelperProfile } from '../../profile-management/entities/welper-profile.entity';
import { ServiceOffering } from '../../profile-management/entities/service-offering.entity';
import { ProfileCompletionStatus } from '../../profile-management/entities/profile-completion-status.enum';
import { ProfileVisibility } from '../../profile-management/entities/profile-visibility.enum';
import { Review } from '../../review/entities/review.entity';
import { ReviewerType } from '../../review/entities/reviewer-type.enum';
import { Notification } from '../../notification/entities/notification.entity';
import { ReferralCode } from '../entities/referral-code.entity';
import { Referral } from '../entities/referral.entity';
import * as bcrypt from 'bcrypt';
import { AdminAuditLog } from './admin-audit-log.entity';
import { UsersService } from '../users/users.service';
import { EventPublisherService } from '../events/event-publisher.service';
import { UpdateUserAccountStatusDto } from './dto/update-user-account-status.dto';
import { BackgroundCheckService } from '../../safety-verification/background-check.service';
import {
  BackgroundCheckOrder,
  BackgroundCheckPaymentStatus,
} from '../../safety-verification/entities/background-check-order.entity';
import {
  SignupOrchestratorService,
  type SignupFilledData,
  type SignupState,
} from '../auth/signup-orchestrator.service';
import { PayoutMethodChoice } from '../../profile-management/entities/payout-method-choice.enum';

export type AdminUserListRow = UserAccount & {
  backgroundCheckPaid: boolean | null;
  backgroundCheckStatus: string | null;
  signupStepsCompleted: number | null;
  signupStepsRequired: number | null;
  profilePhotoUrl: string | null;
  displayName: string | null;
  handle: string | null;
  /** Welper only: ready to appear in search and receive job requests. */
  discoverable: boolean | null;
};

export type AdminUsersSortBy = 'createdAt' | 'email' | 'status' | 'lastLoginAt' | 'signupSteps';
export type AdminUsersSortDir = 'asc' | 'desc';

export type AdminUserDetailExtras = {
  backgroundCheckPaid: boolean | null;
  backgroundCheckPaidAt: string | null;
  backgroundCheckCertnStatus: string | null;
  backgroundCheckCertnApplicantUrl: string | null;
  backgroundCheckFailureReason: string | null;
};

export type AdminSignupStateReadout = {
  signupCompleted: boolean;
  selectedRole: string | null;
  completedSteps: string[];
  nextStep: string | null;
  requiredSteps: string[];
  stepSummaries: {
    welperBackgroundCheck?: {
      paid: boolean;
      certnStatus: string;
      skipped?: boolean;
    };
    welperPayout?: {
      stripeOnboardingCompleted?: boolean;
    };
  };
};

export const ADMIN_WELPER_DISTRIBUTION_SCOPES = [
  'discoverable',
  'active',
  'all',
] as const;

export type AdminWelperDistributionScope =
  (typeof ADMIN_WELPER_DISTRIBUTION_SCOPES)[number];

export type AdminWelperDistributionFilters = {
  scope?: AdminWelperDistributionScope;
  status?: AccountStatus;
  signupCompleted?: boolean;
  emailVerified?: boolean;
  backgroundCheckStatus?: BackgroundCheckStatus;
  serviceCategoryId?: string;
  serviceSubcategoryId?: string;
  provinceCode?: string;
  city?: string;
};

export type AdminWelperDistributionSummary = {
  total: number;
  active: number;
  discoverable: number;
  signupIncomplete: number;
  pendingBackgroundCheck: number;
  missingCoordinates: number;
};

export type AdminWelperDistributionBucket = {
  city: string;
  provinceCode: string;
  countryCode: string;
  welperCount: number;
  activeCount: number;
  discoverableCount: number;
  signupIncompleteCount: number;
  pendingBackgroundCheckCount: number;
  missingCoordinateCount: number;
  latitude: number | null;
  longitude: number | null;
  statusBreakdown: Record<AccountStatus, number>;
};

export type AdminWelperDistributionReport = {
  scope: AdminWelperDistributionScope;
  filters: AdminWelperDistributionFilters;
  summary: AdminWelperDistributionSummary;
  buckets: AdminWelperDistributionBucket[];
  generatedAt: string;
};

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(UserAccount)
    private userRepository: Repository<UserAccount>,
    @InjectRepository(VerificationStatus)
    private verificationRepository: Repository<VerificationStatus>,
    @InjectRepository(CustomerProfile)
    private customerProfileRepository: Repository<CustomerProfile>,
    @InjectRepository(WelperProfile)
    private welperProfileRepository: Repository<WelperProfile>,
    @InjectRepository(ServiceOffering)
    private serviceOfferingRepository: Repository<ServiceOffering>,
    @InjectRepository(Review)
    private reviewRepository: Repository<Review>,
    @InjectRepository(Notification)
    private notificationRepository: Repository<Notification>,
    @InjectRepository(ReferralCode)
    private referralCodeRepository: Repository<ReferralCode>,
    @InjectRepository(Referral)
    private referralRepository: Repository<Referral>,
    private usersService: UsersService,
    private eventPublisher: EventPublisherService,
    @InjectRepository(BackgroundCheckOrder)
    private backgroundCheckOrderRepo: Repository<BackgroundCheckOrder>,
    private backgroundCheckService: BackgroundCheckService,
    private signupOrchestrator: SignupOrchestratorService,
  ) {}

  private sanitizeFilledDataForAdmin(
    filledData: SignupFilledData,
  ): AdminSignupStateReadout['stepSummaries'] {
    const summaries: AdminSignupStateReadout['stepSummaries'] = {};
    if (filledData.welperBackgroundCheck) {
      summaries.welperBackgroundCheck = {
        paid: filledData.welperBackgroundCheck.paid,
        certnStatus: filledData.welperBackgroundCheck.certnStatus,
        skipped: filledData.welperBackgroundCheck.skipped,
      };
    }
    if (filledData.welperPayout) {
      summaries.welperPayout = {
        stripeOnboardingCompleted: filledData.welperPayout.stripeOnboardingCompleted,
      };
    }
    return summaries;
  }

  async getSignupStateForAdmin(userId: string): Promise<AdminSignupStateReadout> {
    const state = await this.signupOrchestrator.getState(userId);
    return this.toAdminSignupReadout(state);
  }

  private toAdminSignupReadout(state: SignupState): AdminSignupStateReadout {
    return {
      signupCompleted: state.signupCompleted,
      selectedRole: state.selectedRole,
      completedSteps: state.completedSteps,
      nextStep: state.nextStep,
      requiredSteps: state.requiredSteps,
      stepSummaries: this.sanitizeFilledDataForAdmin(state.filledData),
    };
  }

  private isWelperDiscoverable(
    user: UserAccount,
    profileVisibility: ProfileVisibility | null | undefined,
  ): boolean | null {
    if (user.accountType !== AccountType.WELPER) return null;
    return (
      user.signupCompleted === true &&
      user.emailVerified === true &&
      user.status === AccountStatus.ACTIVE &&
      profileVisibility === ProfileVisibility.PUBLIC
    );
  }

  private get welperDiscoverableSql(): string {
    return [
      'user.signup_completed = true',
      'user.email_verified = true',
      'user.status = :activeStatus',
      'welper_profile.profile_visibility = :publicVisibility',
    ].join(' AND ');
  }

  private rawCount(value: unknown): number {
    const count = Number(value ?? 0);
    return Number.isFinite(count) ? count : 0;
  }

  private rawNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined) return null;
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : null;
  }

  private isUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    );
  }

  private createWelperDistributionQuery(
    filters: AdminWelperDistributionFilters,
  ): SelectQueryBuilder<UserAccount> {
    const scope = filters.scope ?? 'discoverable';
    const qb = this.userRepository
      .createQueryBuilder('user')
      .innerJoin(WelperProfile, 'welper_profile', 'welper_profile.welper_id = user.id')
      .leftJoin(
        VerificationStatus,
        'verification_status',
        'verification_status.user_id = user.id',
      )
      .where('user.account_type = :welperAccountType', {
        welperAccountType: AccountType.WELPER,
      })
      .setParameters({
        activeStatus: AccountStatus.ACTIVE,
        publicVisibility: ProfileVisibility.PUBLIC,
        pendingBackgroundCheckStatuses: [
          BackgroundCheckStatus.PENDING,
          BackgroundCheckStatus.IN_PROGRESS,
        ],
      });

    if (scope === 'discoverable') {
      qb.andWhere(this.welperDiscoverableSql);
    } else if (scope === 'active') {
      qb.andWhere('user.status = :activeStatus');
    }

    if (filters.status) {
      qb.andWhere('user.status = :status', { status: filters.status });
    }
    if (typeof filters.signupCompleted === 'boolean') {
      qb.andWhere('user.signup_completed = :signupCompleted', {
        signupCompleted: filters.signupCompleted,
      });
    }
    if (typeof filters.emailVerified === 'boolean') {
      qb.andWhere('user.email_verified = :emailVerified', {
        emailVerified: filters.emailVerified,
      });
    }
    if (filters.backgroundCheckStatus) {
      qb.andWhere('verification_status.background_check_status = :backgroundCheckStatus', {
        backgroundCheckStatus: filters.backgroundCheckStatus,
      });
    }
    if (filters.provinceCode) {
      qb.andWhere('UPPER(TRIM(welper_profile.province_code)) = :provinceCode', {
        provinceCode: filters.provinceCode.trim().toUpperCase(),
      });
    }
    if (filters.city) {
      qb.andWhere('LOWER(TRIM(welper_profile.service_area_city)) = LOWER(:city)', {
        city: filters.city.trim(),
      });
    }
    const serviceCategoryId =
      filters.serviceCategoryId && this.isUuid(filters.serviceCategoryId)
        ? filters.serviceCategoryId
        : undefined;
    const serviceSubcategoryId =
      filters.serviceSubcategoryId && this.isUuid(filters.serviceSubcategoryId)
        ? filters.serviceSubcategoryId
        : undefined;
    if (serviceCategoryId || serviceSubcategoryId) {
      const serviceFilterSql: string[] = [];
      if (serviceCategoryId) {
        serviceFilterSql.push(
          'service_offering.service_category_id = CAST(:serviceCategoryId AS uuid)',
        );
      }
      if (serviceSubcategoryId) {
        serviceFilterSql.push(
          [
            'EXISTS (',
            'SELECT 1',
            "FROM jsonb_array_elements_text(COALESCE(service_offering.subcategory_ids, '[]'::jsonb)) subcategory_id",
            'WHERE subcategory_id = :serviceSubcategoryId',
            ')',
          ].join(' '),
        );
      }
      qb.andWhere(
        [
          'EXISTS (',
          'SELECT 1',
          'FROM service_offerings service_offering',
          'LEFT JOIN service_categories service_category',
          'ON service_category.id = service_offering.service_category_id',
          'WHERE service_offering.welper_id = user.id',
          'AND service_offering.active = true',
          `AND ${serviceFilterSql.join(' AND ')}`,
          ')',
        ].join(' '),
        { serviceCategoryId, serviceSubcategoryId },
      );
    }

    return qb;
  }

  async getWelperDistributionReport(
    filters: AdminWelperDistributionFilters = {},
  ): Promise<AdminWelperDistributionReport> {
    const scope = filters.scope ?? 'discoverable';
    const discoverableSql = this.welperDiscoverableSql;
    const pendingBackgroundSql =
      'verification_status.background_check_status IN (:...pendingBackgroundCheckStatuses)';
    const missingCoordinatesSql =
      'welper_profile.latitude IS NULL OR welper_profile.longitude IS NULL';

    const summaryRaw = await this.createWelperDistributionQuery({ ...filters, scope })
      .select('COUNT(DISTINCT user.id)', 'total')
      .addSelect(
        `COUNT(DISTINCT CASE WHEN user.status = :activeStatus THEN user.id END)`,
        'active',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN ${discoverableSql} THEN user.id END)`,
        'discoverable',
      )
      .addSelect(
        'COUNT(DISTINCT CASE WHEN user.signup_completed = false THEN user.id END)',
        'signupIncomplete',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN ${pendingBackgroundSql} THEN user.id END)`,
        'pendingBackgroundCheck',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN ${missingCoordinatesSql} THEN user.id END)`,
        'missingCoordinates',
      )
      .getRawOne<{
        total: string;
        active: string;
        discoverable: string;
        signupIncomplete: string;
        pendingBackgroundCheck: string;
        missingCoordinates: string;
      }>();

    const cityExpression =
      "COALESCE(NULLIF(TRIM(welper_profile.service_area_city), ''), 'Unknown')";
    const provinceExpression =
      "COALESCE(NULLIF(UPPER(TRIM(welper_profile.province_code)), ''), 'Unknown')";
    const countryExpression =
      "COALESCE(NULLIF(UPPER(TRIM(welper_profile.country_code)), ''), 'CA')";

    const bucketRows = await this.createWelperDistributionQuery({ ...filters, scope })
      .select(cityExpression, 'city')
      .addSelect(provinceExpression, 'provinceCode')
      .addSelect(countryExpression, 'countryCode')
      .addSelect('COUNT(DISTINCT user.id)', 'welperCount')
      .addSelect(
        `COUNT(DISTINCT CASE WHEN user.status = :activeStatus THEN user.id END)`,
        'activeCount',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN ${discoverableSql} THEN user.id END)`,
        'discoverableCount',
      )
      .addSelect(
        'COUNT(DISTINCT CASE WHEN user.signup_completed = false THEN user.id END)',
        'signupIncompleteCount',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN ${pendingBackgroundSql} THEN user.id END)`,
        'pendingBackgroundCheckCount',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN ${missingCoordinatesSql} THEN user.id END)`,
        'missingCoordinateCount',
      )
      .addSelect(
        `ROUND(AVG(CASE WHEN NOT (${missingCoordinatesSql}) THEN welper_profile.latitude::numeric END), 2)`,
        'latitude',
      )
      .addSelect(
        `ROUND(AVG(CASE WHEN NOT (${missingCoordinatesSql}) THEN welper_profile.longitude::numeric END), 2)`,
        'longitude',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN user.status = '${AccountStatus.PENDING}' THEN user.id END)`,
        'pendingStatusCount',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN user.status = '${AccountStatus.ACTIVE}' THEN user.id END)`,
        'activeStatusCount',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN user.status = '${AccountStatus.SUSPENDED}' THEN user.id END)`,
        'suspendedStatusCount',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN user.status = '${AccountStatus.DEACTIVATED}' THEN user.id END)`,
        'deactivatedStatusCount',
      )
      .groupBy(cityExpression)
      .addGroupBy(provinceExpression)
      .addGroupBy(countryExpression)
      .orderBy('"welperCount"', 'DESC')
      .getRawMany<{
        city: string;
        provinceCode: string;
        countryCode: string;
        welperCount: string;
        activeCount: string;
        discoverableCount: string;
        signupIncompleteCount: string;
        pendingBackgroundCheckCount: string;
        missingCoordinateCount: string;
        latitude: string | null;
        longitude: string | null;
        pendingStatusCount: string;
        activeStatusCount: string;
        suspendedStatusCount: string;
        deactivatedStatusCount: string;
      }>();

    return {
      scope,
      filters: {
        ...filters,
        scope,
        provinceCode: filters.provinceCode?.trim().toUpperCase(),
        city: filters.city?.trim(),
      },
      summary: {
        total: this.rawCount(summaryRaw?.total),
        active: this.rawCount(summaryRaw?.active),
        discoverable: this.rawCount(summaryRaw?.discoverable),
        signupIncomplete: this.rawCount(summaryRaw?.signupIncomplete),
        pendingBackgroundCheck: this.rawCount(summaryRaw?.pendingBackgroundCheck),
        missingCoordinates: this.rawCount(summaryRaw?.missingCoordinates),
      },
      buckets: bucketRows.map((row) => ({
        city: row.city,
        provinceCode: row.provinceCode,
        countryCode: row.countryCode,
        welperCount: this.rawCount(row.welperCount),
        activeCount: this.rawCount(row.activeCount),
        discoverableCount: this.rawCount(row.discoverableCount),
        signupIncompleteCount: this.rawCount(row.signupIncompleteCount),
        pendingBackgroundCheckCount: this.rawCount(row.pendingBackgroundCheckCount),
        missingCoordinateCount: this.rawCount(row.missingCoordinateCount),
        latitude: this.rawNullableNumber(row.latitude),
        longitude: this.rawNullableNumber(row.longitude),
        statusBreakdown: {
          [AccountStatus.PENDING]: this.rawCount(row.pendingStatusCount),
          [AccountStatus.ACTIVE]: this.rawCount(row.activeStatusCount),
          [AccountStatus.SUSPENDED]: this.rawCount(row.suspendedStatusCount),
          [AccountStatus.DEACTIVATED]: this.rawCount(row.deactivatedStatusCount),
        },
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  private async loadWelperProfileVisibilityByUserIds(
    users: UserAccount[],
  ): Promise<Map<string, ProfileVisibility | null>> {
    const visibilityByUserId = new Map<string, ProfileVisibility | null>();
    const welperIds = users
      .filter((u) => u.accountType === AccountType.WELPER)
      .map((u) => u.id);
    if (welperIds.length === 0) return visibilityByUserId;

    const rows = await this.welperProfileRepository.find({
      where: { welperId: In(welperIds) },
      select: {
        welperId: true,
        profileVisibility: true
      },
    });
    for (const row of rows) {
      visibilityByUserId.set(row.welperId, row.profileVisibility);
    }
    return visibilityByUserId;
  }

  private async loadListProfiles(
    users: UserAccount[],
  ) {
    const profiles = new Map<string, CustomerProfile | WelperProfile>();
    const customerIds = users
      .filter((u) => u.accountType === AccountType.CUSTOMER)
      .map((u) => u.id);
    const welperIds = users
      .filter((u) => u.accountType === AccountType.WELPER)
      .map((u) => u.id);

    if (customerIds.length > 0) {
      const rows = await this.customerProfileRepository.find({
        where: { customerId: In(customerIds) },
        select: {
          customerId: true,
          firstName: true, lastName: true, profilePhotoUrl: true,
        },
      });
      for (const row of rows) {
        profiles.set(row.customerId, row);
      }
    }

    if (welperIds.length > 0) {
      const rows = await this.welperProfileRepository.find({
        where: { welperId: In(welperIds) },
        select: {
          welperId: true, handle: true,
          firstName: true, lastName: true, profilePhotoUrl: true,
        },
      });
      for (const row of rows) {
        profiles.set(row.welperId, row);
      }
    }

    return profiles;
  }

  private async enrichUsersForList(users: UserAccount[]): Promise<AdminUserListRow[]> {
    const paymentMap = await this.backgroundCheckService.getPaymentSummaryByUserIds(
      users.map((u) => u.id),
    );
    const profiles = await this.loadListProfiles(users);
    const visibilityByUserId = await this.loadWelperProfileVisibilityByUserIds(users);
    const signupCounts = await Promise.all(
      users.map((user) => this.getSignupStepCountsForList(user)),
    );

    return users.map((user, index) => {
      const payment = paymentMap.get(user.id);
      const isWelper = user.accountType === AccountType.WELPER;
      const steps = signupCounts[index];
      const profile = profiles.get(user.id);
      const profileVisibility = visibilityByUserId.get(user.id);
      return {
        ...user,
        backgroundCheckPaid: isWelper ? (payment?.paid ?? false) : null,
        backgroundCheckStatus:
          user.verificationStatus?.backgroundCheckStatus ?? null,
        signupStepsCompleted: steps.completed,
        signupStepsRequired: steps.required,
        profilePhotoUrl: profile?.profilePhotoUrl ?? null,
        displayName: [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || null,
        handle: profile && 'handle' in profile ? profile.handle ?? null : null,
        discoverable: this.isWelperDiscoverable(user, profileVisibility),
      };
    });
  }

  private async getSignupStepCountsForList(
    user: UserAccount,
  ): Promise<{ completed: number | null; required: number | null }> {
    const hasSignupFlow =
      user.accountType === AccountType.CUSTOMER ||
      user.accountType === AccountType.WELPER;
    if (!hasSignupFlow) {
      return { completed: null, required: null };
    }
    try {
      const state = await this.signupOrchestrator.getState(user.id);
      return {
        completed: state.completedSteps.length,
        required: state.requiredSteps.length,
      };
    } catch {
      return { completed: null, required: null };
    }
  }

  async findAll(filters?: {
    accountType?: AccountType;
    status?: AccountStatus;
    emailVerified?: boolean;
    signupCompleted?: boolean;
    discoverable?: boolean;
    backgroundCheckStatus?: BackgroundCheckStatus;
    provinceCode?: string;
    city?: string;
    search?: string;
    limit?: number;
    offset?: number;
    sortBy?: AdminUsersSortBy;
    sortDir?: AdminUsersSortDir;
  }): Promise<{ users: AdminUserListRow[]; total: number }> {
    const queryBuilder = this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.verificationStatus', 'verification_status');
    let joinedWelperProfile = false;
    const joinWelperProfile = () => {
      if (joinedWelperProfile) return;
      queryBuilder.leftJoin(
        WelperProfile,
        'welper_profile',
        'welper_profile.welper_id = user.id',
      );
      joinedWelperProfile = true;
    };

    const rawSearch = filters?.search?.trim();
    if (rawSearch) {
      const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (uuidRe.test(rawSearch)) {
        queryBuilder.andWhere('user.id = :searchId', { searchId: rawSearch });
      } else {
        joinWelperProfile();
        queryBuilder.leftJoin(CustomerProfile, 'customer_profile', 'customer_profile.customer_id = user.id');

        // Keep LIKE wildcards literal and fold accents without requiring a database extension.
        const contains = (value: string) => '%' + value.replace(/[%_\\]/g, '\\$&') + '%';
        const matches = ['user.email ILIKE :like', 'welper_profile.handle ILIKE :handle'];
        const params: Record<string, string> = {
          like: contains(rawSearch),
          handle: contains(rawSearch.replace(/^@(?=.)/, '')),
          name: contains(rawSearch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ')),
        };
        if (/^[a-f\d]{8}(?:-?[a-f\d-]*)?$/i.test(rawSearch)) {
          matches.push('CAST(user.id AS text) ILIKE :prefix');
          // Accept an ID pasted without its dashes.
          const hex = rawSearch.replace(/-/g, '').slice(0, 32);
          params.prefix = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)]
            .filter(Boolean).join('-') + '%';
        }
        const digits = rawSearch.replace(/\D/g, '');
        const phone = digits.length >= 3 && /^\+?[\d\s().-]+$/.test(rawSearch);
        for (const alias of ['customer_profile', 'welper_profile']) {
          const fullName = `concat_ws(' ', ${alias}.first_name, ${alias}.last_name)`;
          matches.push(`regexp_replace(normalize(${fullName}, NFD), '[\u0300-\u036f]', '', 'g') ILIKE :name`);
          if (phone) {
            matches.push(`regexp_replace(concat(${alias}.phone_number->>'countryCode', ${alias}.phone_number->>'number'), '[^0-9]', '', 'g') LIKE :phone`);
            params.phone = contains(digits);
          }
        }
        queryBuilder.andWhere('(' + matches.join(' OR ') + ')', params);
      }
    }

    if (filters?.accountType) {
      queryBuilder.andWhere('user.accountType = :accountType', {
        accountType: filters.accountType,
      });
    }

    if (filters?.status) {
      queryBuilder.andWhere('user.status = :status', {
        status: filters.status,
      });
    }

    if (filters?.emailVerified !== undefined) {
      queryBuilder.andWhere('user.emailVerified = :emailVerified', {
        emailVerified: filters.emailVerified,
      });
    }

    if (filters?.signupCompleted !== undefined) {
      queryBuilder.andWhere('user.signupCompleted = :signupCompleted', {
        signupCompleted: filters.signupCompleted,
      });
    }

    if (filters?.discoverable !== undefined) {
      queryBuilder.andWhere('user.accountType = :welperType', {
        welperType: AccountType.WELPER,
      });
      joinWelperProfile();
      if (filters.discoverable) {
        queryBuilder
          .andWhere('user.signupCompleted = true')
          .andWhere('user.emailVerified = true')
          .andWhere('user.status = :discoverableActive', {
            discoverableActive: AccountStatus.ACTIVE,
          })
          .andWhere('welper_profile.profile_visibility = :discoverablePublic', {
            discoverablePublic: ProfileVisibility.PUBLIC,
          });
      } else {
        queryBuilder.andWhere(
          `(user.signupCompleted = false OR user.emailVerified = false OR user.status != :discoverableActive OR welper_profile.profile_visibility IS NULL OR welper_profile.profile_visibility != :discoverablePublic)`,
          {
            discoverableActive: AccountStatus.ACTIVE,
            discoverablePublic: ProfileVisibility.PUBLIC,
          },
        );
      }
    }

    if (filters?.backgroundCheckStatus) {
      queryBuilder.andWhere(
        'verification_status.background_check_status = :backgroundCheckStatus',
        { backgroundCheckStatus: filters.backgroundCheckStatus },
      );
    }

    if (filters?.provinceCode) {
      queryBuilder.andWhere('user.accountType = :areaWelperType', {
        areaWelperType: AccountType.WELPER,
      });
      joinWelperProfile();
      queryBuilder.andWhere('UPPER(TRIM(welper_profile.province_code)) = :provinceCode', {
        provinceCode: filters.provinceCode.trim().toUpperCase(),
      });
    }

    if (filters?.city) {
      queryBuilder.andWhere('user.accountType = :areaCityWelperType', {
        areaCityWelperType: AccountType.WELPER,
      });
      joinWelperProfile();
      queryBuilder.andWhere('LOWER(TRIM(welper_profile.service_area_city)) = LOWER(:city)', {
        city: filters.city.trim(),
      });
    }

    const total = await queryBuilder.getCount();
    const sortBy = filters?.sortBy ?? 'createdAt';
    const sortDir: 'ASC' | 'DESC' =
      filters?.sortDir === 'asc' ? 'ASC' : 'DESC';

    if (sortBy === 'signupSteps') {
      const allUsers = await queryBuilder.getMany();
      const enriched = await this.enrichUsersForList(allUsers);
      enriched.sort((a, b) => {
        const ac = a.signupStepsCompleted ?? -1;
        const bc = b.signupStepsCompleted ?? -1;
        return (sortDir === 'ASC' ? ac - bc : bc - ac) || a.id.localeCompare(b.id);
      });
      const offset =
        Number.isFinite(filters?.offset) && (filters?.offset ?? 0) > 0
          ? filters!.offset!
          : 0;
      const limit =
        Number.isFinite(filters?.limit) && (filters?.limit ?? 0) > 0
          ? Math.min(filters!.limit!, 100)
          : enriched.length;
      return {
        users: enriched.slice(offset, offset + limit),
        total,
      };
    }

    const sortColumn: Record<Exclude<AdminUsersSortBy, 'signupSteps'>, string> = {
      createdAt: 'user.createdAt',
      email: 'user.email',
      status: 'user.status',
      lastLoginAt: 'user.lastLoginAt',
    };
    queryBuilder.orderBy(sortColumn[sortBy], sortDir, 'NULLS LAST').addOrderBy('user.id', 'ASC');

    const limit =
      Number.isFinite(filters?.limit) && (filters?.limit ?? 0) > 0
        ? Math.min(filters!.limit!, 100)
        : 25;
    const offset =
      Number.isFinite(filters?.offset) && (filters?.offset ?? 0) > 0
        ? filters!.offset!
        : 0;
    queryBuilder.limit(limit);
    queryBuilder.offset(offset);

    const users = await queryBuilder.getMany();
    const enriched = await this.enrichUsersForList(users);

    return { users: enriched, total };
  }

  async findOne(userId: string): Promise<UserAccount> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: {
        verificationStatus: true
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async getProfilePhotoUrlForUser(userId: string): Promise<string | null> {
    const user = await this.findOne(userId);
    const map = await this.loadListProfiles([user]);
    return map.get(userId)?.profilePhotoUrl ?? null;
  }

  async getBackgroundCheckExtras(userId: string): Promise<AdminUserDetailExtras> {
    const user = await this.usersService.findById(userId);
    if (user.accountType !== AccountType.WELPER) {
      return {
        backgroundCheckPaid: null,
        backgroundCheckPaidAt: null,
        backgroundCheckCertnStatus: null,
        backgroundCheckCertnApplicantUrl: null,
        backgroundCheckFailureReason: null,
      };
    }
    const order = await this.backgroundCheckOrderRepo.findOne({ where: { userId } });
    return {
      backgroundCheckPaid: order?.paymentStatus === BackgroundCheckPaymentStatus.PAID,
      backgroundCheckPaidAt: order?.paidAt?.toISOString() ?? null,
      backgroundCheckCertnStatus: order?.certnStatus ?? null,
      backgroundCheckCertnApplicantUrl: order?.certnApplicantUrl ?? null,
      backgroundCheckFailureReason: order?.failureReason ?? null,
    };
  }

  /**
   * Admin-only status change with moderation metadata, audit-friendly previous status, and domain event.
   */
  async updateAccountStatusFromAdmin(
    actorAdminId: string,
    userId: string,
    dto: UpdateUserAccountStatusDto,
  ): Promise<{ user: UserAccount; previousStatus: AccountStatus }> {
    const user = await this.findOne(userId);
    // An admin acting on another admin stays active, so this also keeps at least one admin.
    if (userId === actorAdminId && dto.status !== AccountStatus.ACTIVE) {
      throw new BadRequestException('You cannot suspend or deactivate your own account');
    }
    const previousStatus = user.status;
    const now = new Date();

    user.status = dto.status;
    if (dto.status !== previousStatus) {
      user.authVersion = (user.authVersion ?? 0) + 1;
    }
    user.statusChangedAt = now;
    user.statusChangedByAdminId = actorAdminId;

    const needsModeration =
      dto.status === AccountStatus.SUSPENDED || dto.status === AccountStatus.DEACTIVATED;
    if (needsModeration) {
      user.statusChangeReasonCode = dto.reasonCode!;
      const detail = dto.reasonDetail?.trim();
      user.statusChangeReasonDetail = detail && detail.length > 0 ? detail : null;
    } else {
      user.statusChangeReasonCode = null;
      user.statusChangeReasonDetail = null;
    }

    const saved = await this.userRepository.save(user);
    await this.eventPublisher.publishAccountStatusChanged({
      userId: saved.id,
      oldStatus: previousStatus,
      newStatus: saved.status,
      timestamp: now.toISOString(),
    });

    return { user: saved, previousStatus };
  }

  async setBackgroundCheckStatus(
    userId: string,
    status: BackgroundCheckStatus,
  ): Promise<VerificationStatus> {
    const user = await this.usersService.findById(userId);

    // Only Welpers can have background checks
    if (user.accountType !== AccountType.WELPER) {
      throw new BadRequestException(
        'Background check status can only be set for Welper accounts',
      );
    }

    let verificationStatus = await this.verificationRepository.findOne({
      where: { userId },
    });

    if (!verificationStatus) {
      verificationStatus = this.verificationRepository.create({
        userId,
        backgroundCheckStatus: status,
      });
    } else {
      verificationStatus.backgroundCheckStatus = status;
    }

    const saved = await this.verificationRepository.save(verificationStatus);

    // Auto-activate Welper account if background check passes
    if (
      status === BackgroundCheckStatus.PASSED &&
      user.status === AccountStatus.PENDING &&
      user.emailVerified
    ) {
      await this.usersService.updateStatus(userId, AccountStatus.ACTIVE);
    }

    return saved;
  }

  async unlockAccount(userId: string): Promise<void> {
    await this.usersService.findById(userId);
    // Unlock is handled by clearing lockout in cache (via AccountLockoutService)
    // This endpoint is for admin override
  }

  async getPlatformStats(): Promise<{
    totalUsers: number;
    activeUsers: number;
    pendingUsers: number;
    suspendedUsers: number;
    deactivatedUsers: number;
    customers: number;
    welpers: number;
  }> {
    const [
      totalUsers,
      activeUsers,
      pendingUsers,
      suspendedUsers,
      deactivatedUsers,
      customers,
      welpers,
    ] = await Promise.all([
      this.userRepository.count(),
      this.userRepository.count({ where: { status: AccountStatus.ACTIVE } }),
      this.userRepository.count({ where: { status: AccountStatus.PENDING } }),
      this.userRepository.count({
        where: { status: AccountStatus.SUSPENDED },
      }),
      this.userRepository.count({
        where: { status: AccountStatus.DEACTIVATED },
      }),
      this.userRepository.count({
        where: { accountType: AccountType.CUSTOMER },
      }),
      this.userRepository.count({
        where: { accountType: AccountType.WELPER },
      }),
    ]);

    return {
      totalUsers,
      activeUsers,
      pendingUsers,
      suspendedUsers,
      deactivatedUsers,
      customers,
      welpers,
    };
  }

  /**
   * Returns profile info for a user (customer or welper profile).
   */
  async getUserProfile(userId: string): Promise<{
    type: 'customer' | 'welper' | null;
    firstName?: string;
    lastName?: string;
    profilePhotoUrl?: string | null;
    profileCompletionStatus?: string;
    onboardingCompleted?: boolean;
    phoneNumber?: unknown;
    address?: unknown;
    bio?: string | null;
    payoutMethodChoice?: string | null;
    stripeConnectConnected?: boolean;
    stripeConnectAccountLast4?: string | null;
    dateOfBirth?: string | null;
    profileVisibility?: string | null;
    verified?: boolean;
    serviceArea?: unknown;
    serviceAreaCity?: string | null;
    serviceAreaPostalCodes?: string[] | null;
    countryCode?: string | null;
    provinceCode?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    availabilityAdHocOnly?: boolean;
  }> {
    const user = await this.findOne(userId);
    if (user.accountType === AccountType.CUSTOMER) {
      const profile = await this.customerProfileRepository.findOne({
        where: { customerId: userId },
      });
      if (!profile) return { type: 'customer' };
      return {
        type: 'customer',
        firstName: profile.firstName,
        lastName: profile.lastName,
        profilePhotoUrl: profile.profilePhotoUrl ?? null,
        profileCompletionStatus: profile.profileCompletionStatus,
        onboardingCompleted: profile.onboardingCompleted,
        phoneNumber: profile.phoneNumber,
        address: profile.address,
        dateOfBirth: profile.dateOfBirth
          ? String(profile.dateOfBirth).slice(0, 10)
          : null,
      };
    }
    if (user.accountType === AccountType.WELPER) {
      const profile = await this.welperProfileRepository.findOne({
        where: { welperId: userId },
      });
      if (!profile) return { type: 'welper' };
      const connectId = profile.stripeConnectAccountId?.trim() ?? '';
      return {
        type: 'welper',
        firstName: profile.firstName ?? undefined,
        lastName: profile.lastName ?? undefined,
        profilePhotoUrl: profile.profilePhotoUrl ?? null,
        profileCompletionStatus: profile.profileCompletionStatus,
        onboardingCompleted: profile.onboardingCompleted,
        phoneNumber: profile.phoneNumber,
        bio: profile.bio,
        payoutMethodChoice: profile.payoutMethodChoice ?? null,
        stripeConnectConnected:
          profile.payoutMethodChoice === PayoutMethodChoice.STRIPE && connectId.length > 0,
        stripeConnectAccountLast4:
          connectId.length >= 4 ? connectId.slice(-4) : null,
        dateOfBirth: profile.dateOfBirth
          ? String(profile.dateOfBirth).slice(0, 10)
          : null,
        profileVisibility: profile.profileVisibility,
        verified: profile.verified,
        serviceArea: profile.serviceArea,
        serviceAreaCity: profile.serviceAreaCity,
        serviceAreaPostalCodes: profile.serviceAreaPostalCodes,
        countryCode: profile.countryCode,
        provinceCode: profile.provinceCode,
        latitude: profile.latitude == null ? null : Number(profile.latitude),
        longitude: profile.longitude == null ? null : Number(profile.longitude),
        availabilityAdHocOnly: profile.availabilityAdHocOnly,
      };
    }
    return { type: null };
  }

  /**
   * Admin override: mark a user's profile as complete and/or set onboarding flag.
   */
  async setProfileFlags(
    userId: string,
    flags: { profileComplete?: boolean; onboardingCompleted?: boolean },
  ): Promise<{ profileCompletionStatus: string; onboardingCompleted: boolean }> {
    const user = await this.findOne(userId);

    if (user.accountType === AccountType.CUSTOMER) {
      const profile = await this.customerProfileRepository.findOne({
        where: { customerId: userId },
      });
      if (!profile) {
        throw new NotFoundException('Customer profile not found');
      }
      if (flags.profileComplete !== undefined) {
        profile.profileCompletionStatus = flags.profileComplete
          ? ProfileCompletionStatus.COMPLETE
          : ProfileCompletionStatus.INCOMPLETE;
      }
      if (flags.onboardingCompleted !== undefined) {
        profile.onboardingCompleted = flags.onboardingCompleted;
      }
      const saved = await this.customerProfileRepository.save(profile);
      return {
        profileCompletionStatus: saved.profileCompletionStatus,
        onboardingCompleted: saved.onboardingCompleted,
      };
    }

    if (user.accountType === AccountType.WELPER) {
      const profile = await this.welperProfileRepository.findOne({
        where: { welperId: userId },
      });
      if (!profile) {
        throw new NotFoundException('Welper profile not found');
      }
      if (flags.profileComplete !== undefined) {
        profile.profileCompletionStatus = flags.profileComplete
          ? ProfileCompletionStatus.COMPLETE
          : ProfileCompletionStatus.INCOMPLETE;
      }
      if (flags.onboardingCompleted !== undefined) {
        profile.onboardingCompleted = flags.onboardingCompleted;
      }
      const saved = await this.welperProfileRepository.save(profile);
      return {
        profileCompletionStatus: saved.profileCompletionStatus,
        onboardingCompleted: saved.onboardingCompleted,
      };
    }

    throw new BadRequestException('Only Customer and Welper accounts have profiles');
  }

  // --- Welper offerings (for admin user detail) ---

  async getWelperOfferings(userId: string): Promise<ServiceOffering[]> {
    return this.serviceOfferingRepository.find({
      where: { welperId: userId },
      order: { createdAt: 'DESC' },
    });
  }

  // --- Reviews ---

  async listReviews(filters: {
    page: number;
    limit: number;
    revieweeId?: string;
    reviewerType?: string;
    minRating?: number;
    maxRating?: number;
    search?: string;
  }) {
    const qb = this.reviewRepository.createQueryBuilder('r');
    if (filters.revieweeId) qb.andWhere('r.reviewee_id = :rid', { rid: filters.revieweeId });
    if (filters.reviewerType) qb.andWhere('r.reviewer_type = :rt', { rt: filters.reviewerType });
    if (filters.minRating) qb.andWhere('r.rating >= :min', { min: filters.minRating });
    if (filters.maxRating) qb.andWhere('r.rating <= :max', { max: filters.maxRating });
    const search = filters.search?.trim();
    if (search) {
      // Matches the comment text or either party's email.
      qb.andWhere(
        `(r.comment ILIKE :q
          OR r.reviewer_id IN (SELECT id FROM user_accounts WHERE email ILIKE :q)
          OR r.reviewee_id IN (SELECT id FROM user_accounts WHERE email ILIKE :q))`,
        { q: `%${search.replace(/[%_\\]/g, '\\$&')}%` },
      );
    }
    qb.orderBy('r.createdAt', 'DESC').addOrderBy('r.id', 'DESC');
    const total = await qb.getCount();
    const limit = Math.min(filters.limit, 100);
    qb.skip((filters.page - 1) * limit).take(limit);
    const reviews = await qb.getMany();

    const userIds = [...new Set(reviews.flatMap((r) => [r.reviewerId, r.revieweeId]))];
    const people: { id: string; email: string; name: string | null }[] = userIds.length
      ? await this.reviewRepository.manager.query(
          `SELECT u.id, u.email,
             COALESCE(NULLIF(trim(concat_ws(' ', wp.first_name, wp.last_name)), ''),
                      NULLIF(trim(concat_ws(' ', cp.first_name, cp.last_name)), '')) AS name
           FROM user_accounts u
           LEFT JOIN welper_profiles wp ON wp.welper_id = u.id
           LEFT JOIN customer_profiles cp ON cp.customer_id = u.id
           WHERE u.id = ANY($1::uuid[])`,
          [userIds],
        )
      : [];
    const byId = new Map(people.map((person) => [person.id, person]));
    const party = (id: string) => ({ id, name: byId.get(id)?.name ?? null, email: byId.get(id)?.email ?? null });
    const items = reviews.map((r) => ({ ...r, reviewer: party(r.reviewerId), reviewee: party(r.revieweeId) }));
    return { items, total, page: filters.page, limit, totalPages: Math.ceil(total / limit) };
  }

  async deleteReview(id: string) {
    const review = await this.reviewRepository.findOne({ where: { id } });
    if (!review) throw new NotFoundException('Review not found');
    const { revieweeId } = review;
    await this.reviewRepository.remove(review);
    await this.refreshWelperRating(revieweeId);
    return { bookingId: review.bookingId, reviewerId: review.reviewerId, revieweeId };
  }

  /** Same rule as ReviewService: the stored score counts customer reviews only. */
  private async refreshWelperRating(welperId: string): Promise<void> {
    const profile = await this.welperProfileRepository.findOne({ where: { welperId } });
    if (!profile) return;
    const stats = await this.reviewRepository
      .createQueryBuilder('r')
      .select('AVG(r.rating)', 'avgRating')
      .addSelect('COUNT(r.id)', 'count')
      .where('r.reviewee_id = :welperId', { welperId })
      .andWhere('r.reviewer_type = :reviewerType', { reviewerType: ReviewerType.CUSTOMER })
      .getRawOne<{ avgRating: string | null; count: string }>();
    profile.rating = stats?.avgRating != null ? parseFloat(stats.avgRating) : null;
    profile.reviewCount = stats?.count != null ? parseInt(stats.count, 10) : 0;
    await this.welperProfileRepository.save(profile);
  }

  // --- Notifications ---

  async listNotifications(filters: {
    page: number;
    limit: number;
    userId?: string;
    channel?: string;
    category?: string;
  }) {
    const qb = this.notificationRepository.createQueryBuilder('n');
    if (filters.userId) qb.andWhere('n.user_id = :uid', { uid: filters.userId });
    if (filters.channel) qb.andWhere('n.channel = :ch', { ch: filters.channel });
    if (filters.category) qb.andWhere('n.category = :cat', { cat: filters.category });
    qb.orderBy('n.created_at', 'DESC');
    const total = await qb.getCount();
    const limit = Math.min(filters.limit, 100);
    qb.skip((filters.page - 1) * limit).take(limit);
    const items = await qb.getMany();
    return { items, total, page: filters.page, limit, totalPages: Math.ceil(total / limit) };
  }

  // --- Referrals ---

  async listReferrals(filters: { page: number; limit: number; status?: string }) {
    const qb = this.referralRepository.createQueryBuilder('r');
    if (filters.status) qb.andWhere('r.status = :s', { s: filters.status });
    qb.orderBy('r.created_at', 'DESC');
    const total = await qb.getCount();
    const limit = Math.min(filters.limit, 100);
    qb.skip((filters.page - 1) * limit).take(limit);
    const items = await qb.getMany();
    return { items, total, page: filters.page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getReferralStats() {
    const total = await this.referralRepository.count();
    const completed = await this.referralRepository.count({ where: { status: 'Completed' as any } });
    const rewarded = await this.referralRepository.count({ where: { status: 'Rewarded' as any } });
    const totalRewardResult = await this.referralRepository
      .createQueryBuilder('r')
      .select('COALESCE(SUM(r.reward_amount), 0)', 'sum')
      .where('r.reward_status = :rs', { rs: 'Awarded' })
      .getRawOne();
    return { total, completed, rewarded, totalRewardAmount: Number(totalRewardResult?.sum ?? 0) };
  }

  // --- Admin user creation ---

  /**
   * Creates a full administrator. The acting admin proves who they are with their own
   * password, and the account is saved together with its audit row or not at all.
   */
  async createAdminUser(
    actorAdminId: string,
    email: string,
    password: string,
    currentPassword: string,
  ): Promise<UserAccount> {
    const actor = await this.userRepository.findOne({ where: { id: actorAdminId } });
    if (!actor?.passwordHash || !(await bcrypt.compare(currentPassword, actor.passwordHash))) {
      throw new ForbiddenException('Your password is incorrect');
    }
    const normalizedEmail = email.toLowerCase();
    const existing = await this.userRepository.findOne({ where: { email: normalizedEmail } });
    if (existing) throw new BadRequestException('Email already in use');
    const passwordHash = await bcrypt.hash(password, 12);
    try {
      return await this.userRepository.manager.transaction(async (manager) => {
        const user = await manager.save(
          manager.create(UserAccount, {
            email: normalizedEmail,
            passwordHash,
            accountType: AccountType.ADMIN,
            status: AccountStatus.ACTIVE,
            emailVerified: true,
          }),
        );
        await manager.save(
          manager.create(AdminAuditLog, {
            actorUserId: actorAdminId,
            action: 'admin.user.create',
            metadata: { targetUserId: user.id, email: user.email },
          }),
        );
        return user;
      });
    } catch (error) {
      // Two admins creating the same email at once: the unique index decides.
      if ((error as { code?: string }).code === '23505') throw new BadRequestException('Email already in use');
      throw error;
    }
  }
}
