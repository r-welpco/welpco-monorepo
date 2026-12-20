import { Test, TestingModule } from '@nestjs/testing';
import { HttpException } from '@nestjs/common';
import { ProfilesService } from './profiles.service';
import { CustomerProfileService } from '../../domains/profile-management/customer-profile/customer-profile.service';
import { WelperProfileService } from '../../domains/profile-management/welper-profile/welper-profile.service';
import { ServiceOfferingService } from '../../domains/profile-management/service-offering/service-offering.service';
import { FavoriteService } from '../../domains/profile-management/favorite/favorite.service';
import { AvailabilityService } from '../../domains/profile-management/availability/availability.service';
import { UsersService } from '../../domains/user-management/users/users.service';
import { SignupOrchestratorService } from '../../domains/user-management/auth/signup-orchestrator.service';
import { ProfileCreationService } from '../../domains/profile-management/profile-creation/profile-creation.service';
import { AccountType } from '../../domains/user-management/entities/user-account.entity';

describe('ProfilesService', () => {
  let service: ProfilesService;
  let availability: jest.Mocked<AvailabilityService>;
  let customerProfileService: jest.Mocked<Pick<CustomerProfileService, 'findByCustomerId' | 'update' | 'markOnboardingComplete'>>;
  let welperProfileService: jest.Mocked<
    Pick<
      WelperProfileService,
      'findByWelperId' | 'findHydratedByWelperId' | 'hydrate' | 'update' | 'markOnboardingComplete'
    >
  >;
  let usersService: jest.Mocked<Pick<UsersService, 'findById'>>;
  let signupOrchestrator: jest.Mocked<
    Pick<SignupOrchestratorService, 'getCustomerSetupChecklist' | 'getWelperSetupChecklist'>
  >;

  beforeEach(async () => {
    const mockCustomerProfileService = {
      findByCustomerId: jest.fn(),
      update: jest.fn(),
      markOnboardingComplete: jest.fn(),
    };

    const mockWelperProfileService = {
      findByWelperId: jest.fn(),
      findHydratedByWelperId: jest.fn(),
      hydrate: jest.fn(),
      update: jest.fn(),
      markOnboardingComplete: jest.fn(),
    };

    const mockServiceOfferingService = {
      findByWelperId: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };

    const mockFavoriteService = {
      create: jest.fn(),
      remove: jest.fn(),
      findByCustomerId: jest.fn(),
      removeByFavoriteId: jest.fn(),
    };

    const mockAvailabilityService = {
      takesRequestsWithoutHours: jest.fn().mockResolvedValue(false),
      findByWelperId: jest.fn(),
      update: jest.fn(),
      findExceptionsByWelperId: jest.fn(),
      createException: jest.fn(),
      deleteException: jest.fn(),
    };

    const mockUsersService = {
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        stripeDefaultPaymentMethodId: null,
        accountType: AccountType.CUSTOMER,
      }),
    };

    const mockSignupOrchestrator = {
      getCustomerSetupChecklist: jest.fn(),
      getWelperSetupChecklist: jest.fn(),
    };

    const mockProfileCreationService = {
      createProfileForUser: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProfilesService,
        { provide: CustomerProfileService, useValue: mockCustomerProfileService },
        { provide: WelperProfileService, useValue: mockWelperProfileService },
        { provide: ServiceOfferingService, useValue: mockServiceOfferingService },
        { provide: FavoriteService, useValue: mockFavoriteService },
        { provide: AvailabilityService, useValue: mockAvailabilityService },
        { provide: UsersService, useValue: mockUsersService },
        { provide: SignupOrchestratorService, useValue: mockSignupOrchestrator },
        { provide: ProfileCreationService, useValue: mockProfileCreationService },
      ],
    }).compile();

    service = module.get<ProfilesService>(ProfilesService);
    availability = module.get(AvailabilityService);
    customerProfileService = module.get(CustomerProfileService);
    welperProfileService = module.get(WelperProfileService);
    usersService = module.get(UsersService);
    signupOrchestrator = module.get(SignupOrchestratorService);
  });

  describe('weekly schedule transport', () => {
    it('requests the complete week and flags partial pages as read-only', async () => {
      availability.findByWelperId.mockResolvedValue({ data: [], total: 0, page: 1, limit: 0, totalPages: 1 });
      const empty = await service.getAvailability('w');
      expect(availability.findByWelperId).toHaveBeenCalledWith('w', 1, null, undefined, undefined);
      expect(empty).toMatchObject({ timeSlots: [], readOnly: false, revision: expect.any(String) });
      availability.findByWelperId.mockResolvedValue({ data: [], total: 2, page: 3, limit: 1, totalPages: 2 });
      expect((await service.getAvailability('w', { page: 3, limit: 1 })).readOnly).toBe(true);
    });

    it('forwards the version and preserves an explicit empty week', async () => {
      availability.update.mockResolvedValue([]);
      await service.updateAvailability('w', { revision: 'v1', timeSlots: [] });
      expect(availability.update).toHaveBeenCalledWith('w', [], 'w', { revision: 'v1' });
    });

    it.each([{}, { timeSlots: null }, { timeSlots: [{}] }, { timeSlots: [
      { dayOfWeek: 7, startTime: '08:00', endTime: '11:00' },
    ] }])('rejects malformed replacements without inventing a default week', async (payload) => {
      await expect(service.updateAvailability('w', payload)).rejects.toMatchObject({ status: 400 });
      expect(availability.update).not.toHaveBeenCalled();
    });
  });

  describe('getSetupChecklist', () => {
    it('routes welpers by the current database account type', async () => {
      usersService.findById.mockResolvedValue({
        id: 'user-1',
        accountType: AccountType.WELPER,
      } as any);
      signupOrchestrator.getWelperSetupChecklist.mockResolvedValue({
        setupTasks: [],
        setupComplete: false,
        allSetupComplete: false,
        discoverable: false,
        isMinorWelper: false,
      });

      await service.getSetupChecklist('user-1', 'Customer');

      expect(signupOrchestrator.getWelperSetupChecklist).toHaveBeenCalledWith('user-1');
      expect(signupOrchestrator.getCustomerSetupChecklist).not.toHaveBeenCalled();
    });
  });

  describe('getMyProfile', () => {
    it('should get customer profile when user is customer', async () => {
      const mockProfile = {
        customerId: 'user-1',
        firstName: 'John',
      };

      customerProfileService.findByCustomerId.mockResolvedValue(mockProfile as any);

      const result = await service.getMyProfile('user-1', 'Customer');

      expect(customerProfileService.findByCustomerId).toHaveBeenCalledWith('user-1');
      expect(welperProfileService.findByWelperId).not.toHaveBeenCalled();
      expect(result).toEqual({ ...mockProfile, hasDefaultPaymentMethod: false });
    });

    it('should get hydrated welper profile (Wave 1 trust signals) when user is welper', async () => {
      usersService.findById.mockResolvedValue({
        id: 'user-1',
        accountType: AccountType.WELPER,
      } as any);
      const mockHydrated = {
        welperId: 'user-1',
        bio: 'Test bio',
        verified: false,
        averageRating: null,
        reviewCount: 0,
        responseTimeMinutes: null,
        serviceAreaInfo: null,
      };

      welperProfileService.findHydratedByWelperId.mockResolvedValue(mockHydrated as any);

      const result = await service.getMyProfile('user-1', 'Welper');

      expect(welperProfileService.findHydratedByWelperId).toHaveBeenCalledWith('user-1');
      expect(customerProfileService.findByCustomerId).not.toHaveBeenCalled();
      expect(result).toEqual(mockHydrated);
    });

    it('should handle lowercase accountType', async () => {
      usersService.findById.mockResolvedValue({
        id: 'user-1',
        accountType: AccountType.WELPER,
      } as any);
      welperProfileService.findHydratedByWelperId.mockResolvedValue({} as any);

      await service.getMyProfile('user-1', 'welper');

      expect(welperProfileService.findHydratedByWelperId).toHaveBeenCalledWith('user-1');
    });
  });

  describe('completeOnboarding', () => {
    it('should call profile domain markOnboardingComplete for customer', async () => {
      customerProfileService.markOnboardingComplete.mockResolvedValue({
        onboardingCompleted: true,
      } as any);

      const result = await service.completeOnboarding('user-1', 'Customer');

      expect(customerProfileService.markOnboardingComplete).toHaveBeenCalledWith('user-1', 'user-1');
      expect(welperProfileService.markOnboardingComplete).not.toHaveBeenCalled();
      expect(result.onboardingCompleted).toBe(true);
    });
  });

  describe('error handling', () => {
    it('should propagate errors from profile service', async () => {
      customerProfileService.findByCustomerId.mockRejectedValue(
        new HttpException('Profile not found', 404),
      );

      await expect(service.getMyProfile('user-1', 'Customer')).rejects.toThrow(HttpException);
    });
  });
});
