import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

jest.mock('bcrypt', () => ({
  compare: jest.fn(async (given: string, hash: string) => hash === 'hash:' + given),
  hash: jest.fn(async (value: string) => 'hash:' + value),
}));
import { AdminService } from './admin.service';
import { UserAccount, AccountType, AccountStatus } from '../entities/user-account.entity';
import { VerificationStatus, BackgroundCheckStatus } from '../entities/verification-status.entity';
import { UsersService } from '../users/users.service';
import { EventPublisherService } from '../events/event-publisher.service';
import {
  CustomerProfile,
  ServiceOffering,
  WelperProfile,
} from '../../profile-management/entities';
import { Review } from '../../review/entities/review.entity';
import { Notification } from '../../notification/entities/notification.entity';
import { ReferralCode } from '../entities/referral-code.entity';
import { Referral } from '../entities/referral.entity';
import { BackgroundCheckOrder } from '../../safety-verification/entities/background-check-order.entity';
import { BackgroundCheckService } from '../../safety-verification/background-check.service';
import { SignupOrchestratorService } from '../auth/signup-orchestrator.service';

function createQueryBuilderMock() {
  return {
    innerJoin: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    setParameters: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    addGroupBy: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    getRawOne: jest.fn(),
    getRawMany: jest.fn(),
  };
}

describe('AdminService', () => {
  let service: AdminService;
  let userRepository: jest.Mocked<Repository<UserAccount>>;
  let verificationRepository: jest.Mocked<Repository<VerificationStatus>>;
  let usersService: jest.Mocked<UsersService>;

  const mockWelper: UserAccount = {
    id: 'welper-1',
    email: 'welper@example.com',
    accountType: AccountType.WELPER,
    status: AccountStatus.PENDING,
    emailVerified: true,
  } as UserAccount;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminService,
        {
          provide: getRepositoryToken(UserAccount),
          useValue: {
            createQueryBuilder: jest.fn(),
            count: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(VerificationStatus),
          useValue: {
            findOne: jest.fn(),
            create: jest.fn(),
            save: jest.fn(),
          },
        },
        ...[
          CustomerProfile,
          WelperProfile,
          ServiceOffering,
          Review,
          Notification,
          ReferralCode,
          Referral,
          BackgroundCheckOrder,
        ].map((entity) => ({
          provide: getRepositoryToken(entity),
          useValue: {},
        })),
        {
          provide: UsersService,
          useValue: {
            findById: jest.fn(),
            updateStatus: jest.fn(),
          },
        },
        {
          provide: EventPublisherService,
          useValue: {},
        },
        {
          provide: BackgroundCheckService,
          useValue: { getPaymentSummaryByUserIds: jest.fn().mockResolvedValue(new Map()) },
        },
        {
          provide: SignupOrchestratorService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<AdminService>(AdminService);
    userRepository = module.get(getRepositoryToken(UserAccount));
    verificationRepository = module.get(getRepositoryToken(VerificationStatus));
    usersService = module.get(UsersService);
  });

  function mockUserList() {
    const qb = {
      ...createQueryBuilderMock(), getCount: jest.fn().mockResolvedValue(0),
      addOrderBy: jest.fn().mockReturnThis(), offset: jest.fn(), limit: jest.fn(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    userRepository.createQueryBuilder.mockReturnValue(qb as unknown as ReturnType<typeof userRepository.createQueryBuilder>);
    return qb;
  }

  it.each([
    ['Félix   Li', { name: '%Felix Li%' }],
    ['@li-home', { handle: '%li-home%' }],
    ['+1 (514) 555-0123', { phone: '%15145550123%' }],
    ['a003f741', { prefix: 'a003f741%' }],
    ['mia_50%@example.test', { like: '%mia\\_50\\%@example.test%' }],
  ] as const)('normalizes user lookup %s and preserves sorting', async (search, expected) => {
    const qb = mockUserList();
    await service.findAll({ search, sortBy: 'status', sortDir: 'asc' });
    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('user.email ILIKE :like'),
      expect.objectContaining(expected),
    );
    expect(qb.addOrderBy).toHaveBeenCalledWith('user.id', 'ASC');
  });

  describe('createAdminUser', () => {
    const actor = { id: 'admin-1', passwordHash: 'hash:Actor!123' };
    function mockCreation(auditFails = false) {
      const save = jest.fn(async (row: { action?: string }) => {
        if (row.action && auditFails) throw new Error('audit table unavailable');
        return { ...row, id: row.action ? 'audit-1' : 'admin-2' };
      });
      const tx = { create: (_entity: unknown, row: object) => ({ ...row }), save };
      Object.assign(userRepository, {
        findOne: jest.fn(async ({ where }: { where: { id?: string } }) => (where.id ? actor : null)),
        manager: { transaction: (work: (manager: unknown) => unknown) => work(tx) },
      });
      return save;
    }

    it('asks for the acting admin’s own password', async () => {
      const save = mockCreation();
      await expect(service.createAdminUser('admin-1', 'new@example.test', 'Example!123', 'wrong'))
        .rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
    });

    it('saves the account and its audit row together', async () => {
      const save = mockCreation();
      const user = await service.createAdminUser('admin-1', 'New@Example.test', 'Example!123', 'Actor!123');
      expect(user).toMatchObject({ id: 'admin-2', email: 'new@example.test', accountType: AccountType.ADMIN });
      expect(save).toHaveBeenLastCalledWith(expect.objectContaining({
        actorUserId: 'admin-1', action: 'admin.user.create',
        metadata: { targetUserId: 'admin-2', email: 'new@example.test' },
      }));
      expect(bcrypt.hash).toHaveBeenCalledWith('Example!123', 12);
    });

    it('creates nothing when the audit row cannot be written', async () => {
      mockCreation(true);
      await expect(service.createAdminUser('admin-1', 'new@example.test', 'Example!123', 'Actor!123'))
        .rejects.toThrow('audit table unavailable');
    });
  });

  describe('updateAccountStatusFromAdmin', () => {
    it('refuses an admin suspending their own account', async () => {
      Object.assign(userRepository, { save: jest.fn() });
      jest.spyOn(service, 'findOne').mockResolvedValue({ id: 'admin-1', accountType: AccountType.ADMIN, status: AccountStatus.ACTIVE } as UserAccount);
      await expect(service.updateAccountStatusFromAdmin('admin-1', 'admin-1', { status: AccountStatus.SUSPENDED } as never))
        .rejects.toBeInstanceOf(BadRequestException);
      expect(userRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('deleteReview', () => {
    const stub = (stats: { avgRating: string | null; count: string }) => {
      const qb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue(stats),
      };
      const reviewRepository = {
        findOne: jest.fn().mockResolvedValue({ id: 'review-1', revieweeId: 'welper-1' }),
        remove: jest.fn().mockResolvedValue(undefined),
        createQueryBuilder: jest.fn().mockReturnValue(qb),
      };
      const profile = { welperId: 'welper-1', rating: 2, reviewCount: 2 };
      const welperProfileRepository = {
        findOne: jest.fn().mockResolvedValue(profile),
        save: jest.fn().mockImplementation(async (value) => value),
      };
      Object.assign(service as any, { reviewRepository, welperProfileRepository });
      return { qb, reviewRepository, welperProfileRepository, profile };
    };

    it('recomputes the stored rating from the customer reviews that remain', async () => {
      const { qb, reviewRepository, welperProfileRepository, profile } = stub({ avgRating: '5.00', count: '1' });

      await service.deleteReview('review-1');

      expect(reviewRepository.remove).toHaveBeenCalled();
      expect(qb.where).toHaveBeenCalledWith('r.reviewee_id = :welperId', { welperId: 'welper-1' });
      expect(qb.andWhere).toHaveBeenCalledWith('r.reviewer_type = :reviewerType', { reviewerType: 'customer' });
      expect(profile).toMatchObject({ rating: 5, reviewCount: 1 });
      expect(welperProfileRepository.save).toHaveBeenCalledWith(profile);
    });

    it('clears the rating when the last review is deleted', async () => {
      const { profile } = stub({ avgRating: null, count: '0' });

      await service.deleteReview('review-1');

      expect(profile).toMatchObject({ rating: null, reviewCount: 0 });
    });
  });

  describe('setBackgroundCheckStatus', () => {
    it('should set background check status for Welper', async () => {
      usersService.findById.mockResolvedValue(mockWelper);
      verificationRepository.findOne.mockResolvedValue(null);
      verificationRepository.create.mockReturnValue({
        userId: 'welper-1',
        backgroundCheckStatus: BackgroundCheckStatus.PASSED,
      } as VerificationStatus);
      verificationRepository.save.mockResolvedValue({
        userId: 'welper-1',
        backgroundCheckStatus: BackgroundCheckStatus.PASSED,
      } as VerificationStatus);
      usersService.updateStatus.mockResolvedValue({
        ...mockWelper,
        status: AccountStatus.ACTIVE,
      });

      const result = await service.setBackgroundCheckStatus(
        'welper-1',
        BackgroundCheckStatus.PASSED,
      );

      expect(usersService.findById).toHaveBeenCalledWith('welper-1');
      expect(verificationRepository.save).toHaveBeenCalled();
      expect(result.backgroundCheckStatus).toBe(BackgroundCheckStatus.PASSED);
    });

    it('should auto-activate Welper when background check passes', async () => {
      usersService.findById.mockResolvedValue(mockWelper);
      verificationRepository.findOne.mockResolvedValue(null);
      verificationRepository.create.mockReturnValue({} as VerificationStatus);
      verificationRepository.save.mockResolvedValue({
        backgroundCheckStatus: BackgroundCheckStatus.PASSED,
      } as VerificationStatus);
      usersService.updateStatus.mockResolvedValue({
        ...mockWelper,
        status: AccountStatus.ACTIVE,
      });

      await service.setBackgroundCheckStatus(
        'welper-1',
        BackgroundCheckStatus.PASSED,
      );

      expect(usersService.updateStatus).toHaveBeenCalledWith(
        'welper-1',
        AccountStatus.ACTIVE,
      );
    });

    it('should throw BadRequestException for non-Welper accounts', async () => {
      const customer = { ...mockWelper, accountType: AccountType.CUSTOMER };
      usersService.findById.mockResolvedValue(customer);

      await expect(
        service.setBackgroundCheckStatus(
          'customer-1',
          BackgroundCheckStatus.PASSED,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getWelperDistributionReport', () => {
    it('returns aggregate buckets without user identifiers or individual coordinates', async () => {
      const summaryQb = createQueryBuilderMock();
      const bucketsQb = createQueryBuilderMock();
      userRepository.createQueryBuilder
        .mockReturnValueOnce(summaryQb as any)
        .mockReturnValueOnce(bucketsQb as any);

      summaryQb.getRawOne.mockResolvedValue({
        total: '3',
        active: '2',
        discoverable: '1',
        signupIncomplete: '1',
        pendingBackgroundCheck: '1',
        missingCoordinates: '1',
      });
      bucketsQb.getRawMany.mockResolvedValue([
        {
          city: 'Toronto',
          provinceCode: 'ON',
          countryCode: 'CA',
          welperCount: '3',
          activeCount: '2',
          discoverableCount: '1',
          signupIncompleteCount: '1',
          pendingBackgroundCheckCount: '1',
          missingCoordinateCount: '1',
          latitude: '43.65',
          longitude: '-79.38',
          pendingStatusCount: '1',
          activeStatusCount: '2',
          suspendedStatusCount: '0',
          deactivatedStatusCount: '0',
        },
      ]);

      const report = await service.getWelperDistributionReport({
        scope: 'all',
        city: 'Toronto',
        provinceCode: 'on',
      });

      expect(report.summary).toEqual({
        total: 3,
        active: 2,
        discoverable: 1,
        signupIncomplete: 1,
        pendingBackgroundCheck: 1,
        missingCoordinates: 1,
      });
      expect(report.buckets).toEqual([
        {
          city: 'Toronto',
          provinceCode: 'ON',
          countryCode: 'CA',
          welperCount: 3,
          activeCount: 2,
          discoverableCount: 1,
          signupIncompleteCount: 1,
          pendingBackgroundCheckCount: 1,
          missingCoordinateCount: 1,
          latitude: 43.65,
          longitude: -79.38,
          statusBreakdown: {
            [AccountStatus.PENDING]: 1,
            [AccountStatus.ACTIVE]: 2,
            [AccountStatus.SUSPENDED]: 0,
            [AccountStatus.DEACTIVATED]: 0,
          },
        },
      ]);
      expect(Object.keys(report.buckets[0])).not.toContain('id');
      expect(Object.keys(report.buckets[0])).not.toContain('welperId');
    });

    it('defaults to discoverable welpers', async () => {
      const summaryQb = createQueryBuilderMock();
      const bucketsQb = createQueryBuilderMock();
      userRepository.createQueryBuilder
        .mockReturnValueOnce(summaryQb as any)
        .mockReturnValueOnce(bucketsQb as any);
      summaryQb.getRawOne.mockResolvedValue({});
      bucketsQb.getRawMany.mockResolvedValue([]);

      const report = await service.getWelperDistributionReport();

      expect(report.scope).toBe('discoverable');
      expect(
        summaryQb.andWhere.mock.calls.some(([sql]) =>
          String(sql).includes('user.signup_completed = true'),
        ),
      ).toBe(true);
      expect(
        summaryQb.andWhere.mock.calls.some(([sql]) =>
          String(sql).includes('welper_profile.profile_visibility = :publicVisibility'),
        ),
      ).toBe(true);
    });
  });
});
